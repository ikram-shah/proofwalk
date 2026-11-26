// /try: the inspector's iPhone, drawn at true size and run on the same core as the app.
// Talk about a part, the phone rates it (no signal needed) and asks for the one missing detail; Done with this bridge sends the visit.
import { useEffect, useMemo, useRef, useState } from "react";
import { liveCall, runCall, parseCall, callElement, askOf, maxOf, quantityChip, pack as getPack, type Card, type CallResult } from "@elementcall/core";
import { getProvider, LIVE, HYBRID } from "./ai";
import { nav } from "./App";
import { cardFor, finishVisit, getState, latestCalls, now, partName, pastCycles, runVisitReports, setState, uid, useStore, visitOf, type Bridge, type Call } from "./store";
import { CondBar, Icon, Ring, condWord, partIcon, plain } from "./ui";
import { ledger, ledgerText } from "./ledger";
import { SAMPLE_BRIDGE, SAMPLE_NOTES } from "./sample";

const PHOTO = 6; // the pack's "Photo with scale" item; this voice-only app never asks for a photo
type Scr = { s: "today" } | { s: "bridge"; sid: string } | { s: "part"; sid: string; eid: string } | { s: "sent" } | { s: "report"; sid: string };

/** The plain question for a missing detail when the model wrote none. */
function fallbackAsk(key: string, part: string): string {
  const p = part.toLowerCase();
  return ({
    defect: `What do you see on the ${p}?`, location: `Where on the ${p} is it?`, quantity: `How much of the ${p} does it cover?`,
    crack_width: "How wide is the widest crack?", remaining_thickness: "What thickness of steel is left?", spall_size: "How deep or wide is the spall?", engineer_notified: "Have you told the engineer?",
  } as Record<string, string>)[key] ?? `Can you add the ${key.replace(/_/g, " ")}?`;
}

function sendAfter() { if (getState().online) getProvider().then(({ provider }) => runVisitReports(provider)); }

interface Rated { r: CallResult; raw: string; source: string; modelId: string; latencyMs: number }
/** Chrome's built-in model is downloaded and ready. ONLY_ON_DEVICE waits for a download, so check first. */
async function deviceModelReady(): Promise<boolean> {
  const LM = (globalThis as { LanguageModel?: { availability(): Promise<string> } }).LanguageModel;
  try { return !!LM && (await LM.availability()) === "available"; } catch { return false; }
}
/** Rate one note. With No signal on, only the on-device model may answer; when the browser has none ready, code rates it on the phone. */
async function rateNote(card: Card, note: string): Promise<Rated> {
  const offline = !getState().online;
  if (offline && LIVE && !(HYBRID && await deviceModelReady())) return { r: liveCall(card, note), raw: "", source: "RULES", modelId: "code only", latencyMs: 0 };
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
  const c: Call = { id: uid(), inspectionId: `web-${b.id}`, structureId: b.id, elementId: eid, pack: b.pack, note: "Still good, no change since last time.", defect: null, cs: 1, q: totalQty, unit: e.unit,
    location: null, label: "READY", missing: [], source: "RULES", modelId: "code only", latencyMs: 0, edited: false, rev: 0, createdAt: now(), seeded: false };
  setState((st) => ({ ...st, calls: [...st.calls, c] }));
}
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

