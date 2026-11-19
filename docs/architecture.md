# Architecture

## Capture flow (every platform)

1. Context header once per inspection (system type, occupancy hazard, sprinklered).
2. Note typed or dictated with the OS keyboard.
3. Guard pre-pass on the raw note (spec/guard.json): per-sentence ACTIVE / RESTORED_OR_TEST / AMBIGUOUS / NONE.
4. Prompt builder: system prompt, compact rule lines, top company rules, few-shot examples, context, note. Token budget (spec/budget.json): estimate = ceil(UTF-8 bytes / 3); trim few-shot → company rules → rule lines; split the note if still over. Never sends an over-budget request.
5. Inference through the provider interface (Firebase hybrid, Fixture or Mock). At most 256 output tokens, at most 3 findings.
6. Tolerant parse + strict validation (spec/schema.ondevice.json). No on-device retry; invalid output becomes Needs your call with the raw text kept.
7. Guard post-pass: final class = more severe of model and guard. ACTIVE forces impairment; AMBIGUOUS forces a confirmation card; a missing impairment is injected as a guard finding.
8. Confidence in code (spec/confidence.json): schema valid, rule ID verified, no ambiguity words, not jurisdiction-sensitive, guard not ambiguous.
9. At most one follow-up: guard confirmation chips, then missing location, then the model's question. The answer re-runs as a new single-turn call.
10. Findings stored locally (and in Firestore in live mode) with UUIDv7 IDs and a `rev` counter; cloud jobs queued as documents.

## Cloud jobs

A job stores `baseRev` and a masked payload built only from `MaskedText`. It runs only after the tech approves the excerpt and the device is online. Results become proposals. A proposal is stale if the finding's `rev` changed; stale proposals are shown, never applied. Class increases show as "Escalated by cloud review" and need the tech's accept; decreases are advice only. Deadlines on escalation are recomputed from the original finding time and the earlier due date is kept, so a clock never resets.

## Provider selection

FirebaseHybridProvider when real config is present (and `RS_AI_MODE` is not `mock`); otherwise FixtureProvider for prompts with a recording (key = sha256(promptVersion + model + input)); otherwise MockProvider. The HUD always shows which one answered.

## Backend

Firestore paths under `orgs/{orgId}`: members, buildings (+ seeded read-only history), inspections (+ findings + proposals, jobs), companyRules. Rules: default deny, members only, history never client-writable, findings require rev 0 on create and rev+1 on update, jobs must be created unapproved with a string payload, company rules writable by seniors only. 15 emulator tests in firebase/rules-tests.
