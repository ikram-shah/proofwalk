// The overview: the story in under a minute. Problem, who it's for, how hybrid works, the result, then into the app or the eval.
// One medium per idea: an animated before/after for the problem, a three-station animation for hybrid, one chart for the result,
// and real iPhone and dashboard screens. Numbers come from src/evalData.ts (the eval result file).
import { useEffect, useState } from "react";
import { nav } from "./App";
import { EVAL, pct } from "./evalData";
import { EvalChart } from "./Eval";
import { DISCLAIMER, Icon, Logo, isDark, useTheme } from "./ui";

function useTick(n: number, ms: number) {
  const [i, setI] = useState(0);
  useEffect(() => { if (matchMedia("(prefers-reduced-motion: reduce)").matches) return; const t = setInterval(() => setI((x) => (x + 1) % n), ms); return () => clearInterval(t); }, [n, ms]);
  return [i, setI] as const;
}

export function SiteNav({ page }: { page: "landing" | "eval" }) {
  return (
    <header className="lnav">
      <a className="logo" href="/" onClick={nav("/")} aria-label="ProofWalk overview"><Logo size={30} /></a>
      <nav aria-label="Site">
        <a href="/" onClick={nav("/")} aria-current={page === "landing" ? "page" : undefined}>Overview</a>
        <a href="/district" onClick={nav("/district")}>Dashboard</a>
        <a href="/try" onClick={nav("/try")}>Try it</a>
        <a href="/eval" onClick={nav("/eval")} aria-current={page === "eval" ? "page" : undefined}>Eval report</a>
      </nav>
      <span className="sp" />
      <a className="btn primary sm" href="/district" onClick={nav("/district")} data-testid="open-app">Open the app</a>
    </header>
  );
}

export default function Landing() {
  const { phone, cloud, routed, code, keyword, n } = EVAL;
  return (
    <div className="site">
      <SiteNav page="landing" />
      <main>
        <div className="lwrap">
          <section className="lhero">
            <div>
              <span className="kick"><i className="dot" />Bridge inspection, voice first</span>
              <h1>Talk through the bridge. <em>Leave with the report.</em></h1>
              <p>Alex, the field inspector, talks; the phone rates each part, even with spotty signal. Sam, the district engineer, gets the report, ranked, with nothing to retype.</p>
              <div className="cta">
                <a className="btn primary lg" href="/try" onClick={nav("/try")}><Icon n="mic" />Try it: rate a part</a>
                <a className="btn line lg" href="/district" onClick={nav("/district")}><Icon n="map" />See the dashboard</a>
              </div>
            </div>
            <Shot />
          </section>
        </div>

        <section className="lsec" id="who">
          <div className="lwrap">
            <div className="eyebrow">Who it's for</div>
            <h2>Two people, one inspection.</h2>
            <div className="personas">
              <div className="persona"><span className="pi"><Icon n="phone" /></span><b>Alex, field inspector</b><span className="pw">iPhone app, under the bridge</span><p>Walks each part, talks through what they see, and leaves with every rating settled, even with no signal.</p><a className="btn ghost sm" href="/try" onClick={nav("/try")}>Try Alex's phone<Icon n="chev" /></a></div>
              <div className="persona"><span className="pi"><Icon n="map" /></span><b>Sam, district engineer</b><span className="pw">Web dashboard, at the office</span><p>Reviews and signs off each visit, sees what got worse, and decides which repairs get money first.</p><a className="btn ghost sm" href="/district" onClick={nav("/district")}>Open Sam's dashboard<Icon n="chev" /></a></div>
            </div>
          </div>
        </section>

        <section className="lsec alt" id="problem">
          <div className="lwrap">
            <div className="eyebrow">The problem</div>
            <h2>Inspections get written twice.</h2>
            <Before />
          </div>
        </section>

        <section className="lsec" id="how">
          <div className="lwrap">
            <div className="eyebrow">How hybrid works</div>
            <h2>The phone works under the bridge. The cloud works once signal is back.</h2>
            <Flow />
          </div>
        </section>

        <section className="lsec alt" id="results">
          <div className="lwrap">
            <div className="eyebrow">The result</div>
            <h2>The phone catches {pct(phone.severe.v, 0)} of Poor and Severe parts.</h2>
            <p className="lede">{n} held-out synthetic notes. The cloud is more exact ({pct(cloud.exact.v)}); the phone works without it.</p>
            <EvalChart compact rows={[keyword, code, phone, routed, cloud]} metrics={[{ key: "severe", label: "Poor or Severe caught" }, { key: "exact", label: "Exact rating" }]} />
            <p style={{ marginTop: 16 }}><a className="btn ghost sm" href="/eval" onClick={nav("/eval")}>Eval report: method and full table<Icon n="chev" /></a></p>
          </div>
        </section>

        <div className="lwrap">
          <div className="ctaband">
            <div><h2>See it in two minutes.</h2><p>Rate a sample bridge, then sign its report.</p></div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <a className="btn hv lg" href="/try" onClick={nav("/try")}><Icon n="mic" />Try it</a>
              <a className="btn line lg" href="/district" onClick={nav("/district")}>Dashboard</a>
              <a className="btn line lg" href="/eval" onClick={nav("/eval")}>Eval report</a>
            </div>
          </div>
          <footer className="lfoot">
            <div className="fr"><Logo size={24} /><nav><a href="/district" onClick={nav("/district")}>Dashboard</a><a href="/try" onClick={nav("/try")}>Try it</a><a href="/eval" onClick={nav("/eval")}>Eval report</a></nav></div>
            <p data-testid="disclaimer">{DISCLAIMER}</p>
            <p>ProofWalk suggests; a certified inspector makes the call and a person signs. Built with Firebase AI Logic.</p>
          </footer>
        </div>
      </main>
    </div>
  );
}

