// /district: the manager's view. Bridges grouped by what they need from the manager; one page per bridge visit.
import { crackWidth, pack as getPack } from "@elementcall/core";
import { districtName, nav } from "./App";
import { useEffect, useRef, useState } from "react";
import { csvFor, notifiedAt, notifyEngineer, partName, pastCycles, rows, signOff, useStore, type Row, type Stage, type State } from "./store";
import { BAY, LABELS, POINTS, ROADS, WATER, type LL } from "./places";
import { LiveMap, Tip } from "./LiveMap";
import { Cond, condWord, Icon, plain } from "./ui";
import { ledger, ledgerText } from "./ledger";

const PHOTO = 6; // "Photo with scale": kept in the rule pack for eval comparability; the voice-only app never asks for it.
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

type Item = { r: Row; kind: "engineer" | "sign"; why: string; first?: string };
const STAGES: { stage: Stage; label: string }[] = [
  { stage: "SIGN", label: "Ready to sign" }, { stage: "FIELD", label: "In the field" }, { stage: "WAITING", label: "Waiting for signal" },
  { stage: "SIGNED", label: "Signed off" }, { stage: "SCHEDULED", label: "Coming up" },
];
const urgency = (a: Row, b: Row) => b.now - a.now || (b.worst ?? 0) - (a.worst ?? 0) || b.worse - a.worse || b.soon - a.soon;

/** Short reason for a briefing row, from the visit report: "Severe deck, repair now" or "Deck went from Good to Fair". */
function why(s: State, r: Row): Item | null {
  const rep = r.visit?.report; if (!rep) return null; const pk = r.bridge.pack;
  const now = rep.repairs.find((x) => x.when === "NOW");
  if (now || r.worst === 4) {
    const eid = now?.elementId ?? r.calls.find((c) => c.cs === 4)?.elementId;
    const cs = r.calls.find((c) => c.elementId === eid)?.cs ?? r.worst;
    const was = eid ? pastCycles(s, r.bridge.id, eid).pop() : undefined; const part = eid ? partName(pk, eid) : "A part";
    return { r, kind: "engineer", why: was && cs && was.cs !== cs ? `${part} went from ${condWord(was.cs, pk)} to ${condWord(cs, pk)}` : `${part} rated ${condWord(cs, pk)}` };
  }
  const c = rep.changes.find((x) => x.dir === "WORSE"); if (!c) return null;
  const was = pastCycles(s, r.bridge.id, c.elementId).pop(); const today = r.calls.find((x) => x.elementId === c.elementId)?.cs;
  const part = partName(pk, c.elementId);
  const change = was && today && was.cs !== today ? `${part} went from ${condWord(was.cs, pk)} to ${condWord(today, pk)}` : `${part} still ${condWord(today, pk)}, more of it than in ${was?.year ?? "the last inspection"}`;
  // When the report ranks the fix for a cause on another part first (a leaking joint over a cracking abutment), say it: that is what the cloud saw.
  const first = rep.repairs[0]; const cause = rep.links[0]?.elements[0];
  return { r, kind: "sign", why: change, first: first && first.elementId === cause && first.elementId !== c.elementId ? words(first.action, pk) : undefined };
}

