import { MOCK, pack, defectOf, levelName } from "./spec";
import { parseEvidence, maxOf, detectItem, type EvidenceParse, type Measurement } from "./evidence";
import { findPositive, fmt, round4 } from "./text";
import { confidence, type ConfidenceResult } from "./confidence";
import { UNITS, type Card } from "./card";
import type { Defect, ModelCall, RulePack } from "./types";

export interface DefectHit { id: string; hits: number; first: number }
export interface Floor { cs: number; why: string }

/** Code defect match among the given defects: most non-negated keyword hits, then earliest, then card order. */
export function matchDefects(p: RulePack, ids: string[], tokens: string[]): DefectHit[] {
  const out: (DefectHit & { order: number })[] = [];
  ids.forEach((id, order) => {
    const d = defectOf(p, id);
    if (!d) return;
    const ms = findPositive(tokens, d.keywords);
    if (ms.length) out.push({ id, hits: ms.length, first: ms[0].start, order });
  });
  out.sort((a, b) => b.hits - a.hits || a.first - b.first || a.order - b.order);
  return out.map(({ id, hits, first }) => ({ id, hits, first }));
}

/** CS from the card's measurement bands when the note gives a measurement (largest value per kind). */
export function measuredCs(p: RulePack, d: Defect, ms: Measurement[]): Floor | null {
  let best: Floor | null = null;
  for (const m of d.measure) {
    const v = maxOf(ms, m.kind);
    if (v === null) continue;
    let cs = m.bands[m.bands.length - 1].cs;
    for (const b of m.bands) {
      if (b.below !== undefined && v < b.below) { cs = b.cs; break; }
      if (b.atMost !== undefined && v <= b.atMost) { cs = b.cs; break; }
    }
    if (!best || cs > best.cs) best = { cs, why: `${m.kind} ${fmt(v)}${UNITS[m.kind] === "%" ? "%" : " " + (UNITS[m.kind] ?? "")} → ${levelName(p, cs)}` };
  }
  return best;
}

/** Severity-word floor: highest non-negated cue of the defect and the pack. */
export function cueCs(p: RulePack, d: Defect | null, tokens: string[]): Floor | null {
  let best: Floor | null = null;
  for (const c of [...(d ? d.cues : []), ...p.cues]) {
    if (findPositive(tokens, [c.phrase]).length && (!best || c.cs > best.cs)) best = { cs: c.cs, why: `"${c.phrase}" → ${levelName(p, c.cs)}` };
  }
  return best;
}

export interface ChecklistItem { id: number; key: string; label: string; present: boolean; reason: "always" | "cs" | "change" | "model" }
export interface Change { status: "NEW" | "SAME" | "UP" | "DOWN"; fromCs: number | null; year: number | null; text: string }
export interface CallResult {
  defect: string | null; defectName: string | null; cs: number | null; csLabel: string | null; q: number | null; qSource: "note" | "model" | "card" | null; unit: string;
  modelCs: number | null; measured: Floor | null; cue: Floor | null; raised: boolean; reasons: string[];
  location: string | null; measurements: Measurement[];
  checklist: ChecklistItem[]; primary: number | null; change: Change; critical: boolean; confidence: ConfidenceResult;
}

const QTY_KIND: Record<string, string> = { sf: "area", ft: "length", each: "count" };

/**
 * One element call from a note. Pure and deterministic: the model output (if any) is an input.
 * Final CS = max(model CS, measured CS, cue floor): the model can raise a call, never lower it.
 */
