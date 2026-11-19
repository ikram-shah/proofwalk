import { describe, expect, test } from "vitest";
import { buildStructurePrompt, capture, MockProvider, FixtureProvider, fixtureKey, sha256, mask, trustedConstant, matchComponents, guard, mockReview, mockStructure, applyTechAnswer, ruleById, moreSevere, contextLine, notice, fillTemplate, RC_DEFAULTS, SPEC, type InferenceProvider, type CompanyRule } from "../src";

const ctx = { systemType: "wet", occupancyHazard: "light", sprinklered: "full" as const };

describe("sha256", () => {
  test("known vectors", () => {
    expect(sha256("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256("a".repeat(1000))).toBe("41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3");
  });
});

describe("prompt builder", () => {
  test("fits budget and includes all parts", () => {
    const p = buildStructurePrompt("3 escs missing 2nd fl corridor", ctx);
    expect(p.budget.status).toBe("OK");
    expect(p.budget.total).toBeLessThan(4000);
    expect(p.text).toContain("NC-ESC-01|noncritical|sprinkler_head");
    expect(p.text).toContain("NOTE: 3 escs missing 2nd fl corridor");
    expect(p.text).toContain("CONTEXT: wet system, light hazard, fully sprinklered");
    expect(p.fewshotIds[0]).toBe("FS-01");
    expect(p.promptVersion).toBe(SPEC.promptVersion);
  });
  test("company rules injected, matched component first, capped at 5", () => {
    const company: CompanyRule[] = Array.from({ length: 7 }, (_, i) => ({ id: `cr${i}`, component: i === 6 ? "fdc" : "gauge", pattern: `p${i}`, correctedClass: "noncritical", ruleId: "NC-FDC-01", reason: "r" }));
    const p = buildStructurePrompt("fdc caps missing", ctx, company);
    expect(p.companyIds[0]).toBe("cr6");
    expect(p.companyIds.length).toBe(5);
    expect(p.text).toContain("COMPANY RULES");
  });
  test("long note is split, never sent", async () => {
    const note = "valve sign missing at riser room. ".repeat(60);
    const r = await capture({ note, context: ctx, provider: new MockProvider() });
    expect(r.status).toBe("SPLIT_NOTE");
    expect(r.inference).toBeNull();
  });
  test("context line variants", () => {
    expect(contextLine({ systemType: "dry", occupancyHazard: "ordinary_1", sprinklered: "partial" })).toBe("dry system, ordinary hazard 1, partially sprinklered");
    expect(contextLine({ systemType: "wet", occupancyHazard: "storage", sprinklered: "full" })).toBe("wet system, storage hazard, fully sprinklered");
  });
});

describe("capture loop", () => {
  test("impairment from guard even when model returns nothing", async () => {
    const empty: InferenceProvider = { name: "MOCK", structure: async () => ({ json: '{"f":[]}', source: "ON_DEVICE", modelId: "x", latencyMs: 1, bytesSent: 0, providerName: "MOCK" }), review: async () => { throw new Error("no"); } };
    const r = await capture({ note: "main ctrl vlv clsd no tag", context: ctx, provider: empty });
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0].finalClass).toBe("impairment");
    expect(r.findings[0].fromGuard).toBe(true);
  });
  test("model cannot downgrade guard", async () => {
    const low: InferenceProvider = { name: "MOCK", structure: async () => ({ json: '{"f":[{"comp":"control_valve","loc":"riser","cls":"observation","rule":"OBS-GEN-01","text":"valve closed","ask":null}]}', source: "ON_DEVICE", modelId: "x", latencyMs: 1, bytesSent: 0, providerName: "MOCK" }), review: async () => { throw new Error("no"); } };
    const r = await capture({ note: "OS&Y closed", context: ctx, provider: low });
    expect(r.findings[0].finalClass).toBe("impairment");
    expect(r.findings[0].modelClass).toBe("observation");
    expect(r.findings[0].guardRaised).toBe(true);
  });
  test("ambiguous needs tech, tech answer resolves", async () => {
    const r = await capture({ note: "OS&Y cracked open", context: ctx, provider: new MockProvider() });
    expect(r.followUp?.kind).toBe("GUARD_CONFIRM");
    expect(r.findings[0].confidence.label).toBe("NEEDS_CALL");
    const r2 = await capture({ note: "OS&Y cracked open", context: ctx, provider: new MockProvider(), techAnswer: "RESTORED" });
    expect(r2.guard.state).toBe("RESTORED_OR_TEST");
    const r3 = await capture({ note: "OS&Y cracked open", context: ctx, provider: new MockProvider(), techAnswer: "STILL_CLOSED" });
    expect(r3.guard.state).toBe("ACTIVE");
  });
  test("follow-up answer appended as new single-turn call", async () => {
    const r = await capture({ note: "3 escs missing", context: ctx, provider: new MockProvider(), followUpAnswer: "2nd floor corridor" });
    expect(r.note).toBe("3 escs missing\nTech answer: 2nd floor corridor");
    expect(r.prompt?.text).toContain("Tech answer: 2nd floor corridor");
  });
  test("provider error is surfaced, guard still runs", async () => {
    const bad: InferenceProvider = { name: "MOCK", structure: async () => { throw new Error("BUSY"); }, review: async () => { throw new Error("no"); } };
    const r = await capture({ note: "fire pump off", context: ctx, provider: bad });
    expect(r.status).toBe("ERROR");
    expect(r.error).toBe("BUSY");
    expect(r.findings[0].finalClass).toBe("impairment");
  });
  test("invalid model output -> Needs your call, raw kept", async () => {
    const junk: InferenceProvider = { name: "MOCK", structure: async () => ({ json: "I think the valve is fine", source: "ON_DEVICE", modelId: "x", latencyMs: 1, bytesSent: 0, providerName: "MOCK" }), review: async () => { throw new Error("no"); } };
    const r = await capture({ note: "3 escs missing", context: ctx, provider: junk });
    expect(r.schemaValid).toBe(false);
    expect(r.rawText).toContain("valve is fine");
  });
  test("applyTechAnswer null is identity", () => { const g = guard("valve cracked open"); expect(applyTechAnswer(g, null)).toBe(g); });
});

