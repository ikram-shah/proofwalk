// Cloud provider for the eval runners: Firebase AI Logic in the cloud only, App Check debug token, and an answer cache.
import fs from "node:fs";
import path from "node:path";
import { sha256, SPEC, RC_DEFAULTS, type InferenceProvider, type InferenceResult, type InferenceMode } from "@elementcall/core";
import { readEnvLocal, appCheckDebug, EVAL } from "./data";

const GAP_MS = Number(process.env.EVAL_CLOUD_GAP_MS ?? 4500);
/** Cache cloud answers by sha256(promptVersion + model + [repeat tag] + cloud output cap + prompt) so a rerun costs nothing without a change. */
export class Cached implements InferenceProvider {
  readonly name: InferenceProvider["name"];
  constructor(private inner: InferenceProvider, private model: string, private dir: string, private tag = "", private cacheOnly = false) { this.name = inner.name; fs.mkdirSync(dir, { recursive: true }); }
  async call(prompt: string, note: string, mode: InferenceMode): Promise<InferenceResult> {
    const f = path.join(this.dir, sha256(SPEC.promptVersion + "\n" + this.model + "\n" + (this.tag ? `run ${this.tag}\n` : "") + (SPEC.cloudMaxOutputTokens === 32 ? "" : `cap${SPEC.cloudMaxOutputTokens}\n`) + prompt) + ".json");
    if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
    if (this.cacheOnly) throw new Error("not cached (--cache-only)");
    // The free tier allows about 15 requests a minute, so space calls and back off on 429 instead of falling back to rules.
    for (let attempt = 0; ; attempt++) {
      await new Promise((s) => setTimeout(s, GAP_MS));
      try { const r = await this.inner.call(prompt, note, mode); fs.writeFileSync(f, JSON.stringify(r)); return r; }
      catch (e) {
        // A per-day free-tier limit does not clear in minutes, and every retry counts against it: stop at once.
        const m = String((e as Error).message); if (attempt >= 4 || !/429/.test(m) || /PerDay|per day/i.test(m)) throw e; await new Promise((s) => setTimeout(s, 15000 * 2 ** attempt)); }
    }
  }
  cloud(p: any, k: any, i?: any) { return this.inner.cloud(p, k, i); }
}
export async function firebase(model: string, tag = "", cacheOnly = false): Promise<InferenceProvider> {
  const env = readEnvLocal();
  if (!env?.VITE_FB_API_KEY || !env.VITE_FB_PROJECT_ID) throw new Error("no web/app/.env.local: the cloud eval needs a Firebase config");
  const { initializeApp } = await import("firebase/app");
  const { FirebaseHybridProvider } = await import("@elementcall/core/src/providers/firebase");
  const app = initializeApp({ apiKey: env.VITE_FB_API_KEY, authDomain: env.VITE_FB_AUTH_DOMAIN, projectId: env.VITE_FB_PROJECT_ID, appId: env.VITE_FB_APP_ID }, `eval-${model}`);
  await appCheckDebug(app);
  return new Cached(new FirebaseHybridProvider({ app, routineModel: model, reviewModel: RC_DEFAULTS.model_review, maxOutputTokens: RC_DEFAULTS.max_output_tokens, allowOnDevice: false }), model, path.join(EVAL, "cache", model), tag, cacheOnly);
}

