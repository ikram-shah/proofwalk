import { EVIDENCE } from "./spec";
import { preNormalize, rawTokens, findPositive, round4 } from "./text";
import type { Detect } from "./types";

export interface Measurement { kind: string; value: number }
export interface EvidenceParse { measurements: Measurement[]; location: string | null; tokens: string[] }

const RX = new Map<string, RegExp>();
const rx = (p: string) => { let r = RX.get(p); if (!r) { r = new RegExp(p, "g"); RX.set(p, r); } r.lastIndex = 0; return r; };

/** Deterministic parse that runs on every keystroke (evidence.json algorithm). */
export function parseEvidence(note: string): EvidenceParse {
  const norm = preNormalize(note);
  let t = norm;
  const measurements: Measurement[] = [];
  for (const m of EVIDENCE.measures as { kind: string; factor: number; patterns: string[] }[]) {
    for (const p of m.patterns) {
      const hits = [...t.matchAll(rx(p))];
      for (const h of hits) measurements.push({ kind: m.kind, value: round4(parseFloat(h[1]) * m.factor) });
      for (const h of hits) { const s = h.index!; t = t.slice(0, s) + " ".repeat(h[0].length) + t.slice(s + h[0].length); }
    }
  }
  const locs: { start: number; len: number; text: string }[] = [];
  for (const p of EVIDENCE.locations as string[]) for (const h of t.matchAll(rx(p))) locs.push({ start: h.index!, len: h[0].length, text: h[0].trim() });
  locs.sort((a, b) => a.start - b.start || b.len - a.len);
  const kept: string[] = [];
  let end = -1;
  for (const l of locs) if (l.start >= end) { if (!kept.includes(l.text)) kept.push(l.text); end = l.start + l.len; }
  return { measurements, location: kept.length ? kept.join(", ") : null, tokens: rawTokens(norm) };
}

export function maxOf(ms: Measurement[], kind: string): number | null {
  let best: number | null = null;
  for (const m of ms) if (m.kind === kind && (best === null || m.value > best)) best = m.value;
  return best;
}
export function firstOf(ms: Measurement[], kinds: string[]): Measurement | null { return ms.find((m) => kinds.includes(m.kind)) ?? null; }

export interface DetectContext { defectFound: boolean; attachments: string[] }

/** Is this checklist item present in the note (or attachments)? */
export function detectItem(d: Detect, ev: EvidenceParse, ctx: DetectContext): boolean {
  let hit = false;
  if (d.defect && ctx.defectFound) hit = true;
  if (d.location && ev.location) hit = true;
  if (d.measure && ev.measurements.some((m) => d.measure!.includes(m.kind))) hit = true;
  if (d.any && findPositive(ev.tokens, d.any).length > 0) hit = true;
  if (d.attachment && ctx.attachments.includes(d.attachment)) hit = true;
  if (hit && d.requireAny) hit = findPositive(ev.tokens, d.requireAny).length > 0 || (!!d.requireAttachment && ctx.attachments.includes(d.requireAttachment));
  return hit;
}
