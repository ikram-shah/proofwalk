// The app shell's top bar: logo, nav, bridge search, data badge, notifications and the account menu. Same on every app page.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { go, nav } from "./App";
import { rows, useStore, type State } from "./store";
import { CondChip, Icon, Logo, Menu, ThemeToggle, setTheme, toast, useTheme, type Theme } from "./ui";

// The demo district engineer's profile (this browser only; there are no real accounts in the demo).
export interface Profile { name: string; role: string; district: string; units: "us" | "metric" }
const DEF: Profile = { name: "Sam Rivera", role: "District engineer", district: "District 4 · San Jose", units: "us" };
// pw-profile-v2: the persona changed on Nov 26, so a profile saved under the old key is not read back.
let profile: Profile = (() => { try { return { ...DEF, ...JSON.parse(localStorage.getItem("pw-profile-v2") ?? "{}") }; } catch { return DEF; } })();
const psubs = new Set<() => void>();
export function setProfile(p: Partial<Profile>) { profile = { ...profile, ...p }; try { localStorage.setItem("pw-profile-v2", JSON.stringify(profile)); } catch { /* private mode */ } psubs.forEach((f) => f()); }
export function useProfile(): Profile { return useSyncExternalStore((f) => { psubs.add(f); return () => psubs.delete(f); }, () => profile); }
export const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

/** What Sam should hear about, newest first: urgent repairs to queue, reports just in, the sign-off pile. */
function notices(s: State) {
  const rs = rows(s); const out: { id: string; to: string; icon: string; tone: string; title: string; sub: string }[] = [];
  for (const r of rs) if (r.stage === "SIGN" && (r.worst === 4 || r.now > 0) && !s.notified.includes(r.bridge.id))
    out.push({ id: `eng-${r.bridge.id}`, to: `/district/${r.bridge.id}`, icon: "alert", tone: "k4", title: `${r.bridge.name} needs an urgent repair`, sub: "Severe part. Not in the repair queue yet." });
  for (const r of rs) if (r.visit && !r.visit.seeded && r.visit.report)
    out.push({ id: `in-${r.visit.inspectionId}`, to: `/district/${r.bridge.id}`, icon: "file", tone: "ok", title: `Report in: ${r.bridge.name}`, sub: "Sent from Alex's phone. Ready to sign." });
  const sign = rs.filter((r) => r.stage === "SIGN").length;
  if (sign) out.push({ id: `sign-${sign}`, to: "/district", icon: "sign", tone: "", title: `${sign} visit${sign === 1 ? "" : "s"} ready for sign-off`, sub: "Nothing enters the record until you sign." });
  return out;
}
const seenKey = "pw-seen";
const readSeen = (): string[] => { try { return JSON.parse(localStorage.getItem(seenKey) ?? "[]"); } catch { return []; } };

