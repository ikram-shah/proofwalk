// District state for /try and /district: seed (or live Firestore) + visits made in this browser. Same core as the phone.
// One cloud call per bridge visit (the visit report); the phone rates every part on its own.
import { useSyncExternalStore } from "react";
import {
  compileCard, recordCheck, recordPayload, parseVisit, checkVisit, draftVisit, visitHistory, pack as getPack, toCsv,
  type Card, type CardInput, type LastCycle, type RecordIssue, type VisitReport, type InferenceProvider, type CsvRow,
} from "@elementcall/core";

interface ElementRec { id: string; totalQty: number; fractureCritical: boolean }
/** archive: a web-only dashboard bridge (district-archive.json), never on the inspector's phone. at: [lat, lng] for the map. */
export interface Bridge { id: string; name: string; owner: string; status: string; routeOrder: number; pack: string; elements: ElementRec[]; record: Record<string, string>; demoNotes: { elementId: string; note: string }[]; archive?: boolean; at?: [number, number] }
export interface History { structureId: string; elementId: string; year: number; cs: number; qty: number; defect: string | null; note: string }
export interface Call {
  id: string; inspectionId: string; structureId: string; elementId: string; pack: string; note: string; defect: string | null; cs: number | null; q: number | null; unit: string;
  location: string | null; label: string; missing: number[]; source: string; modelId: string; latencyMs: number; edited: boolean; rev: number; createdAt: string; seeded: boolean;
}
/** One bridge visit: done on the phone, then one cloud call writes the report. */
export interface Visit { inspectionId: string; structureId: string; doneAt: string; report: VisitReport | null; reportBy: { source: string; modelId: string; at: string } | null; seeded: boolean }
interface SignOff { structureId: string; at: string; calls: number; by: string }
export interface State {
  orgId: string; bridges: Bridge[]; history: History[]; overrides: { elementId: string | null; text: string }[];
  calls: Call[]; visits: Visit[]; signoffs: SignOff[]; notified: string[]; online: boolean; source: string;
}

let state: State = { orgId: "district-4", bridges: [], history: [], overrides: [], calls: [], visits: [], signoffs: [], notified: [], online: true, source: "loading" };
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
  const s: State = { orgId: seed.orgId, bridges: [], history: [], overrides: [], calls: [], visits: [], signoffs: [], notified: [], online: true, source: "seed" };
  for (const [path, d] of Object.entries(seed.docs)) {
    const p = path.split("/");
    if (p.length === 4 && p[2] === "bridges") s.bridges.push({ id: p[3], name: d.name, owner: d.owner, status: d.status, routeOrder: d.routeOrder, pack: d.pack ?? "bridge", elements: d.elements, record: d.record ?? {}, demoNotes: d.demoNotes ?? [], ...(d.archive ? { archive: true } : {}), ...(Array.isArray(d.at) ? { at: d.at } : {}) });
    if (p.length === 6 && p[2] === "bridges" && p[4] === "history") s.history.push({ structureId: p[3], elementId: d.elementId, year: d.year, cs: d.cs, qty: d.qty, defect: d.defect ?? null, note: d.note ?? "" });
    if (p.length === 4 && p[2] === "overrides") s.overrides.push({ elementId: d.elementId ?? null, text: d.text });
    if (p.length === 4 && p[2] === "inspections" && d.doneAt)
      s.visits.push({ inspectionId: p[3], structureId: d.structureId, doneAt: d.doneAt, report: d.report ?? null, reportBy: d.reportBy ?? null, seeded: true });
    if (p.length === 4 && p[2] === "certifications") s.signoffs.push({ structureId: d.structureId, at: d.at, calls: d.calls ?? 0, by: d.by === "seed-manager" ? "seed" : "you" });
    if (p.length === 6 && p[2] === "inspections" && p[4] === "calls")
      s.calls.push({ id: p[5], inspectionId: p[3], structureId: d.structureId, elementId: d.elementId, pack: d.pack, note: d.note, defect: d.defect ?? null, cs: d.cs ?? null, q: d.q ?? null, unit: d.unit,
        location: d.location ?? null, label: d.label, missing: d.missing ?? [], source: d.source, modelId: d.modelId, latencyMs: d.latencyMs ?? 0, edited: !!d.edited, rev: d.rev ?? 0, createdAt: d.createdAt, seeded: true });
  }
  s.bridges.sort((a, b) => a.routeOrder - b.routeOrder);
  return s;
}

