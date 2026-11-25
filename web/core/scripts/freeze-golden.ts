// Freeze golden vectors from the TS reference after checking every hand expectation in spec/golden/inputs.json.
// Run: npx vite-node web/core/scripts/freeze-golden.ts   (fails if any hand expectation disagrees)
import fs from "node:fs";
import path from "node:path";
import {
  fmt, estimateTokens, mask, parseEvidence, compileCard, cardText, callElement, parseCall, buildCallPrompt, mockCall, mockCloud,
  parseRecheck, outcome, recordCheck, queueRow, queueOrder, recheckPayload, recordPayload, compilePayload, toCsv, parseRecord,
} from "../src";

const dir = path.resolve(__dirname, "../../../spec/golden");
const inp = JSON.parse(fs.readFileSync(path.join(dir, "inputs.json"), "utf8"));
const mismatches: string[] = [];
const T = (x: unknown) => JSON.parse(JSON.stringify(x));
const write = (area: string, cases: unknown[]) => fs.writeFileSync(path.join(dir, `${area}.json`), JSON.stringify({ area, version: "2", cases: T(cases) }, null, 1) + "\n");
const check = (id: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) mismatches.push(`${id}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); };

write("fmt", inp.fmt.flatMap(([id, vs]: [string, number[]]) => vs.map((v, i) => ({ id: `${id}.${i}`, input: { value: v }, expected: { text: fmt(v) } }))));
write("tokens", inp.tokens.map(([id, text]: [string, string]) => ({ id, input: { text }, expected: { tokens: estimateTokens(text) } })));
write("mask", inp.mask.map(([id, text]: [string, string]) => { const r = mask(text); return { id, input: { text }, expected: { text: r.text, counts: r.counts } }; }));
write("evidence", inp.evidence.map(([id, note]: [string, string]) => { const r = parseEvidence(note); return { id, input: { note }, expected: { measurements: r.measurements, location: r.location } }; }));
write("card", inp.card.map(([id, pack, input]: any) => { const c = compileCard(pack, input); const text = cardText(c); return { id, input: { pack, card: input }, expected: { text, tokens: estimateTokens(text) } }; }));
write("call", inp.call.map(([id, pack, input, note, raw, attachments, hand]: any) => {
  const card = compileCard(pack, input);
  const parsed = raw === null ? null : parseCall(raw);
  const r = callElement(card, note, parsed?.call ?? null, attachments);
  check(id, [r.cs, r.confidence.label, r.primary], hand);
  return { id, input: { pack, card: input, note, modelRaw: raw, attachments }, expected: r };
}));
write("prompt", inp.prompt.map(([id, pack, input, note]: any) => { const p = buildCallPrompt(compileCard(pack, input), note); return { id, input: { pack, card: input, note }, expected: { text: p.text, budget: p.budget, defects: p.card.defects.map((d) => d.id) } }; }));
write("reading", inp.reading.map(([id, pack, input, note, raw, want]: any) => {
  const r = callElement(compileCard(pack, input), note, raw === null ? null : parseCall(raw).call);
  check(id, r.cs, want);
  return { id, input: { pack, card: input, note, modelRaw: raw }, expected: { cs: r.cs, defect: r.defect, label: r.confidence.label, ask: r.ask, measurements: r.measurements } };
}));
write("parse", inp.parse.map(([id, raw]: [string, string]) => ({ id, input: { raw }, expected: parseCall(raw) })));
write("mock", inp.mock.map(([id, pack, input, note]: any) => { const p = buildCallPrompt(compileCard(pack, input), note); return { id, input: { pack, card: input, note }, expected: mockCall(p.text, note) }; }));
write("mockCloud", inp.mockCloud.map(([id, kind, call, note]: any) => ({ id, input: { kind, call, note }, expected: mockCloud(recheckPayload(call.pack, call, note, []), kind) })));
write("recheck", inp.recheck.map(([id, raw, call, want]: any) => { const r = parseRecheck(raw); const o = outcome(call, r.doc); check(id, o, want); return { id, input: { raw, call }, expected: { ...r, outcome: o } }; }));
write("record", inp.record.map(([id, b]: any) => ({ id, input: b, expected: { issues: recordCheck("bridge", b) } })));
write("queue", [
  ...inp.queue.map(([id, calls, n, want]: any) => { const issues = Array.from({ length: n }, () => ({ kind: "RECORD_BLANK", elementId: null, item: "B.C.08", text: "x" })); const r = queueRow(calls, issues as any); check(id, r.status, want); return { id, fn: "row", input: { calls, issues: n }, expected: r }; }),
  ...inp.order.map(([id, rows]: any) => ({ id, fn: "order", input: { rows }, expected: { order: queueOrder(rows) } })),
]);
write("payload", inp.payload.map(([id, kind, pack, a, b, hist]: any) => {
  const text = kind === "recheck" ? recheckPayload(pack, a, b, hist) : kind === "record" ? recordPayload(pack, a, b, hist) : compilePayload(compileCard(pack, a), b);
  if (/4471|7781|0147|Alvarez|Jordan Lee|Smith/.test(text)) mismatches.push(`${id}: unmasked secret or name in payload`);
  return { id, input: { kind, pack, a, b, history: hist }, expected: { text } };
}));
write("csv", inp.csv.map(([id, rows]: any) => ({ id, input: { rows }, expected: { csv: toCsv(rows) } })));
write("recordParse", inp.recordParse.map(([id, raw]: any) => ({ id, input: { raw }, expected: parseRecord(raw) })));

const n = fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "inputs.json").reduce((s, f) => s + JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).cases.length, 0);
if (mismatches.length) { console.error("HAND EXPECTATION MISMATCHES:\n" + mismatches.join("\n")); process.exit(1); }
console.log(`froze ${n} golden vectors`);
