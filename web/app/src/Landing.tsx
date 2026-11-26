// Public landing page: a product site with little text. Hero with real product shots, the three-station diagram,
// a looping one-part demo, visual stats and the headline result. Details live on /about.
import { useEffect, useState } from "react";
import { nav } from "./App";
import { CondBar, Icon, Logo, ThemeToggle, isDark, useTheme } from "./ui";

// Eval v2, dev split (175 synthetic notes). Source: eval/results/v2/TABLES.md. Model names stay on /about.
const RESULTS = [
  { label: "ProofWalk: model + code checks", v: 93.7, lead: true },
  { label: "Code checks alone", v: 86.9 },
  { label: "Keyword rules (baseline)", v: 57.1 },
];

function useTick(n: number, ms: number) {
  const [i, setI] = useState(0);
  useEffect(() => { if (matchMedia("(prefers-reduced-motion: reduce)").matches) return; const t = setInterval(() => setI((x) => (x + 1) % n), ms); return () => clearInterval(t); }, [n, ms]);
  return [i, setI] as const;
}

export default function Landing() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { const f = () => setScrolled(scrollY > 8); addEventListener("scroll", f, { passive: true }); return () => removeEventListener("scroll", f); }, []);
  return (
    <div className="site">
      <header className={"lnav" + (scrolled ? " scrolled" : "")}>
        <a className="logo" href="/" onClick={nav("/")}><Logo size={30} /></a>
        <a href="#how">How it works</a><a href="#demo">Demo</a><a href="#results">Results</a><a href="/about" onClick={nav("/about")}>About</a>
        <span className="sp" />
        <ThemeToggle />
        <a className="btn line sm" href="/try" onClick={nav("/try")}>Try the phone</a>
        <a className="btn primary sm" href="/district" onClick={nav("/district")} data-testid="open-app">Open the app</a>
      </header>
      <main>
        <div className="lwrap">
          <section className="lhero">
            <div>
              <span className="kick"><i className="dot" />Bridge inspection, voice first</span>
              <h1>Talk through the bridge. <em>Leave with the report.</em></h1>
              <p>The phone rates every part as you talk, with no signal. Once per visit, the cloud sees what's changing and ranks the repairs.</p>
              <div className="cta">
                <a className="btn primary lg" href="/try" onClick={nav("/try")}><Icon n="mic" />Try the inspector's phone</a>
                <a className="btn line lg" href="/district" onClick={nav("/district")}>See the dashboard</a>
              </div>
              <div className="proof"><span><Icon n="check" />Works with no signal</span><span><Icon n="check" />One cloud call per visit</span><span><Icon n="check" />A person signs every record</span></div>
            </div>
            <Shot />
          </section>
        </div>

        <section className="lsec alt" id="how">
          <div className="lwrap">
            <div className="eyebrow">How it works</div>
            <h2>The phone gets every detail at the bridge. The cloud sees what's changing across bridges and years.</h2>
            <Flow />
          </div>
        </section>

        <section className="lsec" id="demo">
          <div className="lwrap">
            <div className="eyebrow">One part, start to finish</div>
            <h2>Under the deck, with no bars.</h2>
            <Loop />
          </div>
        </section>

        <section className="lsec alt">
          <div className="lwrap">
            <div className="eyebrow">Why it matters</div>
            <h2>Hundreds of thousands of bridges, short crews, and a recoding deadline.</h2>
            <Stats />
          </div>
        </section>

        <section className="lsec" id="results">
          <div className="lwrap">
            <div className="eyebrow">Results</div>
            <h2>Rates like the manual says.</h2>
            <p className="lede">Exact condition on 175 inspection notes written from the public Caltrans element manual. Poor or Severe parts caught: 95.9%.</p>
            <div className="bars" data-testid="eval">
              {RESULTS.map((r) => <div key={r.label} className={"bar" + (r.lead ? " lead" : "")}><span>{r.label}</span><span className="bt"><i style={{ width: `${r.v}%` }} /></span><b>{r.v}%</b></div>)}
            </div>
            <p style={{ marginTop: 20 }}><a className="btn ghost sm" href="/about#results" onClick={nav("/about")}>Full results and method<Icon n="chev" /></a></p>
          </div>
        </section>

        <div className="lwrap">
          <div className="ctaband">
            <div><h2>Try it in your browser.</h2><p>No sign-up. Turn off signal, talk about a part, watch the report land.</p></div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <a className="btn hv lg" href="/try" onClick={nav("/try")}><Icon n="mic" />Try the phone</a>
              <a className="btn line lg" href="/district" onClick={nav("/district")}>Open the dashboard</a>
            </div>
          </div>
          <footer className="lfoot">
            <div className="fr"><Logo size={24} /><nav><a href="/try" onClick={nav("/try")}>Phone</a><a href="/district" onClick={nav("/district")}>Dashboard</a><a href="/about" onClick={nav("/about")}>How it works</a></nav></div>
            <p>Demo data: the San Jose roads and waterways are real; every structure, number, note and rating is invented. ProofWalk suggests; a certified inspector makes the call and a program manager signs off. Built with Firebase AI Logic.</p>
          </footer>
        </div>
      </main>
    </div>
  );
}

/** Real product shots: the dashboard behind, the inspector's phone in front, each in the current theme. */
function Shot() {
  useTheme(); const m = isDark() ? "dark" : "light";
  return (
    <div className="shot" aria-label="The ProofWalk dashboard and the inspector's phone">
      <div className="dashimg"><div className="chrome"><i /><i /><i /></div>
        <img src={`/img/dashboard-${m}.jpg`} alt="District dashboard: what needs a decision and what to sign, on a map of San Jose" width={1280} height={720} />
      </div>
      <div className="phimg"><img src={`/img/phone-${m}.jpg`} alt="The inspector's phone after rating a deck Fair" width={393} height={852} /></div>
      <span className="callout c1"><Icon n="phone" />Rated on this phone · no signal</span>
      <span className="callout c2"><Icon n="cloud" />1 cloud call per visit</span>
    </div>
  );
}

