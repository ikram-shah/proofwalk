import { describe, expect, test } from "vitest";
import { askOf, parseCall, parseVisit, visitHistory, draftVisit, compileCard, liveCall, runCall, MockProvider, FixtureProvider, fixtureKey, sha256, mask, trustedConstant, buildCallPrompt, SPEC, RC_DEFAULTS, PACKS, type InferenceProvider } from "../src";

const deck = compileCard("bridge", { structureId: "33-0142", bridgeName: "County Rd 18", elementId: "12", totalQty: 4200, fractureCritical: false, last: { year: 2024, cs: 1, qty: 0, defect: null, note: "No cracking noted." }, overrides: [] });

describe("sha256", () => {
  test("known vectors", () => {
    expect(sha256("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("live checklist (HANDOFF 5b demo)", () => {
  test("crack width turns amber, then ticks when typed", () => {
    const a = liveCall(deck, "unsealed map cracking span 2 near north joint, about 40 sf");
    expect(a.checklist.find((c) => c.key === "crack_width")?.present).toBe(false);
    expect(a.primary).toBe(4);
    const b = liveCall(deck, "unsealed map cracking span 2 near north joint, about 40 sf, widest 0.02 in");
    expect(b.checklist.find((c) => c.key === "crack_width")?.present).toBe(true);
    expect(b.cs).toBe(2);
    expect(b.change.text).toBe("Changed since 2024: was CS1.");
    expect(b.checklist.find((c) => c.key === "photo_scale")?.reason).toBe("change");
  });
  test("bearing section loss asks for remaining thickness", () => {
    const g = compileCard("bridge", { structureId: "33-0177", bridgeName: "SR 9", elementId: "107", totalQty: 960, fractureCritical: false, last: null, overrides: [] });
    const r = liveCall(g, "rust bleeding at bearing, some section loss at bottom flange");
    expect(r.cs).toBe(3);
    expect(r.primary).toBe(5);
  });
});

describe("guard in code", () => {
  test("the model can raise, never lower", async () => {
    const low: InferenceProvider = { name: "MOCK", call: async () => ({ json: '{"d":"1130","cs":1,"q":40,"m":[]}', source: "MOCK", modelId: "t", latencyMs: 0, bytesSent: 0, providerName: "MOCK" }), cloud: async () => { throw new Error("no"); } };
    const r = await runCall({ card: deck, note: "map cracking span 2, 0.07 in wide, 40 sf", provider: low });
    expect(r.result.cs).toBe(3);
    expect(r.result.raised).toBe(true);
    expect(r.result.confidence.checks.thresholdAgrees).toBe(false);
  });
  test("provider error falls back to the code call, labelled", async () => {
    const bad: InferenceProvider = { name: "MOCK", call: async () => { throw new Error("BUSY"); }, cloud: async () => { throw new Error("no"); } };
    const r = await runCall({ card: deck, note: "map cracking span 2", provider: bad });
    expect(r.status).toBe("ERROR");
    expect(r.result.confidence.label).toBe("NEEDS_CALL");
  });
  test("mock provider end to end", async () => {
    const r = await runCall({ card: deck, note: "map cracking span 2, 40 sf, 0.02 in", provider: new MockProvider() });
    expect(r.inference?.source).toBe("MOCK");
    expect(r.schemaValid).toBe(true);
    expect(r.result.defect).toBe("1130");
  });
});

describe("fixtures and masking", () => {
  test("fixture replay by key, miss throws", async () => {
    const p = buildCallPrompt(deck, "x");
    const fx = new FixtureProvider([{ key: fixtureKey(SPEC.promptVersion, RC_DEFAULTS.model_routine, p.text), promptVersion: SPEC.promptVersion, model: RC_DEFAULTS.model_routine, source: "ON_DEVICE", json: "{}", latencyMs: 5 }], SPEC.promptVersion, RC_DEFAULTS.model_routine, RC_DEFAULTS.model_review);
    expect(fx.has(p.text)).toBe(true);
    expect((await fx.call(p.text, "x", "PREFER_ON_DEVICE")).source).toBe("FIXTURE");
    await expect(fx.cloud(trustedConstant("y"), "RECHECK")).rejects.toThrow("fixture miss");
  });
  test("names after a role word are masked", () => { expect(mask("Inspector Jordan Lee").text).toBe("Inspector [NAME-1]"); });
  test("packs load", () => { expect(Object.keys(PACKS)).toEqual(Object.keys(SPEC.files.packs)); });
});

describe("visit report and follow-up question", () => {
  test("askOf reads the model's question, ignores junk", () => {
    expect(askOf('{"d":"1130","cs":2,"q":40,"m":[3],"a":"How wide is the widest crack in span 2?"}')).toBe("How wide is the widest crack in span 2?");
    expect(askOf('{"d":"1130","cs":2,"q":40,"m":[]}')).toBeNull();
    expect(askOf('{"a":""}')).toBeNull();
    expect(parseCall('{"d":"1130","cs":2,"q":40,"m":[3],"a":"x"}').ok).toBe(true);
  });
  test("parseVisit keeps record issues and adds changes, links, repairs", () => {
    const r = parseVisit(JSON.stringify({ changes: [{ elementId: "12", dir: "WORSE", text: "Deck: Good in 2020, Fair today." }, { bad: 1 }], links: [{ elements: ["300", "310"], text: "Joint leaks on bearing." }],
      issues: [{ kind: "RECORD_BLANK", elementId: null, item: "B.C.08", text: "Blank." }], repairs: [{ elementId: "300", action: "Reseal joint", why: "Leaking.", when: "SOON" }, { elementId: "12", action: "Seal deck", when: "LATER" }], narrative: "ok" }));
    expect(r.ok).toBe(true);
    expect(r.report!.changes).toHaveLength(1);
    expect(r.report!.links[0].elements).toEqual(["300", "310"]);
    expect(r.report!.issues).toHaveLength(1);
    expect(r.report!.repairs.map((x) => x.when)).toEqual(["SOON", "PLAN"]);
    expect(parseVisit("nope").report).toBeNull();
  });
  test("visitHistory tags each line with its part", () => {
    const h = visitHistory([{ elementId: "12", year: 2024, cs: 2, qty: 10, defect: null, note: "b" }, { elementId: "12", year: 2020, cs: 1, qty: 0, defect: null, note: "a" }]);
    expect(h.map((x) => x.note)).toEqual(["[12] a", "[12] b"]);
  });
  test("draftVisit finds the trend, the joint link and ranks repairs", () => {
    const calls = [{ elementId: "12", cs: 2, q: 40, note: "" }, { elementId: "300", cs: 3, q: 20, note: "" }, { elementId: "310", cs: 2, q: 1, note: "" }];
    const hist = [{ elementId: "12", year: 2020, cs: 1, qty: 0, defect: null, note: "" }, { elementId: "12", year: 2022, cs: 1, qty: 0, defect: null, note: "" }, { elementId: "300", year: 2022, cs: 2, qty: 10, defect: null, note: "" }];
    const v = draftVisit("bridge", calls, hist, []);
    expect(v.changes.find((c) => c.elementId === "12")?.dir).toBe("WORSE");
    expect(v.changes.find((c) => c.elementId === "12")?.text).toContain("Good in 2020");
    expect(v.links[0]?.elements[0]).toBe("300");
    expect(v.repairs[0].elementId).toBe("300");
    expect(v.repairs[0].when).toBe("SOON");
  });
});

describe("draftVisit for the video's bridge (Story Rd)", () => {
  test("the crack trend reads the widths and the joint repair ranks first", () => {
    const calls = [{ elementId: "215", cs: 3, q: 25, note: "Abutment one, vertical cracks, about 25 ft. Widest is 0.06 in.", defect: null },
      { elementId: "300", cs: 2, q: 8, note: "North joint, seal torn, dripping onto the bearings.", defect: null },
      { elementId: "310", cs: 2, q: 1, note: "Bearings, rust staining, no section loss.", defect: null }];
    const hist = [{ elementId: "215", year: 2022, cs: 2, qty: 10, defect: null, note: "Hairline vertical cracks at abutment 1." },
      { elementId: "215", year: 2024, cs: 2, qty: 15, defect: null, note: "Vertical cracks at abutment 1, about 0.02 in." },
      { elementId: "300", year: 2024, cs: 2, qty: 8, defect: null, note: "Joint dripping." }];
    const v = draftVisit("bridge", calls, hist, []);
    expect(v.changes.find((c) => c.elementId === "215")?.text).toContain("Widest crack: hairline in 2022, 0.02 in in 2024, 0.06 in today.");
    expect(v.repairs.map((r) => r.elementId)).toEqual(["300", "215", "310"]);
    expect(v.repairs[0].action).toBe("Reseal the joint");
    expect(v.repairs[0].when).toBe("SOON");
  });
});
