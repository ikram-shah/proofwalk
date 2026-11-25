# Eval V results: the visit report

From `eval/results/visit/*.json` (`npm run visit -w eval/runner`). 96 visits; see `eval/visits/README.md`.

| System | Trend right | Creep found | Link precision | Link recall | Visits with exactly the right links | First repair right | Severe marked NOW |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Code (the report the app writes with no model) | 262/278 (94.2%) | 0/16 | 25.0% (16 of 64) | 100% (16/16) | 48/96 (50.0%) | 48/80 (60.0%) | 16/16 |
| Gemini 3.5 Flash-Lite (one cloud call per visit) | [CLOUD-V] | [CLOUD-V] | [CLOUD-V] | [CLOUD-V] | [CLOUD-V] | [CLOUD-V] | [CLOUD-V] |

What the code row shows: code links any joint rated Fair or worse to the damaged parts below it, so it links dry joints and leaks that land on the slope (48 wrong links), and then ranks the joint first, even above a Severe girder (0/16 first repair right on that type, though the girder is still marked NOW). It reads condition states and quantities, not crack widths across years, so it misses every crack that widens inside one state. These are the reading tasks the cloud call is there for; the cloud row measures whether it does them.
