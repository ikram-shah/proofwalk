import { useEffect, useState } from "react";
import { go } from "./App";

interface EvalRow { system: string; n: number; recall34: number | null; exact: number | null; within1: number | null; missingRecall: number | null; note: string }

export default function Landing() {
  const [rows, setRows] = useState<EvalRow[] | null>(null);
  useEffect(() => { fetch("/eval-summary.json").then((r) => (r.ok ? r.json() : null)).then((j) => setRows(j?.rows ?? null)).catch(() => setRows(null)); }, []);
  const pct = (v: number | null) => (v === null ? "not run" : `${Math.round(v * 100)}%`);
  return (
    <main>
      <h1>Element Call</h1>
      <p className="lead">A bridge inspection co-pilot. The phone makes the condition call at the element, with no signal, and asks for the one piece of evidence the call still depends on while the lift is still under the span. The cloud re-checks every call afterwards.</p>
      <div className="row"><a className="btn primary" href="/try" onClick={(e) => { e.preventDefault(); go("/try"); }}>Try the field flow</a><a className="btn" href="/review" onClick={(e) => { e.preventDefault(); go("/review"); }}>Open the review queue</a></div>

      <h2>Scale</h2>
      <div className="grid2">
        <div className="card"><div className="big">624,193</div><div className="small muted">US bridges in the 2025 National Bridge Inventory; 41,685 (6.7%) rated poor (CRS R47194).</div></div>
        <div className="card"><div className="big">~300,000</div><div className="small muted">routine inspections a year: each bridge at least every 24 months (our arithmetic, not a published figure).</div></div>
        <div className="card"><div className="big">Mar 15, 2028</div><div className="small muted">every record recoded to the new national standard (SNBI) and verified, no temporary codes (FHWA memo, May 2022).</div></div>
      </div>

      <h2>The problem</h2>
      <ul>
        <li><strong>Inconsistent calls.</strong> 49 inspectors from 25 states rated the same bridges over a range of up to five ratings (FHWA reliability study, 2001; old 0-9 scale).</li>
        <li><strong>Calls made late.</strong> Photos and notes in the field, the condition call at the office from memory.</li>
        <li><strong>Missing evidence costs an access day.</strong> A CS3 section-loss call without a remaining-thickness measurement means going back; an under-bridge truck with operator runs $3,500 to $7,000 a day.</li>
      </ul>

      <h2>How it works</h2>
      <div className="grid2">
        <div className="card"><strong>1. Night before (cloud)</strong><p className="small">The cloud compiles one card per element: condition-state cells, the evidence each state needs, last cycle's call. About 300 to 1,200 tokens, cached on the phone.</p></div>
        <div className="card"><strong>2. Under the bridge (on-device)</strong><p className="small">The note ticks a live evidence checklist as you type. On a pause, the on-device model returns about 20 tokens of codes. Code applies the measured thresholds: the model can raise a call, never lower it.</p></div>
        <div className="card"><strong>3. Back in coverage (cloud)</strong><p className="small">The cloud re-reads every call with the photo, the full element text and past cycles, runs whole-record SNBI checks, and the program manager sees only the disagreements.</p></div>
      </div>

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

      <h2>Evaluation</h2>
      {rows ? (
        <div className="tablewrap"><table data-testid="eval">
          <thead><tr><th>System</th><th>Notes</th><th>CS3/CS4 recall</th><th>Exact CS</th><th>Within one</th><th>Missing-evidence recall</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.system}><td>{r.system}<div className="small muted">{r.note}</div></td><td>{r.n}</td><td>{pct(r.recall34)}</td><td>{pct(r.exact)}</td><td>{pct(r.within1)}</td><td>{pct(r.missingRecall)}</td></tr>)}</tbody>
        </table></div>
      ) : <p className="muted">Eval table not built yet (npm run eval:table).</p>}
      <p className="small muted">Notes are synthetic, written from the public Caltrans Bridge Element Inspection Manual condition-state cells and labelled with the cell they came from. Rows marked "not run" need a cloud key or a real phone; see the repo README.</p>

      <h2>Same engine, new card</h2>
      <p>Swap the bridge card for a HUD NSPIRE housing card and the same engine calls "outlet by tub cover missing, wires showing" as Electrical: Outlet, Switch / Exposed conductor / Life-threatening. <a href="/try" onClick={(e) => { e.preventDefault(); go("/try"); }}>Try it</a>.</p>
      <p className="small muted disclaimer">Demo data: every bridge, structure number and note in this app is invented. The app suggests; a certified inspector makes the call and a program manager certifies.</p>
    </main>
  );
}
