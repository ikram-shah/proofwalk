import { EVIDENCE } from "./spec";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Inspector shorthand ("pk rust", "exp rebar w/ SL"), whole words only. */
const SHORTHAND = ((EVIDENCE.shorthand ?? []) as [string, string][]).map(([from, to]) => [new RegExp(`(?<![a-z0-9])${esc(from)}(?![a-z0-9])`, "g"), to] as const);

/** Lowercase, apply evidence preReplace pairs in order, then the shorthand pairs as whole words. */
export function preNormalize(s: string): string {
  let t = s.toLowerCase();
  for (const [from, to] of EVIDENCE.preReplace as [string, string][]) t = t.split(from).join(to);
  for (const [re, to] of SHORTHAND) t = t.replace(re, to);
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

interface NegSpec { postNegators: string[]; negFiller: string[]; negStop: string[] }
const NS = (EVIDENCE as unknown as { scan: NegSpec }).scan;
const POST = NS.postNegators.map((p) => rawTokens(p));

/**
 * A match is negated if a negator stands before it in its clause with at most 3 non-filler words between
 * ("no visible signs of any cracking"), or a post-negator follows it within 3 words ("section loss: none found").
 * breaks = token indexes where a clause starts (punctuation, but, and, with...). A negator followed by a stop word
 * ("no change", "no access") negates nothing after it.
 */
export function isNegated(toks: string[], start: number, len: number, breaks: number[] = []): boolean {
  const neg = EVIDENCE.negators as string[];
  let content = 0;
  for (let k = breaks.includes(start) ? -1 : start - 1; k >= 0; k--) {
    const w = toks[k];
    if (neg.includes(w) || /n't$/.test(w)) { if (!NS.negStop.includes(toks[k + 1])) return true; }
    else if (!NS.negFiller.includes(w)) { content++; if (content > 3) break; }
    if (breaks.includes(k)) break;
  }
  const e = start + len;
  for (let k = e; k < Math.min(toks.length, e + 3); k++) {
    if (k > e && breaks.includes(k) && !NS.postNegators.includes(toks[k])) break;
    for (const pt of POST) if (pt.every((x, j) => toks[k + j] === x)) return true;
  }
  return false;
}

/** Non-negated matches only. */
export function findPositive(toks: string[], phrases: string[], breaks: number[] = []): PhraseMatch[] {
  return findPhrases(toks, phrases).filter((m) => !isNegated(toks, m.start, m.len, breaks));
}

/** Negated matches only (for "a severity word was ruled out" reasons). */
export function findNegated(toks: string[], phrases: string[], breaks: number[] = []): PhraseMatch[] {
  return findPhrases(toks, phrases).filter((m) => isNegated(toks, m.start, m.len, breaks));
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
