import { BUDGET, PROMPTS, SPEC, pack, defectOf } from "./spec";
import { cardText, type Card } from "./card";
import { estimateTokens, overBudget, totalTokens, type BudgetResult } from "./budget";
import { parseEvidence } from "./evidence";
import { matchDefects, measuredCs, cueCs } from "./call";
import { findPositive } from "./text";

export interface BuiltCallPrompt { text: string; card: Card; budget: BudgetResult; promptVersion: string }

/** Defects the note mentions (keyword or cue); all if none. */
export function compactDefects(card: Card, note: string): Card {
  const p = pack(card.pack);
  const ev = parseEvidence(note);
  const ids = card.defects.map((d) => d.id);
  const hit = new Set(matchDefects(p, ids, ev.tokens).map((h) => h.id));
  for (const id of ids) { const d = defectOf(p, id); if (d && findPositive(ev.tokens, d.cues.map((c) => c.phrase)).length) hit.add(id); }
  return hit.size ? { ...card, defects: card.defects.filter((d) => hit.has(d.id)) } : card;
}

/** Keep CS cells at and around the state the numbers or words point to (default CS2). */
export function compactCells(card: Card, note: string): Card {
  const p = pack(card.pack);
  const ev = parseEvidence(note);
  return { ...card, defects: card.defects.map((cd) => {
    const d = defectOf(p, cd.id)!;
    const t = Math.max(measuredCs(p, d, ev.measurements)?.cs ?? 0, cueCs(p, d, ev.tokens)?.cs ?? 0) || 2;
    const cells: Record<string, string> = {};
    for (const k of Object.keys(cd.cells)) if (Math.abs(Number(k) - t) <= 1) cells[k] = cd.cells[k];
    return { ...cd, cells };
  }) };
}

const fill = (card: Card, note: string) => PROMPTS.call.replace("{{CARD}}", () => cardText(card)).replace("{{NOTE}}", () => note);

/** On-device call prompt within the 4,096-token budget (budget.json). */
export function buildCallPrompt(card0: Card, note: string): BuiltCallPrompt {
  const system = estimateTokens(PROMPTS.call.replace("{{CARD}}", "").replace("{{NOTE}}", ""));
  const noteT = estimateTokens(note);
  const steps: string[] = [];
  let card = card0;
  const res = (status: BudgetResult["status"]): BuiltCallPrompt => {
    const c = estimateTokens(cardText(card));
    return { text: status === "OK" ? fill(card, note) : "", card, budget: { status, total: totalTokens(system, c, noteT), card: c, steps }, promptVersion: SPEC.promptVersion };
  };
  if (system > BUDGET.caps.system) return res("CONFIG_ERROR");
  if (noteT > BUDGET.caps.note) return res("NOTE_TOO_LONG");
  if (overBudget(system, estimateTokens(cardText(card)), noteT)) { card = compactDefects(card, note); steps.push("defects"); }
  if (overBudget(system, estimateTokens(cardText(card)), noteT)) { card = compactCells(card, note); steps.push("cells"); }
  if (overBudget(system, estimateTokens(cardText(card)), noteT)) return res("CONFIG_ERROR");
  return res("OK");
}
