import { useEffect, useMemo, useRef, useState } from "react";
import { countdown, RULES, contextLine, type ContextHeader } from "@riserscribe/core";
import { actions, classLabel, exportPack, seedState, type FindingRec, type State } from "./store";
import { getProvider } from "./ai";

const color = (c: string) => (c === "impairment" || c === "critical" ? "var(--red)" : c === "noncritical" ? "var(--yellow)" : "var(--muted)");
const labelText = (l: string) => ({ READY: "Ready to file", CHECK: "Check this" } as Record<string, string>)[l] ?? "Needs your call";
const labelColor = (l: string) => (l === "READY" ? "var(--green)" : l === "CHECK" ? "var(--yellow)" : "var(--red)");
const Pill = ({ t, c }: { t: string; c: string }) => <span className="pill" style={{ color: c }}>{t}</span>;
const DISCLAIMER = "RiserScribe drafts, never decides. Every entry is reviewed and signed by the licensed technician. Deadlines come from Florida Rule 69A-46.041 in code, not from a model.";

function useStore() {
  const [state, setState] = useState<State | null>(null);
  const ref = useRef<State | null>(null);
  const [simOffline, setSimOffline] = useState(false);
  const off = useRef(false); off.current = simOffline;
  useEffect(() => { fetch("/seed.json").then((r) => r.json()).then((s) => { ref.current = seedState(s); setState(ref.current); }); }, []);
  const set = (fn: (s: State) => State) => { ref.current = fn(ref.current!); setState(ref.current); };
  const a = useMemo(() => actions(() => ref.current!, set, async () => (await getProvider()).provider, () => navigator.onLine && !off.current), []);
  useEffect(() => { if (!simOffline) void a.runJobs(); }, [simOffline, a]);
  return { state, a, simOffline, setSimOffline };
}

function Clock({ due }: { due: string }) {
  const [t, setT] = useState(countdown(due, new Date().toISOString()));
  useEffect(() => { const h = setInterval(() => setT(countdown(due, new Date().toISOString())), 1000); return () => clearInterval(h); }, [due]);
  return <div className="clock">AHJ notification deadline if uncorrected: {t}. Notify owner immediately.</div>;
}

function Card({ f, children }: { f: FindingRec; children?: React.ReactNode }) {
  const amb = f.guardState === "AMBIGUOUS" && !f.techConfirmed;
  return (
    <div className={"card stack" + (f.cls === "impairment" || amb ? " red" : "")} data-testid="finding" aria-label={`${f.cls} finding: ${f.text}`}>
      <div className="row"><Pill t={f.cls.toUpperCase()} c={color(f.cls)} /><Pill t={labelText(f.label)} c={labelColor(f.label)} />{f.deadlines.tag !== "NONE" && <Pill t={`${f.deadlines.tag} tag`} c={f.deadlines.tag === "RED" ? "var(--red)" : "var(--yellow)"} />}<span className="grow" /><span className="mono small muted">{f.rule}</span></div>
      <div style={{ fontSize: 18 }}>{f.text}</div>
      {f.loc && <div className="muted">{f.loc}</div>}
      {amb && <div style={{ color: "var(--red)", fontWeight: 600 }}>Valve position unclear: treated as an impairment until you confirm.</div>}
      {f.guardRaised && f.modelClass && f.modelClass !== f.cls && <div className="small" style={{ color: "var(--red)" }}>Guard raised this from {f.modelClass} (matched: {f.guardTrigger}). The model cannot lower it.</div>}
      {f.fromGuard && <div className="small" style={{ color: "var(--red)" }}>Added by the safety guard (matched: {f.guardTrigger}).</div>}
      {f.cls === "impairment" && f.deadlines.ahj && <Clock due={f.deadlines.ahj.dueAt} />}
      {f.escalations.map((e, i) => <div key={i} className="small" style={{ color: "var(--yellow)" }}>Escalated by cloud review: {e.from} → {e.to}. Clock kept from first finding.</div>)}
      {f.repeatOf && <div className="small" style={{ color: "var(--yellow)" }}>Repeat from prior inspection ({f.repeatOf}).</div>}
      <div className="small muted">Original note: {f.note}</div>
      {children}
    </div>
  );
}

