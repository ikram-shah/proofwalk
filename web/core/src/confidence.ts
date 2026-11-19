import { CONFIDENCE } from "./spec";
import { ruleById } from "./rules";
import { preNormalize, rawTokens, findPhrases } from "./text";
import type { Cls, GuardState, Label } from "./types";

export interface ConfidenceInput { schemaValid: boolean; rule: string; finalClass: Cls; guardRaised: boolean; span: string; guardState: GuardState }
export interface ConfidenceResult { checks: Record<string, boolean>; failed: number; label: Label; secondOpinion: boolean }

export function hasAmbiguity(span: string): boolean {
  const low = span.toLowerCase();
  if (CONFIDENCE.ambiguity.chars.some((c) => low.includes(c))) return true;
  const toks = rawTokens(low);
  if (findPhrases(toks, CONFIDENCE.ambiguity.words).length > 0) return true;
  return toks.some((t) => CONFIDENCE.ambiguity.prefixes.some((p) => t.startsWith(p)));
}

/** Code-computed confidence (section 7.3, D5). Never model self-report. */
export function confidence(i: ConfidenceInput): ConfidenceResult {
  const rule = ruleById(i.rule);
  const checks = {
    schemaValid: i.schemaValid,
    ruleVerified: !!rule && (rule.class === i.finalClass || i.guardRaised),
    noAmbiguity: !hasAmbiguity(i.span),
    notJurisdictionSensitive: !!rule && !rule.jurisdictionSensitive,
    guardNotAmbiguous: i.guardState !== "AMBIGUOUS",
  };
  const failed = Object.values(checks).filter((v) => !v).length;
  const severe = i.finalClass === "critical" || i.finalClass === "impairment";
  let label: Label;
  if (!checks.schemaValid || !checks.guardNotAmbiguous || failed >= 2) label = "NEEDS_CALL";
  else if (failed === 1 || severe) label = "CHECK";
  else label = "READY";
  const secondOpinion = label !== "READY" || severe || (!!rule && rule.jurisdictionSensitive);
  return { checks, failed, label, secondOpinion };
}
export { preNormalize };