/** Real screens: the dashboard behind, the iPhone app in front (simulator captures from the iOS build), in the current theme. */
function Shot() {
  useTheme(); const m = isDark() ? "dark" : "light";
  return (
    <div className="shot">
      <div className="dashimg"><div className="chrome"><i /><i /><i /></div>
        <img src={`/img/dashboard-${m}.jpg`} alt="The district dashboard: what needs a decision and what to sign, on a map of San Jose" width={1280} height={720} />
      </div>
      <div className="phimg"><img src={`/img/iphone-rated-${m}.jpg`} alt="The iPhone app after rating a deck Fair: was Good in 2024, rated on this phone" width={600} height={1305} /></div>
      <span className="callout c1"><Icon n="phone" />Rated on the phone</span>
      <span className="callout c2"><Icon n="cloud" />1 cloud call per visit</span>
    </div>
  );
}

/** Today vs ProofWalk, one step at a time. */
const TODAY = [
  { i: "file", b: "Notes on paper or a tablet", s: "Under the bridge" },
  { i: "truck", b: "Drive back", s: "Detail missing? Come back another day" },
  { i: "kb", b: "Retype into BrM", s: "At the office, from notes and photos" },
];
const WITH = [
  { i: "mic", b: "Talk about each part", s: "Rated on the phone" },
  { i: "alert", b: "Asked for what's missing", s: "While still at the part" },
  { i: "sign", b: "Report waits at the office", s: "Read, sign, export" },
];
function Before() {
  const [i] = useTick(4, 1600);
  return (
    <div className="before" aria-label="Today: notes, drive back, retype. With ProofWalk: talk, answer the follow-up, sign.">
      {([["Today", TODAY, "was"], ["With ProofWalk", WITH, "pw"]] as const).map(([t, steps, cls]) => (
        <div key={t} className={"lane " + cls}>
          <div className="lt">{t}</div>
          <ol>{steps.map((s, k) => <li key={k} className={i >= k ? "on" : ""}><span className="li"><Icon n={s.i} /></span><b>{s.b}</b><span>{s.s}</span></li>)}</ol>
        </div>
      ))}
    </div>
  );
}

const STATIONS = [
  { cls: "", icon: "mic", where: "Under the bridge", b: "The phone rates each part", p: "On-device model plus code. Asks for the one missing detail.", tag: <span className="badge brand"><Icon n="phone" />Works with spotty signal</span> },
  { cls: "cl", icon: "cloud", where: "Signal is back", b: "One cloud call per visit", p: "Gemini compares past inspections and ranks the repairs.", tag: <span className="badge cloud"><Icon n="cloud" />Gemini 3.5 Flash-Lite</span> },
  { cls: "mg", icon: "sign", where: "At the office", b: "Sam, the engineer, decides", p: "What changed, what to fix first. Sam signs.", tag: <span className="badge ok"><Icon n="shield" />Nothing unsigned</span> },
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
  return <><div className={"stn " + s.cls + (on ? " on" : "")} onMouseEnter={pick} tabIndex={0} onFocus={pick}>
    <span className="si"><Icon n={s.icon} /></span><span className="where">{s.where}</span><b>{s.b}</b><p>{s.p}</p><span className="tagrow">{s.tag}</span></div>{after}</>;
}
