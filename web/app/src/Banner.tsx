// One line under the app's top bar when something is not as it should be: this browser is offline, the live district
// could not load (App Check, sign-in, network), or the cloud model did not answer. Each says what still works.
import { useEffect, useState } from "react";
import { useStore } from "./store";
import { Icon } from "./ui";

export function useOnline() {
  const [on, setOn] = useState(() => navigator.onLine);
  useEffect(() => { const f = () => setOn(navigator.onLine); addEventListener("online", f); addEventListener("offline", f); return () => { removeEventListener("online", f); removeEventListener("offline", f); }; }, []);
  return on;
}

/** Plain reason for a failed live load. */
function why(source: string): string {
  const m = source.toLowerCase();
  if (/app.?check|403|attestation|recaptcha/.test(m)) return "App Check refused this browser";
  if (/permission|insufficient|denied/.test(m)) return "the database refused the read";
  if (/took longer/.test(m)) return "it took too long";
  return "the connection failed";
}

export function AppBanner() {
  const online = useOnline();
  const source = useStore((s) => s.source);
  const cloudDown = useStore((s) => s.visits.some((v) => !v.seeded && /cloud model was unavailable/.test(v.reportBy?.modelId ?? "")));
  const [hidden, setHidden] = useState<string | null>(null);
  let key = "", text = "", tone = "info";
  if (!online) { key = "offline"; tone = "warn"; text = "This browser is offline. What's loaded still works; the map shows a sketch. The iPhone app is the offline path."; }
  else if (source.startsWith("seed (live load failed")) { key = "fallback"; text = `Live data didn't load (${why(source)}). Showing the demo district instead.`; }
  else if (cloudDown) { key = "cloud"; tone = "warn"; text = "The cloud model didn't answer (App Check or the daily limit). Reports are worked out in code and say so."; }
  if (!key || hidden === key) return null;
  return (
    <div className={"appbanner " + tone} role="status" data-testid="app-banner">
      <Icon n={key === "offline" ? "nosig" : key === "cloud" ? "cloud" : "info"} /><span>{text}</span>
      <button className="iconbtn" aria-label="Dismiss" onClick={() => setHidden(key)}><Icon n="x" /></button>
    </div>
  );
}
