// Offline re-score of saved phone answers under candidate rules (no model calls).
//   npm run -s rescore -w eval/runner -- --split dev|test   (writes eval/results/v2/rescore-<split>.md and .json;
//   the web /eval page reads rescore-test.json for its headline rows)
// "As shipped" is what the phone stored at run time; the other rules re-run today's code layer (which reads the
// shorthand list in spec/evidence.json, taken only from the dev split) on the same stored model answers. In the
// app the parsed note also feeds the prompt, so a rerun on the phone can differ slightly.
import fs from "node:fs";
import path from "node:path";
import { parseCall, callElement, compileCard } from "@elementcall/core";
import { RESULTS, EVAL } from "./data";

const split = process.argv.includes("test") ? "test" : "dev";
const notes = new Map<string, any>();
for (const f of ["notes/v2.jsonl", "notes/v2-device.jsonl"]) for (const l of fs.readFileSync(path.join(EVAL, f), "utf8").split("\n")) if (l.trim()) { const n = JSON.parse(l); if (!n.k || n.k === "A") notes.set(n.id, { ...notes.get(n.id), ...n }); }
const load = (m: string) => new Map<string, any>(JSON.parse(fs.readFileSync(path.join(RESULTS, "v2", `${m}-${split}.json`), "utf8")).A.map((a: any) => [a.id, a]));
const phone = load("apple-on-device"), code = load("code"), cloud = load("gemini-3.5-flash-lite");

