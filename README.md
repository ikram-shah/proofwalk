# RiserScribe

On-device deficiency co-pilot for fire sprinkler inspection technicians. A tech types or dictates a messy field note in a riser room with no signal. The on-device model turns it into up to three structured findings, a deterministic guard catches impairments, code computes confidence and Florida deadlines, and the cloud is used only for a masked second opinion and one close check per inspection.

> **RiserScribe drafts, never decides.** Every entry is reviewed and signed by the licensed technician. Deadlines come from Florida Rule 69A-46.041 in code, not from a model. Rule lines are written in our own words with section references only; most are drafts awaiting practitioner review. Scope: sprinkler systems (NFPA 25).

Built for the #BuildHybridAI 2026 hackathon (Firebase AI Logic hybrid inference). License: Apache-2.0.

## Try it

- **Web sandbox** (no install): `npm ci && npm -w web/app run build && npm -w web/app run preview`, then open `http://localhost:4173/try`. Runs the full loop on the seeded building. Without a Firebase config it runs on the MOCK provider (rule-based code, labelled as such).
- **Android**: `make android` builds `dist/riserscribe-debug.apk`.
- **iOS**: on a Mac, `make ios` (XcodeGen + Xcode). See HUMAN_TODO.md H8.

## How it works

| Job | Where | Why there |
| --- | --- | --- |
| Note → up to 3 structured findings | On-device, `PREFER_ON_DEVICE` hybrid | Works with no signal, fast, nothing leaves the phone |
| Impairment guard (active / restored or test / ambiguous) | App code, before and after the model | A model can't be trusted with life safety; it can never lower the guard |
| Confidence → Ready to file / Check this / Needs your call | App code (5 checks) | Verifiable, not model self-report |
| Masking (codes, PINs, phones, emails, long numbers) | App code, before any cloud call | Cloud requests accept only a `MaskedText` type |
| Second opinion | Cloud, `ONLY_IN_CLOUD`, `gemini-3.8-flash` | Full Florida rule pack + company rules exceed the ~4K on-device window |
| Close check | Cloud, once per inspection | Whole report + prior-year history: repeats, duplicates, escalations, GREEN-tag rule |
| Fallback | SDK hybrid behaviour | One app for a mixed fleet: phones without an on-device model use the cloud |
| Company rules | Firestore (offline), injected as few-shot lines | A senior's correction steers the next capture, offline too |

One shared JSON spec in [`spec/`](spec) feeds TypeScript, Kotlin and Swift. Guard, masking, confidence, token budget, deadlines, CSV, parsing, follow-up selection and the cloud-review accept flow are pure functions with **192 shared golden vectors that pass on all three platforms** (`npm test`, `cd android && ./gradlew :core:test`, `cd ios/RiserCore && swift test`).

Deadlines (Florida 69A-46.041(4), effective 3/24/2026), computed in code: impairment RED, owner immediately (24 h), AHJ 72 h if uncorrected; critical RED, owner 24 h, AHJ 30 days; noncritical YELLOW, owner 30 days, AHJ 90 days; observation none. No GREEN tag while deficiencies from a previous inspection remain (4)(a). A cloud escalation adds a deadline but never resets a clock.

More: [docs/architecture.md](docs/architecture.md).

## Setup with the emulator (no credentials)

```bash
scripts/preflight.sh
```
```bash
npm ci
```
```bash
make ci
```

`make ci` runs the spec check, spec-sync drift check, TypeScript tests with goldens, Firestore rules tests on the emulator (project `demo-riserscribe`, needs Java 21), the eval smoke, the web build and Playwright smoke, Android unit + Robolectric tests and the debug APK, `swift test` when a toolchain is present, a full-history secret scan and a PII scan.

## Setup with real Firebase (live mode)

Follow HUMAN_TODO.md H2 to H4: create a Spark-plan project, enable Anonymous Auth, Firestore, Remote Config and AI Logic (Gemini Developer API), register the apps and drop the gitignored config files in place:

- `android/app/google-services.json` → the build applies the google-services plugin and switches to `FirebaseHybridProvider`.
- `ios/RiserScribe/GoogleService-Info.plist` → `FirebaseLive.configureIfPresent()` turns live mode on.
- `web/app/.env.local` (see `web/app/.env.example`) → the sandbox uses Firebase AI Logic with reCAPTCHA v3 App Check.

No code changes are needed. Models come from Remote Config (`model_routine` = `gemini-3.5-flash-lite`, `model_review` = `gemini-3.8-flash`).

## Repo layout

```
spec/          shared JSON spec, prompts, golden vectors
web/core       TypeScript core (pure logic + providers)
web/app        Vite + React landing page (/) and judge sandbox (/try)
android/       :core (pure Kotlin) and :app (Compose)
ios/           RiserCore (Swift package, tested on Linux) and the SwiftUI app (XcodeGen)
firebase/      emulator config, Firestore rules + tests, Remote Config template, seed
eval/          50 notes, 54 guard stress cases, labelling rubric, runner, results
docs/          build plan, architecture, submission pack
```

## Eval

Regenerate with `npm run eval:table`. Rows without data show the command that fills them.

<!-- EVAL:START -->
Eval set: 50 notes (25 real-derived, 25 synthetic), prompt p1, rule pack fl.v1. Mock is rule-based code, not a model. Pending rows name the command that fills them.

