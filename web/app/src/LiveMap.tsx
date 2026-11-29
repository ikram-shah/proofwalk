// The district map: MapLibre on OpenFreeMap vector tiles (free, no key), styled down to water, freeways and a few place names in
// ProofWalk's colours. Pins sit at each bridge's crossing. With no network or no WebGL, the caller shows the drawn sketch instead.
import { useEffect, useRef, useState } from "react";
import type { Map as MLMap, Marker, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { nav } from "./App";
import { POINTS } from "./places";
import type { Row } from "./store";
import { Cond } from "./ui";

const OFM = "https://tiles.openfreemap.org";
const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

function style(route: [number, number][]): StyleSpecification {
  const land = css("--map-land"), water = css("--map-water"), river = css("--map-river"), road = css("--map-road"), t2 = css("--t2"), t3 = css("--t3"), navy = css("--brand");
  return {
    version: 8,
    glyphs: `${OFM}/fonts/{fontstack}/{range}.pbf`,
    sources: {
      omt: { type: "vector", url: `${OFM}/planet` },
      route: { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: route } } },
    },
    layers: [
      { id: "land", type: "background", paint: { "background-color": land } },
      { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": water } },
      { id: "river", type: "line", source: "omt", "source-layer": "waterway", filter: ["in", ["get", "class"], ["literal", ["river", "stream", "canal"]]],
        paint: { "line-color": river, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.8, 14, 2] } },
      { id: "roads", type: "line", source: "omt", "source-layer": "transportation", filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk"]]],
        layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": road, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1.5, 14, 5] } },
      { id: "route", type: "line", source: "route", layout: { "line-cap": "round" }, paint: { "line-color": navy, "line-width": 2, "line-dasharray": [2, 2], "line-opacity": 0.85 } },
      { id: "shields", type: "symbol", source: "omt", "source-layer": "transportation_name", filter: ["all", ["has", "ref"], ["in", ["get", "class"], ["literal", ["motorway", "trunk"]]]],
        layout: { "text-field": ["get", "ref"], "text-font": ["Noto Sans Bold"], "text-size": 10, "symbol-placement": "line", "symbol-spacing": 400 },
        paint: { "text-color": t2, "text-halo-color": land, "text-halo-width": 2 } },
      { id: "places", type: "symbol", source: "omt", "source-layer": "place", filter: ["in", ["get", "class"], ["literal", ["city", "town"]]],
        layout: { "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-letter-spacing": 0.04 },
        paint: { "text-color": t3, "text-halo-color": land, "text-halo-width": 1.5 } },
    ],
  };
}

