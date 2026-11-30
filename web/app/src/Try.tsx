// /try: the inspector's iPhone in the browser, scaled to fit the window, on the same core and the same shell as the app
// (Today, Bridges, Sync, Settings). Beside it, the steps and a live feed of what ran on this device and what ran in the cloud.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { liveCall, runCall, parseCall, callElement, askOf, maxOf, quantityChip, codeChangeLine, pack as getPack, type Card, type CallResult, type VisitReport } from "@elementcall/core";
import { getProvider, LIVE, HYBRID } from "./ai";
import { nav } from "./App";

import { CondBar, Icon, Logo, Ring, SiteFooter, condWord, partIcon, plain, setTheme, useTheme, type Theme } from "./ui";
import { ledger, ledgerText } from "./ledger";
import { cardFor, finishVisit, getState, myCalls, myVisit, now, partName, pastCycles, resetMine, rows, runVisitReports, setState, uid, useStore, type Bridge, type Call } from "./store";
import { SAMPLE_BRIDGE, SAMPLE_NOTES } from "./sample";
import { POINTS } from "./places";

const PHOTO = 6; // the pack's "Photo with scale" item; this voice-only app never asks for a photo
type Tab = "today" | "bridges" | "sync" | "settings";
type Push = { s: "bridge"; sid: string } | { s: "part"; sid: string; eid: string } | { s: "report"; sid: string };

// ---- What just happened: a feed of where each step ran (this device, the cloud, a person, or saved for later) ----
type Ev = { id: number; kind: "phone" | "cloud" | "wait" | "person" | "code"; title: string; sub: string; at: number };
let feed: Ev[] = []; let evId = 0; const feedSubs = new Set<() => void>();
function ev(kind: Ev["kind"], title: string, sub = "") { feed = [{ id: ++evId, kind, title, sub, at: Date.now() }, ...feed].slice(0, 30); feedSubs.forEach((f) => f()); }
const useFeed = () => useSyncExternalStore((f) => { feedSubs.add(f); return () => feedSubs.delete(f); }, () => feed);
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
/** Plain words for where a rating ran. No model names on the inspector's screens. */
function whereRan(source: string, ms: number): { kind: Ev["kind"]; text: string } {
  if (source === "ON_DEVICE") return { kind: "phone", text: `Rated on this phone · ${secs(ms)}` };
  if (source === "IN_CLOUD") return { kind: "cloud", text: `Rated in the cloud · ${secs(ms)}` };
  if (source === "FIXTURE") return { kind: "cloud", text: `Saved cloud answer · ${secs(ms)}` };
  if (source === "MOCK") return { kind: "code", text: "Demo rating, no model" };
  return { kind: "code", text: "Rated on this phone, in code" };
}

/** The window decides the phone's size: it always fits, mic included, with no page scroll (min 0.56, max 1). */
function usePhoneScale() {
  const calc = () => { const h = (innerHeight - 56 - 40) / 876; const w = (innerWidth - 32) / 417; return Math.max(0.56, Math.min(1, innerWidth <= 900 ? Math.min(w, 1) : h)); };
  const [k, setK] = useState(calc);
  useEffect(() => { const f = () => setK(calc()); addEventListener("resize", f); return () => removeEventListener("resize", f); }, []);
  return k;
}

function sendAfter() { if (getState().online) getProvider().then(({ provider }) => runVisitReports(provider)); }

interface Rated { r: CallResult; raw: string; source: string; modelId: string; latencyMs: number }
/** Chrome's built-in model is downloaded and ready. ONLY_ON_DEVICE waits for a download, so check first. */
async function deviceModel(): Promise<"ready" | "downloading" | "none"> {
  const LM = (globalThis as { LanguageModel?: { availability(): Promise<string> } }).LanguageModel;
  // availability() can hang forever (seen in a fresh Chrome profile); after 3 s treat the model as absent.
  try { if (!LM) return "none"; const a = await Promise.race([LM.availability(), new Promise<string>((ok) => setTimeout(() => ok("unavailable"), 3000))]); return a === "available" ? "ready" : a === "downloadable" || a === "downloading" ? "downloading" : "none"; } catch { return "none"; }
}
/** Chrome downloads its model only after a page asks for a session from a click. The sample bridge runs with no signal and
 *  never reaches the SDK, so ask once from the click, in the background: ratings never wait for the download. */
let downloadAsked = false;
function startModelDownload() {
  const LM = (globalThis as { LanguageModel?: { availability(): Promise<string>; create(): Promise<{ destroy?(): void }> } }).LanguageModel;
  if (!LIVE || !HYBRID || downloadAsked || !LM?.create) return; downloadAsked = true;
  LM.availability().then((a) => (a === "downloadable" ? LM.create().then((x) => x.destroy?.()) : undefined)).catch(() => { downloadAsked = false; });
}
/** Rate one note. With No signal on, only the on-device model may answer; when the browser has none ready, code rates it on the phone. */
async function rateNote(card: Card, note: string): Promise<Rated> {
  const offline = !getState().online;
  if (offline && LIVE && !(HYBRID && (await deviceModel()) === "ready")) return { r: liveCall(card, note), raw: "", source: "RULES", modelId: "code only", latencyMs: 0 };
  const { provider } = await getProvider();
  const run = await runCall({ card, note, provider, ...(offline && LIVE ? { mode: "ONLY_ON_DEVICE" as const } : {}) });
  return { r: run.inference ? callElement(card, note, parseCall(run.rawText).call) : run.result, raw: run.rawText, source: run.inference?.source ?? "RULES", modelId: run.inference?.modelId ?? "code only", latencyMs: run.inference?.latencyMs ?? 0 };
}
function saveCall(sid: string, eid: string, card: Card, note: string, rated: Rated, pick: number | null) {
  const r = rated.r; const cs = pick ?? r.cs;
  const c: Call = { id: uid(), inspectionId: `web-${sid}`, structureId: sid, elementId: eid, pack: card.pack, note, defect: r.defect, cs, q: r.q, unit: r.unit, location: r.location,
    label: r.confidence.label, missing: r.checklist.filter((x) => !x.present && x.id !== PHOTO).map((x) => x.id), source: rated.source, modelId: rated.modelId,
    latencyMs: rated.latencyMs, edited: pick !== null && pick !== r.cs, rev: 0, createdAt: now(), seeded: false };
  setState((st) => ({ ...st, calls: [...st.calls, c] }));
}
/** "Still Good": same as last time, no defect, rated in code. */
function stillGood(b: Bridge, eid: string, totalQty: number) {
  const e = getPack(b.pack).elements.find((x) => x.id === eid)!;
  const c: Call = { id: uid(), inspectionId: `web-${b.id}`, structureId: b.id, elementId: eid, pack: b.pack, note: "Looked at today: no defects seen, Good as last time.", defect: null, cs: 1, q: totalQty, unit: e.unit,
    location: null, label: "READY", missing: [], source: "RULES", modelId: "code only", latencyMs: 0, edited: false, rev: 0, createdAt: now(), seeded: false };
  setState((st) => ({ ...st, calls: [...st.calls, c] }));
  ev("phone", `${partName(b.pack, eid)}: Still Good`, "Looked at today, no defects seen");
}
function finish(sid: string) {
  finishVisit(sid); const b = getState().bridges.find((x) => x.id === sid)!;
  if (getState().online) { ev("cloud", `Sending ${b.name}`, "One cloud call writes the visit report"); sendAfter(); }
  else ev("wait", `${b.name} saved on the phone`, "Sends with its report when signal returns");
}
// The sample run's words for the visit, always matching the signal switch (the line under the button reads the switch live).
const WAITING = "Done with this bridge. No signal, so the visit waits on the phone.";
const QUEUED = "Saved on the phone. It sends when signal returns.";
const SENDING = "Signal is on. One cloud call writes the visit report.";
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const tick = () => new Promise((ok) => requestAnimationFrame(() => ok(null)));

