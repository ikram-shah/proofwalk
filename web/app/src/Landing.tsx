// Public landing page, outside the app shell.
import { nav } from "./App";
import { Icon, ThemeToggle } from "./ui";

// Eval v2, dev split (175 synthetic notes). Source: eval/results/v2/TABLES.md. Update from that file when the held-out model rows and the on-device run land.
const EVAL = [
  { system: "Gemini 3.5 Flash-Lite, then code checks", exact: "93.7% [89–96]", severe: "95.9%", missing: "97.5%", lead: true },
  { system: "Gemini 3.1 Flash-Lite, then code checks", exact: "92.6% [88–96]", severe: "94.8%", missing: "97.5%", lead: false },
  { system: "Code checks alone", exact: "86.9% [81–91]", severe: "83.5%", missing: "87.5%", lead: false },
  { system: "Keyword rules (baseline)", exact: "57.1% [50–64]", severe: "77.3%", missing: "65.0%", lead: false },
];

export default function Landing() {
  return (
    <div className="site">
      <header className="lnav">
        <a className="lg" href="/" onClick={nav("/")}><img className="lgi" src="/icon.svg" alt="" /><span>ProofWalk</span></a>
        <a href="#how">How it works</a><a href="#results">Results</a>
        <span className="sp" />
        <ThemeToggle />
        <a className="b" href="/district" onClick={nav("/district")}>Open the app</a>
      </header>
      <main>
        <section className="hero">
          <div>
            <h1>Talk through the bridge. Leave with the report.</h1>
            <p>ProofWalk is a bridge inspection app built for places with no signal. The inspector talks about each part, and the phone rates it on the spot, then asks for the one detail the rating still needs. When the bridge is done and signal is back, one cloud call reads the visit against past inspections and ranks the repairs for the manager to sign.</p>
            <div className="hb">
              <a className="b p" href="/try" onClick={nav("/try")}>Try the phone</a>
              <a className="b line" href="/district" onClick={nav("/district")}>See the district view</a>
            </div>
          </div>
          <div id="how" aria-label="How it works">
            <div className="stn"><div className="lab"><Icon n="mic" />Under the bridge, on the phone</div><b>Rates each part as you talk</b>
              <p>The on-device model turns a spoken note into a rating and writes a short follow-up question when a detail is missing. Code checks the numbers: the model can raise a rating, never lower it.</p></div>
            <div className="stn cl"><div className="lab"><Icon n="cloud" />Once per bridge, in the cloud</div><b>Writes the visit report</b>
              <p>One Gemini Flash-Lite call compares today with past inspections, links problems between parts, checks the record and ranks the repairs.</p></div>
            <div className="stn"><div className="lab"><Icon n="check" />At the office</div><b>The manager signs off</b>
              <p>The district view shows what changed and what to fix first. Nothing goes in the record until a person signs.</p></div>
          </div>
        </section>
        <section className="lsec">
          <div className="nums num">
            <div><b>624,193</b><span>US bridges in the 2025 National Bridge Inventory; 41,685 (6.7%) rated poor (CRS R47194).</span></div>
            <div><b>Mar 15, 2028</b><span>Every bridge record has to be recoded to the new national standard, SNBI, and verified (FHWA memo, May 2022).</span></div>
            <div><b>$3,500–7,000</b><span>A day of under-bridge truck and operator. A missing measurement can mean another day.</span></div>
          </div>
        </section>
        <section className="lsec">
          <h2>Why it splits this way</h2>
          <div className="tablewrap"><table>
            <thead><tr><th>Where</th><th>Why there</th></tr></thead>
            <tbody>
              <tr><td>Rating each part on the phone</td><td>Under a deck or in a box girder there is often no signal, and the missing detail has to be asked for while the lift is still under the span.</td></tr>
              <tr><td>One report per bridge in the cloud</td><td>Comparing today with years of past inspections, linking parts and checking the full record need more context than the phone's model holds. It runs once, after the visit, when signal is back.</td></tr>
              <tr><td>Sign-off by a person</td><td>The app suggests. A certified inspector makes the call and a program manager signs it.</td></tr>
            </tbody>
          </table></div>
          <p>In code: each part uses Firebase AI Logic with PREFER_ON_DEVICE, and with no signal only the phone's model or code answers. The visit report uses ONLY_IN_CLOUD. The final rating is the highest of the model's, the measured one and the rule floor, so the model can raise a rating but never lower it.</p>
        </section>
        <section className="lsec" id="results">
          <h2>Results</h2>
          <div className="tablewrap"><table data-testid="eval">
            <thead><tr><th>System</th><th className="r">Exact rating</th><th className="r">Poor or Severe caught</th><th className="r">Missing detail caught</th></tr></thead>
            <tbody>{EVAL.map((r) => <tr key={r.system} className={r.lead ? "lead" : ""}><td>{r.system}</td><td className="r num">{r.exact}</td><td className="r num">{r.severe}</td><td className="r num">{r.missing}</td></tr>)}</tbody>
          </table></div>
          <p>175 synthetic notes written from the public Caltrans Bridge Element Inspection Manual, with 95% intervals in brackets; missing-detail rows use 40 notes with one detail removed. On the held-out split (348 notes), Gemini 3.5 Flash-Lite with the code checks scores 97.4% and misses no Poor or Severe part, code checks alone 85.3%, keyword rules 48.0%. The phone's on-device run is not in yet. Source: eval/results/v2/TABLES.md in the repo.</p>
        </section>
        <footer className="lfoot">Demo data: the San Jose roads and waterways are real; every structure, structure number, note and rating is invented. The app suggests; a certified inspector makes the call and a program manager signs off.</footer>
      </main>
    </div>
  );
}
