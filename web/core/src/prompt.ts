import { FEWSHOT, SPEC } from "./spec";
import { RULES, compactRuleLine } from "./rules";
import { estimateTokens, planBudget, type BudgetResult } from "./budget";
import { matchComponents } from "./components";
import { guard, type GuardResult } from "./guard";
import type { Comp, ContextHeader, FindingsDoc } from "./types";
import structureTpl from "../../../spec/prompts/structure.txt?raw";

export interface CompanyRule { id: string; component: Comp; pattern: string; correctedClass: string; ruleId: string; reason: string }
export interface Example { id: string; context: string; note: string; output: FindingsDoc }

export function contextLine(c: ContextHeader): string {
  const hz = c.occupancyHazard.replace("_", " hazard ").replace(/^(light|storage)$/, "$1 hazard");
  return `${c.systemType} system, ${hz.includes("hazard") ? hz : hz + " hazard"}, ${c.sprinklered === "full" ? "fully" : "partially"} sprinklered`;
}
export function exampleText(e: Example): string { return `NOTE: ${e.note}\nCONTEXT: ${e.context}\nJSON: ${JSON.stringify(e.output)}`; }
export function companyRuleLine(r: CompanyRule): string { return `- "${r.pattern}" -> ${r.ruleId} (${r.correctedClass}): ${r.reason}`; }

function rankByComponents<T>(items: T[], comps: (t: T) => string[], matched: string[]): T[] {
  return items.map((t, i) => ({ t, i, s: [...new Set(comps(t))].filter((c) => matched.includes(c)).length }))
    .sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.t);
}

export interface BuiltPrompt { text: string; budget: BudgetResult; matched: Comp[]; guard: GuardResult; ruleIds: string[]; fewshotIds: string[]; companyIds: string[]; promptVersion: string }

/** Assemble the on-device structuring prompt within the token budget (sections 5.2, 7.5). */
export function buildStructurePrompt(note: string, ctx: ContextHeader, company: CompanyRule[] = [], g?: GuardResult): BuiltPrompt {
  const gr = g ?? guard(note);
  const matched = matchComponents(note, gr);
  const examples = rankByComponents(FEWSHOT.examples as Example[], (e) => e.output.f.length ? e.output.f.map((f) => f.comp) : ["other"], matched);
  const comp = rankByComponents(company, (r) => [r.component], matched);
  const ruleLines = RULES.map(compactRuleLine);
  const ctxText = contextLine(ctx);
  const system = structureTpl.split("RULES (id|class")[0];
  const budget = planBudget({
    system: estimateTokens(system), context: estimateTokens(ctxText), note: estimateTokens(note),
    rules: RULES.map((r, i) => ({ tokens: estimateTokens(ruleLines[i] + "\n"), component: r.component, class: r.class })),
    company: comp.map((r) => estimateTokens(companyRuleLine(r) + "\n")),
    fewshot: examples.map((e) => estimateTokens(exampleText(e) + "\n")),
    matchedComponents: matched,
  });
  const keptRules = budget.rulesKept.map((i) => RULES[i]);
  const keptCompany = comp.slice(0, budget.companyKept);
  const keptExamples = examples.slice(0, budget.fewshotKept);
  const text = structureTpl
    .replace("{{RULES}}", () => keptRules.map(compactRuleLine).join("\n"))
    .replace("{{COMPANY_RULES}}", () => keptCompany.length ? "COMPANY RULES (a senior tech set these; follow them):\n" + keptCompany.map(companyRuleLine).join("\n") : "")
    .replace("{{FEWSHOT}}", () => keptExamples.map(exampleText).join("\n"))
    .replace("{{CONTEXT}}", () => ctxText)
    .replace("{{NOTE}}", () => note);
  return { text, budget, matched, guard: gr, ruleIds: keptRules.map((r) => r.id), fewshotIds: keptExamples.map((e) => e.id), companyIds: keptCompany.map((r) => r.id), promptVersion: SPEC.promptVersion };
}

/** Split a note at sentence boundaries into parts that each fit maxTokens. */
export function splitNote(note: string, maxTokens = 400): string[] {
  const parts = note.split(/(?<=[.;!?\n])/).map((s) => s.trim()).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  for (const p of parts) {
    const next = cur ? cur + " " + p : p;
    if (cur && estimateTokens(next) > maxTokens) { out.push(cur); cur = p; } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}
