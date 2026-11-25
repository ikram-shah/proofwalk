// Provider selection: Firebase AI Logic when a real config is present, else Fixture, else Mock. Always labelled.
import { MockProvider, FixtureProvider, RC_DEFAULTS, SPEC, type InferenceProvider, type FixtureRecord, type InferenceMode, type MaskedText, type CloudKind, type ImagePart } from "@elementcall/core";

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

export function getProvider() {
  cached ??= (async () => {
    if (LIVE) {
      const { initializeApp } = await import("firebase/app");
      const { initializeAppCheck, ReCaptchaV3Provider, CustomProvider } = await import("firebase/app-check");
      const { FirebaseHybridProvider } = await import("@elementcall/core/src/providers/firebase");
      const app = initializeApp({ apiKey: env.VITE_FB_API_KEY, authDomain: env.VITE_FB_AUTH_DOMAIN, projectId: env.VITE_FB_PROJECT_ID, appId: env.VITE_FB_APP_ID });
      // App Check. Dev server only: debug provider with the fixed token VITE_APPCHECK_DEBUG_TOKEN from web/app/.env.development.local
      // (gitignored; scripts/setup-appcheck-dev.sh writes it once, you register it once under App Check > Apps > Manage debug tokens).
      // Production builds never read it (env.DEV is false there) and use reCAPTCHA v3 when a site key is set.
      if (env.DEV) {
        if (!env.VITE_APPCHECK_DEBUG_TOKEN) console.warn("App Check: no fixed debug token; run scripts/setup-appcheck-dev.sh once and restart the dev server. Using a per-browser token for now.");
        (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = env.VITE_APPCHECK_DEBUG_TOKEN || true;
      }
      if (env.VITE_RECAPTCHA_SITE_KEY) initializeAppCheck(app, { provider: new ReCaptchaV3Provider(env.VITE_RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
      else if (env.DEV) initializeAppCheck(app, { provider: new CustomProvider({ getToken: () => Promise.reject(new Error("debug token only")) }), isTokenAutoRefreshEnabled: true });
      return {
        app,
        provider: new FirebaseHybridProvider({ app, routineModel: RC_DEFAULTS.model_routine, reviewModel: RC_DEFAULTS.model_review, maxOutputTokens: RC_DEFAULTS.max_output_tokens, allowOnDevice: env.VITE_HYBRID_ON_DEVICE === "true" }),
        label: "Firebase AI Logic" + (env.VITE_HYBRID_ON_DEVICE === "true" ? " (hybrid, Chrome on-device preferred)" : " (cloud)"),
      };
    }
    let fixtures: FixtureProvider | null = null;
    try {
      const r = await fetch("/fixtures.json");
      if (r.ok) fixtures = new FixtureProvider((await r.json()) as FixtureRecord[], SPEC.promptVersion, RC_DEFAULTS.model_routine, RC_DEFAULTS.model_review);
    } catch { /* no fixtures recorded yet */ }
    return { app: null, provider: new OfflineProvider(fixtures), label: fixtures ? "Offline: fixture replay, else MOCK" : "Offline: MOCK (rule-based, not a model)" };
  })();
  return cached;
}
