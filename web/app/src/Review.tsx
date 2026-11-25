// /review: the program manager's home. Every call is re-checked by the cloud; only disagreements and record conflicts need a person.
import { useEffect, useState } from "react";
import { pack as getPack, levelLong, levelName, fmt, SPEC } from "@elementcall/core";
import { getState, setState, useStore, queue, recheckOf, decisionOf, callOutcome, csvFor, now, type Row, type Call } from "./store";
import { ago, Glyph, Icon, Kbd, Tag } from "./ui";

type Status = Row["status"];
const STATUS: Record<Status, { label: string; tone: "ok" | "bad" | "warn" | ""; icon: string }> = {
  DISAGREEMENT: { label: "Disagreement", tone: "bad", icon: "split" }, RECORD_CONFLICT: { label: "Record conflict", tone: "warn", icon: "alert" },
  PENDING: { label: "In progress", tone: "", icon: "clock" }, SCHEDULED: { label: "Scheduled", tone: "", icon: "clock" },
  READY: { label: "Ready to certify", tone: "ok", icon: "check" }, CERTIFIED: { label: "Certified", tone: "ok", icon: "check" },
};
const TABS: { id: string; label: string; has: Status[]; empty: string }[] = [
  { id: "needs", label: "Needs you", has: ["DISAGREEMENT", "RECORD_CONFLICT"], empty: "Nothing needs you. The cloud agrees with every call it has re-checked." },
  { id: "waiting", label: "Waiting", has: ["PENDING", "SCHEDULED"], empty: "No bridge is waiting on the field or the cloud." },
  { id: "ready", label: "Ready", has: ["READY"], empty: "No bridge is ready to certify yet." },
  { id: "certified", label: "Certified", has: ["CERTIFIED"], empty: "Nothing certified in this session yet." },
];
/** "CS2 Fair" without the code: "Fair". */
const word = (p: ReturnType<typeof getPack>, cs: number) => (p.levelPrefix ? levelLong(p, cs).replace(levelName(p, cs), "").trim() : "");
const worstCs = (r: Row) => r.calls.reduce<number | null>((m, c) => { const s = getState(); const v = Math.max(decisionOf(s, c)?.cs ?? c.cs ?? 0, recheckOf(s, c)?.cs ?? 0); return v && (!m || v > m) ? v : m; }, null);

export default function Review() {
  const s = useStore((x) => x);
  const rows = queue(s);
  const [tab, setTab] = useState("needs");
  const [open, setOpen] = useState<string | null>(null);
  const t = TABS.find((x) => x.id === tab)!;
  const shown = rows.filter((r) => t.has.includes(r.status));
  // The selected bridge stays open when its status moves it to another tab (for example after certifying).
  const row = rows.find((r) => r.bridge.id === open) ?? shown[0] ?? null;
  const total = rows.length;
  const ready = rows.filter((r) => r.status === "READY" || r.status === "CERTIFIED").length;
  const snbiReady = rows.filter((r) => !r.issues.some((i) => i.kind === "RECORD_BLANK")).length;
  const groups = t.has.map((st) => ({ st, rows: shown.filter((r) => r.status === st) })).filter((g) => g.rows.length);

  const pickTab = (id: string) => { setTab(id); setOpen(null); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(el.tagName)) return;
      const k = e.key.toLowerCase();
      if ((k === "j" || k === "k") && shown.length) {
        const i = Math.max(0, shown.findIndex((r) => r.bridge.id === row?.bridge.id));
        const n = shown[Math.min(shown.length - 1, Math.max(0, i + (k === "j" ? 1 : -1)))];
        setOpen(n.bridge.id); document.querySelector(`[data-testid="row-${n.bridge.id}"]`)?.scrollIntoView({ block: "nearest" });
      } else if ((k === "1" || k === "2") && row) {
        const c = row.calls.find((x) => ["DISAGREE", "UNSURE"].includes(callOutcome(getState(), x)));
        if (c) decide(c, k === "1" ? "FIELD" : "CLOUD");
      } else if (k === "c" && row?.status === "READY") certify(row);
    };
    addEventListener("keydown", onKey); return () => removeEventListener("keydown", onKey);
  });

  return (
    <main className="main">
      <div className="tb">
        <h1 className="crumb"><b>Review</b></h1><span className="sp" />
        <span className="src" title="Where the district data comes from"><span className={"dot" + (s.source.startsWith("seed (live") ? " off" : "")} />{s.source === "seed" ? "Demo seed" : s.source}</span>
      </div>
      <div className="tabs" role="tablist" aria-label="Queue">
        {TABS.map((x) => <button key={x.id} role="tab" aria-selected={tab === x.id} className={"tab" + (tab === x.id ? " on" : "")} onClick={() => pickTab(x.id)}>{x.label} <span className="c num">{rows.filter((r) => x.has.includes(r.status)).length}</span></button>)}
        <span className="prog num" data-testid="kpi-ready" title="Bridges ready to certify or certified">{ready}/{total} ready<span className="pb"><i style={{ width: `${(100 * ready) / Math.max(1, total)}%` }} /></span></span>
      </div>
      <div className="split">
        <div className="list" data-testid="queue">
          {groups.length === 0 && <div className="empty">{t.empty}</div>}
          {groups.map((g) => (
            <div key={g.st}>
              <div className="gh"><Icon n={STATUS[g.st].icon} className={"t-" + STATUS[g.st].tone} />{STATUS[g.st].label} <span className="c num">{g.rows.length}</span></div>
              {g.rows.map((r) => (
                <button key={r.bridge.id} className={"qr" + (row?.bridge.id === r.bridge.id ? " sel" : "")} onClick={() => setOpen(r.bridge.id)} data-testid={`row-${r.bridge.id}`} aria-current={row?.bridge.id === r.bridge.id || undefined}>
                  <Glyph cs={worstCs(r)} /><span className="mono">{r.bridge.id}</span><span className="w">{why(r)}</span><span className="tm num">{ago(r.calls.map((c) => c.createdAt).sort().pop())}</span>
                </button>
              ))}
            </div>
          ))}
          <div className="lf">
            <div>SNBI 2028 readiness: {Math.round((100 * snbiReady) / Math.max(1, total))}% of district records have every checked item filled ({SPEC.product} checks {getPack("bridge").recordItems.length} items here; the full SNBI has 154).</div>
            <div className="keys"><Kbd k="J" /><Kbd k="K" /> move · <Kbd k="1" /><Kbd k="2" /> pick · <Kbd k="C" /> certify</div>
          </div>
        </div>
        {row ? <Detail row={row} onClose={() => setOpen(null)} /> : <aside className="det empty">Pick a bridge to see its calls.</aside>}
      </div>
    </main>
  );
}

