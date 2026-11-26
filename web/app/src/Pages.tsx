// /about: how it works, where each step runs, the results and the method (model names live here, not on work screens).
// /settings: the demo manager's profile and preferences (this browser only).
import { useState } from "react";
import { go, nav } from "./App";
import { initials, setProfile, useProfile } from "./Shell";
import { useStore } from "./store";
import { Icon, setTheme, toast, useTheme, type Theme } from "./ui";

// Eval v2, dev split (175 synthetic notes). Source: eval/results/v2/TABLES.md. Update from that file when new rows land.
const EVAL = [
  { system: "Gemini 3.5 Flash-Lite, then code checks", exact: "93.7% [89–96]", severe: "95.9%", missing: "97.5%", lead: true },
  { system: "Gemini 3.1 Flash-Lite, then code checks", exact: "92.6% [88–96]", severe: "94.8%", missing: "97.5%", lead: false },
  { system: "Code checks alone", exact: "86.9% [81–91]", severe: "83.5%", missing: "87.5%", lead: false },
  { system: "Keyword rules (baseline)", exact: "57.1% [50–64]", severe: "77.3%", missing: "65.0%", lead: false },
];

export function About() {
  return (
    <div className="doc" data-testid="about">
      <h1 className="h1">How ProofWalk works</h1>
      <p className="lede">The phone gets every detail at the bridge. The cloud sees what's changing across bridges and years. A person signs.</p>
      <section>
        <div className="split3">
          <div><Icon n="phone" /><b>On the phone, per part</b><span>Firebase AI Logic, hybrid: the on-device model first (<code>PREFER_ON_DEVICE</code>); with no signal, only the phone's model or code answers. One call per note, at most 128 output tokens, a fresh session each time.</span></div>
          <div><Icon n="cloud" /><b>In the cloud, per visit</b><span>One Gemini Flash-Lite call (<code>ONLY_IN_CLOUD</code>) after the inspector finishes a bridge: trends across past inspections, links between parts, record check, ranked repairs.</span></div>
          <div><Icon n="sign" /><b>At the office</b><span>The manager reads the report and signs. Nothing enters the record until a person signs, and a Severe part asks for the engineer first.</span></div>
        </div>
      </section>
      <section>
        <h2>Rules the code enforces</h2>
        <div className="split3">
          <div><Icon n="shield" /><b>Never lower than the numbers</b><span>The final rating is the highest of the model's, the measured one and the rule floor. The model can raise a rating, never lower it.</span></div>
          <div><Icon n="check" /><b>Confidence is computed</b><span>Whether a rating is ready, needs a check or needs the inspector's call is worked out in code from what the note gives.</span></div>
          <div><Icon n="file" /><b>Today's ratings win</b><span>A cloud report that gives a part a different condition than the inspector's rating today is not used; the code report stands in, labelled.</span></div>
        </div>
      </section>
      <section id="results">
        <h2>Results</h2>
        <div className="tablewrap"><table className="dt">
          <thead><tr><th>System</th><th className="r">Exact rating</th><th className="r">Poor or Severe caught</th><th className="r">Missing detail caught</th></tr></thead>
          <tbody>{EVAL.map((r) => <tr key={r.system} className={r.lead ? "lead" : ""}><td>{r.system}</td><td className="r num">{r.exact}</td><td className="r num">{r.severe}</td><td className="r num">{r.missing}</td></tr>)}</tbody>
        </table></div>
        <p style={{ marginTop: 12 }}>175 synthetic notes written from the public Caltrans Bridge Element Inspection Manual, 95% intervals in brackets; missing-detail rows use 40 notes with one detail removed. On the held-out split (348 notes), Gemini 3.5 Flash-Lite with the code checks scores 97.4% and misses no Poor or Severe part; code checks alone 85.3%, keyword rules 48.0%. Source: <code>eval/results/v2/TABLES.md</code>.</p>
        <p>The iPhone runs the same notes through Apple's on-device model from Settings › On-device check. It saves after every note, picks up where it stopped if the app is closed, and posts a notification when it's done.</p>
      </section>
      <section>
        <h2>Demo data</h2>
        <p>The San Jose roads, rail lines and waterways are real. Every structure, structure number, note and rating is invented. ProofWalk suggests; a certified inspector makes the call and a program manager signs off.</p>
        <div style={{ display: "flex", gap: 8, marginTop: 16, flexWrap: "wrap" }}><a className="btn primary" href="/try" onClick={nav("/try")}><Icon n="mic" />Try the phone</a><a className="btn line" href="/district" onClick={nav("/district")}>Open the dashboard</a></div>
      </section>
    </div>
  );
}

