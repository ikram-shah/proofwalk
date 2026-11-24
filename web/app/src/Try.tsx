// /try: Route, the phone's element flow in a browser on the same core. Live evidence check on every keystroke, model call on a pause.
import { useEffect, useMemo, useRef, useState } from "react";
import { compileCard, liveCall, runCall, parseCall, callElement, pack as getPack, levelLong, levelName, fmt, RC_DEFAULTS, type Card, type RunResult } from "@elementcall/core";
import { getProvider, LIVE, HYBRID } from "./ai";
import { BRIDGE_EVENT } from "./App";
import { cardFor, getState, latestCalls, now, runRechecks, setState, uid, useStore, type Call } from "./store";
import { Glyph, Icon } from "./ui";

const NSPIRE_CARD = compileCard("nspire", { structureId: "Unit 4B", bridgeName: "Building 12 (housing card, demo)", elementId: "OUTLET", totalQty: 6, fractureCritical: false, last: null, overrides: [] });
const NSPIRE_NOTE = "outlet by tub cover missing, wires showing";
const SRC: Record<string, string> = { ON_DEVICE: "On-device", IN_CLOUD: "Cloud", MOCK: "MOCK (not a model)", FIXTURE: "Fixture replay" };

export default function Try() {
  const bridges = useStore((s) => s.bridges.filter((b) => b.status === "today"));
  const online = useStore((s) => s.online);
  useStore((s) => s.calls); // re-render when a call lands so the route rows tick
  const [sid, setSid] = useState<string | null>(null);
  const [eid, setEid] = useState<string | null>(null);
  const [nspire, setNspire] = useState(false);
  const [label, setLabel] = useState("");
  useEffect(() => { getProvider().then((p) => setLabel(p.label)); }, []);
  useEffect(() => {
    const f = (e: Event) => { const id = (e as CustomEvent<string>).detail; setEid(null); setNspire(false); requestAnimationFrame(() => document.getElementById("b-" + id)?.scrollIntoView({ block: "start", behavior: "smooth" })); };
    addEventListener(BRIDGE_EVENT, f); return () => removeEventListener(BRIDGE_EVENT, f);
  }, []);
  const card = nspire ? NSPIRE_CARD : sid && eid ? cardFor(getState(), sid, eid) : null;
  const toRoute = () => { setEid(null); setNspire(false); };
  const elementCount = bridges.reduce((n, b) => n + b.elements.length, 0);

  return (
    <main className="main">
      <div className="tb">
        {card ? (
          <span className="crumb"><button className="crumb-link" onClick={toRoute} aria-label="Back to route">Route</button><span className="sep">/</span><b><span className="mono">{nspire ? card.structureId : sid}</span> · {card.element.id} {card.element.name.split(",")[0]}</b></span>
        ) : <h1 className="crumb"><b>Route</b><span className="sub num">{bridges.length} bridges · {elementCount} elements</span></h1>}
        <span className="sp" />
        <label className="sw" title="Airplane mode for the demo: calls stay in this tab and sync when signal returns">
          <input type="checkbox" role="switch" aria-label="Simulate no signal (airplane mode)" checked={!online} onChange={(e) => setState((s) => ({ ...s, online: !e.target.checked }))} /><i />No signal
        </label>
        <span className="seg" role="group" aria-label="Card">
          <button className={!nspire ? "on" : ""} aria-pressed={!nspire} onClick={toRoute}>Bridges</button>
          <button className={nspire ? "on" : ""} aria-pressed={nspire} onClick={() => setNspire(true)}>NSPIRE unit</button>
        </span>
      </div>
      {!online && <div className="offbar"><Icon n="plane" />No signal. Calls stay in this tab and sync when signal returns.</div>}
      {!card && (
        <div className="route">
          {bridges.map((b) => {
            const calls = latestCalls(getState(), b.id);
            return (
              <section key={b.id} id={"b-" + b.id} className="rb" data-testid={`bridge-${b.id}`}>
                <div className="gh"><span className="mono strong">{b.id}</span><span className="grow">{b.name}</span><span className="c num">{calls.length}/{b.elements.length}</span></div>
                {b.elements.map((e) => {
                  const c = calls.find((x) => x.elementId === e.id);
                  const cd = cardFor(getState(), b.id, e.id);
                  const p = getPack(b.pack);
                  const nm = cd?.element.name.split(",")[0] ?? "";
                  return (
                    <button key={e.id} className="er" aria-label={`${e.id} ${nm}${c ? `, called ${c.cs ? levelName(p, c.cs) : ""}` : ""}`} onClick={() => { setSid(b.id); setEid(e.id); }}>
                      <Glyph cs={c?.cs} /><span className="mono">{e.id}</span><span className="grow">{cd?.element.name}</span>
                      <span className="last">{c ? <>{c.cs ? levelLong(p, c.cs) : "Called"} <Icon n="check" className="t-ok" /></> : cd?.last ? `${cd.last.year}: ${levelName(p, cd.last.cs)}` : "No prior call"}</span>
                      <Icon n="chev" className="t-3" />
                    </button>
                  );
                })}
              </section>
            );
          })}
          <div className="swap">
            <div><b>Same engine, new card.</b> Swap the bridge card for a HUD NSPIRE housing card (bathroom outlet). Nothing else changes.</div>
            <button className="b" onClick={() => setNspire(true)}>Swap to NSPIRE bathroom card</button>
          </div>
          <div className="prov">{label || "…"}</div>
        </div>
      )}
      {card && <ElementScreen key={`${nspire}-${sid}-${eid}`} card={card} sid={nspire ? "Unit 4B" : sid!} demo={nspire ? [NSPIRE_NOTE] : getState().bridges.find((b) => b.id === sid)?.demoNotes.filter((d) => d.elementId === eid).map((d) => d.note) ?? []}
        save={!nspire} />}
    </main>
  );
}