export default function Try() {
  const online = useStore((s) => s.online);
  useStore((s) => s.calls); const visits = useStore((s) => s.visits);
  const [tab, setTab] = useState<Tab>("today");
  const [push, setPush] = useState<Push | null>(null);
  const [engine, setEngine] = useState<{ kind: Ev["kind"]; text: string } | null>(null);
  const [step, setStep] = useState("");
  const [runningSample, setRunningSample] = useState(false);
  const touched = useRef(false); // the person flipped the signal switch during the sample run: from then on the switch decides
  const [phToast, setPhToast] = useState<string | null>(null);
  const scale = usePhoneScale();
  const items = useFeed();

  // What will rate notes here, in plain words, until the first real rating says what actually ran.
  useEffect(() => {
    (async () => {
      const dm = await deviceModel();
      setEngine(!LIVE ? { kind: "code", text: "Demo ratings, no model" } : HYBRID && dm === "ready" ? { kind: "phone", text: "Rated on this phone" } : { kind: "cloud", text: "Rated in the cloud" });
    })();
  }, []);
  useEffect(() => { const last = items.find((x) => x.kind === "phone" || x.kind === "cloud" || x.kind === "code"); if (last && /^Rated|Demo rating|Saved cloud/.test(last.sub)) setEngine({ kind: last.kind, text: last.sub.split(" · ")[0] }); }, [items]);

  // A visit report that lands while you watch: a toast on the phone and a line in the feed.
  const seenReports = useRef(new Set(visits.filter((v) => v.report).map((v) => v.inspectionId)));
  useEffect(() => {
    for (const v of visits) if (v.report && !v.seeded && !seenReports.current.has(v.inspectionId)) {
      seenReports.current.add(v.inspectionId);
      const b = getState().bridges.find((x) => x.id === v.structureId);
      const cloud = v.reportBy?.source === "IN_CLOUD" || v.reportBy?.source === "FIXTURE";
      ev(cloud ? "cloud" : "code", `Visit report for ${b?.name ?? v.structureId}`, cloud ? "1 cloud call for the whole visit" : "Drafted without the cloud in this demo");
      ev("person", "On the dashboard, ready to sign", "Nothing enters the record until a person signs");
      setStep((x) => (x === QUEUED || x === WAITING || x === SENDING ? "" : x));
      setPhToast(`${b?.name ?? "Visit"} sent. Report ready.`); setTimeout(() => setPhToast(null), 2600);
    }
  }, [visits]);

  const route = getState().bridges.filter((b) => b.status === "today");
  const waiting = getState().visits.filter((v) => !v.seeded && !v.report).length;
  const lastIn = getState().visits.filter((v) => !v.seeded && v.report).sort((a, b) => (a.doneAt < b.doneAt ? 1 : -1))[0];
  const justIn = lastIn ? getState().bridges.find((b) => b.id === lastIn.structureId) : null;
  const next = (() => {
    const s = getState();
    const b = route.find((x) => !myVisit(s, x.id) && myCalls(s, x.id).length < x.elements.length);
    const e = b?.elements.find((x) => !myCalls(s, b.id).some((c) => c.elementId === x.id));
    return b && e ? { sid: b.id, eid: e.id } : null;
  })();
  const setSignal = (on: boolean) => {
    if (getState().online === on) return;
    const n = getState().visits.filter((v) => !v.seeded && !v.report).length;
    setState((s) => ({ ...s, online: on }));
    ev(on ? "cloud" : "wait", on ? "Signal is back" : "No signal", on ? (n ? `${n === 1 ? "1 visit sends" : `${n} visits send`} now` : "Nothing waiting to send") : "Ratings keep working; visits wait on the phone");
  };

  // A browser that really loses its connection puts the phone in No signal too: ratings keep working, the visit waits.
  useEffect(() => { const f = () => { if (getState().online) setSignal(false); }; if (!navigator.onLine) f(); addEventListener("offline", f); return () => removeEventListener("offline", f); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // One full visit with no signal, then one cloud call for the report: what a judge can watch in a minute.
  const sample = getState().bridges.find((x) => x.id === SAMPLE_BRIDGE);
  // Once the sample has been used (rated, sent or signed), the same button starts over, so a second run always works.
  const sampleUsed = !!(sample && (myVisit(getState(), sample.id) || myCalls(getState(), sample.id).length));
  const startOver = () => { resetMine(); feed = []; feedSubs.forEach((f) => f()); seenReports.current.clear(); setStep(""); setPush(null); setTab("today"); };
  const runSample = async () => {
    if (!sample || runningSample) return; setRunningSample(true); touched.current = false; startModelDownload();
    try {
      if (getState().online) setSignal(false);
      setTab("today"); setPush({ s: "bridge", sid: sample.id }); await tick();
      for (const e of sample.elements) {
        if (myCalls(getState(), sample.id).some((c) => c.elementId === e.id)) continue;
        const nm = partName(sample.pack, e.id); const note = SAMPLE_NOTES[e.id];
        if (!note) continue;
        if (note === "GOOD") { setStep(`${nm}: Still Good, same as last time.`); stillGood(sample, e.id, e.totalQty); await wait(700); continue; }
        setStep(`${nm}: “${note}”`);
        const card = cardFor(getState(), sample.id, e.id)!;
        const rated = await rateNote(card, note); saveCall(sample.id, e.id, card, note, rated, null);
        const w = whereRan(rated.source, rated.latencyMs); ev(w.kind, `${nm}: ${condWord(rated.r.cs, sample.pack)}`, w.text);
        await wait(900);
      }
      // Most judges' browsers have no on-device model yet: say plainly why code rated the parts, and what the iPhone does instead.
      if (LIVE && !myCalls(getState(), sample.id).some((c) => c.source === "ON_DEVICE"))
        ev("code", "No on-device model in this browser yet", "So code rated the parts. On the iPhone, Apple's on-device model rates them right here, with spotty or no signal.");
      // The visit sends only with signal. The sample turns signal back on itself, unless the person took the switch.
      finish(sample.id);
      if (!getState().online) {
        setStep(WAITING); await wait(1800);
        if (!touched.current) { setTab("sync"); setPush(null); setSignal(true); }
      }
      if (!getState().online) { setStep(QUEUED); return; }
      setStep(SENDING);
      const { provider } = await getProvider(); await runVisitReports(provider);
      if (myVisit(getState(), sample.id)?.report) { setPush({ s: "report", sid: sample.id }); setStep(""); }
      else setStep(getState().online ? "The visit report didn't come back. It tries again the next time signal is on." : QUEUED);
    } finally { setRunningSample(false); }
  };

  // Steps light up as the visit moves along.
  const mine = getState().visits.filter((v) => !v.seeded);
  const rated = getState().calls.some((c) => !c.seeded);
  const stepAt = mine.some((v) => v.report) ? 3 : mine.length ? 2 : rated || !online ? 1 : 0;

  let body;
  if (push?.s === "part") { body = <PartScreen key={push.sid + push.eid} sid={push.sid} eid={push.eid} back={() => setPush({ s: "bridge", sid: push.sid })} />; }
  else if (push?.s === "bridge") { body = <BridgeScreen sid={push.sid} back={() => setPush(null)} backLabel={tab === "bridges" ? "Bridges" : "Today"} open={(eid) => setPush({ s: "part", sid: push.sid, eid })} done={() => { finish(push.sid); setPush(null); }} />; }
  else if (push?.s === "report") body = <ReportScreen sid={push.sid} back={() => setPush(null)} />;
  else if (tab === "today") body = <TodayScreen route={route} open={(sid) => setPush({ s: "bridge", sid })} next={next} talkNext={() => next && setPush({ s: "part", sid: next.sid, eid: next.eid })} />;
  else if (tab === "bridges") body = <BridgesScreen open={(sid) => setPush({ s: "bridge", sid })} />;
  else if (tab === "sync") body = <SyncScreen open={(sid) => setPush({ s: "report", sid })} />;
  else body = <SettingsScreen />;

  const nb = next ? getState().bridges.find((b) => b.id === next.sid) : null;
  const W = 417 * scale, H = 876 * scale;
  return (
    <div className="try">
      <div className="phwrap" style={{ width: W, height: H, ["--s" as string]: scale }}>
        <i className="hw l act" aria-hidden="true" /><i className="hw l vu" aria-hidden="true" /><i className="hw l vd" aria-hidden="true" /><i className="hw r pw" aria-hidden="true" />
        <div className="ph" data-testid="phone" style={{ transform: `scale(${scale})`, top: 12 * scale, left: 12 * scale }}>
          <div className="isl" />
          <div className="home" aria-hidden="true" />
          <div className="sbar" aria-hidden="true"><span>9:41</span><span className="r"><Icon n={online ? "sig" : "nosig"} />{online && <Icon n="wifi" />}<span className="bat"><i /></span></span></div>
          {phToast && <div className="toast2" role="status"><Icon n="check" />{phToast}</div>}
          <div className="scr">{body}</div>
          {/* Same as the iPhone (iOS 26): a floating "Next" accessory over a floating tab bar, on every screen. */}
          <div className="dock">
            {next && nb && <button className="acc" onClick={() => setPush({ s: "part", sid: next.sid, eid: next.eid })} data-testid="next-acc"><Icon n="mic" />Next: {partName(nb.pack, next.eid)}, {nb.name.split(" over ")[0]}</button>}
            <nav className="tabbar" aria-label="Phone tabs">
              {([["today", "Today", "today"], ["bridges", "Bridges", "list"], ["sync", "Sync", "sync"], ["settings", "Settings", "gear"]] as [Tab, string, string][]).map(([t, l, i]) => (
                <button key={t} className={tab === t ? "on" : ""} onClick={() => { setTab(t); setPush(null); }} data-testid={t === "sync" ? "tab-sent" : `tab-${t}`} aria-current={tab === t ? "page" : undefined}>
                  <Icon n={i} />{l}{t === "sync" && waiting > 0 && <span className="count">{waiting}</span>}</button>))}
            </nav>
          </div>
        </div>
      </div>
      <aside className="side">
        <h1>Try it</h1>
        <p className="lead">You're Alex, a field inspector. Rate a bridge on Alex's phone, then sign its report on the dashboard as Sam, the district engineer.</p>
        {engine && <span className={"badge " + (engine.kind === "phone" ? "brand" : engine.kind === "cloud" ? "cloud" : "")} style={{ alignSelf: "flex-start" }} data-testid="engine"><Icon n={engine.kind === "cloud" ? "cloud" : "phone"} />{engine.text}</span>}
        <ol className="steps">
          {[["nosig", "Turn off signal", "Ratings keep working."], ["mic", "Talk or type about a part", "It asks for what's missing."], ["sync", "Finish, then turn signal on", "One cloud call writes the report."], ["sign", "Sign it on the dashboard", "Nothing enters the record unsigned."]].map(([ic, b, s], k) => (
            <li key={k} className={"step" + (stepAt === k ? " on" : stepAt > k ? " done" : "")}><span className="sn"><Icon n={stepAt > k ? "check" : ic} /></span><span><b>{b}</b><span>{s}</span></span></li>))}
        </ol>
        <div className="ctl">
          <label className="sw" title="Like Airplane mode: ratings still work, the visit waits to send">
            <input type="checkbox" role="switch" aria-label="No signal" checked={!online} onChange={(e) => { if (runningSample) touched.current = true; setSignal(!e.target.checked); }} /><i />No signal
          </label>
          {sampleUsed && !runningSample
            ? <button className="btn line" onClick={startOver} data-testid="sample-reset"><Icon n="sync" />Start over</button>
            : <button className="btn primary" onClick={runSample} disabled={!sample || runningSample} data-testid="sample-run"><Icon n="play" />{runningSample ? "Running…" : "Run a sample bridge"}</button>}
        </div>
        {step && <p className="quiet" aria-live="polite" data-testid="sample-step" style={{ fontSize: 13, marginTop: -4 }}>{online && (step === WAITING || step === QUEUED) ? SENDING : !online && step === SENDING ? QUEUED : step}</p>}
        {justIn && <a className="landed" href={`/district/${justIn.id}`} onClick={nav(`/district/${justIn.id}`)} data-testid="landed"><Icon n="check" />Report in for {justIn.name}. Sign it on the dashboard<Icon n="chev" /></a>}
        <div className="feed" data-testid="feed">
          <div className="fh">Where each step ran<a className="btn ghost sm" href="/district" onClick={nav("/district")}>Open the dashboard<Icon n="ext" /></a></div>
          {items.length === 0 ? <div className="fe"><Icon n="info" />Each step shows here: on the phone, in the cloud, or waiting for signal.</div>
            : <ol>{items.map((x) => <li key={x.id}><span className={"fi " + (x.kind === "code" ? "" : x.kind)}><Icon n={x.kind === "cloud" ? "cloud" : x.kind === "person" ? "sign" : x.kind === "wait" ? "nosig" : "phone"} /></span>
              <span><b>{x.title}</b>{x.sub && <span>{x.sub}</span>}</span><time>{new Date(x.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })}</time></li>)}</ol>}
        </div>
        <p className="honest"><Icon n="info" />The browser's speech-to-text needs a connection. On the iPhone, speech and ratings run on the phone.</p>
        <SiteFooter privacy />
      </aside>
    </div>
  );
}

/** The iPhone's round glass back button: a chevron, no label. */
function Back({ to, go }: { to: string; go: () => void }) { return <button className="bk" onClick={go} aria-label={`Back to ${to}`}><Icon n="back" /></button>; }

/** Connection pill, always shown: No signal, Sending, or Online. Work is saved on the phone either way. */
function Net() {
  const online = useStore((st) => st.online); useStore((st) => st.visits);
  const waiting = getState().visits.filter((v) => !v.seeded && !v.report).length;
  const full = !online ? `No signal. Saved on this phone${waiting > 0 ? `, ${waiting} to send` : ""}` : waiting ? `Sending ${waiting === 1 ? "1 visit" : `${waiting} visits`}` : "Online";
  return <span className={"pill" + (online ? "" : " off")} data-testid="net" role="status" aria-label={`Connection: ${full}`} title={full}>
    {!online ? <Icon n="nosig" /> : waiting ? <i className="spin" /> : <Icon n="wifi" />}{!online ? "No signal" : waiting ? "Sending" : "Online"}</span>;
}

function TodayScreen({ route, open, next, talkNext }: { route: Bridge[]; open: (sid: string) => void; next: { sid: string; eid: string } | null; talkNext: () => void }) {
  const s = getState();
  const total = route.reduce((n, b) => n + b.elements.length, 0);
  const done = route.reduce((n, b) => n + (myVisit(s, b.id) ? b.elements.length : myCalls(s, b.id).length), 0);
  const dateStr = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const nb = next ? s.bridges.find((b) => b.id === next.sid) : null;
  return <>
    <div className="brandrow"><Logo size={26} /><Net /></div>
    <div className="cnt" data-testid="today" data-live={LIVE ? "1" : "0"} data-src={s.source}>
      <div className="lt"><h2>Today</h2></div>
      <div className="quiet" style={{ fontSize: 15, marginTop: -4 }}>{dateStr}</div>
      <div className="hero" style={{ marginTop: 12 }}>
        <div className="k">Today's route</div>
        <div className="big">{route.length} bridges · {done} of {total} parts</div>
        <div className="meter">{route.map((b) => <i key={b.id} className={myVisit(s, b.id) ? "on" : ""} />)}</div>
        <button className="go" onClick={talkNext} disabled={!next} data-testid="dock-mic"><Icon n="mic" />{nb ? `Next: ${partName(nb.pack, next!.eid)}, ${nb.name.split(" over ")[0]}` : "Route done"}</button>
      </div>
      <div className="sec"><span>Route</span><span>{route.filter((b) => myVisit(s, b.id)).length} done</span></div>
      {route.length === 0 && <div className="empty2"><Icon n="today" /><b>No bridges today</b><span>Your route shows here when the district schedules it.</span></div>}
      {route.map((b) => {
        const calls = myCalls(s, b.id); const v = myVisit(s, b.id);
        const last = Math.max(0, ...s.history.filter((h) => h.structureId === b.id).map((h) => h.year));
        return (
          <button key={b.id} className="bcard" data-testid={`bridge-${b.id}`} onClick={() => open(b.id)}>
            <span className="tp"><b>{b.name}</b><Icon n="chev" className="chev" /></span>
            <span className="segs">{b.elements.map((e) => { const c = calls.find((x) => x.elementId === e.id); return <i key={e.id} className={c?.cs ? "k" + c.cs : ""} />; })}</span>
            <span className={"st" + (v ? (v.report ? " ok" : " wait") : "")}>
              {v ? (v.report ? <><Icon n="check" />Sent · report ready</> : <><Icon n="phone" />Saved on this phone, sends when signal returns</>)
                : <>{b.id} · {calls.length} of {b.elements.length} rated{last ? ` · last ${last}` : ""}</>}</span>
          </button>
        );
      })}
    </div>
  </>;
}

function BridgesScreen({ open }: { open: (sid: string) => void }) {
  const s = getState(); const [q, setQ] = useState(""); const [view, setView] = useState<"list" | "map">("list");
  const rs = rows(s).filter((r) => !r.bridge.archive).filter((r) => !q.trim() || (r.bridge.name + r.bridge.id).toLowerCase().includes(q.trim().toLowerCase()));
  return <>
    <div className="brandrow"><Logo size={26} /><Net /></div>
    <div className="cnt" data-testid="bridges">
      <div className="lt"><h2>Bridges</h2></div>
      <label className="search2"><Icon n="search" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search bridges" /></label>
      <div className="seg" role="tablist"><button role="tab" aria-selected={view === "list"} onClick={() => setView("list")}>List</button><button role="tab" aria-selected={view === "map"} onClick={() => setView("map")}>Map</button></div>
      {view === "map" ? <MiniMap rs={rs} open={open} /> : null}
      <div className="sec"><span>{q ? `${rs.length} found` : "District 4"}</span></div>
      {rs.length === 0 ? <div className="empty2"><Icon n="search" /><b>No matches</b><span>Try a road or a structure number.</span></div> :
        <div className="grp">{rs.slice(0, view === "map" ? 6 : 60).map((r) => {
          const last = s.history.filter((h) => h.structureId === r.bridge.id).sort((a, b) => b.year - a.year)[0];
          const cs = r.worst ?? (last ? Math.max(...s.history.filter((h) => h.structureId === r.bridge.id && h.year === last.year).map((h) => h.cs)) : null);
          return <button key={r.bridge.id} className="row" onClick={() => open(r.bridge.id)}>
            <span className={"ri " + (cs === 1 ? "ok" : cs && cs >= 3 ? "wait" : "gray")} style={cs ? { color: `var(--${["", "good", "fair", "poor", "sev"][cs]})` } : undefined}><Icon n="bridge" /></span>
            <span className="m"><b>{r.bridge.name}</b><span>{r.bridge.id} · {cs ? condWord(cs, r.bridge.pack) : "Not rated"}{r.bridge.status === "today" ? " · on today's route" : ""}</span></span><Icon n="chev" className="chev" /></button>;
        })}</div>}
    </div>
  </>;
}
function MiniMap({ rs, open }: { rs: ReturnType<typeof rows>; open: (sid: string) => void }) {
  const pts = rs.filter((r) => POINTS[r.bridge.id]); if (!pts.length) return null;
  const la = pts.map((r) => POINTS[r.bridge.id][0]), lo = pts.map((r) => POINTS[r.bridge.id][1]);
  const W = 361, H = 150, pad = 16; const x = (v: number) => pad + ((v - Math.min(...lo)) / (Math.max(...lo) - Math.min(...lo) || 1)) * (W - 2 * pad); const y = (v: number) => H - pad - ((v - Math.min(...la)) / (Math.max(...la) - Math.min(...la) || 1)) * (H - 2 * pad);
  return <div className="minimap"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Map of the district's bridges">
    {pts.map((r) => <circle key={r.bridge.id} cx={x(POINTS[r.bridge.id][1])} cy={y(POINTS[r.bridge.id][0])} r={r.bridge.status === "today" ? 7 : 5} style={{ fill: r.worst ? `var(--${["", "good", "fair", "poor", "sev"][r.worst]})` : "var(--t3)", stroke: "var(--pcard)", strokeWidth: 2, cursor: "pointer" }} onClick={() => open(r.bridge.id)} />)}
  </svg></div>;
}

function BridgeScreen({ sid, back, backLabel, open, done }: { sid: string; back: () => void; backLabel: string; open: (eid: string) => void; done: () => void }) {
  const s = getState(); const b = s.bridges.find((x) => x.id === sid)!;
  const calls = myCalls(s, sid); const v = myVisit(s, sid);
  return <>
    <div className="nb"><Back to={backLabel} go={back} /><span className="tt" /><span className="end"><Net /></span></div>
    <div className="cnt" data-testid="bridge">
      <div className="lt"><h2 className="one">{b.name}</h2></div>
      <div className="bhead">
        <span className="bt"><b data-testid="rated-count">{calls.length} of {b.elements.length} rated</b><span className="id">{b.id} · {b.owner}</span>
          <span className="segs">{b.elements.map((e) => { const c = calls.find((x) => x.elementId === e.id); return <i key={e.id} className={c?.cs ? "k" + c.cs : ""} />; })}</span></span>
        <Ring done={v ? b.elements.length : calls.length} total={b.elements.length} size={60} />
      </div>
      <div className="sec s"><span>Parts</span></div>
      <div className="grp parts">
        {b.elements.map((e) => {
          const nm = partName(b.pack, e.id); const c = calls.find((x) => x.elementId === e.id); const last = pastCycles(s, sid, e.id).pop();
          return (
            <div key={e.id} className={"row" + (c ? " dn" : "")} data-testid={`part-${e.id}`}>
              <button className="ri" style={{ background: "none", position: "absolute", inset: 0, width: "100%", height: "100%", borderRadius: 0 }} aria-label={c ? `Redo the ${nm}` : `Talk about the ${nm}`} onClick={() => open(e.id)} />
              <span className="ri"><Icon n={c ? "check" : partIcon(nm)} /></span>
              <span className="m"><b>{nm}</b><span>{c ? <><b className={"cw k" + c.cs} style={{ display: "inline", fontSize: 14 }}>{condWord(c.cs, b.pack)}</b> · rated just now</> : last ? `${condWord(last.cs, b.pack)} in ${last.year}` : "First inspection"}</span></span>
              {!c && last?.cs === 1 && !v ? <><button className="sgood" onClick={() => stillGood(b, e.id, e.totalQty)} data-testid={`good-${e.id}`} aria-label={`${nm}: Still Good, same as ${last.year}`} title="Still Good"><Icon n="check" /></button><Icon n="chev" className="chev" /></> : <Icon n="chev" className="chev" />}
            </div>
          );
        })}
      </div>
      {calls.length < b.elements.length && calls.length > 0 && !v && <p className="quiet" style={{ fontSize: 13, textAlign: "center", marginTop: 8 }}>Parts you skip are listed as not inspected.</p>}
    </div>
    <div className="bbar">
      {v ? <div className={"saved" + (v.report ? " ok" : "")} aria-live="polite"><Icon n={v.report ? "check" : "phone"} />{v.report ? "Sent" : getState().online ? "Saved on this phone. Sending now." : "Saved on this phone. Sends when signal returns."}</div>
        : <button className="pbtn" disabled={calls.length === 0} onClick={done} data-testid="finish"><Icon n="check" />Done with this bridge</button>}
    </div>
  </>;
}

const MEAS: [string, string][] = [["width", "wide"], ["thickness", "left"], ["depth", "deep"], ["diameter", "across"]];
function chipsOf(nm: string, r: CallResult, note: string) {
  return [nm, r.defectName?.replace(/\s*\(.*\)$/, ""), quantityChip(r, note),
    ...MEAS.map(([k, w]) => { const v = maxOf(r.measurements ?? [], k); return v === null ? null : `${v} in ${w}`; }), r.location].filter((x): x is string => !!x);
}
type Phase = "talk" | "ask" | "rated";
function PartScreen({ sid, eid, back }: { sid: string; eid: string; back: () => void }) {
  const s = getState(); const b = s.bridges.find((x) => x.id === sid)!;
  const card = useMemo(() => cardFor(s, sid, eid)!, [sid, eid]); // eslint-disable-line react-hooks/exhaustive-deps
  const p = getPack(card.pack); const nm = partName(b.pack, eid);
  const last = pastCycles(s, sid, eid).pop();
  const demo = b.demoNotes.filter((d) => d.elementId === eid).map((d) => d.note);
  const [said, setSaid] = useState<string[]>([]); // what the inspector already sent, one bubble each
  const [draft, setDraft] = useState("");
  const [question, setQuestion] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("talk");
  const [rated, setRated] = useState<Rated | null>(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<number | null>(null);
  const txRef = useRef<HTMLTextAreaElement>(null);
  const talk = useTalk((t) => setDraft((n) => (n ? n.replace(/\s*$/, " ") : "") + t), () => setTimeout(() => txRef.current?.focus(), 0));
  const down = useRef(0);
  const note = [...said, draft].map((x) => x.trim()).filter(Boolean).join(" ");
  const shown = rated?.r ?? liveCall(card, note);
  const items = shown.checklist.filter((c) => c.id !== PHOTO);
  const missing = items.filter((c) => !c.present);
  const firstMissing = p.priority.map((id) => missing.find((m) => m.id === id)).find(Boolean) ?? null;

  const rate = async () => {
    talk.stop(); if (!note.trim() || busy) return; setBusy(true); startModelDownload();
    const full = note; if (draft.trim()) { setSaid((x) => [...x, draft.trim()]); setDraft(""); }
    const out = await rateNote(card, full);
    setRated(out); setBusy(false); setPick(null);
    const w = whereRan(out.source, out.latencyMs);
    const need = out.r.checklist.find((c) => c.id !== PHOTO && !c.present);
    if (need && question === null) {
      const fm = p.priority.map((id) => out.r.checklist.find((m) => m.id === id && !m.present)).find(Boolean) ?? need;
      const m = askOf(out.raw);
      const q = (fm.key === "defect" ? out.r.ask : null) ?? (m && !/photo|picture|camera|shot/i.test(m) ? plain(m, b.pack) : fallbackAsk(fm.key, nm));
      setQuestion(q); setPhase("ask"); ev(w.kind, `Asked: “${q}”`, w.text.replace(/^Rated/, "Written"));
    } else {
      setPhase("rated"); try { navigator.vibrate?.(18); } catch { /* no haptics */ }
      ev(w.kind, `${nm}: ${condWord(out.r.cs, b.pack)}`, w.text);
    }
  };
  const answer = () => { setPhase("talk"); setRated(null); if (talk.available) talk.start(); else setTimeout(() => txRef.current?.focus(), 0); };
  const skip = () => { setPhase("rated"); try { navigator.vibrate?.(18); } catch { /* no haptics */ } if (rated) { const w = whereRan(rated.source, rated.latencyMs); ev(w.kind, `${nm}: ${condWord(rated.r.cs, b.pack)}`, w.text); } };
  const save = () => { saveCall(sid, eid, card, note, rated!, pick); ev("phone", `${nm} saved as ${condWord(pick ?? rated!.r.cs, b.pack)}`, getState().online ? "Saved on this phone" : "Saved on this phone, no signal needed"); back(); };
  const cs = pick ?? shown.cs;
  // Hold the mic to talk and let go to rate; a tap starts or stops listening.
  const micDown = () => { down.current = Date.now(); if (!talk.available) { txRef.current?.focus(); return; } if (!talk.on) talk.start(); };
  const micUp = () => { const held = Date.now() - down.current; down.current = 0; if (!talk.available) return; if (held >= 500) rate(); else if (talk.on && held > 0 && Date.now() - talk.t0 > 600) talk.stop(); };

  return <>
    <div className="nb"><Back to="Parts" go={() => { talk.stop(); back(); }} /><span className="tt">{nm}</span><span className="end"><Net /></span></div>
    <div className="cnt" data-testid="part">
      <div className="last"><Icon n="clock" /><span>{last ? <>Last time, {last.year}: <b className={"cw k" + last.cs}>{condWord(last.cs, b.pack)}</b>. {last.note}</> : "No past inspection on record for this part."}</span></div>
      <div className="thread">
        {said.map((t, i) => <div key={i} className="bubble">{t}</div>)}
        {question && phase !== "rated" && rated && <>
          <div className="bubble ai" data-testid="ask"><span className="who"><Icon n={rated.source === "IN_CLOUD" ? "cloud" : "phone"} />One more detail</span>{question}</div>
          {phase === "ask" && <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button className="pbtn" style={{ flex: 1, height: 44 }} onClick={answer} data-testid="answer"><Icon n="mic" />Answer</button>
            <button className="pbtn sec2" style={{ flex: 1, height: 44 }} onClick={skip} data-testid="skip">Skip</button></div>}
        </>}
        {talk.on && <div className="bubble">{talk.interim ? <span className="interim">{talk.interim}</span> : "Listening…"}<div className="wave" aria-hidden="true">{Array.from({ length: 22 }, (_, i) => <i key={i} style={{ animationDelay: `${(i % 7) * 0.11}s`, background: "#fff" }} />)}</div></div>}
      </div>
      {phase === "rated" && rated ? <div data-testid="rated">
        <div className="rated">
          <span className="burst" />
          <div className="k"><Icon n="check" />{pick && pick !== shown.cs ? "Your rating" : "Suggested rating"}</div>
          <div className={"word k" + cs}>{condWord(cs, b.pack)}</div>
          <CondBar cs={cs} />
          {last && cs ? <div className={"was" + (cs > last.cs ? " up" : "")} data-testid="was"><Icon n={cs > last.cs ? "up" : cs < last.cs ? "better" : "flat"} />{cs === last.cs ? `Same as ${last.year}` : `Was ${condWord(last.cs, b.pack)} in ${last.year}`}</div> : null}
          <div className="chips" data-testid="read">{chipsOf(nm, shown, note).map((c) => <span key={c}>{c}</span>)}</div>
          {(() => { const w = whereRan(rated.source, rated.latencyMs); return <span className={"where" + (w.kind === "cloud" ? " cloud" : w.kind === "code" ? " code" : "")} data-testid="read-by"><Icon n={w.kind === "cloud" ? "cloud" : "phone"} />{w.text}</span>; })()}
          {(() => { const line = codeChangeLine(shown, (k) => condWord(k, b.pack), (t) => plain(t, b.pack)); return line ? <div className="codechk" data-testid="code-check">{line}</div> : null; })()}
        </div>
        {shown.critical && <div className="crit"><Icon n="alert" />Call Sam, the district engineer, before you leave the site.</div>}
        {missing.length > 0 && <div className="missing"><b>Saved without:</b> {missing.map((m) => m.label.toLowerCase()).join(", ")}. The report shows it as missing.</div>}
      </div> : <>
        {talk.block && <div className="micnote" role="status" data-testid="mic-note"><Icon n={talk.block === "offline" ? "nosig" : "kb"} />{MIC_NOTE[talk.block]}</div>}
        {<textarea ref={txRef} className="txin" aria-label="What you see" data-testid="note" maxLength={2000} value={draft}
          onFocus={() => talk.stop()} onChange={(e) => { talk.stop(); setDraft(e.target.value); }} placeholder={said.length ? "Add the detail, or hold the mic" : talk.available ? "Hold the mic and say what you see, or type" : "Type what you see"} />}
        {!note && demo.map((d) => <button key={d} className="demo" onClick={() => { talk.stop(); setDraft(d); }}><Icon n="play" />Use the demo note: “{d}”</button>)}
        {note.trim() && phase === "talk" && <>
          <div className="sec"><span>What I have so far</span></div>
          <div className="grp" data-testid="checklist">
            {items.length === 0 && <div className="ck">Nothing more needed.</div>}
            {items.map((c) => <div key={c.id} className="ck" data-present={c.present}>{c.present ? <span className="ok"><Icon n="check" /></span> : <span className="no" />}{c.label}
              {!c.present && c === firstMissing && <small>Still needed</small>}</div>)}
          </div>
        </>}
      </>}
    </div>
    {phase === "rated" && rated ? <div className="bbar"><div className="savebar">
      <div className="who">{pick && pick !== shown.cs ? `You changed it from ${condWord(shown.cs, b.pack)}.` : "Suggested on this phone. You decide."}</div>
      <div className="pick" role="radiogroup" aria-label="Your rating">
        {[1, 2, 3, 4].map((k) => <button key={k} role="radio" aria-checked={cs === k} className={"k" + k + (cs === k ? " on" : "")} onClick={() => setPick(k === shown.cs ? null : k)}>{condWord(k, b.pack)}</button>)}
      </div>
      <button className="pbtn" onClick={save} data-testid="save">Save as {condWord(cs, b.pack)}</button>
    </div></div> : phase === "ask" ? null : (
      <div className="talkbar">
        <span className="hint">{talk.on ? <><b>{talk.time}</b>Let go to rate</> : busy ? <b>Rating…</b> : talk.available ? <><b>Hold to talk</b>Tap to start or stop</> : <>Type above</>}</span>
        <button className={"mic" + (talk.on ? " on" : "")} aria-label={talk.available ? (talk.on ? "Stop listening" : "Hold to talk") : "Type"} data-testid="mic"
          onPointerDown={micDown} onPointerUp={micUp} onPointerLeave={() => { if (down.current) micUp(); }} onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (talk.on) talk.stop(); else micDown(); } }}>
          <Icon n={talk.available ? "mic" : "kb"} /></button>
        <button className={"ratebtn" + (note.trim() ? " p" : "")} disabled={!note.trim() || busy} onClick={rate} data-testid="rate">{busy ? "Rating…" : "Rate"}</button>
      </div>)}
  </>;
}