export function Settings() {
  const p = useProfile(); const theme = useTheme(); const source = useStore((s) => s.source);
  const [name, setName] = useState(p.name); const [role, setRole] = useState(p.role);
  const live = source === "live Firestore";
  return (
    <div className="page" data-testid="settings">
      <div className="crumbs"><a href="/district" onClick={nav("/district")}>Dashboard</a><Icon n="chev" />Settings</div>
      <h1 className="h1">Settings</h1>
      <div className="settings" style={{ marginTop: 24 }}>
        <nav aria-label="Settings sections"><a className="on" href="#profile"><Icon n="person" />Profile</a><a href="#prefs"><Icon n="gear" />Preferences</a><a href="#data"><Icon n="sync" />Data</a><a href="#about"><Icon n="info" />About</a></nav>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="panel" id="profile">
            <h3><Icon n="person" />Profile</h3>
            <div className="srow"><span style={{ display: "flex", gap: 14, alignItems: "center" }}><span className="avatar lg">{initials(name || "?")}</span><span><b>{p.name}</b><span>{p.role} · {p.district}</span></span></span></div>
            <div className="srow"><label htmlFor="pn"><b>Name</b><span>Shown on sign-offs in this browser.</span></label><input id="pn" type="text" value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="srow"><label htmlFor="pr"><b>Role</b></label><input id="pr" type="text" value={role} onChange={(e) => setRole(e.target.value)} /></div>
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}><button className="btn primary" disabled={name === p.name && role === p.role} onClick={() => { setProfile({ name: name.trim() || p.name, role: role.trim() || p.role }); toast("Profile saved", { tone: "ok" }); }}>Save changes</button></div>
          </div>
          <div className="panel" id="prefs">
            <h3><Icon n="gear" />Preferences</h3>
            <div className="srow"><span><b>Appearance</b><span>System follows your device.</span></span>
              <div className="seg" role="radiogroup" aria-label="Appearance">{(["system", "light", "dark"] as Theme[]).map((t) => <button key={t} role="radio" aria-checked={theme === t} aria-selected={theme === t} onClick={() => setTheme(t)} style={{ padding: "0 14px" }}>{t[0].toUpperCase() + t.slice(1)}</button>)}</div></div>
            <div className="srow"><span><b>Units</b><span>Crack widths and areas in reports.</span></span>
              <div className="seg" role="radiogroup" aria-label="Units">{(["us", "metric"] as const).map((u) => <button key={u} role="radio" aria-checked={p.units === u} aria-selected={p.units === u} onClick={() => setProfile({ units: u })} style={{ padding: "0 14px" }}>{u === "us" ? "US (in, ft)" : "Metric"}</button>)}</div></div>
          </div>
          <div className="panel" id="data">
            <h3><Icon n="sync" />Data</h3>
            <div className="srow"><span><b>District data</b><span>{live ? "Live: read from Firestore. The demo district can't be changed from here." : "Demo: the bundled district. Real places, invented bridges and ratings."}</span></span><span className={"badge" + (live ? " ok" : "")}>{live ? "Live" : "Demo"}</span></div>
            <div className="srow"><span><b>Start the demo again</b><span>Clears visits and sign-offs made in this browser.</span></span><button className="btn line sm" onClick={() => { location.assign("/district"); }}>Reset</button></div>
          </div>
          <div className="panel" id="about">
            <h3><Icon n="info" />About</h3>
            <div className="srow"><span><b>ProofWalk</b><span>Version 1.0.0 · web</span></span><a className="btn ghost sm" href="/about" onClick={nav("/about")}>How it works<Icon n="chev" /></a></div>
            <div className="srow"><span><b>Sign out</b><span>Demo only: there are no real accounts.</span></span><button className="btn line sm" onClick={() => { go("/"); toast("Signed out of the demo.", { icon: "out" }); }}><Icon n="out" />Sign out</button></div>
          </div>
        </div>
      </div>
    </div>
  );
}
