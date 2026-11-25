// Every golden vector in /spec/golden re-run against the TS core. Same files drive Swift and Kotlin.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  fmt, estimateTokens, mask, parseEvidence, compileCard, cardText, callElement, parseCall, buildCallPrompt, mockCall, mockCloud,
  parseRecheck, outcome, recordCheck, queueRow, queueOrder, recheckPayload, recordPayload, compilePayload, toCsv, parseRecord,
} from "../src";

const dir = path.resolve(__dirname, "../../../spec/golden");
const T = (x: unknown) => JSON.parse(JSON.stringify(x));
const areas: Record<string, (c: any) => unknown> = {
  fmt: (c) => ({ text: fmt(c.input.value) }),
  tokens: (c) => ({ tokens: estimateTokens(c.input.text) }),
  mask: (c) => { const r = mask(c.input.text); return { text: r.text, counts: r.counts }; },
  evidence: (c) => { const r = parseEvidence(c.input.note); return { measurements: r.measurements, location: r.location }; },
  card: (c) => { const text = cardText(compileCard(c.input.pack, c.input.card)); return { text, tokens: estimateTokens(text) }; },
  call: (c) => callElement(compileCard(c.input.pack, c.input.card), c.input.note, c.input.modelRaw === null ? null : parseCall(c.input.modelRaw).call, c.input.attachments),
  reading: (c) => { const r = callElement(compileCard(c.input.pack, c.input.card), c.input.note, c.input.modelRaw === null ? null : parseCall(c.input.modelRaw).call); return { cs: r.cs, defect: r.defect, label: r.confidence.label, ask: r.ask, measurements: r.measurements }; },
  prompt: (c) => { const p = buildCallPrompt(compileCard(c.input.pack, c.input.card), c.input.note); return { text: p.text, budget: p.budget, defects: p.card.defects.map((d) => d.id) }; },
  parse: (c) => parseCall(c.input.raw),
  mock: (c) => mockCall(buildCallPrompt(compileCard(c.input.pack, c.input.card), c.input.note).text, c.input.note),
  mockCloud: (c) => mockCloud(recheckPayload(c.input.call.pack, c.input.call, c.input.note, []), c.input.kind),
  recheck: (c) => { const r = parseRecheck(c.input.raw); return { ...r, outcome: outcome(c.input.call, r.doc) }; },
  record: (c) => ({ issues: recordCheck("bridge", c.input) }),
  queue: (c) => c.fn === "row" ? queueRow(c.input.calls, Array.from({ length: c.input.issues }, () => ({ kind: "RECORD_BLANK", elementId: null, item: "B.C.08", text: "x" })) as any) : { order: queueOrder(c.input.rows) },
  payload: (c) => { const i = c.input; return { text: i.kind === "recheck" ? recheckPayload(i.pack, i.a, i.b, i.history) : i.kind === "record" ? recordPayload(i.pack, i.a, i.b, i.history) : compilePayload(compileCard(i.pack, i.a), i.b) }; },
  csv: (c) => ({ csv: toCsv(c.input.rows) }),
  recordParse: (c) => parseRecord(c.input.raw),
};

const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "inputs.json");
test("every golden area has a runner", () => { for (const f of files) expect(Object.keys(areas)).toContain(f.replace(".json", "")); });
for (const f of files) {
  const g = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  describe(`golden ${g.area}`, () => { for (const c of g.cases) test(c.id, () => expect(T(areas[g.area](c))).toEqual(c.expected)); });
}