function why(r: Row): string {
  const s = getState();
  const p = getPack(r.bridge.pack);
  const nm = (id: string) => p.elements.find((e) => e.id === id)?.name.split(",")[0] ?? "";
  if (r.status === "DISAGREEMENT") { const c = r.calls.find((x) => r.disagreements.includes(x.id))!; const rc = recheckOf(s, c); const cloud = callOutcome(s, c) === "UNSURE" ? "cloud unsure" : `cloud ${rc?.cs ? "CS" + rc.cs : rc?.v ?? "?"}`; return `${nm(c.elementId)} ${c.elementId} · field ${c.cs ? "CS" + c.cs : "-"}, ${cloud}`; }
  if (r.status === "RECORD_CONFLICT") return r.issues.map((i) => i.text).join(" ");
  if (r.status === "PENDING") return r.calls.length < r.bridge.elements.length ? `${r.bridge.name} · ${r.calls.length} of ${r.bridge.elements.length} elements called` : `${r.bridge.name} · ${r.pending.length} waiting for the cloud`;
  if (r.status === "SCHEDULED") return `${r.bridge.name} · on a later route`;
  return `${r.bridge.name} · ${r.calls.length} ${r.calls.length === 1 ? "call" : "calls"}, cloud agrees`;
}

function decide(c: Call, choice: "FIELD" | "CLOUD") {
  const rc = recheckOf(getState(), c);
  if (choice === "CLOUD" && !rc?.cs) return;
  setState((st) => ({ ...st, decisions: [...st.decisions, { callId: c.id, choice, cs: choice === "CLOUD" ? rc?.cs ?? c.cs : c.cs, at: now() }] }));
}
function certify(row: Row) { setState((st) => ({ ...st, certifications: [...st.certifications, { structureId: row.bridge.id, at: now(), calls: row.calls.length }] })); }

function Detail({ row, onClose }: { row: Row; onClose: () => void }) {
  const s = useStore((x) => x);
  const p = getPack(row.bridge.pack);
  const canCertify = row.status === "READY";
  const agree = row.calls.filter((c) => ["AGREE", "DECIDED"].includes(callOutcome(s, c))).length;
  const download = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csvFor(getState(), row.bridge.id)], { type: "text/csv" })); a.download = `${row.bridge.id}.csv`; a.click(); };
  const certs = s.certifications.filter((x) => x.structureId === row.bridge.id);
  return (
    <aside className="det" data-testid="detail" aria-label={`Bridge ${row.bridge.id}`}>
      <div className="dh">
        <div className="t"><span className="mono">{row.bridge.id}</span><span className="nm">{row.bridge.name}</span><Tag tone={STATUS[row.status].tone}>{STATUS[row.status].label}</Tag>
          <button className="ib only-narrow" aria-label="Close" onClick={onClose}><Icon n="x" /></button></div>
        <div className="s num">{row.bridge.elements.length} elements · {row.calls.length} called · {agree} agree</div>
      </div>
      <div className="dbody">
        {row.issues.map((i) => <div key={i.text} className="wb"><Icon n="alert" />{i.text}</div>)}
        {row.calls.length === 0 && <div className="empty">No calls yet.</div>}
        {row.calls.map((c) => <CallCard key={c.id} c={c} p={p} />)}
        {certs.map((x) => <div key={x.at} className="okb"><Icon n="check" />Certified {x.at.slice(0, 16).replace("T", " ")} UTC by you, {x.calls} {x.calls === 1 ? "call" : "calls"}.</div>)}
      </div>
      <div className="df">
        <span>{canCertify || row.status === "CERTIFIED" ? "Decisions are logged with the call revision" : "Certify unlocks when every call agrees or is decided and the record has no conflicts."}</span>
        <span className="row">
          <button className="b" onClick={download}><Icon n="download" />CSV</button>
          <button className="b p" disabled={!canCertify} onClick={() => certify(row)} data-testid="certify">Certify {row.calls.length} {row.calls.length === 1 ? "call" : "calls"} <Kbd k="C" /></button>
        </span>
      </div>
    </aside>
  );
}

