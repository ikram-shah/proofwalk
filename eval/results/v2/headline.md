# Eval v2 headline numbers (quote these)

Held-out split: 348 synthetic notes (360 minus 12 marked ambiguous by the blind relabel), 196 of them gold Poor or Severe (CS3/CS4). The notes are synthetic; labels by two Claude sessions, 30 spot-checked by Ikram with no changes.

| System | Poor or Severe missed (of 196) | Poor or Severe caught | Exact rating |
| --- | --- | --- | --- |
| Keyword rules (baseline, no parser, no model) | 62 | 68.4% [62-74] | 48.0% [43-53] |
| Code rules alone, as run (no model) | 35 | 82.1% [76-87] | 85.3% [81-89] |
| Code rules alone, with the shorthand rule | 13 | 93.4% [89-96] | 93.1% [90-95] |
| Phone offline (Apple on-device model + code rules), as run | 7 | 96.4% [93-98] | 76.4% [72-81] |
| **Phone offline, with the shorthand rule** | **2** | **99.0% [96-100]** | **79.6% [75-83]** |
| Cloud: Gemini 3.5 Flash-Lite + code rules, as run | 0 | 100% [98-100] | 97.4% [95-99] |
| Cloud: Gemini 3.5 Flash-Lite + code rules, with the shorthand rule | 0 | 100% [98-100] | 98.3% [96-99] |

95% Wilson intervals in brackets.

Which baseline is which:
- "Keyword rules miss 62 (68.4% caught)" is the keyword baseline: severity words only, it reads no numbers. It does not use the code rules, so the shorthand rule does not change it.
- "35 missed" and "13 missed" are the code rules on their own (the evidence parser, card thresholds and severity cues, no model), before and after the shorthand rule.
- "As run" rows are measured: cloud at b685004 (prompt c2), phone on Ikram's iPhone 17 on Nov 25 (`eval/results/device/iphone17-v2-full.json`, ONLY_ON_DEVICE, airplane mode).
- "With the shorthand rule" rows (commit 98405c3) re-run today's code rules offline on the same stored model answers (`rescore-test.md`). The prompt is unchanged (0 of 660 prompts differ), so the model answers would be the same. The 21 abbreviations came only from the dev split, but the held-out notes had been scored once before, so these rows are a design change checked on dev, not a fresh test. The phone rerun on a new build (HUMAN_TODO E-H6 step 7) will replace the phone row with a measured one.
- The phone row "with the shorthand rule" is fully offline: the 13 held-out notes the on-device safety filter refused are rated by code. The 2 still missed are V227 ("patch cracked and unsound") and V517 ("spld … 1.5" dp").

What the apps do with the cloud per part (code as of 98405c3):
- iPhone: each part is rated once, on the phone, with Firebase AI Logic `PREFER_ON_DEVICE`. The cloud model rates a part only when the phone's own model is not available (Apple Intelligence off or not downloaded) and, from 98405c3 onward (not yet in an installed build), when the on-device safety filter refuses the note and there is signal. There is no per-part cloud re-check: NEEDS_CALL ratings are not sent to the cloud, they are shown for the inspector to settle. The `recheck` prompt exists in the spec but neither app calls it.
- iPhone, after the visit: one cloud call writes the visit report (trends, ranked repairs). It never changes a part's rating; a report that contradicts today's ratings is rejected and the code-drafted report stands in.
- Web /try: online, the part is rated in the cloud by Gemini 3.5 Flash-Lite unless the build sets `VITE_HYBRID_ON_DEVICE=true` and Chrome's on-device model is ready; offline, code rates it.
- So the phone's offline row is the one the iPhone ships. The cloud row is the reference, and the fallback when the phone has no model.
