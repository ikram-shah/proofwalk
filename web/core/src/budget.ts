import { BUDGET } from "./spec";

/** Conservative token estimate: ceil(UTF-8 bytes / 3). */
export function estimateTokens(s: string): number {
  return Math.ceil(new TextEncoder().encode(s).length / BUDGET.bytesPerToken);
}

export interface BudgetInput {
  system: number; context: number; note: number;
  rules: { tokens: number; component: string; class: string }[];
  company: number[]; fewshot: number[];
  matchedComponents: string[];
}
export type BudgetStatus = "OK" | "SPLIT_NOTE" | "CONFIG_ERROR";
export interface BudgetResult { status: BudgetStatus; total: number; steps: string[]; rulesKept: number[]; companyKept: number; fewshotKept: number }

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/** Token budget with the trim order of section 7.5. */
export function planBudget(b: BudgetInput): BudgetResult {
  const caps = BUDGET.caps;
  let fewshot = b.fewshot.slice(0, BUDGET.initial.fewshot);
  let company = b.company.slice(0, BUDGET.initial.company);
  let rulesKept = b.rules.map((_, i) => i);
  const steps: string[] = [];
  const total = () => b.system + sum(rulesKept.map((i) => b.rules[i].tokens)) + sum(company) + sum(fewshot) + b.context + b.note + BUDGET.schemaOverhead + BUDGET.outputTokens;
  const over = () => total() > BUDGET.contextWindow;
  const res = (status: BudgetStatus): BudgetResult => ({ status, total: total(), steps, rulesKept, companyKept: company.length, fewshotKept: fewshot.length });

  if (b.system > caps.system || b.context > caps.context) return res("CONFIG_ERROR");
  if (over() || sum(fewshot) > caps.fewshot) {
    const n = Math.min(fewshot.length, BUDGET.trimmed.fewshot);
    if (n < fewshot.length) { fewshot = fewshot.slice(0, n); steps.push("fewshot"); }
  }
  if (over() || sum(company) > caps.company) {
    const n = Math.min(company.length, BUDGET.trimmed.company);
    if (n < company.length) { company = company.slice(0, n); steps.push("company"); }
  }
  if (over() || sum(rulesKept.map((i) => b.rules[i].tokens)) > caps.rules) {
    const kept = rulesKept.filter((i) => b.matchedComponents.includes(b.rules[i].component) || b.rules[i].class === "impairment");
    if (kept.length < rulesKept.length) { rulesKept = kept; steps.push("rules"); }
  }
  if (b.note > caps.note || over()) { steps.push("split"); return res("SPLIT_NOTE"); }
  return res("OK");
}
