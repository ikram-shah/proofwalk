# ProofWalk (Devpost draft)

**Tagline:** Talk through the bridge. Leave with the report.

**Subheading (proposed, not final):** The phone rates each bridge part as the inspector talks, with no signal, and one cloud call per visit writes the report the manager signs.

## Inspiration
There are 624,193 bridges in the US National Bridge Inventory; 41,685 (6.7%) are rated poor (FHWA, Bridge Condition by Highway System 2025, as of June 15, 2025). Federal rules require each one to be inspected at intervals not to exceed 24 months (23 CFR 650.311), usually by someone standing under it, often with no signal. Put the same bridge in front of 49 inspectors from 25 states and their ratings spread over up to five values (FHWA reliability study, 2001). And by March 15, 2028, every bridge record has to be recoded to the new national standard (SNBI) and verified, with no temporary codes (FHWA memo, May 2022).

The judgment, the condition state of each element, is often made later at the office from photos and memory. If the call turns out to need a measurement nobody took (a CS3 section-loss call needs remaining thickness, not an estimate), that is another access day, and an under-bridge truck with operator runs $3,500 to $7,000 a day.

## What it does
- **At each part (on-device):** the inspector talks about the part as they would write it on paper. Code reads the numbers, units, locations and negation; the on-device model (Apple's, via Firebase AI Logic `HybridModel`) returns a short answer: defect, condition state, quantity and what is missing. Code applies the rule pack's thresholds, so the model can raise a rating but never lower it. If the rating still needs one detail, such as crack width or remaining thickness, the phone asks one follow-up question while the inspector is still at the part. The part's card (condition-state cells, the evidence each state needs, last cycle's rating) is built in code on the phone, so it all works in airplane mode, and a change shows plainly: "Was Fair in 2024".
- **Once per visit (cloud):** when the inspector finishes the bridge and has signal, one cloud Gemini call reads the visit against past inspections and writes the visit report: what changed, links between parts (a leaking joint over a worse bearing), record checks (quantities that don't add up, changes without evidence, SNBI items left blank) and a ranked repair list. Without a model the same report is worked out in code and labelled so.
- **At the office (web):** the district view shows what changed and what to fix first, with a map. Nothing goes in the record until a person signs.

## How we built it
- One JSON spec (rule packs, evidence parser, schemas, prompts, token budget) drives a TypeScript reference engine and a Swift port; 181 golden vectors pass identically on both.
- iPhone (SwiftUI): Firebase AI Logic `HybridModel(primary: SystemLanguageModel.default, secondary: Gemini)`, one call per part with a fresh session, output capped at 128 tokens; the label on screen is read from the response. Offline state machine in a Swift package tested on Linux.
- Web (React + Vite): `/try` phone flow in a browser and `/district` for the program manager, Firebase JS SDK `getGenerativeModel` with hybrid modes.
- Firebase: Firestore (rules with emulator tests: only a manager signs, sign-offs are append-only), Remote Config (model names, output cap), App Check, Anonymous Auth. Spark plan only, no Storage bucket.

## Why hybrid
| Reason | Why it needs both |
| --- | --- |
| The access window | The call and its evidence must be settled at the element, under a rented lift. |
| No signal under the deck | Combined with the access window, the call has to run on the phone. |
| The rules don't fit on the phone | The manual and SNBI run to hundreds of pages; the phone carries one compact card per part that fits the ~4,000-token on-device window. |
| The whole bridge needs a wider view | Links between parts, past inspections and record checks need the full visit, so one cloud call per visit writes the report once the inspector has signal. |

## Evaluation
Synthetic notes written from the public Caltrans Bridge Element Inspection Manual cells, labelled with the cell they came from, 30% hard pairs near thresholds.

| System | CS3/CS4 recall | Exact CS | Missing-evidence recall |
| --- | --- | --- | --- |
| Keyword rules (baseline) | 82% | 66% | 73% |
| Code layer only (no model) | 100% | 95% | 99% |
| On-device + card (iPhone 17) | [DEVICE] | [DEVICE] | [DEVICE] |
| Cloud + card (gemini-3.5-flash-lite) | 100% | 98% | 99% |

Every row is on the same 61 hand-written seed notes (27 rated CS3/CS4, 18 hard pairs near thresholds) and 70 one-item-removed variants for missing evidence. The cloud row ran through Firebase AI Logic on the live project: all 131 calls answered in the cloud (8 answers were cut off by the 32-token cap and fell back to the code layer), 100% within one condition state, 94% exact on the hard pairs, median 690 ms per call. Of the free-tier models, gemini-3.5-flash-lite was the only one that fits the 32-token answer: gemini-3.1-flash-lite and gemini-3.5-flash were cut off on nearly every call (eval/results/compare/MODELS.md). The code-layer row is optimistic (the same session wrote the notes and the lexicon); the generated ~1,500-note set with a 300-note hand check is the real test and is not run yet. On-device speed on the iPhone 17: [IPHONE-SPEED]. Public NBI element data (Delaware, 2023 vs 2025) shows the worst condition state of an element changed between cycles for 11% of elements, so "was CS1 in 2024" is a meaningful flag, not noise. FHWA's 68%-within-one figure is on the old 0-9 scale: context, not a baseline.

## Demo media
- Web phone flow and district view, captured in demo mode (visit report worked out in code and labelled so): `submission/web/web-demo.mp4` (0:29) and 14 screenshots in `submission/web/`.
- iPhone app in the simulator: `submission/ios/screens/` (screenshots) and `submission/ios/walkthrough.mp4`.

## Challenges
- Decode on device is slow, so the answer is short codes (defect, condition state, quantity, what is missing) plus at most one follow-up question.
- Numbers matter more than words near thresholds, so code applies the bands and the model only adds what text needs reading.
- Free-tier quotas are real constraints on a Spark project, so the cloud makes one call per visit, not per part, and the client retries 429/500 answers before falling back to the code layer.

## What's next
An SDK for the inspection apps states already run, so the per-part rating and the visit report check every record against SNBI ahead of the 2028 deadline.

## Built with
Firebase AI Logic (hybrid), Gemini, Apple Foundation Models via Firebase, Firestore, Remote Config, App Check, SwiftUI, React, Vite, TypeScript.

Demo data: every bridge, structure number and note is invented.
