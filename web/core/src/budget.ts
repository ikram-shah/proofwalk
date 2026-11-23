import { BUDGET } from "./spec";

/** Conservative token estimate: ceil(UTF-8 bytes / 3). */
export function estimateTokens(s: string): number {
  return Math.ceil(new TextEncoder().encode(s).length / BUDGET.bytesPerToken);
}
export type BudgetStatus = "OK" | "NOTE_TOO_LONG" | "CONFIG_ERROR";
export interface BudgetResult { status: BudgetStatus; total: number; card: number; steps: string[] }
export function totalTokens(system: number, card: number, note: number): number { return system + card + note + BUDGET.schemaOverhead + BUDGET.outputTokens; }
export function overBudget(system: number, card: number, note: number): boolean { return card > BUDGET.caps.card || totalTokens(system, card, note) > BUDGET.contextWindow; }
