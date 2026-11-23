import { useEffect, useState } from "react";
import Landing from "./Landing";
import Try from "./Try";
import Review from "./Review";
import { loadDistrict } from "./data";
import { getProvider } from "./ai";
import { runRechecks, useStore } from "./store";

export function go(path: string) { history.pushState(null, "", path); window.dispatchEvent(new PopStateEvent("popstate")); }

export default function App() {
  const [path, setPath] = useState(location.pathname);
  const online = useStore((s) => s.online);
  const loaded = useStore((s) => s.bridges.length > 0);
  useEffect(() => { const f = () => setPath(location.pathname); addEventListener("popstate", f); return () => removeEventListener("popstate", f); }, []);
  useEffect(() => { loadDistrict(); }, []);
  // Back in coverage: drain the queue through the cloud re-check.
  useEffect(() => { if (online && loaded) getProvider().then(({ provider }) => runRechecks(provider)); }, [online, loaded]);
  const link = (to: string, label: string) => <a href={to} aria-current={path === to ? "page" : undefined} onClick={(e) => { e.preventDefault(); go(to); }}>{label}</a>;
  return (
    <>
      <nav className="top" aria-label="Main">
        <span className="brand">Element Call</span>
        {link("/", "Overview")}{link("/try", "Field flow")}{link("/review", "Review queue")}
      </nav>
      {!loaded && path !== "/" ? <main><p className="muted">Loading district data…</p></main> : path.startsWith("/try") ? <Try /> : path.startsWith("/review") ? <Review /> : <Landing />}
    </>
  );
}