const STATIONS = [
  { cls: "", icon: "mic", where: "At the bridge · no signal", b: "Talk. The phone rates it.", p: "Pulls out the measurements, asks for the one missing detail, rates Good to Severe.", tag: <span className="badge brand"><Icon n="phone" />On this phone</span> },
  { cls: "cl", icon: "cloud", where: "Once per visit · signal back", b: "One call writes the report.", p: "Compares past inspections, links problems between parts, ranks the repairs.", tag: <span className="badge cloud"><Icon n="cloud" />1 cloud call</span> },
  { cls: "mg", icon: "sign", where: "At the office", b: "A person signs.", p: "What's getting worse, what to fix first. Nothing enters the record unsigned.", tag: <span className="badge ok"><Icon n="shield" />Signed by a person</span> },
];
function Flow() {
  const [i, setI] = useTick(3, 2600);
  const hand = (k: number, label: string) => <div className={"hand" + (i === k ? " on" : "")} aria-hidden="true"><svg viewBox="0 0 72 16"><path d="M4 8h64" /><circle cx="8" cy="8" r="4" /></svg>{label}</div>;
  return (
    <div className="flow">
      {STATIONS.map((s, k) => <FlowStation key={k} s={s} on={i === k} pick={() => setI(k)} after={k < 2 ? hand(k, k === 0 ? "Saved on phone" : "Report") : null} />)}
    </div>
  );
}
function FlowStation({ s, on, pick, after }: { s: (typeof STATIONS)[number]; on: boolean; pick: () => void; after: React.ReactNode }) {
  return <><button className={"stn " + s.cls + (on ? " on" : "")} onMouseEnter={pick} onFocus={pick}>
    <span className="si"><Icon n={s.icon} /></span><span className="where">{s.where}</span><b>{s.b}</b><p>{s.p}</p><span className="tagrow">{s.tag}</span></button>{after}</>;
}

const LOOP = [
  { b: "Hold and talk", s: "Say what you see. No signal needed." },
  { b: "It asks for the one missing detail", s: "Written by the on-device model." },
  { b: "Rated on the spot", s: "Good, Fair, Poor or Severe, with what it read." },
  { b: "Saved on the phone", s: "Sends with the visit when signal returns." },
];
function Loop() {
  const [i, setI] = useTick(5, 2200); const st = Math.min(i, 3);
  return (
    <div className="loop">
      <div className="minph" aria-hidden="true">
        <div className="mh"><b>Deck</b><span className="pill"><Icon n="nosig" />No signal</span></div>
        <div className="last">Last time, 2024: <b style={{ color: "var(--good)" }}>Good</b>. No cracking.</div>
        <div className={"b me" + (i >= 0 ? " show" : "")}>Map cracking in span 2, about 40 square feet.</div>
        <div className={"b ai" + (i >= 1 ? " show" : "")}><small><Icon n="phone" />On this phone</small>How wide is the widest crack?</div>
        <div className={"b me" + (i >= 2 ? " show" : "")}>About two hundredths of an inch.</div>
        <div className={"rc" + (i >= 2 ? " show" : "")}><div className="w">Fair</div><CondBar cs={2} /><span className="on"><Icon n="phone" />Rated on this phone · 1.2 s</span></div>
        <div className={"mic" + (i === 0 || i === 2 ? " on" : "")}><Icon n="mic" /></div>
      </div>
      <ol className="lsteps">
        {LOOP.map((x, k) => <li key={k} className={st === k ? "on" : ""} onClick={() => setI(k)}><span className="n">{k + 1}</span><span><b>{x.b}</b><span>{x.s}</span></span></li>)}
      </ol>
    </div>
  );
}

function Stats() {
  const end = new Date("2028-03-15T00:00:00"); const now = new Date();
  const months = Math.max(0, (end.getFullYear() - now.getFullYear()) * 12 + end.getMonth() - now.getMonth());
  const days = Math.max(0, Math.round((end.getTime() - now.getTime()) / 864e5));
  return (
    <div className="stats">
      <div className="stat">
        <div className="sv"><span className="si"><Icon n="bridge" /></span><b>624,193</b></div>
        <span className="sl">US bridges. 6.7% are rated poor.</span>
        <div className="waffle" role="img" aria-label="About 7 in 100 bridges rated poor">{Array.from({ length: 100 }, (_, k) => <i key={k} className={k >= 93 ? "p" : ""} />)}</div>
        <span className="src">National Bridge Inventory 2025 (CRS R47194)</span>
      </div>
      <div className="stat">
        <div className="sv"><span className="si"><Icon n="cal" /></span><b>Mar 15, 2028</b></div>
        <span className="sl">Every bridge record recoded to the new national standard.</span>
        <div className="countdown"><div><b>{Math.floor(months / 12)}</b><span>years</span></div><div><b>{months % 12}</b><span>months</span></div><div><b>{days.toLocaleString("en-US")}</b><span>days</span></div></div>
        <span className="src">FHWA SNBI memo, May 2022</span>
      </div>
      <div className="stat">
        <div className="sv"><span className="si"><Icon n="truck" /></span><b>$3,500–7,000</b></div>
        <span className="sl">One day of under-bridge truck and crew. A missed detail means a second day.</span>
        <div className="costbar" aria-hidden="true"><span className="a">Day 1</span><span className="b2">Day 2, return trip</span></div>
        <span className="src">Typical snooper truck day rates</span>
      </div>
    </div>
  );
}
