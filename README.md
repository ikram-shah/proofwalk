# ProofWalk

**Talk through the bridge. Leave with the report.** ProofWalk is a bridge inspection app built on Firebase AI Logic hybrid inference. The inspector talks about each part, and the phone rates it on the spot, with no signal needed, then asks for the one detail the rating still needs. When the bridge is done, one cloud call reads the visit against past inspections and ranks the repairs for the manager to sign.

Entry for #BuildHybridAI. iPhone app for the inspector, web app for the program manager. Apache-2.0.

## How it works

| When | Where it runs | What happens |
| --- | --- | --- |
| At each part | Phone (`PREFER_ON_DEVICE`; Apple's on-device model on iPhone) | The spoken note is read by code (numbers, units, negation) and by the on-device model, which returns a short answer (defect, condition, quantity, what is missing) and at most one follow-up question. Code applies the rule pack's thresholds: the model can raise a rating, never lower it. Works in airplane mode. |
| Once per bridge visit | Cloud (`ONLY_IN_CLOUD`, Gemini Flash-Lite) | One call writes the visit report: what changed against past inspections, links between parts (a leaking joint over a worse bearing), record checks and a ranked repair list. Without a model it is worked out in code and labelled so. |
| At the office | Web | The district view shows what changed and what to fix first. Nothing goes in the record until a person signs. |

## Try it

```bash
npm ci
npm -w web/app run build && npm -w web/app run preview   # http://localhost:4173
```
- `/try`: the phone flow in a browser (today's route, talk or type a note per part, follow-up question, rating, visit report), with an airplane-mode toggle.
- `/district`: the program manager's view of the demo district (real San Jose roads and waterways, invented bridges): briefing, map, visit reports, sign-off, CSV.
- iPhone app: `make ios` on a Mac (HUMAN_TODO E-H8). It runs `scripts/spec-sync.sh` before `xcodegen generate`.

Without Firebase config everything runs on the MOCK provider (rule-based, labelled on screen, never passed off as a model) or on recorded fixtures. With config, the label shows what answered, read from the SDK response.

### App Check debug tokens (one-time setup)
Firebase AI Logic has App Check enforced, so dev builds send a registered debug token (free on Spark). Each platform uses one fixed token that lives in a gitignored file, so you register it once and never again (debug tokens don't expire):

| Where | File (gitignored) | Used by |
| --- | --- | --- |
| Web | `web/app/.env.development.local` (`VITE_APPCHECK_DEBUG_TOKEN`) | `npm -w web/app run dev`, `npm run eval:cloud`, `eval:generate`, `submission/web/capture.mjs` |
| iOS | `ios/appcheck-debug-token.xcconfig` (`APPCHECK_DEBUG_TOKEN`) | Debug builds only (`make ios`, Xcode Run, home-screen launches); survives `xcodegen generate` and reinstalls |

On each Mac, once:
```bash
git pull && scripts/setup-appcheck-dev.sh       # creates any missing token; never prints values
scripts/setup-appcheck-dev.sh --copy web        # Console > App Check > Apps > web app > Manage debug tokens > Add, paste
scripts/setup-appcheck-dev.sh --copy ios        # same for the iOS app (dev.proofwalk.app)
scripts/setup-appcheck-dev.sh --check           # both files hold a valid token? (values not shown)
```
The script keeps a token that is already in its file, so a token you registered before stays valid. Production web builds never read the token (reCAPTCHA v3 when `VITE_RECAPTCHA_SITE_KEY` is set) and Release builds use App Attest. A shell `APPCHECK_DEBUG_TOKEN` (or `FIRAAppCheckDebugToken` in an Xcode scheme or UI test) still overrides the file. If a call fails with HTTP 403 from App Check, the token in that file isn't registered for that app yet.

## Evaluation

Synthetic notes written from the public Caltrans Bridge Element Inspection Manual cells, with a held-out test split, a dev split and a blind relabel; see [eval/notes/DATASHEET-v2.md](eval/notes/DATASHEET-v2.md). Current numbers: [eval/results/v2/TABLES.md](eval/results/v2/TABLES.md) (regenerate with `npm run reportv2 -w eval/runner`). The offline rows need no credentials: `make eval`.

## Repository

| Path | What |
| --- | --- |
| `spec/` | Single source of truth: the bridge rule pack, the note reader's lexicon (`evidence.json`), schemas, prompts, token budget, Remote Config defaults, golden vectors |
| `web/core` | TypeScript reference engine |
| `web/app` | Landing, `/try` (phone flow), `/district` (manager) |
| `ios/ElementCore` | Swift port of the engine, incl. the offline field state machine and the visit report; runs the same golden vectors |
| `ios/ElementCall` | The SwiftUI iPhone app |
| `firebase/` | Firestore rules + emulator tests, indexes, Remote Config template, seed builder and loader |
| `eval/` | Notes, runner, baselines, results, cached cloud answers |
| `docs/submission` | Devpost draft and the Mac build prompt |

Every golden vector in `spec/golden` passes on TypeScript and Swift (`npm test`, `swift test` in `ios/ElementCore`). Local gate: `make ci`. Architecture: [docs/architecture.md](docs/architecture.md).

## Where Firebase AI Logic is called

<!-- AI:START -->
All inference goes through Firebase AI Logic. The evidence parser, thresholds, guard, confidence, masking and record checks are deterministic code shared by the web app and the iPhone app. Keyboard dictation is the OS, not model inference.

**iOS** (firebase-ios-sdk 12.13.0+, FirebaseAILogic): the demo device
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:11](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L11): FirebaseAI.firebaseAI(backend: .googleAI())
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:6](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L6): HybridModel(primary: SystemLanguageModel.default, secondary: Gemini): the element call
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:45](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L45): respond(to:options:) with the on-device output cap (spec.json maxOutputTokens)
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:50](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L50): which model answered, from rawResponse.modelVersion
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:24](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L24): on-device availability banner
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:60](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L60): cloud-only model for the visit report (one call per visit)
- [ios/ElementCall/Sources/FirebaseLive.swift:22](ios/ElementCall/Sources/FirebaseLive.swift#L22): App Check debug provider before FirebaseApp.configure()
- [ios/ElementCall/Sources/FirebaseLive.swift:11](ios/ElementCall/Sources/FirebaseLive.swift#L11): App Attest (release)

**Web** (Firebase JS SDK 13, firebase/ai): /try and the visit report for /district
- [web/core/src/providers/firebase.ts:30](web/core/src/providers/firebase.ts#L30): getAI(app, { backend: new GoogleAIBackend() })
- [web/core/src/providers/firebase.ts:35](web/core/src/providers/firebase.ts#L35): getGenerativeModel(ai, { mode, inCloudParams, onDeviceParams })
- [web/core/src/providers/firebase.ts:44](web/core/src/providers/firebase.ts#L44): generateContent, retried on 429/500/503
- [web/core/src/providers/firebase.ts:56](web/core/src/providers/firebase.ts#L56): which model answered, from response.inferenceSource
- [web/app/src/ai.ts:22](web/app/src/ai.ts#L22): App Check with reCAPTCHA v3
<!-- AI:END -->

## Limits, said plainly

- Firebase AI Logic hybrid inference is experimental; SDK versions are pinned.
- On iPhone the on-device model is text only, so the app works from the spoken note.
- Several condition-state cells and bands are marked `verified: false` in the rule pack (2220, 2230, 2350, the 1110 lower edge). The app still applies them.
- All bridges, structure numbers and notes in the demo data are invented.
