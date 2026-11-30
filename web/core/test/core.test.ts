import { describe, expect, test } from "vitest";
import { normalizeNote, askOf, callElement, parseCall, parseVisit, checkVisit, partIdsToWords, quantityChip, codeChangeLine, todayText, visitHistory, draftVisit, defectWord, compileCard, liveCall, runCall, MockProvider, FixtureProvider, fixtureKey, sha256, mask, trustedConstant, buildCallPrompt, SPEC, RC_DEFAULTS, PACKS, type InferenceProvider } from "../src";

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
  test("an on-device safety refusal goes to the cloud in hybrid mode, and to code when the cloud fails or the mode is device-only", async () => {
    const seen: string[] = [];
    const ok = { json: '{"d":"1130","cs":2,"q":40,"m":[]}', source: "IN_CLOUD" as const, modelId: "t", latencyMs: 0, bytesSent: 1, providerName: "MOCK" as const };
    const refuse: InferenceProvider = { name: "MOCK", call: async (_p, _n, mode) => { seen.push(mode); if (mode === "ONLY_IN_CLOUD") return ok; throw new Error("Response may contain sensitive or unsafe content"); }, cloud: async () => { throw new Error("no"); } };
    const r = await runCall({ card: deck, note: "map cracking span 2, 40 sf, 0.02 in", provider: refuse });
    expect(seen).toEqual(["PREFER_ON_DEVICE", "ONLY_IN_CLOUD"]);
    expect(r.status).toBe("OK"); expect(r.inference?.source).toBe("IN_CLOUD");
    seen.length = 0;
    const d = await runCall({ card: deck, note: "map cracking span 2", provider: refuse, mode: "ONLY_ON_DEVICE" });
    expect(seen).toEqual(["ONLY_ON_DEVICE"]); expect(d.status).toBe("ERROR");
    const offline: InferenceProvider = { name: "MOCK", call: async (_p, _n, mode) => { throw new Error(mode === "ONLY_IN_CLOUD" ? "network down" : "Response may contain sensitive or unsafe content"); }, cloud: async () => { throw new Error("no"); } };
    const o = await runCall({ card: deck, note: "map cracking span 2", provider: offline });
    expect(o.status).toBe("ERROR"); expect(o.error).toMatch(/unsafe content/); expect(o.result.confidence.label).toBe("NEEDS_CALL");
  });
  test("inspector shorthand is read as whole words", () => {
    const steel = compileCard("bridge", { structureId: "T", bridgeName: "T", elementId: "107", totalQty: 240, fractureCritical: false, last: null, overrides: [] });
    expect(liveCall(steel, "girder 4 end at abutment 2: pk rust, 2 ft").cs).toBe(3);
    expect(normalizeNote("exp rebar w/ SL, needs struct review").replace(/\s+/g, " ")).toBe("exposed rebar with section loss, needs structural review");
    expect(normalizeNote("slab spalled, 2 sf")).toBe("slab spalled, 2 sf");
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
    const tagged = parseVisit(JSON.stringify({ issues: [], narrative: "n", changes: [{ elementId: "12", dir: "WORSE", text: "[12] No cracking in 2024, map cracking today." }],
      links: [{ elements: ["300", "12"], text: "Leak at [300] stains the deck [12] below." }], repairs: [{ elementId: "300", action: "[300] Reseal the joint", when: "NOW" }] })).report!;
    expect(tagged.changes[0].text).toBe("No cracking in 2024, map cracking today.");
    expect(tagged.links[0].text).toBe("Leak stains the deck below."); // no pack given: the id and its preposition are dropped
    expect(tagged.repairs[0].action).toBe("Reseal the joint");
    const named = parseVisit(JSON.stringify({ issues: [], narrative: "n", links: [{ elements: ["300", "12"], text: "Leaking joint at element 300 above span 2 is causing map cracking in the deck at element 12." }, { elements: ["300", "310"], text: "Dripping at the north joint in element 300 is causing staining on the bearing pads below in element 310." }] })).report!;
    expect(named.links.map((l) => l.text)).toEqual(["Leaking joint above span 2 is causing map cracking in the deck.", "Dripping at the north joint is causing staining on the bearing pads below."]);
  });
  test("visitHistory tags each line with its part", () => {
    const h = visitHistory([{ elementId: "12", year: 2024, cs: 2, qty: 10, defect: null, note: "b" }, { elementId: "12", year: 2020, cs: 1, qty: 0, defect: null, note: "a" }]);
    expect(h.map((x) => x.note)).toEqual(["[12] a", "[12] b"]);
  });
  test("draftVisit finds the trend, the joint link and ranks repairs", () => {
    const calls = [{ elementId: "12", cs: 2, q: 40, note: "" }, { elementId: "300", cs: 3, q: 20, note: "Seal torn, leaking" }, { elementId: "310", cs: 2, q: 1, note: "" }];
    const hist = [{ elementId: "12", year: 2020, cs: 1, qty: 0, defect: null, note: "" }, { elementId: "12", year: 2022, cs: 1, qty: 0, defect: null, note: "" }, { elementId: "300", year: 2022, cs: 2, qty: 10, defect: null, note: "" }];
    const v = draftVisit("bridge", calls, hist, []);
    expect(v.changes.find((c) => c.elementId === "12")?.dir).toBe("WORSE");
    expect(v.changes.find((c) => c.elementId === "12")?.text).toContain("Good in 2020");
    expect(v.changes.find((c) => c.elementId === "12")?.text).toContain("Fair today (40 sf)");
    expect(v.changes.find((c) => c.elementId === "300")?.text).toContain("Fair in 2022 (10 ft)");
    expect(v.links[0]?.elements[0]).toBe("300");
    expect(v.repairs[0].elementId).toBe("300");
    expect(v.repairs[0].when).toBe("SOON");
  });
  test("a repair line names the defect the way the note does", () => {
    expect(defectWord("Delamination, spall or patched area", "spalls at pier 2 cap, 18 ft")).toBe("spall");
    expect(defectWord("Delamination, spall or patched area", "delam over 30 sf")).toBe("delamination");
    expect(defectWord("Efflorescence or rust staining", "rust stains on girder 3")).toBe("rust staining");
    expect(defectWord("Corrosion (steel)", "pack rust")).toBe("corrosion");
    const v = draftVisit("bridge", [{ elementId: "234", cs: 2, q: 18, note: "spalls at pier 2 cap, 18 ft, no exposed rebar", defect: "1080" }], [], []);
    expect(v.repairs[0].action).toBe("Fix the spall on the pier cap");
  });
});

