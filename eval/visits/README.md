# Eval V: the visit report (the cloud task)

The phone rates each part; once per visit, one cloud call writes the visit report. Eval A/D score the per-part rating. Eval V scores the report.

**What it is.** 96 synthetic bridge visits (`visits.jsonl`), 16 of each type, built by `eval/datagen/build-visits.mjs` (fixed seed, rebuilds byte for byte). Each visit has three past inspections per part (2020, 2022, 2024), today's ratings from the phone, and planted facts. Written by Claude from the rule pack; no Gemini involvement. Gold is what was planted, never the output of the app's code or a model.

| Type | What is planted | What a good report does |
| --- | --- | --- |
| leak_link | A joint leaking onto a part that got worse | Links the joint to that part and fixes the joint first |
| dry_joint | A joint rated Fair for debris, no leak, area below dry; the part below cracked for its own reason | No link; the cracked part first |
| leak_elsewhere | A joint leaking onto the slope; the part below unchanged and dry | No link |
| creep (crack growth inside one state) | Same condition state three cycles running, crack widening each time (inside the Fair band) | Calls the part worse |
| better | A part repaired since 2024 | Calls it better |
| severe | A Severe part, plus a joint with debris and no leak | Severe part first, now, no link |

**What is scored** (`eval/runner/src/visit.ts`): trend per part (a part the report leaves out counts as unchanged), crack growth inside one state found (the `creep` type; not concrete creep), link precision and recall as (cause, part) pairs, visits with exactly the right links, the first repair, and every Severe part marked NOW.

**Run:** `npm run visit -w eval/runner -- --provider code` (offline) or `-- --provider firebase --model <name>` (96 cloud calls, cached in `eval/cache/visit-<model>/`). Results land in `eval/results/visit/`.

**Limits.** The visits are synthetic and short (two or three parts). They test whether the report reads the notes and the history the way an inspector would, not how often real visits look like this. Labels were written by the same session that wrote the visits; there is no second labeller yet.
