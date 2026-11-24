// /try: the phone's element flow in a browser, on the same core. Live checklist on every keystroke, model call on a pause.
import { useEffect, useMemo, useRef, useState } from "react";
import { compileCard, liveCall, runCall, parseCall, callElement, pack as getPack, levelLong, levelName, fmt, RC_DEFAULTS, type Card, type RunResult } from "@elementcall/core";
import { getProvider, LIVE, HYBRID } from "./ai";
import { cardFor, getState, latestCalls, now, runRechecks, setState, uid, useStore, type Call } from "./store";

const NSPIRE_CARD = compileCard("nspire", { structureId: "Unit 4B", bridgeName: "Building 12 (housing card, demo)", elementId: "OUTLET", totalQty: 6, fractureCritical: false, last: null, overrides: [] });
const NSPIRE_NOTE = "outlet by tub cover missing, wires showing";
const SRC: Record<string, string> = { ON_DEVICE: "On-device", IN_CLOUD: "Cloud", MOCK: "MOCK (not a model)", FIXTURE: "Fixture replay" };

export default function Try() {
  const bridges = useStore((s) => s.bridges.filter((b) => b.status === "today"));
  const online = useStore((s) => s.online);
  const [sid, setSid] = useState<string | null>(null);
  const [eid, setEid] = useState<string | null>(null);
  const [nspire, setNspire] = useState(false);
  const [label, setLabel] = useState("");
  useEffect(() => { getProvider().then((p) => setLabel(p.label)); }, []);
  const card = nspire ? NSPIRE_CARD : sid && eid ? cardFor(getState(), sid, eid) : null;

  return (
    <main>
      <h1>Under the bridge</h1>
      <p className="muted">The inspector's phone flow, in your browser, on the same engine. <span className="pill">{label || "…"}</span></p>
      <div className="row">
        <label className="row small"><input type="checkbox" checked={!online} onChange={(e) => setState((s) => ({ ...s, online: !e.target.checked }))} /> Simulate no signal (airplane mode)</label>
        {!online && <span className="pill warn">Offline: calls stay in this tab and sync when signal returns</span>}
      </div>
      {!card && (
        <section className="stack">
          <h2>Today's route</h2>
          <div className="grid2">
            {bridges.map((b) => (
              <div key={b.id} className="card stack">
                <strong>{b.id} · {b.name}</strong>
                <div className="row">{b.elements.map((e) => {
                  const done = latestCalls(getState(), b.id).some((c) => c.elementId === e.id);
                  return <button key={e.id} className={done ? "sel" : ""} onClick={() => { setSid(b.id); setEid(e.id); }}>{e.id} {cardFor(getState(), b.id, e.id)?.element.name.split(",")[0]}{done ? " ✓" : ""}</button>;
                })}</div>
              </div>
            ))}
          </div>
          <div className="card stack">
            <strong>Same engine, new card</strong>
            <p className="small muted">Swap the bridge card for a HUD NSPIRE housing card (bathroom outlet). Nothing else changes.</p>
            <button onClick={() => setNspire(true)}>Swap to NSPIRE bathroom card</button>
          </div>
        </section>
      )}
      {card && <ElementScreen key={`${nspire}-${sid}-${eid}`} card={card} sid={nspire ? "Unit 4B" : sid!} demo={nspire ? [NSPIRE_NOTE] : getState().bridges.find((b) => b.id === sid)?.demoNotes.filter((d) => d.elementId === eid).map((d) => d.note) ?? []}
        save={!nspire} onBack={() => { setEid(null); setNspire(false); }} />}
    </main>
  );
}

