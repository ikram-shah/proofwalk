import { COMPONENTS, GUARD, MOCK, SPEC } from "../spec";
import { guardSentence } from "../guard";
import { preNormalize, splitSentences, tokens } from "../text";
import { ruleById } from "../rules";
import { spanCategory } from "../components";
import type { MaskedText } from "../mask";
import type { Finding } from "../types";
import type { InferenceMode, InferenceProvider, InferenceResult, ReviewKind } from "./types";

/** Deterministic, rule-based, schema-valid output. Labelled MOCK in the HUD; never passes for a model. */
export function mockStructure(note: string): { f: Finding[] } {
  const f: Finding[] = [];
  const raw = note.split(/[.;!?\n]/);
  const lower = note.toLowerCase();
  const techRestored = lower.includes("tech answer: restored") || lower.includes("tech answer: closed for test");
  splitSentences(preNormalize(note), GUARD.sentenceSplit).forEach((s, i) => {
    if (f.length >= SPEC.maxFindings) return;
    const norm = tokens(s).join(" ");
    if (!norm) return;
    const g = guardSentence(s, i);
    let ruleId: string | undefined;
    if (g && g.state === "AMBIGUOUS" && techRestored) return;
    if (g && (g.state === "ACTIVE" || g.state === "AMBIGUOUS")) ruleId = (COMPONENTS.guardCategoryToRule as Record<string, string>)[spanCategory(g.subject)];
    else if (g && g.state === "RESTORED_OR_TEST") return;
    else ruleId = MOCK.rules.find((r) => r.all.every((re) => new RegExp(re).test(norm)))?.rule;
    const rule = ruleId ? ruleById(ruleId) : undefined;
    if (!rule) return;
    const loc = (new RegExp(MOCK.locationRegex).exec(s.toLowerCase())?.[1] ?? "").split(" ").slice(0, 6).join(" ");
    const words = (raw[i] ?? s).trim().split(/\s+/).slice(0, 20).join(" ");
    const text = words.charAt(0).toUpperCase() + words.slice(1);
    f.push({ comp: rule.component, loc, cls: rule.class, rule: rule.id, text, ask: rule.class === "impairment" ? MOCK.impairmentAsk : null });
  });
  return { f };
}

function extractJson(text: string, marker: string): any {
  const i = text.indexOf(marker);
  if (i < 0) return null;
  const rest = text.slice(i + marker.length);
  const a = rest.search(/[[{]/);
  if (a < 0) return null;
  const open = rest[a], close = open === "[" ? "]" : "}";
  let depth = 0;
  for (let j = a; j < rest.length; j++) {
    if (rest[j] === open) depth++; else if (rest[j] === close && --depth === 0) { try { return JSON.parse(rest.slice(a, j + 1)); } catch { return null; } }
  }
  return null;
}

export function mockReview(masked: string, kind: ReviewKind) {
  if (kind === "SECOND_OPINION") {
    const fd = extractJson(masked, "DRAFT FINDING:") ?? {};
    return { kind, summary: "Mock review: no model was called.", greenTagAllowed: null, items: [{ findingId: fd.id ?? "unknown", action: "CONFIRM", proposedClass: null, proposedRule: null, repeatOf: null, duplicateOf: null, cite: fd.rule ?? null, reason: "MOCK: rule-based check only." }] };
  }
  const report: any[] = extractJson(masked, "REPORT (masked):") ?? [];
  const history: any[] = extractJson(masked, "HISTORY (prior inspections):") ?? [];
  const items: any[] = [];
  const openHistory = history.filter((h) => h.status !== "corrected");
  for (const r of report) {
    const h = openHistory.find((x) => x.rule === r.rule);
    if (h) items.push({ findingId: r.id, action: "FLAG_REPEAT", proposedClass: null, proposedRule: null, repeatOf: h.id, duplicateOf: null, cite: "69A-46.041(4)(a)", reason: `MOCK: same rule ${r.rule} open from prior inspection ${h.date ?? ""}`.trim() });
  }
  return { kind, summary: "Mock close check: repeats matched by rule ID only.", greenTagAllowed: openHistory.length === 0, items };
}

export class MockProvider implements InferenceProvider {
  readonly name = "MOCK" as const;
  async structure(_prompt: string, note: string, _mode: InferenceMode): Promise<InferenceResult> {
    const t0 = Date.now();
    return { json: JSON.stringify(mockStructure(note)), source: "MOCK", modelId: "mock-rules-v1", latencyMs: Date.now() - t0, bytesSent: 0, providerName: "MOCK" };
  }
  async review(masked: MaskedText, kind: ReviewKind): Promise<InferenceResult> {
    const t0 = Date.now();
    return { json: JSON.stringify(mockReview(masked, kind)), source: "MOCK", modelId: "mock-rules-v1", latencyMs: Date.now() - t0, bytesSent: 0, providerName: "MOCK" };
  }
}
