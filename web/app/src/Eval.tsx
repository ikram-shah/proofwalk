// /evals: the question, the answer, the ladder, which way it errs, and two expanders. Nothing else.
// Every number comes from the eval runner's result files: src/evalData.ts (summary.json, rescore-test.json) and
// src/evalMatrix.json (built from apple-on-device-test.json by scripts/eval-matrix.mjs). Nothing is typed by hand.
import { REPO_URL } from "./Landing";
import { Ladder, leadLine, missLine } from "./Ladder";
import { EVAL } from "./evalData";
import MATRIX from "./evalMatrix.json";
import { Icon } from "./ui";

const NAMES = ["Good", "Fair", "Poor", "Severe"];

/** A result file: a link to it in the public repo once REPO_URL is set, plain text until then. */
function Src({ path }: { path: string }) {
  return REPO_URL ? <a href={`${REPO_URL.replace(/\/$/, "")}/blob/main/${path}`}><code>{path}</code></a> : <code>{path}</code>;
}

/** Exact, too cautious (above the diagonal), too low (below it), no rating: the four ways a note can come out. */
function MissLine() { return <p className="cap" data-testid="miss-line">{missLine()}</p>; }

export function errSplit() {
  const m = MATRIX.m; let exact = 0, high = 0, low = 0, none = 0;
  m.forEach((row, g) => row.forEach((c, p) => { if (p === 4) none += c; else if (p === g) exact += c; else if (p > g) high += c; else low += c; }));
  return { exact, high, low, none, n: MATRIX.n };
}

function ErrBar() {
  const s = errSplit();
  const parts = [{ k: "exact", label: "Exact", v: s.exact }, { k: "high", label: "Too cautious", v: s.high }, { k: "low", label: "Too low", v: s.low }, { k: "none", label: "No rating", v: s.none }];
  return (
    <div className="errbar" data-testid="err-bar">
      <div className="eb-track" role="img" aria-label={`${s.n} notes: ` + parts.map((p) => `${p.label} ${p.v}`).join(", ")}>
        {parts.map((p) => <i key={p.k} className={p.k} style={{ flexGrow: p.v }} />)}
      </div>
      <ul className="eb-key">{parts.map((p) => <li key={p.k} data-testid={`err-${p.k}`}><i className={p.k} /><b>{p.v}</b>{p.label}</li>)}</ul>
    </div>
  );
}

/** Rows: the labelled condition. Columns: what the phone said, plus notes it left unrated. Shade: share of the row. */
function Matrix() {
  const m = MATRIX.m; const cols = [...NAMES, "No rating"];
  const tone = (g: number, p: number) => (p === 4 ? "none" : p === g ? "hit" : p > g ? "over" : "under");
  return (
    <div className="cmx" data-testid="eval-matrix">
      <div className="cmx-y" aria-hidden="true">Labelled</div>
      <div className="cmx-t">
        <div className="cmx-x" aria-hidden="true">Phone said</div>
        <div className="tablewrap"><table aria-label={`Every rating, ${MATRIX.n} notes: labelled condition by what the phone said`}>
          <thead><tr><th scope="col"><span className="sr">Labelled, then phone said</span></th>{cols.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>{m.map((row, g) => { const tot = row.reduce((a, b) => a + b, 0); return (
            <tr key={g}><th scope="row"><span className={"cchip k" + (g + 1)}><i />{NAMES[g]}</span></th>
              {row.map((c, p) => <td key={p} className={tone(g, p)} style={{ ["--a" as string]: tot ? String(c / tot) : "0" }} title={`Labelled ${NAMES[g]}, phone said ${cols[p]}: ${c} of ${tot}`}>{c || <span className="z">0</span>}</td>)}
            </tr>); })}</tbody>
        </table></div>
      </div>
    </div>
  );
}

export default function Eval() {
  const { phone } = EVAL;
  const runDay = new Date(MATRIX.generatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return (
    <div className="doc evalpage" data-testid="eval-page">
      <div className="eyebrow">ProofWalk: AI-native bridge inspection</div>
      <h1 className="h1">Can the phone catch the dangerous parts with spotty or no signal?</h1>
      <p className="lede ans" data-testid="eval-headline">Yes. {leadLine()}</p>

      <section aria-labelledby="ev-ladder">
        <h2 id="ev-ladder">How many dangerous parts does each approach miss?</h2>
        <p className="sub">Poor or Severe parts missed, of {phone.severe.n}. Fewer is better.</p>
        <Ladder />
        <MissLine />
        <p className="cap">So the phone rates every part on site, and Gemini does the one job that needs the whole picture: reading the visit and past years to rank repairs.</p>
      </section>

      <section aria-labelledby="ev-err">
        <h2 id="ev-err">When it's wrong, which way?</h2>
        <ErrBar />
        <p className="cap">It errs toward caution: a too-high rating costs a second look, a too-low one can miss a repair.</p>
      </section>

      <details className="how" data-testid="eval-matrix-x">
        <summary><Icon n="chev" />See every rating</summary>
        <Matrix />
      </details>

      <details className="how" data-testid="eval-method">
        <summary><Icon n="chev" />How we measured</summary>
        <ul className="method">
          <li><b>Dataset.</b> {MATRIX.n} held-out synthetic notes written from the public Caltrans element manual, each labelled with its condition. None were used for tuning.</li>
          <li><b>Device.</b> iPhone 17 in Airplane mode, Apple's on-device model through Firebase AI Logic, {runDay}.</li>
          <li><b>A miss.</b> A Poor or Severe part rated Good or Fair, or left unrated.</li>
          <li><b>Safety refusals.</b> Apple's safety filter refused {MATRIX.refused} notes; {MATRIX.refusedMissed} of the {MATRIX.missed} misses are among them. The phone rates a refused note with code or hands it to the inspector.</li>
        </ul>
        <p className="src">Source: <Src path="eval/results/v2/summary.json" />, <Src path="eval/results/v2/rescore-test.json" />, <Src path="eval/results/v2/apple-on-device-test.json" />; method in <Src path="eval/notes/DATASHEET-v2.md" />.</p>
      </details>
    </div>
  );
}
