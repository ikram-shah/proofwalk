// District state for /try and /review: seed (or live Firestore) + calls made in this browser. Same core as the phone.
import { useSyncExternalStore } from "react";
import {
  compileCard, recordCheck, queueRow, queueOrder, outcome, recheckPayload, parseRecheck, pack as getPack, toCsv,
  type Card, type CardInput, type LastCycle, type RecordIssue, type QueueStatus, type Outcome, type RecheckDoc, type InferenceProvider, type CsvRow,
} from "@elementcall/core";

interface ElementRec { id: string; totalQty: number; fractureCritical: boolean }
interface Bridge { id: string; name: string; owner: string; status: string; routeOrder: number; pack: string; elements: ElementRec[]; record: Record<string, string>; demoNotes: { elementId: string; note: string }[] }
interface History { structureId: string; elementId: string; year: number; cs: number; qty: number; defect: string | null; note: string }
export interface Call {
  id: string; inspectionId: string; structureId: string; elementId: string; pack: string; note: string; defect: string | null; cs: number | null; q: number | null; unit: string;
  location: string | null; label: string; missing: number[]; source: string; modelId: string; latencyMs: number; edited: boolean; rev: number; createdAt: string;
  attachments: string[]; photoUrl: string | null; seeded: boolean;
}
interface Recheck extends RecheckDoc { callId: string; modelId: string; source: string; baseRev: number; createdAt: string }
interface Decision { callId: string; choice: "FIELD" | "CLOUD"; cs: number | null; at: string }
interface Certification { structureId: string; at: string; calls: number }
export interface State {
  orgId: string; bridges: Bridge[]; history: History[]; overrides: { elementId: string | null; text: string }[];
  calls: Call[]; rechecks: Recheck[]; decisions: Decision[]; certifications: Certification[]; online: boolean; source: string;
}

let state: State = { orgId: "district-4", bridges: [], history: [], overrides: [], calls: [], rechecks: [], decisions: [], certifications: [], online: true, source: "loading" };
const subs = new Set<() => void>();
export const getState = () => state;
export function setState(fn: (s: State) => State) { state = fn(state); subs.forEach((f) => f()); }
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** Snapshot is the state object itself (stable between updates); the selector runs on it during render. */
export function useStore<T>(sel: (s: State) => T): T { return sel(useSyncExternalStore(subscribe, () => state)); }
export const now = () => new Date().toISOString();
export const uid = () => { const t = Date.now().toString(16).padStart(12, "0"); const r = crypto.getRandomValues(new Uint8Array(10)); const h = [...r].map((b) => b.toString(16).padStart(2, "0")).join(""); return `${t.slice(0, 8)}-${t.slice(8, 12)}-7${h.slice(0, 3)}-${((parseInt(h[3], 16) & 3) | 8).toString(16)}${h.slice(4, 7)}-${h.slice(7, 19)}`; };

/** Parse seed.json (same file as the emulator and the phones). */
export function fromSeed(seed: { orgId: string; docs: Record<string, any> }): State {
  const s: State = { orgId: seed.orgId, bridges: [], history: [], overrides: [], calls: [], rechecks: [], decisions: [], certifications: [], online: true, source: "seed" };
  for (const [path, d] of Object.entries(seed.docs)) {
    const p = path.split("/");
    if (p.length === 4 && p[2] === "bridges") s.bridges.push({ id: p[3], name: d.name, owner: d.owner, status: d.status, routeOrder: d.routeOrder, pack: d.pack ?? "bridge", elements: d.elements, record: d.record ?? {}, demoNotes: d.demoNotes ?? [] });
    if (p.length === 6 && p[2] === "bridges" && p[4] === "history") s.history.push({ structureId: p[3], elementId: d.elementId, year: d.year, cs: d.cs, qty: d.qty, defect: d.defect ?? null, note: d.note ?? "" });
    if (p.length === 4 && p[2] === "overrides") s.overrides.push({ elementId: d.elementId ?? null, text: d.text });
    if (p.length === 6 && p[2] === "inspections" && p[4] === "calls")
      s.calls.push({ id: p[5], inspectionId: p[3], structureId: d.structureId, elementId: d.elementId, pack: d.pack, note: d.note, defect: d.defect ?? null, cs: d.cs ?? null, q: d.q ?? null, unit: d.unit,
        location: d.location ?? null, label: d.label, missing: d.missing ?? [], source: d.source, modelId: d.modelId, latencyMs: d.latencyMs ?? 0, edited: !!d.edited, rev: d.rev ?? 0, createdAt: d.createdAt,
        attachments: d.attachments ?? [], photoUrl: null, seeded: true });
    if (p.length === 8 && p[6] === "rechecks") s.rechecks.push({ callId: p[5], v: d.v, d: d.d ?? null, cs: d.cs ?? null, q: d.q ?? null, reason: d.reason, used: d.used ?? [], modelId: d.modelId, source: d.source ?? "MOCK", baseRev: d.baseRev ?? 0, createdAt: d.createdAt });
  }
  s.bridges.sort((a, b) => a.routeOrder - b.routeOrder);
  return s;
}