export function callElement(card: Card, note: string, model: ModelCall | null, attachments: string[] = [], ev: EvidenceParse = parseEvidence(note)): CallResult {
  const p = pack(card.pack);
  const cardIds = card.defects.map((d) => d.id);
  const modelDefect = model && cardIds.includes(model.d) ? model.d : null;
  const code = matchDefects(p, cardIds, ev.tokens)[0]?.id ?? null;
  const defectId = modelDefect ?? code;
  const d = defectId ? defectOf(p, defectId)! : null;
  const measured = d ? measuredCs(p, d, ev.measurements) : null;
  const cue = cueCs(p, d, ev.tokens);
  const floor = Math.max(measured?.cs ?? 0, cue?.cs ?? 0) || null;

  // "No defects" on an element with no defect named (and no model CS above 1): CS1, all of the element's quantity.
  const clear = !d && !cue && (!model || model.cs === 1) && findPositive(ev.tokens, p.clearPhrases).length > 0;
  let cs: number | null;
  if (clear) cs = 1;
  else if (!d) cs = cue?.cs ?? null;
  else if (model) cs = Math.max(model.cs, floor ?? 0);
  else cs = floor ?? MOCK.defaultCs;
  const raised = !!model && cs !== null && cs > model.cs;

  const reasons: string[] = [];
  if (model) reasons.push(`model → ${levelName(p, model.cs)}`);
  if (measured) reasons.push(measured.why);
  if (cue) reasons.push(cue.why);
  if (clear) reasons.push(`"${findPositive(ev.tokens, p.clearPhrases)[0].phrase}" → ${levelName(p, 1)} (whole element)`);
  if (!model && d && floor === null) reasons.push(`no measurement or severity word → default ${levelName(p, cs!)}`);

  // Quantity: a number in the note beats the model's.
  const unit = card.element.unit;
  const qm = ev.measurements.find((m) => m.kind === QTY_KIND[unit]);
  const pct = d && !d.measure.some((m) => m.kind === "pct") ? ev.measurements.find((m) => m.kind === "pct") : undefined;
  let q: number | null = null, qSource: CallResult["qSource"] = null;
  if (qm) { q = qm.value; qSource = "note"; }
  else if (pct && card.element.totalQty > 0) { q = round4((card.element.totalQty * pct.value) / 100); qSource = "note"; }
  else if (model && model.q !== null) { q = model.q; qSource = "model"; }
  else if (clear) { q = card.element.totalQty; qSource = "card"; }

  // Checklist: evidence the call depends on.
  const reasonOf = new Map<number, ChecklistItem["reason"]>();
  const add = (ids: number[], r: ChecklistItem["reason"]) => { for (const id of ids) if (!reasonOf.has(id)) reasonOf.set(id, r); };
  if (clear) { /* nothing to prove for a clear element */ }
  else if (!d || cs === null) add(p.always, "always");
  else {
    add(cs >= 2 ? p.always : [p.always[0]], "always");
    add(d.evidence[String(cs)] ?? [], "cs");
    if (card.last && cs > card.last.cs) add(p.changeEvidence, "change");
  }
  if (model) add(model.m.filter((id) => p.evidence.some((e) => e.id === id)), "model");
  const ctx = { defectFound: !!d, attachments };
  const checklist: ChecklistItem[] = p.evidence.filter((e) => reasonOf.has(e.id)).map((e) => ({ id: e.id, key: e.key, label: e.label, present: detectItem(e.detect, ev, ctx), reason: reasonOf.get(e.id)! }));
  const missing = (id: number) => checklist.some((c) => c.id === id && !c.present);
  // No defect yet: naming it comes first. Otherwise the pack's priority order.
  const primary = !d && missing(p.always[0]) ? p.always[0] : p.priority.find(missing) ?? null;

  // Change since last cycle.
  let change: Change;
  const last = card.last;
  if (!last) change = { status: "NEW", fromCs: null, year: null, text: "No call on record from last cycle." };
  else if (cs === null || cs === last.cs) change = { status: "SAME", fromCs: last.cs, year: last.year, text: `Same as ${last.year} (${levelName(p, last.cs)}).` };
  else change = { status: cs > last.cs ? "UP" : "DOWN", fromCs: last.cs, year: last.year, text: `Changed since ${last.year}: was ${levelName(p, last.cs)}.` };

  const critical = cs === 4 || findPositive(ev.tokens, p.criticalCues).length > 0 || (card.element.fractureCritical && (cs ?? 0) >= 3);
  const conf = confidence({
    schemaValid: !!model, defectOnCard: !!modelDefect || (clear && !!model && model.d === "0"), evidenceComplete: checklist.every((c) => c.present), note,
    thresholdAgrees: !!model && !raised && (measured === null || model.cs === measured.cs), cs, critical,
  });
  return {
    defect: d?.id ?? null, defectName: d?.name ?? null, cs, csLabel: cs === null ? null : levelName(p, cs), q, qSource, unit,
    modelCs: model?.cs ?? null, measured, cue, raised, reasons, location: ev.location, measurements: ev.measurements,
    checklist, primary, change, critical, confidence: conf,
  };
}
