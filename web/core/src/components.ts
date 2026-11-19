import { COMPONENTS, GUARD } from "./spec";
import { findPhrases, preNormalize, tokens } from "./text";
import type { GuardResult } from "./guard";
import type { Comp } from "./types";

/** Components mentioned in a note, in component-list order, plus those implied by guard spans. */
export function matchComponents(note: string, g?: GuardResult): Comp[] {
  const toks = tokens(preNormalize(note));
  const kw = COMPONENTS.keywords as Record<string, string[]>;
  const set = new Set<string>();
  for (const c of Object.keys(kw)) if (findPhrases(toks, kw[c]).length > 0) set.add(c);
  const map = COMPONENTS.guardCategoryToComponent as Record<string, string>;
  if (g) for (const s of g.spans) for (const [cat, comp] of Object.entries(map)) if (spanCategory(s.subject) === cat) set.add(comp);
  return Object.keys(kw).filter((c) => set.has(c)) as Comp[];
}

/** Category of a guard subject phrase. */
export function spanCategory(subject: string): string {
  for (const [cat, subs] of Object.entries(GUARD.subjects as Record<string, string[]>)) if (subs.includes(subject)) return cat;
  return "system";
}