export function pastCycles(s: State, sid: string, eid: string): History[] { return s.history.filter((x) => x.structureId === sid && x.elementId === eid).sort((a, b) => a.year - b.year); }
function lastCycle(s: State, sid: string, eid: string): LastCycle | null {
  const h = pastCycles(s, sid, eid).pop();
  return h ? { year: h.year, cs: h.cs, qty: h.qty, defect: h.defect, note: h.note } : null;
}
export function cardFor(s: State, sid: string, eid: string): Card | null {
  const b = s.bridges.find((x) => x.id === sid); const e = b?.elements.find((x) => x.id === eid);
  if (!b || !e) return null;
  const input: CardInput = { structureId: b.id, bridgeName: b.name, elementId: e.id, totalQty: e.totalQty, fractureCritical: e.fractureCritical, last: lastCycle(s, sid, eid), overrides: s.overrides.filter((o) => !o.elementId || o.elementId === eid).map((o) => o.text) };
  return compileCard(b.pack, input);
}
/** Plain part name: "Deck", "Joint", "Girder". */
export function partName(packName: string, eid: string): string { return (getPack(packName).elements.find((e) => e.id === eid)?.name ?? eid).split(",")[0].replace(/^Open /, "").split("/")[0].replace(/^./, (c) => c.toUpperCase()); }

/** Latest call per element; a newer call on the same element replaces the older one in the record. */
export function latestCalls(s: State, sid: string, mine = false): Call[] {
  const by = new Map<string, Call>();
  for (const c of s.calls) if (c.structureId === sid && (!mine || !c.seeded)) { const x = by.get(c.elementId); if (!x || x.createdAt <= c.createdAt) by.set(c.elementId, c); }
  return (s.bridges.find((b) => b.id === sid)?.elements ?? []).map((e) => by.get(e.id)).filter((c): c is Call => !!c);
}
export function visitOf(s: State, sid: string, mine = false): Visit | null { return s.visits.filter((v) => v.structureId === sid && (!mine || !v.seeded)).sort((a, b) => (a.doneAt < b.doneAt ? 1 : -1))[0] ?? null; }
// The phone on /try is this browser's phone: it shows only the ratings and visits made here, never another visitor's
// (an iPhone that sent a visit to the live demo district must not mark the sample bridge done for everyone).
export const myCalls = (s: State, sid: string) => latestCalls(s, sid, true);
export const myVisit = (s: State, sid: string) => visitOf(s, sid, true);
export function issuesFor(s: State, sid: string): RecordIssue[] {
  const b = s.bridges.find((x) => x.id === sid)!;
  const p = getPack(b.pack);
  const calls = latestCalls(s, sid).map((c) => ({ elementId: c.elementId, cs: c.cs, q: c.q, changeExplained: !c.missing.some((m) => p.changeEvidence.includes(m)) }));
  const els = b.elements.map((e) => ({ id: e.id, totalQty: e.totalQty, unit: p.elements.find((x) => x.id === e.id)?.unit ?? "", lastCs: lastCycle(s, sid, e.id)?.cs ?? null }));
  return recordCheck(b.pack, { elements: els, calls, record: b.record });
}

/** Where a bridge stands for Sam, the district engineer. */
export type Stage = "SIGN" | "FIELD" | "WAITING" | "SIGNED" | "SCHEDULED";
export interface Row { bridge: Bridge; stage: Stage; calls: Call[]; visit: Visit | null; worst: number | null; worse: number; now: number; soon: number }
export function rows(s: State): Row[] {
  return s.bridges.map((b) => {
    const calls = latestCalls(s, b.id); const visit = visitOf(s, b.id);
    const signed = s.signoffs.some((x) => x.structureId === b.id && (!visit || x.at >= visit.doneAt));
    const stage: Stage = signed ? "SIGNED" : visit?.report ? "SIGN" : visit ? "WAITING" : b.status === "today" ? "FIELD" : b.status === "scheduled" ? "SCHEDULED" : "FIELD";
    const r = visit?.report;
    return { bridge: b, stage, calls, visit, worst: calls.reduce<number | null>((m, c) => (c.cs && (!m || c.cs > m) ? c.cs : m), null),
      worse: r?.changes.filter((c) => c.dir === "WORSE").length ?? 0, now: r?.repairs.filter((x) => x.when === "NOW").length ?? 0, soon: r?.repairs.filter((x) => x.when === "SOON").length ?? 0 };
  });
}

/** The inspector taps Done with this bridge. The visit report comes now with signal, or when signal returns. */
export function finishVisit(sid: string) {
  if (myVisit(getState(), sid) && !getState().signoffs.some((x) => x.structureId === sid)) return;
  setState((s) => ({ ...s, visits: [...s.visits, { inspectionId: `web-${sid}-${now().slice(0, 10)}`, structureId: sid, doneAt: now(), report: null, reportBy: null, seeded: false }] }));
}

