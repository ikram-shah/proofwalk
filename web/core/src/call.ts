import { MOCK, pack, defectOf, levelName } from "./spec";
import { parseEvidence, maxOf, detectItem, type EvidenceParse, type Measurement } from "./evidence";
import { findPositive, findNegated, findPhrases, fmt, round4 } from "./text";
import { confidence, type ConfidenceResult } from "./confidence";
import { UNITS, type Card } from "./card";
import { EVIDENCE } from "./spec";
import type { Defect, ModelCall, RulePack } from "./types";

export interface DefectHit { id: string; hits: number; first: number }
export interface Floor { cs: number; why: string }

/** Code defect match among the given defects: most non-negated keyword hits, then earliest, then card order. */
export function matchDefects(p: RulePack, ids: string[], tokens: string[], breaks: number[] = []): DefectHit[] {
  const out: (DefectHit & { order: number })[] = [];
  ids.forEach((id, order) => {
    const d = defectOf(p, id);
    if (!d) return;
    const ms = findPositive(tokens, d.keywords, breaks);
    if (ms.length) out.push({ id, hits: ms.length, first: ms[0].start, order });
  });
  out.sort((a, b) => b.hits - a.hits || a.first - b.first || a.order - b.order);
  return out.map(({ id, hits, first }) => ({ id, hits, first }));
}

export interface MeasuredFloor extends Floor { complete: boolean; edge: boolean }

/**
 * CS from the card's measurement bands for one defect (largest value per kind). Only numbers that belong to this
 * defect count (near: the closest defect word, or no defect word at all). An unlabelled inch size counts as a crack
 * width when it is 0.5 in or less, and as a spall diameter. complete = every band kind of the defect has a clean,
 * labelled reading (no assumed unit, no earlier reading, no comparator), so the bands alone settle the state.
 */
export function measuredCs(p: RulePack, d: Defect, ms: Measurement[], near: (m: Measurement) => boolean = () => true, nearIds?: (m: Measurement) => string[]): MeasuredFloor | null {
  let best: MeasuredFloor | null = null;
  let complete = d.measure.length > 0, edge = false;
  for (const m of d.measure) {
    let v: number | null = null, flag = "", clean = false;
    for (const x of ms) {
      if (!near(x) || x.flag.includes("earlier reading")) continue; // an earlier reading never sets today's state
      let ok = x.kind === m.kind;
      if (!ok && x.kind === "width" && m.kind === "diameter" && !d.measure.some((k) => k.kind === "width")) ok = true; // "spall 8 in wide"
      if (!ok && x.kind === "size" && m.kind === "width" && x.value <= 0.5) ok = true;
      if (!ok && x.kind === "size" && m.kind === "diameter") ok = true;
      if (!ok) continue;
      // An unlabelled size right by this defect's own word, with its unit given, is as good as labelled.
      const byWord = x.kind === "size" && (nearIds?.(x) ?? []).includes(d.id);
      const f = x.kind === "size" && !byWord ? (x.flag ? x.flag + ", " : "") + "size read as " + m.kind : x.flag;
      if (!f) clean = true;
      if (v === null || x.value > v) { v = x.value; flag = f; }
    }
    if (v === null) { complete = false; continue; }
    if (!clean) complete = false;
    let cs = m.bands[m.bands.length - 1].cs;
    for (const b of m.bands) {
      if (b.below !== undefined && v < b.below) { cs = b.cs; break; }
      if (b.atMost !== undefined && v <= b.atMost) { cs = b.cs; break; }
    }
    const why = `${m.kind} ${fmt(v)}${UNITS[m.kind] === "%" ? "%" : " " + (UNITS[m.kind] ?? "")}${flag ? " (" + flag + ")" : ""} → ${levelName(p, cs)}`;
    if (!best || cs > best.cs) best = { cs, why, complete: false, edge: false };
    for (const b of m.bands) { const e = b.below ?? b.atMost; if (e !== undefined && Math.abs(v - e) <= 0.1 * e + 1e-9) edge = true; }
  }
  if (best) { best.complete = complete; best.edge = edge; }
  return best;
}

/** Severity-word floor: highest non-negated cue of the defect and the pack. */
export function cueCs(p: RulePack, d: Defect | null, tokens: string[], breaks: number[] = []): Floor | null {
  let best: Floor | null = null;
  for (const c of [...(d ? d.cues : []), ...p.cues]) {
    if (findPositive(tokens, [c.phrase], breaks).length && (!best || c.cs > best.cs)) best = { cs: c.cs, why: `"${c.phrase}" → ${levelName(p, c.cs)}` };
  }
  return best;
}

