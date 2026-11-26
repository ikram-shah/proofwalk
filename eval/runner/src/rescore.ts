// Offline re-score of saved phone answers under candidate rules (no model calls).
//   npm run -s rescore -w eval/runner -- --split dev|test
// Shorthand list: taken only from the dev split's shorthand notes. The stored model answers came from the
// shipped prompt; a code change that alters the parsed evidence would also change the prompt, so model
// answers here are held fixed and only the code layer is re-run.
import fs from "node:fs";
import path from "node:path";
import { parseCall, callElement, compileCard } from "@elementcall/core";
import { RESULTS, EVAL } from "./data";

const split = process.argv.includes("test") ? "test" : "dev";
const SHORT: [RegExp, string][] = ([
  ["pk", "pack"], ["frkld", "freckled"], ["exp rebar", "exposed rebar"], ["sl", "section loss"], ["crks", "cracks"], ["crk", "crack"],
  ["thru", "through"], ["btm", "bottom"], ["struct", "structural"], ["brg", "bearing"], ["conc", "concrete"], ["diag", "diagonal"],
  ["trans", "transverse"], ["spn", "span"], ["ftg", "fatigue"], ["efflo", "efflorescence"], ["stn", "staining"], ["prtly", "partly"],
  ["jt", "joint"], ["min", "minor"], ["ea", "each"],
] as [string, string][]).map(([a, b]) => [new RegExp(`(?<![a-z0-9])${a}(?![a-z0-9])`, "gi"), b]);
const expand = (s: string) => SHORT.reduce((t, [r, b]) => t.replace(r, b), s);

const notes = new Map<string, any>();
for (const f of ["notes/v2.jsonl", "notes/v2-device.jsonl"]) for (const l of fs.readFileSync(path.join(EVAL, f), "utf8").split("\n")) if (l.trim()) { const n = JSON.parse(l); if (!n.k || n.k === "A") notes.set(n.id, { ...notes.get(n.id), ...n }); }
const load = (m: string) => new Map<string, any>(JSON.parse(fs.readFileSync(path.join(RESULTS, "v2", `${m}-${split}.json`), "utf8")).A.map((a: any) => [a.id, a]));
const phone = load("apple-on-device"), code = load("code"), cloud = load("gemini-3.5-flash-lite");

type Out = { cs: number | null; label: string; cloud?: boolean };
const run = (id: string, short: boolean): Out => {
  const n = notes.get(id), r = phone.get(id)!;
  const p = r.status === "OK" ? parseCall(r.raw ?? "").call ?? null : null;
  const c = callElement(compileCard(n.pack, n.card), short ? expand(n.note) : n.note, p);
  return { cs: c.cs ?? null, label: c.confidence.label };
};
const codeOnly = (id: string, short: boolean): number | null => { const n = notes.get(id); return callElement(compileCard(n.pack, n.card), short ? expand(n.note) : n.note, null).cs ?? null; };
const rules: Record<string, (id: string) => Out> = {
  "R0 as shipped (rescored)": (id) => run(id, false),
  "Rmax worse of model and code-only": (id) => { const o = run(id, false), m = phone.get(id)!.modelCs, k = codeOnly(id, false); return { ...o, cs: Math.max(o.cs ?? 0, m ?? 0, k ?? 0) || null }; },
  "R1 code reads dev shorthand": (id) => run(id, true),
  "R2 = R1 + refusals go to cloud": (id) => { const o = run(id, true); return phone.get(id)!.status !== "OK" ? { cs: cloud.get(id)!.pred, label: "CLOUD", cloud: true } : o; },
  "R3 = R1 + every NEEDS_CALL goes to cloud": (id) => { const o = run(id, true); return o.label === "NEEDS_CALL" || phone.get(id)!.status !== "OK" ? { cs: cloud.get(id)!.pred, label: "CLOUD", cloud: true } : o; },
  "ref: code alone, as shipped": (id) => ({ cs: codeOnly(id, false), label: "NEEDS_CALL" }),
  "ref: code alone + dev shorthand": (id) => ({ cs: codeOnly(id, true), label: "NEEDS_CALL" }),
};
const ids = [...phone.values()].filter((a) => !a.ambiguous).map((a) => a.id);
const sev = ids.filter((id) => phone.get(id)!.gold >= 3);
console.log(`${split}: ${ids.length} notes, ${sev.length} gold CS3/CS4`);
console.log("| rule | exact | CS3/CS4 caught | silent misses (<=CS2, not NEEDS_CALL) | rated too high | NEEDS_CALL | sent to cloud | READY wrong |");
console.log("|---|---|---|---|---|---|---|---|");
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
  console.log(`| ${name} | ${pc(exact, ids.length)} (${exact}) | ${pc(caught.length, sev.length)} (${caught.length}/${sev.length}) | ${silent.length} | ${high} | ${nc} | ${cl} | ${rw} | missed: ${missed.join(" ")}`);
}
