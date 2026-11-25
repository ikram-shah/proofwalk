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
  // The history lines carry "[12]" part tags (visitHistory); the inspector reads words, so a tag or "at element 300" the model echoes is dropped.
  const plain = (t: string) => t.replace(/\s*\[\d{1,4}\]\s*|\s*\b(?:(?:in|at|on|of|for)\s+)?(?:the\s+)?elements?\s+\d{1,4}\b/gi, " ")
    .replace(/\s+([.,;:])/g, "$1").replace(/\s{2,}/g, " ").trim();
  const changes = arr("changes").filter((x) => x && typeof x.elementId === "string" && typeof x.text === "string")
    .map((x) => ({ elementId: x.elementId, dir: (DIRS.includes(x.dir) ? x.dir : "SAME") as VisitChange["dir"], text: plain(x.text) }));
  const links = arr("links").filter((x) => x && Array.isArray(x.elements) && typeof x.text === "string")
    .map((x) => ({ elements: x.elements.filter((e: unknown) => typeof e === "string"), text: plain(x.text) }));
  const repairs = arr("repairs").filter((x) => x && typeof x.elementId === "string" && typeof x.action === "string")
    .map((x) => ({ elementId: x.elementId, action: plain(x.action), why: plain(str(x.why)), when: (WHEN.includes(x.when) ? x.when : "PLAN") as VisitRepair["when"] }));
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
/** Widest crack across the years when the notes give it: " Widest crack: hairline in 2022, 0.02 in in 2024, 0.06 in today." */
/** The widest crack a note gives, as shown: "hairline" or "0.02 in"; null when it gives none. */
export function crackWidth(note: string): string | null {
  if (/hairline/i.test(note)) return "hairline";
  const m = note.match(/(\d*\.\d+)\s*(?:in\b|inch|")/i)?.[1];
  return m ? `${m.replace(/^\./, "0.")} in` : null;
}
export function crackTrend(past: { year: number; note: string }[], today: string): string {
  if (!/crack/i.test(today)) return "";
  const pts = [...past.map((h) => [crackWidth(h.note), `in ${h.year}`] as const), [crackWidth(today), "today"] as const].filter((x) => x[0] !== null);
  if (pts.length < 2 || pts[pts.length - 1][1] !== "today") return "";
  return ` Widest crack: ${pts.map(([v, y]) => `${v} ${y}`).join(", ")}.`;
}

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
    changes.push({ elementId: c.elementId, dir, text: `${name(c.elementId)}: ${path}.${more}${crackTrend(past, c.note)}` });
  }
  const links: VisitLink[] = [];
  // Only a leaking joint puts water on the parts below it: leakage (2310), or no defect named and the note says it leaks.
  // A joint with debris only, or one the note calls dry, is no cause.
  const leaks = (c: { defect?: string | null; note: string }) => c.defect === "2310" || (!c.defect && /\b(leak\w*|water|wet|drip\w*|seep\w*)\b/i.test(c.note) && !/\b(no|not|without)\s+(\w+\s+)?(leak\w*|water|wet|drip\w*|seep\w*)\b/i.test(c.note));
  const joint = calls.find((c) => /joint/i.test(name(c.elementId)) && (c.cs ?? 0) >= 2 && leaks(c));
  if (joint) {
    const below = calls.filter((c) => c !== joint && (c.cs ?? 0) >= 2 && /bearing|girder|beam|cap|abutment|pier|column/i.test(name(c.elementId)));
    if (below.length) links.push({ elements: [joint.elementId, ...below.map((b) => b.elementId)], text: `The ${name(joint.elementId).toLowerCase()} lets water onto the ${below.map((b) => name(b.elementId).toLowerCase()).join(" and ")} below it. Fixing the joint first slows both.` });
  }
  const RANK = { NOW: 0, SOON: 1, PLAN: 2 };
  const own = (c: { elementId: string; cs: number | null }): VisitRepair["when"] => {
    const worse = changes.some((x) => x.elementId === c.elementId && x.dir === "WORSE");
    return (c.cs ?? 0) >= 4 ? "NOW" : (c.cs ?? 0) === 3 || worse ? "SOON" : "PLAN";
  };
  const repairs: VisitRepair[] = calls.filter((c) => (c.cs ?? 0) >= 2)
    .map((c) => {
      const worse = changes.some((x) => x.elementId === c.elementId && x.dir === "WORSE");
      const d = c.defect ? defectOf(p, c.defect)?.name.split(/[(,/]/)[0].trim().toLowerCase() : null;
      const isCause = links.length > 0 && links[0].elements[0] === c.elementId;
      // The cause of a link is fixed first, as urgently as the worst part it damages.
      const when: VisitRepair["when"] = isCause ? links[0].elements.reduce<VisitRepair["when"]>((w, id) => { const o = own(calls.find((x) => x.elementId === id)!); return RANK[o] < RANK[w] ? o : w; }, own(c)) : own(c);
      const action = isCause && /joint/i.test(name(c.elementId)) ? `Reseal the ${name(c.elementId).toLowerCase()}` : d ? `Fix the ${d} on the ${name(c.elementId).toLowerCase()}` : `Repair the ${name(c.elementId).toLowerCase()}`;
      const why = `${word(c.cs!)} today${worse ? ", getting worse" : ""}${isCause ? ", and it is the cause of damage below" : ""}.`;
      return { elementId: c.elementId, action, why, when, cs: c.cs ?? 0, cause: isCause };
    })
    // A Severe part comes before the cause of a link, even at the same urgency.
    .sort((a, b) => RANK[a.when] - RANK[b.when] || Number(b.cs >= 4) - Number(a.cs >= 4) || Number(b.cause) - Number(a.cause) || b.cs - a.cs)
    .map(({ elementId, action, why, when }) => ({ elementId, action, why, when }));
  const worst = calls.reduce((m, c) => Math.max(m, c.cs ?? 0), 0);
  const narrative = `${calls.length} parts rated. Worst: ${worst ? word(worst) : "none"}. ${changes.filter((c) => c.dir === "WORSE").length} getting worse since the last inspection.`;
  return { changes, links, issues, repairs, narrative };
}
