import { SPEC, pack, levelName } from "./spec";
import { fmt } from "./text";
import type { Outcome, RecordIssue } from "./cloud";

export interface RecordInput {
  elements: { id: string; totalQty: number; unit: string; lastCs: number | null }[];
  calls: { elementId: string; cs: number | null; q: number | null; changeExplained: boolean }[];
  record: Record<string, string | null>;
}

/** Deterministic whole-bridge checks that run offline before the cloud record check. */
export function recordCheck(packName: string, b: RecordInput): RecordIssue[] {
  const p = pack(packName);
  const out: RecordIssue[] = [];
  for (const el of b.elements) {
    const calls = b.calls.filter((c) => c.elementId === el.id);
    if (!calls.length) { out.push({ kind: "NOT_INSPECTED", elementId: el.id, item: null, text: `Element ${el.id} has no call this cycle.` }); continue; }
    const sum = calls.reduce((s, c) => s + (c.q ?? 0), 0);
    if (sum > el.totalQty) out.push({ kind: "QUANTITY", elementId: el.id, item: null, text: `Element ${el.id}: quantities add to ${fmt(sum)} ${el.unit}, element total is ${fmt(el.totalQty)} ${el.unit}.` });
    for (const c of calls) if (el.lastCs !== null && c.cs !== null && c.cs > el.lastCs && !c.changeExplained)
      out.push({ kind: "UNEXPLAINED_CHANGE", elementId: el.id, item: null, text: `Element ${el.id} went from ${levelName(p, el.lastCs)} to ${levelName(p, c.cs)} without the change evidence.` });
  }
  for (const r of p.recordItems) if (!b.record[r.id]) out.push({ kind: "RECORD_BLANK", elementId: null, item: r.id, text: `${r.id} ${r.label} is blank.` });
  return out;
}

export type QueueStatus = "DISAGREEMENT" | "RECORD_CONFLICT" | "PENDING" | "READY";
export interface QueueRow { status: QueueStatus; disagreements: string[]; pending: string[]; issues: number }

/** One bridge's place in the district engineer's queue. */
export function queueRow(calls: { id: string; outcome: Outcome }[], issues: RecordIssue[]): QueueRow {
  const disagreements = calls.filter((c) => c.outcome === "DISAGREE" || c.outcome === "UNSURE").map((c) => c.id);
  const pending = calls.filter((c) => c.outcome === "PENDING").map((c) => c.id);
  const status: QueueStatus = disagreements.length ? "DISAGREEMENT" : issues.length ? "RECORD_CONFLICT" : pending.length || !calls.length ? "PENDING" : "READY";
  return { status, disagreements, pending, issues: issues.length };
}
export function queueOrder(rows: { id: string; status: QueueStatus }[]): string[] {
  const order = SPEC.enums.queue as QueueStatus[];
  return rows.map((r, i) => ({ r, i })).sort((a, b) => order.indexOf(a.r.status) - order.indexOf(b.r.status) || a.i - b.i).map((x) => x.r.id);
}
