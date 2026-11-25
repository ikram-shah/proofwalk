// Eval v2 runner (eval/notes/v2.jsonl): one system on one split, raw rows kept for the report.
// npm run v2 -w eval/runner -- --provider keyword|code|firebase [--model NAME] [--split test|dev|all] [--repeat TAG --subset N] [--no-write]
// --repeat TAG reruns the same notes with a separate cache (nondeterminism); --subset N takes the first N notes of the split by id.
// Cloud answers are cached by model, repeat tag, cap and prompt, so a rerun without a change costs no quota.
import fs from "node:fs";
import path from "node:path";
import { compileCard, liveCall, runCall, SPEC, RC_DEFAULTS, type InferenceProvider } from "@elementcall/core";
import { EVAL, RESULTS } from "./data";
import { keywordCs, regexMissing } from "./baselines";
import { firebase } from "./cloudprov";

const args = process.argv.slice(2);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const system = opt("provider") ?? "code";
const split = (opt("split") ?? "test") as "test" | "dev" | "all";
const tag = opt("repeat") ?? "";
const subset = opt("subset") ? Number(opt("subset")) : null;
const write = !args.includes("--no-write");

interface Note { id: string; pack: string; card: any; note: string; cs: number; defect: string | null; hard: boolean; hardType: string | null; split: string; remove: { id: number; text: string }[] }
const jsonl = (f: string) => fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const blind = new Map<string, { ambiguous: boolean }>((jsonl(path.join(EVAL, "notes/v2.blind.jsonl")) as any[]).map((b) => [b.id, b]));
let notes = (jsonl(path.join(EVAL, "notes/v2.jsonl")) as Note[]).filter((n) => split === "all" || n.split === split).sort((a, b) => a.id.localeCompare(b.id));
if (subset) notes = notes.slice(0, subset);
const variants = notes.flatMap((n) => n.remove.map((r) => ({ id: `${n.id}-D`, base: n, note: n.note.replace(r.text, "").replace(/\s+,/g, ",").trim(), removed: r.id })));

const model = system === "firebase" ? opt("model") ?? RC_DEFAULTS.model_routine : system;
const provider: InferenceProvider | null = system === "firebase" ? await firebase(model, tag) : null;
const card = (n: Note) => compileCard(n.pack, n.card);
/** The model's own answer, before the code layer's floors: what the model alone would have said. */
const rawCall = (t: string): { d?: string; cs?: number } | null => { try { const m = t.match(/\{[\s\S]*\}/); return m ? JSON.parse(m[0]) : null; } catch { return null; } };

const A: any[] = []; const D: any[] = [];
let done = 0; const total = notes.length + variants.length;
const tick = () => { if (++done % 25 === 0 || done === total) process.stderr.write(`  ${done}/${total}\n`); };
for (const n of notes) {
  const base = { id: n.id, gold: n.cs, goldDefect: n.defect, hard: n.hard, hardType: n.hardType, ambiguous: blind.get(n.id)?.ambiguous ?? false };
  if (system === "keyword") A.push({ ...base, pred: keywordCs(n.note) });
  else if (system === "code") { const r = liveCall(card(n), n.note); A.push({ ...base, pred: r.cs, predDefect: r.defect, label: r.confidence.label }); }
  else {
    const r = await runCall({ card: card(n), note: n.note, provider: provider!, mode: "ONLY_IN_CLOUD" });
    const raw = rawCall(r.rawText);
    A.push({ ...base, pred: r.result.cs, predDefect: r.result.defect, modelCs: r.result.modelCs, modelDefect: raw?.d ?? null, label: r.result.confidence.label, promptTokens: r.prompt.budget.total, status: r.status, schemaValid: r.schemaValid, parseErrors: r.parseErrors, error: r.error ?? null, source: r.inference?.source ?? null, latencyMs: r.inference?.latencyMs ?? null, raw: r.rawText });
  }
  tick();
}
for (const v of variants) {
  const base = { id: v.id, base: v.base.id, removed: v.removed, goldCs: v.base.cs };
  if (system === "keyword") D.push({ ...base, flagged: regexMissing(v.note) });
  else if (system === "code") D.push({ ...base, flagged: liveCall(card(v.base), v.note).checklist.filter((c) => !c.present).map((c) => c.id) });
  else { const r = await runCall({ card: card(v.base), note: v.note, provider: provider!, mode: "ONLY_IN_CLOUD" }); D.push({ ...base, flagged: r.result.checklist.filter((c) => !c.present).map((c) => c.id), status: r.status, schemaValid: r.schemaValid, error: r.error ?? null, latencyMs: r.inference?.latencyMs ?? null }); }
  tick();
}
const errors = [...A, ...D].filter((r) => r.error).length;
const exact = A.filter((r) => r.pred === r.gold).length;
console.log(`${system}${system === "firebase" ? " " + model : ""} ${split}${tag ? " repeat " + tag : ""}: exact ${exact}/${A.length}, D recall ${D.filter((d) => d.flagged.includes(d.removed)).length}/${D.length}, call errors ${errors}`);
if (errors && system === "firebase") { console.error("not writing results: some cloud calls failed (rerun: answers so far are cached)"); process.exit(1); }
if (write) {
  const dir = path.join(RESULTS, "v2"); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${system === "firebase" ? model : system}-${split}${subset ? `-n${subset}` : ""}${tag ? `-${tag}` : ""}.json`);
  fs.writeFileSync(f, JSON.stringify({ system, model, split, subset, repeat: tag || null, promptVersion: SPEC.promptVersion, rulePackVersion: SPEC.rulePackVersion, cloudMaxOutputTokens: SPEC.cloudMaxOutputTokens, generatedAt: new Date().toISOString(), A, D }, null, 0).replace(/\},\{/g, "},\n{") + "\n");
  console.log(`wrote ${path.relative(path.join(EVAL, ".."), f)}`);
}