export function TopBar({ page }: { page: string }) {
  const site = page === "landing" || page === "eval"; // overview and results: no search, data badge, notifications or account
  const source = useStore((s) => s.source);
  const s = useStore((x) => x);
  const p = useProfile();
  const theme = useTheme();
  const live = source === "live Firestore";
  const loaded = s.bridges.length > 0;
  const list = loaded ? notices(s) : [];
  const [seen, setSeen] = useState(readSeen);
  const unread = list.filter((n) => !seen.includes(n.id)).length;
  const markRead = () => { const ids = [...new Set([...seen, ...list.map((n) => n.id)])]; setSeen(ids); try { localStorage.setItem(seenKey, JSON.stringify(ids)); } catch { /* private mode */ } };
  const tab = (to: string, label: string, icon: string, on: boolean) => <a className={on ? "on" : ""} aria-current={on ? "page" : undefined} href={to} onClick={nav(to)}><Icon n={icon} /><span className="lbl">{label}</span></a>;
  return (
    <header className="top">
      <a className="logo" href="/" onClick={nav("/")} aria-label="ProofWalk overview"><Logo size={28} /></a>
      {/* The one site nav, the same on every page. */}
      <nav aria-label="Site">
        {tab("/", "Overview", "home", page === "landing")}
        <span className="navsep" aria-hidden="true" />
        {tab("/try", "Try it", "mic", page === "try")}
        {tab("/district", "Engineer view", "map", page === "district" || page === "report")}
        <span className="navsep" aria-hidden="true" />
        {tab("/eval", "Results", "chart", page === "eval")}
      </nav>
      <span className="sp" />
      {site ? <ThemeToggle /> : <>
      {loaded && <Search s={s} />}
      <span className={"databadge" + (live ? "" : " demo")} title={live ? "Reading the demo district from Firestore. Every bridge, rating and report is sample data." : "Demo district: real place names, sample bridges and ratings"}><i className="dot" /><span className="lbl">{live ? "Live demo" : "Sample data"}</span></span>
      <Menu label={`Notifications${unread ? `, ${unread} new` : ""}`} button={<span className="iconbtn" onClick={markRead}><Icon n="bell" />{unread > 0 && <span className="count">{unread}</span>}</span>}>
        {(close) => <>
          <div className="lab">Notifications</div>
          {list.length === 0 && <div className="notif"><span className="ni"><Icon n="check" /></span><span><b>You're all caught up</b><span>New reports from the field show here.</span></span></div>}
          {list.map((n) => <a key={n.id} role="menuitem" className="notif" href={n.to} onClick={(e) => { nav(n.to)(e); close(); }}><span className={"ni " + n.tone}><Icon n={n.icon} /></span><span><b>{n.title}</b><span>{n.sub}</span></span></a>)}
        </>}
      </Menu>
      <Menu label="Account" button={<span className="avatar" data-testid="account">{initials(p.name)}</span>}>
        {(close) => <>
          <div className="mh"><span className="avatar lg">{initials(p.name)}</span><span><b>{p.name}</b><span>{p.role}</span></span></div>
          <hr />
          <a role="menuitem" href="/settings" onClick={(e) => { nav("/settings")(e); close(); }}><Icon n="person" />Profile</a>
          <a role="menuitem" href="/settings#prefs" onClick={(e) => { nav("/settings")(e); close(); }}><Icon n="gear" />Settings</a>
          <div className="lab">Appearance</div>
          <div className="seg3" role="radiogroup" aria-label="Appearance">
            {(["system", "light", "dark"] as Theme[]).map((t) => <button key={t} role="menuitemradio" aria-checked={theme === t} onClick={() => setTheme(t)}><Icon n={t === "system" ? "monitor" : t === "light" ? "sun" : "moon"} />{t[0].toUpperCase() + t.slice(1)}</button>)}
          </div>
          <hr />
          <button role="menuitem" onClick={() => { close(); go("/"); toast("Signed out of the demo. Open the app to come back.", { icon: "out" }); }}><Icon n="out" />Sign out</button>
        </>}
      </Menu>
      </>}
    </header>
  );
}

/** Bridge search: name or structure number. "/" or Cmd+K focuses it; arrows and Enter pick. */
function Search({ s }: { s: State }) {
  const [q, setQ] = useState(""); const [open, setOpen] = useState(false); const [i, setI] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  const rs = useMemo(() => rows(s), [s]);
  const hits = q.trim() ? rs.filter((r) => (r.bridge.name + " " + r.bridge.id).toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : [];
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !/INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName))) { e.preventDefault(); ref.current?.focus(); } };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);
  const pick = (id: string) => { setQ(""); setOpen(false); ref.current?.blur(); go(`/district/${id}`); };
  return (
    <div className="search" role="search">
      <Icon n="search" />
      <input ref={ref} value={q} placeholder="Search bridges" aria-label="Search bridges by name or number" data-testid="search"
        onChange={(e) => { setQ(e.target.value); setOpen(true); setI(0); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, hits.length - 1)); } if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); } if (e.key === "Enter" && hits[i]) pick(hits[i].bridge.id); if (e.key === "Escape") { setQ(""); ref.current?.blur(); } }} />
      {!q && <span className="kbd">/</span>}
      {open && q.trim() && <div className="res" role="listbox">
        {hits.length === 0 ? <div className="none">No bridge matches “{q}”.</div> : hits.map((r, k) => (
          <a key={r.bridge.id} role="option" aria-selected={k === i} className={k === i ? "on" : ""} href={`/district/${r.bridge.id}`} onMouseDown={(e) => { e.preventDefault(); pick(r.bridge.id); }}>
            <b>{r.bridge.name}</b><span className="id">{r.bridge.id}</span><CondChip cs={r.worst} size="sm" /></a>))}
      </div>}
    </div>
  );
}
