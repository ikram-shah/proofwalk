// Re-read saved dev answers (results/v2/<model>-dev.json) with today's code: no calls. Shows what a code change does on the dev split.
// npx vite-node src/devrescore.ts -- --model gemini-3.5-flash-lite
import fs from "node:fs";
import path from "node:path";
import { compileCard, callElement, parseCall } from "@elementcall/core";
import { RESULTS } from "./data";
import { loadV2 } from "./v2set";
import { wilson, mcnemar } from "./stats";

const args = process.argv.slice(2);
const model = args[args.indexOf("--model") + 1] ?? "gemini-3.5-flash-lite";
const saved = JSON.parse(fs.readFileSync(path.join(RESULTS, "v2", `${model}-dev.json`), "utf8"));
const notes = new Map(loadV2("dev", null).notes.map((n) => [n.id, n]));
const rows = (saved.A as any[]).map((o) => {
  const n = notes.get(o.id)!;
  const p = parseCall(o.raw ?? "");
  const r = callElement(compileCard(n.pack, n.card), n.note, p.call);
  return { id: o.id, gold: o.gold, old: o.pred, now: r.cs, model: o.modelCs, label: r.confidence.label, reasons: r.reasons };
});
const pct = (k: number, n: number) => { const w = wilson(k, n)!; return `${k}/${n} = ${(100 * k / n).toFixed(1)}% [${(100 * w[0]).toFixed(1)}, ${(100 * w[1]).toFixed(1)}]`; };
for (const key of ["old", "now", "model"] as const) {
  const ex = rows.filter((r) => r[key] === r.gold).length;
  const sev = rows.filter((r) => r.gold >= 3), low = rows.filter((r) => r.gold <= 2);
  console.log(`${key.padEnd(5)} exact ${pct(ex, rows.length)}  CS3/4 recall ${pct(sev.filter((r) => (r[key] ?? 0) >= 3).length, sev.length)}  over ${pct(rows.filter((r) => r[key] !== null && r[key] > r.gold).length, rows.length)}  serious FA ${pct(low.filter((r) => (r[key] ?? 0) >= 3).length, low.length)}`);
}
let b = 0, c = 0; for (const r of rows) { if (r.old === r.gold && r.now !== r.gold) b++; if (r.old !== r.gold && r.now === r.gold) c++; }
console.log(`old -> now: ${c} fixed, ${b} broken, McNemar p=${mcnemar(b, c).p.toFixed(4)}`);
for (const r of rows) if (r.old !== r.now) console.log(`  ${r.id} gold ${r.gold} old ${r.old} now ${r.now} model ${r.model} | ${r.reasons.join("; ")}`);
