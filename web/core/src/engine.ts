import { buildCallPrompt, type BuiltCallPrompt } from "./prompt";
import { callElement, type CallResult } from "./call";
import { parseCall } from "./parse";
import { parseEvidence } from "./evidence";
import type { Card } from "./card";
import type { InferenceMode, InferenceProvider, InferenceResult } from "./providers/types";

export interface RunResult { status: "OK" | "NOTE_TOO_LONG" | "ERROR"; prompt: BuiltCallPrompt; inference: InferenceResult | null; rawText: string; schemaValid: boolean; parseErrors: string[]; result: CallResult; error?: string }

/** Instant, model-free pass for the live checklist (runs on every keystroke). */
export function liveCall(card: Card, note: string, attachments: string[] = []): CallResult { return callElement(card, note, null, attachments, parseEvidence(note)); }

/** The on-device call on a pause or sentence end: budgeted prompt → provider → parse → guard in code. */
export async function runCall(opts: { card: Card; note: string; provider: InferenceProvider; attachments?: string[]; mode?: InferenceMode }): Promise<RunResult> {
  const att = opts.attachments ?? [];
  const prompt = buildCallPrompt(opts.card, opts.note);
  const fallback = (status: RunResult["status"], error?: string): RunResult => ({ status, prompt, inference: null, rawText: "", schemaValid: false, parseErrors: [], result: callElement(opts.card, opts.note, null, att), error });
  if (prompt.budget.status === "NOTE_TOO_LONG") return fallback("NOTE_TOO_LONG", "note too long for one element call");
  if (prompt.budget.status !== "OK") return fallback("ERROR", prompt.budget.status);
  let inference: InferenceResult;
  try { inference = await opts.provider.call(prompt.text, opts.note, opts.mode ?? "PREFER_ON_DEVICE"); }
  catch (e) { return fallback("ERROR", String((e as Error).message ?? e)); }
  const parsed = parseCall(inference.json);
  return { status: "OK", prompt, inference, rawText: inference.json, schemaValid: parsed.ok, parseErrors: parsed.errors, result: callElement(opts.card, opts.note, parsed.call, att) };
}