/** Returns false (once) if the live map can't load, so the caller can fall back to the sketch. */
export function LiveMap({ rs, rank, hot, onPick, onFail, onReady }: { rs: Row[]; rank: Map<string, number>; hot: string | null; onPick: (id: string | null) => void; onFail: () => void; onReady?: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const pins = useRef(new Map<string, HTMLAnchorElement>());
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);
  const [, tick] = useState(0);
  const placed = rs.filter((r) => POINTS[r.bridge.id]);
  const routeRows = placed.filter((r) => r.bridge.status === "today").sort((a, b) => a.bridge.routeOrder - b.bridge.routeOrder);
  const routeIds = routeRows.map((r) => r.bridge.id);
  const route = routeRows.map((r) => [POINTS[r.bridge.id][1], POINTS[r.bridge.id][0]] as [number, number]);

  useEffect(() => {
    if (!navigator.onLine) { onFail(); return; }
    let dead = false; const markers: Marker[] = []; let cleanup = () => {};
    let timer = setTimeout(() => { if (!dead) onFail(); }, 8000);
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      if (dead || !box.current) return;
      let m: MLMap;
      try {
        m = new ml.Map({ container: box.current, style: style(route), attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, fadeDuration: 0,
          bounds: bounds(placed.map((r) => POINTS[r.bridge.id])), fitBoundsOptions: { padding: 44 } });
      } catch { clearTimeout(timer); onFail(); return; }
      map.current = m; m.touchZoomRotate.disableRotation();
      m.on("error", (e) => { if (!loaded.current && /source|style|tiles|Failed to fetch/i.test(String(e?.error?.message ?? ""))) { clearTimeout(timer); onFail(); } });
      m.once("load", () => { clearTimeout(timer); loaded.current = true; setReady(true); onReady?.(); });
      m.on("move", () => tick((t) => t + 1));
      for (const r of placed) {
        // MapLibre positions the outer element (its maplibregl-marker class and transform); the look lives on the inner dot.
        const a = document.createElement("a"); a.href = `/district/${r.bridge.id}`; a.title = r.bridge.name; a.setAttribute("aria-label", `${r.bridge.name}: open the report`); a.className = "mwrap"; a.appendChild(document.createElement("span"));
        a.addEventListener("click", (e) => nav(`/district/${r.bridge.id}`)(e as never));
        a.addEventListener("mouseenter", () => onPick(r.bridge.id)); a.addEventListener("mouseleave", () => onPick(null));
        pins.current.set(r.bridge.id, a);
        const [la, lo] = POINTS[r.bridge.id];
        markers.push(new ml.Marker({ element: a }).setLngLat([lo, la]).addTo(m));
      }
      // Follow light and dark.
      const restyle = () => m.setStyle(style(route));
      const mo = new MutationObserver(restyle); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      const mq = matchMedia("(prefers-color-scheme: dark)"); mq.addEventListener("change", restyle);
      cleanup = () => { mo.disconnect(); mq.removeEventListener("change", restyle); };
    })();
    return () => { dead = true; clearTimeout(timer); cleanup(); markers.forEach((x) => x.remove()); map.current?.remove(); map.current = null; pins.current.clear(); timer = 0 as never; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Pin look follows the rows (condition, needs you, briefing rank) and the hovered bridge.
  useEffect(() => {
    for (const r of placed) {
      const a = pins.current.get(r.bridge.id); if (!a) continue;
      const k = rank.get(r.bridge.id); const stop = r.worst ? 0 : routeIds.indexOf(r.bridge.id) + 1;
      // Condition colour carries urgency; the top three carry their rank. No rings, no pulse.
      const dot = a.firstElementChild as HTMLElement;
      dot.className = "mpin" + (r.worst ? " k" + r.worst : " k0") + (r.stage === "SIGNED" ? " done" : "") + (k ? " big" : stop ? " stop" : "") + (hot === r.bridge.id ? " hot" : "");
      a.setAttribute("aria-label", `${r.bridge.name}${r.worst ? ", worst part " + ["", "Good", "Fair", "Poor", "Severe"][r.worst] : ""}`);
      dot.textContent = k ? String(k) : "";
      a.style.zIndex = String(k ? 10 - k : hot === r.bridge.id ? 9 : 1);
    }
  });

  const tip = hot && ready && map.current ? placed.find((r) => r.bridge.id === hot) : null;
  const at = tip ? map.current!.project([POINTS[tip.bridge.id][1], POINTS[tip.bridge.id][0]]) : null;
  return <>
    <div ref={box} className={"lmap" + (ready ? " ready" : "")} data-testid="live-map" role="region" aria-label="Map of the district's bridges" />
    {tip && at && <Tip r={tip} at={[at.x, at.y]} />}
  </>;
}

function bounds(pts: [number, number][]): [[number, number], [number, number]] {
  const la = pts.map((p) => p[0]), lo = pts.map((p) => p[1]);
  return [[Math.min(...lo), Math.min(...la)], [Math.max(...lo), Math.max(...la)]];
}

/** Hover label: name and condition, above the pin. */
export function Tip({ r, at }: { r: Row; at: [number, number] }) {
  const d = r.visit ? new Date(r.visit.doneAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
  const st = { SIGN: `Ready to sign · inspected ${d}`, FIELD: "On today's route", WAITING: `Inspected ${d} · waiting for signal`, SIGNED: "Signed off", SCHEDULED: "Coming up" }[r.stage];
  return <div className="tip" style={{ left: at[0], top: at[1] }}><span className="tr"><b>{r.bridge.name}</b>{r.worst ? <Cond cs={r.worst} packName={r.bridge.pack} /> : null}</span><small>{st}</small></div>;
}

