# Eval V results: the visit report

From `eval/results/visit/*.json` (`npm run visit -w eval/runner`). 96 visits; see `eval/visits/README.md`.

| System | Trend right | Creep found | Link precision | Link recall | Visits with exactly the right links | First repair right | Severe marked NOW |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Code (the report the app writes with no model) | 262/278 (94.2%) | 0/16 | 50.0% (16 of 32) | 100% (16/16) | 80/96 (83.3%) | 80/80 (100%) | 16/16 |
| Gemini 3.5 Flash-Lite (one cloud call per visit) | [CLOUD-V] | [CLOUD-V] | [CLOUD-V] | [CLOUD-V] | [CLOUD-V] | [CLOUD-V] | [CLOUD-V] |

What the code row shows: code links a joint to the damaged parts below it only when the joint leaks, so it gets dry and debris-only joints right. It can't tell when a leak lands on the slope instead of the parts below, so it still makes 16 wrong links on that visit type. It reads condition states and quantities, not crack widths across years, so it misses every crack that widens inside one state. These are the reading tasks the cloud call is there for; the cloud row measures whether it does them. (Before the Nov 25 fix that limits links to leaking joints, the code row was 16 of 64 links right and 48/80 first repairs.)
