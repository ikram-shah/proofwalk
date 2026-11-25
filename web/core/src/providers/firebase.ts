// Real Firebase AI Logic calls (web). Imported only by web/app and eval/runner, never by core tests.
// Hybrid: PREFER_ON_DEVICE uses Chrome's built-in model when available, else the cloud model (SDK fallback).
import type { FirebaseApp } from "firebase/app";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode as FbMode, InferenceSource, type GenerativeModel } from "firebase/ai";
import { estimateUtf8 } from "./bytes";
import { SCHEMA_ONDEVICE, SPEC } from "../spec";
import type { MaskedText } from "../mask";
import type { CloudKind, ImagePart, InferenceMode, InferenceProvider, InferenceResult } from "./types";

// Chrome on-device structured output: constrain to the compact schema (without $schema/$id/title).
const { $schema: _s, $id: _i, title: _t, ...ON_DEVICE_SCHEMA } = SCHEMA_ONDEVICE as Record<string, unknown>;

export interface FirebaseProviderConfig {
  app: FirebaseApp;
  routineModel: string;   // Remote Config model_routine
  reviewModel: string;    // Remote Config model_review
  maxOutputTokens: number; // Remote Config max_output_tokens (on-device answer cap)
  allowOnDevice: boolean; // web hybrid on-device is optional (flag)
}

const MODE: Record<InferenceMode, (typeof FbMode)[keyof typeof FbMode]> = {
  PREFER_ON_DEVICE: FbMode.PREFER_ON_DEVICE, ONLY_ON_DEVICE: FbMode.ONLY_ON_DEVICE,
  ONLY_IN_CLOUD: FbMode.ONLY_IN_CLOUD, PREFER_IN_CLOUD: FbMode.PREFER_IN_CLOUD,
};

export class FirebaseHybridProvider implements InferenceProvider {
  readonly name = "FIREBASE" as const;
  private ai;
  constructor(private cfg: FirebaseProviderConfig) {
    this.ai = getAI(cfg.app, { backend: new GoogleAIBackend() });
  }

  private model(mode: InferenceMode, modelName: string, maxOutputTokens: number, structured = false): GenerativeModel {
    const effective = this.cfg.allowOnDevice ? mode : "ONLY_IN_CLOUD";
    return getGenerativeModel(this.ai, {
      mode: MODE[effective],
      inCloudParams: { model: modelName, generationConfig: { maxOutputTokens, temperature: 0.1, responseMimeType: "application/json" } },
      ...(structured && effective !== "ONLY_IN_CLOUD" ? { onDeviceParams: { promptOptions: { responseConstraint: ON_DEVICE_SCHEMA } } } : {}),
    });
  }

  private async run(model: GenerativeModel, prompt: string, fallbackModelName: string, image?: ImagePart | null): Promise<InferenceResult> {
    // Busy (500/503) and rate-limit (429) answers are usually gone in seconds: retry twice before the caller falls back to rules.
    const send = () => model.generateContent(image ? [prompt, { inlineData: { mimeType: image.mimeType, data: image.base64 } } as never] : prompt);
    let t0 = performance.now();
    let res: Awaited<ReturnType<typeof send>>;
    for (let attempt = 0; ; attempt++) {
      try { res = await send(); break; }
      catch (e) {
        if (attempt >= 2 || !/\b(429|500|503)\b/.test(String((e as Error).message))) throw e;
        await new Promise((ok) => setTimeout(ok, 1500 * 2.5 ** attempt)); t0 = performance.now();
      }
    }
    const latencyMs = Math.round(performance.now() - t0);
    const r = res.response;
    const onDevice = r.inferenceSource === InferenceSource.ON_DEVICE;
    // Provenance comes from the SDK response: inferenceSource, and modelVersion when the cloud sends it.
    const modelVersion = (r as unknown as { modelVersion?: string }).modelVersion;
    return {
      json: r.text(), source: onDevice ? "ON_DEVICE" : "IN_CLOUD",
      modelId: onDevice ? "chrome-built-in-language-model" : modelVersion ?? fallbackModelName,
      latencyMs, bytesSent: onDevice ? 0 : estimateUtf8(prompt) + (image ? image.base64.length : 0), providerName: "FIREBASE",
    };
  }

  async call(prompt: string, _note: string, mode: InferenceMode): Promise<InferenceResult> {
    // The 32-token cap is for the on-device model. Cloud models format JSON with spaces or think first, so a 32-token
    // cloud answer gets cut off and falls back to rules: the cloud side gets spec.json cloudMaxOutputTokens (eval/results/compare/MODELS.md).
    return this.run(this.model(mode, this.cfg.routineModel, SPEC.cloudMaxOutputTokens, true), prompt, this.cfg.routineModel);
  }

  /** Re-check, record check and card compile: cloud only, MaskedText only, optional photo for the re-check. */
  async cloud(masked: MaskedText, kind: CloudKind, image?: ImagePart | null): Promise<InferenceResult> {
    // The visit report (RECORD) and card compile run on the routine model (Flash-Lite): one call per visit.
    const name = kind === "RECHECK" ? this.cfg.reviewModel : this.cfg.routineModel;
    return this.run(this.model("ONLY_IN_CLOUD", name, 4096), masked, name, kind === "RECHECK" ? image : null);
  }
}
