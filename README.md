# ProofWalk: AI-native bridge inspection

**ProofWalk: AI-native bridge inspection.** Every bridge part rated where it stands. Every repair ranked before it costs more.

An on-device model rates each part as the inspector talks, even where signal is spotty, and Gemini reasons across the whole visit and past inspections to rank the repairs the district engineer funds first. Built on Firebase AI Logic hybrid inference: the phone also asks for the one detail a rating still needs, and the visit report runs once signal is back.

**Runs on:** an iPhone app for the field inspector (Apple's on-device model) and a web app for the district engineer, with the same inspection flow in the browser at `/try` (Chrome's built-in Gemini Nano where it's turned on, step 3 below; otherwise code rates the parts and the label says so). Both use one Firebase AI Logic SDK.

Why it matters: ratings are often settled later at the desk, from photos and memory. If one needs a measurement nobody took, that is another access day, and when the part can only be reached from an under-bridge truck, renting one runs $3,500 to $7,000 a day ([Roads & Bridges, May 2025](https://www.roadsbridges.com/equipment/article/55288018/the-benefits-of-a-ubi)). When the Fern Hollow Bridge in Pittsburgh collapsed in 2022, the NTSB found that inspectors had not accurately measured the remaining material over more than 15 years ([NTSB, 2024](https://www.ntsb.gov/investigations/Documents/Pittsburgh%20Board%20Meeting%20Summary%20%28ABSTRACT%29.pdf)). ProofWalk asks for that detail while the inspector is still at the part. Sources for every outside figure: [docs/SOURCES.md](docs/SOURCES.md).

**Judges: open https://proofwalk.web.app/try, no account or key.** Any browser works. **Video (2:33):** [VIDEO-URL].

1. Press **Run a sample bridge**. The phone rates four parts of Story Rd over Coyote Creek with spotty or no signal, then sends the visit, and one cloud call writes the report. The report says where each step ran, for example "4 rated on this phone · 1 cloud call".
2. Open the district view and the Story Rd report: what got worse since 2024, the leaking joint over the cracking abutment, and the repairs in order.
3. For the on-device model in your browser: desktop Chrome 139 or later, turn on `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, restart, and run it again. The first time, Chrome downloads its model in the background (Settings on the phone shows the status). Until the model is ready, code rates the parts on the page and the label says so.

**Result:** Offline, the phone caught 191 of 196 Poor or Severe parts, 1.6 s a part, on iPhone 17 in Airplane mode. Poor or Severe parts missed, of 196 (fewer is better): keyword search 62, rules alone 13, rules + phone model 5, rules + Gemini 0 but it needs signal. None of the other five was marked Good: 3 still flagged as worn, 2 handed back to the inspector instead of guessed. When it's unsure, the inspector decides. Held-out synthetic notes; details under [Evaluation](#evaluation).

![The iPhone app with spotty or no signal: today's route, the one follow-up question, and the visit saved until signal returns](docs/screens/readme-iphone.jpg)

*The iPhone app (simulator screenshots): today's route, the one follow-up question the rating needs, and the finished bridge waiting for signal.*

Entry for #BuildHybridAI. Apache-2.0.

> **Disclaimer.** ProofWalk is a demo. Bridge names and places are used for illustration, and every inspection, rating and report is sample data that does not reflect any real structure's condition; it is not for engineering or safety decisions and is not affiliated with or endorsed by any agency.

## Run it

**Coding agents (Claude Code, Codex, Antigravity and others): run this block from the repo root.** It needs no keys or Firebase config; without config the app rates with code and labels it on screen.

```bash
node -v                      # needs v24.12 or newer (.nvmrc pins 24); if not: nvm install && nvm use
npm ci
npm test                     # core unit tests
npm -w web/app run build && npm -w web/app run preview   # serves http://localhost:4173 and keeps running: /, /try, /district, /eval
# macOS with Xcode only, for the iPhone app:
brew install xcodegen && make ios && open ios/ElementCall.xcodeproj   # then pick an iPhone simulator and Run
```

People: the same steps are below, with what each one needs.

## Where Firebase AI Logic hybrid is called

Each part is rated on the phone first, with Gemini as the fallback. Once per visit, with signal, one cloud-only call to Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`, set in Remote Config) writes the visit report. The two platforms name this differently in the SDK:

**iPhone** (Firebase AI Logic for Apple 12.13+, Swift Package Manager): a `HybridModel` with Apple's on-device model as primary and Gemini as secondary. Trimmed from [`FirebaseHybridProvider.swift` lines 35-51](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L35-L51):

```swift
let cloud = ai.geminiModel(name: routineModel)          // gemini-3.5-flash-lite
let session = ai.generativeModelSession(
    model: HybridModel(primary: FirebaseAI.SystemLanguageModel.default, secondary: cloud))
let r = try await session.respond(to: prompt, options: .hybrid(
    gemini: GenerationConfig(temperature: 0.1, maxOutputTokens: 128, responseMIMEType: "application/json"),
    foundationModels: FirebaseAI.GenerationOptions(temperature: 0.1, maximumResponseTokens: 128)))  // 128 at least
```

**Web** (Firebase JS SDK 13, `firebase/ai`): `InferenceMode.PREFER_ON_DEVICE` for each part (Chrome's built-in model when it's ready, else the cloud model) and `ONLY_IN_CLOUD` for the visit report. Trimmed from [`firebase.ts` lines 33-40](web/core/src/providers/firebase.ts#L33-L40):

```ts
getGenerativeModel(ai, {
  mode: InferenceMode.PREFER_ON_DEVICE,            // ONLY_IN_CLOUD for the visit report
  inCloudParams: { model: "gemini-3.5-flash-lite", generationConfig: { temperature: 0.1, responseMimeType: "application/json" } },
  onDeviceParams: { promptOptions: { responseConstraint: ON_DEVICE_SCHEMA } },
});
```

Where an answer ran comes from the response: `inferenceSource` on the web, the model version (`apple-foundation-models…` or a Gemini name) on iPhone. In ProofWalk, a part goes to the cloud only when the on-device model is unavailable or refuses the note; with spotty or no signal, code rates it.

- iPhone, each part: [`FirebaseHybridProvider.swift` lines 41-51](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L41-L51) (`HybridModel` of `SystemLanguageModel` and Gemini, `.hybrid` options)
- iPhone, the visit report in the cloud: [`FirebaseHybridProvider.swift` lines 60-63](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L60-L63)
- Web, each part: [`web/core/src/providers/firebase.ts` lines 33-40](web/core/src/providers/firebase.ts#L33-L40) (`getGenerativeModel` with `mode`)
- Which mode a rating uses, and the cloud only for an on-device refusal: [`web/core/src/engine.ts` lines 23-31](web/core/src/engine.ts#L23-L31)

## Claims and where to check them

| Claim | Check it here |
| --- | --- |
| Offline on a real iPhone 17, the phone misses 5 of 196 Poor or Severe held-out notes; keyword rules miss 62 | [eval/results/v2/headline.md](eval/results/v2/headline.md) |
| Measured on a real iPhone 17 in Airplane mode, Nov 30: median 1.6 s a part | [headline.md](eval/results/v2/headline.md), raw rows in [eval/results/device/iphone17-v2.json](eval/results/device/iphone17-v2.json) |
| "On this phone" or "cloud" on each answer comes from the SDK's response, not a guess | [`firebase.ts` lines 56-57](web/core/src/providers/firebase.ts#L56-L57), [`FirebaseHybridProvider.swift` line 53](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L53) |
| A part's note goes to the cloud only when the phone's model refuses it; with spotty or no signal, code rates it | [`engine.ts` lines 23-31](web/core/src/engine.ts#L23-L31) |
| Code sets the floor from measured numbers: the model can raise a rating, not lower it | [`call.ts` lines 115-123](web/core/src/call.ts#L115-L123) |
| One cloud call per visit writes the report | [`FirebaseHybridProvider.swift` lines 60-63](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L60-L63) |
| Outside figures (lift-truck cost, repair backlog) have public sources | [docs/SOURCES.md](docs/SOURCES.md) |
| Typecheck, 228 unit tests, the eval runner, Firestore rules tests and a browser smoke test run on every push | [.github/workflows/ci.yml](.github/workflows/ci.yml) |

## Who it's for

- **Alex, field inspector** (iPhone app): under the bridge with spotty or no signal. Talks through each part and leaves with every rating settled.
- **Sam, district engineer** (web dashboard, `/district`): reviews and signs off each visit, sees what got worse, and decides which repairs get money first.
- **A severe finding doesn't wait for signal.** When a part rates Severe, or the note says it warrants structural review, the phone tells Alex to call Sam before leaving the site, and asks "Have you told the district engineer?" until the note says so. The visit report sends later as usual.

`/try` is Alex's flow in a browser; the steps are at the top.

```mermaid
flowchart LR
  subgraph Phone["Under the bridge, spotty or no signal"]
    N[Spoken note] --> C[Code reads numbers, units, negation]
    N --> M["On-device model<br/>PREFER_ON_DEVICE"]
    C --> G["Rating = highest of model, measured band, rule floor"]
    M --> G
    G --> Q[One follow-up question if a detail is missing]
  end
  G -->|visit done, signal back| R["One cloud call per visit<br/>ONLY_IN_CLOUD, Gemini Flash-Lite"]
  R --> V[Visit report: trends, part links, record checks, ranked repairs]
  V --> S[District engineer signs off on the web]
```

The model can raise a rating but never lower it. With spotty or no signal, a note is never sent to the cloud: the phone's model or code answers.

## How it works

Terms: a *part* is a bridge element in the AASHTO element system the Caltrans manual follows (deck, joint, bearing, girder and so on). *Good, Fair, Poor, Severe* are its condition states 1 to 4, and the rating is the worst state the note supports for the defect it names.

| When | Where it runs | What happens |
| --- | --- | --- |
| At each part | Phone (`PREFER_ON_DEVICE`; Apple's on-device model on iPhone) | The spoken note is read by code (numbers, units, negation) and by the on-device model, which returns a short answer (defect, condition, quantity, what is missing) and at most one follow-up question. Code applies the rule pack's thresholds: the model can raise a rating, never lower it. Works in Airplane mode. |
| Once per bridge visit | Cloud (`ONLY_IN_CLOUD`, Gemini Flash-Lite) | One call writes the visit report: what changed against past inspections, links between parts (a leaking joint over a worse bearing), record checks and a ranked repair list. Without a model it is worked out in code and labelled so. |
| At the office | Web | The district view shows what changed and what to fix first. Nothing goes in the record until a person signs. |

## Run it locally

No Docker: the web app is a static site, and the iPhone app builds in Xcode.

### Web app
Needs Node 24.12 or newer (the Firebase SDK asks for it; `.nvmrc` pins 24) and npm.

```bash
npm ci
npm test                                                  # core unit tests
npm -w web/app run dev                                    # http://localhost:5173, reloads on save
npm -w web/app run build && npm -w web/app run preview   # or the production build at http://localhost:4173
```
- `/try`: the phone flow in a browser (today's route, talk or type a note per part, follow-up question, rating, visit report), with an airplane-mode toggle.
- `/district`: Sam's view, the district engineer, of the demo district (real San Jose place names, sample bridges and ratings): briefing, map, visit reports, sign-off, CSV. The CSV is one row per rated part: structure ID, when it was rated, element and defect numbers, condition state, quantity and unit, where it ran (phone or cloud, and the model), whether the inspector changed the rating, and the sign-off time (left blank for a part re-rated after the sign-off). Per-element totals in condition states 1 to 4, the shape a bridge management system such as BrM loads, are not built yet.
- `/eval`: the evaluation, read from the result files in `eval/results`.

Without Firebase config the web app runs on the MOCK provider (rule-based, labelled on screen, never passed off as a model) or on recorded fixtures. To use your own Firebase project, copy `web/app/.env.example` to `web/app/.env.local`, fill in the web app's config from the Firebase console, and add an App Check debug token (below). With config, the label shows what answered, read from the SDK response.

The web smoke test uses Playwright but downloads no browser: point it at an installed Chrome with `PW_CHROMIUM=<path to Chrome> npm -w web/app run smoke`, or run `npx playwright install chromium` once.

### iPhone app
Needs a Mac with Xcode 26 or newer (built on Xcode 27.2), an iOS 26 simulator or iPhone, and Homebrew for `xcodegen`. Tested from a fresh clone with no Firebase config:
```bash
brew install xcodegen
git clone <this repo> && cd hybrid-ai && make ios   # runs scripts/spec-sync.sh, then xcodegen generate, then builds
open ios/ElementCall.xcodeproj                       # pick an iPhone simulator, then Run
```
Without `GoogleService-Info.plist` there is no Firebase and no cloud: each part is rated by Apple's on-device model
when the Mac or iPhone has Apple Intelligence on, or by code otherwise, and the label under the rating says which. The
Firebase hybrid path (and the cloud fallback and visit report) needs the config file and a real iPhone.

On a real iPhone (not tested from a fresh clone): Apple's on-device model needs an iPhone that supports Apple Intelligence (iPhone 15 Pro or later) with Apple Intelligence turned on. Connect it, pick it as the run destination, and in the ElementCall target under Signing & Capabilities choose your team (the bundle ID may need a prefix of your own). For the Firebase path, add your `GoogleService-Info.plist` to `ios/ElementCall/` and register the iOS App Check debug token (below).

### App Check debug tokens (one-time setup)
Firebase AI Logic is meant to run with App Check enforced, so dev builds send a registered debug token (free on Spark). Each platform uses one fixed token that lives in a gitignored file, so you register it once and never again (debug tokens don't expire):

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
The script keeps a token that is already in its file, so a token you registered before stays valid. Production web builds never read the token (reCAPTCHA Enterprise, now called Fraud Defense, when `VITE_RECAPTCHA_SITE_KEY` is set) and Release builds use App Attest. A shell `APPCHECK_DEBUG_TOKEN` (or `FIRAAppCheckDebugToken` in an Xcode scheme or UI test) still overrides the file. If a call fails with HTTP 403 from App Check, the token in that file isn't registered for that app yet.

## Evaluation

Offline, the phone caught 191 of 196 Poor or Severe parts, 1.6 s a part, on iPhone 17 in Airplane mode. Poor or Severe parts missed, of 196 (fewer is better): keyword search 62, rules alone 13, rules + phone model 5, rules + Gemini 0 but it needs signal. None of the other five was marked Good: 3 still flagged as worn, 2 handed back to the inspector instead of guessed. When it's unsure, the inspector decides.

Held-out test: 348 synthetic notes, 196 of them Poor or Severe. Exact rating: the phone 78.4%, Gemini 3.5 Flash-Lite plus code 98.3%. Adding the phone's model to the code rules cuts misses from 13 to 5. It costs exact rating: code rules alone are 93.1% exact but rate 23 parts too low; with the phone's model, 5 are too low and 68 too high, and most of those 68 are flagged for the inspector to check. The notes are synthetic. The shorthand rule in today's code came from the dev notes after the held-out notes had been scored once (Nov 25, 7 missed), so it is a design change checked on dev, then run on the phone, not a fresh test. Numbers to quote and every caveat: [eval/results/v2/headline.md](eval/results/v2/headline.md). The web's `/evals` page leads with the same three lines.

**Measured on an iPhone:** an iPhone 17 in Airplane mode, Nov 30 2026, Apple's on-device model through Firebase AI Logic (`ONLY_ON_DEVICE`) on every held-out note, with the ratings the phone stored. It answered 336 of the 348; its safety filter refused 12, which the phone rated with code or left for the inspector, as the app does. Median 1.6 s a part. 3 of the 5 misses are such refusals (V355, V404, V535; the model answered all three on Nov 25); the other 2 (V227, V517) the model rated Fair. Raw rows from the phone: [eval/results/device/iphone17-v2.json](eval/results/device/iphone17-v2.json). The Nov 25 run, before the shorthand rule, missed 7: [eval/results/device/scored-2026-11-25/apple-on-device-test.json](eval/results/device/scored-2026-11-25/apple-on-device-test.json).

**What each step costs:** keyword and code rules run on the phone with no model and send nothing; the phone's model also runs on the phone, with spotty or no signal; Gemini needs signal and is a cloud call per note.

The cloud task, the visit report, has its own eval: 96 synthetic visits with planted trends, links and repair order ([eval/visits/README.md](eval/visits/README.md), results in [eval/results/visit/TABLE.md](eval/results/visit/TABLE.md)). The report the app writes in code is scored there; the Gemini row is not run yet, so this README makes no accuracy claim for the cloud report.

Synthetic notes written from the public Caltrans Bridge Element Inspection Manual cells, with a held-out test split, a dev split and a blind relabel; see [eval/notes/DATASHEET-v2.md](eval/notes/DATASHEET-v2.md). Current numbers: [eval/results/v2/TABLES.md](eval/results/v2/TABLES.md) (regenerate with `npm run reportv2 -w eval/runner`). The offline rows need no credentials: `make eval` reruns keyword and code rules on both splits and the code row of Eval V, then rebuilds TABLES.md; afterwards `git diff eval/results` shows only timestamps (checked Nov 29). The model rows need the cloud or the iPhone.

## Repository

| Path | What |
| --- | --- |
| `spec/` | Single source of truth: the bridge rule pack, the note reader's lexicon (`evidence.json`), schemas, prompts, token budget, Remote Config defaults, golden vectors |
| `web/core` | TypeScript reference engine |
| `web/app` | Landing, `/try` (Alex's phone flow), `/district` (Sam's dashboard) |
| `ios/ElementCore` | Swift port of the engine, incl. the offline field state machine and the visit report; runs the same golden vectors |
| `ios/ElementCall` | The SwiftUI iPhone app |
| `firebase/` | Firestore rules + emulator tests, indexes, Remote Config template, seed builder and loader |
| `eval/` | Notes, runner, baselines, results, cached cloud answers |
| `docs/submission` | Devpost draft and the Mac build prompt |

Every golden vector in `spec/golden` passes on TypeScript and Swift (`npm test`, `swift test` in `ios/ElementCore`). Local gate: `make ci`. Architecture: [docs/architecture.md](docs/architecture.md).

## Every Firebase AI Logic call site

<!-- AI:START -->
All inference goes through Firebase AI Logic. The evidence parser, thresholds, guard, confidence, masking and record checks are deterministic code shared by the web app and the iPhone app. Keyboard dictation is the OS, not model inference.

**iOS** (firebase-ios-sdk 12.13.0+, FirebaseAILogic): the demo device
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:10](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L10): FirebaseAI.firebaseAI(backend: .googleAI())
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:45](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L45): HybridModel(primary: SystemLanguageModel.default, secondary: Gemini): the element call
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:48](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L48): respond(to:options:) with the on-device output cap (spec.json maxOutputTokens)
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:53](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L53): which model answered, from rawResponse.modelVersion
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:25](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L25): on-device availability banner
- [ios/ElementCall/Sources/FirebaseHybridProvider.swift:63](ios/ElementCall/Sources/FirebaseHybridProvider.swift#L63): cloud-only model for the visit report (one call per visit)
- [ios/ElementCall/Sources/FirebaseLive.swift:22](ios/ElementCall/Sources/FirebaseLive.swift#L22): App Check debug provider before FirebaseApp.configure()
- [ios/ElementCall/Sources/FirebaseLive.swift:11](ios/ElementCall/Sources/FirebaseLive.swift#L11): App Attest (release)

**Web** (Firebase JS SDK 13, firebase/ai): /try and the visit report for /district
- [web/core/src/providers/firebase.ts:30](web/core/src/providers/firebase.ts#L30): getAI(app, { backend: new GoogleAIBackend() })
- [web/core/src/providers/firebase.ts:35](web/core/src/providers/firebase.ts#L35): getGenerativeModel(ai, { mode, inCloudParams, onDeviceParams })
- [web/core/src/providers/firebase.ts:44](web/core/src/providers/firebase.ts#L44): generateContent, retried on 429/500/503
- [web/core/src/providers/firebase.ts:56](web/core/src/providers/firebase.ts#L56): which model answered, from response.inferenceSource
- [web/app/src/ai.ts:52](web/app/src/ai.ts#L52): App Check with reCAPTCHA Enterprise (Fraud Defense)
<!-- AI:END -->

## Limits, said plainly

- Firebase AI Logic hybrid inference is experimental; SDK versions are pinned.
- App Check is in the code (reCAPTCHA Enterprise on the web, App Attest in Release iPhone builds). The hosted /try with enforcement on is checked on submission day; until then, treat it as set up, not proven.
- On iPhone the on-device model is text only, so the app works from the spoken note.
- Two condition-state cells are still marked `verified: false` in the rule pack: CS4 of 2220 (bearing alignment) and of 2230 (bearing bulging). The app still applies them. The 2230 band (15% of pad thickness), the 2350 debris cells and the 1110 crack-width edges were checked against the AASHTO defect tables in Hawaii DOT's BrM quick reference.
- The rule pack covers 15 common elements (decks, slabs, girders, columns, abutments, pier caps, railings, joints, bearings) and a subset of each one's AASHTO defects. Missing ones an inspector would expect include 1100 exposed prestressing on prestressed girders (so the eval's broken-strand note is filed under 1090 exposed rebar), 1020 steel connections, 1900 distortion and 7000 impact damage. Culverts, timber and masonry elements are not covered.
- All bridges, structure numbers, inspections, ratings and notes in the demo data are invented; road and waterway names are real San Jose places used for illustration. Bridge owners are shown as City-, State- or County-owned, never as a named agency.
- Privacy on `/try`: Notes typed or spoken on /try may be sent to Google (Gemini through Firebase AI Logic to rate them, Chrome's speech service to hear them). The web app writes only an anonymous member record to the database (a random sign-in ID, a role and the time it joined); visits stay in the visitor's browser. Please don't enter personal information.