export default function Sandbox() {
  const { state: s, a, simOffline, setSimOffline } = useStore();
  const [label, setLabel] = useState("");
  const [view, setView] = useState<{ v: "route" } | { v: "building"; id: string } | { v: "walk" | "review" | "export"; id: string }>({ v: "route" });
  const [note, setNote] = useState(""); const [answer, setAnswer] = useState(""); const [ack, setAck] = useState(false); const [show, setShow] = useState<string | null>(null);
  const [ctx, setCtx] = useState<ContextHeader>({ systemType: "wet", occupancyHazard: "light", sprinklered: "full" });
  const [correcting, setCorrecting] = useState<string | null>(null); const [corrRule, setCorrRule] = useState(""); const [corrWhy, setCorrWhy] = useState("");
  useEffect(() => { getProvider().then((p) => setLabel(p.label)); }, []);
  if (!s) return <main>Loading…</main>;
  const online = !simOffline && navigator.onLine;
  const queued = s.jobs.filter((j) => j.status === "QUEUED").length;
  const c = s.counters;

  const header = (
    <div className="stack">
      <div className="row">
        <Pill t={online ? "Online" : "Offline"} c={online ? "var(--green)" : "var(--yellow)"} />{queued > 0 && <Pill t={`${queued} cloud jobs`} c="var(--blue)" />}
        <span className="small muted">Provider: {label}</span><span className="grow" />
        <label className="row small"><input type="checkbox" checked={simOffline} onChange={(e) => setSimOffline(e.target.checked)} /> Simulate no signal</label>
        <label className="row small">Role <select value={s.role} onChange={(e) => a.setRole(e.target.value as "tech" | "senior")} style={{ minHeight: 40 }}><option>tech</option><option>senior</option></select></label>
      </div>
      {s.message && <div className="toast"><span className="grow">{s.message}</span><button onClick={() => a.msg(null)}>OK</button></div>}
    </div>
  );

  if (view.v === "route") return (
    <main className="stack">{header}<h1>Today's route</h1>
      {s.buildings.map((b) => (
        <button key={b.id} className="card" style={{ width: "100%", textAlign: "left", display: "block", minHeight: 72 }} onClick={() => { setCtx({ systemType: b.systemType, occupancyHazard: b.occupancy, sprinklered: b.sprinklered }); setView({ v: "building", id: b.id }); }}>
          <b>{b.alias}</b><div className="muted small">{b.systemType} · {b.occupancy.replace("_", " ")} · {b.sprinklered} · FL · {s.history.filter((h) => h.buildingId === b.id && h.status !== "corrected").length} open from last year</div>
        </button>))}
    </main>
  );

  if (view.v === "building") {
    const b = s.buildings.find((x) => x.id === view.id)!;
    const chips = (k: keyof ContextHeader, vals: string[]) => <div className="row">{vals.map((v) => <button key={v} className={ctx[k] === v ? "sel" : ""} onClick={() => setCtx({ ...ctx, [k]: v })}>{v.replace("_", " ")}</button>)}</div>;
    return (
      <main className="stack">{header}<h1>{b.alias}</h1>
        <div className="muted">System type</div>{chips("systemType", ["wet", "dry", "preaction"])}
        <div className="muted">Occupancy hazard</div>{chips("occupancyHazard", ["light", "ordinary_1", "ordinary_2"])}
        <div className="muted">Sprinklered</div>{chips("sprinklered", ["full", "partial"])}
        <div className="small muted">Scope: sprinklers only (NFPA 25). Context: {contextLine(ctx)}</div>
        <h2>Prior-year findings</h2>{s.history.filter((h) => h.buildingId === b.id).map((h) => <div key={h.id} className="small muted">{h.inspectionDate} · {h.class} · {h.rule} · {h.status}: {h.text}</div>)}
        <div className="row"><button className="primary" onClick={() => setView({ v: "walk", id: a.start(b, ctx) })}>Start walk</button><button onClick={() => setView({ v: "route" })}>Back to route</button></div>
      </main>
    );
  }

  const id = view.id;
  const insp = s.inspections.find((i) => i.id === id)!;
  const fs = s.findings.filter((f) => f.inspectionId === id);
  const p = s.lastProvenance;
  const hud = (
    <div className="hud" aria-label="Provenance">
      <Pill t={p ? (p.source === "MOCK" ? "MOCK (not a model)" : p.source) : "—"} c={p?.source === "ON_DEVICE" ? "var(--green)" : p?.source === "IN_CLOUD" ? "var(--blue)" : "var(--yellow)"} />
      <span className="mono muted grow">{p ? `${p.model} · ${p.latencyMs} ms · ${p.bytesSent} B sent${p.masked ? " · masked" : ""}` : "no call yet"}</span>
      <span className="muted">on-device {c.ON_DEVICE ?? 0} · cloud {c.IN_CLOUD ?? 0} · mock {c.MOCK ?? 0}</span>
    </div>
  );

  if (view.v === "walk") return (
    <main className="stack">{header}<h1>Walk</h1>
      {[...fs].reverse().map((f) => <Card key={f.id} f={f} />)}
      {fs.length === 0 && <p className="muted">No findings yet. Type a note the way you would write it on the clipboard, then Capture. Try: <span className="mono">main ctrl vlv clsd no tag</span></p>}
      {hud}
      {s.followUp && (
        <div className="card stack" data-testid="followup"><b>{s.followUp.f.question}</b>
          {s.followUp.f.chips.length ? <div className="row">{s.followUp.f.chips.map((ch) => <button key={ch} onClick={() => a.answer(ch)}>{ch}</button>)}</div>
            : <div className="row"><input type="text" className="grow" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Type or dictate" /><button onClick={() => { void a.answer(answer); setAnswer(""); }}>Send</button><button onClick={() => a.dismissFollowUp()}>Skip</button></div>}
        </div>)}
      <textarea aria-label="Field note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Type or use keyboard dictation, e.g. main ctrl vlv clsd no tag" />
      <div className="row"><button className="primary grow" disabled={s.busy || !note.trim()} onClick={() => { void a.capture(id, note.trim()); setNote(""); }}>{s.busy ? "Working…" : "Capture"}</button><button className="grow" onClick={() => setView({ v: "review", id })}>Review</button></div>
    </main>
  );

  if (view.v === "review") return (
    <main className="stack">{header}<h1>Review</h1>
      <button className="primary" onClick={() => a.closeCheck(id)}>Run close check</button>
      {!online && <div className="small" style={{ color: "var(--yellow)" }}>Offline: cloud jobs wait in the queue and run when signal returns.</div>}
      {insp.greenTagAllowed != null && <b style={{ color: insp.greenTagAllowed ? "var(--green)" : "var(--red)" }}>{insp.greenTagAllowed ? "GREEN tag allowed." : "No GREEN tag: a deficiency from a previous inspection remains (69A-46.041(4)(a))."}</b>}
      {insp.closeCheckSummary && <div className="small muted">Close check: {insp.closeCheckSummary}</div>}
      {s.jobs.filter((j) => j.inspectionId === id && j.status === "QUEUED").map((j) => (
        <div key={j.id} className="card stack" data-testid="job"><b>{j.kind === "CLOSE_CHECK" ? "Close check (whole report + prior-year history)" : "Second opinion"}</b>
          <div className="small muted">Only this masked text leaves the device. Codes, PINs, phones, emails and long numbers are replaced.</div>
          {show === j.id && <pre className="mono small" style={{ whiteSpace: "pre-wrap" }}>{j.maskedPayload.split(j.kind === "CLOSE_CHECK" ? "REPORT (masked):" : "ORIGINAL NOTE (masked):").pop()!.slice(0, 600)}</pre>}
          {j.error && <div className="small" style={{ color: "var(--red)" }}>Last error: {j.error}</div>}
          <div className="row"><button onClick={() => setShow(show === j.id ? null : j.id)}>{show === j.id ? "Hide excerpt" : "Show masked excerpt"}</button><button disabled={j.approved} onClick={() => a.approve(j.id)}>{j.approved ? "Approved, waiting" : "Approve"}</button></div>
        </div>))}
      {fs.map((f) => (
        <Card key={f.id} f={f}>
          {s.proposals.filter((x) => x.findingId === f.id && x.status === "PENDING").map((x) => (
            <div key={x.id} className="card stack" data-testid="proposal" style={{ background: "var(--surface2)" }}>
              <b style={{ color: x.escalation ? "var(--red)" : "var(--yellow)" }}>{x.label}{x.stale ? " (stale: finding edited since request)" : ""}</b>
              <div className="small">{[x.from ? `${x.from} → ${x.to}` : x.to, x.reason, x.cite].filter(Boolean).join(" · ")}</div>
              <div className="row">{!x.adviceOnly && !x.stale && <button onClick={() => a.accept(x.id)}>Accept</button>}<button onClick={() => a.reject(x.id)}>{x.adviceOnly ? "Dismiss advice" : "Reject"}</button></div>
            </div>))}
          {s.role === "senior" && (correcting === f.id ? (
            <div className="stack"><select value={corrRule} onChange={(e) => setCorrRule(e.target.value)} style={{ minHeight: 48, width: "100%" }}>{RULES.filter((r) => r.component === f.comp || r.class === f.cls).map((r) => <option key={r.id} value={r.id}>{r.id} · {r.class} · {r.summary}</option>)}</select>
              <input type="text" value={corrWhy} onChange={(e) => setCorrWhy(e.target.value)} placeholder="Why (shown to the team)" />
              <div className="row"><button onClick={() => { const r = RULES.find((x) => x.id === corrRule)!; a.correct(f.id, r.id, corrWhy, r.class, r.component); setCorrecting(null); }}>Save company rule</button><button onClick={() => setCorrecting(null)}>Cancel</button></div></div>
          ) : <button onClick={() => { setCorrecting(f.id); setCorrRule(f.rule); setCorrWhy(""); }}>Correct this (company rule)</button>)}
        </Card>))}
      <label className="row small"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} style={{ width: 24, height: 24 }} /> {DISCLAIMER}</label>
      <div className="row"><button className="go grow" disabled={!ack || !!insp.signedOffAt} onClick={() => a.signOff(id)}>{insp.signedOffAt ? "Signed" : "Sign off"}</button><button className="grow" onClick={() => setView({ v: "export", id })}>Export</button><button onClick={() => setView({ v: "walk", id })}>Back to walk</button></div>
    </main>
  );

  const pack = exportPack(s, id);
  const download = (name: string, body: string, type: string) => { const u = URL.createObjectURL(new Blob([body], { type })); const el = document.createElement("a"); el.href = u; el.download = name; el.click(); URL.revokeObjectURL(u); };
  const share = async () => {
    const files = [new File([pack.csv], "closeout.csv", { type: "text/csv" }), new File([pack.summary], "summary.txt", { type: "text/plain" }), new File([pack.notices.map((n) => `${n.subject}\n\n${n.body}`).join("\n\n----\n\n")], "notices.txt", { type: "text/plain" })];
    if (navigator.canShare?.({ files })) await navigator.share({ files, title: "Closeout pack" }); else { download("closeout.csv", pack.csv, "text/csv"); download("summary.txt", pack.summary, "text/plain"); }
  };
  return (
    <main className="stack">{header}<h1>Export</h1>
      <pre className="card small" style={{ whiteSpace: "pre-wrap" }} data-testid="summary">{pack.summary}</pre>
      {fs.map((f) => <div key={f.id} className="row"><span className="grow small muted">{classLabel(f.cls)}: {f.text}</span><button onClick={() => navigator.clipboard?.writeText(f.text)}>Copy</button></div>)}
      <div className="small muted">{pack.notices.length} notice drafts filled from templates by code.</div>
      <div className="row"><button className="primary grow" onClick={share}>Share closeout pack</button><button className="grow" onClick={() => download("closeout.csv", pack.csv, "text/csv")}>Download CSV</button>
        <button className="grow" onClick={() => navigator.clipboard?.writeText(pack.summary + "\n\n" + pack.notices.map((n) => `${n.subject}\n${n.body}`).join("\n\n"))}>Copy all</button><button onClick={() => setView({ v: "review", id })}>Back</button></div>
    </main>
  );
}