/** What needs the manager today, ranked in code from the cloud's visit reports: the engineer first, then what got worse, then the rest. */
function briefing(s: State, rs: Row[]) {
  const sign = rs.filter((r) => r.stage === "SIGN").sort(urgency);
  const ranked = sign.map((r) => why(s, r)).filter((x): x is Item => !!x);
  const items: Item[] = [...ranked, ...sign.filter((r) => !ranked.some((x) => x.r === r)).map((r) => ({ r, kind: "sign" as const, why: "No change since the last inspection" }))];
  const field = rs.filter((r) => r.stage === "FIELD").length;
  const eng = items.find((x) => x.kind === "engineer");
  const head = eng ? `${eng.r.bridge.name} needs the engineer today.`
    : sign.length ? `${plural(sign.length, "visit")} ${sign.length === 1 ? "is" : "are"} ready for your sign-off.`
    : field ? `Nothing needs you yet. ${plural(field, "bridge")} ${field === 1 ? "is" : "are"} in the field.`
    : "Nothing needs you today.";
  return { head, eng, rest: items.filter((x) => x !== eng), top: ranked.slice(0, 3) };
}
const fresh = (r: Row) => !!r.visit && !r.visit.seeded; // a visit sent from the phone in this browser
const ago = (iso: string) => { const d = Math.round((Date.now() - new Date(iso).getTime()) / 864e5); return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

function Briefing({ s, rs, onPick, hot }: { s: State; rs: Row[]; onPick: (id: string | null) => void; hot: string | null }) {
  const { head, eng, rest, top } = briefing(s, rs);
  const go = (id: string) => nav(`/district/${id}`);
  const hover = (id: string) => ({ onMouseEnter: () => onPick(id), onMouseLeave: () => onPick(null) });
  return (
    <section className="brief" data-testid="briefing">
      <p className="head">{head}</p>
      <div className="bh"><Icon n="cloud" />From this week's visit reports</div>
      {eng && (
        <div className={"hero" + (hot === eng.r.bridge.id ? " hot" : "") + (fresh(eng.r) ? " new" : "")} {...hover(eng.r.bridge.id)} data-testid="hero">
          <a className="bt" href={`/district/${eng.r.bridge.id}`} onClick={go(eng.r.bridge.id)}>
            <span className="top1"><span className="n">1</span><b>{eng.r.bridge.name}</b>{fresh(eng.r) && <span className="jn">Just in</span>}<Cond cs={eng.r.worst} packName={eng.r.bridge.pack} /></span>
            <span className="why">{eng.why}.</span>
            <span className="meta">Inspector rated it {day(eng.r.visit!.doneAt)}, {ago(eng.r.visit!.doneAt)}.{s.notified.includes(eng.r.bridge.id) ? "" : " Engineer not told yet."}</span>
          </a>
          {s.notified.includes(eng.r.bridge.id)
            ? <span className="okb"><Icon n="check" />Engineer notified{notifiedAt[eng.r.bridge.id] ? ` ${clock(notifiedAt[eng.r.bridge.id])}` : ""}</span>
            : <button className="b warn" onClick={() => notifyEngineer(eng.r.bridge.id)}><Icon n="bell" />Notify engineer</button>}
        </div>
      )}
      {rest.length > 0 && <div className="sgh">{eng ? "Also ready for your sign-off" : "Ready for your sign-off"}<span>{rest.length}</span></div>}
      <div className="sgl">
        {rest.map((x) => {
          const k = top.indexOf(x) + 1; const same = !top.includes(x) && x.why.startsWith("No change");
          return (
            <div key={x.r.bridge.id} className={"sg" + (hot === x.r.bridge.id ? " hot" : "") + (fresh(x.r) ? " new" : "")} {...hover(x.r.bridge.id)}>
              <a className="sa" href={`/district/${x.r.bridge.id}`} onClick={go(x.r.bridge.id)}>
                {k > 0 ? <span className="n">{k}</span> : <span className={"sq k" + (x.r.worst ?? 0)} />}
                <span className="t"><b>{x.r.bridge.name}</b><span>{fresh(x.r) && <span className="jn">Just in</span>}{x.why}</span>{x.first && <span className="fst">First: {x.first.replace(/^./, (ch) => ch.toLowerCase())}</span>}</span>
                {!same && <Icon n="chev" className="go" />}
              </a>
              {same && <button className="b line sm" onClick={() => signOff(x.r.bridge.id)} data-testid={`quick-sign-${x.r.bridge.id}`}>Sign off</button>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Drawn fallback when the live map can't load (no network, no WebGL). Real places, approximate lines. */
function Sketch({ rs, rank, hot, onPick }: { rs: Row[]; rank: Map<string, number>; hot: string | null; onPick: (id: string | null) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const [{ w: W, h: H }, setSize] = useState({ w: 800, h: 600 });
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height })); ro.observe(el); return () => ro.disconnect(); }, []);
  // Fit the bridges like the live map does: uniform scale, padded, longitude shrunk by cos(latitude).
  const pts = Object.values(POINTS); const cos = Math.cos((37.33 * Math.PI) / 180), pad = 56;
  const la0 = Math.min(...pts.map((p) => p[0])), la1 = Math.max(...pts.map((p) => p[0])), lo0 = Math.min(...pts.map((p) => p[1])), lo1 = Math.max(...pts.map((p) => p[1]));
  const k = Math.min((W - 2 * pad) / ((lo1 - lo0) * cos), (H - 2 * pad) / (la1 - la0));
  const xy = ([la, lo]: LL): [number, number] => [W / 2 + (lo - (lo0 + lo1) / 2) * cos * k, H / 2 - (la - (la0 + la1) / 2) * k];
  const d = (p: LL[]) => p.map((q, i) => (i ? "L" : "M") + xy(q).map((v) => v.toFixed(1)).join(" ")).join("");
  const route = rs.filter((r) => r.bridge.status === "today" && POINTS[r.bridge.id]).sort((a, b) => a.bridge.routeOrder - b.bridge.routeOrder);
  const tip = hot ? rs.find((r) => r.bridge.id === hot && POINTS[r.bridge.id]) : null;
  return <>
    <svg ref={ref} className="map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Sketch map of the district's bridges" data-testid="sketch-map">
      <path className="bay" d={d(BAY) + "Z"} />
      {ROADS.map((r) => <path key={r.name} className="road" d={d(r.path)} />)}
      {WATER.map((w, i) => <path key={i} className="river" d={d(w)} />)}
      {ROADS.map((r) => { const [x, y] = xy(r.at); return <g key={r.name} className="shield"><rect x={x - 11} y={y - 7} width={22} height={14} rx={4} /><text x={x} y={y + 3.5}>{r.name}</text></g>; })}
      {LABELS.map((l) => { const [x, y] = xy(l.at); return <text key={l.text} className="place" x={x} y={y}>{l.text}</text>; })}
      {route.length > 1 && <path className="route" d={d(route.map((r) => POINTS[r.bridge.id]))} />}
      {route.length > 1 && (() => { const [x, y] = xy(POINTS[route[0].bridge.id]); return <g className="start"><rect x={x - 19} y={y - 27} width={38} height={16} rx={8} /><text x={x} y={y - 15.5}>Start</text></g>; })()}
      {rs.filter((r) => POINTS[r.bridge.id]).sort((a, b) => (rank.get(a.bridge.id) ?? 0) - (rank.get(b.bridge.id) ?? 0)).map((r) => {
        const [x, y] = xy(POINTS[r.bridge.id]); const k = rank.get(r.bridge.id); const need = r.stage === "SIGN";
        const stop = route.indexOf(r) + 1; const rad = k ? 11 : stop ? 7 : 6;
        return (
          <a key={r.bridge.id} href={`/district/${r.bridge.id}`} onClick={nav(`/district/${r.bridge.id}`)} onMouseEnter={() => onPick(r.bridge.id)} onMouseLeave={() => onPick(null)}
            className={"pin" + (r.worst ? " k" + r.worst : " k0") + (need ? " need" : "") + (k === 1 ? " first" : "") + (fresh(r) ? " new" : "") + (r.stage === "SIGNED" ? " done" : "") + (stop && !r.worst ? " stop" : "") + (hot === r.bridge.id ? " hot" : "")}>
            {need && <circle className="halo" cx={x} cy={y} r={rad + 3.5} />}
            {k === 1 && <circle className="pulse" cx={x} cy={y} r={rad + 3.5} />}
            <circle className="dot" cx={x} cy={y} r={hot === r.bridge.id ? rad + 2 : rad} />
            {k && <text x={x} y={y + 4}>{k}</text>}
          </a>
        );
      })}
    </svg>
    {tip && <Tip r={tip} at={xy(POINTS[tip.bridge.id])} />}
  </>;
}

function List({ rs, hot, onPick }: { rs: Row[]; hot: string | null; onPick: (id: string | null) => void }) {
  const [tab, setTab] = useState<Stage>("SIGN");
  const have = STAGES.filter((x) => rs.some((r) => r.stage === x.stage));
  const cur = have.some((x) => x.stage === tab) ? tab : have[0]?.stage;
  const list = rs.filter((r) => r.stage === cur).sort(cur === "SIGN" ? urgency : (a, b) => a.bridge.routeOrder - b.bridge.routeOrder);
  return (
    <section className="lst" data-testid="list">
      <div className="chips" role="tablist">
        {have.map((x) => <button key={x.stage} role="tab" aria-selected={x.stage === cur} className={x.stage === cur ? "on" : ""} onClick={() => setTab(x.stage)}>{x.label}<span>{rs.filter((r) => r.stage === x.stage).length}</span></button>)}
      </div>
      <div className="rows">
        {list.map((r) => (
          <a key={r.bridge.id} className={"lr" + (hot === r.bridge.id ? " hot" : "")} href={`/district/${r.bridge.id}`} onClick={nav(`/district/${r.bridge.id}`)} onMouseEnter={() => onPick(r.bridge.id)} onMouseLeave={() => onPick(null)} data-testid={`row-${r.bridge.id}`}>
            <span className="nm"><b>{r.bridge.name}</b><span className="id">{r.bridge.id}</span></span>
            {r.worst ? <Cond cs={r.worst} packName={r.bridge.pack} /> : <span className="quiet">Not rated</span>}
          </a>
        ))}
      </div>
    </section>
  );
}

export function DistrictList() {
  const s = useStore((x) => x);
  const rs = rows(s);
  const [hot, setHot] = useState<string | null>(null);
  const [view, setView] = useState<"today" | "all">("today");
  const [sketch, setSketch] = useState(() => new URLSearchParams(location.search).has("sketch"));
  const rank = new Map(briefing(s, rs).top.map((x, i) => [x.r.bridge.id, i + 1]));
  const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  return (
    <div className="dash" data-testid="district">
      <div className="dside">
        <div className="dh">
          <h1 className="h1">{districtName(s.orgId)}</h1>
          <p className="sub">{today}</p>
        </div>
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={view === "today"} className={view === "today" ? "on" : ""} onClick={() => setView("today")}>Today</button>
          <button role="tab" aria-selected={view === "all"} className={view === "all" ? "on" : ""} onClick={() => setView("all")} data-testid="all-bridges">All bridges<span>{rs.length}</span></button>
        </div>
        {view === "today" ? <Briefing s={s} rs={rs} hot={hot} onPick={setHot} /> : <List rs={rs} hot={hot} onPick={setHot} />}
      </div>
      <div className="dmap">
        {sketch ? <Sketch rs={rs} rank={rank} hot={hot} onPick={setHot} /> : <LiveMap rs={rs} rank={rank} hot={hot} onPick={setHot} onFail={() => setSketch(true)} />}
        <div className="mk"><span><i className="pk need" />Needs you</span><span><i className="pk rt" />Today's route</span></div>
      </div>
    </div>
  );
}

/** Condition over time for one part: a step line, Good at the bottom, Severe at the top, today's point larger. */
function Trend({ pts }: { pts: { label: string; cs: number; sub?: string | null }[] }) {
  if (pts.length < 2) return null;
  const subs = pts.some((p) => p.sub);
  const W = 200, H = subs ? 58 : 44, px = 10, step = (W - 2 * px) / (pts.length - 1);
  const y = (cs: number) => 6 + ((4 - cs) / 3) * 24;
  const path = pts.map((p, i) => `${i ? `H${px + i * step}V` : `M${px} `}${y(p.cs)}`).join("");
  return (
    <svg className="trend" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
      <path d={path} />
      {pts.map((p, i) => <circle key={i} className={"k" + p.cs} cx={px + i * step} cy={y(p.cs)} r={i === pts.length - 1 ? 5 : 3.5} />)}
      {pts.map((p, i) => <text key={"t" + i} x={px + i * step} y={subs ? H - 15 : H - 1} className={i === pts.length - 1 ? "now" : ""}>{p.label}</text>)}
      {subs && pts.map((p, i) => p.sub ? <text key={"w" + i} x={px + i * step} y={H - 1} className={"w" + (i === pts.length - 1 ? " now" : "")}>{p.sub}</text> : null)}
    </svg>
  );
}

// Order words, not deadlines: the report ranks repairs, it doesn't set due dates.
const WHEN: Record<string, [string, string]> = { NOW: ["now", "First"], SOON: ["soon", "Next"], PLAN: ["", "Later"] };

export function BridgeReport({ id }: { id: string }) {
  const s = useStore((x) => x);
  const [ask, setAsk] = useState(false);
  const r = rows(s).find((x) => x.bridge.id === id);
  if (!r) return <div className="page"><div className="crumbs"><a href="/district" onClick={nav("/district")}>District</a></div><h1 className="h1">No bridge {id}</h1></div>;
  const b = r.bridge; const p = getPack(b.pack); const rep = r.visit?.report ?? null;
  const signed = r.stage === "SIGNED" ? s.signoffs.filter((x) => x.structureId === id).pop() : null;
  const needEngineer = r.worst === 4 || r.now > 0;
  const notified = s.notified.includes(id);
  const label = (ev: number) => p.evidence.find((e) => e.id === ev)?.label ?? String(ev);
  const by = r.visit?.reportBy;
  const csv = "data:text/csv;charset=utf-8," + encodeURIComponent(csvFor(s, id));
  return (
    <div className="page" data-testid="report">
      <div className="crumbs"><a href="/district" onClick={nav("/district")}>{districtName(s.orgId)}</a> / {b.id}</div>
      <div className="rh">
        <div><h1 className="h1">{b.name}</h1><p className="sub">{b.id} · {b.owner}{r.visit ? ` · inspected ${day(r.visit.doneAt)}` : ""}</p></div>
        {r.worst ? <span className={"big-cond k" + r.worst}><span>Worst part</span><Cond cs={r.worst} packName={b.pack} /></span> : null}
      </div>
      {r.stage === "FIELD" && <div className="wait" style={{ marginTop: 24 }}>Still in the field: {r.calls.length} of {b.elements.length} parts rated. The report appears here once the inspector is done with this bridge.</div>}
      {r.stage === "WAITING" && <div className="wait" style={{ marginTop: 24 }}>Done on site {day(r.visit!.doneAt)}. The phone sends the visit when it has signal, and the report follows.</div>}
      {r.stage === "SCHEDULED" && <div className="wait" style={{ marginTop: 24 }}>Not visited yet this cycle. The parts below show past inspections.</div>}
      <div className="rep">
        <div className="col">
        <div className="pn" data-testid="parts">
          <h3>Parts<span className="r">{r.calls.length} of {b.elements.length} rated</span></h3>
          {b.elements.map((e) => {
            const c = r.calls.find((x) => x.elementId === e.id);
            const past = pastCycles(s, id, e.id);
            const miss = (c?.missing ?? []).filter((m) => m !== PHOTO);
            return (
              <div className="part" key={e.id}>
                <div className="pt"><b>{partName(b.pack, e.id)}</b>
                  {/* The crack width per inspection when the notes give it: hairline, 0.02 in, 0.06 in. */}
                  <Trend pts={[...past.map((h) => ({ label: String(h.year), cs: h.cs, sub: c && /crack/i.test(c.note) ? crackWidth(h.note) : null })), ...(c?.cs ? [{ label: "Today", cs: c.cs, sub: /crack/i.test(c.note) ? crackWidth(c.note) : null }] : [])]} />
                </div>
                <div className="c">{c ? <Cond cs={c.cs} packName={b.pack} /> : <span className="quiet">Not rated</span>}</div>
                {c?.note && <div className="note">“{c.note}”</div>}
                {c?.edited && <div className="edt">Inspector changed the phone's suggested rating</div>}
                {miss.length > 0 && <div className="miss">Inspector didn't say: {miss.map(label).join(", ")}</div>}
              </div>
            );
          })}
        </div>
          {rep && r.visit && <div className="pn" data-testid="audit">
            <h3><Icon n="check" />Record</h3>
            <ol className="tl">
              <li className="ok"><b>Inspected {day(r.visit!.doneAt)}</b><span data-testid="ledger">{ledgerText(ledger(r.calls, by), "the inspector's phone")}</span></li>
              <li className="ok"><b>Visit report {by ? day(by.at) : ""}</b><span>{!by || by.source === "MOCK" || by.source === "RULES" ? "One cloud call per visit. In this demo it's worked out in code." : `One cloud call, ${by.modelId}`}</span></li>
              {needEngineer && <li className={notified ? "ok" : "pend"}><b>{notified ? `Engineer notified${notifiedAt[id] ? " " + clock(notifiedAt[id]) : ""}` : "Engineer not told yet"}</b><span>{notified ? "By you" : "A Severe part or a repair to do first"}</span></li>}
              <li className={signed ? "ok" : "pend"}><b>{signed ? `Signed off ${day(signed.at)}` : "Not signed off"}</b><span>{signed ? (signed.by === "you" ? "By you" : "By the district") : "Your sign-off makes it the record"}</span></li>
            </ol>
          </div>}
        </div>
        <div>
          {rep ? <>
            <div className="pn cloud" data-testid="changes">
              <h3><Icon n="cloud" />What's changing<span className="ai">AI draft</span></h3>
              {!rep.changes.some((c) => c.dir !== "SAME") && rep.links.length === 0 && <div className="quiet">No change since the last inspection.</div>}
              {rep.changes.filter((c) => c.dir !== "SAME" || rep.links.some((l) => l.elements.includes(c.elementId))).map((c) => (
                <div className="line-i" key={c.elementId}>
                  <Icon n={c.dir === "WORSE" ? "up" : c.dir === "BETTER" ? "down" : "flat"} className={c.dir === "WORSE" ? "up" : c.dir === "BETTER" ? "down" : "flat"} /><span>{words(c.text, b.pack)}</span>
                </div>
              ))}
              {rep.links.map((l) => <div className="line-i" key={l.elements.join()}><Icon n="link" className="flat" /><span>{words(l.text, b.pack)}</span></div>)}
            </div>
            <div className="pn cloud" data-testid="repairs">
              <h3><Icon n="wrench" />Repairs, most urgent first<span className="ai">AI draft</span></h3>
              {rep.repairs.length === 0 && <div className="quiet">No repairs due.</div>}
              {rep.repairs.map((x, i) => (
                <div className="rk" key={x.elementId + i}>
                  <span className="n">{i + 1}</span>
                  <span><b>{words(x.action, b.pack)}</b><span className="quiet">{words(x.why, b.pack)}</span></span>
                  <span className={"tag " + WHEN[x.when][0]}>{WHEN[x.when][1]}</span>
                </div>
              ))}
            </div>
            {rep.issues.length > 0 && (
              <div className="pn" data-testid="issues">
                <h3><Icon n="alert" />Check before you sign</h3>
                {rep.issues.map((x, i) => <div className="line-i" key={i}><span>{issueText(x, b.pack)}</span></div>)}
              </div>
            )}
            <div className="by">{!by || by.source === "MOCK" || by.source === "RULES" ? "Demo: the report is worked out in code. Live, one Gemini call writes it per visit." : `Written by ${by.modelId} from this visit's notes, ${day(by.at)}.`} The inspector and engineer decide.</div>
          </> : r.stage !== "SCHEDULED" && <div className="wait">The report on what changed and what to fix comes once the visit is sent.</div>}
        </div>
      </div>
      {rep && (
        <div className="signbar" data-testid="signbar">
          <span className="msg">{ask && !signed ? "The engineer hasn't been told about this bridge. Sign off anyway?" : signed ? `Signed off ${day(signed.at)}.` : needEngineer && !notified ? "Tell the engineer first, then sign off." : "Read the parts and the report, then sign off."}</span>
          {needEngineer && (notified ? <span className="okb"><Icon n="check" />Engineer notified</span> : <button className="b warn" onClick={() => notifyEngineer(id)}><Icon n="bell" />Notify engineer</button>)}
          <a className="b line" href={csv} download={`${id}.csv`}><Icon n="download" />CSV</a>
          {signed ? <span className="okb"><Icon n="check" />Signed off</span>
            : ask ? <><button className="b line" onClick={() => setAsk(false)}>Cancel</button><button className="b line" onClick={() => { signOff(id); setAsk(false); }} data-testid="sign-anyway">Sign off anyway</button></>
            : <button className="b p" onClick={() => (needEngineer && !notified ? setAsk(true) : signOff(id))} data-testid="sign">Sign off</button>}
        </div>
      )}
    </div>
  );
}

/** Report text in the manager's words: part names, not element numbers, and Good/Fair/Poor/Severe, not CS codes. */
function words(text: string, packName: string): string {
  return plain(text.replace(/\bElement (\d+)\b/g, (_, id) => partName(packName, id)), packName);
}
function issueText(x: { kind: string; elementId: string | null; text: string }, packName: string): string {
  if (x.kind === "NOT_INSPECTED" && x.elementId) return `${partName(packName, x.elementId)} was not rated on this visit.`;
  return words(x.text, packName);
}
