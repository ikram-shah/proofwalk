# RiserScribe: Devpost write-up (draft)

Placeholders in square brackets are for numbers and quotes only Ikram can supply.

## Inspiration

Fire sprinkler inspections happen in riser rooms and mechanical spaces: concrete, steel, no signal. The technician writes shorthand on a clipboard or a phone and types it up later. That note becomes the report the owner and the fire marshal read. When sprinklers fail to operate, the most common reason is that the system was shut off: 61% of the time [CITE-61]. A closed valve written as "vlv clsd" and found two days later is the failure that matters.

Florida made the stakes sharper in March 2026. Rule 69A-46.041 now requires owner notice within 24 hours for critical deficiencies and impairments, AHJ notice at 72 hours for an uncorrected impairment, and no GREEN tag while deficiencies from a previous inspection remain.

[QUOTE-1: practitioner, role]

## What it does

A tech sets the building context in three taps, then types or dictates a messy note. RiserScribe:

- turns it into up to three structured findings on the phone, with no signal;
- runs a deterministic impairment guard before and after the model (active, restored or test, ambiguous). The model can never lower it; only the tech's tap can;
- labels every finding with confidence computed in code: Ready to file, Check this, or Needs your call;
- shows a red card with a live clock for impairments: "AHJ notification deadline if uncorrected: 72:00:00. Notify owner immediately.";
- asks at most one follow-up question, with big chips for gloved hands;
- when signal returns, runs a masked cloud second opinion and one close check per inspection, which flags repeats from last year and blocks the GREEN tag;
- exports a closeout pack (CSV, summary, owner and AHJ notice drafts from templates) through the native share sheet.

It drafts, never decides. The licensed tech reviews and signs every entry.

## Why hybrid is forced

- The on-device window is about 4,000 tokens (4,096 on iOS) and on-device output should stay under 256 tokens. Structuring one note fits: our token budget is enforced in code and trims few-shot examples, company rules and rule lines before it ever sends an over-budget request.
- The Florida rule pack, company rules and last year's history together are several times that window. The second opinion and the close check are cloud by construction.
- A contractor's fleet is mixed. Phones with Gemini Nano or Apple Intelligence run on-device; older phones get the same app through the SDK's automatic cloud fallback.

## How we used Firebase

- **Firebase AI Logic, hybrid**: Android `generativeModel(onDeviceConfig = OnDeviceConfig(PREFER_ON_DEVICE, maxOutputTokens = 256))` with `generateObject` structured output, `checkStatus`/`download`/`warmUp`, BUSY backoff and the battery-quota switch to cloud. iOS `HybridModel(primary: SystemLanguageModel.default, secondary: Gemini)` with a fresh session per call. Web `getGenerativeModel(ai, { mode })`. Separate `ONLY_IN_CLOUD` instances for review. File and line links: README, "Where Firebase AI Logic is called".
- **Provenance** comes from the SDK response: `inferenceSource` on Android and web, `rawResponse.modelVersion` on iOS. The HUD shows source, model, latency and bytes sent; MOCK and FIXTURE are always labelled.
- **App Check**: Play Integrity, App Attest, reCAPTCHA v3; debug providers only in debug builds.
- **Auth**: anonymous, for the demo org.
- **Firestore** with offline persistence: findings, cloud jobs with a `rev`/`baseRev` staleness check, proposals, company rules. Security rules enforce rev increments, unapproved job creation and senior-only company rules (15 emulator tests).
- **Remote Config**: model names (`gemini-3.5-flash-lite` routine, `gemini-3.8-flash` review), prompt and rule-pack versions, feature flags.
- Everything runs on the Spark plan: no Cloud Functions, no Storage.

## Safety design

- Three-state guard in code, with negation ("valve not closed"), normal-state exceptions ("aux drain closed after test"), near-misses ("cracked open", "position unknown") and restoration qualifiers. Ambiguous means a red-bordered confirmation card until the tech taps.
- Confidence from five checks, not model self-report: schema valid, rule ID verified against the whitelist, no ambiguity words, not jurisdiction-sensitive, guard not ambiguous.
- Masking before any cloud call (codes, PINs, phone numbers, emails, long digit runs). The cloud request builder accepts only a `MaskedText` type, and the tech approves the masked excerpt first. We claim nothing beyond these patterns.
- Cloud results are proposals. A class increase shows as "Escalated by cloud review" and needs the tech's accept; a decrease is advice only; a stale proposal is never applied; the clock never resets.
- One shared JSON spec drives TypeScript, Kotlin and Swift, and 192 golden vectors pass on all three.

## Eval

[Paste the README eval table here after H5/H6.]

- 50 notes (25 derived from public San Francisco fire violation categories and rewritten as invented shorthand, 25 synthetic), self-labelled with a written rubric; [N] notes blind-checked by a practitioner.
- Guard stress set (54 cases): trigger-phrase recall 100%, 0% false positives on restored, negated and normal-state cases, near-misses routed to confirmation 100%. Paraphrases with no trigger words: held-out recall 0/6. The guard is a floor; the model and the tech cover paraphrases, which is why the guard-off versus guard-on impairment recall rows matter.
- On-device: [Gemini Nano row], [Apple Foundation Models row], latency p50 [x] ms.

What we dropped: a second on-device self-consistency pass. It would double on-device calls per capture (latency and the per-app battery quota) for a signal that code checks already give, so confidence is computed in code instead.

## Challenges

- Keeping three platforms identical: solved with one JSON spec and shared golden vectors, including the cloud-review accept flow.
- Fitting a useful prompt in a 4K window: a conservative token estimator and a fixed trim order.
- Not letting a model near the safety call: the guard and the deadlines are code, and the model can only raise a class.

## What's next

NFPA 72 fire alarm pack, more jurisdictions beyond Florida, and integrations with the platforms contractors already use.

[QUOTE-2: practitioner, role]

## Disclosure

The research, deck and site were made during the submission window. Rule lines are written in our own words with section references only; NFPA text is not reproduced. All building data is invented.

## Disclaimer

RiserScribe drafts, never decides. Every entry is reviewed and signed by the licensed technician.
