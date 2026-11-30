// /district: Sam's dashboard, the district engineer: what needs a decision, what to sign, everything else behind filters, beside the map.
// /district/:id: one bridge: condition history, parts, the visit report, the record, and the sign-off.
import { crackWidth, pack as getPack } from "@elementcall/core";
import { districtName, go, nav } from "./App";
import { useEffect, useMemo, useRef, useState } from "react";
import { csvFor, notifiedAt, notifyEngineer, partName, pastCycles, rows, signOff, useStore, type Row, type Stage, type State } from "./store";
import { BAY, LABELS, POINTS, ROADS, WATER, type LL } from "./places";
import { LiveMap, Tip } from "./LiveMap";
import { CondChip, Confirm, Icon, SiteFooter, condWord, partIcon, plain, toast } from "./ui";
import { ledger, ledgerText } from "./ledger";
import { useProfile } from "./Shell";

const PHOTO = 6; // "Photo with scale": kept in the rule pack for eval comparability; the voice-only app never asks for it.
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const ago = (iso: string) => { const d = Math.round((Date.now() - new Date(iso).getTime()) / 864e5); return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
const STAGE_LABEL: Record<Stage, string> = { SIGN: "Ready to sign", FIELD: "In the field", WAITING: "Waiting for signal", SIGNED: "Signed off", SCHEDULED: "Coming up" };
const urgency = (a: Row, b: Row) => b.now - a.now || (b.worst ?? 0) - (a.worst ?? 0) || b.worse - a.worse || b.soon - a.soon;
const fresh = (r: Row) => !!r.visit && !r.visit.seeded; // a visit sent from the phone in this browser

type Item = { r: Row; kind: "engineer" | "sign"; why: string; dir: "up" | "flat"; first?: string };
/** Short reason for a row, from the visit report: "Deck went from Poor to Severe" or "Deck still Fair, more of it than in 2024". */
function why(s: State, r: Row): Item | null {
  const rep = r.visit?.report; if (!rep) return null; const pk = r.bridge.pack;
  const now = rep.repairs.find((x) => x.when === "NOW");
  if (now || r.worst === 4) {
    const eid = now?.elementId ?? r.calls.find((c) => c.cs === 4)?.elementId;
    const cs = r.calls.find((c) => c.elementId === eid)?.cs ?? r.worst;
    const was = eid ? pastCycles(s, r.bridge.id, eid).pop() : undefined; const part = eid ? partName(pk, eid) : "A part";
    return { r, kind: "engineer", dir: "up", why: was && cs && was.cs !== cs ? `${part} went from ${condWord(was.cs, pk)} to ${condWord(cs, pk)}` : `${part} rated ${condWord(cs, pk)}` };
  }
  const c = rep.changes.find((x) => x.dir === "WORSE"); if (!c) return null;
  const was = pastCycles(s, r.bridge.id, c.elementId).pop(); const today = r.calls.find((x) => x.elementId === c.elementId)?.cs;
  const part = partName(pk, c.elementId);
  const change = was && today && was.cs !== today ? `${part} went from ${condWord(was.cs, pk)} to ${condWord(today, pk)}` : `${part} still ${condWord(today, pk)}, more of it than in ${was?.year ?? "the last inspection"}`;
  // When the report ranks the fix for a cause on another part first (a leaking joint over a cracking abutment), say it: that is what the cloud saw.
  const first = rep.repairs[0]; const cause = rep.links[0]?.elements[0];
  return { r, kind: "sign", dir: "up", why: change, first: first && first.elementId === cause && first.elementId !== c.elementId ? words(first.action, pk) : undefined };
}
/** What needs Sam today, ranked in code from the cloud's visit reports: an urgent repair to queue first, then what got worse, then the rest. */
function briefing(s: State, rs: Row[]) {
  const sign = rs.filter((r) => r.stage === "SIGN").sort(urgency);
  const ranked = sign.map((r) => why(s, r)).filter((x): x is Item => !!x);
  const items: Item[] = [...ranked, ...sign.filter((r) => !ranked.some((x) => x.r === r)).map((r) => ({ r, kind: "sign" as const, dir: "flat" as const, why: "No change since the last inspection" }))];
  const eng = items.find((x) => x.kind === "engineer" && !s.notified.includes(x.r.bridge.id)) ?? items.find((x) => x.kind === "engineer");
  return { eng, rest: items.filter((x) => x !== eng), top: ranked.slice(0, 3) };
}

/** Where the money goes first: every repair in every visit report, ranked First > Next > Later, then by how bad the part is. */
const ORDER: Record<string, number> = { NOW: 0, SOON: 1, PLAN: 2 };
function fixFirst(rs: Row[]) {
  const out: { r: Row; action: string; when: string; cs: number | null; eid: string }[] = [];
  for (const r of rs) for (const x of r.visit?.report?.repairs ?? []) out.push({ r, action: x.action, when: x.when, eid: x.elementId, cs: r.calls.find((c) => c.elementId === x.elementId)?.cs ?? null });
  return out.sort((a, b) => ORDER[a.when] - ORDER[b.when] || (b.cs ?? 0) - (a.cs ?? 0) || b.r.worse - a.r.worse || a.r.bridge.name.localeCompare(b.r.bridge.name));
}
function FixFirst({ rs, hot, onPick }: { rs: Row[]; hot: string | null; onPick: (id: string | null) => void }) {
  const all = fixFirst(rs); const top = all.slice(0, 5);
  const now = all.filter((x) => x.when === "NOW").length, soon = all.filter((x) => x.when === "SOON").length;
  if (!top.length) return null;
  return (
    <div className="fixfirst" data-testid="fix-first">
      <div className="lh">Fix first<span>{now} urgent · {soon} soon</span><span className="bh"><Icon n="cloud" />Ranked from visit reports</span></div>
      {top.map((x, i) => (
        <a key={x.r.bridge.id + x.eid + i} className={"frow" + (hot === x.r.bridge.id ? " hot" : "")} href={`/district/${x.r.bridge.id}`} onClick={nav(`/district/${x.r.bridge.id}`)} onMouseEnter={() => onPick(x.r.bridge.id)} onMouseLeave={() => onPick(null)}>
          <span className="n">{i + 1}</span>
          <span className="ft"><b>{words(x.action, x.r.bridge.pack)}</b><span>{x.r.bridge.name} · {partName(x.r.bridge.pack, x.eid)}</span></span>
          <span className={"tag " + WHEN[x.when][0]}>{WHEN[x.when][1]}</span>
        </a>
      ))}
    </div>
  );
}

/** Worst part per bridge across the district, as one bar. A click filters the list. */
function Mix({ rs, pick }: { rs: Row[]; pick: (cs: number) => void }) {
  const c = [1, 2, 3, 4].map((k) => rs.filter((r) => r.worst === k).length); const tot = c.reduce((a, b) => a + b, 0) || 1;
  const none = rs.length - c.reduce((a, b) => a + b, 0);
  return (
    <div className="mix" data-testid="mix">
      <div className="mixbar" role="group" aria-label={`Worst part per bridge: ${c.map((n, i) => `${condWord(i + 1)} ${n}`).join(", ")}${none ? `, ${none} not rated this cycle` : ""}`}>
        {c.map((n, i) => n ? <button key={i} className={"k" + (i + 1)} style={{ flexGrow: n / tot }} onClick={() => pick(i + 1)} aria-label={`Show ${n} ${condWord(i + 1)} bridges`} /> : null)}
      </div>
      <div className="mixkey">{c.map((n, i) => <button key={i} onClick={() => pick(i + 1)}><i className={"k" + (i + 1)} />{condWord(i + 1)} <b>{n}</b></button>)}{none > 0 && <span>Not yet <b>{none}</b></span>}</div>
    </div>
  );
}

function Decision({ s, it, hot, onPick }: { s: State; it: Item; hot: boolean; onPick: (id: string | null) => void }) {
  const r = it.r; const id = r.bridge.id; const told = s.notified.includes(id);
  return (
    <div className={"decision" + (hot ? " hot" : "")} onMouseEnter={() => onPick(id)} onMouseLeave={() => onPick(null)} data-testid="hero">
      <div className="dl"><Icon n="alert" />{told ? "In the repair queue" : "Needs a decision"}{fresh(r) && <span className="new" style={{ marginLeft: "auto" }}>Just in</span>}</div>
      <a className="dn" href={`/district/${id}`} onClick={nav(`/district/${id}`)}><b>{r.bridge.name}</b><CondChip cs={r.worst} packName={r.bridge.pack} /></a>
      <div className="dw"><Icon n="up" />{it.why}.</div>
      <div className="dm">Rated on site {day(r.visit!.doneAt)}, {ago(r.visit!.doneAt)}.{told ? "" : " The repair isn't queued yet."}</div>
      <div className="da">
        {told ? <span className="okb"><Icon n="check" />In the repair queue{notifiedAt[id] ? ` ${clock(notifiedAt[id])}` : ""}</span>
          : <button className="btn primary" onClick={() => { notifyEngineer(id); toast(`${r.bridge.name} sent to the repair queue`, { tone: "ok", icon: "wrench" }); }} data-testid="notify"><Icon n="wrench" />Send to repair queue</button>}
        <a className="btn line" href={`/district/${id}`} onClick={nav(`/district/${id}`)}>Open report</a>
      </div>
    </div>
  );
}

function Today({ s, rs, hot, onPick }: { s: State; rs: Row[]; hot: string | null; onPick: (id: string | null) => void }) {
  const { eng, rest, top } = briefing(s, rs);
  const field = rs.filter((r) => r.stage === "FIELD").length;
  return (
    <section data-testid="briefing">
      {eng && <Decision s={s} it={eng} hot={hot === eng.r.bridge.id} onPick={onPick} />}
      <FixFirst rs={rs} hot={hot} onPick={onPick} />
      {rest.length > 0 && <div className="lh">{eng ? "Also ready for your sign-off" : "Ready for your sign-off"}<span>{rest.length}</span><span className="bh"><Icon n="cloud" />From visit reports</span></div>}
      {rest.map((x) => {
        const k = top.indexOf(x) + 1; const same = x.dir === "flat"; const id = x.r.bridge.id;
        return (
          <a key={id} className={"brow" + (hot === id ? " hot" : "") + (fresh(x.r) ? " fresh" : "")} href={`/district/${id}`} onClick={nav(`/district/${id}`)} onMouseEnter={() => onPick(id)} onMouseLeave={() => onPick(null)} data-testid={`brief-${id}`}>
            <span className={"rk k" + (x.r.worst ?? 0)} title={condWord(x.r.worst, x.r.bridge.pack)}>{k > 0 ? k : <Icon n="bridge" />}</span>
            <span className="bt"><b>{x.r.bridge.name}</b>
              <span>{fresh(x.r) && <span className="new">Just in</span>}<Icon n={same ? "flat" : "up"} className={same ? "" : "up"} /><span className={"tx" + (x.first ? " first" : "")}>{x.first ? `First: ${x.first.replace(/^./, (ch) => ch.toLowerCase())}` : x.why}</span></span></span>
            <span className="end">
              <CondChip cs={x.r.worst} packName={x.r.bridge.pack} />
              {same ? <button className="btn line sm" onClick={(e) => { e.preventDefault(); e.stopPropagation(); signOff(id); toast(`${x.r.bridge.name} signed off`, { tone: "ok" }); }} data-testid={`quick-sign-${id}`}>Sign</button> : <Icon n="chev" />}
            </span>
          </a>
        );
      })}
      {!eng && rest.length === 0 && <div className="empty"><Icon n="check" /><b>Nothing needs you today.</b><span>{field ? `${field} bridges are in the field. Reports land here when Alex, the inspector, sends them.` : "New visit reports land here."}</span></div>}
    </section>
  );
}

type Sort = { k: "name" | "cond" | "stage" | "date"; dir: 1 | -1 };
function All({ rs, hot, onPick, cond, setCond }: { rs: Row[]; hot: string | null; onPick: (id: string | null) => void; cond: number[]; setCond: (c: number[]) => void }) {
  const [stage, setStage] = useState<Stage | "">(""); const [when, setWhen] = useState(0);
  const [sort, setSort] = useState<Sort>({ k: "cond", dir: -1 });
  const list = useMemo(() => rs.filter((r) => (!cond.length || cond.includes(r.worst ?? 0)) && (!stage || r.stage === stage)
    && (!when || (r.visit && Date.now() - new Date(r.visit.doneAt).getTime() <= when * 864e5)))
    .sort((a, b) => sort.dir * (sort.k === "name" ? a.bridge.name.localeCompare(b.bridge.name) : sort.k === "cond" ? (a.worst ?? 0) - (b.worst ?? 0) || urgency(b, a)
      : sort.k === "stage" ? STAGE_LABEL[a.stage].localeCompare(STAGE_LABEL[b.stage]) : (a.visit?.doneAt ?? "").localeCompare(b.visit?.doneAt ?? ""))), [rs, cond, stage, when, sort]);
  const th = (k: Sort["k"], label: string) => <th><button onClick={() => setSort((x) => ({ k, dir: x.k === k ? (-x.dir as 1 | -1) : k === "name" ? 1 : -1 }))} aria-sort={sort.k === k ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>{label}{sort.k === k && <Icon n={sort.dir === 1 ? "down" : "down"} className={sort.dir === 1 ? "" : "flip"} />}</button></th>;
  return (
    <section data-testid="list">
      <div className="filters" aria-label="Filters">
        {[4, 3, 2, 1].map((k) => <button key={k} className={"fchip k" + k} aria-pressed={cond.includes(k)} onClick={() => setCond(cond.includes(k) ? cond.filter((x) => x !== k) : [...cond, k])}><i />{condWord(k)}</button>)}
        <span className="fsels"><select className="fsel" value={stage} onChange={(e) => setStage(e.target.value as Stage | "")} aria-label="Status"><option value="">Any status</option>{(Object.keys(STAGE_LABEL) as Stage[]).map((k) => <option key={k} value={k}>{STAGE_LABEL[k]}</option>)}</select>
        <select className="fsel" value={when} onChange={(e) => setWhen(Number(e.target.value))} aria-label="Inspected"><option value={0}>Any date</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select></span>
      </div>
      <table className="tbl">
        <thead><tr>{th("name", "Bridge")}{th("cond", "Condition")}{th("stage", "Status")}</tr></thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.bridge.id} className={hot === r.bridge.id ? "hot" : ""} onClick={() => go(`/district/${r.bridge.id}`)} onMouseEnter={() => onPick(r.bridge.id)} onMouseLeave={() => onPick(null)} data-testid={`row-${r.bridge.id}`}>
              <td><a href={`/district/${r.bridge.id}`} onClick={nav(`/district/${r.bridge.id}`)} style={{ textDecoration: "none" }}><b>{r.bridge.name}</b></a><span className="id">{r.bridge.id}</span></td>
              <td><CondChip cs={r.worst} packName={r.bridge.pack} /></td>
              <td className="st">{STAGE_LABEL[r.stage]}{r.visit ? <><br /><span className="id">{day(r.visit.doneAt)}</span></> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {list.length === 0 && <div className="empty"><Icon n="filter" /><b>No bridges match.</b><button className="btn ghost sm" onClick={() => { setCond([]); setStage(""); setWhen(0); }}>Clear filters</button></div>}
    </section>
  );
}

export function DistrictList() {
  const s = useStore((x) => x);
  const rs = rows(s);
  const [hot, setHot] = useState<string | null>(null);
  const [view, setView] = useState<"today" | "all">("today");
  const [cond, setCond] = useState<number[]>([]);
  const [sketch, setSketch] = useState(() => new URLSearchParams(location.search).has("sketch"));
  // The drawn sketch shows at once; the live map loads over it and fades in when its tiles are ready, so the map is never blank.
  const [liveReady, setLiveReady] = useState(false);
  const b = briefing(s, rs);
  const rank = new Map(b.top.map((x, i) => [x.r.bridge.id, i + 1]));
  const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  const k = { dec: rs.filter((r) => r.stage === "SIGN" && (r.worst === 4 || r.now > 0) && !s.notified.includes(r.bridge.id)).length, sign: rs.filter((r) => r.stage === "SIGN").length,
    field: rs.filter((r) => r.stage === "FIELD" || r.stage === "WAITING").length, worse: rs.filter((r) => r.worse > 0 && r.stage === "SIGN").length };
  const showAll = (c: number[] = []) => { setCond(c); setView("all"); };
  return (
    <div className="dash" data-testid="district">
      <div className="dside">
        <div className="dhead">
          <div className="t"><h1>{districtName(s.orgId)}</h1></div><div className="date">{rs.length} bridges · {today}</div>
          <div className="who" data-testid="persona">Sam, district engineer: sign off each visit and decide which repairs come first.</div>
          <div className="kpis">
            <button className={"kpi" + (k.dec ? " sev" : "")} onClick={() => setView("today")}><b>{k.dec}</b><span>Decisions</span></button>
            <button className="kpi" onClick={() => setView("today")}><b>{k.sign}</b><span>To sign</span></button>
            <button className="kpi" onClick={() => showAll()}><b>{k.field}</b><span>In the field</span></button>
            <button className={"kpi" + (k.worse ? " poor" : "")} onClick={() => setView("today")}><b>{k.worse}</b><span>Worse</span></button>
          </div>
          <Mix rs={rs} pick={(c) => showAll([c])} />
        </div>
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={view === "today"} onClick={() => setView("today")}>Today</button>
          <button role="tab" aria-selected={view === "all"} onClick={() => setView("all")} data-testid="all-bridges">All bridges<span>{rs.length}</span></button>
        </div>
        <div className="dscroll">{view === "today" ? <Today s={s} rs={rs} hot={hot} onPick={setHot} /> : <All rs={rs} hot={hot} onPick={setHot} cond={cond} setCond={setCond} />}<SiteFooter /></div>
      </div>
      <div className="dmap">
        {(sketch || !liveReady) && <Sketch rs={rs} rank={rank} hot={hot} onPick={setHot} />}
        {!sketch && <LiveMap rs={rs} rank={rank} hot={hot} onPick={setHot} onFail={() => setSketch(true)} onReady={() => setLiveReady(true)} />}
        <div className="mapbar"><span /><div className="legend" aria-label="Map key">{[1, 2, 3, 4].map((c) => <span key={c}><i className={"k" + c} />{condWord(c)}</span>)}<span><i className="rt" />Today's route</span></div></div>
      </div>
    </div>
  );
}

/** Drawn fallback when the live map can't load (no network, no WebGL). Real places, approximate lines. */
function Sketch({ rs, rank, hot, onPick }: { rs: Row[]; rank: Map<string, number>; hot: string | null; onPick: (id: string | null) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const [{ w: W, h: H }, setSize] = useState({ w: 800, h: 600 });
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height })); ro.observe(el); return () => ro.disconnect(); }, []);
  const pts = Object.values(POINTS); const cos = Math.cos((37.33 * Math.PI) / 180), pad = 64;
  const la0 = Math.min(...pts.map((p) => p[0])), la1 = Math.max(...pts.map((p) => p[0])), lo0 = Math.min(...pts.map((p) => p[1])), lo1 = Math.max(...pts.map((p) => p[1]));
  const k = Math.min((W - 2 * pad) / ((lo1 - lo0) * cos), (H - 2 * pad) / (la1 - la0));
  const xy = ([la, lo]: LL): [number, number] => [W / 2 + (lo - (lo0 + lo1) / 2) * cos * k, H / 2 - (la - (la0 + la1) / 2) * k];
  const d = (p: LL[]) => p.map((q, i) => (i ? "L" : "M") + xy(q).map((v) => v.toFixed(1)).join(" ")).join("");
  const route = rs.filter((r) => r.bridge.status === "today" && POINTS[r.bridge.id]).sort((a, b) => a.bridge.routeOrder - b.bridge.routeOrder);
  const tip = hot ? rs.find((r) => r.bridge.id === hot && POINTS[r.bridge.id]) : null;
  return <>
    <svg ref={ref} className="map" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Sketch map of the district's bridges" data-testid="sketch-map">
      <path className="bay" d={d(BAY) + "Z"} />
      {ROADS.map((r) => <path key={r.name} className="road" d={d(r.path)} />)}
      {WATER.map((w, i) => <path key={i} className="river" d={d(w)} />)}
      {ROADS.map((r) => { const [x, y] = xy(r.at); return <g key={r.name} className="shield"><rect x={x - 11} y={y - 7} width={22} height={14} rx={4} /><text x={x} y={y + 3.5}>{r.name}</text></g>; })}
      {LABELS.map((l) => { const [x, y] = xy(l.at); return <text key={l.text} className="place" x={x} y={y}>{l.text}</text>; })}
      {route.length > 1 && <path className="route" d={d(route.map((r) => POINTS[r.bridge.id]))} />}
      {route.length > 1 && (() => { const [x, y] = xy(POINTS[route[0].bridge.id]); return <g className="start"><rect x={x - 19} y={y - 27} width={38} height={16} rx={8} /><text x={x} y={y - 15.5}>Start</text></g>; })()}
      {rs.filter((r) => POINTS[r.bridge.id]).sort((a, b) => (rank.get(b.bridge.id) ? 1 : 0) - (rank.get(a.bridge.id) ? 1 : 0) || (hot === a.bridge.id ? 1 : 0)).map((r) => {
        const [x, y] = xy(POINTS[r.bridge.id]); const kk = rank.get(r.bridge.id);
        const stop = route.indexOf(r) + 1; const rad = kk ? 12 : stop && !r.worst ? 6 : 7;
        return (
          <a key={r.bridge.id} href={`/district/${r.bridge.id}`} aria-label={`${r.bridge.name}: open the report`} onClick={nav(`/district/${r.bridge.id}`)} onMouseEnter={() => onPick(r.bridge.id)} onMouseLeave={() => onPick(null)}
            className={"pin" + (r.worst ? " k" + r.worst : " k0") + (r.stage === "SIGNED" ? " done" : "") + (stop && !r.worst ? " stop" : "") + (hot === r.bridge.id ? " hot" : "")}>
            <circle className="dot" cx={x} cy={y} r={hot === r.bridge.id ? rad + 2 : rad} />
            {kk && <text x={x} y={y + 4}>{kk}</text>}
          </a>
        );
      })}
    </svg>
    {tip && <Tip r={tip} at={xy(POINTS[tip.bridge.id])} />}
  </>;
}

