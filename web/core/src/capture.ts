import { COMPONENTS } from "./spec";
import { guard as runGuard, type GuardResult, type GuardSpan } from "./guard";
import { buildStructurePrompt, type CompanyRule, type BuiltPrompt } from "./prompt";
import { parseFindings } from "./parse";
import { confidence, type ConfidenceResult } from "./confidence";
import { moreSevere, ruleById } from "./rules";
import { spanCategory } from "./components";
import type { Cls, ContextHeader, Finding, GuardState } from "./types";
import type { InferenceMode, InferenceProvider, InferenceResult } from "./providers/types";

export type TechGuardAnswer = "STILL_CLOSED" | "RESTORED" | "CLOSED_FOR_TEST";
export interface DraftFinding extends Finding {
  modelClass: Cls | null; finalClass: Cls; guardState: GuardState; guardRaised: boolean; guardSpan: GuardSpan | null;
  fromGuard: boolean; confidence: ConfidenceResult;
}
export interface FollowUp { findingIndex: number; kind: "GUARD_CONFIRM" | "LOCATION" | "MODEL_ASK"; question: string; chips: string[] }
export interface CaptureResult {
  note: string; prompt: BuiltPrompt | null; inference: InferenceResult | null; schemaValid: boolean; parseErrors: string[]; rawText: string;
  guard: GuardResult; findings: DraftFinding[]; followUp: FollowUp | null; status: "OK" | "SPLIT_NOTE" | "ERROR"; error?: string;
}

export const GUARD_CHIPS: Record<TechGuardAnswer, string> = { STILL_CLOSED: "Still closed", RESTORED: "Restored", CLOSED_FOR_TEST: "Closed for test" };

/** Apply a tech's confirmation to AMBIGUOUS spans. Only a tech tap can lower the guard. */
export function applyTechAnswer(g: GuardResult, answer: TechGuardAnswer | null): GuardResult {
  if (!answer) return g;
  const to: GuardState = answer === "STILL_CLOSED" ? "ACTIVE" : "RESTORED_OR_TEST";
  const spans = g.spans.map((s) => (s.state === "AMBIGUOUS" ? { ...s, state: to } : s));
  const sev = { ACTIVE: 3, AMBIGUOUS: 2, RESTORED_OR_TEST: 1, NONE: 0 } as const;
  return { state: spans.reduce<GuardState>((m, s) => (sev[s.state] > sev[m] ? s.state : m), "NONE"), spans };
}

/** Guard post-pass: final class is the more severe of model and guard (D4). Missing impairments are injected. */
export function applyGuard(findings: Finding[], g: GuardResult): { f: Finding; span: GuardSpan | null; raised: boolean; injected: boolean; modelClass: Cls | null }[] {
  const out = findings.map((f) => ({ f: { ...f }, span: null as GuardSpan | null, raised: false, injected: false, modelClass: f.cls as Cls | null }));
  const compOf = COMPONENTS.guardCategoryToComponent as Record<string, Finding["comp"]>;
  const ruleOf = COMPONENTS.guardCategoryToRule as Record<string, string>;
  for (const s of g.spans) {
    if (s.state !== "ACTIVE" && s.state !== "AMBIGUOUS") continue;
    const cat = spanCategory(s.subject);
    const target = out.find((o) => !o.span && o.f.comp === compOf[cat]) ?? out.find((o) => !o.span && o.f.cls === "impairment");
    if (target) {
      target.span = s;
      if (target.f.cls !== "impairment") { target.f.cls = moreSevere(target.f.cls, "impairment"); target.raised = true; }
    } else {
      const rule = ruleById(ruleOf[cat])!;
      out.push({ f: { comp: rule.component, loc: "", cls: "impairment", rule: rule.id, text: `Guard: ${s.subject} ${s.trigger} (from note; confirm)`, ask: null }, span: s, raised: true, injected: true, modelClass: null });
    }
  }
  return out;
}

/** At most one follow-up per capture (section 7.4). */
export function chooseFollowUp(findings: DraftFinding[]): FollowUp | null {
  const amb = findings.findIndex((f) => f.guardState === "AMBIGUOUS");
  if (amb >= 0) return { findingIndex: amb, kind: "GUARD_CONFIRM", question: "Is it still closed?", chips: Object.values(GUARD_CHIPS) };
  const noLoc = findings.findIndex((f) => !f.loc);
  if (noLoc >= 0 && findings[noLoc].finalClass !== "observation") return { findingIndex: noLoc, kind: "LOCATION", question: "Where is this?", chips: [] };
  const sev = { observation: 0, noncritical: 1, critical: 2, impairment: 3 };
  let best = -1;
  findings.forEach((f, i) => { if (f.ask && (best < 0 || sev[f.finalClass] > sev[findings[best].finalClass])) best = i; });
  if (best >= 0) return { findingIndex: best, kind: "MODEL_ASK", question: findings[best].ask!, chips: ["Yes", "No", "Not sure"] };
  return null;
}

export function finalize(note: string, parsedOk: boolean, findings: Finding[], g: GuardResult): DraftFinding[] {
  return applyGuard(findings, g).map(({ f, span, raised, injected, modelClass }) => {
    const gs: GuardState = span ? span.state : "NONE";
    const conf = confidence({ schemaValid: parsedOk, rule: f.rule, finalClass: f.cls, guardRaised: raised, span: note, guardState: gs });
    return { ...f, modelClass, finalClass: f.cls, guardState: gs, guardRaised: raised, guardSpan: span, fromGuard: injected, confidence: conf };
  });
}

/** Full capture loop (section 5.2): guard pre-pass, budgeted prompt, inference, parse, guard post-pass, confidence, follow-up. */
export async function capture(opts: { note: string; context: ContextHeader; provider: InferenceProvider; company?: CompanyRule[]; techAnswer?: TechGuardAnswer | null; followUpAnswer?: string | null; mode?: InferenceMode }): Promise<CaptureResult> {
  const answer = opts.techAnswer ? GUARD_CHIPS[opts.techAnswer] : opts.followUpAnswer;
  const note = answer ? `${opts.note}\nTech answer: ${answer}` : opts.note;
  const g = applyTechAnswer(runGuard(opts.note), opts.techAnswer ?? null);
  const prompt = buildStructurePrompt(note, opts.context, opts.company ?? [], g);
  if (prompt.budget.status !== "OK") {
    const findings = finalize(note, false, [], g);
    return { note, prompt, inference: null, schemaValid: false, parseErrors: [], rawText: "", guard: g, findings, followUp: chooseFollowUp(findings), status: prompt.budget.status === "SPLIT_NOTE" ? "SPLIT_NOTE" : "ERROR", error: prompt.budget.status };
  }
  let inference: InferenceResult;
  try { inference = await opts.provider.structure(prompt.text, note, opts.mode ?? "PREFER_ON_DEVICE"); }
  catch (e) {
    const findings = finalize(note, false, [], g);
    return { note, prompt, inference: null, schemaValid: false, parseErrors: [], rawText: "", guard: g, findings, followUp: chooseFollowUp(findings), status: "ERROR", error: String((e as Error).message ?? e) };
  }
  const parsed = parseFindings(inference.json);
  const findings = finalize(note, parsed.ok, parsed.doc.f, g);
  return { note, prompt, inference, schemaValid: parsed.ok, parseErrors: parsed.errors, rawText: inference.json, guard: g, findings, followUp: chooseFollowUp(findings), status: "OK" };
}