/** The plain question for a missing detail when the model wrote none. */
function fallbackAsk(key: string, part: string): string {
  const p = part.toLowerCase();
  return ({
    defect: `What do you see on the ${p}?`, location: `Where on the ${p} is it?`, quantity: `How much of the ${p} does it cover?`,
    crack_width: "How wide is the widest crack?", remaining_thickness: "What thickness of steel is left?", spall_size: "How deep or wide is the spall?", engineer_notified: "Have you told the district engineer?",
  } as Record<string, string>)[key] ?? `Can you add the ${key.replace(/_/g, " ")}?`;
}

/** Why the mic can't be used here. The browser's speech service runs on a server, so it needs a connection (the iPhone's runs on the phone). */
export type MicBlock = "unsupported" | "offline" | "blocked" | "nomic" | null;
export const MIC_NOTE: Record<Exclude<MicBlock, null>, string> = {
  unsupported: "This browser has no speech input. Type instead.",
  offline: "No connection, so this browser can't hear you. Type instead. The iPhone app hears you with spotty or no signal.",
  blocked: "The microphone is blocked. Type instead, or allow it from the address bar.",
  nomic: "No microphone found. Type instead.",
};
/** Web Speech where the browser has it and can reach its speech service; otherwise the keyboard, with the reason. Each final phrase is appended. */
function useTalk(onFinal: (t: string) => void, onBlocked: () => void) {
  type SR = { start(): void; stop(): void; continuous: boolean; interimResults: boolean; lang: string; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
  const Ctor = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  const rec = useRef<SR | null>(null);
  const [on, setOn] = useState(false); const [interim, setInterim] = useState(""); const [t0, setT0] = useState(0); const [, tickN] = useState(0);
  const [block, setBlock] = useState<MicBlock>(() => (!Ctor ? "unsupported" : !navigator.onLine ? "offline" : null));
  useEffect(() => { if (!on) return; const i = setInterval(() => tickN((x) => x + 1), 500); return () => clearInterval(i); }, [on]);
  useEffect(() => () => rec.current?.stop(), []);
  useEffect(() => {
    const off = () => { setBlock((b) => (b === null ? "offline" : b)); rec.current?.stop(); };
    const back = () => setBlock((b) => (b === "offline" ? null : b));
    addEventListener("offline", off); addEventListener("online", back);
    return () => { removeEventListener("offline", off); removeEventListener("online", back); };
  }, []);
  const stopAll = () => { rec.current?.stop(); rec.current = null; setOn(false); setInterim(""); };
  const sec = on ? Math.floor((Date.now() - t0) / 1000) : 0;
  return {
    available: !block, block, on, interim, t0, time: `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`,
    start() {
      if (!Ctor || block || rec.current) return;
      if (!navigator.onLine) { setBlock("offline"); onBlocked(); return; }
      const r: SR = new Ctor(); r.continuous = true; r.interimResults = true; r.lang = "en-US";
      r.onresult = (e) => {
        let mid = "";
        for (let i = e.resultIndex; i < e.results.length; i++) { const x = e.results[i]; if (x.isFinal) onFinal(x[0].transcript.trim()); else mid += x[0].transcript; }
        setInterim(mid.trim());
      };
      r.onerror = (e) => {
        const b: MicBlock = e.error === "network" ? "offline" : e.error === "not-allowed" || e.error === "service-not-allowed" ? "blocked" : e.error === "audio-capture" ? "nomic" : null;
        if (b) { setBlock(b); stopAll(); onBlocked(); }
      };
      r.onend = () => { rec.current = null; setOn(false); setInterim(""); };
      rec.current = r; setT0(Date.now()); setOn(true);
      try { r.start(); } catch { rec.current = null; setOn(false); }
    },
    stop: stopAll,
  };
}

/** What is saved on this phone and what has been sent, newest first. Sends on its own when signal returns. */
function SyncScreen({ open }: { open: (sid: string) => void }) {
  const s = getState(); const online = s.online;
  const mine = s.visits.filter((v) => !v.seeded).sort((a, b) => (a.doneAt < b.doneAt ? 1 : -1));
  const waiting = mine.filter((v) => !v.report); const sent = mine.filter((v) => v.report);
  const loose = s.calls.filter((c) => !c.seeded && !mine.some((v) => v.structureId === c.structureId)).length;
  return <>
    <div className="brandrow"><Logo size={26} /><Net /></div>
    <div className="cnt" data-testid="sent">
      <div className="lt"><h2>Sync</h2></div>
      <div className="grp" style={{ marginTop: 8 }}>
        <div className="row big"><span className={"ri " + (online ? "ok" : "gray")}><Icon n={online ? "wifi" : "nosig"} /></span><span className="m"><b>{online ? "Online" : "No signal"}</b><span>{online ? (waiting.length ? "Sending what's waiting" : `Everything is sent · ${new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`) : "Visits wait here and send on their own"}</span></span></div>
      </div>
      <div className="sec s"><span>On this phone</span></div>
      {waiting.length === 0 && !loose ? <div className="grp"><div className="row plain"><Icon n="checkc" className="pi" /><span className="m"><span className="dim">Nothing waiting</span></span></div></div> :
        <div className="grp">
          {waiting.map((v) => { const b = s.bridges.find((x) => x.id === v.structureId)!; return (
            <div key={v.inspectionId} className="row" data-testid={`sent-${b.id}`}><span className="ri wait"><Icon n={online ? "sync" : "phone"} /></span>
              <span className="m"><b>{b.name}</b><span>{myCalls(s, b.id).length} ratings · {online ? "Sending…" : "Waiting for signal"}</span></span></div>); })}
          {loose > 0 && <div className="row"><span className="ri gray"><Icon n="phone" /></span><span className="m"><b>{loose} rating{loose === 1 ? "" : "s"} in progress</b><span>Sends with the visit when you finish the bridge</span></span></div>}
        </div>}
      <div className="sec s"><span>Sent</span></div>
      {sent.length === 0 ? <div className="empty2" style={{ padding: "24px" }}><Icon n="sent" /><b>Nothing sent yet</b><span>Finish a bridge and its report shows here.</span></div> :
        <div className="grp">{sent.map((v) => { const b = s.bridges.find((x) => x.id === v.structureId)!; return (
          <button key={v.inspectionId} className="row" onClick={() => open(b.id)} data-testid={`sent-${b.id}`}><span className="okdot"><Icon n="check" /></span>
            <span className="m"><b>{b.name}</b><span>Sent. Tap to see the report.</span></span><Icon n="chev" className="chev" /></button>); })}</div>}
    </div>
  </>;
}

function SettingsScreen() {
  const theme = useTheme(); const [dm, setDm] = useState<"ready" | "downloading" | "none" | "…">("…");
  useEffect(() => { deviceModel().then(setDm); }, []);
  const row = (icon: string, title: string, val: React.ReactNode) => <div className="row set"><Icon n={icon} className="si" /><span className="m"><b>{title}</b></span>{typeof val === "string" ? <span className="val">{val}</span> : val}</div>;
  const status = dm === "ready" ? "Ready" : dm === "downloading" ? "Downloading" : dm === "none" ? "iPhone only" : "Checking…";
  return <>
    <div className="brandrow"><Logo size={26} /><Net /></div>
    <div className="cnt" data-testid="settings-phone">
      <div className="lt"><h2>Settings</h2></div>
      <div className="prof"><span className="avatar">AO</span><span><b>Alex Ortiz</b><span>Field inspector · District 4 · San Jose</span></span></div>
      <div className="sec s"><span>On-device model</span></div>
      <div className="grp">
        {row("phone", "Model", <span className={"val" + (dm === "ready" ? " okv" : "")}>{status}</span>)}
        {row("shield", "Ratings run", "On this phone first")}
        <a className="row set" href="/evals" onClick={nav("/evals")}><Icon n="gauge" className="si" /><span className="m"><b>On-device check</b></span><span className="val">Evals</span><Icon n="chev" className="chev" /></a>
      </div>
      <p className="foot">On the iPhone, Apple's on-device model rates every note, even with spotty or no signal. This browser {dm === "ready" ? "has Chrome's built-in model ready." : "rates in the cloud or in code, and says which."}</p>
      <div className="sec s"><span>Preferences</span></div>
      <div className="grp">
        {row("contrast", "Appearance", <label className="pop"><select aria-label="Appearance" value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>{(["system", "light", "dark"] as Theme[]).map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}</select><Icon n="updown" /></label>)}
        {row("ruler", "Units", <span className="pop">US (in, ft)<Icon n="updown" /></span>)}
      </div>
      <div className="sec s"><span>Data</span></div>
      <div className="grp">
        {row("sync", "District data", LIVE ? "Live" : "Demo")}
      </div>
      <p className="foot">Demo inspector. Real place names, sample bridges and ratings. Not for engineering or safety decisions.</p>
    </div>
  </>;
}

function ReportScreen({ sid, back }: { sid: string; back: () => void }) {
  const [copied, setCopied] = useState(false);
  const share = (name: string, r: VisitReport | null) => {
    if (!r) return;
    const text = [name, ...r.changes.filter((c) => c.dir !== "SAME").map((c) => "- " + plain(c.text)), ...r.repairs.map((x, i) => `${i + 1}. ${plain(x.action)}`)].join("\n");
    navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }, () => {});
  };
  const s = getState(); const b = s.bridges.find((x) => x.id === sid)!; const v = myVisit(s, sid); const rep = v?.report;
  const when: Record<string, [string, string]> = { NOW: ["now", "First"], SOON: ["soon", "Next"], PLAN: ["", "Later"] };
  return <>
    <div className="nb"><Back to="Sync" go={back} /><span className="tt" /><span className="end"><button className="bk" aria-label="Copy the report" onClick={() => share(b.name, rep ?? null)}><Icon n="share" /></button></span></div>
    <div className="cnt" data-testid="phone-report">
      <div className="lt"><h2 className="one">{b.name}</h2></div>
      <div className="id">{b.id}</div>
      {rep && <div className="ledger" data-testid="ledger"><Icon n="phone" />{ledgerText(ledger(myCalls(s, sid), v?.reportBy))}</div>}
      {copied && <div className="copied" role="status"><Icon n="check" />Copied</div>}
      {rep && <div className="rcard cl">
        <div className="k"><Icon n="cloud" />Checked against past inspections</div>
        {rep.changes.filter((c) => c.dir !== "SAME").map((c) => <p key={c.elementId} className="li"><Icon n={c.dir === "WORSE" ? "up" : c.dir === "BETTER" ? "better" : "flat"} className={c.dir === "WORSE" ? "up" : ""} /><span>{plain(c.text, b.pack)}</span></p>)}
        {rep.links.map((l) => <p key={l.elements.join()} className="li"><Icon n="link" /><span>{plain(l.text, b.pack)}</span></p>)}
        {rep.changes.every((c) => c.dir === "SAME") && rep.links.length === 0 && <p>No change since last time.</p>}
      </div>}
      {rep && rep.repairs.length > 0 && <div className="rcard">
        <div className="k"><Icon n="wrench" />Repairs, most urgent first</div>
        {rep.repairs.map((x, i) => <div className="prk" key={i}><span className="no">{i + 1}</span><span>{plain(x.action, b.pack)}</span><span className={"tag " + when[x.when][0]}>{when[x.when][1]}</span></div>)}
      </div>}
      <p className="signs"><Icon n="sign" />Sam, the district engineer, reads this and signs it off.</p>
    </div>
  </>;
}