export default function Try() {
  const online = useStore((s) => s.online);
  useStore((s) => s.calls); useStore((s) => s.visits);
  const [scr, setScr] = useState<Scr>({ s: "today" });
  const [label, setLabel] = useState("");
  const [step, setStep] = useState(""); // the sample run's current step, shown beside the phone
  const [runningSample, setRunningSample] = useState(false);
  useEffect(() => { getProvider().then((p) => setLabel(p.label)); }, []);
  const route = getState().bridges.filter((b) => b.status === "today");
  const waiting = getState().visits.filter((v) => !v.seeded && !v.report).length;
  const lastIn = getState().visits.filter((v) => !v.seeded && v.report).sort((a, b) => (a.doneAt < b.doneAt ? 1 : -1))[0];
  const justIn = lastIn ? getState().bridges.find((b) => b.id === lastIn.structureId)?.name : null;
  const nextPart = () => {
    const s = getState();
    const b = route.find((x) => !visitOf(s, x.id) && latestCalls(s, x.id).length < x.elements.length);
    const e = b?.elements.find((x) => !latestCalls(s, b.id).some((c) => c.elementId === x.id));
    if (b && e) setScr({ s: "part", sid: b.id, eid: e.id });
  };

  // One full visit with no signal, then one cloud call for the report: what a judge can watch in a minute.
  const sample = getState().bridges.find((x) => x.id === SAMPLE_BRIDGE);
  const sampleDone = !!(sample && visitOf(getState(), sample.id) && !getState().signoffs.some((x) => x.structureId === SAMPLE_BRIDGE));
  const runSample = async () => {
    if (!sample || runningSample) return; setRunningSample(true);
    try {
      setState((st) => ({ ...st, online: false })); setScr({ s: "bridge", sid: sample.id });
      for (const e of sample.elements) {
        if (latestCalls(getState(), sample.id).some((c) => c.elementId === e.id)) continue;
        const nm = partName(sample.pack, e.id); const note = SAMPLE_NOTES[e.id];
        if (!note) continue;
        if (note === "GOOD") { setStep(`${nm}: Still Good, same as last time.`); stillGood(sample, e.id, e.totalQty); await wait(700); continue; }
        setStep(`${nm}: “${note}”`);
        const card = cardFor(getState(), sample.id, e.id)!;
        saveCall(sample.id, e.id, card, note, await rateNote(card, note), null); await wait(900);
      }
      finishVisit(sample.id); setStep("Done with this bridge. No signal, so the visit waits on the phone."); await wait(1800);
      setState((st) => ({ ...st, online: true })); setScr({ s: "sent" }); setStep("Signal is back. One cloud call writes the visit report.");
      const { provider } = await getProvider(); await runVisitReports(provider);
      if (visitOf(getState(), sample.id)?.report) { setScr({ s: "report", sid: sample.id }); setStep(""); }
      else setStep("The visit report didn't come back. It tries again the next time signal is on.");
    } finally { setRunningSample(false); }
  };

  let body;
  if (scr.s === "part") body = <PartScreen key={scr.sid + scr.eid} sid={scr.sid} eid={scr.eid} back={() => setScr({ s: "bridge", sid: scr.sid })} />;
  else if (scr.s === "bridge") body = <BridgeScreen sid={scr.sid} back={() => setScr({ s: "today" })} open={(eid) => setScr({ s: "part", sid: scr.sid, eid })}
    done={() => { finishVisit(scr.sid); sendAfter(); setScr({ s: "today" }); }} />;
  else if (scr.s === "report") body = <ReportScreen sid={scr.sid} back={() => setScr({ s: "sent" })} />;
  else body = <>
    {scr.s === "today" ? <TodayScreen route={route} open={(sid) => setScr({ s: "bridge", sid })} /> : <SentScreen open={(sid) => setScr({ s: "report", sid })} />}
    <nav className="dock" aria-label="Phone tabs">
      <button className={"tab" + (scr.s === "today" ? " on" : "")} onClick={() => setScr({ s: "today" })}><span className="ic"><Icon n="today" /></span>Today</button>
      <button className="mic" aria-label="Talk about the next part" data-testid="dock-mic" onClick={nextPart}><Icon n="mic" /></button>
      <button className={"tab" + (scr.s === "sent" ? " on" : "")} onClick={() => setScr({ s: "sent" })} data-testid="tab-sent">
        <span className="ic"><Icon n="sent" />{waiting > 0 && <span className="bdg">{waiting}</span>}</span>Sent</button>
    </nav>
  </>;

  return (
    <div className="try">
      <div className="ph" data-testid="phone">
        <div className="isl" />
        <div className="sbar" aria-hidden="true"><span>9:41</span><Icon n={online ? "sig" : "nosig"} /></div>
        {body}
      </div>
      <aside className="try-side">
        <h1>Try the inspector's phone</h1>
        <ol className="steps">
          <li><b>Turn on No signal.</b> The phone rates each part by itself.</li>
          <li><b>Say what you see.</b> It asks for the one detail still missing.</li>
          <li><b>Finish the bridge, then turn signal back on.</b> One cloud call writes the visit report, and the district view updates.</li>
        </ol>
        <button className="b p sample" onClick={runSample} disabled={!sample || sampleDone || runningSample} data-testid="sample-run">
          {sampleDone ? "Sample bridge done" : "Run a sample bridge"}</button>
        {step && <p className="sample-step" aria-live="polite" data-testid="sample-step">{step}</p>}
        <div className="ctl">
          <label className="sw" title="Like airplane mode: ratings still work, the visit waits to send">
            <input type="checkbox" role="switch" aria-label="No signal" checked={!online} onChange={(e) => setState((s) => ({ ...s, online: !e.target.checked }))} /><i />No signal
          </label>
          <a className="b line" href="/district" onClick={nav("/district")}>Open the district view</a>
        </div>
        <p className="engine">Ratings in this browser: {label || "…"}.</p>
        {justIn && <a className="landed" href="/district" onClick={nav("/district")} data-testid="landed"><Icon n="check" />Report in for {justIn}. See it on the district view<Icon n="chev" /></a>}
      </aside>
    </div>
  );
}

