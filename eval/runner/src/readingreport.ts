// Report for the note-reading eval: before vs after on the same notes.
// npx vite-node src/readingreport.ts -- --set reading|holdout --a FILETAG --b FILETAG   (FILETAG = "<model>-<tag>", e.g. gemini-3.5-flash-lite-before)
// A note counts as right when the call matches the gold state (or any state in acceptCs for notes two labelers read differently).
// Over-rating = called above gold. Serious false alarm = gold CS1-2 called CS3-4. Recall = gold CS3-4 called CS3-4.
// Gibberish (gold null) is right when the call has no rating.
import fs from "node:fs";
import path from "node:path";
import { RESULTS } from "./data";
import { wilson, mcnemar } from "./stats";

const args = process.argv.slice(2);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const set = opt("set") ?? "reading";
const load = (t: string) => JSON.parse(fs.readFileSync(path.join(RESULTS, "reading", `${set}-${t}.json`), "utf8")).rows as any[];
const A = load(opt("a")!), B = load(opt("b")!);
const ok = (r: any) => r.gold === null ? r.pred === null : (r.acceptCs?.includes(r.pred) ?? false) || r.pred === r.gold;
const pct = (k: number, n: number) => { const w = wilson(k, n); return `${k}/${n} = ${n ? (100 * k / n).toFixed(1) : "-"}% [${w ? w.map((x) => (100 * x).toFixed(1)).join(", ") : "-"}]`; };

function metrics(rows: any[]) {
  const rated = rows.filter((r) => r.gold !== null);
  const over = rated.filter((r) => r.pred !== null && r.pred > r.gold && !ok(r));
  const sevGold = rated.filter((r) => r.gold >= 3);
  const lowGold = rated.filter((r) => r.gold <= 2);
  const fa = lowGold.filter((r) => (r.pred ?? 0) >= 3 && !ok(r));
  const caught = sevGold.filter((r) => (r.pred ?? 0) >= 3);
  const gib = rows.filter((r) => r.gold === null);
  return {
    exact: pct(rows.filter(ok).length, rows.length),
    overRating: pct(over.length, rated.length), seriousFalseAlarm: pct(fa.length, lowGold.length),
    cs34Recall: pct(caught.length, sevGold.length), noRatingHandled: pct(gib.filter(ok).length, gib.length),
    under: rated.filter((r) => (r.pred === null || r.pred < r.gold) && !ok(r)).map((r) => r.id),
    misses34: sevGold.filter((r) => (r.pred ?? 0) < 3).map((r) => `${r.id}(${r.pred})`), falseAlarms: fa.map((r) => `${r.id}(${r.gold}->${r.pred})`),
    overIds: over.map((r) => `${r.id}(${r.gold}->${r.pred})`),
  };
}
for (const [name, filt] of [["all notes", (_: any) => true], ["without ambiguous notes", (r: any) => !r.ambiguous]] as const) {
  const a = A.filter(filt), b = B.filter(filt);
  const ma = metrics(a), mb = metrics(b);
  const byId = new Map(a.map((r) => [r.id, r]));
  let bw = 0, cw = 0; for (const r of b) { const x = byId.get(r.id); if (!x) continue; if (ok(x) && !ok(r)) bw++; if (!ok(x) && ok(r)) cw++; }
  const mc = mcnemar(bw, cw);
  console.log(`\n## ${set}, ${name} (${a.length} notes): ${opt("a")} vs ${opt("b")}`);
  for (const k of ["exact", "overRating", "seriousFalseAlarm", "cs34Recall", "noRatingHandled"] as const) console.log(`${k.padEnd(18)} ${String(ma[k]).padEnd(34)} ${mb[k]}`);
  console.log(`paired: ${cw} fixed, ${bw} broken, McNemar p=${mc.p.toFixed(4)}`);
  console.log(`B CS3/4 misses: ${mb.misses34.join(" ") || "none"}; B serious false alarms: ${mb.falseAlarms.join(" ") || "none"}; B over-rated: ${mb.overIds.join(" ") || "none"}; B under-rated or no rating: ${mb.under.join(" ") || "none"}`);
  if (name === "all notes") console.log(`A CS3/4 misses: ${ma.misses34.join(" ") || "none"}; A serious false alarms: ${ma.falseAlarms.join(" ") || "none"}`);
}
