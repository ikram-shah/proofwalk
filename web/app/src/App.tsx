import { lazy, Suspense, useEffect, useState, type MouseEvent } from "react";
import Landing from "./Landing";
import { TopBar } from "./Shell";
import { AppBanner } from "./Banner";
// The app routes load on demand, so the overview and the eval report open fast.
// Each chunk, once loaded, is kept here and rendered directly: a lazy() component that suspends on first paint makes
// React hold the page back for up to 300 ms (its Suspense reveal throttle), even when the code arrived long before.
const mods: { Try?: typeof import("./Try"); District?: typeof import("./District"); Eval?: typeof import("./Eval") } = {};
const tryChunk = () => import("./Try").then((m) => (mods.Try = m));
const districtChunk = () => import("./District").then((m) => (mods.District = m));
const evalChunk = () => import("./Eval").then((m) => (mods.Eval = m));
const chunkFor = (p: Route["page"]) => (p === "try" ? tryChunk() : p === "district" || p === "report" ? districtChunk() : p === "eval" ? evalChunk() : null);
const Try = lazy(tryChunk);
const DistrictList = lazy(() => districtChunk().then((m) => ({ default: m.DistrictList })));
const BridgeReport = lazy(() => districtChunk().then((m) => ({ default: m.BridgeReport })));
const Settings = lazy(() => import("./Pages").then((m) => ({ default: m.Settings })));
const Eval = lazy(evalChunk); // the evals page carries its own matrix data
import { loadDistrict } from "./data";
import { getProvider } from "./ai";
import { runVisitReports, useStore } from "./store";
import { Icon, Mark, SiteFooter, Skel, Toasts } from "./ui";

// First load: fetch the page's code and the district data side by side instead of one after the other.
void chunkFor(route(location.pathname).page);

const hasChunk = (p: Route["page"]) => (p === "try" ? !!mods.Try : p === "district" || p === "report" ? !!mods.District : p === "eval" ? !!mods.Eval : true);
export function go(path: string) { history.pushState(null, "", path); window.dispatchEvent(new PopStateEvent("popstate")); scrollTo(0, 0); }
export const nav = (to: string) => (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.button === 1) return; e.preventDefault(); go(to); };
export const districtName = (org: string) => org.replace(/^district-/i, "District ") + " · San Jose";

type Route = { page: "landing" | "try" | "district" | "report" | "eval" | "settings" | "notfound"; id?: string };
export function route(path: string): Route {
  if (path === "/" || path === "") return { page: "landing" };
  if (/^\/try\/?$/.test(path)) return { page: "try" };
  const m = path.match(/^\/(?:district|review)(?:\/([^/]+))?\/?$/);
  if (m) return m[1] ? { page: "report", id: decodeURIComponent(m[1]) } : { page: "district" };
  if (/^\/(evals|eval|results|about)\/?$/.test(path)) return { page: "eval" };
  if (/^\/settings\/?$/.test(path)) return { page: "settings" };
  return { page: "notfound" };
}
const TITLES: Record<Route["page"], string> = { landing: "ProofWalk · Rate every bridge part by voice", try: "Try it · ProofWalk", district: "District dashboard · ProofWalk", report: "Bridge report · ProofWalk", eval: "Evals · ProofWalk", settings: "Settings · ProofWalk", notfound: "Page not found · ProofWalk" };

// Loading the district: a branded skeleton, a time limit, and a clear error with Retry. It never hangs silently.
type Boot = { s: "loading"; slow: boolean } | { s: "ready" } | { s: "error"; msg: string };
const SLOW_MS = 6000, GIVE_UP_MS = 20000;