export interface ChecklistItem { id: number; key: string; label: string; present: boolean; reason: "always" | "cs" | "change" | "model" }
export interface Change { status: "NEW" | "SAME" | "UP" | "DOWN"; fromCs: number | null; year: number | null; text: string }
export interface CallResult {
  defect: string | null; defectName: string | null; cs: number | null; csLabel: string | null; q: number | null; qSource: "note" | "model" | "card" | null; unit: string;
  modelCs: number | null; measured: Floor | null; cue: Floor | null; raised: boolean; lowered: boolean; reasons: string[];
  location: string | null; measurements: Measurement[];
  checklist: ChecklistItem[]; primary: number | null; change: Change; critical: boolean; confidence: ConfidenceResult; ask: string | null;
}

const QTY_KIND: Record<string, string> = { sf: "area", ft: "length", each: "count" };
export const NO_DEFECT_ASK = "I didn't catch a defect. What did you see?";
export const ANYTHING_ELSE_ASK = "Anything else on this part, or is it all clear?";

/** Card defects each number belongs to: the closest positive defect word (before it within 12 words, or after within 4). [] = no defect word near. */
function nearOf(p: RulePack, ids: string[], ev: EvidenceParse, br: number[]): Map<Measurement, string[]> {
  const hits: { id: string; at: number }[] = [];
  for (const id of ids) { const d = defectOf(p, id); if (d) for (const m of findPositive(ev.tokens, d.keywords, br)) hits.push({ id, at: m.start }); }
  const out = new Map<Measurement, string[]>();
  for (const x of ev.measurements) {
    let best = Infinity; let set: string[] = [];
    for (const h of hits) {
      const dist = h.at <= x.tok ? x.tok - h.at : h.at - x.tok <= 4 ? (h.at - x.tok) * 3 : Infinity;
      if (dist > 12) continue;
      if (dist < best) { best = dist; set = [h.id]; } else if (dist === best && !set.includes(h.id)) set.push(h.id);
    }
    out.set(x, set);
  }
  return out;
}

/** Is the text (model's loc or v) in the note? Case and spacing ignored; numbers must match whole. */
export function inNote(note: string, text: string | undefined): boolean {
  if (!text) return false;
  const n = (s: string) => " " + s.toLowerCase().replace(/\s+/g, " ").trim() + " ";
  const a = n(note), b = n(text).trim();
  if (!b || b.length > 80) return false;
  const i = a.indexOf(b);
  if (i < 0) return false;
  return !/[0-9.]/.test(a[i - 1] ?? "") || !/^[0-9.]/.test(b) ? !/[0-9]/.test(a[i + b.length] ?? "") || !/[0-9]$/.test(b) : false;
}

/**
 * One element call from a note. Pure and deterministic: the model output (if any) is an input.
 * The model picks the defect and state. Code then checks it against what the note says:
 * floors from measured numbers and severity words for every defect the note names (the model can raise a call,
 * never lower it); a complete, labelled measurement settles a band-rated defect (code may lower the model to it, as CHECK);
 * "?" or an unsupported "0" from the model gives no rating and asks what the inspector saw.
 */
