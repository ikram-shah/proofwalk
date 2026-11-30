// The overview: what, who and why in five seconds. Hero with one phone, three steps, three numbers from the eval result
// file (src/evalData.ts, never typed), then what runs where, the engineer's report, and the disclaimer. Roles, not names.
// Copy budget: under 250 words on the page (docs/design/GUIDELINES.md).
import { nav } from "./App";
import { EVAL } from "./evalData";
import { DISCLAIMER, Icon, Logo, isDark, useTheme } from "./ui";

/** The public repository; a placeholder until it exists (HUMAN_TODO). */
const REPO_URL = "";
/** The hero still (web/app/public/img/hero-phone-{light,dark}.jpg) is a full iPhone screenshot. Until the real airplane-mode
 *  still is dropped in, the frame crops below the status bar so nothing on it contradicts "even offline". */
const HERO_STATUS_BAR = false;

export function SiteNav({ page }: { page: "landing" | "eval" }) {
  return (
    <header className="lnav">
      <a className="logo" href="/" onClick={nav("/")} aria-label="ProofWalk overview"><Logo size={30} /></a>
      <nav aria-label="Site">
        <a href="/" onClick={nav("/")} aria-current={page === "landing" ? "page" : undefined}>Overview</a>
        <a href="/eval" onClick={nav("/eval")} aria-current={page === "eval" ? "page" : undefined}>Results</a>
        <a href="/district" onClick={nav("/district")}>Engineer view</a>
      </nav>
      <span className="sp" />
      <a className="btn primary sm" href="/try" onClick={nav("/try")} data-testid="open-app">Try it</a>
    </header>
  );
}

export default function Landing() {
  const { phone } = EVAL;
  return (
    <div className="site">
      <SiteNav page="landing" />
      <main className="lp">
        <div className="lwrap lp-top">
          <div className="lp-copy">
            <section className="lp-hero" aria-labelledby="lp-h1">
              <div className="eyebrow">For state and city bridge inspection teams</div>
              <h1 id="lp-h1">Rate every bridge part by voice. Even offline.</h1>
              <p>The inspector talks. The phone rates each part on the device. One cloud call writes the report an engineer signs.</p>
              <div className="cta">
                <a className="btn primary lg" href="/try" onClick={nav("/try")}><Icon n="mic" />Try it in your browser</a>
                <a className="btn line lg" href="/eval" onClick={nav("/eval")}><Icon n="chart" />See the results</a>
              </div>
            </section>
            <section id="how" aria-label="How it works">
              <ol className="flow3">
                <li><span className="node"><Icon n="mic" /></span><b>Speak a note at the bridge</b></li>
                <li><span className="node"><Icon n="nosig" /></span><b>Phone rates it, no signal needed</b></li>
                <li><span className="node cl"><Icon n="cloud" /></span><b>Cloud writes the ranked repair report</b></li>
              </ol>
              <div className="scope" aria-hidden="true"><span>On the phone, offline</span><span className="cl">Cloud, once per visit</span></div>
            </section>
            <section className="stats" aria-label="Results" data-testid="lp-stats">
              <div><b className="num" data-testid="lp-caught">{phone.severe.k} of {phone.severe.n}</b><span>Poor or Severe parts caught offline</span></div>
              <div><b className="num" data-testid="lp-p50">{((phone.p50 ?? 0) / 1000).toFixed(1)} s</b><span>Median per part on iPhone 17</span></div>
              <div><b className="num">1</b><span>Cloud call per visit</span></div>
              <a className="more" href="/eval" onClick={nav("/eval")}>How we measured<Icon n="chev" /></a>
            </section>
          </div>
          <HeroPhone />
        </div>

        <section className="lsec alt">
          <div className="lwrap">
            <h2>What runs where</h2>
            <div className="where2">
              <div><h3><Icon n="phone" />On the phone, every part</h3><ul><li><Icon n="check" />Hears the note, pulls measurements</li><li><Icon n="check" />Asks for what's missing</li><li><Icon n="check" />Rates the part</li></ul></div>
              <div className="cl"><h3><Icon n="cloud" />In the cloud, once per visit</h3><ul><li><Icon n="check" />Trends against past inspections</li><li><Icon n="check" />Links between parts</li><li><Icon n="check" />Repairs ranked, most urgent first</li></ul></div>
            </div>
          </div>
        </section>

        <section className="lsec">
          <div className="lwrap lp-eng">
            <div className="eyebrow">For the bridge engineer</div>
            <h2>Read the ranked repairs. Sign.</h2>
            <EngineerShot />
          </div>
        </section>

        <div className="lwrap">
          <footer className="lfoot">
            <div className="fr"><Logo size={24} /><nav><a href="/try" onClick={nav("/try")}>Try it</a><a href="/eval" onClick={nav("/eval")}>Results</a>{REPO_URL ? <a href={REPO_URL}>Source code</a> : <span data-testid="repo-placeholder">Source code (link soon)</span>}</nav></div>
            <p data-testid="disclaimer">{DISCLAIMER}</p>
            <p>Built with Firebase AI Logic (hybrid).</p>
          </footer>
        </div>
      </main>
    </div>
  );
}

/** A real iPhone 17 frame (the same CSS as /try) around a swappable screenshot slot. */
function HeroPhone() {
  useTheme(); const m = isDark() ? "dark" : "light";
  return (
    <div className="phwrap hero-ph">
      <i className="hw l act" aria-hidden="true" /><i className="hw l vu" aria-hidden="true" /><i className="hw l vd" aria-hidden="true" /><i className="hw r pw" aria-hidden="true" />
      <div className="ph">
        <div className="isl" />
        <img className={"slot" + (HERO_STATUS_BAR ? " full" : "")} src={`/img/hero-phone-${m}.jpg`} width={785} height={1708}
          alt="The iPhone app, offline: the inspector's note on the deck, and the one detail the phone still asks for, the crack width" />
        <div className="home" aria-hidden="true" />
      </div>
    </div>
  );
}

/** The bridge report as the engineer sees it: ranked repairs and the sign-off bar (a crop of /district/33-0338, sample data). */
function EngineerShot() {
  useTheme(); const m = isDark() ? "dark" : "light";
  return (
    <figure className="engshot">
      <img src={`/img/report-${m}.jpg`} width={1018} height={584} alt="A bridge report: three repairs ranked most urgent first, with Send to repair queue and Sign off" />
      <figcaption>Each visit arrives ranked. Nothing enters the record unsigned.</figcaption>
    </figure>
  );
}
