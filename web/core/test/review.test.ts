import { expect, test } from "vitest";
import { secondOpinionPayload, closeCheckPayload, rulePackText, deadlineText } from "../src";

const f = { id: "f1", comp: "sprinkler_head", loc: "2nd fl corridor", cls: "noncritical" as const, rule: "NC-ESC-01", text: "3 escs missing, gate code 4471", note: "3 escs missing 2nd fl. gate code 4471, super 305-555-0142", rev: 0, guardState: "NONE" };

test("second opinion payload is masked and carries the full rule pack", () => {
  const p = secondOpinionPayload(f, "wet system, light hazard, fully sprinklered", [{ id: "c", component: "fdc", pattern: "pin 9911 box", correctedClass: "noncritical", ruleId: "NC-FDC-01", reason: "r" }]);
  expect(p).not.toContain("4471");
  expect(p).not.toContain("305-555-0142");
  expect(p).not.toContain("9911");
  expect(p).toContain("[CODE-1]");
  expect(p).toContain("NC-ACC-01|noncritical");
  expect(p).toContain("69A-46.041(4)(a)");
  expect(p).toContain('"id":"f1"');
});

test("close check payload: report + history, masked", () => {
  const p = closeCheckPayload([f], [{ id: "h-2025-1", inspectionDate: "2025-11-12", rule: "NC-ESC-01", class: "noncritical", component: "sprinkler_head", location: "2nd floor east corridor", text: "Two escutcheons missing", status: "open" }], "ctx", []);
  expect(p).toContain("h-2025-1");
  expect(p).not.toContain("4471");
  expect(p).toMatch(/REPORT \(masked\):\n\[/);
});

test("rule pack and deadline text", () => {
  expect(rulePackText().split("\n")).toHaveLength(29);
  expect(deadlineText()).toContain("impairment: tag RED");
});

import { acceptProposal, deadlines, parseReview, proposalsFrom } from "../src";
test("review edge branches", () => {
  const s = { cls: "critical" as const, rule: "CR-HD-01", rev: 0, foundAt: "2026-03-24T14:00:00.000Z", repeatOf: null, escalations: [], deadlines: deadlines("critical", "FL", "2026-03-24T14:00:00.000Z") };
  const base = { findingId: "f", from: null, to: null, escalation: false, adviceOnly: false, stale: false, cite: null, reason: "", label: "" };
  expect(acceptProposal(s, { ...base, type: "NOTE" }, "x").reason).toBe("nothing to apply");
  expect(acceptProposal(s, { ...base, type: "CLASS", to: "critical" }, "x").reason).toBe("not an escalation");
  expect(acceptProposal(s, { ...base, type: "RULE", to: "CR-OBS-01" }, "x").state.cls).toBe("critical");
  expect(parseReview("{bad}").errors).toEqual(["invalid JSON"]);
  expect(parseReview('{"kind":"CLOSE_CHECK","items":[{"findingId":"f","action":"CHANGE_CLASS","proposedClass":"huge"}, null]}').errors).toHaveLength(2);
  expect(parseReview('{"kind":"CLOSE_CHECK"}').doc?.items).toEqual([]);
  const doc = { kind: "CLOSE_CHECK" as const, summary: "", items: [{ findingId: "f", action: "ADD_NOTE", reason: "" }, { findingId: "f", action: "CHANGE_RULE", proposedRule: "NC-SPR-01", reason: "r" }, { findingId: "f", action: "FLAG_REPEAT", reason: "no id" }] };
  const p = proposalsFrom(doc, { f: { rev: 0, cls: "critical", rule: "CR-HD-01" } }, {});
  expect(p).toHaveLength(1);
  expect(p[0].adviceOnly).toBe(true);
});