export function callElement(card: Card, note: string, model: ModelCall | null, attachments: string[] = [], ev: EvidenceParse = parseEvidence(note)): CallResult {
  const p = pack(card.pack);
  const cardIds = card.defects.map((d) => d.id);
  // A negator reaches one defect word: in "no cracks no spalls delam", delam is not ruled out ("no rust or section loss" still is).
  const br = [...ev.breaks];
  for (const x of p.defects) for (const m of findPhrases(ev.tokens, x.keywords)) {
    const after = m.start + m.len;
    if (after < ev.tokens.length && !["or", "nor"].includes(ev.tokens[after]) && !br.includes(after)) br.push(after);
  }
  const modelDefect = model && cardIds.includes(model.d) ? model.d : null;
  const hits = matchDefects(p, cardIds, ev.tokens, br);
  const near = nearOf(p, cardIds, ev, br);
  const floorOf = (id: string) => {
    const d = defectOf(p, id)!;
    const measured = measuredCs(p, d, ev.measurements, (x) => { const s = near.get(x) ?? []; return s.length === 0 || s.includes(id); }, (x) => near.get(x) ?? []);
    const cue = cueCs(p, d, ev.tokens, br);
    return { d, measured, cue, cs: Math.max(measured?.cs ?? 0, cue?.cs ?? 0) };
  };
  // Defects the note names: positive keyword or severity word, plus the model's.
  const mentioned: string[] = hits.map((h) => h.id);
  for (const id of cardIds) { const d = defectOf(p, id); if (d && !mentioned.includes(id) && findPositive(ev.tokens, d.cues.map((c) => c.phrase), br).length) mentioned.push(id); }
  if (modelDefect && !mentioned.includes(modelDefect)) mentioned.push(modelDefect);
  const reasons: string[] = [];
  const warn: string[] = [];

  // The base defect: the model's, else the code's best keyword match.
  let defectId = modelDefect ?? hits[0]?.id ?? mentioned[0] ?? null;
  let f = defectId ? floorOf(defectId) : null;
  // A worse defect the note also names wins (one call per element: the worst defect sets it).
  for (const id of mentioned) {
    if (id === defectId) continue;
    const o = floorOf(id);
    const base = f ? Math.max(f.cs, model && defectId === modelDefect ? model.cs : 0) : 0;
    if (o.cs > base) { if (f) warn.push(`${o.d.name} → ${levelName(p, o.cs)} is worse than ${f.d.name}`); defectId = id; f = o; }
  }
  const d = f?.d ?? null;
  const measured = f?.measured ?? null;
  const packCue = cueCs(p, null, ev.tokens, br);
  const cue = f?.cue ?? packCue;
  const floor = Math.max(measured?.cs ?? 0, cue?.cs ?? 0) || null;

  // Clear element / no defect / unreadable.
  const SC = (EVIDENCE as unknown as { scan: { kindAfter: Record<string, string>; kindBefore: Record<string, string>; plain: string[]; noLower: string[]; sameAsLast: string[]; worseWords: string[]; noAccess: string[] } }).scan;
  const clearHit = findPositive(ev.tokens, p.clearPhrases.filter((c) => c !== "no change"), br)[0] ?? null;
  const noChange = findPhrases(ev.tokens, SC.sameAsLast).length > 0 && findPositive(ev.tokens, SC.worseWords, br).length === 0;
  const noAccess = findPhrases(ev.tokens, SC.noAccess).length > 0;
  const negated = cardIds.filter((id) => { const x = defectOf(p, id); return !!x && findNegated(ev.tokens, x.keywords, br).length > 0; });
  const anyPositive = p.defects.some((x) => findPositive(ev.tokens, x.keywords, br).length > 0);
  const anyReading = ev.measurements.some((x) => ["width", "depth", "diameter", "size", "pct"].includes(x.kind));
  const severe = findPositive(ev.tokens, SC.noLower, br).length > 0;
  // A clear needs a "no defects" phrase, or two or more card defects ruled out with nothing else named, measured or severe.
  const ruledOut = negated.length >= Math.min(2, cardIds.length) && !anyPositive && !anyReading && !severe;
  const supportsClear = !d && !floor && !noAccess && (!!clearHit || ruledOut);
  const modelSaysNone = !!model && (model.d === "0" || model.d === "?");
  const clear = supportsClear && (!model || (model.d !== "?" && model.cs === 1));
  const last = card.last;
  const sameAsLast = noChange && !!last && !noAccess && !ev.measurements.some((x) => ["width", "depth", "diameter", "size", "pct"].includes(x.kind) && !x.flag.includes("earlier reading"));
  let cs: number | null;
  let lowered = false;
  if (clear) cs = 1;
  else if (!d) {
    if (sameAsLast) { cs = last!.cs; warn.push(`"no change" → ${levelName(p, cs)} as in ${last!.year}`); }
    else cs = cue?.cs ?? null;
  }
  else if (model && modelDefect === d.id) {
    cs = Math.max(model.cs, floor ?? 0);
    // A complete, labelled reading settles a band-rated defect, but only CS3 → CS2: never a CS4, never below any
    // floor in the note, never near a band edge, never with a hedge or a severity word the rules don't list.
    const allFloors = Math.max(0, ...mentioned.map((id) => floorOf(id).cs), packCue?.cs ?? 0);
    // Only a plain measurement note may be lowered: every word is a number, unit, defect word, location or a listed plain word.
    const kindWords = (m: Record<string, string>) => Object.keys(m).filter((k) => m[k] !== "other");
    const known = new Set<string>([...SC.plain, ...kindWords(SC.kindAfter), ...kindWords(SC.kindBefore), ...(ev.location ?? "").split(/[^a-z0-9']+/), ...d.keywords.flatMap((k) => k.split(" "))]);
    const plainOnly = ev.tokens.every((w) => /^\d/.test(w) || known.has(w));
    // A crack width given in millimetres ("0.2 mm", "w=0.2mm"): models read the number as inches and rate it too high,
    // so code's converted reading settles it, at most from Poor, never below another floor in the note.
    const metricAt = (tok: number) => {
      let j = tok;
      while (j < ev.tokens.length && j < tok + 3 && /^\d/.test(ev.tokens[j])) { if (/\dmm$/.test(ev.tokens[j])) return true; j++; }
      return /^(mm|millimet)/.test(ev.tokens[j] ?? "");
    };
    const metricWidth = d.measure.some((m) => m.kind === "width") && ev.measurements.some((x) => x.kind === "width" && !x.flag && metricAt(x.tok));
    if (measured?.complete && !measured.edge && metricWidth && model.cs <= 3 && model.cs > measured.cs && allFloors <= measured.cs && !severe && !noChange) {
      cs = measured.cs; lowered = true;
      warn.push(`model said ${levelName(p, model.cs)}, the width in mm, ${measured.why.split(" → ")[0]}, says ${levelName(p, cs)}`);
    }
    else if (measured?.complete && !measured.edge && model.cs === 3 && measured.cs <= 2 && allFloors <= 2 && !severe && !noChange && plainOnly) {
      cs = 2; lowered = true;
      warn.push(`model said ${levelName(p, model.cs)}, the measured ${measured.why.split(" → ")[0]} says ${levelName(p, cs)}`);
    }
  }
  else if (model && model.d !== d.id && !modelSaysNone && modelDefect) cs = Math.max(floor ?? 0, model.cs);
  else cs = floor ?? MOCK.defaultCs;
  if (model && modelSaysNone && d) warn.push(`model found no defect, the note names ${d.name}`);
  // "Crack, no change" on a repeat visit keeps last cycle's state for the same defect.
  if (d && sameAsLast && cs !== null && cs < last!.cs && (last!.defect === null || last!.defect === d.id)) { cs = last!.cs; warn.push(`"no change" → ${levelName(p, cs)} as in ${last!.year}`); }
  for (const x of ev.measurements) if (x.flag.includes("earlier reading")) reasons.push(`earlier reading ${fmt(x.value)} not used for today's state`);
  const raised = !!model && cs !== null && cs > model.cs && !modelSaysNone;

  if (model) reasons.push(model.d === "?" ? "model could not read the note" : model.d === "0" ? `model → no defect` : `model → ${levelName(p, model.cs)}`);
  if (measured) reasons.push(measured.why);
  if (cue) reasons.push(cue.why);
  if (clear) reasons.push(clearHit ? `"${clearHit.phrase}" → ${levelName(p, 1)} (whole element)` : `defects ruled out in the note → ${levelName(p, 1)} (whole element)`);
  // Ruled-out severity words are shown, not silently dropped (they do not change the label).
  if (d) for (const c of d.cues) if (c.cs > (cs ?? 0) && findNegated(ev.tokens, [c.phrase], br).length) reasons.push(`"${c.phrase}" is ruled out in the note`);
  for (const c of p.cues) if (findNegated(ev.tokens, [c.phrase], br).length) reasons.push(`"${c.phrase}" is ruled out in the note`);
  // CS1 from defects ruled out, with no "no defects" phrase: suggested, but the inspector checks it.
  if (clear && !clearHit) warn.push("only some defects are ruled out");
  if (!model && d && floor === null) reasons.push(`no measurement or severity word → default ${levelName(p, cs!)}`);
  reasons.push(...warn);
  const ask = !d && cs === null ? (negated.length ? ANYTHING_ELSE_ASK : NO_DEFECT_ASK) : null;
  // The model's location words count only when they are in the note.
  if (!ev.location && model?.loc && inNote(note, model.loc)) ev = { ...ev, location: model.loc.trim() };
  if (model?.v && inNote(note, model.v)) reasons.push(`model read "${model.v.trim()}"`);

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
  // A size the code read as this defect's measurement counts for its checklist item too.
  if (d) ev = { ...ev, measurements: ev.measurements.map((x) => {
    if (x.kind !== "size") return x;
    const s = near.get(x) ?? [];
    if (s.length && !s.includes(d.id)) return x;
    if (d.measure.some((m) => m.kind === "width") && x.value <= 0.5) return { ...x, kind: "width" };
    if (d.measure.some((m) => m.kind === "diameter")) return { ...x, kind: "diameter" };
    return x;
  }) };
  const checklist: ChecklistItem[] = p.evidence.filter((e) => reasonOf.has(e.id)).map((e) => ({ id: e.id, key: e.key, label: e.label, present: detectItem(e.detect, ev, ctx), reason: reasonOf.get(e.id)! }));
  const missing = (id: number) => checklist.some((c) => c.id === id && !c.present);
  // No defect yet: naming it comes first. Otherwise the pack's priority order.
  const primary = !d && missing(p.always[0]) ? p.always[0] : p.priority.find(missing) ?? null;

  // Change since last cycle.
  let change: Change;
  if (!last) change = { status: "NEW", fromCs: null, year: null, text: "No call on record from last cycle." };
  else if (cs === null || cs === last.cs) change = { status: "SAME", fromCs: last.cs, year: last.year, text: `Same as ${last.year} (${levelName(p, last.cs)}).` };
  else change = { status: cs > last.cs ? "UP" : "DOWN", fromCs: last.cs, year: last.year, text: `Changed since ${last.year}: was ${levelName(p, last.cs)}.` };

  const critical = cs === 4 || findPositive(ev.tokens, p.criticalCues, br).length > 0 || (card.element.fractureCritical && (cs ?? 0) >= 3);
  const conf = confidence({
    schemaValid: !!model && !model.cut, defectOnCard: (!!modelDefect && modelDefect === d?.id) || (clear && !!model && model.d === "0"), evidenceComplete: checklist.every((c) => c.present), note,
    thresholdAgrees: !!model && !raised && !lowered && warn.length === 0 && (measured === null || model.cs === measured.cs), cs, critical,
  });
  return {
    defect: d?.id ?? null, defectName: d?.name ?? null, cs, csLabel: cs === null ? null : levelName(p, cs), q, qSource, unit,
    modelCs: model?.cs ?? null, measured: measured ? { cs: measured.cs, why: measured.why } : null, cue, raised, lowered, reasons, location: ev.location, measurements: ev.measurements,
    checklist, primary, change, critical, confidence: conf, ask,
  };
}

/** The one line that says code moved the model's rating (same words as the iPhone's codeChange). Null when the model's
 *  rating stood. `word` turns a level into the pack's word; `plain` turns rule text into plain words. */
export function codeChangeLine(r: Pick<CallResult, "modelCs" | "cs" | "raised" | "lowered" | "measured" | "cue">,
  word: (cs: number) => string, plain: (s: string) => string = (s) => s): string | null {
  if (r.modelCs == null || r.cs == null || r.modelCs === r.cs || !(r.raised || r.lowered)) return null;
  const why = (r.measured?.why ?? r.cue?.why ?? "").split(" → ")[0];
  const because = why ? ` · ${plain(why)}` : "";
  return r.raised ? `Model said ${word(r.modelCs)}; raised to ${word(r.cs)} by code${because}`
                  : `Model said ${word(r.modelCs)}; the measurement says ${word(r.cs)}${because}. Check it.`;
}

/**
 * The quantity chip after a rating ("40 sf"), or null when it should not show. A quantity the model gave while the note's own
 * quantity is still missing is not shown: "span 2" or "pier 3" is a label, not 2 sf. Same rule on the iPhone (Call.swift).
 */
export function quantityChip(r: Pick<CallResult, "q" | "qSource" | "unit" | "checklist">, note: string): string | null {
  if (r.q === null) return null;
  if (r.qSource === "model") {
    if (r.checklist.some((c) => c.key === "quantity" && !c.present)) return null;
    const n = String(r.q).replace(".", "\\.");
    if (new RegExp(`\\b(?:span|spans|pier|piers|bent|abutment|girder|beam|stringer|joint|bay|lane|panel|line|column|unit|no\\.?|number|#)\\s*${n}\\b`, "i").test(note)) return null;
  }
  return `${fmt(r.q)} ${r.unit}`;
}
