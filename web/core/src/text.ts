import { GUARD } from "./spec";

/** Lowercase, apply guard preReplace pairs, return the string. */
export function preNormalize(s: string): string {
  let t = s.toLowerCase();
  for (const [from, to] of GUARD.preReplace as [string, string][]) t = t.split(from).join(to);
  return t;
}

/** Split on [^a-z0-9']+, strip edge apostrophes, drop empties. No token map. */
export function rawTokens(s: string): string[] {
  return s.split(/[^a-z0-9']+/).map((t) => t.replace(/^'+|'+$/g, "")).filter((t) => t.length > 0);
}

/** rawTokens plus the guard token map (expansions split on spaces). */
export function tokens(s: string): string[] {
  const map = GUARD.tokenMap as Record<string, string>;
  const out: string[] = [];
  for (const t of rawTokens(s)) {
    const m = Object.prototype.hasOwnProperty.call(map, t) ? map[t] : undefined;
    if (m !== undefined) out.push(...m.split(" "));
    else out.push(t);
  }
  return out;
}

export interface PhraseMatch { start: number; len: number; phrase: string }

/** All occurrences of any phrase, ordered by start, then longer first. */
export function findPhrases(toks: string[], phrases: string[]): PhraseMatch[] {
  const res: PhraseMatch[] = [];
  for (const p of phrases) {
    const pt = p.split(" ");
    for (let i = 0; i + pt.length <= toks.length; i++) {
      let ok = true;
      for (let j = 0; j < pt.length; j++) if (toks[i + j] !== pt[j]) { ok = false; break; }
      if (ok) res.push({ start: i, len: pt.length, phrase: p });
    }
  }
  res.sort((a, b) => a.start - b.start || b.len - a.len);
  return res;
}

/** Split a pre-normalized string into sentences on any of the given characters. */
export function splitSentences(s: string, chars: string): string[] {
  const out: string[] = [];
  let cur = "";
  for (const ch of s) {
    if (chars.includes(ch)) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out;
}
