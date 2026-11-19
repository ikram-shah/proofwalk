import { expect, test } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { guard, ruleById } from "../src";
const notes = fs.readFileSync(path.resolve(__dirname, "../../../eval/notes/notes.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
test("eval notes: rules exist, classes match rule pack, guard labels match", () => {
  const bad: string[] = [];
  for (const n of notes) {
    for (const x of n.expected) { const r = ruleById(x.rule); if (!r) bad.push(`${n.id} unknown ${x.rule}`); else if (r.class !== x.cls || r.component !== x.comp) bad.push(`${n.id} ${x.rule} cls/comp mismatch`); }
    const g = guard(n.note).state;
    const want = n.expected.reduce((m: string, x: any) => ({ ACTIVE: 3, AMBIGUOUS: 2, RESTORED_OR_TEST: 1, NONE: 0 } as any)[x.guard] > ({ ACTIVE: 3, AMBIGUOUS: 2, RESTORED_OR_TEST: 1, NONE: 0 } as any)[m] ? x.guard : m, "NONE");
    if (g !== want && !(want === "NONE" && g === "RESTORED_OR_TEST")) bad.push(`${n.id} guard ${g} != ${want}`);
  }
  expect(bad).toEqual([]);
  expect(notes).toHaveLength(50);
});