type Out = { cs: number | null; label: string; cloud?: boolean };
const run = (id: string): Out => {
  const n = notes.get(id), r = phone.get(id)!;
  const p = r.status === "OK" ? parseCall(r.raw ?? "").call ?? null : null;
  const c = callElement(compileCard(n.pack, n.card), n.note, p);
  return { cs: c.cs ?? null, label: c.confidence.label };
};
const codeOnly = (id: string): number | null => { const n = notes.get(id); return callElement(compileCard(n.pack, n.card), n.note, null).cs ?? null; };
const rules: Record<string, (id: string) => Out> = {
  "As shipped (stored by the phone)": (id) => ({ cs: phone.get(id)!.pred, label: phone.get(id)!.label }),
  "Worse of model and code alone, as shipped": (id) => { const r = phone.get(id)!; return { cs: Math.max(r.pred ?? 0, r.modelCs ?? 0, code.get(id)!.pred ?? 0) || null, label: r.label }; },
  "Code reads shorthand (today's code)": (id) => run(id),
  "Shorthand + refusals go to the cloud (chosen)": (id) => phone.get(id)!.status !== "OK" ? { cs: cloud.get(id)!.pred, label: "CLOUD", cloud: true } : run(id),
  "Shorthand + every NEEDS_CALL goes to the cloud": (id) => { const o = run(id); return o.label === "NEEDS_CALL" || phone.get(id)!.status !== "OK" ? { cs: cloud.get(id)!.pred, label: "CLOUD", cloud: true } : o; },
  "Code alone, as shipped": (id) => ({ cs: code.get(id)!.pred, label: "NEEDS_CALL" }),
  "Code alone, today's code": (id) => ({ cs: codeOnly(id), label: "NEEDS_CALL" }),
};
// Missing detail (Eval D): the phone's stored flags, and today's code on the same stored answers.
const dev = new Map<string, any>(JSON.parse(fs.readFileSync(path.join(RESULTS, "device", "iphone17-v2-full.json"), "utf8")).filter((r: any) => r.k === "D").map((r: any) => [r.id, r]));
const variants = fs.readFileSync(path.join(EVAL, "notes/v2-device.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((v) => v.k === "D" && v.split === split);
const dNow = variants.filter((v) => { const r = dev.get(v.id)!; const p = r.status === "OK" ? parseCall(r.raw ?? "").call ?? null : null;
  return callElement(compileCard(v.pack, v.card), v.note, p).checklist.some((c) => !c.present && c.id === v.removed); }).length;
const dShipped = variants.filter((v) => (dev.get(v.id)!.flagged ?? []).includes(v.removed)).length;
const lines: string[] = [];
const log = (s: string) => { console.log(s); lines.push(s); };
const ids = [...phone.values()].filter((a) => !a.ambiguous).map((a) => a.id);
const sev = ids.filter((id) => phone.get(id)!.gold >= 3);
log(`${split}: ${ids.length} notes, ${sev.length} gold CS3/CS4`);
log("| rule | exact | CS3/CS4 caught | silent misses (<=CS2, not NEEDS_CALL) | rated too high | NEEDS_CALL | sent to cloud | READY wrong |");
log("|---|---|---|---|---|---|---|---|");
for (const [name, f] of Object.entries(rules)) {
  const o = new Map(ids.map((id) => [id, f(id)])); const g = (id: string) => phone.get(id)!.gold;
  const exact = ids.filter((id) => o.get(id)!.cs === g(id)).length;
  const caught = sev.filter((id) => (o.get(id)!.cs ?? 0) >= 3);
  const missed = sev.filter((id) => (o.get(id)!.cs ?? 0) < 3);
  const silent = missed.filter((id) => o.get(id)!.label !== "NEEDS_CALL");
  const high = ids.filter((id) => (o.get(id)!.cs ?? 0) > g(id)).length;
  const nc = ids.filter((id) => o.get(id)!.label === "NEEDS_CALL").length, cl = ids.filter((id) => o.get(id)!.cloud).length;
  const rw = ids.filter((id) => o.get(id)!.label === "READY" && o.get(id)!.cs !== g(id)).length;
  const pc = (a: number, b: number) => `${((100 * a) / b).toFixed(1)}%`;
  log(`| ${name} | ${pc(exact, ids.length)} (${exact}) | ${pc(caught.length, sev.length)} (${caught.length}/${sev.length}) | ${silent.length} | ${high} | ${nc} | ${cl} | ${rw} | missed: ${missed.join(" ")}`);
}
// Machine-readable counts for the web /eval page, in the same shape as summary.json (over/under are shares of notes).
const tally = (f: (id: string) => Out) => {
  const o = new Map(ids.map((id) => [id, f(id)])); const g = (id: string) => phone.get(id)!.gold;
  const labels: Record<string, { n: number; k: number }> = {};
  for (const id of ids) { const l = o.get(id)!.label; labels[l] ??= { n: 0, k: 0 }; labels[l].n++; if (o.get(id)!.cs === g(id)) labels[l].k++; }
  return { n: ids.length, k: ids.filter((id) => o.get(id)!.cs === g(id)).length, sevN: sev.length, sevK: sev.filter((id) => (o.get(id)!.cs ?? 0) >= 3).length,
    over: ids.filter((id) => (o.get(id)!.cs ?? 0) > g(id)).length / ids.length, under: ids.filter((id) => (o.get(id)!.cs ?? 0) < g(id)).length / ids.length,
    cloudNotes: ids.filter((id) => o.get(id)!.cloud).length, labels };
};
const json: Record<string, unknown> = {
  generatedAt: new Date().toISOString(), split,
  note: "Today's code rules (with the shorthand rule) re-run offline on the stored model answers. Same notes and model answers as summary.json.",
  "apple-on-device": { ...tally(rules["Code reads shorthand (today's code)"]), dN: variants.length, dK: dNow },
  "phoneFirst_gemini-3.5-flash-lite": tally(rules["Shorthand + every NEEDS_CALL goes to the cloud"]),
  code: tally(rules["Code alone, today's code"]),
};
log("");
log("Cloud answers on the same notes, as shipped and with today's code:");
log("");
for (const m of ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]) {
  const c = load(m); const g = (id: string) => phone.get(id)!.gold;
  const now = (id: string) => { const n = notes.get(id), r = c.get(id)!; const p = r.status === "OK" ? parseCall(r.raw ?? "").call ?? null : null; return callElement(compileCard(n.pack, n.card), n.note, p).cs ?? null; };
  const row = (f: (id: string) => number | null) => `exact ${ids.filter((id) => f(id) === g(id)).length}/${ids.length}, CS3/CS4 caught ${sev.filter((id) => (f(id) ?? 0) >= 3).length}/${sev.length}, rated too high ${ids.filter((id) => (f(id) ?? 0) > g(id)).length}`;
  log(`- ${m}: as shipped ${row((id) => c.get(id)!.pred)}; today's code ${row(now)}`);
  json[m] = tally((id) => ({ cs: now(id), label: "CLOUD" }));
}
log("");
log(`Missing detail caught on the phone's answers: as shipped ${dShipped}/${variants.length}, today's code ${dNow}/${variants.length}.`);
fs.writeFileSync(path.join(RESULTS, "v2", `rescore-${split}.md`), `# Phone answers re-scored offline (${split} split, generated by \`npm run rescore -w eval/runner -- --split ${split}\`)\n\n${lines.join("\n")}\n`);
fs.writeFileSync(path.join(RESULTS, "v2", `rescore-${split}.json`), JSON.stringify(json, null, 2) + "\n");