/** One cloud call per finished visit: trends across past inspections, links between parts, record check, ranked repairs. */
/** A second caller while a run is going (signal back plus the sample's own send) waits for that same run: one call per visit. */
let reportRun: Promise<void> | null = null;
export function runVisitReports(provider: InferenceProvider): Promise<void> {
  if (!getState().online) return Promise.resolve();
  reportRun ??= sendVisits(provider).finally(() => { reportRun = null; });
  return reportRun;
}
async function sendVisits(provider: InferenceProvider) {
  {
    // Only visits finished in this browser: a live visit from someone else's phone is theirs to report.
    for (const v of getState().visits.filter((x) => !x.report && !x.seeded)) {
      if (!getState().online) break; // signal dropped: the rest stay saved on the phone
      const s = getState(); const b = s.bridges.find((x) => x.id === v.structureId)!;
      const calls = myCalls(s, b.id).length ? myCalls(s, b.id) : latestCalls(s, b.id);
      const hist = s.history.filter((h) => h.structureId === b.id).map((h) => ({ elementId: h.elementId, year: h.year, cs: h.cs, qty: h.qty, defect: h.defect, note: h.note }));
      const issues = issuesFor(s, b.id);
      let report: VisitReport | null = null; let by = { source: "MOCK", modelId: "worked out in code (no model in this demo)", at: now() };
      if (provider.name === "MOCK") report = draftVisit(b.pack, calls, hist, issues);
      else {
        const payload = recordPayload(b.pack, { structureId: b.id, name: b.name, elements: b.elements.map((e) => ({ id: e.id, totalQty: e.totalQty })), record: b.record },
          calls.map((c) => ({ pack: c.pack, elementId: c.elementId, defect: c.defect, cs: c.cs, q: c.q, unit: c.unit, location: c.location, photo: false, source: c.source, note: c.note })), visitHistory(hist));
        try {
          const res = await provider.cloud(payload, "RECORD");
          report = parseVisit(res.json, b.pack).report; by = { source: res.source, modelId: res.modelId, at: now() };
          // Today's ratings win: a report that contradicts them (or reads broken) is not used; the code report stands in, labelled.
          const last = Object.fromEntries(b.elements.map((e) => [e.id, pastCycles(s, b.id, e.id).pop()?.cs]));
          const bad = report ? checkVisit(b.pack, report, calls, last) : [];
          if (bad.length) { console.warn("ProofWalk: cloud visit report rejected:", bad.join("; ")); report = null; }
          if (!report) { report = draftVisit(b.pack, calls, hist, issues); by = { source: "RULES", modelId: `worked out in code (the cloud report ${bad.length ? "contradicted today's ratings" : "was unreadable"})`, at: now() }; }
          // Code record checks always stand; the model adds what code cannot see.
          if (report) report = { ...report, issues: [...issues, ...report.issues.filter((i) => !issues.some((x) => x.kind === i.kind && x.elementId === i.elementId && x.item === i.item))] };
        } catch {
          // The model or the daily quota is unavailable and no saved answer matches: never leave the visit waiting.
          // The same report is worked out in code and labelled so.
          report = draftVisit(b.pack, calls, hist, issues); by = { source: "RULES", modelId: "worked out in code (the cloud model was unavailable)", at: now() };
        }
      }
      // Signal dropped while the call was out: the visit stays saved on the phone and sends when signal returns.
      if (!getState().online) break;
      if (report) setState((st) => ({ ...st, visits: st.visits.map((x) => (x.inspectionId === v.inspectionId ? { ...x, report, reportBy: by } : x)) }));
    }
  }
}

export function signOff(sid: string) { setState((st) => ({ ...st, signoffs: [...st.signoffs, { structureId: sid, at: now(), calls: latestCalls(st, sid).length, by: "you" }] })); }
/** When Sam sent a bridge's urgent repair to the repair queue, per bridge (this browser only). */
export const notifiedAt: Record<string, string> = {};
const SESSION_START = now();
/** Start over: drop every rating, visit, sign-off and repair-queue entry made in this browser, back to the sample data. */
export function resetMine() {
  for (const k of Object.keys(notifiedAt)) delete notifiedAt[k];
  setState((st) => ({ ...st, calls: st.calls.filter((c) => c.seeded), visits: st.visits.filter((v) => v.seeded),
    signoffs: st.signoffs.filter((x) => x.at < SESSION_START), notified: [], online: true }));
}
export function notifyEngineer(sid: string) { notifiedAt[sid] = now(); setState((st) => ({ ...st, notified: [...st.notified, sid] })); }

export function csvFor(s: State, sid: string): string {
  const so = s.signoffs.filter((c) => c.structureId === sid).pop();
  // certified only for ratings made before the sign-off: a part re-rated after Sam signed is not covered by that signature.
  const rows: CsvRow[] = latestCalls(s, sid).map((c) => ({ call_id: c.id, structure_id: sid, rated_at: c.createdAt, element: c.elementId, defect: c.defect ?? "", cs: String(c.cs ?? ""), quantity: c.q === null ? "" : String(c.q), unit: c.unit,
    location: c.location ?? "", label: c.label, recheck: "", source: c.source, model: c.modelId, edited: c.edited ? "yes" : "no", note: c.note, certified: so && so.at >= c.createdAt ? so.at : "" }));
  return toCsv(rows);
}
