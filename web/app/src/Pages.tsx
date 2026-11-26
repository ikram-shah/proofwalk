// /settings: the demo district engineer's profile and preferences (this browser only).
import { useState } from "react";
import { go, nav } from "./App";
import { initials, setProfile, useProfile } from "./Shell";
import { useStore } from "./store";
import { Icon, setTheme, toast, useTheme, type Theme } from "./ui";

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
            <div className="srow"><span><b>District data</b><span>{live ? "Live: read from Firestore. The demo district can't be changed from here." : "Demo: the bundled district. Real place names, sample bridges and ratings."}</span></span><span className={"badge" + (live ? " ok" : "")}>{live ? "Live" : "Demo"}</span></div>
            <div className="srow"><span><b>Start the demo again</b><span>Clears visits and sign-offs made in this browser.</span></span><button className="btn line sm" onClick={() => { location.assign("/district"); }}>Reset</button></div>
          </div>
          <div className="panel" id="about">
            <h3><Icon n="info" />About</h3>
            <div className="srow"><span><b>ProofWalk</b><span>Version 1.0.0 · web</span></span><a className="btn ghost sm" href="/eval" onClick={nav("/eval")}>Eval report<Icon n="chev" /></a></div>
            <div className="srow"><span><b>Sign out</b><span>Demo only: there are no real accounts.</span></span><button className="btn line sm" onClick={() => { go("/"); toast("Signed out of the demo.", { icon: "out" }); }}><Icon n="out" />Sign out</button></div>
          </div>
        </div>
      </div>
    </div>
  );
}