| Row | Schema valid | Class acc. (real / synth) | No-finding notes | Impairment recall guard off / on | Rule-ID verified | Latency p50 / p95 | Calls |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Guard only (deterministic baseline) | n/a | 19.1% (8% / 31.8%) | 100% | 0% / 100% | n/a | n/a / n/a | MOCK 50 |
| Mock (not a model) | 100% | 76.6% (72% / 81.8%) | 50% | 100% / 100% | 100% | n/a / n/a | MOCK 50 |
| Cloud gemini-3.5-flash-lite | pending | pending | pending | pending | pending | pending | `HUMAN_TODO H5: npm run eval:cloud` |
| Cloud gemini-3.8-flash | pending | pending | pending | pending | pending | pending | `HUMAN_TODO H5: npm run eval:cloud` |
| Gemini Nano on Android device | pending | pending | pending | pending | pending | pending | `HUMAN_TODO H6: Android hidden Eval screen, then npm run eval:table` |
| Apple Foundation Models on iOS device | pending | pending | pending | pending | pending | pending | `HUMAN_TODO H6: iOS hidden Eval screen, then npm run eval:table` |
| Chrome on-device (web) | pending | pending | pending | pending | pending | pending | `HUMAN_TODO H6: web /try?eval=1 in Chrome with built-in AI, then npm run eval:table` |

Guard stress set (54 cases): trigger-phrase recall 100%, false positives on restored/negated/normal-state 0%, near-misses routed to AMBIGUOUS 100%, paraphrase recall 66.7% (held-out 0%). Paraphrases without trigger words are left to the model and the tech; the guard is a floor, not the whole safety story.
<!-- EVAL:END -->

## Where Firebase AI Logic is called

Regenerated by `scripts/ai-callsites.sh`.

<!-- AI:START -->
All inference goes through Firebase AI Logic. The impairment guard, masking, confidence and deadlines are deterministic code. Keyboard dictation is the OS, not model inference.

**Android** (firebase-ai 18.2.0 + firebase-ai-ondevice 16.0.0-beta08)
- [android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt:36](android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt#L36): Firebase.ai(GenerativeBackend.googleAI())
- [android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt:44](android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt#L44): generativeModel(..., onDeviceConfig = OnDeviceConfig(mode, maxOutputTokens))
- [android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt:49](android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt#L49): PREFER_ON_DEVICE hybrid instance (structuring)
- [android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt:52](android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt#L52): ONLY_IN_CLOUD instance (second opinion, close check)
- [android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt:70](android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt#L70): onDeviceExtension.checkStatus()
- [android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt:71](android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt#L71): download() with progress
- [android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt:84](android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt#L84): warmUp() when the Walk screen opens
- [android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt:97](android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt#L97): generateObject(JsonSchema, prompt): structured output
- [android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt:98](android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt#L98): provenance from response.inferenceSource
- [android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt:117](android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt#L117): cloud review call
- [android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt:107](android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt#L107): BUSY backoff 0.5/1/2/4 s, then cloud
- [android/app/src/debug/kotlin/dev/riserscribe/app/AppCheckSetup.kt:8](android/app/src/debug/kotlin/dev/riserscribe/app/AppCheckSetup.kt#L8): App Check debug provider (debug builds)
- [android/app/src/release/kotlin/dev/riserscribe/app/AppCheckSetup.kt:8](android/app/src/release/kotlin/dev/riserscribe/app/AppCheckSetup.kt#L8): App Check Play Integrity (release builds)

**iOS** (firebase-ios-sdk 12.13.0+, FirebaseAILogic)
- [ios/RiserScribe/Sources/FirebaseHybridProvider.swift:10](ios/RiserScribe/Sources/FirebaseHybridProvider.swift#L10): FirebaseAI.firebaseAI(backend: .googleAI())
- [ios/RiserScribe/Sources/FirebaseHybridProvider.swift:6](ios/RiserScribe/Sources/FirebaseHybridProvider.swift#L6): HybridModel(primary: SystemLanguageModel.default, secondary: Gemini)
- [ios/RiserScribe/Sources/FirebaseHybridProvider.swift:36](ios/RiserScribe/Sources/FirebaseHybridProvider.swift#L36): fresh generativeModelSession per call
- [ios/RiserScribe/Sources/FirebaseHybridProvider.swift:40](ios/RiserScribe/Sources/FirebaseHybridProvider.swift#L40): respond(to:options:) with output caps
- [ios/RiserScribe/Sources/FirebaseHybridProvider.swift:43](ios/RiserScribe/Sources/FirebaseHybridProvider.swift#L43): provenance from rawResponse.modelVersion
- [ios/RiserScribe/Sources/FirebaseHybridProvider.swift:21](ios/RiserScribe/Sources/FirebaseHybridProvider.swift#L21): availability banner
- [ios/RiserScribe/Sources/FirebaseLive.swift:20](ios/RiserScribe/Sources/FirebaseLive.swift#L20): App Check debug provider before FirebaseApp.configure()
- [ios/RiserScribe/Sources/FirebaseLive.swift:12](ios/RiserScribe/Sources/FirebaseLive.swift#L12): App Attest (release)

**Web** (Firebase JS SDK 13, firebase/ai)
- [web/core/src/providers/firebase.ts:30](web/core/src/providers/firebase.ts#L30): getAI(app, { backend: new GoogleAIBackend() })
- [web/core/src/providers/firebase.ts:35](web/core/src/providers/firebase.ts#L35): getGenerativeModel(ai, { mode, inCloudParams, onDeviceParams })
- [web/core/src/providers/firebase.ts:44](web/core/src/providers/firebase.ts#L44): generateContent
- [web/core/src/providers/firebase.ts:47](web/core/src/providers/firebase.ts#L47): provenance from response.inferenceSource
- [web/app/src/ai.ts:21](web/app/src/ai.ts#L21): App Check with reCAPTCHA v3
<!-- AI:END -->

## Data and privacy

Public sources used for the rule pack and eval wording are listed in [DATA_SOURCES.md](DATA_SOURCES.md). No raw records are in the repo; all building data is invented. Masking claims are limited to the patterns in `spec/mask.json`; free-text names are not masked.
