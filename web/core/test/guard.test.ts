import { describe, expect, test } from "vitest";
import { CallBudget, GuardedProvider, ModelUnavailable, TRY_PAGE_BUDGET, FixtureProvider, fixtureKey, memoryStore, type FixtureRecord, type InferenceProvider, type InferenceResult, type MaskedText } from "../src";

const PV = "pv-test", ROUTINE = "routine-model", REVIEW = "review-model";
const answer = (source: InferenceResult["source"] = "IN_CLOUD"): InferenceResult => ({ json: '{"d":"1130","cs":2}', source, modelId: "gemini-live", latencyMs: 800, bytesSent: 100, providerName: "FIREBASE" });
/** A live model that counts its calls and can be told to fail (quota). */
function fakeLive(fail = false) {
  const n = { call: 0, cloud: 0 };
  const p: InferenceProvider = {
    name: "FIREBASE",
    async call() { n.call++; if (fail) throw new Error("429 RESOURCE_EXHAUSTED"); return answer(); },
    async cloud() { n.cloud++; if (fail) throw new Error("429 RESOURCE_EXHAUSTED"); return answer(); },
  };
  return { p, n };
}
const clock = (start = Date.UTC(2026, 10, 30, 17, 0, 0)) => { let t = start; return { now: () => t, wait: (ms: number) => { t += ms; } }; };
const guard = (live: InferenceProvider, budget: CallBudget, fixtures: FixtureProvider | null = null, onRecord?: (r: FixtureRecord) => void) =>
  new GuardedProvider(live, { budget, fixtures, onRecord, promptVersion: PV, routineModel: ROUTINE, reviewModel: REVIEW });

/** The most calls one full walkthrough makes, at the fastest human pace: Run a sample bridge (3 notes 0.9 s apart, then
 *  its report), then all 15 parts of today's 4 bridges by hand, each rated and re-rated after the follow-up (2 calls,
 *  5 s apart), and a report per bridge: 4 + 30 + 4 = 38 calls. */
async function walkthrough(g: GuardedProvider, c: ReturnType<typeof clock>) {
  let ok = 0, calls = 0;
  const one = async (cloud: boolean) => { calls++; try { const r = cloud ? await g.cloud("visit" as MaskedText, "RECORD") : await g.call(`p${calls}`, "note", "PREFER_ON_DEVICE"); if (r.providerName === "FIREBASE") ok++; } catch { /* rated in code */ } };
  for (let i = 0; i < 3; i++) { await one(false); c.wait(900); }
  await one(true);
  for (let i = 0; i < 30; i++) { c.wait(5000); await one(false); }
  for (let i = 0; i < 4; i++) { c.wait(2000); await one(true); }
  return { ok, calls };
}

describe("try-page call budget: never in a person's way, stops loops", () => {
  test("the numbers: a full walkthrough is at most 38 calls and 3 in a row all reach the model", async () => {
    expect(TRY_PAGE_BUDGET).toEqual({ burst: 40, refillMs: 3000, perDay: 150 });
    const c = clock(); const { p, n } = fakeLive(); const g = guard(p, new CallBudget(TRY_PAGE_BUDGET, memoryStore(), c.now));
    for (let run = 0; run < 3; run++) { const w = await walkthrough(g, c); expect(w.calls).toBe(38); expect(w.ok).toBe(38); }
    expect(n.call + n.cloud).toBe(114);
  });
  test("pressing Run a sample bridge ten times as fast as the button allows never hits the limit", async () => {
    const c = clock(); const { p } = fakeLive(); const g = guard(p, new CallBudget(TRY_PAGE_BUDGET, memoryStore(), c.now));
    let live = 0;
    for (let run = 0; run < 10; run++) {
      for (let i = 0; i < 3; i++) { if ((await g.call(`s${i}`, "n", "PREFER_ON_DEVICE")).providerName === "FIREBASE") live++; c.wait(900); }
      if ((await g.cloud("v" as MaskedText, "RECORD")).providerName === "FIREBASE") live++;
    }
    expect(live).toBe(40);
  });
  test("a script firing calls 50 ms apart gets the burst, then about one every 3 s", async () => {
    const c = clock(); const { p, n } = fakeLive(); const g = guard(p, new CallBudget(TRY_PAGE_BUDGET, memoryStore(), c.now));
    for (let i = 0; i < 1200; i++) { await g.call(`x${i}`, "n", "PREFER_ON_DEVICE").catch(() => null); c.wait(50); } // one minute
    expect(n.call >= 55 && n.call <= 62).toBe(true);
  });
  test("150 calls a day per browser, refilled the next day", async () => {
    const c = clock(); const { p, n } = fakeLive(); const g = guard(p, new CallBudget(TRY_PAGE_BUDGET, memoryStore(), c.now));
    for (let i = 0; i < 400; i++) { await g.call(`x${i}`, "n", "PREFER_ON_DEVICE").catch(() => null); c.wait(4000); }
    expect(n.call).toBe(150);
    c.wait(24 * 3600 * 1000); await g.call("next-day", "n", "PREFER_ON_DEVICE");
    expect(n.call).toBe(151);
  });
  test("a reload keeps the budget (state lives in the store)", async () => {
    const c = clock(); const store = memoryStore(); const { p, n } = fakeLive();
    for (let i = 0; i < 60; i++) await guard(p, new CallBudget(TRY_PAGE_BUDGET, store, c.now)).call(`x${i}`, "n", "PREFER_ON_DEVICE").catch(() => null);
    expect(n.call).toBe(40);
  });
  test("no signal (ONLY_ON_DEVICE) spends nothing", async () => {
    const c = clock(); const { p, n } = fakeLive(); const g = guard(p, new CallBudget({ burst: 1, refillMs: 1e9, perDay: 1 }, memoryStore(), c.now));
    for (let i = 0; i < 5; i++) await g.call(`x${i}`, "n", "ONLY_ON_DEVICE");
    expect(n.call).toBe(5);
  });
});