function lastCycle(s: State, sid: string, eid: string): LastCycle | null {
  const h = s.history.filter((x) => x.structureId === sid && x.elementId === eid).sort((a, b) => b.year - a.year)[0];
  return h ? { year: h.year, cs: h.cs, qty: h.qty, defect: h.defect, note: h.note } : null;
}
export function cardFor(s: State, sid: string, eid: string): Card | null {
  const b = s.bridges.find((x) => x.id === sid); const e = b?.elements.find((x) => x.id === eid);
  if (!b || !e) return null;
  const input: CardInput = { structureId: b.id, bridgeName: b.name, elementId: e.id, totalQty: e.totalQty, fractureCritical: e.fractureCritical, last: lastCycle(s, sid, eid), overrides: s.overrides.filter((o) => !o.elementId || o.elementId === eid).map((o) => o.text) };
  return compileCard(b.pack, input);
}

/** Latest call per element; a newer call on the same element replaces the older one in the record. */
export function latestCalls(s: State, sid: string): Call[] {
  const by = new Map<string, Call>();
  for (const c of s.calls) if (c.structureId === sid) { const x = by.get(c.elementId); if (!x || x.createdAt <= c.createdAt) by.set(c.elementId, c); }
  return (s.bridges.find((b) => b.id === sid)?.elements ?? []).map((e) => by.get(e.id)).filter((c): c is Call => !!c);
}
export function recheckOf(s: State, c: Call): Recheck | null { return s.rechecks.filter((r) => r.callId === c.id && r.baseRev === c.rev).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0] ?? null; }
export function decisionOf(s: State, c: Call): Decision | null { return s.decisions.filter((d) => d.callId === c.id).slice(-1)[0] ?? null; }
/** A manager's decision settles a disagreement either way; the person certifies, not the cloud. */
export function callOutcome(s: State, c: Call): Outcome | "DECIDED" { if (decisionOf(s, c)) return "DECIDED"; return outcome({ defect: c.defect, cs: c.cs }, recheckOf(s, c)); }

