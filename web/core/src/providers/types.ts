import type { MaskedText } from "../mask";
import type { Source } from "../types";

export type InferenceMode = "PREFER_ON_DEVICE" | "ONLY_ON_DEVICE" | "ONLY_IN_CLOUD" | "PREFER_IN_CLOUD";
export type CloudKind = "RECHECK" | "RECORD" | "COMPILE";
export type ProviderName = "FIREBASE" | "FIXTURE" | "MOCK";
export interface ImagePart { mimeType: string; base64: string }
export interface InferenceResult { json: string; source: Source; modelId: string; latencyMs: number; bytesSent: number; providerName: ProviderName }

/** Same interface on every platform. */
export interface InferenceProvider {
  readonly name: ProviderName;
  /** The on-device element call (hybrid: PREFER_ON_DEVICE). */
  call(prompt: string, note: string, mode: InferenceMode): Promise<InferenceResult>;
  /** Cloud-only work; accepts only MaskedText so unmasked notes cannot reach it by construction. */
  cloud(payload: MaskedText, kind: CloudKind, image?: ImagePart | null): Promise<InferenceResult>;
}
