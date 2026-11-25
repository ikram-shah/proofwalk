import { EVIDENCE } from "./spec";
import { preNormalize, findPositive } from "./text";
import { scanNumbers, spokenToDigits, wordsOf, type Measurement } from "./scan";
import type { Detect } from "./types";

export type { Measurement } from "./scan";
export interface EvidenceParse { measurements: Measurement[]; location: string | null; tokens: string[]; breaks: number[] }

const RX = new Map<string, RegExp>();
const rx = (p: string) => { let r = RX.get(p); if (!r) { r = new RegExp(p, "g"); RX.set(p, r); } r.lastIndex = 0; return r; };

/** Lowercased note with preReplace and spoken numbers applied (the T of evidence.json). */
export function normalizeNote(note: string): string { return spokenToDigits(preNormalize(note)); }

/** Deterministic parse that runs on every keystroke (evidence.json algorithm). */
export function parseEvidence(note: string): EvidenceParse {
  const t = normalizeNote(note);
  const measurements = scanNumbers(t);
  const locs: { start: number; len: number; text: string }[] = [];
  for (const p of EVIDENCE.locations as string[]) for (const h of t.matchAll(rx(p))) locs.push({ start: h.index!, len: h[0].length, text: h[0].trim() });
  locs.sort((a, b) => a.start - b.start || b.len - a.len);
  const kept: string[] = [];
  let end = -1;
  for (const l of locs) if (l.start >= end) { if (!kept.includes(l.text)) kept.push(l.text); end = l.start + l.len; }
  const ws = wordsOf(t);
  const breaks: number[] = [];
  ws.forEach((w, i) => { if (w.brk && i > 0) breaks.push(i); });
  return { measurements, location: kept.length ? kept.join(", ") : null, tokens: ws.map((w) => w.w), breaks };
}

export function maxOf(ms: Measurement[], kind: string): number | null {
  let best: number | null = null;
  for (const m of ms) if (m.kind === kind && (best === null || m.value > best)) best = m.value;
  return best;
}

export interface DetectContext { defectFound: boolean; attachments: string[] }

/** Is this checklist item present in the note (or attachments)? */
export function detectItem(d: Detect, ev: EvidenceParse, ctx: DetectContext): boolean {
  let hit = false;
  if (d.defect && ctx.defectFound) hit = true;
  if (d.location && ev.location) hit = true;
  if (d.measure && ev.measurements.some((m) => d.measure!.includes(m.kind))) hit = true;
  if (d.any && findPositive(ev.tokens, d.any, ev.breaks).length > 0) hit = true;
  if (d.attachment && ctx.attachments.includes(d.attachment)) hit = true;
  if (hit && d.requireAny) hit = findPositive(ev.tokens, d.requireAny, ev.breaks).length > 0 || (!!d.requireAttachment && ctx.attachments.includes(d.requireAttachment));
  return hit;
}
