# Labeling rubric (Eval A and D)

Each note is labelled with the rule-pack cell it was written from: element, defect, condition state (CS1-CS4). The cells paraphrase the Caltrans Bridge Element Inspection Manual (2017); see `spec/rulepack.bridge.v1.json` and DATA_SOURCES.md.

## Eval A: note → condition state
- Gold CS = the state of the cell the note was written from.
- When the note gives a measurement, the gold CS is the band that holds it (e.g. 1130 cracking: under 0.012 in CS1; 0.012 to 0.05 in CS2; over 0.05 in CS3). Band edges follow the manual: 0.012 in and 0.05 in are CS2.
- Severity words decide when no measurement is given ("section loss" or "pack rust" on steel = CS3; "warrants structural review" = CS4; "does not warrant structural review" does not).
- "No defects" on an element = CS1 for the whole element.
- Hard pairs (`hard: true`): values at or just past a band edge, negations, shorthand or hedged wording. Target 30% of the set.

## Eval D: missing evidence
- Start from an Eval A note whose evidence is complete for its gold state; delete exactly one required item (`remove` holds the exact text).
- Only delete text that really removes the item: if a spall note keeps its depth after the diameter is deleted, "spall depth or diameter" is still present, so that deletion is not a D case.
- Metric: missing-item recall = share of variants where the system lists the deleted item as missing.

## Hand check of the generated set (HUMAN_TODO E-H5)
Read 300 generated notes at random. For each: does the note match its cell (yes / no / ambiguous)? Report agreement = yes / (yes + no), and drop or relabel the rest before the final table. Never write names, addresses or real structure numbers into a note.
