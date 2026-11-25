# ProofWalk

**A bridge inspection co-pilot built on Firebase AI Logic hybrid inference.** The phone makes the element condition call under the bridge, with no signal, and asks for the one piece of evidence the call still depends on while the lift is still under the span. The cloud compiles the rules the night before and re-checks every call afterwards. A person decides and certifies.

Entry for #BuildHybridAI. iPhone app for the inspector, web app for the program manager. Apache-2.0.

## Why this exists

- **624,193** US bridges; **41,685** (6.7%) rated poor (FHWA NBI 2025 via CRS R47194). Each is inspected at least every 24 months, roughly 300,000 routine inspections a year (our arithmetic).
- Every record must be recoded to the new national standard (SNBI) and be fully populated and verified by **March 15, 2028** (FHWA memo, May 2022).
- Put the same bridge in front of 49 inspectors and the ratings spread over **up to five** values (FHWA reliability study, 2001, old 0-9 scale).
- The call is usually made later at the office from photos and memory. A CS3 section-loss call without a remaining-thickness measurement means another access day; an under-bridge truck with operator runs **$3,500 to $7,000 a day**.

## How it works

| When | Where it runs | What happens |
| --- | --- | --- |
| Night before | Cloud (`ONLY_IN_CLOUD`) | One card per element: condition-state cells, the evidence each state needs, last cycle's call, district rules. Cached on the phone. |
| Under the bridge | Phone (`PREFER_ON_DEVICE`, Apple's on-device model on iPhone) | The note ticks a live evidence checklist on every keystroke (deterministic parser). On a pause or sentence end the on-device model returns ~20 tokens: `{"d":"1130","cs":2,"q":40,"m":[4]}`. Code applies the card's thresholds: the model can raise a call, never lower it. |
| Back in coverage | Cloud (`ONLY_IN_CLOUD`, with the photo) | Every call is re-read with the photo, the full element text and past cycles. Whole-bridge record checks (quantities, unexplained changes, SNBI items left blank). The program manager sees only the disagreements and certifies. |

Example: the note *"rust bleeding at bearing, some section loss at bottom flange"* leans CS3, so the checklist turns **remaining thickness** amber and asks for a **photo with scale**, while the inspector is still at the element. A form checker can't do this: the requirement comes from reading free text against the condition state it implies.

**Why hybrid, without assuming bad cloud:** the access window is the scarce moment (the call and its evidence must be settled at the element); there is often no signal under a deck; the rules don't fit on the phone (the manual and SNBI run to hundreds of pages, so the cloud compiles a ~300-1,200 token card for the ~4,000-token on-device window); and every call gets a second reader in the cloud.

**Same engine, new card:** swap the bridge card for a HUD NSPIRE bathroom card and *"outlet by tub cover missing, wires showing"* becomes Electrical: Outlet, Switch / Exposed conductor / Life-threatening, with "photo" and "owner notified" still to do.

## Try it

```bash
npm ci
npm -w web/app run build && npm -w web/app run preview   # http://localhost:4173  (/try and /review run offline on the MOCK provider)
```
- `/try`: the field flow in a browser (route → element → note → live checklist → call), with an airplane-mode toggle and the NSPIRE swap.
- `/review`: District 4's queue of 41 invented bridges: ready to certify, disagreements, record conflicts; field call vs cloud call, decide, certify, CSV.
- iPhone app: `make ios` on a Mac (see HUMAN_TODO E-H8). It runs `scripts/spec-sync.sh` before `xcodegen generate`; run that script first if you generate the project yourself. Android: `make android` (compiles; not the demo).

Without Firebase config everything runs on the MOCK provider (rule-based, labelled "MOCK" on screen, never passed off as a model) or on recorded fixtures. With config, the label shows what answered, read from the SDK response.

### App Check debug tokens (one-time setup)
Firebase AI Logic has App Check enforced, so dev builds send a registered debug token (free on Spark). Each platform uses one fixed token that lives in a gitignored file, so you register it once and never again (debug tokens don't expire):

| Where | File (gitignored) | Used by |
| --- | --- | --- |
| Web | `web/app/.env.development.local` (`VITE_APPCHECK_DEBUG_TOKEN`) | `npm -w web/app run dev`, `npm run eval:cloud`, `eval:generate`, Eval B, `submission/web/capture.mjs` |
| iOS | `ios/appcheck-debug-token.xcconfig` (`APPCHECK_DEBUG_TOKEN`) | Debug builds only (`make ios`, Xcode Run, home-screen launches); survives `xcodegen generate` and reinstalls |

On each Mac, once:
```bash
git pull && scripts/setup-appcheck-dev.sh       # creates any missing token; never prints values
scripts/setup-appcheck-dev.sh --copy web        # Console > App Check > Apps > web app > Manage debug tokens > Add, paste
scripts/setup-appcheck-dev.sh --copy ios        # same for the iOS app (dev.proofwalk.app)
scripts/setup-appcheck-dev.sh --check           # both files hold a valid token? (values not shown)
```
The script keeps a token that is already in its file, so a token you registered before stays valid. Production web builds never read the token (reCAPTCHA v3 when `VITE_RECAPTCHA_SITE_KEY` is set) and Release/TestFlight builds use App Attest. A shell `APPCHECK_DEBUG_TOKEN` (or `FIRAAppCheckDebugToken` in an Xcode scheme or UI test) still overrides the file. If a call fails with HTTP 403 from App Check, the token in that file isn't registered for that app yet.

## Evaluation

Run `make eval`. Current table ([eval/results/TABLE.md](eval/results/TABLE.md)):

| System | Notes | CS3/CS4 recall | Exact CS | Within one | Missing-evidence recall |
| --- | --- | --- | --- | --- | --- |
| Keyword rules (baseline) | 61 | 82% | 66% | 98% | 73% |
| Code layer only (no model) | 61 | 100% | 95% | 95% | 99% |
| On-device + card (iPhone) | - | not run | not run | not run | not run |
| Cloud + card (Gemini) | - | not run | not run | not run | not run |

- Notes are synthetic, hand-written from the public Caltrans Bridge Element Inspection Manual cells and labelled with the cell they came from; 30% are hard pairs near thresholds. The code-layer row is optimistic: the same build session wrote the notes and the lexicon. The ~1,500 cloud-generated notes, the iPhone row and the cloud row are runs listed in [HUMAN_TODO.md](HUMAN_TODO.md).
- Where the code layer fails (typos like "crckg", unlisted words like "exposed strand"), it returns no call rather than a wrong one; that gap is what the on-device model is for.
- Eval C (public FHWA NBI element data, Delaware 2023 vs 2025, 2,933 elements): the worst condition state was unchanged for 89%, worse for 5%, better for 6%; 36% had some quantity move between states.
- Eval B (photo → defect type on dacl10k, CC BY 4.0) runs in the cloud re-check only, because the on-device model on iPhone is text only; loader and metrics are in `eval/runner/src/evalB.ts`.

## Repository

| Path | What |
| --- | --- |
| `spec/` | Single source of truth: rule packs (`rulepack.bridge.v1.json`, `rulepack.nspire.v1.json`), evidence parser, schemas, prompts, budget, Remote Config defaults, golden vectors |
| `web/core` | TypeScript reference engine |
| `ios/ElementCore`, `ios/ElementCall` | Swift port (incl. the offline field state machine) and the SwiftUI app |
| `android/core`, `android/app` | Kotlin port and a minimal app |
| `web/app` | Landing, `/try`, `/review` |
| `firebase/` | Firestore rules + emulator tests, Remote Config template, seed builder |
| `eval/` | Seed notes, runner, baselines, results |

The same 123 golden vectors pass on TypeScript, Swift and Kotlin (`scripts/ci-local.sh`). Architecture: [docs/architecture.md](docs/architecture.md).

## Where Firebase AI Logic is called

<!-- AI:START -->
All inference goes through Firebase AI Logic. The evidence parser, thresholds, guard, confidence, masking and record checks are deterministic code shared by all three platforms. Keyboard dictation is the OS, not model inference.

**iOS** (firebase-ios-sdk 12.13.0+, FirebaseAILogic): the demo device
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:11](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L11): FirebaseAI.firebaseAI(backend: .googleAI())
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:6](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L6): HybridModel(primary: SystemLanguageModel.default, secondary: Gemini): the element call
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:43](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L43): respond(to:options:) with the 32-token output cap
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:48](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L48): which model answered, from rawResponse.modelVersion
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:22](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L22): on-device availability banner
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:61](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L61): cloud re-check with the photo inline
- [ios/ElementCall/Sources/FirebaseLive.swift:22](ios/ElementCall/Sources/FirebaseLive.swift#L22): App Check debug provider before FirebaseApp.configure()
- [ios/ElementCall/Sources/FirebaseLive.swift:11](ios/ElementCall/Sources/FirebaseLive.swift#L11): App Attest (release)

**Web** (Firebase JS SDK 13, firebase/ai): the review queue and /try
- [web/core/src/providers/firebase.ts:30](web/core/src/providers/firebase.ts#L30): getAI(app, { backend: new GoogleAIBackend() })
- [web/core/src/providers/firebase.ts:35](web/core/src/providers/firebase.ts#L35): getGenerativeModel(ai, { mode, inCloudParams, onDeviceParams })
- [web/core/src/providers/firebase.ts:44](web/core/src/providers/firebase.ts#L44): generateContent (photo inline for the re-check)
- [web/core/src/providers/firebase.ts:56](web/core/src/providers/firebase.ts#L56): which model answered, from response.inferenceSource
- [web/app/src/ai.ts:22](web/app/src/ai.ts#L22): App Check with reCAPTCHA v3

**Android** (firebase-ai 18.2.0 + firebase-ai-ondevice 16.0.0-beta08): compiles, not the demo
- [android/app/src/main/kotlin/dev/elementcall/app/ai/FirebaseHybridProvider.kt:31](android/app/src/main/kotlin/dev/elementcall/app/ai/FirebaseHybridProvider.kt#L31): Firebase.ai(GenerativeBackend.googleAI())
- [android/app/src/main/kotlin/dev/elementcall/app/ai/FirebaseHybridProvider.kt:32](android/app/src/main/kotlin/dev/elementcall/app/ai/FirebaseHybridProvider.kt#L32): generativeModel(..., onDeviceConfig = OnDeviceConfig(mode, maxOutputTokens))
- [android/app/src/main/kotlin/dev/elementcall/app/ai/FirebaseHybridProvider.kt:37](android/app/src/main/kotlin/dev/elementcall/app/ai/FirebaseHybridProvider.kt#L37): PREFER_ON_DEVICE instance (element call)
- [android/app/src/main/kotlin/dev/elementcall/app/ai/FirebaseHybridProvider.kt:40](android/app/src/main/kotlin/dev/elementcall/app/ai/FirebaseHybridProvider.kt#L40): ONLY_IN_CLOUD instance (re-check, record check)
- [android/app/src/main/kotlin/dev/elementcall/app/ai/FirebaseHybridProvider.kt:55](android/app/src/main/kotlin/dev/elementcall/app/ai/FirebaseHybridProvider.kt#L55): generateObject(JsonSchema, prompt): {d, cs, q, m}
- [android/app/src/main/kotlin/dev/elementcall/app/ai/FirebaseHybridProvider.kt:56](android/app/src/main/kotlin/dev/elementcall/app/ai/FirebaseHybridProvider.kt#L56): which model answered, from response.inferenceSource
- [android/app/src/main/kotlin/dev/elementcall/app/ai/FirebaseHybridProvider.kt:64](android/app/src/main/kotlin/dev/elementcall/app/ai/FirebaseHybridProvider.kt#L64): cloud call with the photo inline
- [android/app/src/debug/kotlin/dev/elementcall/app/AppCheckSetup.kt:8](android/app/src/debug/kotlin/dev/elementcall/app/AppCheckSetup.kt#L8): App Check debug provider
- [android/app/src/release/kotlin/dev/elementcall/app/AppCheckSetup.kt:8](android/app/src/release/kotlin/dev/elementcall/app/AppCheckSetup.kt#L8): App Check Play Integrity
<!-- AI:END -->

## Limits, said plainly

- Firebase AI Logic hybrid inference is experimental; SDK versions are pinned.
- On iPhone the on-device model reads the note, not the photo. The photo is read by the cloud re-check after sync.
- Several condition-state cells and bands are marked `verified: false` in the rule pack (2220, 2230, 2350, the 1110 lower edge, most NSPIRE severities). The app still applies them; the cloud re-check reads the full manual.
- All bridges, structure numbers and notes in the demo data are invented.
