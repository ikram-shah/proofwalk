import { useEffect, useState, type MouseEvent } from "react";
import Landing from "./Landing";
import Try from "./Try";
import { DistrictList, BridgeReport } from "./District";
import { loadDistrict } from "./data";
import { getProvider } from "./ai";
import { runVisitReports, useStore } from "./store";
import { Icon, ThemeToggle } from "./ui";

export function go(path: string) { history.pushState(null, "", path); window.dispatchEvent(new PopStateEvent("popstate")); scrollTo(0, 0); }
export const nav = (to: string) => (e: MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(to); };
export const districtName = (org: string) => org.replace(/^district-/i, "District ") + " · San Jose";

export default function App() {
  const [path, setPath] = useState(location.pathname);
  const online = useStore((s) => s.online);
  const loaded = useStore((s) => s.bridges.length > 0);
  useEffect(() => { const f = () => setPath(location.pathname); addEventListener("popstate", f); return () => removeEventListener("popstate", f); }, []);
  useEffect(() => { loadDistrict().catch((e) => console.error("ProofWalk: district data failed to load", e)); }, []);
  // Back in coverage: each finished visit gets its one report call.
  useEffect(() => { if (online && loaded) getProvider().then(({ provider }) => runVisitReports(provider)); }, [online, loaded]);
  const onTry = path.startsWith("/try");
  const onDistrict = path.startsWith("/district") || path.startsWith("/review");
  const bridgeId = path.match(/^\/(?:district|review)\/([^/]+)/)?.[1] ?? null;
  useEffect(() => { document.title = onTry ? "Phone · ProofWalk" : onDistrict ? "District · ProofWalk" : "ProofWalk"; }, [onTry, onDistrict]);
  if (!onTry && !onDistrict) return <Landing />;
  return (
    <>
      <TopBar tab={onTry ? "try" : "district"} />
      {!loaded ? <div className="page quiet">Loading the district…</div> : onTry ? <Try /> : bridgeId ? <BridgeReport id={decodeURIComponent(bridgeId)} /> : <DistrictList />}
    </>
  );
}

function TopBar({ tab }: { tab: "try" | "district" }) {
  const source = useStore((s) => s.source);
  return (
    <header className="top">
      <a className="lg" href="/" onClick={nav("/")}><img className="lgi" src="/icon.svg" alt="" /><span>ProofWalk</span></a>
      <nav className="tabs" aria-label="App">
        <a className={tab === "district" ? "on" : ""} aria-current={tab === "district" ? "page" : undefined} href="/district" onClick={nav("/district")}>District</a>
        <a className={tab === "try" ? "on" : ""} aria-current={tab === "try" ? "page" : undefined} href="/try" onClick={nav("/try")}>Phone</a>
      </nav>
      <div className="r">
        <span className="src">{source === "live Firestore" ? "Live data" : source.startsWith("seed") ? "Demo: real places, invented bridges" : ""}</span>
        <a href="/" onClick={nav("/")}>About</a>
        <ThemeToggle />
      </div>
    </header>
  );
}
