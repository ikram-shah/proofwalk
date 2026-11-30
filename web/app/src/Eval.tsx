// /evals: three numbers, one chart (the phone's four-rating confusion matrix), and the method behind an expander.
// Every number comes from the eval runner's result files: src/evalData.ts (summary.json, rescore-test.json) and
// src/evalMatrix.json (built from apple-on-device-test.json by scripts/eval-matrix.mjs). Nothing is typed by hand.
import { nav } from "./App";
import { REPO_URL } from "./Landing";
import { EVAL, ROWS, pct } from "./evalData";
import MATRIX from "./evalMatrix.json";
import { Icon } from "./ui";

const NAMES = ["Good", "Fair", "Poor", "Severe"];

/** A result file: a link to it in the public repo once REPO_URL is set, plain text until then. */
function Src({ path }: { path: string }) {
  return REPO_URL ? <a href={`${REPO_URL.replace(/\/$/, "")}/blob/main/${path}`}><code>{path}</code></a> : <code>{path}</code>;
}

/** Rows: the labelled condition. Columns: the phone's rating, plus notes it left unrated. Shade: share of the row. */
function Matrix() {
  const m = MATRIX.m;
  const cols = [...NAMES, "No rating"];
  const tone = (g: number, p: number) => (p === 4 ? "none" : p === g ? "hit" : p > g ? "over" : "under");
  return (
    <div className="cmx" data-testid="eval-matrix">
      <div className="cmx-y" aria-hidden="true">Labelled condition</div>
      <div className="cmx-t">
        <div className="cmx-x" aria-hidden="true">Phone's rating, offline</div>
        <div className="tablewrap"><table aria-label={`Confusion matrix, ${MATRIX.n} held-out notes: labelled condition by the phone's rating`}>
          <thead><tr><th scope="col"><span className="sr">Labelled \ phone</span></th>{cols.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>{m.map((row, g) => { const tot = row.reduce((a, b) => a + b, 0); return (
            <tr key={g}><th scope="row"><span className={"cchip k" + (g + 1)}><i />{NAMES[g]}</span><small>{tot}</small></th>
              {row.map((c, p) => <td key={p} className={tone(g, p)} style={{ ["--a" as string]: tot ? String(c / tot) : "0" }} title={`${NAMES[g]} rated ${cols[p]}: ${c} of ${tot}`}>{c || <span className="z">0</span>}</td>)}
            </tr>); })}</tbody>
        </table></div>
      </div>
    </div>
  );
}

export default function Eval() {
  const { phone, n } = EVAL;
  const m = MATRIX.m;
  const sum = (f: (g: number, p: number) => boolean) => m.reduce((a, row, g) => a + row.reduce((b, c, p) => b + (p < 4 && f(g, p) ? c : 0), 0), 0);
  const over = sum((g, p) => p > g), under = sum((g, p) => p < g), none = m.reduce((a, row) => a + row[4], 0);
  const runDay = new Date(EVAL.generatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return (
    <div className="doc evalpage" data-testid="eval-page">
      <div className="eyebrow">Evals</div>
      <h1 className="h1">How well does the phone rate, offline?</h1>
      <p className="lede">{n} held-out synthetic notes from the public Caltrans element manual, rated on an iPhone 17 in airplane mode.</p>

      <div className="enums" data-testid="eval-headline">
        <div><b>{pct(phone.severe.v)}</b><span>of Poor or Severe parts flagged ({phone.severe.k} of {phone.severe.n})</span></div>
        <div><b>{pct(phone.exact.v)}</b><span>exact rating, all four conditions ({phone.exact.k} of {phone.exact.n})</span></div>
        <div><b>{((phone.p50 ?? 0) / 1000).toFixed(1)} s</b><span>median per part, on the phone</span></div>
      </div>

      <section>
        <h2>Every note, all four ratings</h2>
        <Matrix />
        <p className="cap">On the diagonal: exact ({phone.exact.k}). Right of it: rated too high, {over} notes, which costs a second look. Left of it: too low, {under} notes, which can miss a repair. {none} notes got no rating and go to the inspector.</p>
      </section>

      <details className="how" data-testid="eval-method">
        <summary><Icon n="chev" />How we measured</summary>
        <ul className="method">
          <li><b>Synthetic notes.</b> 540 notes written from the public Caltrans Bridge Element Inspection Manual, each labelled with its condition; half are hard cases (shorthand, negation, mixed units, near a threshold). No certified inspector has reviewed the labels yet; a blind second session relabelled all 540 and the author spot-checked 30.</li>
          <li><b>Held out.</b> {EVAL.devN} dev notes tuned prompts and rules; the {n} test notes above did not. Notes the blind relabel flagged as ambiguous are left out; nothing else is filtered or rebalanced.</li>
          <li><b>The phone.</b> Apple's on-device model through Firebase AI Logic, airplane mode, with code that can raise a rating but never lower it. Notes its safety filter refused fall back to code, as in the app.</li>
          <li><b>Not yet measured.</b> Real field notes, other phones, and the visit-report eval.</li>
        </ul>
        <h3>All systems, same notes</h3>
        <div className="tablewrap"><table className="dt" data-testid="eval-table">
          <thead><tr><th>System</th><th className="r">Exact [95% CI]</th><th className="r">Poor or Severe flagged</th><th className="r">Median time</th></tr></thead>
          <tbody>{ROWS.map((r) => (
            <tr key={r.key} className={r.where === "phone" ? "lead" : ""}>
              <td>{r.name}</td>
              <td className="r num">{pct(r.exact.v)} <span className="ci">[{pct(r.exact.lo, 0)}–{pct(r.exact.hi, 0)}]</span></td>
              <td className="r num">{pct(r.severe.v)} <span className="ci">{r.severe.k}/{r.severe.n}</span></td>
              <td className="r num">{r.p50 ? `${(r.p50 / 1000).toFixed(1)} s` : "–"}</td>
            </tr>))}</tbody>
        </table></div>
        <p className="cap asrun" data-testid="eval-asrun">The phone row is as run on Nov 30 2026: {pct(phone.exact.v)} exact, {pct(phone.severe.v)} of Poor or Severe flagged ({phone.severe.n - phone.severe.k} missed).{typeof EVAL.phoneAnswered.k === "number" && <> Apple's model answered {EVAL.phoneAnswered.k} of {EVAL.phoneAnswered.n}; its safety filter refused {EVAL.phoneAnswered.n - EVAL.phoneAnswered.k}.</>} Other rows apply today's code rules to stored answers; the phone + cloud row is simulated. Cloud times include the network.</p>
        <p className="src">Source: <Src path="eval/results/v2/summary.json" />, <Src path="eval/results/v2/rescore-test.json" />, <Src path="eval/results/v2/apple-on-device-test.json" /> (run {runDay}); method in <Src path="eval/notes/DATASHEET-v2.md" />.</p>
      </details>

      <div className="nextrow">
        <a className="btn primary" href="/try" onClick={nav("/try")}><Icon n="mic" />Try a note yourself</a>
        <a className="btn line" href="/district" onClick={nav("/district")}><Icon n="map" />Open the dashboard</a>
      </div>
    </div>
  );
}
