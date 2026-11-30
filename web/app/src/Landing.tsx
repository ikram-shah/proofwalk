// The overview, for a 10-second read: each section asks one question in its heading and answers with one visual.
// Hero (the real iPhone still), why it's hard, how it works (two lanes), the proof (the ladder, from the eval result files
// via src/Ladder.tsx, never typed), and the footer. The lanes end with the engineer signing. Roles, not names, beyond the two personas.
// Copy budget: under 290 words on the page (250 in docs/design/GUIDELINES.md, raised Nov 30 for the problem section).
import { nav } from "./App";
import { Ladder, leadLine, missLine } from "./Ladder";
import { EVAL } from "./evalData";
import { DISCLAIMER, Icon, Logo } from "./ui";

/** The public repository; a placeholder until it exists (HUMAN_TODO). */
export const REPO_URL: string = "";
/** The 3-minute video. Empty until it is published; the hero shows "Watch the 3-min video" once it is set. */
export const VIDEO_URL: string = "";

export default function Landing() {
  const { phone } = EVAL;
  const secs = ((phone.p50 ?? 0) / 1000).toFixed(1);
  return (
    <div className="site">
      <main className="lp">
        <div className="lwrap lp-top">
          <section className="lp-hero" aria-labelledby="lp-h1">
            <div className="eyebrow">AI-native bridge inspection</div>
            <h1 id="lp-h1">Every bridge part rated where it stands. Every repair ranked before it costs more.</h1>
            <p>An on-device model rates each part as the inspector talks, even where signal is spotty, and Gemini reasons across the whole visit and past inspections to rank the repairs the district engineer funds first.</p>
            <div className="cta">
              <a className="btn primary lg" href="/try" onClick={nav("/try")}><Icon n="mic" />Try it</a>
              <a className="btn line lg" href="/evals" onClick={nav("/evals")}><Icon n="chart" />See the evals</a>
              {VIDEO_URL && <a className="btn ghost lg" href={VIDEO_URL} data-testid="lp-video"><Icon n="play" />Watch the 3-min video</a>}
            </div>
          </section>
          <HeroVisual />
        </div>

        <section className="lsec lp-prob" aria-labelledby="lp-prob" data-testid="lp-problem">
          <div className="lwrap">
            <h2 id="lp-prob">Why is this hard today?</h2>
            <ul className="prob">
              <li><span className="pi"><Icon n="nosig" /></span>Spotty or no signal under bridges</li>
              <li><span className="pi"><Icon n="file" /></span>Notes typed up later, details lost</li>
              <li><span className="pi"><Icon n="sign" /></span>Engineers rank repairs by hand across hundreds of bridges</li>
            </ul>
          </div>
        </section>

        <section className="lsec alt" aria-labelledby="lp-how" data-testid="lp-how">
          <div className="lwrap">
            <h2 id="lp-how">How does it work?</h2>
            <div className="lanes">
              <div className="lane">
                <div className="lh"><b><Icon n="phone" />On the phone, offline</b><span className="fai">Firebase AI Logic · on-device: Apple's model on iPhone, Gemini Nano in Chrome</span></div>
                <ol><li>Speak a note</li><li>Rates the part in ~{secs} s</li><li>Asks for a missing detail</li></ol>
              </div>
              <div className="lane cl">
                <div className="lh"><b><Icon n="cloud" />In the cloud, once per visit</b><span className="fai">Firebase AI Logic · cloud: Gemini</span></div>
                <ol><li>Reads the visit and past inspections</li><li>Ranked repair report</li><li>Engineer signs</li></ol>
              </div>
            </div>
          </div>
        </section>

        <section className="lsec" aria-labelledby="lp-proof" data-testid="lp-proof">
          <div className="lwrap lp-proof">
            <div>
              <h2 id="lp-proof">Does it catch the dangerous parts?</h2>
              <p className="sub lead" data-testid="lp-lead">{leadLine()}</p>
              <a className="more" href="/evals" onClick={nav("/evals")}>See the evals<Icon n="chev" /></a>
            </div>
            <div>
              <p className="lcap">Missed, of {phone.severe.n}</p>
              <Ladder compact />
              <p className="sub" data-testid="lp-miss">{missLine()}</p>
            </div>
          </div>
        </section>

        <div className="lwrap">
          <footer className="lfoot">
            <div className="fr"><Logo size={24} /><nav><a href="/try" onClick={nav("/try")}>Try it</a><a href="/evals" onClick={nav("/evals")}>Evals</a>{REPO_URL ? <a href={REPO_URL}>Source code</a> : <span data-testid="repo-placeholder">Source code soon</span>}</nav></div>
            <p data-testid="disclaimer">{DISCLAIMER}</p>
            <p>Built with Firebase AI Logic hybrid inference: on-device first, cloud for reasoning.</p>
          </footer>
        </div>
      </main>
    </div>
  );
}

/** Both surfaces: the engineer's report in a browser window (a 1440px light-mode capture of /district/33-0338, sample data,
 *  web/app/public/img/hero-web.jpg) with the inspector's iPhone in front of its lower left. Phones and narrow windows: the phone only. */
function HeroVisual() {
  return (
    <div className="hero-vis" data-testid="hero-vis">
      <figure className="hv-web">
        <div className="bw" aria-hidden="true">
          <div className="bw-bar"><i /><i /><i /><span className="url">proofwalk.web.app/district</span></div>
          <img src="/img/hero-web.jpg" width={1600} height={1210} alt="" />
        </div>
        <figcaption>District engineer, on the web</figcaption>
      </figure>
      <figure className="hv-ph">
        <HeroPhone />
        <figcaption>Inspector, on the phone, offline</figcaption>
      </figure>
    </div>
  );
}

/** A real iPhone 17 frame (the same CSS as /try) around the real still: iPhone 17 in Airplane mode, the Deck on Lincoln Ave
 *  rated Fair, same as 2024, on the device (web/app/public/img/hero-phone.jpg; recording dot removed). */
function HeroPhone() {
  return (
    <div className="phwrap hero-ph">
      <i className="hw l act" aria-hidden="true" /><i className="hw l vu" aria-hidden="true" /><i className="hw l vd" aria-hidden="true" /><i className="hw r pw" aria-hidden="true" />
      <div className="ph">
        <div className="isl" />
        <img className="slot full" src="/img/hero-phone.jpg" width={785} height={1708}
          alt="The iPhone app in Airplane mode: the inspector's note on the deck, rated Fair on the device, same as 2024" />
        <div className="home" aria-hidden="true" />
      </div>
    </div>
  );
}
