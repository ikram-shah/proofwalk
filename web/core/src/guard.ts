import { GUARD } from "./spec";
import type { GuardState } from "./types";
import { findPhrases, preNormalize, splitSentences, tokens, type PhraseMatch } from "./text";

export interface GuardSpan { sentence: number; state: GuardState; subject: string; trigger: string; qualifier: string | null }
export interface GuardResult { state: GuardState; spans: GuardSpan[] }

type Cat = "valve" | "pump" | "system" | "supervisory" | "exception";
const SEV = GUARD.severity as Record<GuardState, number>;

export const EXC = "<exc>";
/** Exceptions become a placeholder subject (bind) and are deleted for qualifier matching (plain). */
function removeExceptions(toks: string[]): { bind: string[]; plain: string[] } {
  let bind = toks.slice();
  let plain = toks.slice();
  for (;;) {
    const m = findPhrases(bind, GUARD.exceptions);
    if (m.length === 0) break;
    bind = bind.slice(0, m[0].start).concat([EXC], bind.slice(m[0].start + m[0].len));
  }
  for (;;) {
    const m = findPhrases(plain, GUARD.exceptions);
    if (m.length === 0) break;
    plain = plain.slice(0, m[0].start).concat(plain.slice(m[0].start + m[0].len));
  }
  return { bind, plain };
}

function isNegated(toks: string[], i: number): boolean {
  const neg = GUARD.negators;
  if (i >= 1 && neg.includes(toks[i - 1])) return true;
  if (i >= 2 && GUARD.negationSkip.includes(toks[i - 1]) && neg.includes(toks[i - 2])) return true;
  if (i >= 2 && toks[i - 2] === "no" && toks[i - 1] === "longer") return true;
  return false;
}

function firstNonNegated(toks: string[], matches: PhraseMatch[]): PhraseMatch | undefined {
  return matches.find((m) => !isNegated(toks, m.start));
}

function nearestSubject(subs: { m: PhraseMatch; cat: Cat }[], st: PhraseMatch): { m: PhraseMatch; cat: Cat } {
  let best = subs[0]; let bestKey = [Infinity, 1, Infinity];
  for (const s of subs) {
    const before = s.m.start + s.m.len <= st.start;
    const after = s.m.start >= st.start + st.len;
    if (!before && !after) continue; // overlapping spans are not pairs
    const dist = before ? st.start - (s.m.start + s.m.len) : s.m.start - (st.start + st.len);
    const key = [dist, before ? 0 : 1, s.m.start];
    if (key[0] < bestKey[0] || (key[0] === bestKey[0] && (key[1] < bestKey[1] || (key[1] === bestKey[1] && key[2] < bestKey[2])))) { best = s; bestKey = key; }
  }
  return bestKey[0] === Infinity ? { m: best.m, cat: "__none__" as Cat } : best;
}

export function guardSentence(sentence: string, index: number): GuardSpan | null {
  const { bind: toks, plain } = removeExceptions(tokens(sentence));
  const cats = GUARD.categoryOrder as Cat[];
  const excSubjects = findPhrases(toks, [EXC]).map((m) => ({ m, cat: "exception" as Cat }));
  const subjects = GUARD.subjects as Record<Cat, string[]>;
  const states = GUARD.states as Record<Cat, string[]>;
  const quals = GUARD.qualifiers as Record<string, string[]>;

  const near = findPhrases(toks, GUARD.nearMiss);
  if (near.length > 0) {
    const allSubj = findPhrases(toks, cats.flatMap((c) => subjects[c]));
    if (allSubj.length > 0) {
      return { sentence: index, state: "AMBIGUOUS", subject: allSubj[0].phrase, trigger: near[0].phrase, qualifier: null };
    }
  }
  const allSubjects: { m: PhraseMatch; cat: Cat }[] = [];
  for (const c of cats) for (const m of findPhrases(toks, subjects[c])) allSubjects.push({ m, cat: c });
  if (allSubjects.length === 0) return null;
  allSubjects.push(...excSubjects);
  for (const c of cats) {
    for (const st of findPhrases(toks, states[c])) {
      if (isNegated(toks, st.start)) continue;
      const near = nearestSubject(allSubjects, st);
      if (near.cat !== c) continue;
      const q = firstNonNegated(plain, findPhrases(plain, [...quals.generic, ...(quals[c] ?? [])]));
      return { sentence: index, state: q ? "RESTORED_OR_TEST" : "ACTIVE", subject: near.m.phrase, trigger: st.phrase, qualifier: q ? q.phrase : null };
    }
  }
  return null;
}

/** Deterministic three-state impairment guard (D4). The model can never lower its result. */
export function guard(note: string): GuardResult {
  const sentences = splitSentences(preNormalize(note), GUARD.sentenceSplit);
  const spans: GuardSpan[] = [];
  sentences.forEach((s, i) => { const r = guardSentence(s, i); if (r) spans.push(r); });
  let state: GuardState = "NONE";
  for (const s of spans) if (SEV[s.state] > SEV[state]) state = s.state;
  return { state, spans };
}
