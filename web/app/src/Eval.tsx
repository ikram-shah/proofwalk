// /eval: the eval report. One page: the headline, one chart, the full table, how it was measured, and what it does not show.
// Every number comes from src/evalData.ts, which reads eval/results/v2/summary.json and rescore-test.json.
import { nav } from "./App";
import { EVAL, ROWS, pct, type Row } from "./evalData";
import { Icon } from "./ui";

const WHERE: Record<Row["where"], string> = { phone: "On the phone", cloud: "In the cloud", both: "Simulated routing", code: "Code only" };

/** Horizontal bars with 95% interval whiskers. Rows share one label column; each metric is its own panel on a 0-100% scale. */
export function EvalChart({ rows, metrics, compact }: { rows: Row[]; metrics: { key: "exact" | "severe"; label: string }[]; compact?: boolean }) {
  return (
    <div className={"echart" + (compact ? " compact" : "")} role="img" aria-label={rows.map((r) => `${r.short}: ${metrics.map((m) => `${m.label} ${pct(r[m.key].v)}`).join(", ")}`).join("; ")}>
      <div className="eh"><span />{metrics.map((m) => <span key={m.key}>{m.label}</span>)}</div>
      {rows.map((r) => (
        <div key={r.key} className={"er " + r.where}>
          <span className="en"><b>{r.short}</b>{!compact && <small>{WHERE[r.where]}</small>}</span>
          {metrics.map((m) => { const x = r[m.key]; return (
            <span key={m.key} className="eb" aria-hidden="true">
              <span className="track"><i style={{ width: `${x.v * 100}%` }} /><em style={{ left: `${x.lo * 100}%`, width: `${(x.hi - x.lo) * 100}%` }} /></span>
              <b>{pct(x.v)}</b>
            </span>); })}
        </div>
      ))}
      <div className="eaxis" aria-hidden="true"><span />{metrics.map((m) => <span key={m.key}><i>0</i><i>50</i><i>100%</i></span>)}</div>
    </div>
  );
}

