import { DEADLINES, SPEC } from "./spec";
import { RULES, ruleById, SEVERITY } from "./rules";
import { mask, trustedConstant, type MaskedText } from "./mask";
import { escalate, type Deadlines } from "./deadlines";
import secondTpl from "../../../spec/prompts/second_opinion.txt?raw";
import closeTpl from "../../../spec/prompts/close_check.txt?raw";
import type { Cls } from "./types";
import type { CompanyRule } from "./prompt";

export interface ReviewFinding { id: string; comp: string; loc: string; cls: Cls; rule: string; text: string; note: string; rev: number; guardState: string }
export interface HistoryItem { id: string; inspectionDate: string; rule: string; class: Cls; component: string; location: string; text: string; status: "open" | "corrected" }
export interface ReviewItem { findingId: string; action: string; proposedClass?: Cls | null; proposedRule?: string | null; repeatOf?: string | null; duplicateOf?: string | null; cite?: string | null; reason: string }
export interface ReviewDoc { kind: "SECOND_OPINION" | "CLOSE_CHECK"; summary: string; greenTagAllowed?: boolean | null; items: ReviewItem[] }
export type ProposalType = "CLASS" | "RULE" | "REPEAT" | "DUPLICATE" | "NOTE";
export interface Proposal { findingId: string; type: ProposalType; from: string | null; to: string | null; escalation: boolean; adviceOnly: boolean; stale: boolean; cite: string | null; reason: string; label: string }
export interface Escalation { from: Cls; to: Cls; at: string; by: string }

const ACTIONS = ["CONFIRM", "CHANGE_CLASS", "CHANGE_RULE", "FLAG_REPEAT", "FLAG_DUPLICATE", "ADD_NOTE"];

/** Rule pack + deadline table as prompt text. App-generated, holds no secrets. */
export function rulePackText(): string { return RULES.map((r) => `${r.id}|${r.class}|${r.component}|${r.summary}|cite: ${r.cite}`).join("\n"); }
export function deadlineText(jurisdiction = "FL"): string {
  const t = (DEADLINES as any)[jurisdiction];
  return (["impairment", "critical", "noncritical", "observation"] as Cls[]).map((c) => `${c}: tag ${t[c].tag}; owner ${t[c].ownerText ?? "none"}; AHJ ${t[c].ahjText ?? "none"}`).join("\n") + `\n${DEADLINES.greenTagRule.text} (${DEADLINES.greenTagRule.cite}).`;
}

const fill = (tpl: string, slots: Record<string, string>) => tpl.replace(/\{\{([A-Z_]+)\}\}/g, (_, k: string) => slots[k] ?? "");
const maskedJson = (v: unknown) => mask(JSON.stringify(v)).text;

/** Second-opinion request. Every user-derived part passes mask(); output type is MaskedText (D12). */
export function secondOpinionPayload(f: ReviewFinding, context: string, company: CompanyRule[], jurisdiction = "FL"): MaskedText {
  return trustedConstant(fill(secondTpl, {
    JURISDICTION: jurisdiction, RULEPACK_FULL: rulePackText(), DEADLINES: deadlineText(jurisdiction),
    COMPANY_RULES: company.length ? mask(company.map((r) => `- "${r.pattern}" -> ${r.ruleId} (${r.correctedClass}): ${r.reason}`).join("\n")).text : "none",
    CONTEXT: context, NOTE: mask(f.note).text, FINDING: maskedJson({ id: f.id, comp: f.comp, loc: f.loc, cls: f.cls, rule: f.rule, text: f.text }),
  }));
}

/** Close check request over the whole report plus prior-year history (cloud by construction: exceeds the on-device window). */
export function closeCheckPayload(findings: ReviewFinding[], history: HistoryItem[], context: string, company: CompanyRule[], jurisdiction = "FL"): MaskedText {
  return trustedConstant(fill(closeTpl, {
    JURISDICTION: jurisdiction, RULEPACK_FULL: rulePackText(), DEADLINES: deadlineText(jurisdiction),
    COMPANY_RULES: company.length ? mask(company.map((r) => `- "${r.pattern}" -> ${r.ruleId} (${r.correctedClass})`).join("\n")).text : "none",
    CONTEXT: context,
    HISTORY: maskedJson(history.map((h) => ({ id: h.id, date: h.inspectionDate, rule: h.rule, class: h.class, component: h.component, location: h.location, text: h.text, status: h.status }))),
    REPORT: maskedJson(findings.map((f) => ({ id: f.id, comp: f.comp, loc: f.loc, cls: f.cls, rule: f.rule, text: f.text }))),
  }));
}

