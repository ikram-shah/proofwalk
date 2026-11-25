// Note-reading eval (eval/notes/reading.jsonl: 68 hand-written tricky notes; eval/notes/holdout.jsonl: 44 notes written blind by a
// separate session). Scores the element call on false alarms (rated too high) and serious-defect recall.
// npx vite-node src/reading.ts -- --set reading|holdout --provider code|firebase [--model NAME] [--tag before] [--no-write]
//   --rescore TAG: no calls; re-read the raw answers saved under TAG with today's code (code change only, same model answers).
import fs from "node:fs";
import path from "node:path";
import { compileCard, liveCall, runCall, callElement, parseCall, SPEC, RC_DEFAULTS } from "@elementcall/core";
import { EVAL, RESULTS } from "./data";
import { firebase } from "./cloudprov";
import { jsonl } from "./v2set";

const args = process.argv.slice(2);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const set = opt("set") ?? "reading";
const system = opt("provider") ?? "code";
const tag = opt("tag") ?? SPEC.promptVersion;
const model = system === "firebase" ? opt("model") ?? RC_DEFAULTS.model_routine : "code";
const notes = jsonl(path.join(EVAL, `notes/${set}.jsonl`)) as any[];
const rescore = opt("rescore");
const saved = rescore ? new Map((JSON.parse(fs.readFileSync(path.join(RESULTS, "reading", `${set}-${model}-${rescore}.json`), "utf8")).rows as any[]).map((r) => [r.id, r])) : null;
const provider = system === "firebase" && !saved ? await firebase(model) : null;

const rows: any[] = [];
for (const n of notes) {
  const card = compileCard(n.pack, n.card);
  const base = { id: n.id, cat: n.cat, gold: n.cs, goldDefect: n.defect, ambiguous: !!n.ambiguous, acceptCs: n.acceptCs ?? null };
  if (saved) {
    const o = saved.get(n.id); const p = parseCall(o.raw ?? ""); const r = callElement(card, n.note, p.call);
    rows.push({ ...base, pred: r.cs, predDefect: r.defect, modelCs: r.modelCs, label: r.confidence.label, location: r.location, q: r.q, reasons: r.reasons, ask: r.ask,
      status: o.status, schemaValid: p.ok, error: o.error ?? null, latencyMs: o.latencyMs, raw: o.raw, rescoredFrom: rescore });
    continue;
  }
  if (!provider) { const r = liveCall(card, n.note); rows.push({ ...base, pred: r.cs, predDefect: r.defect, label: r.confidence.label, location: r.location, q: r.q }); continue; }
  const r = await runCall({ card, note: n.note, provider, mode: "ONLY_IN_CLOUD" });
  rows.push({ ...base, pred: r.result.cs, predDefect: r.result.defect, modelCs: r.result.modelCs, label: r.result.confidence.label, location: r.result.location, q: r.result.q,
    reasons: r.result.reasons, ask: r.result.ask, status: r.status, schemaValid: r.schemaValid, error: r.error ?? null, latencyMs: r.inference?.latencyMs ?? null, raw: r.rawText });
}
const errors = rows.filter((r) => r.error).length;
if (errors) { console.error(`${errors} call errors; answers so far are cached, rerun`); process.exit(1); }
const ok = rows.filter((r) => r.pred === r.gold).length;
console.log(`${set} ${model} ${tag}: exact ${ok}/${rows.length}`);
if (!args.includes("--no-write")) {
  const dir = path.join(RESULTS, "reading"); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${set}-${model}-${tag}.json`);
  fs.writeFileSync(f, JSON.stringify({ set, system, model, tag, promptVersion: SPEC.promptVersion, generatedAt: new Date().toISOString(), rows }).replace(/\},\{/g, "},\n{") + "\n");
  console.log(`wrote ${path.relative(path.join(EVAL, ".."), f)}`);
}