export default function Eval() {
  const { phone, routed, cloud, code, n } = EVAL;
  const ready = EVAL.phoneLabels.READY;
  return (
    <div className="doc evalpage" data-testid="eval-page">
      <div className="eyebrow">Results</div>
      <h1 className="h1">How well does it rate?</h1>
      <p className="lede">{n} held-out synthetic notes, written from the public Caltrans element manual. Each system rates every note; we count exact matches with the labelled condition.</p>

      <div className="tiles" data-testid="eval-headline">
        <div className="tile phone"><span className="tk"><Icon n="phone" />Phone, no signal (iPhone 17)</span><b>{pct(phone.exact.v)}</b><span>exact</span><span className="ts"><b>{pct(phone.severe.v)}</b> of Poor or Severe parts caught</span></div>
        <div className="tile cloud"><span className="tk"><Icon n="cloud" />Cloud, Gemini 3.5 Flash-Lite</span><b>{pct(cloud.exact.v)}</b><span>exact</span><span className="ts"><b>{pct(cloud.severe.v)}</b> of Poor or Severe parts caught</span></div>
        <div className="tile both"><span className="tk"><Icon n="sync" />Phone first, cloud fallback (simulated)</span><b>{pct(routed.exact.v)}</b><span>exact</span><span className="ts">Cloud used on <b>{routed.toCloud}</b> of {n} notes ({pct(routed.toCloud! / n, 0)})</span></div>
      </div>

      <section>
        <h2>All systems, same notes</h2>
        <EvalChart rows={ROWS.slice(0, 5)} metrics={[{ key: "exact", label: "Exact rating" }, { key: "severe", label: "Poor or Severe caught" }]} />
        <p className="cap">Bars: share right. Whiskers: 95% interval.</p>
        <p className="cap" data-testid="eval-cost">What each step costs: keyword and code rules run on the phone with no model and send nothing; the phone's model also runs on the phone, with no signal and no per-call charge; Gemini needs signal and is a cloud call per note.</p>
      </section>

      <section>
        <h2>What it means</h2>
        <ul className="reads">
          <li><Icon n="up" /><span><b>The phone errs high, not low.</b> Too high on {pct(phone.over!, 0)} of notes, too low on {pct(phone.under!, 0)}. A Fair called Poor costs a second look; a Poor called Fair can miss a repair.</span></li>
          <li><Icon n="shield" /><span><b>It catches what matters.</b> {pct(phone.severe.v)} of Poor or Severe parts, against {pct(code.severe.v)} for code alone, and it asks for the missing detail on site.</span></li>
          <li><Icon n="check" /><span><b>"Ready" means ready.</b> When the phone marks a rating ready, it is right {ready.k} of {ready.n} times. Everything else asks the inspector to look.</span></li>
          <li><Icon n="cloud" /><span><b>The cloud is more exact.</b> {pct(cloud.exact.v)} vs {pct(phone.exact.v)}. The phone keeps working with no signal; with signal, the cloud answers when the phone can't. The inspector confirms every rating.</span></li>
        </ul>
      </section>

      <section>
        <h2>Full table</h2>
        <div className="tablewrap"><table className="dt" data-testid="eval-table">
          <thead><tr><th>System</th><th className="r">Exact [95% CI]</th><th className="r">Poor or Severe caught</th><th className="r">Missing detail caught</th><th className="r">Median time</th></tr></thead>
          <tbody>{ROWS.map((r) => (
            <tr key={r.key} className={r.where === "phone" || r.where === "both" ? "lead" : ""}>
              <td>{r.name}</td>
              <td className="r num">{pct(r.exact.v)} <span className="ci">[{pct(r.exact.lo, 0)}–{pct(r.exact.hi, 0)}]</span></td>
              <td className="r num">{pct(r.severe.v)} <span className="ci">{r.severe.k}/{r.severe.n}</span></td>
              <td className="r num">{r.missing ? <>{pct(r.missing.v)} <span className="ci">{r.missing.k}/{r.missing.n}</span></> : "–"}</td>
              <td className="r num">{r.p50 ? `${(r.p50 / 1000).toFixed(1)} s` : "–"}</td>
            </tr>))}</tbody>
        </table></div>
        <p className="cap">"+ code": the code layer reads numbers, units and negation and can raise the model's rating, never lower it. The phone row is as run on the phone; the other rows use today's code rules, which read inspector shorthand, on the stored model answers. Phone times are an iPhone 17 under load; cloud times include the network.</p>
        <p className="cap asrun" data-testid="eval-asrun">Measured on an iPhone 17 in airplane mode, Nov 30 2026: {pct(phone.exact.v)} exact, {pct(phone.severe.v)} of Poor or Severe caught ({phone.severe.n - phone.severe.k} missed).{typeof EVAL.phoneAnswered.k === "number" && <> Apple's model answered {EVAL.phoneAnswered.k} of {EVAL.phoneAnswered.n} held-out notes on the phone; its safety filter refused the other {EVAL.phoneAnswered.n - EVAL.phoneAnswered.k}, which the phone rated with code or marked for a call.</>}</p>
      </section>

      <section id="method">
        <h2>How it was measured</h2>
        <ul className="method">
          <li><b>The notes are synthetic.</b> 540 field notes written from the public Caltrans Bridge Element Inspection Manual, each labelled with the condition cell it came from; half are hard cases (shorthand, negation, mixed units, values near a threshold).</li>
          <li><b>Held-out only.</b> {EVAL.devN} dev notes tuned the prompts and rules. The {n} test notes above were not used for tuning. Notes a blind relabel flagged as ambiguous are left out.</li>
          <li><b>Who checked the labels.</b> A second, blind Claude session relabelled all 540; the author spot-checked 30. No certified inspector has reviewed them yet.</li>
          <li><b>Phone row.</b> Apple's on-device model through Firebase AI Logic on the author's iPhone 17 in airplane mode, run from the app, with the ratings the phone stored. Notes the phone's safety filter refused fall back to code, as in the app. The held-out notes were scored once before, on Nov 25, before the shorthand rule (from the dev notes) was added, so this is a design change checked on dev, then run on the phone, not a fresh test.</li>
          <li><b>Phone + cloud is simulated.</b> Worked out from the stored answers: the phone's rating, or the cloud's on the {routed.toCloud} notes where the phone had no usable answer. The app does not route this way: it leaves those notes for the inspector and sends only on-device safety refusals to the cloud, when there is signal.</li>
          <li><b>Not yet measured.</b> Real field notes, other phones, and the cloud row of the visit-report eval (96 synthetic visits).</li>
        </ul>
        <p className="src">Source: <code>eval/results/v2/rescore-test.json</code> and <code>eval/results/v2/summary.json</code> (run {new Date(EVAL.generatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}), tables in <code>eval/results/v2/TABLES.md</code>, method in <code>eval/notes/DATASHEET-v2.md</code>.</p>
      </section>

      <div className="nextrow">
        <a className="btn primary" href="/try" onClick={nav("/try")}><Icon n="mic" />Try a note yourself</a>
        <a className="btn line" href="/district" onClick={nav("/district")}><Icon n="map" />Open the dashboard</a>
      </div>
    </div>
  );
}
