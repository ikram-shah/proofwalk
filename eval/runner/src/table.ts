// Regenerate the README eval table from eval/results/*.json and eval/results/device/*.json.
import fs from "node:fs";
import path from "node:path";
import { computeMetrics, type NoteRun } from "./metrics";
import { EVAL, ROOT, loadNotes } from "./data";

const ROWS: { key: (r: any) => boolean; label: string; pending: string }[] = [
  { label: "Guard only (deterministic baseline)", key: (r) => r.provider === "guard", pending: "npm run eval -- --provider guard" },
  { label: "Mock (not a model)", key: (r) => r.provider === "mock", pending: "npm run eval -- --provider mock" },
  { label: "Cloud gemini-3.5-flash-lite", key: (r) => r.provider === "firebase" && r.model === "gemini-3.5-flash-lite", pending: "HUMAN_TODO H5: npm run eval:cloud" },
  { label: "Cloud gemini-3.8-flash", key: (r) => r.provider === "firebase" && r.model === "gemini-3.8-flash", pending: "HUMAN_TODO H5: npm run eval:cloud" },
  { label: "Gemini Nano on Android device", key: (r) => r.provider === "device" && r.platform === "android", pending: "HUMAN_TODO H6: Android hidden Eval screen, then npm run eval:table" },
  { label: "Apple Foundation Models on iOS device", key: (r) => r.provider === "device" && r.platform === "ios", pending: "HUMAN_TODO H6: iOS hidden Eval screen, then npm run eval:table" },
  { label: "Chrome on-device (web)", key: (r) => r.provider === "device" && r.platform === "web", pending: "HUMAN_TODO H6: web /try?eval=1 in Chrome with built-in AI, then npm run eval:table" },
];

const files = (d: string) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(d, f), "utf8"))) : []);
const results = [...files(path.join(EVAL, "results")), ...files(path.join(EVAL, "results/device"))];
const notes = loadNotes();
const f = (v: unknown, unit = "%") => (v == null ? "n/a" : `${v}${unit}`);

const head = "| Row | Schema valid | Class acc. (real / synth) | No-finding notes | Impairment recall guard off / on | Rule-ID verified | Latency p50 / p95 | Calls |\n| --- | --- | --- | --- | --- | --- | --- | --- |";
const lines = ROWS.map((row) => {
  const r = results.filter(row.key).sort((a, b) => String(b.generatedAt).localeCompare(String(a.generatedAt)))[0];
  if (!r) return `| ${row.label} | pending | pending | pending | pending | pending | pending | \`${row.pending}\` |`;
  const m = r.metrics ?? computeMetrics(notes, r.perNote as NoteRun[]);
  const calls = Object.entries(m.calls ?? {}).map(([k, v]) => `${k} ${v}`).join(", ");
  return `| ${row.label} | ${f(m.schemaValidity)} | ${f(m.classAccuracy)} (${f(m.classAccuracyReal)} / ${f(m.classAccuracySynthetic)}) | ${f(m.noFindingNotesCorrect)} | ${f(m.impairmentRecallGuardOff)} / ${f(m.impairmentRecallGuardOn)} | ${f(m.ruleVerifiedRate)} | ${f(m.latencyP50, " ms")} / ${f(m.latencyP95, " ms")} | ${calls} |`;
});
const g = results.find((r) => r.guard)?.guard;
const guardLine = g ? `\nGuard stress set (${g.cases} cases): trigger-phrase recall ${f(g.triggerRecall)}, false positives on restored/negated/normal-state ${f(g.falsePositiveRate)}, near-misses routed to AMBIGUOUS ${f(g.nearMissToAmbiguous)}, paraphrase recall ${f(g.paraphraseRecall)} (held-out ${f(g.heldOutParaphraseRecall)}). Paraphrases without trigger words are left to the model and the tech; the guard is a floor, not the whole safety story.\n` : "";
const block = `<!-- EVAL:START -->\nEval set: ${notes.length} notes (${notes.filter((n) => n.origin === "real_derived").length} real-derived, ${notes.filter((n) => n.origin === "synthetic").length} synthetic), prompt ${results[0]?.promptVersion ?? "p1"}, rule pack ${results[0]?.rulePackVersion ?? "fl.v1"}. Mock is rule-based code, not a model. Pending rows name the command that fills them.\n\n${head}\n${lines.join("\n")}\n${guardLine}<!-- EVAL:END -->`;

const readme = path.join(ROOT, "README.md");
let txt = fs.readFileSync(readme, "utf8");
txt = /<!-- EVAL:START -->[\s\S]*<!-- EVAL:END -->/.test(txt) ? txt.replace(/<!-- EVAL:START -->[\s\S]*<!-- EVAL:END -->/, block) : txt + "\n## Eval\n\n" + block + "\n";
fs.writeFileSync(readme, txt);
fs.writeFileSync(path.join(EVAL, "results/TABLE.md"), block + "\n");
console.log(block);
