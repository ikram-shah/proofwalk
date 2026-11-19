# RiserScribe

On-device deficiency co-pilot for fire sprinkler inspection technicians. It drafts, never decides: the licensed tech signs off on every entry.

Work in progress. See [PLAN.md](PLAN.md) and [PROGRESS.md](PROGRESS.md).

License: Apache-2.0.

## Eval

<!-- EVAL:START -->
Eval set: 50 notes (25 real-derived, 25 synthetic), prompt p1, rule pack fl.v1. Mock is rule-based code, not a model. Pending rows name the command that fills them.

| Row | Schema valid | Class acc. (real / synth) | No-finding notes | Impairment recall guard off / on | Rule-ID verified | Latency p50 / p95 | Calls |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Guard only (deterministic baseline) | n/a | 19.1% (8% / 31.8%) | 100% | 0% / 100% | n/a | n/a / n/a | MOCK 50 |
| Mock (not a model) | 100% | 76.6% (72% / 81.8%) | 50% | 100% / 100% | 100% | n/a / n/a | MOCK 50 |
| Cloud gemini-3.5-flash-lite | pending | pending | pending | pending | pending | pending | `HUMAN_TODO H5: npm run eval:cloud` |
| Cloud gemini-3.8-flash | pending | pending | pending | pending | pending | pending | `HUMAN_TODO H5: npm run eval:cloud` |
| Gemini Nano on Android device | pending | pending | pending | pending | pending | pending | `HUMAN_TODO H6: Android hidden Eval screen, then npm run eval:table` |
| Apple Foundation Models on iOS device | pending | pending | pending | pending | pending | pending | `HUMAN_TODO H6: iOS hidden Eval screen, then npm run eval:table` |
| Chrome on-device (web) | pending | pending | pending | pending | pending | pending | `HUMAN_TODO H6: web /try?eval=1 in Chrome with built-in AI, then npm run eval:table` |

Guard stress set (54 cases): trigger-phrase recall 100%, false positives on restored/negated/normal-state 0%, near-misses routed to AMBIGUOUS 100%, paraphrase recall 66.7% (held-out 0%). Paraphrases without trigger words are left to the model and the tech; the guard is a floor, not the whole safety story.
<!-- EVAL:END -->
