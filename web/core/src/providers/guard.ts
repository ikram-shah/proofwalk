// Guards the live model on the public try page.
// The budget is a rate limit for scripted loops, not a count that a person can use up. A full walkthrough is at most 38
// model calls: "Run a sample bridge" (4 calls in about 3 seconds), then all 15 parts of today's route by hand, each rated
// twice if the follow-up is answered, plus 4 visit reports. So the bucket holds 40 calls (a whole walkthrough at any
// speed), refills one call every 3 seconds (20 a minute, faster than anyone can talk through parts), and stops at 150
// calls a day per browser (3 full walkthroughs are 114). web/core/test/guard.test.ts checks these numbers. When the budget says no, or the model fails
// (quota, network), the call falls back to a saved real answer for the same prompt if there is one; otherwise it throws
// and the caller rates the note in code, labelled so. Nothing here shows an error to the person.
import { fixtureKey, type FixtureProvider, type FixtureRecord } from "./fixture";
import type { MaskedText } from "../mask";
import type { CloudKind, ImagePart, InferenceMode, InferenceProvider, InferenceResult, ProviderName } from "./types";

export interface BudgetConfig { burst: number; refillMs: number; perDay: number }
export const TRY_PAGE_BUDGET: BudgetConfig = { burst: 40, refillMs: 3000, perDay: 150 };

/** Where the budget keeps its state (localStorage in the browser, so a reload does not refill it). */
export interface BudgetStore { get(): string | null; set(v: string): void }
export const memoryStore = (): BudgetStore => { let v: string | null = null; return { get: () => v, set: (x) => { v = x; } }; };

interface BudgetState { tokens: number; at: number; day: string; used: number }

export class CallBudget {
  constructor(private cfg: BudgetConfig = TRY_PAGE_BUDGET, private store: BudgetStore = memoryStore(), private now: () => number = Date.now) {}
  private load(): BudgetState {
    const t = this.now(); const day = new Date(t).toISOString().slice(0, 10);
    let s: BudgetState = { tokens: this.cfg.burst, at: t, day, used: 0 };
    try { const raw = this.store.get(); if (raw) { const p = JSON.parse(raw) as BudgetState; if (typeof p.tokens === "number" && typeof p.at === "number") s = p; } } catch { /* bad state: start full */ }
    s.tokens = Math.min(this.cfg.burst, s.tokens + Math.max(0, t - s.at) / this.cfg.refillMs); s.at = t;
    if (s.day !== day) { s.day = day; s.used = 0; }
    return s;
  }
  /** Spend one call if the rate and the day allow it. */
  take(): boolean {
    const s = this.load();
    const ok = s.tokens >= 1 && s.used < this.cfg.perDay;
    if (ok) { s.tokens -= 1; s.used += 1; }
    try { this.store.set(JSON.stringify(s)); } catch { /* storage full or blocked: the limit still holds for this page */ }
    return ok;
  }
}

export interface GuardOptions {
  budget: CallBudget;
  /** Saved real answers, used when the budget says no or the model fails. */
  fixtures?: FixtureProvider | null;
  /** Set to capture every real answer as a FixtureRecord (the recording script reads them). */
  onRecord?: (r: FixtureRecord) => void;
  promptVersion: string; routineModel: string; reviewModel: string;
  /** Give up on a live answer after this long and fall back as if the model had failed (a blocked App Check script or a
   *  stalled network must not leave the page waiting). Unset: no limit, which is what the eval runner wants. */
  timeoutMs?: { call: number; cloud: number };
}

/** The live answer, or a rejection once ms have passed. The slow call is not cancelled; its late answer is ignored. */
function within<T>(p: Promise<T>, ms: number | undefined): Promise<T> {
  if (!ms) return p;
  let t: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => { t = setTimeout(() => no(new Error(`no answer in ${ms / 1000} s`)), ms); });
  return Promise.race([p, late]).finally(() => clearTimeout(t));
}

/** Thrown when neither the model nor a saved answer can answer; the caller rates in code. */
export class ModelUnavailable extends Error {}

export class GuardedProvider implements InferenceProvider {
  readonly name: ProviderName;
  constructor(private inner: InferenceProvider, private o: GuardOptions) { this.name = inner.name; }

  // The key uses the same model name FixtureProvider looks up; the record keeps the model that really answered, for its label.
  private record(model: string, input: string, r: InferenceResult) {
    const save = this.o.onRecord, source = r.source;
    if (!save || (source !== "IN_CLOUD" && source !== "ON_DEVICE")) return;
    save({ key: fixtureKey(this.o.promptVersion, model, input), promptVersion: this.o.promptVersion, model: r.modelId || model, source, json: r.json, latencyMs: r.latencyMs });
  }
  private async run(input: string, cloud: boolean, live: () => Promise<InferenceResult>, saved: () => Promise<InferenceResult>, spend: boolean): Promise<InferenceResult> {
    const fx = this.o.fixtures;
    const fallback = (why: string) => (fx?.has(input, cloud) ? saved() : Promise.reject(new ModelUnavailable(why)));
    if (spend && !this.o.budget.take()) return fallback("call limit for this browser");
    try { const r = await within(live(), cloud ? this.o.timeoutMs?.cloud : this.o.timeoutMs?.call); this.record(cloud ? this.o.reviewModel : this.o.routineModel, input, r); return r; }
    catch (e) { return fallback(String((e as Error)?.message ?? e)); }
  }
  call(prompt: string, note: string, mode: InferenceMode): Promise<InferenceResult> {
    // With no signal only the browser's own model may answer: no cloud call, so nothing to spend.
    return this.run(prompt, false, () => this.inner.call(prompt, note, mode), () => this.o.fixtures!.call(prompt, note, mode), mode !== "ONLY_ON_DEVICE");
  }
  cloud(payload: MaskedText, kind: CloudKind, image?: ImagePart | null): Promise<InferenceResult> {
    return this.run(payload, true, () => this.inner.cloud(payload, kind, image), () => this.o.fixtures!.cloud(payload, kind), true);
  }
}
