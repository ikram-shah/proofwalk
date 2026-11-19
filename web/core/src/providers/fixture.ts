import { sha256 } from "../sha256";
import type { MaskedText } from "../mask";
import type { InferenceMode, InferenceProvider, InferenceResult, ReviewKind } from "./types";

export interface FixtureRecord { key: string; promptVersion: string; model: string; source: "ON_DEVICE" | "IN_CLOUD"; json: string; latencyMs: number }

/** Fixture key: sha256(promptVersion + model + input). */
export function fixtureKey(promptVersion: string, model: string, input: string): string { return sha256(promptVersion + "\n" + model + "\n" + input); }

/** Replays recorded responses. Throws on a miss so selection can fall through to Mock. */
export class FixtureProvider implements InferenceProvider {
  readonly name = "FIXTURE" as const;
  private byKey: Map<string, FixtureRecord>;
  constructor(records: FixtureRecord[], private promptVersion: string, private routineModel: string, private reviewModel: string) {
    this.byKey = new Map(records.map((r) => [r.key, r]));
  }
  has(input: string, kind: "structure" | ReviewKind = "structure"): boolean {
    return this.byKey.has(fixtureKey(this.promptVersion, kind === "structure" ? this.routineModel : this.reviewModel, input));
  }
  private get(model: string, input: string): InferenceResult {
    const r = this.byKey.get(fixtureKey(this.promptVersion, model, input));
    if (!r) throw new Error("fixture miss");
    return { json: r.json, source: "FIXTURE", modelId: `${r.model} (recorded ${r.source})`, latencyMs: r.latencyMs, bytesSent: 0, providerName: "FIXTURE" };
  }
  async structure(prompt: string, _note: string, _mode: InferenceMode) { return this.get(this.routineModel, prompt); }
  async review(masked: MaskedText, _kind: ReviewKind) { return this.get(this.reviewModel, masked); }
}
