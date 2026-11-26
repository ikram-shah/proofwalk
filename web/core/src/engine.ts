import { buildCallPrompt, type BuiltCallPrompt } from "./prompt";
import { callElement, type CallResult } from "./call";
import { parseCall } from "./parse";
import { parseEvidence } from "./evidence";
import type { Card } from "./card";
import type { InferenceMode, InferenceProvider, InferenceResult } from "./providers/types";

export interface RunResult { status: "OK" | "NOTE_TOO_LONG" | "ERROR"; prompt: BuiltCallPrompt; inference: InferenceResult | null; rawText: string; schemaValid: boolean; parseErrors: string[]; result: CallResult; error?: string }

/** The on-device safety filter's refusal ("Response may contain sensitive or unsafe content"). Same test in Providers.swift. */
export const isOnDeviceRefusal = (msg: string) => /unsafe content|guardrail/i.test(msg);

/** Instant, model-free pass for the live checklist (runs on every keystroke). */
export function liveCall(card: Card, note: string, attachments: string[] = []): CallResult { return callElement(card, note, null, attachments, parseEvidence(note)); }

/** The on-device call on a pause or sentence end: budgeted prompt → provider → parse → guard in code. */
export async function runCall(opts: { card: Card; note: string; provider: InferenceProvider; attachments?: string[]; mode?: InferenceMode }): Promise<RunResult> {
  const att = opts.attachments ?? [];
  const prompt = buildCallPrompt(opts.card, opts.note);
  const fallback = (status: RunResult["status"], error?: string): RunResult => ({ status, prompt, inference: null, rawText: "", schemaValid: false, parseErrors: [], result: callElement(opts.card, opts.note, null, att), error });
  if (prompt.budget.status === "NOTE_TOO_LONG") return fallback("NOTE_TOO_LONG", "note too long for one element call");
  if (prompt.budget.status !== "OK") return fallback("ERROR", prompt.budget.status);
  const mode = opts.mode ?? "PREFER_ON_DEVICE";
  let inference: InferenceResult;
  try { inference = await opts.provider.call(prompt.text, opts.note, mode); }
  catch (e) {
    const msg = String((e as Error).message ?? e);
    // The on-device model's safety filter sometimes refuses an ordinary note (17 of 660 in eval v2). In hybrid mode
    // that note goes to the cloud model instead of a code-only rating; with no signal the cloud call fails and code rates it.
    if (mode !== "PREFER_ON_DEVICE" || !isOnDeviceRefusal(msg)) return fallback("ERROR", msg);
    try { inference = await opts.provider.call(prompt.text, opts.note, "ONLY_IN_CLOUD"); }
    catch { return fallback("ERROR", msg); }
  }
  const parsed = parseCall(inference.json);
  return { status: "OK", prompt, inference, rawText: inference.json, schemaValid: parsed.ok, parseErrors: parsed.errors, result: callElement(opts.card, opts.note, parsed.call, att) };
}
