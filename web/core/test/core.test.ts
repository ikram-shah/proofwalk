import { describe, expect, test } from "vitest";
import { compileCard, liveCall, runCall, MockProvider, FixtureProvider, fixtureKey, sha256, mask, trustedConstant, buildCallPrompt, SPEC, RC_DEFAULTS, PACKS, type InferenceProvider } from "../src";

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
  test("packs load", () => { expect(Object.keys(PACKS)).toEqual(["bridge", "nspire"]); });
});