/** Signal status in the navigation bar, like iOS: shown only with no signal or visits waiting.
 *  Work is saved on the phone either way; the Today rows and the Sent tab say what waits. */
function Net() {
  const online = useStore((st) => st.online); useStore((st) => st.visits);
  const waiting = getState().visits.filter((v) => !v.seeded && !v.report).length;
  if (online && waiting === 0) return <span />;
  const full = online ? `Sending ${waiting === 1 ? "1 visit" : `${waiting} visits`}` : `Saved on this phone until signal returns${waiting > 0 ? `, ${waiting} to send` : ""}`;
  return <span className={"net" + (online ? " up" : "")} data-testid="net" role="status" aria-label={full} title={full}>
    {online ? <i className="spin" /> : <Icon n="nosig" />}{online ? "Sending" : "No signal"}</span>;
}

function TodayScreen({ route, open }: { route: Bridge[]; open: (sid: string) => void }) {
  const s = getState();
  const done = route.filter((b) => visitOf(s, b.id)).length;
  return (
    <div className="cnt" data-testid="today">
      <div className="lt">Today<Net /></div>
      <div className="sh">{route.length} bridges · {done} done</div>
      <div className="hd">Route</div>
      <div className="grp">
        {route.map((b) => {
          const calls = latestCalls(s, b.id); const v = visitOf(s, b.id);
          const sub = v ? (v.report ? "Sent" : "Saved on this phone, sends when signal returns") : `${b.id} · ${calls.length} of ${b.elements.length} rated`;
          return (
            <button key={b.id} className="rw" data-testid={`bridge-${b.id}`} onClick={() => open(b.id)}>
              <Ring done={v ? b.elements.length : calls.length} total={b.elements.length} />
              <span className="m"><b>{b.name}</b><span>{sub}</span></span>
              <Icon n="chev" className="chev" />
            </button>
          );
        })}
      </div>
      {done < route.length && <p className="hint">Tap the mic and say what you see.</p>}
    </div>
  );
}

