import { describe, expect, test } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { guard, mask, confidence, estimateTokens, planBudget, deadlines, escalate, countdown, toCsv, notice, parseFindings, applyGuard, chooseFollowUp, splitNote, proposalsFrom, acceptProposal, greenTagAllowed, parseReview, type DraftFinding } from "../src";

const dir = path.resolve(__dirname, "../../../spec/golden");
const load = (a: string) => JSON.parse(fs.readFileSync(path.join(dir, `${a}.json`), "utf8")).cases as any[];

const runners: Record<string, (c: any) => unknown> = {
  guard: (c) => guard(c.input.note),
  mask: (c) => { const r = mask(c.input.text); return { text: r.text, counts: r.counts }; },
  confidence: (c) => confidence(c.input),
  tokens: (c) => ({ tokens: estimateTokens(c.input.text) }),
  budget: (c) => planBudget(c.input),
  deadlines: (c) => c.fn === "deadlines" ? deadlines(c.input.cls, c.input.jurisdiction, c.input.foundAt, c.input.correctedAt)
    : c.fn === "escalate" ? escalate(deadlines(c.input.from, c.input.jurisdiction, c.input.foundAt), c.input.to, c.input.jurisdiction, c.input.foundAt)
    : { text: countdown(c.input.dueAt, c.input.now) },
  csv: (c) => ({ csv: toCsv(c.input.rows) }),
  notice: (c) => notice(c.input.kind, c.input.slots),
  parse: (c) => { const r = parseFindings(c.input.raw); return { ok: r.ok, doc: r.doc, errors: r.errors }; },
  applyGuard: (c) => applyGuard(c.input.findings, guard(c.input.note)).map((x) => ({ finding: x.f, guardState: x.span ? x.span.state : "NONE", raised: x.raised, injected: x.injected })),
  followUp: (c) => chooseFollowUp(c.input.findings as DraftFinding[]),
  splitNote: (c) => ({ parts: splitNote(c.input.note, c.input.maxTokens) }),
  review: (c) => c.fn === "proposals" ? proposalsFrom(c.input.doc, c.input.findings, c.input.baseRevs)
    : c.fn === "accept" ? acceptProposal({ ...c.input.state, deadlines: deadlines(c.input.state.cls, "FL", c.input.state.foundAt) }, c.input.proposal, c.input.now)
    : c.fn === "green" ? { allowed: greenTagAllowed(c.input.history, c.input.currentClasses) } : parseReview(c.input.raw),
};

for (const [area, run] of Object.entries(runners)) {
  describe(`golden/${area}`, () => {
    for (const c of load(area)) test(c.id, () => expect(JSON.parse(JSON.stringify(run(c)))).toEqual(c.expected));
  });
}

test("golden count >= 120", () => {
  const n = fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "inputs.json").reduce((s, f) => s + load(f.replace(".json", "")).length, 0);
  expect(n).toBeGreaterThanOrEqual(120);
});
