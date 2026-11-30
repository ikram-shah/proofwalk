// Builds src/evalMatrix.json, the phone's four-rating confusion matrix, from the eval runner's per-note file
// eval/results/v2/apple-on-device-test.json (read only). Same notes as the headline: the held-out test split, minus the notes a
// blind relabel flagged as ambiguous (the eval's own rule; nothing else is filtered or rebalanced). Runs before every build.
import { readFileSync, writeFileSync } from "node:fs";
const src = JSON.parse(readFileSync(new URL("../../../eval/results/v2/apple-on-device-test.json", import.meta.url), "utf8"));
const notes = src.A.filter((a) => !a.ambiguous);
// m[gold-1][pred-1]: rows are the labelled condition, columns the phone's rating; column 4 is "no rating".
const m = [1, 2, 3, 4].map((g) => [1, 2, 3, 4, null].map((p) => notes.filter((a) => a.gold === g && (a.pred ?? null) === p).length));
// Notes Apple's safety filter refused on the phone (no model answer), and how many of the Poor or Severe misses they are.
const refused = (a) => a.status === "ERROR" && /unsafe|sensitive/i.test(a.error ?? "");
const missed = (a) => a.gold >= 3 && (a.pred ?? 0) < 3;
const out = { source: "eval/results/v2/apple-on-device-test.json", generatedAt: src.generatedAt, n: notes.length, m,
  refused: notes.filter(refused).length, missed: notes.filter(missed).length, refusedMissed: notes.filter((a) => refused(a) && missed(a)).length };
writeFileSync(new URL("../src/evalMatrix.json", import.meta.url), JSON.stringify(out) + "\n");
console.log(`evalMatrix.json: ${notes.length} notes`);