function BridgeScreen({ sid, back, open, done }: { sid: string; back: () => void; open: (eid: string) => void; done: () => void }) {
  const s = getState(); const b = s.bridges.find((x) => x.id === sid)!;
  const calls = latestCalls(s, sid); const v = visitOf(s, sid);
  return <>
    <div className="ib"><button className="bk" onClick={back}><Icon n="back" />Today</button><span className="tt" /><Net /></div>
    <div className="cnt" data-testid="bridge">
      <div className="lt">{b.name}</div>
      <div className={"sh" + (calls.length === b.elements.length ? " all" : "")} data-testid="rated-count">{b.id} · {calls.length} of {b.elements.length} rated</div>
      <div className="hd">Parts</div>
      <div className="tiles">
        {b.elements.map((e) => {
          const nm = partName(b.pack, e.id); const c = calls.find((x) => x.elementId === e.id); const last = pastCycles(s, sid, e.id).pop();
          if (c) return (
            <div key={e.id} className="tile dn" data-testid={`part-${e.id}`}>
              <button className="open" aria-label={`Redo the ${nm}`} onClick={() => open(e.id)} />
              <Icon n={partIcon(nm)} /><b>{nm}</b><span><i className={"tdot k" + c.cs} />{condWord(c.cs, b.pack)}</span>
            </div>
          );
          return (
            <div key={e.id} className="tile" data-testid={`part-${e.id}`}>
              <button className="open" aria-label={`Talk about the ${nm}`} onClick={() => open(e.id)} />
              <Icon n={partIcon(nm)} /><b>{nm}</b>
              {last?.cs === 1 ? <button className="q1" onClick={() => stillGood(b, e.id, e.totalQty)} data-testid={`good-${e.id}`}><Icon n="check" />Still Good</button>
                : <span>{last ? `${condWord(last.cs, b.pack)} in ${last.year}` : "First inspection"}</span>}
            </div>
          );
        })}
      </div>
      {calls.length < b.elements.length && calls.length > 0 && !v && <div className="helper">Parts you skip are listed as not inspected.</div>}
    </div>
    <div className="pbar">
      {v ? <div className="pbtn" aria-live="polite"><Icon n="check" />{v.report ? "Sent" : getState().online ? "Saved on this phone. Sending now." : "Saved on this phone. Sends when signal returns."}</div>
        : <button className="pbtn p" disabled={calls.length === 0} onClick={done} data-testid="finish">Done with this bridge</button>}
    </div>
  </>;
}

type Phase = "talk" | "ask" | "rated";

