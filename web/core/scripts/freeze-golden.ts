// Freeze golden vectors from the TS reference after checking every hand expectation.
// Run: npx vite-node web/core/scripts/freeze-golden.ts   (fails if any hand expectation disagrees)
import fs from "node:fs";
import path from "node:path";
import { guard, mask, confidence, estimateTokens, planBudget, deadlines, escalate, countdown, toCsv, notice, parseFindings, applyGuard, chooseFollowUp, splitNote, proposalsFrom, acceptProposal, greenTagAllowed, parseReview, type Cls, type DraftFinding } from "../src";

const dir = path.resolve(__dirname, "../../../spec/golden");
const inp = JSON.parse(fs.readFileSync(path.join(dir, "inputs.json"), "utf8"));
const mismatches: string[] = [];
const write = (area: string, cases: unknown[]) => fs.writeFileSync(path.join(dir, `${area}.json`), JSON.stringify({ area, version: "1", cases }, null, 1) + "\n");
const check = (id: string, got: string, want?: string) => { if (want !== undefined && got !== want) mismatches.push(`${id}: got ${got}, expected ${want}`); };

write("guard", inp.guard.map(([id, note, want]: [string, string, string]) => { const r = guard(note); check(id, r.state, want); return { id, input: { note }, expected: r }; }));
write("mask", inp.mask.map(([id, text]: [string, string]) => { const r = mask(text); return { id, input: { text }, expected: { text: r.text, counts: r.counts } }; }));
write("confidence", inp.confidence.map(([id, i, want]: [string, any, string]) => { const r = confidence(i); check(id, r.label, want); return { id, input: i, expected: r }; }));
write("tokens", inp.tokens.map(([id, text]: [string, string]) => ({ id, input: { text }, expected: { tokens: estimateTokens(text) } })));
write("budget", inp.budget.map(([id, i, want]: [string, any, string]) => { const r = planBudget(i); check(id, r.status, want); return { id, input: i, expected: r }; }));
write("deadlines", [
  ...inp.deadlines.map(([id, i]: [string, any]) => ({ id, fn: "deadlines", input: i, expected: deadlines(i.cls, i.jurisdiction, i.foundAt, i.correctedAt) })),
  ...inp.escalate.map(([id, i]: [string, any]) => {
    const base = deadlines(i.from as Cls, i.jurisdiction, i.foundAt);
    const r = escalate(base, i.to as Cls, i.jurisdiction, i.foundAt);
    if (base.owner && r.owner && Date.parse(r.owner.dueAt) > Date.parse(base.owner.dueAt)) mismatches.push(`${id}: owner clock extended`);
    if (base.ahj && r.ahj && Date.parse(r.ahj.dueAt) > Date.parse(base.ahj.dueAt)) mismatches.push(`${id}: ahj clock extended`);
    return { id, fn: "escalate", input: i, expected: r };
  }),
  ...inp.countdown.map(([id, i]: [string, any]) => ({ id, fn: "countdown", input: i, expected: { text: countdown(i.dueAt, i.now) } })),
]);
write("csv", inp.csv.map(([id, rows]: [string, any]) => ({ id, input: { rows }, expected: { csv: toCsv(rows) } })));
write("notice", inp.notice.map(([id, kind, slots]: [string, any, any]) => ({ id, input: { kind, slots }, expected: notice(kind, slots) })));
write("parse", inp.parse.map(([id, raw]: [string, string]) => { const r = parseFindings(raw); return { id, input: { raw }, expected: { ok: r.ok, doc: r.doc, errors: r.errors } }; }));
write("applyGuard", inp.applyGuard.map(([id, note, f]: [string, string, any]) => ({ id, input: { note, findings: f }, expected: applyGuard(f, guard(note)).map((x) => ({ finding: x.f, guardState: x.span ? x.span.state : "NONE", raised: x.raised, injected: x.injected })) })));
write("followUp", inp.followUp.map(([id, fs_]: [string, any]) => ({ id, input: { findings: fs_ }, expected: chooseFollowUp(fs_ as DraftFinding[]) })));
write("splitNote", inp.splitNote.map(([id, note, max]: [string, string, number]) => ({ id, input: { note, maxTokens: max }, expected: { parts: splitNote(note, max) } })));

const T = (x: any) => JSON.parse(JSON.stringify(x));
const acceptIn = (s0: any) => ({ ...s0, deadlines: deadlines(s0.cls, "FL", s0.foundAt) });
write("review", [
  ...inp.review.proposals.map(([id, doc, f, b]: any) => ({ id, fn: "proposals", input: { doc, findings: f, baseRevs: b }, expected: T(proposalsFrom(doc, f, b)) })),
  ...inp.review.accept.map(([id, s0, p]: any) => { const r = acceptProposal(acceptIn(s0), p, "2026-03-25T09:00:00.000Z"); if (r.ok && r.state.deadlines.owner && acceptIn(s0).deadlines.owner && Date.parse(r.state.deadlines.owner.dueAt) > Date.parse(acceptIn(s0).deadlines.owner.dueAt)) mismatches.push(id + ": clock extended"); return { id, fn: "accept", input: { state: s0, proposal: p, now: "2026-03-25T09:00:00.000Z" }, expected: T(r) }; }),
  ...inp.review.green.map(([id, h, c]: any) => ({ id, fn: "green", input: { history: h, currentClasses: c }, expected: { allowed: greenTagAllowed(h, c) } })),
  ...inp.review.parse.map(([id, raw]: any) => ({ id, fn: "parse", input: { raw }, expected: T(parseReview(raw)) })),
]);
const n = fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "inputs.json").reduce((s, f) => s + JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).cases.length, 0);
if (mismatches.length) { console.error("HAND EXPECTATION MISMATCHES:\n" + mismatches.join("\n")); process.exit(1); }
console.log(`golden: ${n} vectors frozen`);
