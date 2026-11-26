// On-device (iPhone) runs of the v2 eval set. The phone has no quota, so it runs every note of both splits.
//   npm run device -w eval/runner -- export
//       writes eval/notes/v2-device.jsonl: one line per call (A = rating, D = one evidence item removed), test split first;
//       scripts/spec-sync.sh copies it into the iOS bundle.
//   npm run device -w eval/runner -- ingest --file <shared JSON from the app>
//       joins the phone's answers with the gold labels here (the phone file carries no labels it could change)
//       and writes eval/results/v2/apple-on-device-<split>.json in the same shape as the cloud runs, for reportv2.
//   npm run device -w eval/runner -- check --file <shared JSON from the app>
//       reads any on-device file (seed or v2) and prints: how many answers parsed whole (schemaValid), how many were cut off,
//       model-only accuracy (the raw answer reparsed with today's parser, no code floors) and final accuracy, as stored and rescored.
import fs from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";
import { SPEC, parseCall, callElement, compileCard } from "@elementcall/core";
import { EVAL, RESULTS } from "./data";
import { loadV2, blind, rawCall } from "./v2set";

const args = process.argv.slice(2);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const OUT = path.join(EVAL, "notes/v2-device.jsonl");

if (args[0] === "export") {
  const lines: string[] = [];
  for (const split of ["test", "dev"] as const) {
    const { notes, variants } = loadV2(split);
    for (const n of notes) lines.push(JSON.stringify({ k: "A", id: n.id, split, pack: n.pack, card: n.card, note: n.note }));
    for (const v of variants) lines.push(JSON.stringify({ k: "D", id: v.id, base: v.base.id, split, pack: v.base.pack, card: v.base.card, note: v.note, removed: v.removed }));
  }
  fs.writeFileSync(OUT, lines.join("\n") + "\n");
  console.log(`wrote ${path.relative(path.join(EVAL, ".."), OUT)}: ${lines.length} calls`);
} else if (args[0] === "ingest") {
  const file = opt("file"); if (!file) throw new Error("--file <device results JSON> is required");
  const rows: any[] = JSON.parse(fs.readFileSync(file, "utf8"));
  const cloud = rows.filter((r) => r.source === "IN_CLOUD");
  if (cloud.length) throw new Error(`${cloud.length} rows were answered in the cloud; an on-device run must have none`);
  const byKey = new Map(rows.map((r) => [`${r.k}:${r.id}`, r]));
  const models = [...new Set(rows.map((r) => r.model).filter(Boolean))];
  for (const split of ["test", "dev"] as const) {
    const { notes, variants } = loadV2(split);
    const missing = [...notes.map((n) => `A:${n.id}`), ...variants.map((v) => `D:${v.id}`)].filter((k) => !byKey.has(k));
    if (missing.length) { console.log(`${split}: ${missing.length} calls missing (first ${missing.slice(0, 5).join(", ")}), not written`); continue; }
    const A = notes.map((n) => {
      const r = byKey.get(`A:${n.id}`)!; const raw = rawCall(r.raw ?? "");
      return { id: n.id, gold: n.cs, goldDefect: n.defect, hard: n.hard, hardType: n.hardType, ambiguous: blind.get(n.id)?.ambiguous ?? false,
        pred: r.cs ?? null, predDefect: r.defect ?? null, modelCs: r.modelCs ?? null, modelDefect: raw?.d ?? null, label: r.label, promptTokens: r.promptTokens,
        status: r.status, schemaValid: r.schemaValid, parseErrors: r.parseErrors ?? [], error: r.error ?? null, source: r.source, latencyMs: r.latencyMs, raw: r.raw };
    });
    const D = variants.map((v) => { const r = byKey.get(`D:${v.id}`)!; return { id: v.id, base: v.base.id, removed: v.removed, goldCs: v.base.cs, flagged: r.flagged ?? [], status: r.status, schemaValid: r.schemaValid, error: r.error ?? null, latencyMs: r.latencyMs }; });
    const f = path.join(RESULTS, "v2", `apple-on-device-${split}.json`);
    fs.writeFileSync(f, JSON.stringify({ system: "device", model: "apple-on-device", deviceModels: models, split, commit: execSync("git rev-parse --short HEAD").toString().trim(), subset: null, repeat: null, promptVersion: SPEC.promptVersion, rulePackVersion: SPEC.rulePackVersion, onDeviceMaxOutputTokens: SPEC.maxOutputTokens, generatedAt: new Date().toISOString(), A, D }, null, 0).replace(/\},\{/g, "},\n{") + "\n");
    const exact = A.filter((r) => r.pred === r.gold).length, notOk = [...A, ...D].filter((r) => r.status !== "OK").length;
    console.log(`${split}: exact ${exact}/${A.length}, D recall ${D.filter((d) => d.flagged.includes(d.removed)).length}/${D.length}, calls without a model answer ${notOk}, wrote ${path.relative(path.join(EVAL, ".."), f)}`);
  }
} else if (args[0] === "check") {
  const file = opt("file"); if (!file) throw new Error("--file <device results JSON> is required");
  const rows: any[] = JSON.parse(fs.readFileSync(file, "utf8")).filter((r: any) => r.k === "A");
  const notes = new Map<string, any>();
  for (const f of ["notes/seed.jsonl", "notes/v2.jsonl", "notes/v2-device.jsonl"]) {
    const p = path.join(EVAL, f); if (!fs.existsSync(p)) continue;
    for (const l of fs.readFileSync(p, "utf8").split("\n")) if (l.trim()) { const n = JSON.parse(l); if (!n.k || n.k === "A") notes.set(n.id, { ...notes.get(n.id), ...n }); }
  }
  const pct = (a: number, b: number) => `${a}/${b} (${b ? ((100 * a) / b).toFixed(1) : "0"}%)`;
  const count = (xs: string[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].map(([k, v]) => `${k} ${v}`).join(", ");
  const lens = rows.map((r) => (r.raw ?? "").length).sort((a, b) => a - b);
  const gold = (r: any) => r.gold ?? notes.get(r.id)?.cs;
  let reWhole = 0, reCs = 0, modelExact = 0, rescored = 0, rescoredN = 0, ready = 0, readyWrong = 0;
  const reErrors: string[] = [];
  for (const r of rows) {
    const p = parseCall(r.raw ?? "");
    if (p.ok) reWhole++; reErrors.push(...p.errors);
    if (p.call) { reCs++; if (p.call.cs === gold(r)) modelExact++; }
    const n = notes.get(r.id);
    if (n?.card && n.pack) {
      const c = callElement(compileCard(n.pack, n.card), n.note, p.call); rescoredN++;
      if (c.cs === gold(r)) rescored++;
      if (c.confidence.label === "READY") { ready++; if (c.cs !== gold(r)) readyWrong++; }
    }
  }
  console.log(`${path.basename(file)}: ${rows.length} rating calls, answered ${count(rows.map((r) => r.source ?? "?"))}`);
  console.log(`  raw length: median ${lens[lens.length >> 1] ?? 0}, max ${lens[lens.length - 1] ?? 0}; cut off (no closing brace) ${pct(rows.filter((r) => !(r.raw ?? "").includes("}")).length, rows.length)}`);
  console.log(`  schemaValid as stored by the app: ${pct(rows.filter((r) => r.schemaValid).length, rows.length)}; parse errors ${count(rows.flatMap((r) => r.parseErrors ?? [])) || "none"}`);
  console.log(`  reparsed today: whole ${pct(reWhole, rows.length)}, a rating recovered (whole or salvaged) ${pct(reCs, rows.length)}; errors ${count(reErrors) || "none"}`);
  console.log(`  model-only exact (model's own rating vs gold, no answer counts as wrong): ${pct(modelExact, rows.length)}`);
  console.log(`  final exact as stored by the app: ${pct(rows.filter((r) => r.cs === gold(r)).length, rows.length)}`);
  console.log(`  final exact rescored with today's code: ${pct(rescored, rescoredN)}${rescoredN < rows.length ? ` (${rows.length - rescoredN} notes not found here)` : ""}; READY ${ready}, of them wrong ${readyWrong}`);
} else throw new Error("usage: device export | device ingest --file <json> | device check --file <json>");