const MEAS: [string, string][] = [["width", "wide"], ["thickness", "left"], ["depth", "deep"], ["diameter", "across"]];
/** What the phone read from the note, as chips, and where the reading ran ("On this phone · 1.2 s"). No model names. */
function Read({ nm, r, note, by, need }: { nm: string; r: CallResult; note: string; by: { source: string; latencyMs: number; modelId?: string } | null; need?: string }) {
  const chips = [nm, r.defectName?.replace(/\s*\(.*\)$/, ""), quantityChip(r, note),
    ...MEAS.map(([k, w]) => { const v = maxOf(r.measurements ?? [], k); return v === null ? null : `${v} in ${w}`; }), r.location].filter((x): x is string => !!x);
  const t = by ? `${(by.latencyMs / 1000).toFixed(1)} s` : "";
  const where = !by || by.source === "RULES" ? "Worked out in code" : by.source === "ON_DEVICE" ? `On this phone · ${t}` : by.source === "IN_CLOUD" ? `In the cloud · ${t}` : by.source === "FIXTURE" ? `${by.modelId?.includes("IN_CLOUD") ? "Saved cloud answer" : "Saved answer"} · ${t}` : "Demo answer, no model";
  return <div className="read" data-testid="read">
    <div className="rch">{chips.map((c) => <span key={c}>{c}</span>)}{need && <span className="need">{need.toLowerCase()}</span>}</div>
    <div className="rby" data-testid="read-by"><Icon n={by?.source === "IN_CLOUD" ? "cloud" : "phone"} />{where}</div>
  </div>;
}
function PartScreen({ sid, eid, back }: { sid: string; eid: string; back: () => void }) {
  const s = getState(); const b = s.bridges.find((x) => x.id === sid)!;
  const card = useMemo(() => cardFor(s, sid, eid)!, [sid, eid]); // eslint-disable-line react-hooks/exhaustive-deps
  const p = getPack(card.pack); const nm = partName(b.pack, eid);
  const last = pastCycles(s, sid, eid).pop();
  const demo = b.demoNotes.filter((d) => d.elementId === eid).map((d) => d.note);
  const [note, setNote] = useState("");
  const [phase, setPhase] = useState<Phase>("talk");
  const [rated, setRated] = useState<Rated | null>(null);
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<number | null>(null);
  const talk = useTalk((t) => setNote((n) => (n ? n.replace(/\s*$/, " ") : "") + t));
  const txRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (talk.available) talk.start(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = rated?.r ?? liveCall(card, note);
  const items = shown.checklist.filter((c) => c.id !== PHOTO);
  const missing = items.filter((c) => !c.present);
  const firstMissing = p.priority.map((id) => missing.find((m) => m.id === id)).find(Boolean) ?? null;

  const rate = async () => {
    talk.stop(); if (!note.trim()) return; setBusy(true);
    const out = await rateNote(card, note);
    setRated(out); setBusy(false);
    const need = out.r.checklist.some((c) => c.id !== PHOTO && !c.present);
    setPhase(need && !asked ? "ask" : "rated");
  };
  const reopen = (extra = "") => { setAsked(true); setPhase("talk"); setRated(null); if (extra) setNote((n) => n.replace(/\s*$/, " ") + extra); };
  const answer = () => { reopen(); if (talk.available) talk.start(); else setTimeout(() => txRef.current?.focus(), 0); };
  const save = () => { saveCall(sid, eid, card, note, rated!, pick); back(); };

  // The phone model writes the follow-up question; code falls back to a plain one. Never a photo request.
  const q = (() => {
    if (!rated || !firstMissing) return null;
    const m = askOf(rated.raw);
    return m && !/photo|picture|camera|shot/i.test(m) ? plain(m, b.pack) : fallbackAsk(firstMissing.key, nm);
  })();
  const cs = pick ?? shown.cs;

  return <>
    <div className="ib"><button className="bk" onClick={() => { talk.stop(); back(); }}><Icon n="back" />Parts</button><span className="tt">{nm}</span><Net /></div>
    <div className="cnt" data-testid="part">
      <div className="prev">{last ? <>Last time, {last.year}: <b className={"cw k" + last.cs}>{condWord(last.cs, b.pack)}</b>. {last.note}</> : "No past inspection on record for this part."}</div>
      {phase !== "rated" ? <>
        <textarea ref={txRef} className="txin" aria-label="What you see" data-testid="note" maxLength={2000} value={note + (talk.interim ? (note ? " " : "") + talk.interim : "")}
          onChange={(e) => { talk.stop(); setNote(e.target.value); }} placeholder={talk.on ? "Listening. Say what you see." : "Say or type what you see."} />
        {phase === "ask" && rated && <Read nm={nm} r={rated.r} note={note} by={rated} need={firstMissing?.label} />}
        {!note && demo.map((d) => <button key={d} className="demo" onClick={() => { talk.stop(); setNote(d); }}>Use the demo note: “{d}”</button>)}
        {note.trim() && phase !== "ask" && <>
          <div className="hd">What I have so far</div>
          <div className="grp" data-testid="checklist">
            {items.length === 0 && <div className="ck">Nothing more needed.</div>}
            {items.map((c) => (
              <div key={c.id} className="ck" data-present={c.present}>
                {c.present ? <span className="ok"><Icon n="check" /></span> : <span className="no" />}{c.label}
                {!c.present && c === firstMissing && <small><span className="hv">Still needed</span></small>}
              </div>
            ))}
          </div>
        </>}
      </> : <div data-testid="rated">
        <div className="sug">{pick && pick !== shown.cs ? "Your rating" : "Suggested rating"}</div>
        <div className="rate"><CondBar cs={cs} /><b className={"cw k" + cs}>{condWord(cs, b.pack)}</b></div>
        {last && cs ? <div className={"was" + (cs > last.cs ? " up" : "")} data-testid="was">{cs === last.cs ? `Same as ${last.year}` : `Was ${condWord(last.cs, b.pack)} in ${last.year}`}{cs > last.cs ? " · worse" : cs < last.cs ? " · better" : ""}</div> : null}
        <Read nm={nm} r={shown} note={note} by={rated} />
        {shown.critical && <div className="pcard crit"><Icon n="alert" /> Tell the engineer before you leave the site.</div>}
        {missing.length > 0 && <div className="pcard"><div className="k">Saved without</div><p>{missing.map((m) => m.label).join(", ")}. The report shows it as missing.</p></div>}
      </div>}
    </div>
    <div className="pbar">
      {phase === "rated" ? <div className="savebar">
        <div className="who">{pick && pick !== shown.cs ? `You changed it from ${condWord(shown.cs, b.pack)}.` : "Suggested on this phone. You decide."}</div>
        <div className="pick" role="radiogroup" aria-label="Your rating">
          {[1, 2, 3, 4].map((k) => <button key={k} role="radio" aria-checked={cs === k} className={"k" + k + (cs === k ? " on" : "")} onClick={() => setPick(k === shown.cs ? null : k)}>{condWord(k, b.pack)}</button>)}
        </div>
        <button className="pbtn p" onClick={save} data-testid="save">Save as {condWord(cs, b.pack)}</button>
      </div> : talk.on ? (
        <button className="pbtn rec" onClick={rate} aria-label="Stop and rate"><span className="rd" /><span className="tm">{talk.time}</span><span className="wv">{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ animationDelay: `${(i % 7) * 0.12}s` }} />)}</span><span className="stop"><i /></span></button>
      ) : <>
        <span className="mspace" />
        <button className="bigmic" aria-label={talk.available ? "Talk" : "Type"} onClick={() => (talk.available ? talk.start() : txRef.current?.focus())}><Icon n={talk.available ? "mic" : "kb"} /></button>
        <button className="pbtn p rt" disabled={!note.trim() || busy} onClick={rate} data-testid="rate">{busy ? "Rating…" : "Rate it"}</button>
      </>}
    </div>
    {phase === "ask" && q && (
      <div className="sheet" role="dialog" aria-label="One more detail" data-testid="ask">
        <div className="grab" />
        <div className="q">{q}</div>
        <div className="sh">{plain(p.evidence.find((e) => e.id === firstMissing!.id)?.why ?? "", b.pack)}</div>
        {firstMissing!.key === "engineer_notified" && <div className="ans"><button onClick={() => reopen("Engineer notified.")}>Yes, I told the engineer</button></div>}
        <button className="pbtn p" style={{ width: "100%", marginTop: 16 }} onClick={answer} data-testid="answer"><Icon n="mic" />Answer</button>
        <button className="qlink" onClick={() => setPhase("rated")} data-testid="skip">Skip, save it as not recorded</button>
      </div>
    )}
  </>;
}

