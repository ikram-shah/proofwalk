// npm run eval -- --provider guard|mock|fixture|firebase [--model NAME] [--all-models] [--limit N] [--no-write] [--record]
import fs from "node:fs";
import path from "node:path";
import { capture, guard, MockProvider, FixtureProvider, fixtureKey, sha256, SPEC, RC_DEFAULTS, type InferenceProvider, type InferenceResult, type FixtureRecord } from "@riserscribe/core";
import { computeMetrics, guardMetrics, type NoteRun } from "./metrics";
import { EVAL, loadNotes, loadStress, readEnvLocal } from "./data";

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const providerName = opt("provider") ?? "mock";
const limit = opt("limit") ? Number(opt("limit")) : undefined;

class GuardOnly implements InferenceProvider {
  readonly name = "MOCK" as const;
  async structure(): Promise<InferenceResult> { return { json: '{"f":[]}', source: "MOCK", modelId: "guard-only", latencyMs: 0, bytesSent: 0, providerName: "MOCK" }; }
  async review(): Promise<InferenceResult> { throw new Error("n/a"); }
}

/** Cache cloud calls by sha256(note + promptVersion + model) so nothing re-runs without a change. */
class Cached implements InferenceProvider {
  readonly name: InferenceProvider["name"];
  records: FixtureRecord[] = [];
  constructor(private inner: InferenceProvider, private model: string, private dir: string) { this.name = inner.name; fs.mkdirSync(dir, { recursive: true }); }
  async structure(prompt: string, note: string, mode: any) {
    const f = path.join(this.dir, sha256(note + "\n" + SPEC.promptVersion + "\n" + this.model) + ".json");
    let r: InferenceResult;
    if (fs.existsSync(f)) r = JSON.parse(fs.readFileSync(f, "utf8"));
    else { r = await this.inner.structure(prompt, note, mode); fs.writeFileSync(f, JSON.stringify(r)); await new Promise((s) => setTimeout(s, 1500)); }
    this.records.push({ key: fixtureKey(SPEC.promptVersion, this.model, prompt), promptVersion: SPEC.promptVersion, model: this.model, source: r.source === "ON_DEVICE" ? "ON_DEVICE" : "IN_CLOUD", json: r.json, latencyMs: r.latencyMs });
    return r;
  }
  review(m: any, k: any) { return this.inner.review(m, k); }
}

async function firebaseProvider(model: string): Promise<InferenceProvider | null> {
  const env = readEnvLocal();
  if (!env?.VITE_FB_API_KEY || !env.VITE_FB_PROJECT_ID) return null;
  const { initializeApp } = await import("firebase/app");
  const { FirebaseHybridProvider } = await import("@riserscribe/core/src/providers/firebase");
  const app = initializeApp({ apiKey: env.VITE_FB_API_KEY, authDomain: env.VITE_FB_AUTH_DOMAIN, projectId: env.VITE_FB_PROJECT_ID, appId: env.VITE_FB_APP_ID }, `eval-${model}`);
  return new FirebaseHybridProvider({ app, routineModel: model, reviewModel: RC_DEFAULTS.model_review, maxOutputTokens: RC_DEFAULTS.max_output_tokens, allowOnDevice: false });
}

async function runOne(provider: InferenceProvider, label: string, model: string) {
  const notes = loadNotes().slice(0, limit);
  const runs: NoteRun[] = [];
  for (const n of notes) {
    const r = await capture({ note: n.note, context: n.context, provider, mode: providerName === "firebase" ? "ONLY_IN_CLOUD" : "PREFER_ON_DEVICE" });
    runs.push({
      id: n.id, origin: n.origin, schemaValid: providerName === "guard" ? null : r.schemaValid,
      latencyMs: r.inference && providerName === "firebase" ? r.inference.latencyMs : null,
      source: r.inference?.source ?? "NONE", error: r.error,
      predictions: r.findings.map((f) => ({ comp: f.comp, modelClass: f.modelClass, finalClass: f.finalClass, rule: f.rule, label: f.confidence.label, ruleVerified: f.confidence.checks.ruleVerified, fromGuard: f.fromGuard })),
    });
  }
  const result = {
    row: label, provider: providerName, model, promptVersion: SPEC.promptVersion, rulePackVersion: SPEC.rulePackVersion,
    notes: notes.length, generatedAt: new Date().toISOString(),
    metrics: computeMetrics(notes, runs), guard: guardMetrics(loadStress(), (t) => guard(t).state), perNote: runs,
  };
  console.log(JSON.stringify({ row: label, ...result.metrics, guard: { ...result.guard, misses: result.guard.misses.length } }));
  if (!flag("no-write")) {
    const out = path.join(EVAL, "results", `${providerName}-${model}-${SPEC.promptVersion}.json`);
    fs.writeFileSync(out, JSON.stringify(result, null, 1) + "\n");
    console.log("wrote", path.relative(process.cwd(), out));
  }
  return runs;
}

async function main() {
  if (providerName === "guard") return void (await runOne(new GuardOnly(), "Guard only (deterministic baseline)", "guard"));
  if (providerName === "mock") return void (await runOne(new MockProvider(), "Mock (not a model)", "mock-rules-v1"));
  if (providerName === "fixture") {
    const dir = path.join(EVAL, "fixtures");
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith(".json")) : []) {
      const recs: FixtureRecord[] = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      if (!recs.length) continue;
      const model = recs[0].model;
      await runOne(new FixtureProvider(recs, SPEC.promptVersion, model, RC_DEFAULTS.model_review), `Fixture replay ${model}`, `fixture-${model}`);
    }
    return;
  }
  if (providerName === "firebase") {
    const models = flag("all-models") ? [RC_DEFAULTS.model_routine, RC_DEFAULTS.model_review] : [opt("model") ?? RC_DEFAULTS.model_routine];
    for (const model of models) {
      const p = await firebaseProvider(model);
      if (!p) { console.log(`pending: no web/app/.env.local with Firebase config. See HUMAN_TODO H2 and H5. Row "Cloud ${model}" stays pending.`); return; }
      const cached = new Cached(p, model, path.join(EVAL, "results/cache", model));
      await runOne(cached, `Cloud ${model}`, model);
      if (flag("record")) {
        fs.mkdirSync(path.join(EVAL, "fixtures"), { recursive: true });
        fs.writeFileSync(path.join(EVAL, "fixtures", `${model}-${SPEC.promptVersion}.json`), JSON.stringify(cached.records, null, 1) + "\n");
        console.log(`recorded ${cached.records.length} fixtures for ${model}`);
      }
    }
    return;
  }
  throw new Error(`unknown provider ${providerName}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
