// Band-parser check of eval/notes/v2.jsonl: the deterministic code layer (parser + measured bands + cues) against the gold
// label, and the code layer's evidence detector on each Eval D pair (item present in the base note, absent after removal).
// A disagreement is something to read, not an error: it is either a label mistake or a gap in the code layer.
import fs from "node:fs";
import path from "node:path";
import { compileCard, liveCall } from "@elementcall/core";
import { parseEvidence, detectItem } from "@elementcall/core/src/evidence";
import RP from "../../../spec/rulepack.bridge.v1.json";
import { EVAL } from "./data";

const rows = fs.readFileSync(path.join(EVAL, "notes/v2.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
let agree = 0; const off: string[] = []; const dOff: string[] = [];
const byType = new Map<string, [number, number]>();
for (const r of rows) {
  const card = compileCard(r.pack, r.card);
  const res = liveCall(card, r.note);
  const ok = res.cs === r.cs; if (ok) agree++; else off.push(`${r.id} gold ${r.defect} CS${r.cs} code CS${res.cs} [${r.hardType ?? "plain"}] ${r.note}`);
  const k = r.hardType ?? "plain"; const t = byType.get(k) ?? [0, 0]; byType.set(k, [t[0] + (ok ? 1 : 0), t[1] + 1]);
  for (const rm of r.remove) {
    const v = r.note.replace(rm.text, "").replace(/\s+,/g, ",").trim();
    // Presence by the code detector alone, independent of the state the code layer would call.
    const det = (RP as any).evidence.find((e: any) => e.id === rm.id).detect;
    const has = (t: string) => detectItem(det, parseEvidence(t), { defectFound: true, attachments: [] });
    if (!has(r.note) || has(v)) dOff.push(`${r.id} item ${rm.id} present before=${has(r.note)} after=${has(v)}: ${r.note}  -->  ${v}`);
  }
}
console.log(`code layer agrees with gold on ${agree}/${rows.length}`);
for (const [k, [a, n]] of [...byType].sort()) console.log(`  ${k.padEnd(10)} ${a}/${n}`);
console.log(`\ndisagreements (${off.length}):`); off.forEach((x) => console.log(" " + x));
console.log(`\nEval D pairs the code detector does not confirm (${dOff.length}):`); dOff.forEach((x) => console.log(" " + x));