describe("mock provider", () => {
  test("labelled MOCK and schema valid", async () => {
    const r = await new MockProvider().structure("", "2nd fl corridor 3 escs missing. fdc caps missing east wall. 5 yr internal not done", "PREFER_ON_DEVICE");
    expect(r.source).toBe("MOCK");
    const f = JSON.parse(r.json).f;
    expect(f.map((x: any) => x.rule)).toEqual(["NC-ESC-01", "NC-FDC-01", "OBS-5YR-01"]);
    expect(f[0].loc).toBe("2nd fl corridor");
  });
  test("restored sentence produces no finding", () => { expect(mockStructure("aux drain closed after test. OS&Y closed for test").f).toHaveLength(0); });
  test("at most 3 findings", () => { expect(mockStructure("3 escs missing. fdc caps missing. gauge broken. spare cab empty").f).toHaveLength(3); });
  test("review: second opinion and close check", async () => {
    const so = JSON.parse((await new MockProvider().review(trustedConstant('DRAFT FINDING:\n{"id":"f1","rule":"NC-ESC-01"}'), "SECOND_OPINION")).json);
    expect(so.items[0].action).toBe("CONFIRM");
    const cc = mockReview('HISTORY (prior inspections):\n[{"id":"h1","rule":"NC-ESC-01","status":"open","date":"2025-03"},{"id":"h2","rule":"IMP-CV-01","status":"corrected"}]\n\nREPORT (masked):\n[{"id":"f1","rule":"NC-ESC-01"},{"id":"f2","rule":"IMP-CV-01"}]', "CLOSE_CHECK");
    expect(cc.items).toHaveLength(1);
    expect(cc.items[0].repeatOf).toBe("h1");
    expect(cc.greenTagAllowed).toBe(false);
    expect(mockReview("REPORT (masked):\n[broken", "CLOSE_CHECK").items).toEqual([]);
  });
});

describe("fixture provider", () => {
  test("replays by key, misses throw", async () => {
    const key = fixtureKey("p1", "gemini-3.5-flash-lite", "PROMPT");
    const fp = new FixtureProvider([{ key, promptVersion: "p1", model: "gemini-3.5-flash-lite", source: "IN_CLOUD", json: '{"f":[]}', latencyMs: 812 }], "p1", "gemini-3.5-flash-lite", "gemini-3.8-flash");
    expect(fp.has("PROMPT")).toBe(true);
    const r = await fp.structure("PROMPT", "", "PREFER_ON_DEVICE");
    expect(r.source).toBe("FIXTURE");
    expect(r.modelId).toContain("recorded IN_CLOUD");
    await expect(fp.structure("OTHER", "", "PREFER_ON_DEVICE")).rejects.toThrow("fixture miss");
    await expect(fp.review(trustedConstant("x"), "CLOSE_CHECK")).rejects.toThrow();
    expect(fp.has("x", "CLOSE_CHECK")).toBe(false);
  });
});

describe("misc", () => {
  test("components from note and guard", () => {
    expect(matchComponents("fdc caps missing, gauge broken")).toEqual(["fdc", "gauge"]);
    expect(matchComponents("tamper bypassed", guard("tamper bypassed"))).toContain("tamper_switch");
  });
  test("rules helpers", () => { expect(ruleById("NOPE")).toBeUndefined(); expect(moreSevere("noncritical", "critical")).toBe("critical"); expect(moreSevere("impairment", "critical")).toBe("impairment"); });
  test("mask replacement offsets", () => { const r = mask("pin 1234"); expect(r.replacements[0]).toMatchObject({ kind: "CODE", token: "[CODE-1]" }); });
  test("notice blanks", () => { expect(fillTemplate("{{a}}-{{b}}", { a: "x", b: "" })).toBe("x-[b]"); expect(notice("owner", {}).subject).toContain("[buildingAlias]"); });
  test("remote config defaults match spec", () => { expect(RC_DEFAULTS.max_findings).toBe(SPEC.maxFindings); expect(RC_DEFAULTS.max_output_tokens).toBe(SPEC.maxOutputTokens); expect(RC_DEFAULTS.prompt_version).toBe(SPEC.promptVersion); });
});