/** Condition over the years for every part: one line each, Good at the bottom, Severe at the top, today at the right. */
function History({ s, r }: { s: State; r: Row }) {
  const b = r.bridge; const pk = b.pack;
  const series = b.elements.map((e) => {
    const past = pastCycles(s, b.id, e.id).map((h) => ({ x: String(h.year), cs: h.cs }));
    const c = r.calls.find((x) => x.elementId === e.id);
    return { id: e.id, name: partName(pk, e.id), pts: [...past, ...(c?.cs && r.visit ? [{ x: "Today", cs: c.cs }] : [])] };
  }).filter((x) => x.pts.length > 0);
  const xs = [...new Set(series.flatMap((x) => x.pts.map((p) => p.x)))].sort((a, b) => (a === "Today" ? 1 : b === "Today" ? -1 : a.localeCompare(b)));
  if (xs.length < 2) return <div className="quiet" style={{ fontSize: 14 }}>History shows here after two inspections.</div>;
  const W = 520, H = 190, L = 54, R = 86, T = 10, B = 28, I = 22;
  const X = (x: string) => L + I + (xs.indexOf(x) * (W - L - R - I)) / Math.max(xs.length - 1, 1);
  const Y = (cs: number) => T + ((4 - cs) * (H - T - B)) / 3;
  const shades = ["var(--steel)", "var(--brand)", "var(--t3)", "color-mix(in srgb, var(--steel) 55%, var(--t1))", "var(--t2)"];
  // Labels at the right end, nudged apart so they don't overlap.
  const ends = series.map((sr, i) => ({ sr, i, y: Y(sr.pts[sr.pts.length - 1].cs) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Condition history: ${series.map((x) => `${x.name} ${x.pts.map((p) => `${condWord(p.cs, pk)} ${p.x}`).join(", ")}`).join("; ")}`}>
      <g className="grid">{[1, 2, 3, 4].map((c) => <g key={c}><line x1={L} x2={W - R} y1={Y(c)} y2={Y(c)} /><text x={L - 10} y={Y(c) + 4} textAnchor="end">{condWord(c, pk)}</text></g>)}</g>
      {xs.map((x) => <text key={x} className={"yr" + (x === "Today" ? " now" : "")} x={X(x)} y={H - 6}>{x}</text>)}
      {series.map((sr, i) => <path key={sr.id} className="ln" style={{ stroke: shades[i % shades.length] }} d={sr.pts.map((p, k) => `${k ? "L" : "M"}${X(p.x) + (i - (series.length - 1) / 2) * 2},${Y(p.cs)}`).join("")} />)}
      {series.map((sr, i) => sr.pts.map((p, k) => <circle key={sr.id + k} className={"pt k" + p.cs} cx={X(p.x) + (i - (series.length - 1) / 2) * 2} cy={Y(p.cs)} r={p.x === "Today" ? 6 : 4.5} />))}
      {ends.map(({ sr, i, y }) => <text key={sr.id} x={W - R + 12} y={y + 4} style={{ font: "600 12px var(--sans)", fill: shades[i % shades.length] }}>{sr.name}</text>)}
    </svg>
  );
}

/** Condition over time for one part: a small step line, today's point larger, crack widths under it when the notes give them. */
function Trend({ pts }: { pts: { label: string; cs: number; sub?: string | null }[] }) {
  if (pts.length < 2) return null;
  const subs = pts.some((p) => p.sub);
  const W = 180, H = subs ? 56 : 42, px = 10, step = (W - 2 * px) / (pts.length - 1);
  const y = (cs: number) => 6 + ((4 - cs) / 3) * 22;
  const path = pts.map((p, i) => `${i ? `H${px + i * step}V` : `M${px} `}${y(p.cs)}`).join("");
  return (
    <svg className="trend" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
      <path d={path} />
      {pts.map((p, i) => <circle key={i} className={"k" + p.cs} cx={px + i * step} cy={y(p.cs)} r={i === pts.length - 1 ? 5 : 3.5} />)}
      {pts.map((p, i) => <text key={"t" + i} x={px + i * step} y={subs ? H - 14 : H - 1} className={i === pts.length - 1 ? "now" : ""}>{p.label}</text>)}
      {subs && pts.map((p, i) => p.sub ? <text key={"w" + i} x={px + i * step} y={H - 1} className={"w" + (i === pts.length - 1 ? " now" : "")}>{p.sub}</text> : null)}
    </svg>
  );
}

// Order words, not deadlines: the report ranks repairs, it doesn't set due dates.
const WHEN: Record<string, [string, string]> = { NOW: ["now", "First"], SOON: ["soon", "Next"], PLAN: ["", "Later"] };

export function BridgeReport({ id }: { id: string }) {
  const s = useStore((x) => x);
  const me = useProfile();
  const [ask, setAsk] = useState(false);
  const r = rows(s).find((x) => x.bridge.id === id);
  if (!r) return (
    <div className="nf" data-testid="not-found"><div><div className="big">404</div><h1>No bridge {id} in this district</h1><p>It may have been renumbered. Search for it by name, or go back to the dashboard.</p>
      <div className="row"><a className="btn primary" href="/district" onClick={nav("/district")}>Back to the dashboard</a></div></div></div>
  );
  const b = r.bridge; const p = getPack(b.pack); const rep = r.visit?.report ?? null;
  const signed = r.stage === "SIGNED" ? s.signoffs.filter((x) => x.structureId === id).pop() : null;
  const needEngineer = r.worst === 4 || r.now > 0;
  const notified = s.notified.includes(id);
  const label = (ev: number) => p.evidence.find((e) => e.id === ev)?.label ?? String(ev);
  const by = r.visit?.reportBy;
  const csv = "data:text/csv;charset=utf-8," + encodeURIComponent(csvFor(s, id));
  const cloudOk = by && by.source !== "MOCK" && by.source !== "RULES";
  const doSign = () => { signOff(id); setAsk(false); toast(`${b.name} signed off. It's in the record.`, { tone: "ok", icon: "sign", action: { label: "Engineer view", run: () => go("/district") } }); };
  const worseN = rep?.changes.filter((c) => c.dir === "WORSE").length ?? 0;
  return (
    <div className="page" data-testid="report">
      <div className="crumbs"><a href="/district" onClick={nav("/district")}>{districtName(s.orgId)}</a><Icon n="chev" />{b.id}</div>
      <div className="rhead">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}><h1 className="h1">{b.name}</h1>{fresh(r) && <span className="new">Just in</span>}</div>
          <div className="meta"><span><Icon n="bridge" />{b.id}</span><span><Icon n="person" />{b.owner}</span>{r.visit && <span><Icon n="cal" />Inspected {day(r.visit.doneAt)}</span>}<span><Icon n="clock" />{STAGE_LABEL[r.stage]}</span></div>
        </div>
        <div className="rstat">
          <div><span className="k">Worst part</span><span className="v"><CondChip cs={r.worst} packName={b.pack} /></span></div>
          <div><span className="k">Parts rated</span><span className="v"><b className="num">{r.calls.length}<span className="quiet" style={{ fontSize: 13 }}> / {b.elements.length}</span></b></span></div>
          <div><span className="k">Getting worse</span><span className="v"><b className="num" style={{ color: worseN ? "var(--poor)" : undefined }}>{worseN}</b></span></div>
        </div>
      </div>
      {r.stage === "FIELD" && <div className="banner"><Icon n="phone" />In the field: {r.calls.length} of {b.elements.length} parts rated. The report appears here when the inspector finishes this bridge.</div>}
      {r.stage === "WAITING" && <div className="banner"><Icon n="nosig" />Done on site {day(r.visit!.doneAt)}. Saved on the inspector's phone; it sends when there's signal, and the report follows.</div>}
      {r.stage === "SCHEDULED" && <div className="banner"><Icon n="cal" />Not visited yet this cycle. The parts below show past inspections.</div>}
      <div className="rgrid">
        <div className="rcol">
          <div className="panel"><h3><Icon n="chart" />Condition history</h3><History s={s} r={r} /></div>
          <div className="panel" data-testid="parts">
            <h3><Icon n="bridge" />Parts<span className="r">{r.calls.length} of {b.elements.length} rated</span></h3>
            {b.elements.map((e) => {
              const c = r.calls.find((x) => x.elementId === e.id); const nm = partName(b.pack, e.id);
              const past = pastCycles(s, id, e.id);
              const miss = (c?.missing ?? []).filter((m) => m !== PHOTO);
              return (
                <div className="part" key={e.id}>
                  <span className="pi"><Icon n={partIcon(nm)} /></span>
                  <div className="pn"><b>{nm}</b>
                    {c?.note && <div className="note">“{c.note}”</div>}
                    {c?.edited && <div className="edt"><Icon n="sign" />Inspector changed the phone's suggested rating</div>}
                    {miss.length > 0 && <div className="miss"><Icon n="info" />Inspector didn't say: {miss.map(label).join(", ")}</div>}
                  </div>
                  <div className="pr">{c ? <CondChip cs={c.cs} packName={b.pack} /> : <span className="cchip k0">Not rated</span>}
                    <Trend pts={[...past.map((h) => ({ label: String(h.year), cs: h.cs, sub: c && /crack/i.test(c.note) ? crackWidth(h.note) : null })), ...(c?.cs ? [{ label: "Today", cs: c.cs, sub: /crack/i.test(c.note) ? crackWidth(c.note) : null }] : [])]} /></div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="rcol">
          {rep ? <>
            <div className="panel cloud" data-testid="changes">
              <h3><Icon n="cloud" />What's changing<span className="aitag">{cloudOk ? "Cloud draft" : "Sample draft"}</span></h3>
              {!rep.changes.some((c) => c.dir !== "SAME") && rep.links.length === 0 && <div className="quiet">No change since the last inspection.</div>}
              {rep.changes.filter((c) => c.dir !== "SAME" || rep.links.some((l) => l.elements.includes(c.elementId))).map((c) => (
                <div className="li" key={c.elementId}><Icon n={c.dir === "WORSE" ? "up" : c.dir === "BETTER" ? "better" : "flat"} className={c.dir === "WORSE" ? "up" : c.dir === "BETTER" ? "better" : "flat"} /><span>{words(c.text, b.pack)}</span></div>
              ))}
              {rep.links.map((l) => <div className="li" key={l.elements.join()}><Icon n="link" className="flat" /><span>{words(l.text, b.pack)}</span></div>)}
            </div>
            <div className="panel cloud" data-testid="repairs">
              <h3><Icon n="wrench" />Repairs, most urgent first<span className="aitag">{cloudOk ? "Cloud draft" : "Sample draft"}</span></h3>
              {rep.repairs.length === 0 && <div className="quiet">No repairs due.</div>}
              {rep.repairs.map((x, i) => (
                <div className="rep" key={x.elementId + i}><span className="n">{i + 1}</span><span><b>{words(x.action, b.pack)}</b><span className="w">{words(x.why, b.pack)}</span></span><span className={"tag " + WHEN[x.when][0]}>{WHEN[x.when][1]}</span></div>
              ))}
            </div>
            {rep.issues.length > 0 && (
              <div className="panel" data-testid="issues"><h3><Icon n="alert" />Check before you sign</h3>
                {rep.issues.map((x, i) => <div className="li" key={i}><Icon n="info" className="flat" /><span>{issueText(x, b.pack)}</span></div>)}</div>
            )}
            <div className="by"><Icon n={cloudOk ? "cloud" : "info"} /><span>{cloudOk ? `Written by one cloud call (${by!.modelId}) from this visit's notes, ${day(by!.at)}.` : by?.modelId?.includes("cloud report") ? `The cloud's report disagreed with today's ratings, so this draft comes from today's ratings instead.` : "Sample report for this demo, drafted without the cloud. Live, one cloud call writes it per visit."} Alex, the inspector, and Sam, the engineer, decide.</span></div>
          </> : r.stage !== "SCHEDULED" && <div className="panel"><div className="empty"><Icon n="cloud" /><b>No report yet</b><span>What changed and what to fix comes once the visit is sent.</span></div></div>}
          {rep && r.visit && <div className="panel" data-testid="audit">
            <h3><Icon n="shield" />Record</h3>
            <ol className="tl">
              <li><b>Inspected {day(r.visit.doneAt)}</b><span data-testid="ledger">{ledgerText(ledger(r.calls, by), "the inspector's phone")}</span></li>
              <li><b>Visit report {by ? day(by.at) : ""}</b><span>{cloudOk ? "One cloud call for the whole visit" : "Drafted without the cloud"}</span></li>
              {needEngineer && <li className={notified ? "" : "pend"}><b>{notified ? `Sent to the repair queue${notifiedAt[id] ? " " + clock(notifiedAt[id]) : ""}` : "Repair not queued yet"}</b><span>{notified ? `By ${me.name}` : "A Severe part or a repair to do first"}</span></li>}
              <li className={signed ? "" : "pend"}><b>{signed ? `Signed off ${day(signed.at)}` : "Not signed off"}</b><span>{signed ? (signed.by === "you" ? `By ${me.name}` : "By the district") : "Your sign-off makes it the record"}</span></li>
            </ol>
          </div>}
        </div>
      </div>
      {rep && (
        <div className="signbar" data-testid="signbar">
          <span className="msg"><Icon n={signed ? "check" : needEngineer && !notified ? "alert" : "sign"} />{signed ? <span><b>Signed off {day(signed.at)}.</b> It's in the record.</span> : needEngineer && !notified ? <span><b>Queue the repair first,</b> then sign off.</span> : <span>Read the parts and the report, then sign off.</span>}</span>
          <a className="btn ghost sm" href={csv} download={`${id}.csv`}><Icon n="download" />CSV</a>
          {needEngineer && (notified ? <span className="okb"><Icon n="check" />In the repair queue</span> : <button className="btn line" onClick={() => { notifyEngineer(id); toast(`${b.name} sent to the repair queue`, { tone: "ok", icon: "wrench" }); }}><Icon n="wrench" />Send to repair queue</button>)}
          {signed ? <span className="okb"><Icon n="check" />Signed off</span> : <button className="btn primary" onClick={() => setAsk(true)} data-testid="sign"><Icon n="sign" />Sign off</button>}
        </div>
      )}
      {ask && !signed && (needEngineer && !notified
        ? <Confirm title="Sign off before queuing the repair?" body={<>The {worstPart(r)} on {b.name} is Severe or needs a repair first, and it isn't in the repair queue yet.</>} ok="Sign off anyway" cancel="Not yet" tone="danger" onOk={doSign} onCancel={() => setAsk(false)} />
        : <Confirm title={`Sign off ${b.name}?`} body={<>{r.calls.length} part ratings and this visit report go into the record, signed by {me.name}.</>} ok="Sign off" onOk={doSign} onCancel={() => setAsk(false)} />)}
    </div>
  );
}
const worstPart = (r: Row) => { const c = [...r.calls].sort((a, b) => (b.cs ?? 0) - (a.cs ?? 0))[0]; return c ? partName(r.bridge.pack, c.elementId).toLowerCase() : "worst part"; };

/** Report text in Sam's words: part names, not element numbers, and Good/Fair/Poor/Severe, not CS codes. */
function words(text: string, packName: string): string {
  return plain(text.replace(/\bElement (\d+)\b/g, (_, id) => partName(packName, id)), packName);
}
function issueText(x: { kind: string; elementId: string | null; text: string }, packName: string): string {
  if (x.kind === "NOT_INSPECTED" && x.elementId) return `${partName(packName, x.elementId)} was not rated on this visit.`;
  return words(x.text, packName);
}
