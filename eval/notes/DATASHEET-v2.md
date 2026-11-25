# Datasheet: Eval A/D v2 notes (eval/notes/v2.jsonl)

## What it is
540 short bridge-inspection field notes, each labelled with a defect and a condition state (CS1-CS4), for scoring the element call (note to condition state, Eval A) and missing-evidence detection (Eval D). 120 notes carry one removable evidence item, which makes 120 Eval D cases.

**The notes are synthetic.** Claude wrote them from the condition-state cells and bands in `spec/rulepack.bridge.v1.json` (a paraphrase of the Caltrans Bridge Element Inspection Manual, 2017) using the generator `eval/datagen/build-v2.mjs` (fixed seed, rebuilds byte for byte). No inspector wrote them and no real structure is described. They test whether a model applies the manual's cells to inspector-style wording; they do not show how often real notes look like this.

**No Gemini involvement.** Gemini is the model family under test, so no Gemini model wrote, labelled or filtered any note (the older `generate.ts` path, which asks Gemini to write notes, is not used here).

## How the labels were made
- Gold = the cell a phrase was written from, or for a measured value, the band that holds it. Values in mm and fractions are converted to inches in code before the band is applied, and every measured note is checked to land in the intended band (the generator stops on a mismatch).
- Two defects in one note: the worse state is gold (the call prompt says never go below a state the note supports).
- Band-parser check (`npm run checkv2 -w eval/runner`): the deterministic code layer agrees with gold on 415 of 540. All 125 disagreements were read: each is a code-layer gap (shorthand, negation, mm and fraction parsing, two defects, rust-staining and joint wording), not a label error.
- Blind relabel: a separate Claude session (Sonnet) saw only the rubric and the note text, never these labels or the generator, and labelled all 540 (`eval/notes/v2.blind.jsonl`). Blindness was enforced by instruction; the session's file reads could not be audited afterwards.
  - Condition state: 540/540 agree (Cohen's kappa 1.00).
  - Defect: 535/540 agree; the 5 differences are all CS1 notes ("no debris", "free to move") where one labeller names the defect and the other says none, so defect accuracy is scored on CS2-CS4 only.
  - After the relabel, 3 notes were reworded ("exposed strand" became "exposed rebar" on non-prestressed elements, V222, V290, V320); their labels did not change.
  - Full agreement is expected here, because each note was written to match one cell. It shows the labels have no construction errors; it does not mean real notes are this clear.
- Ambiguous: the blind labeller flagged 17 notes (V044, V049, V077, V079, V100, V115, V152, V215, V219, V222, V349, V362, V369, V390, V399, V505, V510) where a careful inspector could pick another state, mostly rust staining without "heavy build-up" (CS2 or CS3). They stay in the file and are excluded from the headline score; results are reported with and without them.
- Ikram spot-checked 30 random notes (`eval/notes/SPOTCHECK-v2.md`) on 2026-11-24 PT and changed no label. He is not a bridge inspector, so this checks that labels read sensibly, not inspector agreement. Labels are final.

## Composition
Half the notes are hard cases (`hard: true`, 287 of 540), each tagged with `hardType`:
- edge: 20
- hedged: 11
- multi: 30
- negation: 62
- onedim: 7
- range: 3
- rcband: 3
- severity: 55
- shorthand: 71
- units: 25

(edge = at or just past a band edge; units = mm or fractions; hedged = "~", "approx"; severity = state given by words only; negation = a negated cue; shorthand = field abbreviations; range = several values, the worst governs; onedim = one spall dimension over the limit; rcband = a crack width that is CS2 under the RC bands but CS3 for prestressed; multi = two defects.)

| state | dev | test | all |
|---|---|---|---|
| CS1 | 19 | 41 | 60 |
| CS2 | 60 | 114 | 174 |
| CS3 | 71 | 145 | 216 |
| CS4 | 30 | 60 | 90 |

| difficulty | dev | test | all |
|---|---|---|---|
| hard | 95 | 192 | 287 |
| plain | 85 | 168 | 253 |

| defect | CS1 | CS2 | CS3 | CS4 |
|---|---|---|---|---|
| 1000 Corrosion (steel) | 0 | 16 | 22 | 10 |
| 1010 Fatigue crack (steel) | 0 | 8 | 12 | 8 |
| 1080 Delamination, spall or patched area | 0 | 30 | 41 | 12 |
| 1090 Exposed rebar | 0 | 16 | 20 | 10 |
| 1110 Cracking (prestressed concrete) | 6 | 12 | 12 | 5 |
| 1120 Efflorescence or rust staining | 0 | 16 | 19 | 6 |
| 1130 Cracking (RC and other) | 15 | 40 | 45 | 14 |
| 2210 Movement (bearing) | 2 | 7 | 14 | 4 |
| 2220 Alignment (bearing) | 1 | 5 | 5 | 3 |
| 2230 Bulging, splitting or tearing (elastomeric) | 0 | 7 | 8 | 3 |
| 2310 Leakage (joint) | 2 | 10 | 10 | 11 |
| 2350 Debris impaction (joint) | 1 | 7 | 8 | 4 |
| none (no defect) | 33 | 0 | 0 | 0 |

Eval D removals (one per note): location 22, quantity 22, crack width 24, remaining thickness 2, photo with scale 24, spall size 16, engineer notified 10. Each removal deletes the only mention of that item (checked by the code layer's evidence detector; 2 removals it cannot confirm, a location it does not parse and a spall size in mm, were read and kept).

## Splits
Stratified by defect, state and difficulty: 180 dev, 360 held-out test. Prompts and harness may be tuned on dev only; the test split is scored once per model and configuration. The 61 hand-written seed notes (`seed.jsonl`) stay as a regression set and are not part of v2.

## Known limits
- Synthetic and templated: phrasing variety is limited to what the generator's phrase banks hold (about 15 elements, 12 defects).
- Labels and notes come from one writer (Claude); the blind relabel was a second Claude session, not a human inspector. The 30-note spot-check by Ikram (no labels changed; not a certified inspector) is the only human check.
- Four defects (1110, 2220, 2230, 2350) use bands the rule pack marks unverified against a public source; their notes are scored like the rest and reported separately.
- English only; no photos.
