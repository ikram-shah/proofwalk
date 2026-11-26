# ProofWalk (Devpost draft)

**Tagline:** Talk through the bridge. Leave with the report.

**Subheading (proposed, not final):** The phone rates each bridge part as the inspector talks, with no signal, and one cloud call per visit writes the report the district engineer signs.

## Who it's for
- **Alex, field inspector** (iPhone app): under the bridge, signal spotty or gone, hands busy. Leaves with every rating settled and nothing to retype.
- **Sam, district engineer** (web dashboard): signs off each visit and decides which repairs get money first across the district.

## Inspiration
Under a bridge deck there is usually no signal. An inspector on a rented lift looks at a cracked abutment, writes "cracks wider than last time" and moves on. Back at the office someone has to turn that into a rating, and if the rating needed the crack width, the lift has to come back.

There are 624,193 bridges in the US National Bridge Inventory; 41,685 (6.7%) are rated poor (FHWA, Bridge Condition by Highway System 2025, as of June 15, 2025). Federal rules require each one to be inspected at intervals not to exceed 24 months (23 CFR 650.311), usually by someone standing under it, often with no signal. Put the same bridge in front of 49 inspectors from 25 states and their ratings spread over up to five values (FHWA reliability study, 2001). And by March 15, 2028, every bridge record has to be recoded to the new national standard (SNBI) and verified, with no temporary codes (FHWA memo, May 2022).

The judgment, the condition state of each element, is often made later at the office from photos and memory. If the call turns out to need a measurement nobody took (a Poor, or CS3, section-loss call needs remaining thickness, not an estimate), that is another access day, and an under-bridge truck with operator runs $3,500 to $7,000 a day.

