import { useEffect, useState, type MouseEvent } from "react";
import Landing from "./Landing";
import Try from "./Try";
import Review from "./Review";
import { loadDistrict } from "./data";
import { getProvider } from "./ai";
import { getState, latestCalls, queue, runRechecks, useStore } from "./store";
import { Glyph, Icon } from "./ui";

export function go(path: string) { history.pushState(null, "", path); window.dispatchEvent(new PopStateEvent("popstate")); }
export const nav = (to: string) => (e: MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(to); };
/** Sidebar bridge click: the route page scrolls to that bridge and closes any open element. */
export const BRIDGE_EVENT = "pw:bridge";

export default function App() {
  const [path, setPath] = useState(location.pathname);
  const online = useStore((s) => s.online);
  const loaded = useStore((s) => s.bridges.length > 0);
  useEffect(() => { const f = () => setPath(location.pathname); addEventListener("popstate", f); return () => removeEventListener("popstate", f); }, []);
  useEffect(() => { loadDistrict(); }, []);
  // Back in coverage: drain the queue through the cloud re-check.
  useEffect(() => { if (online && loaded) getProvider().then(({ provider }) => runRechecks(provider)); }, [online, loaded]);
  const inApp = path.startsWith("/try") || path.startsWith("/review");
  useEffect(() => { document.title = path.startsWith("/try") ? "Route · ProofWalk" : path.startsWith("/review") ? "Review · ProofWalk" : "ProofWalk"; }, [path]);
  if (!inApp) return <Landing />;
  return (
    <div className="app">
      <Sidebar path={path} />
      {!loaded ? <main className="main"><div className="tb"><span className="crumb">Loading district data…</span></div></main> : path.startsWith("/try") ? <Try /> : <Review />}
    </div>
  );
}

function Sidebar({ path }: { path: string }) {
  const s = useStore((x) => x);
  const needs = queue(s).filter((r) => r.status === "DISAGREEMENT" || r.status === "RECORD_CONFLICT").length;
  const today = s.bridges.filter((b) => b.status === "today");
  const onRoute = path.startsWith("/try");
  const district = s.orgId.replace(/^district-/i, "District ");
  const pick = (id: string) => (e: MouseEvent) => { e.preventDefault(); if (!onRoute) go("/try"); setTimeout(() => window.dispatchEvent(new CustomEvent(BRIDGE_EVENT, { detail: id })), 0); };
  return (
    <nav className="side" aria-label="App">
      <div className="ws"><b><Icon n="bridge" /></b>{district}</div>
      <a className={"nv" + (!onRoute ? " on" : "")} href="/review" aria-current={!onRoute ? "page" : undefined} onClick={nav("/review")}><Icon n="inbox" />Review{needs > 0 && <span className="n num" aria-label={`${needs} need you`}>{needs}</span>}</a>
      <a className={"nv" + (onRoute ? " on" : "")} href="/try" aria-current={onRoute ? "page" : undefined} onClick={nav("/try")}><Icon n="clip" />Route</a>
      {today.map((b) => {
        const calls = latestCalls(getState(), b.id);
        const worst = calls.reduce<number | null>((m, c) => (c.cs && (!m || c.cs > m) ? c.cs : m), null);
        return (
          <a key={b.id} className="nv sub" href="/try" onClick={pick(b.id)} title={b.name}>
            <Glyph cs={worst} /><span className="mono">{b.id}</span><span className="n num">{calls.length}/{b.elements.length}</span>
          </a>
        );
      })}
      <div className="sf"><span className={"dot" + (s.online ? "" : " off")} />{!s.online ? "No signal" : s.source === "live Firestore" ? "Live Firestore" : "Demo data"}</div>
      <a className="ln" href="/" aria-label="About ProofWalk" title="About ProofWalk" onClick={nav("/")}><Icon n="ext" /><span className="lt">About ProofWalk</span></a>
    </nav>
  );
}
