# Eval V results: the visit report

From `eval/results/visit/*.json` (`npm run visit -w eval/runner`). 96 visits; see `eval/visits/README.md`.

| System | Trend right | Crack growth inside one state found | Link precision | Link recall | Visits with exactly the right links | First repair right | Severe parts marked repair now |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Code (the report the app writes with no model; re-run Nov 29, same result as Nov 25) | 262/278 (94.2%) | 0/16 | 50.0% (16 of 32) | 100% (16/16) | 80/96 (83.3%) | 80/80 (100%) | 16/16 |
| Gemini 3.5 Flash-Lite (one cloud call per visit) | not run yet | not run yet | not run yet | not run yet | not run yet | not run yet | not run yet |

What the code row shows: code links a joint to the damaged parts below it only when the joint leaks, so it gets dry and debris-only joints right. It can't tell when a leak lands on the slope instead of the parts below, so it still makes 16 wrong links on that visit type. It reads condition states and quantities, not crack widths across years, so it misses every crack that widens inside one state. These are the reading tasks the cloud call is there for; the cloud row will measure whether it does them. (Before the Nov 25 fix that limits links to leaking joints, the code row was 16 of 64 links right and 48/80 first repairs.)

**The cloud row is not run yet.** It needs the project's Firebase web config and App Check debug token in `web/app/.env.local`, which are kept out of the repo. To fill it: `npm run visit -w eval/runner -- --provider firebase` (96 calls about 4.5 s apart, about 8 minutes, inside the Gemini free tier's per-minute pacing; answers are cached in `eval/cache/visit-<model>/`, so a rerun is free). The run stops on a rate or quota limit and writes no partial result. Until then, no claim about the cloud report's accuracy on this eval is made anywhere in the repo.

"Crack growth inside one state" is the `creep` visit type in the code: a crack that widens each cycle while the part stays in the same condition state. It has nothing to do with concrete creep, the material's slow deformation under load.