export default function App() {
  const [path, setPath] = useState(location.pathname);
  const [boot, setBoot] = useState<Boot>({ s: "loading", slow: false });
  const [attempt, setAttempt] = useState(0);
  const online = useStore((s) => s.online);
  const loaded = useStore((s) => s.bridges.length > 0);
  useEffect(() => { const f = () => setPath(location.pathname); addEventListener("popstate", f); return () => removeEventListener("popstate", f); }, []);
  // Only the pages that show the district load it. The overview and the eval report never sign in or read Firestore,
  // so a visitor who only reads them leaves no anonymous account, member record or reads behind.
  const wantsData = ["try", "district", "report", "settings"].includes(route(path).page);
  useEffect(() => {
    if (!wantsData) return;
    let done = false; setBoot({ s: "loading", slow: false });
    const slow = setTimeout(() => { if (!done) setBoot({ s: "loading", slow: true }); }, SLOW_MS);
    const giveUp = setTimeout(() => { if (!done) { done = true; setBoot({ s: "error", msg: "The district is taking too long to load." }); } }, GIVE_UP_MS);
    loadDistrict(route(path).page !== "try").then(() => { if (!done) { done = true; setBoot({ s: "ready" }); } })
      .catch((e) => { console.error("ProofWalk: district data failed to load", e); if (!done) { done = true; setBoot({ s: "error", msg: "The district data could not be loaded." }); } })
      .finally(() => { clearTimeout(slow); clearTimeout(giveUp); });
    return () => { done = true; clearTimeout(slow); clearTimeout(giveUp); };
  }, [attempt, wantsData, path]);
  // Back in coverage: each finished visit gets its one report call.
  useEffect(() => { if (online && loaded) getProvider().then(({ provider }) => runVisitReports(provider)); }, [online, loaded]);
  const r = route(path);
  const [, chunkIn] = useState(0);
  useEffect(() => { if (!hasChunk(r.page)) chunkFor(r.page)?.then(() => chunkIn((x) => x + 1)); }, [r.page]);
  useEffect(() => { document.title = TITLES[r.page]; }, [r.page]);
  // Old links (/eval, /results, /about) land on /evals.
  useEffect(() => { if (/^\/(eval|results|about)\/?$/.test(path)) history.replaceState(null, "", "/evals" + location.hash); }, [path]);
  if (r.page === "landing") return <><TopBar page="landing" /><Landing /><Toasts /></>;
  if (r.page === "eval") return <><TopBar page="eval" />{mods.Eval ? <mods.Eval.default /> : <Suspense fallback={<BootSkeleton page="eval" slow={false} />}><Eval /></Suspense>}<SiteFooter /><Toasts /></>;
  const needsData = r.page === "try" || r.page === "district" || r.page === "report";
  let body;
  if (needsData && (!loaded || !hasChunk(r.page))) body = boot.s === "error" ? <BootError msg={boot.msg} retry={() => setAttempt((a) => a + 1)} /> : <BootSkeleton page={r.page} slow={boot.s === "loading" && boot.slow} />;
  else if (r.page === "try") body = mods.Try ? <mods.Try.default /> : <Try />;
  else if (r.page === "district") body = mods.District ? <mods.District.DistrictList /> : <DistrictList />;
  else if (r.page === "report") body = mods.District ? <mods.District.BridgeReport id={r.id!} /> : <BridgeReport id={r.id!} />;
  else if (r.page === "settings") body = <Settings />;
  else body = <NotFound />;
  // The dashboard and /try carry the disclaimer inside their own panels (both fill the window); every other page ends with it.
  const footer = r.page === "district" || r.page === "try" ? null : <SiteFooter />;
  return <><TopBar page={r.page} /><AppBanner /><Suspense fallback={<BootSkeleton page={r.page} slow={false} />}>{body}</Suspense>{footer}<Toasts /></>;
}

function BootSkeleton({ page, slow }: { page: Route["page"]; slow: boolean }) {
  const msg = page === "try" ? "Getting the inspector's phone ready" : page === "eval" ? "Loading the evals" : page === "settings" ? "Loading settings" : "Loading the district";
  if (page === "district") return (
    <div className="dash-skel" data-testid="loading" aria-busy="true" aria-label={msg}>
      <div><Skel w={180} h={24} /><Skel w={120} h={14} /><div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8 }}>{[0, 1, 2, 3].map((i) => <Skel key={i} h={52} r={10} />)}</div>
        <Skel h={150} r={14} />{[0, 1, 2, 3, 4].map((i) => <Skel key={i} h={40} r={10} />)}</div>
      <div><div className="boot"><div className="box"><Mark size={48} /><b>{msg}…</b>{slow && <p>Still working. The map and reports are on their way.</p>}<div className="bar"><i /></div></div></div></div>
    </div>
  );
  return <div className="boot" data-testid="loading" aria-busy="true"><div className="box"><Mark size={56} /><h2>{msg}…</h2>{slow ? <p>Still working. This can take a few seconds on a slow connection.</p> : null}<div className="bar"><i /></div></div></div>;
}
function BootError({ msg, retry }: { msg: string; retry: () => void }) {
  return <div className="boot" role="alert" data-testid="load-error"><div className="box"><Mark size={56} /><h2>{msg}</h2><p>Check your connection and try again. Nothing you did was lost.</p>
    <div style={{ display: "flex", gap: 8, marginTop: 8 }}><button className="btn primary" onClick={retry} data-testid="retry"><Icon n="sync" />Try again</button><a className="btn line" href="/" onClick={nav("/")}>Home</a></div></div></div>;
}
function NotFound() {
  return <div className="nf" data-testid="not-found"><div><div className="big">404</div><h1>This page isn't on the route</h1><p>The link may be old, or the bridge may have been renamed. Try the dashboard or search for a bridge.</p>
    <div className="row"><a className="btn primary" href="/district" onClick={nav("/district")}><Icon n="map" />Open the dashboard</a><a className="btn line" href="/" onClick={nav("/")}>Home</a></div></div></div>;
}
