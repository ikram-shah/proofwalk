// /review: the program manager's queue. Every call re-checked by the cloud; only disagreements and record conflicts need a person.
import { useState } from "react";
import { pack as getPack, levelLong, levelName, fmt, SPEC } from "@elementcall/core";
import { getState, setState, useStore, queue, recheckOf, decisionOf, callOutcome, csvFor, now, type Row, type Call } from "./store";

const STATUS: Record<string, { label: string; cls: string }> = {
  DISAGREEMENT: { label: "Disagreement", cls: "bad" }, RECORD_CONFLICT: { label: "Record conflict", cls: "warn" }, PENDING: { label: "Waiting for re-check", cls: "" },
  READY: { label: "Ready to certify", cls: "ok" }, CERTIFIED: { label: "Certified", cls: "ok" }, SCHEDULED: { label: "Scheduled", cls: "" },
};

export default function Review() {
  const s = useStore((x) => x);
  const [open, setOpen] = useState<string | null>(null);
  const rows = queue(s);
  const n = (st: string) => rows.filter((r) => r.status === st).length;
  const total = rows.length;
  const snbiReady = rows.filter((r) => !r.issues.some((i) => i.kind === "RECORD_BLANK")).length;
  const row = rows.find((r) => r.bridge.id === open) ?? null;

  return (
    <main>
      <h1>District 4 review queue</h1>
      <p className="muted">Every field call is re-read by the cloud with the photo, the full element text and past cycles. You read only what it disagrees with. A person certifies. <span className="pill">{s.source}</span></p>
      <div className="kpis">
        <div className="kpi" data-testid="kpi-ready"><div className="small muted">Ready to certify</div><div className="big">{n("READY")}/{total}</div></div>
        <div className="kpi"><div className="small muted">Disagreements</div><div className="big">{n("DISAGREEMENT")}</div></div>
        <div className="kpi"><div className="small muted">Record conflicts</div><div className="big">{n("RECORD_CONFLICT")}</div></div>
        <div className="kpi"><div className="small muted">Waiting / certified</div><div className="big">{n("PENDING")} / {n("CERTIFIED")}</div></div>
      </div>
      <div className="banner info">SNBI 2028 readiness: {Math.round((100 * snbiReady) / Math.max(1, total))}% of district records have every checked item filled ({SPEC.product} checks {getPack("bridge").recordItems.length} items here; the full SNBI has 154).</div>
      <div className="split">
        <div className="tablewrap">
          <table data-testid="queue">
            <thead><tr><th>Bridge</th><th>Status</th><th>Why</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.bridge.id} className={open === r.bridge.id ? "selrow" : ""} onClick={() => setOpen(r.bridge.id)} style={{ cursor: "pointer" }} data-testid={`row-${r.bridge.id}`}>
                <td><strong>{r.bridge.id}</strong><div className="small muted">{r.bridge.name}</div></td>
                <td><span className={"pill " + STATUS[r.status].cls}>{STATUS[r.status].label}</span></td>
                <td className="small">{why(r)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {row && <Detail row={row} onClose={() => setOpen(null)} />}
      </div>
    </main>
  );
}

function why(r: Row): string {
  const s = getState();
  if (r.status === "DISAGREEMENT") { const c = r.calls.find((x) => r.disagreements.includes(x.id))!; const rc = recheckOf(s, c); return `${c.elementId}: field ${c.cs ? "CS" + c.cs : "-"}, cloud ${rc?.cs ? "CS" + rc.cs : rc?.v ?? "?"}. ${rc?.reason ?? ""}`; }
  if (r.status === "RECORD_CONFLICT") return r.issues.map((i) => i.text).join(" ");
  if (r.status === "PENDING") return r.calls.length < r.bridge.elements.length ? `On today's route: ${r.calls.length} of ${r.bridge.elements.length} elements called.` : `${r.pending.length} call(s) waiting for the cloud re-check.`;
  if (r.status === "SCHEDULED") return "On a later route.";
  return `${r.calls.length} calls, cloud agrees with all.`;
}

