// Public landing page, outside the app shell. "Open app" goes to Review, the reviewer's home.
import { useEffect, useState } from "react";
import { nav } from "./App";
import { Icon } from "./ui";

interface EvalRow { system: string; n: number; recall34: number | null; exact: number | null; within1: number | null; missingRecall: number | null; note: string }

export default function Landing() {
  const [rows, setRows] = useState<EvalRow[] | null>(null);
  useEffect(() => { fetch("/eval-summary.json").then((r) => (r.ok ? r.json() : null)).then((j) => setRows(j?.rows ?? null)).catch(() => setRows(null)); }, []);
  const pct = (v: number | null) => (v === null ? "not run" : `${Math.round(v * 100)}%`);
  return (
    <div className="site">
      <header className="lnav">
        <a className="brand" href="/" onClick={nav("/")}><span className="mark"><Icon n="bridge" /></span>ProofWalk</a>
        <a href="#how">How it works</a><a href="#eval">Evaluation</a>
        <span className="sp" />
        <a className="b p" href="/review" onClick={nav("/review")}>Open app</a>
      </header>
      <main>
        <section className="hero">
          <div>
            <h1>The condition call, settled at the element.</h1>
            <p>ProofWalk is a bridge inspection co-pilot. The phone makes the condition call under the bridge with no signal and asks for the one piece of evidence the call still depends on, while the lift is still under the span. The cloud re-checks every call afterwards.</p>
            <div className="hb"><a className="b p" href="/try" onClick={nav("/try")}>Try the field flow</a><a className="b" href="/review" onClick={nav("/review")}>Open review</a></div>
          </div>
          <ol className="steps" id="how" aria-label="How it works">
            <li><span className="i v"><Icon n="cloud" /></span><div><div className="t">Night before, in the cloud</div><div className="d">One card per element: condition-state cells, the evidence each state needs, last cycle's call. About 300 to 1,200 tokens, cached on the phone.</div></div></li>
            <li><span className="i v"><Icon n="phone" /></span><div><div className="t">Under the bridge, on-device</div><div className="d">The note ticks a live evidence check as you type. On a pause the on-device model returns about 20 tokens of codes. Code applies the measured thresholds: the model can raise a call, never lower it.</div></div></li>
            <li><span className="i v"><Icon n="cloud" /></span><div><div className="t">Back in coverage, in the cloud</div><div className="d">The cloud re-reads every call with the photo, the full element text and past cycles. The program manager sees only the disagreements.</div></div></li>
          </ol>
        </section>
        <section className="nums num">
          <div><b>624,193</b><span>US bridges in the 2025 National Bridge Inventory; 41,685 (6.7%) rated poor (CRS R47194).</span></div>
          <div><b>~300,000</b><span>Routine inspections a year: each bridge at least every 24 months (our arithmetic, not a published figure).</span></div>
          <div><b>Mar 15, 2028</b><span>Every record recoded to the new national standard (SNBI) and verified (FHWA memo, May 2022).</span></div>
        </section>
        <section className="sec">
          <h2>The problem</h2>
          <div className="cols3">
            <div><h3>Inconsistent calls</h3><p>49 inspectors from 25 states rated the same bridges over a range of up to five ratings (FHWA reliability study, 2001; old 0 to 9 scale).</p></div>
            <div><h3>Calls made late</h3><p>Photos and notes in the field, the condition call at the office from memory.</p></div>
            <div><h3>Missing evidence costs an access day</h3><p>A CS3 section-loss call without a remaining-thickness measurement means going back. An under-bridge truck with operator runs $3,500 to $7,000 a day.</p></div>
          </div>
        </section>
        <section className="sec">
          <h2>Why hybrid</h2>
          <div className="tablewrap"><table>
            <thead><tr><th>Reason</th><th>Why it needs the split</th></tr></thead>
            <tbody>
              <tr><td>The access window</td><td>The call and its evidence must be settled at the element, under a rented lift. After the lift leaves, a missing measurement is another access day.</td></tr>
              <tr><td>No signal under the deck</td><td>Under a deck or in a box girder there is often no connectivity, so the call has to run on the phone.</td></tr>
              <tr><td>The rules don't fit on the phone</td><td>The element manual and SNBI run to hundreds of pages. The cloud compiles a per-element card that fits the ~4,000-token on-device window.</td></tr>
              <tr><td>Every call gets a second reader</td><td>The cloud re-checks 100% of calls with the photo and whole-record SNBI checks. Today the DOT reviews a portion.</td></tr>
            </tbody>
          </table></div>
        </section>
        <section className="sec" id="eval">
          <h2>Evaluation</h2>
          {rows ? (
            <div className="tablewrap"><table data-testid="eval">
              <thead><tr><th>System</th><th className="r">Notes</th><th className="r">CS3/CS4 recall</th><th className="r">Exact CS</th><th className="r">Within one</th><th className="r">Missing-evidence recall</th></tr></thead>
              <tbody>{rows.map((r) => <tr key={r.system}><td>{r.system}<div className="quiet">{r.note}</div></td><td className="r num">{r.n}</td><td className="r num">{pct(r.recall34)}</td><td className="r num">{pct(r.exact)}</td><td className="r num">{pct(r.within1)}</td><td className="r num">{pct(r.missingRecall)}</td></tr>)}</tbody>
            </table></div>
          ) : <p className="quiet">Eval table not built yet (npm run eval:table).</p>}
          <p className="quiet">Notes are synthetic, written from the public Caltrans Bridge Element Inspection Manual condition-state cells and labelled with the cell they came from. Rows marked "not run" need a cloud key or a real phone; see the repo README.</p>
        </section>
        <section className="sec">
          <h2>Same engine, new card</h2>
          <p>Swap the bridge card for a HUD NSPIRE housing card and the same engine calls "outlet by tub cover missing, wires showing" as Electrical: Outlet, Switch / Exposed conductor / Life-threatening. <a href="/try" onClick={nav("/try")}>Try it</a>.</p>
        </section>
        <footer className="lfoot">Demo data: every bridge, structure number and note in this app is invented. The app suggests; a certified inspector makes the call and a program manager certifies.</footer>
      </main>
    </div>
  );
}
