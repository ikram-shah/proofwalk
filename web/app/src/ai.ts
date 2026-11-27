// Provider selection: Firebase AI Logic when a real config is present, else Fixture, else Mock. Always labelled.
import { MockProvider, FixtureProvider, GuardedProvider, CallBudget, TRY_PAGE_BUDGET, RC_DEFAULTS, SPEC, type InferenceProvider, type FixtureRecord, type InferenceMode, type MaskedText, type CloudKind, type ImagePart } from "@elementcall/core";

const env = import.meta.env;
export const LIVE = Boolean(env.VITE_FB_API_KEY && env.VITE_FB_PROJECT_ID && env.VITE_FB_APP_ID);
export const HYBRID = env.VITE_HYBRID_ON_DEVICE === "true";

/** Fixture when a recording matches the exact prompt, else Mock. */
class OfflineProvider implements InferenceProvider {
  readonly name = "MOCK" as const;
  constructor(private fixtures: FixtureProvider | null, private mock = new MockProvider()) {}
  call(p: string, n: string, m: InferenceMode) { return this.fixtures?.has(p) ? this.fixtures.call(p, n, m) : this.mock.call(p, n, m); }
  cloud(x: MaskedText, k: CloudKind, img?: ImagePart | null) { return this.fixtures?.has(x, true) ? this.fixtures.cloud(x, k) : this.mock.cloud(x, k); }
}

let cached: Promise<{ provider: InferenceProvider; label: string; app: unknown }> | null = null;

/** Saved real answers (web/app/public/fixtures.json, written by tests/record-sample.mjs), or null when none are shipped. */
async function loadFixtures(): Promise<FixtureProvider | null> {
  try {
    const r = await fetch("/fixtures.json");
    if (r.ok) return new FixtureProvider((await r.json()) as FixtureRecord[], SPEC.promptVersion, RC_DEFAULTS.model_routine, RC_DEFAULTS.model_review);
  } catch { /* none shipped */ }
  return null;
}
/** The live model's call budget lives in localStorage, so a reload does not refill it. */
const budgetStore = {
  get: () => { try { return localStorage.getItem("pw-call-budget"); } catch { return null; } },
  set: (v: string) => { try { localStorage.setItem("pw-call-budget", v); } catch { /* private mode: the limit holds for this page */ } },
};
/** ?record=1 keeps every real answer in window.__pwRecorded so tests/record-sample.mjs can save them as fixtures. */
const recorder = (): ((r: FixtureRecord) => void) | undefined => {
  if (!new URLSearchParams(location.search).has("record")) return undefined;
  const w = self as unknown as { __pwRecorded?: FixtureRecord[] }; w.__pwRecorded = [];
  return (r) => { w.__pwRecorded!.push(r); };
};

export function getProvider() {
  cached ??= (async () => {
    if (LIVE) {
      const { initializeApp } = await import("firebase/app");
      const { initializeAppCheck, ReCaptchaEnterpriseProvider, CustomProvider } = await import("firebase/app-check");
      const { FirebaseHybridProvider } = await import("@elementcall/core/src/providers/firebase");
      const app = initializeApp({ apiKey: env.VITE_FB_API_KEY, authDomain: env.VITE_FB_AUTH_DOMAIN, projectId: env.VITE_FB_PROJECT_ID, appId: env.VITE_FB_APP_ID });
      // App Check. Dev server only: debug provider with the fixed token VITE_APPCHECK_DEBUG_TOKEN from web/app/.env.development.local
      // (gitignored; scripts/setup-appcheck-dev.sh writes it once, you register it once under App Check > Apps > Manage debug tokens).
      // Production builds never read it (env.DEV is false there) and use reCAPTCHA Enterprise (Fraud Defense) when a site key is set.
      if (env.DEV) {
        if (!env.VITE_APPCHECK_DEBUG_TOKEN) console.warn("App Check: no fixed debug token; run scripts/setup-appcheck-dev.sh once and restart the dev server. Using a per-browser token for now.");
        (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = env.VITE_APPCHECK_DEBUG_TOKEN || true;
      }
      if (env.VITE_RECAPTCHA_SITE_KEY) initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(env.VITE_RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
      else if (env.DEV) initializeAppCheck(app, { provider: new CustomProvider({ getToken: () => Promise.reject(new Error("debug token only")) }), isTokenAutoRefreshEnabled: true });
      // A live production build with no site key sends no App Check token: once enforcement is on, every model call is refused
      // and the page falls back to saved answers or code. Say so loudly, so it is caught before judges see it.
      else console.error("App Check: VITE_RECAPTCHA_SITE_KEY is not set in this build. Leave App Check enforcement off, or rebuild with the key.");
      const live = new FirebaseHybridProvider({ app, routineModel: RC_DEFAULTS.model_routine, reviewModel: RC_DEFAULTS.model_review, maxOutputTokens: RC_DEFAULTS.max_output_tokens, allowOnDevice: env.VITE_HYBRID_ON_DEVICE === "true" });
      // Public page: a rate limit that stops scripted loops, and saved real answers when the limit or the daily quota is hit.
      const guarded = new GuardedProvider(live, { budget: new CallBudget(TRY_PAGE_BUDGET, budgetStore), fixtures: await loadFixtures(), onRecord: recorder(),
        promptVersion: SPEC.promptVersion, routineModel: RC_DEFAULTS.model_routine, reviewModel: RC_DEFAULTS.model_review,
        // A judge never waits on a stalled call: after this long the part is rated in code, or the report worked out in code, labelled so.
        timeoutMs: { call: 20_000, cloud: 30_000 } });
      return {
        app,
        provider: guarded,
        label: "Firebase AI Logic" + (env.VITE_HYBRID_ON_DEVICE === "true" ? " (hybrid, Chrome on-device preferred)" : " (cloud)"),
      };
    }
    const fixtures = await loadFixtures();
    return { app: null, provider: new OfflineProvider(fixtures), label: fixtures ? "Offline: fixture replay, else MOCK" : "Offline: MOCK (rule-based, not a model)" };
  })();
  return cached;
}
