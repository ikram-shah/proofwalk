// Cloud request builders (ONLY_IN_CLOUD) and parsers: card compile, re-check, record check.
import { PROMPTS, SPEC, pack, defectOf, elementOf, levelName } from "./spec";
import { mask, trustedConstant, type MaskedText } from "./mask";
import { jsonObject } from "./parse";
import { fmt } from "./text";
import type { Card, LastCycle } from "./card";

const fill = (tpl: string, slots: Record<string, string>) => tpl.replace(/\{\{([A-Z_]+)\}\}/g, (_, k: string) => slots[k] ?? "");

/** Full pack text for one element: every applicable defect, all cells, the source cite. App-generated, no user data. */
export function manualText(packName: string, elementId: string): string {
  const p = pack(packName);
  const el = elementOf(p, elementId);
  if (!el) return "";
  const L = [`${el.id} ${el.name} (unit ${el.unit}). Source: ${p.source}.`];
  for (const id of el.defects) {
    const d = defectOf(p, id)!;
    L.push(`DEFECT ${d.id} ${d.name} [${d.verified ? "verified" : "not verified"}; ${d.cite}]`);
    for (const k of ["1", "2", "3", "4"]) L.push(` ${levelName(p, Number(k))}: ${d.cells[k]}`);
  }
  return L.join("\n");
}
export function historyText(packName: string, h: LastCycle[]): MaskedText {
  const p = pack(packName);
  return mask(h.length ? h.map((x) => `${x.year}: ${levelName(p, x.cs)} ${fmt(x.qty)}, defect ${x.defect ?? "none"}. ${x.note}`).join("\n") : "none").text;
}

export interface FieldCall { pack: string; elementId: string; defect: string | null; cs: number | null; q: number | null; unit: string; location: string | null; photo: boolean; source: string }

/** Re-check request for one call. Every user-derived part passes mask(). */
export function recheckPayload(packName: string, call: FieldCall, note: string, history: LastCycle[]): MaskedText {
  return trustedConstant(fill(PROMPTS.recheck, {
    CALL: mask(JSON.stringify({ pack: call.pack, element: call.elementId, d: call.defect, cs: call.cs, q: call.q, unit: call.unit, location: call.location, photo: call.photo, source: call.source })).text,
    NOTE: mask(note).text, MANUAL: manualText(packName, call.elementId), HISTORY: historyText(packName, history),
  }));
}

export interface BridgeSummary { structureId: string; name: string; elements: { id: string; totalQty: number }[]; record: Record<string, string | null> }
export function recordPayload(packName: string, b: BridgeSummary, calls: (FieldCall & { note: string })[], history: LastCycle[]): MaskedText {
  const p = pack(packName);
  return trustedConstant(fill(PROMPTS.recordCheck, {
    BRIDGE: mask(JSON.stringify({ structureId: b.structureId, name: b.name, elements: b.elements })).text,
    CALLS: mask(JSON.stringify(calls.map((c) => ({ element: c.elementId, d: c.defect, cs: c.cs, q: c.q, location: c.location, photo: c.photo, note: c.note })))).text,
    RECORD: p.recordItems.map((r) => `${r.id} ${r.label}: ${b.record[r.id] ? b.record[r.id] : "BLANK"}`).join("\n") || "none",
    HISTORY: historyText(packName, history),
  }));
}
export function compilePayload(card: Card, history: LastCycle[]): MaskedText {
  return trustedConstant(fill(PROMPTS.compileCard, {
    CARD_JSON: mask(JSON.stringify(card)).text, MANUAL: manualText(card.pack, card.element.id),
    OVERRIDES: card.overrides.length ? mask(card.overrides.join("\n")).text : "none", HISTORY: historyText(card.pack, history),
  }));
}

export interface RecheckDoc { v: "AGREE" | "DISAGREE" | "UNSURE"; d: string | null; cs: number | null; q: number | null; reason: string; used: string[] }
export function parseRecheck(raw: string): { ok: boolean; doc: RecheckDoc | null; errors: string[] } {
  const o = jsonObject(raw) as any;
  if (!o || typeof o !== "object") return { ok: false, doc: null, errors: ["no JSON object"] };
  if (!SPEC.enums.verdict.includes(o.v)) return { ok: false, doc: null, errors: ["bad v"] };
  const errors: string[] = [];
  const d = typeof o.d === "string" ? o.d.trim().toUpperCase() : typeof o.d === "number" && Number.isInteger(o.d) ? String(o.d) : null;
  const cs = Number.isInteger(o.cs) && o.cs >= 1 && o.cs <= 4 ? o.cs : null;
  if (o.cs != null && cs === null) errors.push("cs");
  const q = typeof o.q === "number" && Number.isFinite(o.q) ? o.q : null;
  const used = Array.isArray(o.used) ? o.used.filter((u: unknown) => typeof u === "string" && SPEC.enums.used.includes(u)) : [];
  return { ok: errors.length === 0, doc: { v: o.v, d, cs, q, reason: typeof o.reason === "string" ? o.reason : "", used }, errors };
}

export type Outcome = "PENDING" | "AGREE" | "DISAGREE" | "UNSURE";
export function outcome(call: { defect: string | null; cs: number | null }, doc: RecheckDoc | null): Outcome {
  if (!doc) return "PENDING";
  if (doc.v === "UNSURE") return "UNSURE";
  if (doc.v === "AGREE" && (doc.cs === null || doc.cs === call.cs) && (doc.d === null || doc.d === call.defect)) return "AGREE";
  return "DISAGREE";
}

export interface RecordIssue { kind: "QUANTITY" | "NOT_INSPECTED" | "UNEXPLAINED_CHANGE" | "RECORD_BLANK"; elementId: string | null; item: string | null; text: string }
export function parseRecord(raw: string): { ok: boolean; issues: RecordIssue[]; narrative: string; errors: string[] } {
  const o = jsonObject(raw) as any;
  if (!o || !Array.isArray(o.issues)) return { ok: false, issues: [], narrative: "", errors: ["no issues array"] };
  const errors: string[] = [];
  const issues: RecordIssue[] = [];
  o.issues.forEach((x: any, i: number) => {
    if (!x || !SPEC.enums.recordIssue.includes(x.kind) || typeof x.text !== "string") { errors.push(`issues[${i}]`); return; }
    issues.push({ kind: x.kind, elementId: typeof x.elementId === "string" ? x.elementId : null, item: typeof x.item === "string" ? x.item : null, text: x.text });
  });
  return { ok: errors.length === 0, issues, narrative: typeof o.narrative === "string" ? o.narrative : "", errors };
}