function issuesFor(s: State, sid: string): RecordIssue[] {
  const b = s.bridges.find((x) => x.id === sid)!;
  const p = getPack(b.pack);
  const calls = latestCalls(s, sid).map((c) => ({ elementId: c.elementId, cs: decisionOf(s, c)?.cs ?? c.cs, q: c.q, changeExplained: !c.missing.some((m) => p.changeEvidence.includes(m)) }));
  const els = b.elements.map((e) => ({ id: e.id, totalQty: e.totalQty, unit: p.elements.find((x) => x.id === e.id)?.unit ?? "", lastCs: lastCycle(s, sid, e.id)?.cs ?? null }));
  return recordCheck(b.pack, { elements: els, calls, record: b.record });
}
export interface Row { bridge: Bridge; status: QueueStatus | "CERTIFIED" | "SCHEDULED"; disagreements: string[]; pending: string[]; issues: RecordIssue[]; calls: Call[] }
export function queue(s: State): Row[] {
  const rows: Row[] = s.bridges.map((b) => {
    const calls = latestCalls(s, b.id);
    // On today's route, elements not called yet mean "in progress", not a record conflict.
    const issues = issuesFor(s, b.id).filter((i) => !(b.status === "today" && i.kind === "NOT_INSPECTED"));
    if (b.status === "scheduled" && !calls.length) return { bridge: b, status: "SCHEDULED", disagreements: [], pending: [], issues: [], calls };
    if (b.status === "today" && calls.length < b.elements.length && !issues.some((i) => i.kind !== "RECORD_BLANK")) {
      const r = queueRow(calls.map((c) => ({ id: c.id, outcome: callOutcome(s, c) === "DECIDED" ? "AGREE" : (callOutcome(s, c) as Outcome) })), []);
      return { bridge: b, status: r.status === "DISAGREEMENT" ? "DISAGREEMENT" : "PENDING", disagreements: r.disagreements, pending: [...r.pending, ...b.elements.filter((e) => !calls.some((c) => c.elementId === e.id)).map((e) => e.id)], issues, calls };
    }
    const r = queueRow(calls.map((c) => ({ id: c.id, outcome: callOutcome(s, c) === "DECIDED" ? "AGREE" : (callOutcome(s, c) as Outcome) })), issues);
    const certified = s.certifications.some((c) => c.structureId === b.id);
    return { bridge: b, status: certified ? "CERTIFIED" : r.status, disagreements: r.disagreements, pending: r.pending, issues, calls };
  });
  const order = queueOrder(rows.map((r) => ({ id: r.bridge.id, status: (r.status === "CERTIFIED" || r.status === "SCHEDULED" ? "READY" : r.status) as QueueStatus })));
  const rank = (r: Row) => (r.status === "SCHEDULED" ? 2 : r.status === "CERTIFIED" ? 1 : 0);
  return order.map((id) => rows.find((r) => r.bridge.id === id)!).sort((a, b) => rank(a) - rank(b));
}

/** Back in coverage: the cloud re-reads every call this browser made (photo included when attached). */
let recheckRunning = false;
export async function runRechecks(provider: InferenceProvider) {
  // One pass at a time: Accept and "signal back" can both start one, and two passes would re-check the same call twice.
  if (recheckRunning) return; recheckRunning = true;
  try { await recheckPass(provider); } finally { recheckRunning = false; }
}
async function recheckPass(provider: InferenceProvider) {
  const s = getState();
  for (const c of s.calls.filter((x) => !x.seeded && !recheckOf(s, x))) {
    const payload = recheckPayload(c.pack, { pack: c.pack, elementId: c.elementId, defect: c.defect, cs: c.cs, q: c.q, unit: c.unit, location: c.location, photo: c.attachments.includes("photo"), source: c.source },
      c.note, getState().history.filter((h) => h.structureId === c.structureId && h.elementId === c.elementId));
    const img = c.photoUrl ? { mimeType: c.photoUrl.slice(5, c.photoUrl.indexOf(";")), base64: c.photoUrl.slice(c.photoUrl.indexOf(",") + 1) } : null;
    let res: Awaited<ReturnType<InferenceProvider["cloud"]>>;
    try { res = await provider.cloud(payload, "RECHECK", img); } catch { continue; } // stays "Waiting"; the next online pass retries it
    const doc = parseRecheck(res.json).doc;
    if (doc) setState((st) => ({ ...st, rechecks: [...st.rechecks, { ...doc, callId: c.id, modelId: res.modelId, source: res.source, baseRev: c.rev, createdAt: now() }] }));
  }
}

export function csvFor(s: State, sid: string): string {
  const cert = s.certifications.find((c) => c.structureId === sid);
  const rows: CsvRow[] = latestCalls(s, sid).map((c) => {
    const d = decisionOf(s, c); const r = recheckOf(s, c);
    return { call_id: c.id, structure_id: sid, element: c.elementId, defect: c.defect ?? "", cs: String(d?.cs ?? c.cs ?? ""), quantity: c.q === null ? "" : String(c.q), unit: c.unit, location: c.location ?? "",
      label: c.label, recheck: d ? `DECIDED ${d.choice}` : r?.v ?? "PENDING", source: c.source, model: c.modelId, note: c.note, certified: cert?.at ?? "" };
  });
  return toCsv(rows);
}
