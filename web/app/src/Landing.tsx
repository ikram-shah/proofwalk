import table from "../../../eval/results/TABLE.md?raw";
import { go } from "./App";

function EvalTable() {
  const lines = table.split("\n").filter((l) => l.startsWith("|"));
  const rows = lines.filter((l) => !/^\|\s*-/.test(l)).map((l) => l.split("|").slice(1, -1).map((c) => c.trim().replace(/`/g, "")));
  const note = table.split("\n").find((l) => l.startsWith("Guard stress set"));
  const intro = table.split("\n").find((l) => l.startsWith("Eval set"));
  if (!rows.length) return <p className="muted">Eval table not generated yet.</p>;
  return (
    <>
      {intro && <p className="muted small">{intro}</p>}
      <div className="tablewrap"><table><thead><tr>{rows[0].map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.slice(1).map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i} className={c === "pending" ? "muted" : ""}>{c}</td>)}</tr>)}</tbody></table></div>
      {note && <p className="muted small">{note}</p>}
    </>
  );
}

function HybridDiagram() {
  return (
    <svg viewBox="0 0 720 260" width="100%" role="img" aria-label="Hybrid flow: note to on-device structuring and guard on the phone; masked text to cloud review only after approval">
      <rect x="10" y="20" width="430" height="220" rx="12" fill="none" stroke="#3a424e" strokeWidth="2" />
      <text x="24" y="44" fontWeight="700">On the phone (works with no signal)</text>
      {[["Field note", 60], ["Guard (code)", 110], ["On-device model", 160], ["Confidence + deadlines (code)", 210]].map(([t, y]) => (
        <g key={t as string}><rect x="30" y={(y as number) - 22} width="250" height="34" rx="8" fill="#20262f" stroke="#5eb1ef" /><text x="44" y={(y as number) + 0}>{t}</text></g>
      ))}
      <rect x="300" y="88" width="120" height="44" rx="8" fill="#20262f" stroke="#f5c451" /><text x="312" y="108">Mask codes,</text><text x="312" y="124">phones, emails</text>
      <rect x="470" y="60" width="240" height="150" rx="12" fill="none" stroke="#3a424e" strokeWidth="2" />
      <text x="484" y="84" fontWeight="700">Cloud (after tech approves)</text>
      <text x="484" y="116">Second opinion: full rule pack</text>
      <text x="484" y="140">Close check: report + last year</text>
      <text x="484" y="164">Proposals only; tech accepts</text>
      <text x="484" y="188" className="small">Clock never resets</text>
      <path d="M420 110 H470" stroke="#f5c451" strokeWidth="3" markerEnd="url(#a)" />
      <defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#f5c451" /></marker></defs>
    </svg>
  );
}

export default function Landing() {
  return (
    <main className="stack">
      <h1>Draft the deficiency report in the riser room, with no signal.</h1>
      <p className="muted" style={{ fontSize: 18 }}>When sprinklers failed to operate, 61% of the time the system had been shut off. What the tech writes is what the fire marshal reads. RiserScribe turns a messy field note into structured findings on the phone, catches impairments with deterministic code, and attaches Florida deadlines. It drafts, never decides.</p>
      <div className="row"><button className="primary" onClick={() => go("/try")}>Try the sandbox</button><span className="muted small">Runs in the browser. No sign-in.</span></div>

      <h2>How it works</h2>
      <div className="grid2">
        <div className="card"><b>Note to findings, on-device</b><p className="muted">Firebase AI Logic hybrid inference prefers the on-device model (Gemini Nano on Android, Apple Foundation Models on iOS). At most 3 findings, under 256 output tokens, inside a 4K window.</p></div>
        <div className="card"><b>Impairment guard in code</b><p className="muted">A three-state guard (active, restored or test, ambiguous) runs before and after the model. The model can never lower it; only the tech's tap can.</p></div>
        <div className="card"><b>Confidence you can check</b><p className="muted">Labels come from five code checks, not model self-report: Ready to file, Check this, Needs your call.</p></div>
        <div className="card"><b>Cloud when it earns its place</b><p className="muted">Second opinion and close check need the full rule pack and last year's history, which exceed the on-device window. Text is masked and shown for approval first.</p></div>
      </div>
      <HybridDiagram />

      <h2>Deadlines are code, not a model</h2>
      <div className="tablewrap"><table><thead><tr><th>Class</th><th>Tag</th><th>Owner notice</th><th>AHJ notice</th></tr></thead><tbody>
        <tr><td>Impairment</td><td>Red</td><td>Immediately, within 24 hours</td><td>72 hours, if not corrected</td></tr>
        <tr><td>Critical</td><td>Red</td><td>Within 24 hours</td><td>30 days, if not corrected</td></tr>
        <tr><td>Noncritical</td><td>Yellow</td><td>30 days</td><td>90 days, if not corrected</td></tr>
        <tr><td>Observation</td><td>None</td><td>None</td><td>None</td></tr></tbody></table></div>
      <p className="muted small">Florida Rule 69A-46.041(4), effective 3/24/2026. No GREEN tag while deficiencies from a previous inspection remain (69A-46.041(4)(a)).</p>

      <h2>Eval</h2>
      <EvalTable />

      <p className="disclaimer">RiserScribe drafts, never decides. Every entry is reviewed and signed by the licensed technician. Rule lines are written in our own words with section references only; most are drafts awaiting practitioner review. Scope is sprinkler systems (NFPA 25). Fire alarm (NFPA 72) is next.</p>
      <p className="muted small">The 61% figure is from NFPA's U.S. Experience with Sprinklers (2017 to 2021).</p>
    </main>
  );
}