const OUT: Record<string, { label: string; tone: "ok" | "bad" | "warn" | "" }> = { AGREE: { label: "Agrees", tone: "ok" }, PENDING: { label: "Waiting", tone: "" }, UNSURE: { label: "Unsure", tone: "warn" }, DISAGREE: { label: "Disagrees", tone: "bad" } };

function CallCard({ c, p }: { c: Call; p: ReturnType<typeof getPack> }) {
  const s = useStore((x) => x);
  const rc = recheckOf(s, c); const d = decisionOf(s, c); const o = callOutcome(s, c);
  const out = o === "DECIDED" ? { label: `Decided: ${d!.choice === "CLOUD" ? "cloud" : "field"} call`, tone: "ok" as const } : OUT[o] ?? { label: o, tone: "" as const };
  const open = o === "DISAGREE" || o === "UNSURE";
  const el = p.elements.find((e) => e.id === c.elementId)?.name;
  const src = c.source === "MOCK" && c.seeded ? "Seed" : c.source === "ON_DEVICE" ? "On-device" : c.source === "IN_CLOUD" ? "Cloud" : c.source === "RULES" ? "Code only" : c.source;
  return (
    <section className="callcard" data-testid={`call-${c.elementId}`}>
      <div className="cc-h"><span className="mono">{c.elementId}</span><span className="grow">{el}</span><Tag tone={out.tone}>{out.label}</Tag></div>
      <div className="diff">
        <div className={"dc" + (d?.choice === "FIELD" ? " pick" : "")}>
          <div className="h">Field call<span>{src}{c.edited ? ", edited" : ""}</span></div>
          <div className="v"><Glyph cs={c.cs} large />{c.cs ? <>{levelName(p, c.cs)} <span>{word(p, c.cs)}</span></> : "-"}</div>
          <div className="dd">{[c.defect ?? "No defect", c.q === null ? null : `${fmt(c.q)} ${c.unit}`].filter(Boolean).join(" · ")}</div>
        </div>
        <div className={"dc" + (open || d?.choice === "CLOUD" ? " pick" : "")}>
          <div className="h">Cloud re-check{rc && <span className="ai"><Icon n="cloud" />{rc.source === "MOCK" ? "MOCK" : rc.modelId}</span>}</div>
          <div className="v">{rc ? <><Glyph cs={rc.cs} large />{rc.cs ? <>{levelName(p, rc.cs)} <span>{word(p, rc.cs)}</span></> : rc.v}</> : <span className="pend">Not yet</span>}</div>
          {rc?.reason && <div className="dd">{rc.reason}</div>}
        </div>
      </div>
      <dl className="props">
        <dt>Note</dt><dd>“{c.note}”</dd>
        {c.location && <><dt>Location</dt><dd>{c.location}</dd></>}
        {c.missing.length > 0 && <><dt>Missing</dt><dd className="t-warn">{c.missing.map((m) => p.evidence.find((e) => e.id === m)?.label).join(", ")}</dd></>}
        {rc && <><dt>Cloud used</dt><dd>{rc.used.join(", ") || "-"}</dd></>}
        <dt>Photo</dt><dd>{c.photoUrl ? <img src={c.photoUrl} alt={`Photo for element ${c.elementId}`} className="thumb" /> : c.attachments.includes("photo") ? "Attached on the phone; the thumbnail syncs with live Firestore." : "None"}</dd>
      </dl>
      {open && (
        <div className="acts">
          <button className="b" onClick={() => decide(c, "FIELD")}>Keep field call <Kbd k="1" /></button>
          <button className="b ai-b" onClick={() => decide(c, "CLOUD")} disabled={!rc?.cs}>Use cloud call{rc?.cs ? ` (${levelLong(p, rc.cs)})` : ""} <Kbd k="2" /></button>
        </div>
      )}
    </section>
  );
}
