// Cloud request builders (ONLY_IN_CLOUD) and parsers: card compile, re-check, record check.
import { PROMPTS, VERDICTS, USED, RECORD_KINDS, pack, defectOf, elementOf, levelName } from "./spec";
import { mask, trustedConstant, type MaskedText } from "./mask";
import { jsonObject } from "./parse";
import { fmt } from "./text";
import type { Card, LastCycle } from "./card";

const fill = (tpl: string, slots: Record<string, string>) => tpl.replace(/\{\{([A-Z_]+)\}\}/g, (_, k: string) => slots[k] ?? "");

/** Full pack text for one element: every applicable defect, all cells, the source cite. App-generated, no user data. */
function manualText(packName: string, elementId: string): string {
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
function historyText(packName: string, h: LastCycle[]): MaskedText {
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
  if (!VERDICTS.includes(o.v)) return { ok: false, doc: null, errors: ["bad v"] };
  const errors: string[] = [];
  const d = typeof o.d === "string" ? o.d.trim().toUpperCase() : typeof o.d === "number" && Number.isInteger(o.d) ? String(o.d) : null;
  const cs = Number.isInteger(o.cs) && o.cs >= 1 && o.cs <= 4 ? o.cs : null;
  if (o.cs != null && cs === null) errors.push("cs");
  const q = typeof o.q === "number" && Number.isFinite(o.q) ? o.q : null;
  const used = Array.isArray(o.used) ? o.used.filter((u: unknown) => typeof u === "string" && USED.includes(u)) : [];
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
    if (!x || !RECORD_KINDS.includes(x.kind) || typeof x.text !== "string") { errors.push(`issues[${i}]`); return; }
    issues.push({ kind: x.kind, elementId: typeof x.elementId === "string" ? x.elementId : null, item: typeof x.item === "string" ? x.item : null, text: x.text });
  });
  return { ok: errors.length === 0, issues, narrative: typeof o.narrative === "string" ? o.narrative : "", errors };
}

// Visit report: the one cloud call per bridge visit (RECORD kind, record_check.txt). Extends the record check with
// what is changing across past inspections, links between parts and a ranked repair list.
export interface VisitChange { elementId: string; dir: "WORSE" | "BETTER" | "SAME"; text: string }
export interface VisitLink { elements: string[]; text: string }
export interface VisitRepair { elementId: string; action: string; why: string; when: "NOW" | "SOON" | "PLAN" }
export interface VisitReport { changes: VisitChange[]; links: VisitLink[]; issues: RecordIssue[]; repairs: VisitRepair[]; narrative: string }
const DIRS = ["WORSE", "BETTER", "SAME"], WHEN = ["NOW", "SOON", "PLAN"];
export function parseVisit(raw: string): { ok: boolean; report: VisitReport | null; errors: string[] } {
  const base = parseRecord(raw);
  const o = jsonObject(raw) as any;
  if (!o || typeof o !== "object") return { ok: false, report: null, errors: ["no JSON object"] };
  const errors = [...base.errors];
  const arr = (k: string) => (Array.isArray(o[k]) ? o[k] : []) as any[];
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const changes = arr("changes").filter((x) => x && typeof x.elementId === "string" && typeof x.text === "string")
    .map((x) => ({ elementId: x.elementId, dir: (DIRS.includes(x.dir) ? x.dir : "SAME") as VisitChange["dir"], text: x.text }));
  const links = arr("links").filter((x) => x && Array.isArray(x.elements) && typeof x.text === "string")
    .map((x) => ({ elements: x.elements.filter((e: unknown) => typeof e === "string"), text: x.text }));
  const repairs = arr("repairs").filter((x) => x && typeof x.elementId === "string" && typeof x.action === "string")
    .map((x) => ({ elementId: x.elementId, action: x.action, why: str(x.why), when: (WHEN.includes(x.when) ? x.when : "PLAN") as VisitRepair["when"] }));
  return { ok: errors.length === 0, report: { changes, links, issues: base.issues, repairs, narrative: base.narrative }, errors };
}

/** History for the visit payload: every past inspection of every part, each line tagged with the part id. */
export function visitHistory(h: (LastCycle & { elementId: string })[]): LastCycle[] {
  return [...h].sort((a, b) => (a.elementId === b.elementId ? a.year - b.year : a.elementId < b.elementId ? -1 : 1))
    .map((x) => ({ year: x.year, cs: x.cs, qty: x.qty, defect: x.defect, note: `[${x.elementId}] ${x.note}` }));
}

