# Cloud model comparison (element call, Nov 25 2026)

Same prompt (c1), same 61 seed notes + 70 missing-evidence variants, `ONLY_IN_CLOUD`, the app's own
`max_output_tokens` (32). Free tier only. Run: `npm run eval:cloud -- --model NAME [--sample 20]`.

| Model | Notes | Exact | Hard pairs | CS3/CS4 recall | Missing-evidence recall | Median latency | Answers failing the schema |
|---|---|---|---|---|---|---|---|
| gemini-3.5-flash-lite (live `model_routine`) | 61 + 70 | 98.4% | 94.4% (17/18) | 100% | 98.6% | 690 ms | 8 / 131 |
| gemini-3.1-flash-lite | 61 + 70 | 95.1% | 88.9% (16/18) | 100% | 98.6% | 703 ms | 130 / 131 |
| gemini-3.5-flash (20-note sample, hard first) | 20 | 85% | 88.9% (16/18) | 100% | - | 17.3 s | 20 / 20 |
| Code layer only, same 20 notes | 20 | 85% | 88.9% | 100% | - | - | - |

3.5 Flash-Lite answers come from the committed cache (real calls, Nov 24, same prompt); the other two are fresh calls on Nov 25.

Why 3.1 Flash-Lite and 3.5 Flash score exactly like the code layer: neither fits a valid answer in 32 output tokens.
3.1 Flash-Lite pretty-prints its JSON (spaces and newlines) and gets cut off; 3.5 Flash spends the budget thinking
and returns empty or partial text. Every cut-off answer falls back to the code layer, so those two rows measure the
code layer, not the model. On the same 20 notes 3.5 Flash-Lite got 19/20 (17/18 hard).

Decision: keep `model_routine` = gemini-3.5-flash-lite (best scores, 500 calls a day free, the only model that fits the
32-token answer). `model_review` (re-check and record check, 4,096 output tokens) stays gemini-3.5-flash for now; this
eval does not exercise that path.
