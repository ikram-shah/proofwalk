// On-device (iPhone) runs of the v2 eval set. The phone has no quota, so it runs every note of both splits.
//   npm run device -w eval/runner -- export
//       writes eval/notes/v2-device.jsonl: one line per call (A = rating, D = one evidence item removed), test split first;
//       scripts/spec-sync.sh copies it into the iOS bundle.
//   npm run device -w eval/runner -- ingest --file <shared JSON from the app>
//       joins the phone's answers with the gold labels here (the phone file carries no labels it could change)
//       and writes eval/results/v2/apple-on-device-<split>.json in the same shape as the cloud runs, for reportv2.
import fs from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";
import { SPEC } from "@elementcall/core";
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
} else throw new Error("usage: device export | device ingest --file <json>");