/** Web Speech where the browser has it; otherwise the keyboard. Each final phrase is appended to the note. */
function useTalk(onFinal: (t: string) => void) {
  type SR = { start(): void; stop(): void; continuous: boolean; interimResults: boolean; lang: string; onresult: ((e: any) => void) | null; onend: (() => void) | null };
  const Ctor = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  const rec = useRef<SR | null>(null);
  const [on, setOn] = useState(false); const [interim, setInterim] = useState(""); const [t0, setT0] = useState(0); const [, tick] = useState(0);
  useEffect(() => { if (!on) return; const i = setInterval(() => tick((x) => x + 1), 500); return () => clearInterval(i); }, [on]);
  useEffect(() => () => rec.current?.stop(), []);
  const sec = on ? Math.floor((Date.now() - t0) / 1000) : 0;
  return {
    available: !!Ctor, on, interim, time: `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`,
    start() {
      if (!Ctor || rec.current) return;
      const r: SR = new Ctor(); r.continuous = true; r.interimResults = true; r.lang = "en-US";
      r.onresult = (e) => {
        let mid = "";
        for (let i = e.resultIndex; i < e.results.length; i++) { const x = e.results[i]; if (x.isFinal) onFinal(x[0].transcript.trim()); else mid += x[0].transcript; }
        setInterim(mid.trim());
      };
      r.onend = () => { rec.current = null; setOn(false); setInterim(""); };
      rec.current = r; setT0(Date.now()); setOn(true);
      try { r.start(); } catch { rec.current = null; setOn(false); }
    },
    stop() { rec.current?.stop(); rec.current = null; setOn(false); setInterim(""); },
  };
}

