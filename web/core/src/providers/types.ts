import type { MaskedText } from "../mask";
import type { Source } from "../types";

export type InferenceMode = "PREFER_ON_DEVICE" | "ONLY_ON_DEVICE" | "ONLY_IN_CLOUD" | "PREFER_IN_CLOUD";
export type ReviewKind = "SECOND_OPINION" | "CLOSE_CHECK";
export interface InferenceResult { json: string; source: Source; modelId: string; latencyMs: number; bytesSent: number; providerName: "FIREBASE" | "FIXTURE" | "MOCK" }

/** Same interface on every platform (section 5.3). */
export interface InferenceProvider {
  readonly name: "FIREBASE" | "FIXTURE" | "MOCK";
  structure(prompt: string, note: string, mode: InferenceMode): Promise<InferenceResult>;
  review(maskedPayload: MaskedText, kind: ReviewKind): Promise<InferenceResult>;
}
