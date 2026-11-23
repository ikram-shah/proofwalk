import { EVIDENCE } from "./spec";

/** Lowercase, apply evidence preReplace pairs in order. */
export function preNormalize(s: string): string {
  let t = s.toLowerCase();
  for (const [from, to] of EVIDENCE.preReplace as [string, string][]) t = t.split(from).join(to);
  return t;
}

/** Split on [^a-z0-9']+, strip edge apostrophes, drop empties. */
export function rawTokens(s: string): string[] {
  return s.split(/[^a-z0-9']+/).map((t) => t.replace(/^'+|'+$/g, "")).filter((t) => t.length > 0);
}

export interface PhraseMatch { start: number; len: number; phrase: string }

/** All occurrences of any phrase, ordered by start, then longer first. */
export function findPhrases(toks: string[], phrases: string[]): PhraseMatch[] {
  const res: PhraseMatch[] = [];
  for (const p of phrases) {
    const pt = rawTokens(p);
    if (!pt.length) continue;
    for (let i = 0; i + pt.length <= toks.length; i++) {
      let ok = true;
      for (let j = 0; j < pt.length; j++) if (toks[i + j] !== pt[j]) { ok = false; break; }
      if (ok) res.push({ start: i, len: pt.length, phrase: p });
    }
  }
  res.sort((a, b) => a.start - b.start || b.len - a.len);
  return res;
}

/** A match is negated if one of the three tokens before it is a negator. */
export function isNegated(toks: string[], start: number): boolean {
  const neg = EVIDENCE.negators as string[];
  for (let k = 1; k <= 3; k++) if (start - k >= 0 && neg.includes(toks[start - k])) return true;
  return false;
}

/** Non-negated matches only. */
export function findPositive(toks: string[], phrases: string[]): PhraseMatch[] {
  return findPhrases(toks, phrases).filter((m) => !isNegated(toks, m.start));
}

/** Number to text, at most 4 decimals, no trailing zeros. Identical on every platform. */
export function fmt(v: number): string {
  const n = Math.round(Math.abs(v) * 10000);
  const sign = v < 0 && n > 0 ? "-" : "";
  const ip = Math.floor(n / 10000), fp = n % 10000;
  if (fp === 0) return sign + ip;
  return sign + ip + "." + String(fp).padStart(4, "0").replace(/0+$/, "");
}
export function round4(v: number): number { return Math.round(v * 10000) / 10000; }