function SentScreen({ open }: { open: (sid: string) => void }) {
  const s = getState(); const mine = s.visits.filter((v) => !v.seeded).sort((a, b) => (a.doneAt < b.doneAt ? 1 : -1));
  return (
    <div className="cnt" data-testid="sent">
      <div className="lt">Sent<Net /></div>
      {mine.length === 0 ? <div className="sh" style={{ marginTop: 8 }}>Nothing yet. Finish a bridge and it shows here.</div> : <>
        <div className="hd">Bridges</div>
        <div className="grp">
          {mine.map((v) => {
            const b = s.bridges.find((x) => x.id === v.structureId)!;
            return (
              <button key={v.inspectionId} className="rw" onClick={() => v.report && open(b.id)} disabled={!v.report} data-testid={`sent-${b.id}`}>
                <Icon n={v.report ? "check" : "sent"} />
                <span className="m"><b>{b.name}</b><span>{v.report ? "Sent. Tap to see the report." : s.online ? "Sending…" : "Waiting for signal"}</span></span>
                {v.report && <Icon n="chev" className="chev" />}
              </button>
            );
          })}
        </div>
      </>}
    </div>
  );
}

function ReportScreen({ sid, back }: { sid: string; back: () => void }) {
  const s = getState(); const b = s.bridges.find((x) => x.id === sid)!; const v = visitOf(s, sid); const rep = v?.report;
  const when: Record<string, string> = { NOW: "Now", SOON: "Soon", PLAN: "Plan" };
  return <>
    <div className="ib"><button className="bk" onClick={back}><Icon n="back" />Sent</button><span className="tt" /><Net /></div>
    <div className="cnt" data-testid="phone-report">
      <div className="bt">{b.name}</div>
      <div className="sh">{b.id}</div>
      {rep && <div className="ledger" data-testid="ledger"><Icon n="phone" />{ledgerText(ledger(latestCalls(s, sid), v?.reportBy))}</div>}
      {rep && <div className="pcard ch">
        <div className="k"><Icon n="cloud" />Checked against past inspections</div>
        {rep.changes.filter((c) => c.dir !== "SAME").map((c) => <p key={c.elementId}>{c.text}</p>)}
        {rep.links.map((l) => <p key={l.elements.join()}>{l.text}</p>)}
        {rep.changes.every((c) => c.dir === "SAME") && rep.links.length === 0 && <p>No change since last time.</p>}
      </div>}
      {rep && rep.repairs.length > 0 && <div className="pcard">
        <div className="k"><Icon n="wrench" />Repairs, most urgent first</div>
        {rep.repairs.map((x, i) => <div className="prk" key={i}><span className="no">{i + 1}</span><span>{x.action}</span><span className="w">{when[x.when]}</span></div>)}
      </div>}
      <div className="helper">Your manager reads this and signs it off.</div>
    </div>
  </>;
}
