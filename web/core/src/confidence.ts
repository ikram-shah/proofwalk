import { CONFIDENCE } from "./spec";
import { preNormalize, rawTokens, findPhrases } from "./text";
import type { Label } from "./types";

export interface ConfidenceInput { schemaValid: boolean; defectOnCard: boolean; evidenceComplete: boolean; note: string; thresholdAgrees: boolean; cs: number | null; critical: boolean }
export interface ConfidenceResult { checks: Record<string, boolean>; failed: number; label: Label }

export function hasHedge(note: string): boolean {
  const low = preNormalize(note);
  if (CONFIDENCE.hedges.chars.some((c) => low.includes(c))) return true;
  const toks = rawTokens(low);
  if (findPhrases(toks, CONFIDENCE.hedges.words).length > 0) return true;
  return toks.some((t) => CONFIDENCE.hedges.prefixes.some((p) => t.startsWith(p)));
}

/** Code-computed confidence. Never model self-report. */
export function confidence(i: ConfidenceInput): ConfidenceResult {
  const checks = { schemaValid: i.schemaValid, defectOnCard: i.defectOnCard, evidenceComplete: i.evidenceComplete, noHedge: !hasHedge(i.note), thresholdAgrees: i.thresholdAgrees };
  const failed = Object.values(checks).filter((v) => !v).length;
  let label: Label;
  if (!checks.schemaValid || failed >= 2) label = "NEEDS_CALL";
  else if (failed === 1 || (i.cs ?? 0) >= 3 || i.critical) label = "CHECK";
  else label = "READY";
  return { checks, failed, label };
}
