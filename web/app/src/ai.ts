// Provider selection (section 5.3): Firebase AI Logic when a real config is present, else Fixture, else Mock.
import { MockProvider, FixtureProvider, RC_DEFAULTS, SPEC, type InferenceProvider, type FixtureRecord, type InferenceMode, type MaskedText, type ReviewKind } from "@riserscribe/core";

const env = import.meta.env;
export const LIVE = Boolean(env.VITE_FB_API_KEY && env.VITE_FB_PROJECT_ID && env.VITE_FB_APP_ID);

/** Fixture when a recording matches the exact prompt, else Mock. Always labelled in the HUD. */
class OfflineProvider implements InferenceProvider {
  readonly name = "MOCK" as const;
  constructor(private fixtures: FixtureProvider | null, private mock = new MockProvider()) {}
  structure(p: string, n: string, m: InferenceMode) { return this.fixtures?.has(p) ? this.fixtures.structure(p, n, m) : this.mock.structure(p, n, m); }
  review(x: MaskedText, k: ReviewKind) { return this.fixtures?.has(x, k) ? this.fixtures.review(x, k) : this.mock.review(x, k); }
}

let cached: Promise<{ provider: InferenceProvider; label: string }> | null = null;

export function getProvider() {
  cached ??= (async () => {
    if (LIVE) {
      const { initializeApp } = await import("firebase/app");
      const { initializeAppCheck, ReCaptchaV3Provider } = await import("firebase/app-check");
      const { FirebaseHybridProvider } = await import("@riserscribe/core/src/providers/firebase");
      const app = initializeApp({ apiKey: env.VITE_FB_API_KEY, authDomain: env.VITE_FB_AUTH_DOMAIN, projectId: env.VITE_FB_PROJECT_ID, appId: env.VITE_FB_APP_ID });
      // App Check with reCAPTCHA v3 (free tier). Debug token for localhost comes from self.FIREBASE_APPCHECK_DEBUG_TOKEN (never committed).
      if (env.VITE_RECAPTCHA_SITE_KEY) initializeAppCheck(app, { provider: new ReCaptchaV3Provider(env.VITE_RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
      return {
        provider: new FirebaseHybridProvider({ app, routineModel: RC_DEFAULTS.model_routine, reviewModel: RC_DEFAULTS.model_review, maxOutputTokens: RC_DEFAULTS.max_output_tokens, allowOnDevice: env.VITE_HYBRID_ON_DEVICE === "true" }),
        label: "Firebase AI Logic" + (env.VITE_HYBRID_ON_DEVICE === "true" ? " (hybrid, Chrome on-device preferred)" : " (cloud)"),
      };
    }
    let fixtures: FixtureProvider | null = null;
    try {
      const r = await fetch("/fixtures.json");
      if (r.ok) fixtures = new FixtureProvider((await r.json()) as FixtureRecord[], SPEC.promptVersion, RC_DEFAULTS.model_routine, RC_DEFAULTS.model_review);
    } catch { /* no fixtures recorded yet */ }
    return { provider: new OfflineProvider(fixtures), label: fixtures ? "Offline: fixture replay, else MOCK" : "Offline: MOCK (rule-based, not a model)" };
  })();
  return cached;
}