describe("draftVisit: only a leaking joint is a cause, and a Severe part comes first", () => {
  test("a joint with debris only, or a dry one, links nothing", () => {
    const below = { elementId: "215", cs: 3, q: 26, note: "Cracks wider, dry, look like settlement", defect: "1130" };
    for (const joint of [{ elementId: "300", cs: 2, q: 20, note: "Debris in the joint, seal intact", defect: "2350" },
      { elementId: "300", cs: 2, q: 20, note: "Seal torn, no water below", defect: null }]) {
      const v = draftVisit("bridge", [joint, below], [], []);
      expect(v.links.length).toBe(0);
      expect(v.repairs[0].elementId).toBe("215");
    }
  });
  test("a leaking joint over a Severe girder: the girder ranks first, the joint next", () => {
    const calls = [{ elementId: "300", cs: 2, q: 12, note: "Seal torn, leaking onto the girder end", defect: "2310" },
      { elementId: "109", cs: 4, q: 12, note: "Large spall, two strands broken", defect: "1080" }];
    const v = draftVisit("bridge", calls, [], []);
    expect(v.links[0]?.elements).toEqual(["300", "109"]);
    expect(v.repairs.map((r) => [r.elementId, r.when])).toEqual([["109", "NOW"], ["300", "NOW"]]);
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

describe("a crack width in millimetres settles an over-rated call", () => {
  const card = compileCard("bridge", { structureId: "T", bridgeName: "T", elementId: "215", totalQty: 240, fractureCritical: false, last: null, overrides: [] });
  const model = { d: "1130", cs: 3, q: null, m: [], a: "" };
  test("0.2 mm is a hairline crack: the model's Poor comes down to Good, as CHECK", () => {
    for (const note of ["shrinkage cracks, abut 2 near wingwall, 0.2 mm wide, 12 ft", "fine cracks, w=0.2mm, 12 sf"]) {
      const r = callElement(card, note, model);
      expect(r.cs).toBe(1);
      expect(r.lowered).toBe(true);
      expect(r.confidence.label).not.toBe("READY");
    }
  });
  test("an inch width, a severity word or a wider mm reading keeps the model's call", () => {
    expect(callElement(card, "shrinkage cracks, 0.2 in wide, 12 ft", model).cs).toBe(3);
    expect(callElement(card, "cracks 0.2 mm wide with rust staining and efflorescence, 12 ft", model).cs).toBe(3);
    expect(callElement(card, "cracks 2 mm wide, 12 ft", model).cs).toBe(3);
  });
});

describe("visit report: today's ratings win", () => {
  const today = [{ elementId: "12", cs: 2 }, { elementId: "300", cs: 2 }, { elementId: "215", cs: 3 }];
  const last = { "12": 1, "300": 2, "215": 2 };
  const rep = (over: Partial<{ changes: any[]; links: any[]; repairs: any[]; narrative: string }>) => parseVisit(JSON.stringify({ issues: [], narrative: "Deck went from Good to Fair; the joint leaks onto the abutment.",
    changes: [{ elementId: "12", dir: "WORSE", text: "The deck went from Good in 2024 to Fair today." }], links: [], repairs: [{ elementId: "300", action: "Reseal the joint", why: "It leaks onto the abutment.", when: "SOON" }], ...over }), "bridge").report!;
  test("the payload lists today's ratings in words as final", () => {
    expect(todayText("bridge", today)).toBe("[12] Deck, reinforced concrete: Fair (CS2)\n[300] Joint, strip seal: Fair (CS2)\n[215] Abutment, reinforced concrete: Poor (CS3)");
  });
  test("a sound report passes", () => { expect(checkVisit("bridge", rep({}), today, last)).toEqual([]); });
  test("'the deck remained Good' when it was rated Fair today is rejected", () => {
    expect(checkVisit("bridge", rep({ changes: [{ elementId: "12", dir: "SAME", text: "The deck remained Good, as in 2024." }] }), today, last).length).toBeGreaterThan(0);
    expect(checkVisit("bridge", rep({ narrative: "Overall the deck remained Good this visit." }), today, last)[0]).toMatch(/deck: says Good, rated Fair/);
    expect(checkVisit("bridge", rep({ changes: [{ elementId: "12", dir: "WORSE", text: "Deck: Good today." }] }), today, last).length).toBe(1);
  });
  test("past years may name other conditions", () => {
    expect(checkVisit("bridge", rep({ changes: [{ elementId: "215", dir: "WORSE", text: "The abutment remained Fair in 2022 and 2024, and is Poor today." }] }), today, last)).toEqual([]);
  });
  test("a direction against today's rating is rejected", () => {
    expect(checkVisit("bridge", rep({ changes: [{ elementId: "12", dir: "SAME", text: "No change on the deck." }] }), today, last)[0]).toMatch(/SAME, but Good last time and Fair today/);
  });
  test("a broken phrase ('from has caused') is rejected; named parts fix it at the source", () => {
    const raw = { elements: ["300", "215"], text: "Leakage from element 300 has caused cracking at the abutment." };
    const dropped = parseVisit(JSON.stringify({ issues: [], narrative: "n", links: [raw] })).report!;
    expect(dropped.links[0].text).toBe("Leakage has caused cracking at the abutment."); // no pack: the id and its preposition go
    const broken = parseVisit(JSON.stringify({ issues: [], narrative: "n", links: [{ ...raw, text: "Leakage from has caused cracking at the abutment." }] }), "bridge").report!;
    expect(checkVisit("bridge", broken, today, last)[0]).toMatch(/broken phrase/);
    const named = parseVisit(JSON.stringify({ issues: [], narrative: "n", links: [raw] }), "bridge").report!;
    expect(named.links[0].text).toBe("Leakage from the joint has caused cracking at the abutment.");
    expect(checkVisit("bridge", named, today, last)).toEqual([]);
  });
  test("part ids become words, and an id right after its own word is dropped", () => {
    expect(partIdsToWords("Leak at [300] stains the deck [12] below.", "bridge")).toBe("Leak at the joint stains the deck below.");
    expect(partIdsToWords("Leaking joint at element 300 above span 2.", "bridge")).toBe("Leaking joint above span 2.");
    expect(partIdsToWords("[12] No cracking in 2024.", "bridge")).toBe("No cracking in 2024.");
  });
});

describe("quantity chip", () => {
  const base = { unit: "sf", checklist: [{ id: 2, key: "quantity", label: "Quantity", present: true, reason: "always" as const }] };
  test("'span 2' read by the model as 2 sf is not shown", () => {
    expect(quantityChip({ ...base, q: 2, qSource: "model", checklist: [{ ...base.checklist[0], present: false }] }, "unsealed map cracking span 2 near north joint")).toBeNull();
    expect(quantityChip({ ...base, q: 2, qSource: "model" }, "deck span 2, map cracking")).toBeNull();
  });
  test("a quantity from the note is shown", () => {
    expect(quantityChip({ ...base, q: 40, qSource: "note" }, "map cracking span 2, about 40 sf")).toBe("40 sf");
    expect(quantityChip({ ...base, q: 40, qSource: "model" }, "about forty square feet")).toBe("40 sf");
    expect(quantityChip({ ...base, q: null, qSource: null }, "x")).toBeNull();
  });
  test("end to end: the deck note without a quantity shows no quantity chip", () => {
    const card = compileCard("bridge", { structureId: "33-0142", bridgeName: "Story Rd", elementId: "12", totalQty: 4200, fractureCritical: false, last: null, overrides: [] });
    const note = "unsealed map cracking span 2 near north joint, widest 0.02 in";
    const r = callElement(card, note, parseCall('{"d":"1130","cs":2,"q":2,"m":[]}').call);
    expect(quantityChip(r, note)).toBeNull();
  });
});

describe("code-change line (/try and iPhone say when code moved the model's rating)", () => {
  const w = (cs: number) => ["", "Good", "Fair", "Poor", "Severe"][cs];
  test("raised by a measurement", () => {
    const r = { modelCs: 2, cs: 3, raised: true, lowered: false, measured: { cs: 3, why: "crack width 0.06 in → CS3" }, cue: null };
    expect(codeChangeLine(r, w)).toBe("Model said Fair; raised to Poor by code · crack width 0.06 in");
  });
  test("lowered asks to check", () => {
    const r = { modelCs: 4, cs: 2, raised: false, lowered: true, measured: { cs: 2, why: "spall 0.5 in deep" }, cue: null };
    expect(codeChangeLine(r, w)).toBe("Model said Severe; the measurement says Fair · spall 0.5 in deep. Check it.");
  });
  test("nothing when the model's rating stood or no model answered", () => {
    expect(codeChangeLine({ modelCs: 3, cs: 3, raised: false, lowered: false, measured: null, cue: null }, w)).toBeNull();
    expect(codeChangeLine({ modelCs: null, cs: 3, raised: true, lowered: false, measured: null, cue: null }, w)).toBeNull();
  });
  test("real calls through callElement: raised and lowered", () => {
    const card = compileCard("bridge", { structureId: "T", bridgeName: "T", elementId: "215", totalQty: 240, fractureCritical: false, last: null, overrides: [] });
    const up = callElement(card, "shrinkage cracks, 0.2 in wide, 12 ft", { d: "1130", cs: 1, q: null, m: [] });
    expect(up.raised).toBe(true);
    expect(codeChangeLine(up, w)).toMatch(/^Model said Good; raised to (Fair|Poor|Severe) by code/);
    const down = callElement(card, "shrinkage cracks, abut 2 near wingwall, 0.2 mm wide, 12 ft", { d: "1130", cs: 3, q: null, m: [] });
    expect(codeChangeLine(down, w)).toMatch(/^Model said Poor; the measurement says Good.*Check it\.$/);
  });
});