function ElementScreen({ card, sid, demo, save, onBack }: { card: Card; sid: string; demo: string[]; save: boolean; onBack: () => void }) {
  const p = getPack(card.pack);
  const online = useStore((s) => s.online);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [scale, setScale] = useState(false);
  const [run, setRun] = useState<{ note: string; r: RunResult } | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [edit, setEdit] = useState<number | null>(null);
  const attachments = [...(photo ? ["photo"] : []), ...(scale ? ["scale"] : [])];
  const timer = useRef<number | undefined>(undefined);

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

  const accept = (csOverride: number | null) => {
    const id = uid();
    const c: Call = { id, inspectionId: `web-${sid}`, structureId: sid, elementId: card.element.id, pack: card.pack, note, defect: r.defect, cs: csOverride ?? r.cs, q: r.q, unit: r.unit, location: r.location,
      label: r.confidence.label, missing: r.checklist.filter((x) => !x.present).map((x) => x.id), source: current?.inference?.source ?? "RULES", modelId: current?.inference?.modelId ?? "code only",
      latencyMs: current?.inference?.latencyMs ?? 0, edited: csOverride !== null && csOverride !== r.cs, rev: 0, createdAt: now(), attachments, photoUrl: photo, seeded: false };
    if (save) setState((s) => ({ ...s, calls: [...s.calls, c] }));
    setSaved(id);
    if (save && getState().online) getProvider().then(({ provider }) => runRechecks(provider));
  };

  return (
    <section className="stack" data-testid="element">
      <div className="row"><button onClick={onBack}>◂ Route</button><span className="pill">{online ? "Online" : "Offline"}</span>
        {busy ? <span className="pill info">Calling…</span> : !online && LIVE && !HYBRID && note.trim() ? <span className="pill" data-testid="model-label">Code layer (no signal)</span> : current?.inference ? <span className="pill info" data-testid="model-label" title={current.inference.modelId}>{SRC[current.inference.source] ?? current.inference.source} · {(current.inference.latencyMs / 1000).toFixed(1)} s</span> : null}</div>
      <div className="card">
        <strong>{sid} · {card.element.id} {card.element.name}</strong>
        <div className="small muted">{card.last ? `Last ${card.last.year}: ${levelName(p, card.last.cs)} ${fmt(card.last.qty)} ${card.element.unit}. ${card.last.note}` : "No call on record from last cycle."}</div>
        {card.overrides.map((o) => <div key={o} className="small">Rule: {o}</div>)}
      </div>
      <label className="small muted" htmlFor="note">Your note (typed or dictated)</label>
      <textarea id="note" aria-label="Field note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Write it the way you would on paper" />
      {!note && demo.map((d) => <button key={d} className="small" onClick={() => setNote(d)}>Demo note: {d}</button>)}
      <div className="card" data-testid="checklist">
        <div className="small muted">What this call needs (ticks as you type)</div>
        {r.checklist.length === 0 && <div className="small muted">{r.cs === 1 ? "Nothing to prove: no defects noted." : "Start the note."}</div>}
        {r.checklist.map((c) => (
          <div key={c.id} className="check" data-key={c.key}>
            <span>{c.label}</span>
            {c.present ? <span className="pill ok">✓</span> : <span className={"pill " + (c.id === r.primary ? "warn" : "")}>Missing</span>}
            {!c.present && c.id === r.primary && <div className="small warnText">{p.evidence.find((e) => e.id === c.id)?.why}</div>}
          </div>
        ))}
      </div>
      <div className={"card" + (r.critical ? " red" : "")} data-testid="call">
        {r.cs !== null ? (<>
          <div className="big">{levelLong(p, r.cs)}</div>
          <div><strong>{[r.defect && `${r.defect} ${r.defectName}`, r.q !== null && `${fmt(r.q)} ${r.unit}`, r.location].filter(Boolean).join(" · ")}</strong></div>
          {r.reasons.length > 0 && <div className="small muted">Decided by: {r.reasons.join("; ")}</div>}
          {r.change.status === "UP" && <div className="banner warn">{r.change.text} Take a close-up with a scale before you leave.</div>}
          {r.change.status === "SAME" && <div className="small muted">{r.change.text}</div>}
          {r.critical && <div className="banner bad">Critical finding: notify the engineer before you leave the site.</div>}
          {r.raised && <div className="banner info">Raised by the numbers or words in the note (the model said {levelName(p, r.modelCs ?? 1)}).</div>}
          <div className="small muted">{({ READY: "Ready", CHECK: "Check this", NEEDS_CALL: "Needs your call" } as Record<string, string>)[r.confidence.label]}</div>
        </>) : <div className="muted">No call yet</div>}
      </div>
      <div className="row">
        <label className="btn">{photo ? "Photo attached" : "Attach photo"}<input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const fr = new FileReader(); fr.onload = () => setPhoto(String(fr.result)); fr.readAsDataURL(f); }} /></label>
        <label className="row small"><input type="checkbox" checked={scale} onChange={(e) => setScale(e.target.checked)} /> Scale in shot</label>
      </div>
      {!saved ? (
        <div className="row">
          <button className="primary grow" disabled={!note.trim()} onClick={() => accept(null)}>Accept</button>
          <select aria-label="Edit condition state" value={edit ?? ""} onChange={(e) => setEdit(e.target.value ? Number(e.target.value) : null)}><option value="">Edit CS…</option>{[1, 2, 3, 4].map((k) => <option key={k} value={k}>{levelLong(p, k)}</option>)}</select>
          <button disabled={edit === null || !note.trim()} onClick={() => accept(edit)}>Save edited call</button>
        </div>
      ) : (
        <div className="banner ok" data-testid="saved">{save ? (online ? "Saved. Re-checked by the cloud now; see /review." : "Saved in this tab. It syncs and gets re-checked when signal returns.") : "Demo card: not saved to the district."}</div>
      )}
    </section>
  );
}