/** Tolerant parse + validation of review JSON. Invalid items are dropped. */
export function parseReview(raw: string): { ok: boolean; doc: ReviewDoc | null; errors: string[] } {
  const a = raw.indexOf("{"), b = raw.lastIndexOf("}");
  if (a < 0 || b < a) return { ok: false, doc: null, errors: ["no JSON object"] };
  let o: any;
  try { o = JSON.parse(raw.slice(a, b + 1)); } catch { return { ok: false, doc: null, errors: ["invalid JSON"] }; }
  if (o?.kind !== "SECOND_OPINION" && o?.kind !== "CLOSE_CHECK") return { ok: false, doc: null, errors: ["bad kind"] };
  const errors: string[] = [];
  const items: ReviewItem[] = [];
  (Array.isArray(o.items) ? o.items : []).forEach((x: any, i: number) => {
    if (!x || typeof x.findingId !== "string" || !ACTIONS.includes(x.action)) { errors.push(`items[${i}]: invalid`); return; }
    if (x.proposedClass != null && !SPEC.enums.cls.includes(x.proposedClass)) { errors.push(`items[${i}]: bad class`); return; }
    items.push({ findingId: x.findingId, action: x.action, proposedClass: x.proposedClass ?? null, proposedRule: x.proposedRule ?? null, repeatOf: x.repeatOf ?? null, duplicateOf: x.duplicateOf ?? null, cite: x.cite ?? null, reason: String(x.reason ?? "") });
  });
  return { ok: errors.length === 0, doc: { kind: o.kind, summary: String(o.summary ?? ""), greenTagAllowed: typeof o.greenTagAllowed === "boolean" ? o.greenTagAllowed : null, items }, errors };
}

/** Turn review items into proposals. A proposal is stale when the finding changed after the job was queued. */
export function proposalsFrom(doc: ReviewDoc, findings: Record<string, { rev: number; cls: Cls; rule: string }>, baseRevs: Record<string, number>): Proposal[] {
  const out: Proposal[] = [];
  for (const it of doc.items) {
    const f = findings[it.findingId];
    if (!f) continue;
    const stale = baseRevs[it.findingId] !== undefined && baseRevs[it.findingId] !== f.rev;
    const base = { findingId: it.findingId, stale, cite: it.cite ?? null, reason: it.reason };
    if (it.action === "CHANGE_CLASS" && it.proposedClass && it.proposedClass !== f.cls) {
      const up = SEVERITY[it.proposedClass] > SEVERITY[f.cls];
      out.push({ ...base, type: "CLASS", from: f.cls, to: it.proposedClass, escalation: up, adviceOnly: !up, label: up ? "Escalated by cloud review" : "Cloud suggests a lower class (advice only)" });
    } else if (it.action === "CHANGE_RULE" && it.proposedRule && ruleById(it.proposedRule) && it.proposedRule !== f.rule) {
      const r = ruleById(it.proposedRule)!;
      const up = SEVERITY[r.class] >= SEVERITY[f.cls];
      out.push({ ...base, type: "RULE", from: f.rule, to: r.id, escalation: SEVERITY[r.class] > SEVERITY[f.cls], adviceOnly: !up, label: up ? "Rule line suggested by cloud review" : "Cloud suggests a lower-class rule (advice only)" });
    } else if (it.action === "FLAG_REPEAT" && it.repeatOf) {
      out.push({ ...base, type: "REPEAT", from: null, to: it.repeatOf, escalation: false, adviceOnly: false, label: "Repeat from prior inspection" });
    } else if (it.action === "FLAG_DUPLICATE" && it.duplicateOf) {
      out.push({ ...base, type: "DUPLICATE", from: null, to: it.duplicateOf, escalation: false, adviceOnly: true, label: "Possible duplicate" });
    } else if (it.action === "ADD_NOTE" && it.reason) {
      out.push({ ...base, type: "NOTE", from: null, to: null, escalation: false, adviceOnly: true, label: "Cloud review note" });
    }
  }
  return out;
}

export interface AcceptState { cls: Cls; rule: string; rev: number; deadlines: Deadlines; foundAt: string; repeatOf: string | null; escalations: Escalation[] }

/** Apply a proposal the tech accepted. Never lowers a class, never resets a clock, refuses stale proposals. */
export function acceptProposal(s: AcceptState, p: Proposal, now: string, jurisdiction = "FL"): { ok: boolean; state: AcceptState; reason?: string } {
  if (p.stale) return { ok: false, state: s, reason: "stale: the finding changed after this review was requested" };
  if (p.adviceOnly) return { ok: false, state: s, reason: "advice only: cloud review cannot lower a class" };
  if (p.type === "CLASS" && p.to) {
    const to = p.to as Cls;
    if (SEVERITY[to] <= SEVERITY[s.cls]) return { ok: false, state: s, reason: "not an escalation" };
    return { ok: true, state: { ...s, cls: to, rev: s.rev + 1, deadlines: escalate(s.deadlines, to, jurisdiction, s.foundAt), escalations: [...s.escalations, { from: s.cls, to, at: now, by: "cloud review" }] } };
  }
  if (p.type === "RULE" && p.to) {
    const r = ruleById(p.to)!;
    const cls = SEVERITY[r.class] > SEVERITY[s.cls] ? r.class : s.cls;
    const esc = cls !== s.cls ? [...s.escalations, { from: s.cls, to: cls, at: now, by: "cloud review" }] : s.escalations;
    return { ok: true, state: { ...s, rule: r.id, cls, rev: s.rev + 1, deadlines: cls !== s.cls ? escalate(s.deadlines, cls, jurisdiction, s.foundAt) : s.deadlines, escalations: esc } };
  }
  if (p.type === "REPEAT" && p.to) return { ok: true, state: { ...s, repeatOf: p.to, rev: s.rev + 1 } };
  return { ok: false, state: s, reason: "nothing to apply" };
}

/** GREEN tag is decided by code: never while a prior deficiency or impairment is still open (69A-46.041(4)(a)). */
export function greenTagAllowed(history: HistoryItem[], currentClasses: Cls[]): boolean {
  if (history.some((h) => h.status !== "corrected" && h.class !== "observation")) return false;
  return !currentClasses.some((c) => c !== "observation");
}