function ElementScreen({ card, sid, demo, save }: { card: Card; sid: string; demo: string[]; save: boolean }) {
  const p = getPack(card.pack);
  const online = useStore((s) => s.online);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [scale, setScale] = useState(false);
  const [run, setRun] = useState<{ note: string; r: RunResult } | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [edit, setEdit] = useState<number | null>(null);
  const [why, setWhy] = useState(false);
  const attachments = [...(photo ? ["photo"] : []), ...(scale ? ["scale"] : [])];
  const timer = useRef<number | undefined>(undefined);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { noteRef.current?.focus(); }, []);

  // On a pause (idle_ms) or right away at a sentence end: the on-device call. No per-keystroke inference.
  useEffect(() => {
    window.clearTimeout(timer.current);
    if (!note.trim()) { setRun(null); return; }
    const go = async () => {
      // No signal and no on-device model in this browser: the code layer answers alone, no cloud call.
      if (!getState().online && LIVE && !HYBRID) { setRun(null); return; }
      setBusy(true); const { provider } = await getProvider(); const r = await runCall({ card, note, provider, attachments }); setRun({ note, r }); setBusy(false); };
    if (/[.\n]$/.test(note)) go(); else timer.current = window.setTimeout(go, RC_DEFAULTS.idle_ms);
    return () => window.clearTimeout(timer.current);
  }, [note]); // eslint-disable-line react-hooks/exhaustive-deps

  const live = useMemo(() => liveCall(card, note, attachments), [card, note, photo, scale]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = run && run.note === note ? run.r : null;
  const r = current ? callElement(card, note, parseCall(current.rawText).call, attachments) : live;
  const have = r.checklist.filter((c) => c.present).length;
  const primary = r.checklist.find((c) => !c.present && c.id === r.primary);

  const accept = () => {
    const id = uid();
    const c: Call = { id, inspectionId: `web-${sid}`, structureId: sid, elementId: card.element.id, pack: card.pack, note, defect: r.defect, cs: edit ?? r.cs, q: r.q, unit: r.unit, location: r.location,
      label: r.confidence.label, missing: r.checklist.filter((x) => !x.present).map((x) => x.id), source: current?.inference?.source ?? "RULES", modelId: current?.inference?.modelId ?? "code only",
      latencyMs: current?.inference?.latencyMs ?? 0, edited: edit !== null && edit !== r.cs, rev: 0, createdAt: now(), attachments, photoUrl: photo, seeded: false };
    if (save) setState((s) => ({ ...s, calls: [...s.calls, c] }));
    setSaved(id);
    if (save && getState().online) getProvider().then(({ provider }) => runRechecks(provider));
  };

  const badge = busy ? <span className="ai pulse">Calling…</span>
    : !online && LIVE && !HYBRID && note.trim() ? <span className="ai" data-testid="model-label">Code layer (no signal)</span>
    : current?.inference ? <span className="ai" data-testid="model-label" title={current.inference.modelId}><Icon n={current.inference.source === "IN_CLOUD" ? "cloud" : "phone"} />{SRC[current.inference.source] ?? current.inference.source} · {(current.inference.latencyMs / 1000).toFixed(1)} s</span> : null;

  return (
    <div className="split" data-testid="element">
      <div className="pane">
        <div className="ctx">
          {card.last ? <>Last {card.last.year}: <b>{levelName(p, card.last.cs)}</b> {fmt(card.last.qty)} {card.element.unit}. {card.last.note}</> : "No call on record from last cycle."}
          {card.overrides.map((o) => <div key={o}>Rule: {o}</div>)}
        </div>
        <textarea id="note" ref={noteRef} className="wnote" aria-label="Field note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Write it the way you would on paper" />
        {!note && demo.map((d) => <button key={d} className="demo" onClick={() => setNote(d)}>Use demo note: “{d}”</button>)}
        <div data-testid="checklist">
          <div className="lbl"><span>Evidence</span>{r.checklist.length > 0 && <span className="num">{have} of {r.checklist.length}</span>}</div>
          {r.checklist.length === 0 && <div className="quiet">{r.cs === 1 ? "Nothing to prove: no defects noted." : "The evidence this call needs appears as you type."}</div>}
          <div className="wchips">
            {r.checklist.map((c) => (
              <span key={c.id} className={"wchip" + (c.present ? " ok" : c.id === r.primary ? " need" : "")} data-key={c.key} data-present={c.present}>
                {c.present && <Icon n="check" />}{c.label}<span className="sr">{c.present ? " (present)" : " (missing)"}</span>
              </span>
            ))}
          </div>
          {primary && <div className="hint"><Icon n="alert" />{p.evidence.find((e) => e.id === primary.id)?.why}</div>}
        </div>
        <div className="row">
          <label className="b file"><Icon n="camera" />{photo ? "Photo attached" : "Attach photo"}<input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const fr = new FileReader(); fr.onload = () => setPhoto(String(fr.result)); fr.readAsDataURL(f); }} /></label>
          <label className={"b" + (scale ? " on" : "")}><input type="checkbox" className="sr" checked={scale} onChange={(e) => setScale(e.target.checked)} /><Icon n="ruler" />Scale in shot</label>
        </div>
      </div>
      <div className="pane rp">
        <div className={"wcall" + (r.critical ? " crit" : "")} data-testid="call">
          {r.cs !== null ? (<>
            <div className="ch"><Glyph cs={r.cs} large /><span className="st">{levelLong(p, r.cs)}</span>
              {r.change.status === "UP" && <span className="dl t-warn"><Icon n="up" />{r.change.text.replace(/\.$/, "")}</span>}</div>
            <div className="facts">{[r.defect && `${r.defect} ${r.defectName}`, r.q !== null && `${fmt(r.q)} ${r.unit}`, r.location].filter(Boolean).join(" · ")}</div>
            {r.change.status === "SAME" && <div className="quiet">{r.change.text}</div>}
            {r.change.status === "UP" && <div className="wb"><Icon n="camera" />Take a close-up with a scale before you leave.</div>}
            {r.critical && <div className="bb"><Icon n="alert" />Critical finding: notify the engineer before you leave the site.</div>}
            {r.raised && <div className="ib2">Raised by the numbers or words in the note (the model said {levelName(p, r.modelCs ?? 1)}).</div>}
            <div className="foot">{badge ?? <span />}<button className="why" aria-expanded={why} onClick={() => setWhy(!why)}>Why<Icon n="chevd" /></button></div>
            {why && <div className="whyb">
              <div>{({ READY: "Ready", CHECK: "Check this", NEEDS_CALL: "Needs your call" } as Record<string, string>)[r.confidence.label]}</div>
              {r.reasons.length > 0 && <div>Decided by: {r.reasons.join("; ")}</div>}
              <div>The model can raise a call, never lower it below what the numbers and words say.</div>
            </div>}
          </>) : <><div className="quiet">No call yet. Start the note.</div>{badge && <div className="foot">{badge}</div>}</>}
        </div>
        {!saved ? (
          <div className="acts end">
            <select className="b" aria-label="Override condition state" value={edit ?? ""} onChange={(e) => setEdit(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Override…</option>{[1, 2, 3, 4].map((k) => <option key={k} value={k}>{levelLong(p, k)}</option>)}
            </select>
            <button className="b p" disabled={!note.trim()} onClick={accept}>{edit === null ? "Accept" : `Accept as ${levelName(p, edit)}`}</button>
          </div>
        ) : (
          <div className="okb" data-testid="saved"><Icon n="check" />{save ? (online ? "Saved. Re-checked by the cloud now; see Review." : "Saved in this tab. It syncs and gets re-checked when signal returns.") : "Demo card: not saved to the district."}</div>
        )}
      </div>
    </div>
  );
}
