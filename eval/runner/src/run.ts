// npm run eval -- --provider keyword|code|mock|firebase [--model NAME] [--set seed|all] [--sample N] [--no-write]
// --sample N: Eval A only, hard notes first, then the rest in file order, N notes in all (for low-quota models). Writes eval/results/compare/.
// keyword, code and mock run offline in CI. firebase needs web/app/.env.local (HUMAN_TODO) and caches every answer.
import fs from "node:fs";
import path from "node:path";
import { compileCard, callElement, liveCall, runCall, MockProvider, sha256, SPEC, RC_DEFAULTS, type InferenceProvider, type InferenceResult, type InferenceMode } from "@elementcall/core";
import { loadNotes, variants, readEnvLocal, appCheckDebug, RESULTS, EVAL } from "./data";
import { keywordCs, regexMissing } from "./baselines";
import { metricsA, metricsD, type ARow, type DRow } from "./metrics";

const args = process.argv.slice(2);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const system = opt("provider") ?? "code";
const set = (opt("set") ?? "all") as "seed" | "all";
const write = !args.includes("--no-write");
const sample = opt("sample") ? Number(opt("sample")) : null;

const GAP_MS = Number(process.env.EVAL_CLOUD_GAP_MS ?? 4500);
/** Cache cloud answers by sha256(promptVersion + model + cloud output cap + prompt) so a rerun costs nothing without a change. */
class Cached implements InferenceProvider {
  readonly name: InferenceProvider["name"];
  constructor(private inner: InferenceProvider, private model: string, private dir: string) { this.name = inner.name; fs.mkdirSync(dir, { recursive: true }); }
  async call(prompt: string, note: string, mode: InferenceMode): Promise<InferenceResult> {
    const f = path.join(this.dir, sha256(SPEC.promptVersion + "\n" + this.model + "\n" + (SPEC.cloudMaxOutputTokens === 32 ? "" : `cap${SPEC.cloudMaxOutputTokens}\n`) + prompt) + ".json");
    if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
    // The free tier allows about 15 requests a minute, so space calls and back off on 429 instead of falling back to rules.
    for (let attempt = 0; ; attempt++) {
      await new Promise((s) => setTimeout(s, GAP_MS));
      try { const r = await this.inner.call(prompt, note, mode); fs.writeFileSync(f, JSON.stringify(r)); return r; }
      catch (e) { if (attempt >= 4 || !/429/.test(String((e as Error).message))) throw e; await new Promise((s) => setTimeout(s, 15000 * 2 ** attempt)); }
    }
  }
  cloud(p: any, k: any, i?: any) { return this.inner.cloud(p, k, i); }
}
async function firebase(model: string): Promise<InferenceProvider> {
  const env = readEnvLocal();
  if (!env?.VITE_FB_API_KEY || !env.VITE_FB_PROJECT_ID) throw new Error("no web/app/.env.local: cloud eval is a HUMAN_TODO step");
  const { initializeApp } = await import("firebase/app");
  const { FirebaseHybridProvider } = await import("@elementcall/core/src/providers/firebase");
  const app = initializeApp({ apiKey: env.VITE_FB_API_KEY, authDomain: env.VITE_FB_AUTH_DOMAIN, projectId: env.VITE_FB_PROJECT_ID, appId: env.VITE_FB_APP_ID }, `eval-${model}`);
  await appCheckDebug(app);
  return new Cached(new FirebaseHybridProvider({ app, routineModel: model, reviewModel: RC_DEFAULTS.model_review, maxOutputTokens: RC_DEFAULTS.max_output_tokens, allowOnDevice: false }), model, path.join(EVAL, "cache", model));
}

const all = loadNotes(set);
const notes = sample ? [...all.filter((n) => n.hard), ...all.filter((n) => !n.hard)].slice(0, sample) : all;
const vs = sample ? [] : variants(notes);
const card = (n: { pack: string; card: any }) => compileCard(n.pack, n.card);
const A: ARow[] = []; const D: DRow[] = [];
const errors = new Map<string, number>();
const tally = (e?: string) => { if (e) errors.set(e.slice(0, 160), (errors.get(e.slice(0, 160)) ?? 0) + 1); };
let model = system;
// An answer that fails the schema (cut off by max_output_tokens, prose, empty) falls back to the code layer silently, so count it.
// unusable: no defect/state could be read, so the call fell back to the code layer. partial: d and cs used, a field dropped (e.g. "m":["4"]).
let invalid = 0; let unusable = 0;
const seen = (r: { status: string; schemaValid: boolean; parseErrors: string[] }) => {
  if (r.status !== "OK" || r.schemaValid) return;
  invalid++; if (r.parseErrors.some((e) => e === "no JSON object" || e === "d" || e === "cs")) unusable++;
};

if (system === "keyword") {
  for (const n of notes) A.push({ id: n.id, gold: n.cs, pred: keywordCs(n.note), hard: n.hard });
  for (const v of vs) D.push({ id: v.id, removed: v.removed, flagged: regexMissing(v.note) });
} else if (system === "code") {
  // The deterministic layer alone (parser + measured bands + severity cues, no model): what the phone shows before the model answers.
  for (const n of notes) A.push({ id: n.id, gold: n.cs, pred: liveCall(card(n), n.note).cs, hard: n.hard });
  for (const v of vs) D.push({ id: v.id, removed: v.removed, flagged: liveCall(card(v), v.note).checklist.filter((c) => !c.present).map((c) => c.id) });
} else {
  const provider: InferenceProvider = system === "mock" ? new MockProvider() : await firebase((model = opt("model") ?? RC_DEFAULTS.model_routine));
  const mode: InferenceMode = system === "firebase" ? "ONLY_IN_CLOUD" : "PREFER_ON_DEVICE";
  for (const n of notes) { const r = await runCall({ card: card(n), note: n.note, provider, mode }); tally(r.error); seen(r); A.push({ id: n.id, gold: n.cs, pred: r.result.cs, hard: n.hard, source: r.inference?.source, latencyMs: system === "firebase" ? r.inference?.latencyMs ?? null : null }); }
  for (const v of vs) { const r = await runCall({ card: card(v), note: v.note, provider, mode }); tally(r.error); seen(r); D.push({ id: v.id, removed: v.removed, flagged: r.result.checklist.filter((c) => !c.present).map((c) => c.id) }); }
}

const out = { system, model, sample, schemaInvalid: invalid, unusable, promptVersion: SPEC.promptVersion, rulePackVersion: SPEC.rulePackVersion, set, generatedAt: new Date().toISOString(), A: { metrics: metricsA(A), rows: A }, D: { metrics: metricsD(D), rows: D } };
console.log(system, JSON.stringify({ A: out.A.metrics, D: out.D.metrics }));
// A model call that failed falls back to the deterministic layer, so say how many did: a cloud score with fallbacks isn't a cloud score.
if (invalid) console.warn(`${invalid} model answers failed the schema: ${unusable} unusable (fell back to the code layer), ${invalid - unusable} partial`);
for (const [e, k] of errors) console.warn(`model call failed ${k}x: ${e}`);
if (errors.size && system === "firebase") { console.error("not writing results: some cloud calls failed"); process.exit(1); }
if (write) {
  const dir = sample ? path.join(RESULTS, "compare") : RESULTS;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${system}${system === "firebase" ? "-" + model : ""}${sample ? `-sample${sample}` : ""}.json`), JSON.stringify(out, null, 1) + "\n");
}