/**
 * The visit report worked out in code from the same inputs, used when no model is connected (demo and tests).
 * It finds the plain cases only: condition going up across cycles, a leaking joint over a worse part, the worst parts first.
 */
export function draftVisit(packName: string, calls: { elementId: string; cs: number | null; q: number | null; note: string; defect?: string | null }[], history: (LastCycle & { elementId: string })[], issues: RecordIssue[]): VisitReport {
  const p = pack(packName);
  const word = (cs: number) => p.levels[String(cs)] ?? String(cs);
  const name = (id: string) => { const n = (elementOf(p, id)?.name ?? id).split(",")[0].replace(/^Open /, "").split("/")[0]; return n[0].toUpperCase() + n.slice(1); };
  const changes: VisitChange[] = [];
  for (const c of calls) {
    if (!c.cs) continue;
    const past = history.filter((h) => h.elementId === c.elementId).sort((a, b) => a.year - b.year);
    if (!past.length) continue;
    const last = past[past.length - 1];
    // Against the last inspection first; at the same condition, a quantity up by more than a fifth also counts as worse.
    const grew = c.q !== null && last.qty > 0 && c.q > last.qty * 1.2;
    const dir = c.cs > last.cs || (c.cs === last.cs && grew) ? "WORSE" : c.cs < last.cs ? "BETTER" : "SAME";
    const path = [...past.map((h) => `${word(h.cs)} in ${h.year}`), `${word(c.cs)} today`].join(", ");
    const more = dir === "WORSE" && c.cs === last.cs ? ` More of it than in ${last.year}.` : "";
    changes.push({ elementId: c.elementId, dir, text: `${name(c.elementId)}: ${path}.${more}` });
  }
  const links: VisitLink[] = [];
  const joint = calls.find((c) => /joint/i.test(name(c.elementId)) && (c.cs ?? 0) >= 2);
  if (joint) {
    const below = calls.filter((c) => c !== joint && (c.cs ?? 0) >= 2 && /bearing|girder|beam|cap|abutment|pier|column/i.test(name(c.elementId)));
    if (below.length) links.push({ elements: [joint.elementId, ...below.map((b) => b.elementId)], text: `The ${name(joint.elementId).toLowerCase()} lets water onto the ${below.map((b) => name(b.elementId).toLowerCase()).join(" and ")} below it. Fixing the joint first slows both.` });
  }
  const RANK = { NOW: 0, SOON: 1, PLAN: 2 };
  const linked = new Set(links.flatMap((l) => l.elements));
  const repairs: VisitRepair[] = calls.filter((c) => (c.cs ?? 0) >= 2)
    .map((c) => {
      const worse = changes.some((x) => x.elementId === c.elementId && x.dir === "WORSE");
      const when: VisitRepair["when"] = (c.cs ?? 0) >= 4 ? "NOW" : (c.cs ?? 0) === 3 || worse ? "SOON" : "PLAN";
      const d = c.defect ? defectOf(p, c.defect)?.name.split(/[(,/]/)[0].trim().toLowerCase() : null;
      const action = d ? `Fix the ${d} on the ${name(c.elementId).toLowerCase()}` : `Repair the ${name(c.elementId).toLowerCase()}`;
      const why = `${word(c.cs!)} today${worse ? ", getting worse" : ""}${links.length && linked.has(c.elementId) && links[0].elements[0] === c.elementId ? ", and it is the cause of damage below" : ""}.`;
      return { elementId: c.elementId, action, why, when, cs: c.cs ?? 0, cause: links.length > 0 && links[0].elements[0] === c.elementId };
    })
    .sort((a, b) => RANK[a.when] - RANK[b.when] || Number(b.cause) - Number(a.cause) || b.cs - a.cs)
    .map(({ elementId, action, why, when }) => ({ elementId, action, why, when }));
  const worst = calls.reduce((m, c) => Math.max(m, c.cs ?? 0), 0);
  const narrative = `${calls.length} parts rated. Worst: ${worst ? word(worst) : "none"}. ${changes.filter((c) => c.dir === "WORSE").length} getting worse since the last inspection.`;
  return { changes, links, issues, repairs, narrative };
}
