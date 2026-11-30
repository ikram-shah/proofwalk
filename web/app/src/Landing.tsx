// The overview: what, who and why in five seconds. Hero with one phone, three steps, three numbers from the eval result
// file (src/evalData.ts, never typed), then the problem, what runs where, the engineer's report, and the disclaimer. Roles, not names.
// Copy budget: under 290 words on the page (250 in docs/design/GUIDELINES.md, raised Nov 30 for the problem section).
import { nav } from "./App";
import { EVAL } from "./evalData";
import { DISCLAIMER, Icon, Logo, isDark, useTheme } from "./ui";

/** The public repository; a placeholder until it exists (HUMAN_TODO). */
export const REPO_URL: string = "";
/** The hero still (web/app/public/img/hero-phone-{light,dark}.jpg) is a full iPhone screenshot. Until the real airplane-mode
 *  still is dropped in, the frame crops below the status bar so nothing on it contradicts "even offline". */
const HERO_STATUS_BAR = false;

export default function Landing() {
  const { phone } = EVAL;
  return (
    <div className="site">
      <main className="lp">
        <div className="lwrap lp-top">
          <div className="lp-copy">
            <section className="lp-hero" aria-labelledby="lp-h1">
              <div className="eyebrow">AI-native field inspection for state and city bridge teams</div>
              <h1 id="lp-h1">Rate every bridge part by voice. Even offline.</h1>
              <p>The inspector talks. The phone rates each part offline. One Gemini call ranks the repairs to sign.</p>
              <div className="cta">
                <a className="btn primary lg" href="/try" onClick={nav("/try")}><Icon n="mic" />Try it in your browser</a>
                <a className="btn line lg" href="/evals" onClick={nav("/evals")}><Icon n="chart" />See the evals</a>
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
              <div><b className="num" data-testid="lp-caught">{Math.round((phone.severe.k / phone.severe.n) * 100)}%</b><span>of Poor or Severe parts flagged offline <span className="nw" data-testid="lp-caught-n">({phone.severe.k} of {phone.severe.n})</span></span></div>
              <div><b className="num" data-testid="lp-p50">{((phone.p50 ?? 0) / 1000).toFixed(1)} s</b><span>Median per part on iPhone 17</span></div>
              <div data-testid="lp-reason"><b className="num">1 call</b><span>Gemini reads the visit and past inspections, ranks repairs</span></div>
              <a className="more" href="/evals" onClick={nav("/evals")}>How we measured<Icon n="chev" /></a>
            </section>
          </div>
          <HeroPhone />
        </div>

        <section className="lsec lp-prob" aria-labelledby="lp-prob" data-testid="lp-problem">
          <div className="lwrap">
            <h2 id="lp-prob">Alex, a state bridge inspector</h2>
            <ul className="prob">
              <li><Icon n="nosig" />No signal under the deck.</li>
              <li><Icon n="file" />Notes typed up later, at the office.</li>
              <li><Icon n="sign" />Sam, the engineer, ranks repairs by hand from them.</li>
            </ul>
          </div>
        </section>

        <section className="lsec alt">
          <div className="lwrap">
            <h2>What runs where</h2>
            <div className="where2">
              <div><h3><Icon n="phone" />On the phone, every part</h3><ul><li><Icon n="check" />Pulls measurements from the note</li><li><Icon n="check" />Asks for what's missing</li><li><Icon n="check" />Rates the part</li></ul></div>
              <div className="cl"><h3><Icon n="cloud" />In the cloud, once per visit</h3><ul><li><Icon n="check" />Trends against past inspections</li><li><Icon n="check" />Links between parts</li><li><Icon n="check" />Repairs ranked, most urgent first</li></ul></div>
            </div>
          </div>
        </section>

        <section className="lsec">
          <div className="lwrap lp-eng">
            <div>
              <div className="eyebrow">For the bridge engineer</div>
              <h2>Read the ranked repairs. Sign.</h2>
              <a className="more" href="/district/33-0338" onClick={nav("/district/33-0338")}>Open a sample report<Icon n="chev" /></a>
            </div>
            <ReportCard />
          </div>
        </section>

        <div className="lwrap">
          <footer className="lfoot">
            <div className="fr"><Logo size={24} /><nav><a href="/try" onClick={nav("/try")}>Try it</a><a href="/evals" onClick={nav("/evals")}>Evals</a>{REPO_URL ? <a href={REPO_URL}>Source code</a> : <span data-testid="repo-placeholder">Source code (link soon)</span>}</nav></div>
            <p data-testid="disclaimer">{DISCLAIMER}</p>
            <p>Built with Firebase AI Logic hybrid inference: on-device first, cloud for reasoning.</p>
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

/** The engineer's view, drawn for the page (not a screenshot): the visit's ranked repairs and the one action, Sign off.
 *  Sample content from the demo report for Julian St over Caltrain (33-0338), labelled as a sample. */
const REPAIRS = [
  { t: "Fix the exposed rebar on the deck", cs: 4, w: "Severe", when: "First" },
  { t: "Reseal the joint", cs: 3, w: "Poor", when: "Next" },
  { t: "Fix the spall on the pier cap", cs: 2, w: "Fair", when: "Next" },
];
function ReportCard() {
  return (
    <div className="rcard2" aria-label="Sample report: three repairs ranked most urgent first, and Sign off" role="img">
      <div className="rc-h"><b>Julian St over Caltrain</b><span className="cchip k4"><i />Severe</span></div>
      <div className="rc-l">Ranked repairs</div>
      <ol>{REPAIRS.map((r, k) => (
        <li key={k}><span className="n">{k + 1}</span><b>{r.t}</b><span className={"cchip k" + r.cs}><i />{r.w}</span><span className={"tag " + (r.when === "First" ? "now" : "soon")}>{r.when}</span></li>
      ))}</ol>
      <div className="rc-f"><span>Sample report</span><span className="btn primary sm" aria-hidden="true"><Icon n="sign" />Sign off</span></div>
    </div>
  );
}
