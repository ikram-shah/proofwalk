# ProofWalk (Devpost draft)

**Tagline:** The bridge condition call and its evidence, made at the element with no signal, re-checked by the cloud.

**Subheading (proposed, not final):** Settle each bridge element's condition call under the bridge, offline, and have the cloud re-read every one.

## Inspiration
There are 624,193 bridges in the US National Bridge Inventory; 41,685 (6.7%) are rated poor (FHWA, Bridge Condition by Highway System 2025, as of June 15, 2025). Federal rules require each one to be inspected at intervals not to exceed 24 months (23 CFR 650.311), usually by someone standing under it, often with no signal. Put the same bridge in front of 49 inspectors from 25 states and their ratings spread over up to five values (FHWA reliability study, 2001). And by March 15, 2028, every bridge record has to be recoded to the new national standard (SNBI) and verified, with no temporary codes (FHWA memo, May 2022).

The judgment, the condition state of each element, is often made later at the office from photos and memory. If the call turns out to need a measurement nobody took (a CS3 section-loss call needs remaining thickness, not an estimate), that is another access day, and an under-bridge truck with operator runs $3,500 to $7,000 a day.

## What it does
- **Night before (cloud):** the cloud compiles one card per element of tomorrow's bridges: the condition-state cells for its defects, the evidence each state needs, last cycle's call and district rules. Cards are cached on the iPhone.
- **Under the bridge (on-device):** the inspector writes or dictates the note as they would on paper. A live checklist ticks as they type: defect, location, quantity, crack width, remaining thickness, photo with scale. The items depend on what the note implies: "some section loss at bottom flange" leans CS3, so "remaining thickness" and "photo with scale" turn amber while the lift is still under the span. On a pause, the on-device model (Apple's, via Firebase AI Logic `HybridModel`) returns about 20 tokens of codes; code applies the card's thresholds, so the model can raise a call but never lower it. Works in airplane mode.
- **Back in coverage (cloud):** every call is re-read by cloud Gemini with the photo, the full element text and past cycles; whole-bridge checks catch quantities that don't add up, changes without evidence and SNBI items left blank. The program manager's web queue shows "ready to certify" per bridge and only the disagreements. A person certifies.
- **Same engine, new card:** swap in a HUD NSPIRE bathroom card and "outlet by tub cover missing, wires showing" becomes Electrical: Outlet, Switch / Exposed conductor / Life-threatening.

## How we built it
- One JSON spec (rule packs, evidence parser, schemas, prompts, token budget) drives a TypeScript reference engine, a Swift port and a Kotlin port; 123 golden vectors pass identically on all three.
- iPhone (SwiftUI): Firebase AI Logic `HybridModel(primary: SystemLanguageModel.default, secondary: Gemini)`, a fresh session per call, 32-token output cap; the model label is read from the response. Offline state machine in a Swift package tested on Linux.
- Web (React + Vite): `/try` field flow and `/review` queue, Firebase JS SDK `getGenerativeModel` with hybrid modes.
- Firebase: Firestore (rules + 14 emulator tests: append-only re-checks tied to the call revision, only a manager certifies), Remote Config (model names, output cap, typing pause), App Check, Anonymous Auth. Spark plan only: photo thumbnails live in Firestore, no Storage bucket.

## Why hybrid
| Reason | Why it needs both |
| --- | --- |
| The access window | The call and its evidence must be settled at the element, under a rented lift. |
| No signal under the deck | Combined with the access window, the call has to run on the phone. |
| The rules don't fit on the phone | The manual and SNBI run to hundreds of pages; the cloud compiles a card that fits the ~4,000-token on-device window. |
| A second reader for every call | The cloud re-checks 100% of calls with the photo; today a DOT reviews a portion. |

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
- Web reviewer and browser field flow, recorded on the live project: `submission/web/web-demo.mp4` (1:01) and 12 screenshots in `submission/web/`.
- iPhone app in the simulator: `submission/ios/` (screenshots and video).

## Challenges
- Decode on device is slow, so the output is codes, not sentences: defect, CS, quantity, missing-evidence ids.
- Numbers matter more than words near thresholds, so code applies the bands and the model only adds what text needs reading.
- The on-device model on iPhone is text only: the photo is captured and read by the cloud re-check.
- Free-tier quotas are real constraints on a Spark project: gemini-3.8-flash allows 20 calls a day, so the re-check runs on gemini-3.5-flash, and the client retries 429/500 answers before falling back to the code layer.

## What's next
An SDK for the inspection apps states already run, and the compiled card plus 100% QC layer against SNBI ahead of the 2028 deadline.

## Built with
Firebase AI Logic (hybrid), Gemini, Apple Foundation Models via Firebase, Firestore, Remote Config, App Check, SwiftUI, React, Vite, Kotlin, TypeScript.

Demo data: every bridge, structure number and note is invented.