## What it does
- **At each part (on-device):** the inspector talks about the part as they would write it on paper. Code reads the numbers, units, locations and negation; the on-device model (Apple's, via Firebase AI Logic `HybridModel`) returns a short answer: defect, condition state, quantity and what is missing. Code applies the rule pack's thresholds, so the model can raise a rating but never lower it. If the rating still needs one detail, such as crack width or remaining thickness, the phone asks one follow-up question while the inspector is still at the part. The part's card (condition-state cells, the evidence each state needs, last cycle's rating) is built in code on the phone, so it all works in airplane mode, and a change shows plainly: "Was Fair in 2024".
- **Once per visit (cloud):** when the inspector finishes the bridge and has signal, one cloud Gemini call reads the visit against past inspections and writes the visit report: what changed, links between parts (a leaking joint over a worse bearing), record checks (quantities that don't add up, changes without evidence, SNBI items left blank) and a ranked repair list. Without a model the same report is worked out in code and labelled so.
- **At the office (web):** the district view shows what changed and what to fix first, with a map. Nothing goes in the record until a person signs.

## Try it
- **Web, no install:** [HOSTED-URL]/try. Press **Run a sample bridge**: the phone rates four parts of Story Rd over Coyote Creek with no signal, then sends the visit and one cloud call writes the report. The report says where each step ran ("4 rated on this phone · 1 cloud call").
- **On-device in Chrome:** desktop Chrome 139 or later with `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` turned on rates the parts with Chrome's built-in Gemini Nano through Firebase AI Logic. Without it, code rates the parts on the page and the label says so.
- **iPhone:** the app runs Apple's on-device model through the same Firebase AI Logic hybrid API (iPhone 15 Pro or later with Apple Intelligence on). Build steps are in the repo README.

## How we built it
- One JSON spec (rule packs, evidence parser, schemas, prompts, token budget) drives a TypeScript reference engine and a Swift port; 181 golden vectors pass identically on both.
- iPhone (SwiftUI): Firebase AI Logic `HybridModel(primary: SystemLanguageModel.default, secondary: Gemini)`, one call per part with a fresh session, output capped at 128 tokens; where each answer ran is read from the response and counted on the report. Offline state machine in a Swift package tested on Linux.
- Web (React + Vite): `/try` phone flow in a browser and `/district` for the district engineer, Firebase JS SDK `getGenerativeModel` with hybrid modes, so desktop Chrome rates parts with its built-in Gemini Nano.
- Firebase: Firestore (rules with emulator tests: only the district engineer's role signs, sign-offs are append-only), Remote Config (model names, output cap), App Check, Anonymous Auth. Spark plan only, no Storage bucket.

## Why hybrid
| Reason | Why it needs both |
| --- | --- |
| No signal under the deck | The rating has to happen on the phone, because there is often no network where the inspector stands. |
| The access window | The missing detail has to be asked for while the lift is still under the span, not discovered at the office. |
| The rules don't fit on the phone | The manual and SNBI run to hundreds of pages; the phone carries one compact card per part that fits the ~4,000-token on-device window. |
| The whole bridge needs a wider view | Links between parts, past inspections and record checks need the full visit, so one cloud call per visit writes the report once the inspector has signal. |

How it routes, in code: each part call uses `PREFER_ON_DEVICE`, and with no signal only the phone's model or code answers (a note is never sent to the cloud while the app is offline). The visit report uses `ONLY_IN_CLOUD`. The final rating is the highest of the model's rating, the measured value's band and the rule floor, so the model can raise a rating but never lower it.

## Evaluation
540 synthetic field notes written from the condition-state cells of the public Caltrans Bridge Element Inspection Manual (2017), half of them hard cases (shorthand, negation, mixed units, values near a threshold, two defects in one note). Each note is labelled with the cell it came from. A second, blind labeller agreed on every condition state; 17 notes it flagged as ambiguous are left out of the headline. Split: 175 dev notes, 348 held-out test notes. Numbers below are exact condition-state match with 95% intervals, from `eval/results/v2/TABLES.md`.

Held-out test (348 notes):

| System | Exact rating | Poor or Severe caught (CS3/CS4 recall) | Missing detail caught |
| --- | --- | --- | --- |
| Keyword rules (baseline) | 48.0% [43-53] | 68.4% | 71.3% |
| Code layer only (no model) | 85.3% [81-89] | 82.1% | 96.3% |
| Gemini 3.5 Flash-Lite + code | 97.4% [95-99] | 100% | 100% |
| Gemini 3.1 Flash-Lite + code | 97.4% [95-99] | 100% | 98.6% (73 of 80 scored) |
| On-device (iPhone 17) + code | 76.4% [72-81] | 96.4% | 87.5% |

After the shorthand rule (same held-out notes, the stored answers re-scored offline with today's code). The rule teaches the code 21 inspector abbreviations ("pk rust", "exp rebar w/ SL", "struct review") and sends a note the phone's safety filter refuses to the cloud model when there is signal. The list came only from the dev notes; the held-out notes had been scored once before, so this is a design change checked on dev, not a fresh test. The prompt is unchanged, so the phone's answers stay the same.

| System | Exact rating | Poor or Severe caught | Missing detail caught |
| --- | --- | --- | --- |
| Code layer only | 93.1% [90-95] | 93.4% | 98.8% |
| On-device (iPhone 17) + code | 79.6% [75-84] | 99.0% [96-100] | 87.5% |

The same re-score puts Gemini 3.5 Flash-Lite + code at 98.3% exact and Gemini 3.1 Flash-Lite + code at 99.1%, both still catching every Poor or Severe part. Full tables: `eval/results/v2/rescore-test.md` and `rescore-dev.md`.

Dev split (175 notes):

| System | Exact rating | Poor or Severe caught | Missing detail caught | Median / p95 time |
| --- | --- | --- | --- | --- |
| Keyword rules | 57.1% [50-64] | 77.3% | 65.0% | - |
| Code layer only | 86.9% [81-91] | 83.5% | 87.5% | - |
| Gemini 3.1 Flash-Lite + code | 92.6% [88-96] | 94.8% | 97.5% | 837 / 15,672 ms |
| Gemini 3.5 Flash-Lite + code | 93.7% [89-96] | 95.9% | 97.5% | 631 / 1,091 ms |
| On-device (iPhone 17) + code | 78.3% [72-84] | 96.9% | 82.5% | 2,893 / 3,263 ms |

The dev cloud rows ran on the earlier prompt version (c1); the on-device rows and the held-out cloud rows ran on the shipped one (c2), so the phone and the cloud are compared on the held-out split only.

What it shows:
- On the held-out notes the model with code missed no Poor or Severe part. Code alone missed 35, keyword rules 62.
- The model adds most where words matter: shorthand notes went from 12 of 48 right with code alone to 47 of 48 with Gemini 3.5 Flash-Lite (held-out).
- Code is still better on mixed units: 14 of 15 with code alone, 10 of 15 with the model. That is the next case to fix.
- With the cloud model, a rating marked ready was right every time (100% of READY ratings on held-out), and no Poor or Severe part was marked ready.
- On the phone the model alone is much weaker (54.9% exact on held-out, against 95.1% for Gemini 3.5 Flash-Lite) and mostly rates too high. Code lifts it to 76.4%, below code alone (85.3%) on exact, but it catches far more Poor or Severe parts than code alone (96.4% against 82.1%; 7 missed against 35). The phone marks 11% of ratings ready and 95% of those were right; one Poor part was marked ready as Fair.
- Sending only the phone's NEEDS_CALL ratings (19%) to the cloud gives 80% exact and 96.9% Poor or Severe caught. With the shorthand rule the phone alone catches 99.0%; the two it still misses are "patch cracked and unsound" (word order) and `spld … 1.5" dp` (shorthand that only appears in the held-out notes, left out so the test stays untuned).
- Gemini 3.1 and 3.5 Flash-Lite tie on the held-out notes (each right on 4 notes the other missed; paired test p = 1.0). 3.5 Flash-Lite answers several times faster, so it is the cloud model.
- The cloud rows rate each part in the cloud. They show how far a model can go with the same card; the on-device row is the one the phone ships.

Limits: the notes are synthetic, so they show whether a model applies the manual's cells to inspector-style wording, not how often real notes look like this. Labels come from the writer of the notes and a blind second labeller, both Claude sessions; Ikram spot-checked 30 notes and changed none, and he is not a certified inspector. Public NBI element data for Delaware (2023 vs 2025, 2,933 elements) shows the worst condition state changed between cycles for 11% of elements, so "Was Fair in 2024" is a meaningful flag.

The cloud task has its own eval. Eval V is 96 synthetic visits with planted facts: a joint leaking onto a part that got worse, a dry joint over a part cracked for its own reason, a leak that lands on the slope, a crack that widens inside one condition state, a repaired part, a Severe part. The report the app writes in code when there is no model gets the trends right on 262 of 278 parts but finds none of the 16 widening cracks, and it can't tell a leak that lands on the slope from one that lands on the parts below, so 16 of its 32 links between parts are wrong. The cloud call is there for exactly this reading: Gemini 3.5 Flash-Lite, [CLOUD-V] (`eval/results/visit/TABLE.md`).

## Demo media
- Web phone flow and district view, captured in demo mode (visit report worked out in code and labelled so): `submission/web/web-demo.mp4` (0:29) and 14 screenshots in `submission/web/`.
- iPhone app in the simulator: `submission/ios/screens/` (screenshots) and `submission/ios/walkthrough.mp4`.

## Challenges
- Decode on device is slow, so the answer is short codes (defect, condition state, quantity, what is missing) plus at most one follow-up question.
- Numbers matter more than words near thresholds, so code applies the bands and the model only adds what text needs reading.
- The phone's model sees one part at a time; the trends and links need the whole visit and its history, so the cloud makes one call per visit, after the inspector is done, and the client retries busy answers before falling back to the code layer.

## What's next
An SDK for the inspection apps states already run, so the per-part rating and the visit report check every record against SNBI ahead of the 2028 deadline.

## Built with
Firebase AI Logic (hybrid), Gemini, Apple Foundation Models via Firebase, Firestore, Remote Config, App Check, SwiftUI, React, Vite, TypeScript.

**Disclaimer.** ProofWalk is a demo. Bridge names and places are used for illustration, and every inspection, rating and report is sample data that does not reflect any real structure's condition; it is not for engineering or safety decisions and is not affiliated with or endorsed by any agency.