function Detail({ row, onClose }: { row: Row; onClose: () => void }) {
  const s = useStore((x) => x);
  const p = getPack(row.bridge.pack);
  const canCertify = row.status === "READY";
  const certify = () => setState((st) => ({ ...st, certifications: [...st.certifications, { structureId: row.bridge.id, at: now(), calls: row.calls.length }] }));
  const download = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csvFor(getState(), row.bridge.id)], { type: "text/csv" })); a.download = `${row.bridge.id}.csv`; a.click(); };
  return (
    <aside className="card stack" data-testid="detail">
      <div className="row"><strong className="grow">{row.bridge.id} · {row.bridge.name}</strong><button onClick={onClose}>Close</button></div>
      {row.issues.map((i) => <div key={i.text} className="banner warn">{i.text}</div>)}
      {row.calls.length === 0 && <div className="muted">No calls yet.</div>}
      {row.calls.map((c) => <CallCard key={c.id} c={c} p={p} />)}
      <div className="row">
        <button className="go" disabled={!canCertify} onClick={certify} data-testid="certify">Certify {row.calls.length} calls</button>
        <button onClick={download}>Export CSV</button>
      </div>
      {!canCertify && row.status !== "CERTIFIED" && <div className="small muted">Certify unlocks when the cloud agrees with every call (or you decide each disagreement) and the record has no conflicts.</div>}
      {s.certifications.filter((x) => x.structureId === row.bridge.id).map((x) => <div key={x.at} className="banner ok">Certified {x.at.slice(0, 16).replace("T", " ")} UTC by you, {x.calls} calls.</div>)}
    </aside>
  );
}

function CallCard({ c, p }: { c: Call; p: ReturnType<typeof getPack> }) {
  const s = useStore((x) => x);
  const rc = recheckOf(s, c); const d = decisionOf(s, c); const o = callOutcome(s, c);
  const decide = (choice: "FIELD" | "CLOUD") => setState((st) => ({ ...st, decisions: [...st.decisions, { callId: c.id, choice, cs: choice === "CLOUD" ? rc?.cs ?? c.cs : c.cs, at: now() }] }));
  const tone = o === "AGREE" || o === "DECIDED" ? "ok" : o === "PENDING" ? "" : o === "UNSURE" ? "warn" : "bad";
  return (
    <div className="callcard" data-testid={`call-${c.elementId}`}>
      <div className="row"><strong className="grow">{c.elementId} · {p.elements.find((e) => e.id === c.elementId)?.name}</strong><span className={"pill " + tone}>{o === "DECIDED" ? `Decided: ${d!.choice === "CLOUD" ? "cloud" : "field"} call` : o === "AGREE" ? "Agrees" : o === "PENDING" ? "Waiting" : o === "UNSURE" ? "Unsure" : "Disagrees"}</span></div>
      <div className="grid2 tight">
        <div><div className="small muted">Field call ({c.source === "MOCK" && c.seeded ? "seed" : c.source}{c.edited ? ", edited by inspector" : ""})</div><div>{c.cs ? levelLong(p, c.cs) : "-"} · {c.defect ?? "no defect"} · {c.q === null ? "-" : `${fmt(c.q)} ${c.unit}`}</div></div>
        <div><div className="small muted">Cloud re-check{rc ? ` (${rc.source === "MOCK" ? "MOCK" : rc.modelId})` : ""}</div><div>{rc ? `${rc.v}${rc.cs ? " · " + levelName(p, rc.cs) : ""}` : "not yet"}</div></div>
      </div>
      <div className="small">Note: “{c.note}”</div>
      {c.location && <div className="small muted">Location: {c.location}</div>}
      {c.missing.length > 0 && <div className="small warnText">Missing evidence: {c.missing.map((m) => p.evidence.find((e) => e.id === m)?.label).join(", ")}</div>}
      {rc?.reason && <div className="small">Cloud: {rc.reason} <span className="muted">(used: {rc.used.join(", ") || "-"})</span></div>}
      {c.photoUrl ? <img src={c.photoUrl} alt={`Photo for element ${c.elementId}`} className="thumb" /> : <div className="small muted">{c.attachments.includes("photo") ? "Photo attached on the phone (thumbnail syncs with live Firestore)." : "No photo."}</div>}
      {(o === "DISAGREE" || o === "UNSURE") && (
        <div className="row"><button onClick={() => decide("FIELD")}>Keep field call</button><button className="primary" onClick={() => decide("CLOUD")} disabled={!rc?.cs}>Use cloud call{rc?.cs ? ` (${levelName(p, rc.cs)})` : ""}</button></div>
      )}
    </div>
  );
}
