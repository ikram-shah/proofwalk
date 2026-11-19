import { useEffect, useState } from "react";
import Landing from "./Landing";
import Sandbox from "./Sandbox";
import EvalWeb from "./EvalWeb";

export function go(path: string) { history.pushState(null, "", path); window.dispatchEvent(new PopStateEvent("popstate")); }

export default function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => { const f = () => setPath(location.pathname); addEventListener("popstate", f); return () => removeEventListener("popstate", f); }, []);
  return (
    <>
      <nav className="top" aria-label="Main">
        <span className="brand">RiserScribe</span>
        <a href="/" onClick={(e) => { e.preventDefault(); go("/"); }}>Overview</a>
        <a href="/try" onClick={(e) => { e.preventDefault(); go("/try"); }}>Try the sandbox</a>
      </nav>
      {path.startsWith("/try") ? (location.search.includes("eval=1") ? <EvalWeb /> : <Sandbox />) : <Landing />}
    </>
  );
}