describe("over the limit or out of quota: a saved real answer, else code; never an error on the page", () => {
  const recorded: FixtureRecord[] = [];
  const rec = (input: string, model: string): FixtureRecord => ({ key: fixtureKey(PV, model, input), promptVersion: PV, model: "gemini-3.5-flash-lite", source: "IN_CLOUD", json: '{"d":"3210","cs":3}', latencyMs: 900 });
  recorded.push(rec("sample-note", ROUTINE), rec("sample-visit", REVIEW));
  const fixtures = new FixtureProvider(recorded, PV, ROUTINE, REVIEW);

  test("limit reached: the sample bridge gets its saved cloud answers, labelled as recorded", async () => {
    const c = clock(); const { p, n } = fakeLive(); const g = guard(p, new CallBudget({ burst: 0, refillMs: 1e9, perDay: 0 }, memoryStore(), c.now), fixtures);
    const a = await g.call("sample-note", "n", "PREFER_ON_DEVICE"); const v = await g.cloud("sample-visit" as MaskedText, "RECORD");
    expect(a.source).toBe("FIXTURE"); expect(a.modelId).toBe("gemini-3.5-flash-lite (recorded IN_CLOUD)"); expect(v.source).toBe("FIXTURE");
    expect(n.call + n.cloud).toBe(0);
  });
  test("daily quota gone (429): saved answer when there is one", async () => {
    const c = clock(); const { p } = fakeLive(true); const g = guard(p, new CallBudget(TRY_PAGE_BUDGET, memoryStore(), c.now), fixtures);
    expect((await g.call("sample-note", "n", "PREFER_ON_DEVICE")).source).toBe("FIXTURE");
  });
  test("no saved answer: ModelUnavailable, which the page turns into a code rating", async () => {
    const c = clock(); const { p } = fakeLive(true); const g = guard(p, new CallBudget(TRY_PAGE_BUDGET, memoryStore(), c.now), fixtures);
    let err: unknown = null; try { await g.call("own-note", "n", "PREFER_ON_DEVICE"); } catch (e) { err = e; }
    expect(err instanceof ModelUnavailable).toBe(true);
  });
  test("a live answer that never comes: after the time limit, the saved answer or ModelUnavailable", async () => {
    const hang: InferenceProvider = { name: "FIREBASE", call: () => new Promise<InferenceResult>(() => {}), cloud: () => new Promise<InferenceResult>(() => {}) };
    const g = new GuardedProvider(hang, { budget: new CallBudget(TRY_PAGE_BUDGET), fixtures, promptVersion: PV, routineModel: ROUTINE, reviewModel: REVIEW, timeoutMs: { call: 20, cloud: 20 } });
    expect((await g.cloud("sample-visit" as MaskedText, "RECORD")).source).toBe("FIXTURE");
    let err: unknown = null; try { await g.call("own-note", "n", "PREFER_ON_DEVICE"); } catch (e) { err = e; }
    expect(err instanceof ModelUnavailable).toBe(true);
  });
  test("recording: a live answer is saved under the key FixtureProvider looks up", async () => {
    const c = clock(); const { p } = fakeLive(); const out: FixtureRecord[] = [];
    const g = guard(p, new CallBudget(TRY_PAGE_BUDGET, memoryStore(), c.now), null, (r) => out.push(r));
    await g.call("note-prompt", "n", "PREFER_ON_DEVICE"); await g.cloud("visit-payload" as MaskedText, "RECORD");
    const replay = new FixtureProvider(out, PV, ROUTINE, REVIEW);
    expect(replay.has("note-prompt")).toBe(true); expect(replay.has("visit-payload", true)).toBe(true);
    expect((await replay.call("note-prompt", "n", "PREFER_ON_DEVICE")).json).toBe('{"d":"1130","cs":2}');
  });
});
