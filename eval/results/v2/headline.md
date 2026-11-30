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

Which way the errors go (held-out, 348 notes; from `rescore-test.json`, today's code, fully offline):
- Code rules alone: 23 rated too low, 1 too high (93.1% exact). Every rating is left for the inspector to settle (NEEDS_CALL).
- Phone offline (Apple's on-device model + code rules): 5 rated too low, 66 too high (79.6% exact). So the model lowers exact rating by 13.5 points and cuts the too-low ratings, the unsafe direction, from 23 to 5.
- How the phone labels its 348 ratings: 39 READY (38 right), 235 CHECK (177 right), 74 NEEDS_CALL (62 right). Most over-ratings are shown to the inspector as CHECK or NEEDS_CALL; one READY rating is wrong.

Phone latency (iPhone 17, Nov 25 run, 347 test notes answered by the phone's model, the 12 ambiguous ones included; 335 of the 348 held-out): median 2.1 s a part, p90 3.2 s. The first 180 calls had a median of 1.5 s; later calls were slower, likely heat or power mode. The video's "about two seconds a part" and "2.1 s" come from this line.

Cloud refresh on 4af5fd5 (Nov 26, same prompt c2, cached answers reused, 3.1's last 7 Eval D calls made today):
- Held-out: Gemini 3.5 Flash-Lite 98.3% [96-99] exact, 196/196 Poor or Severe, Eval D 80/80. Gemini 3.1 Flash-Lite 99.1% [97-100], 196/196, Eval D 79/80. 3.1 minus 3.5 = +0.9 points (95% CI -0.3 to 2.3), McNemar p = 0.38, so no measurable difference.
- Dev (175 notes, now on c2 for both): 3.5 172/175 exact, 97/97 Poor or Severe, Eval D 40/40; 3.1 171/175, 97/97, Eval D 39/40.
- Latency: 3.5 has the steadier tail (held-out p95 6.5 s vs 48.7 s; dev today 4.4 s vs 36 s). The medians swap between runs (held-out 0.9 s vs 5.3 s; dev today 1.7 s vs 0.8 s), so "faster" alone is not a fair claim.

Which baseline is which:
- "Keyword rules miss 62 (68.4% caught)" is the keyword baseline: severity words only, it reads no numbers. It does not use the code rules, so the shorthand rule does not change it.
- "35 missed" and "13 missed" are the code rules on their own (the evidence parser, card thresholds and severity cues, no model), before and after the shorthand rule.
- "As run" rows are measured: cloud at b685004 (prompt c2), phone on Ikram's iPhone 17 on Nov 25 (`eval/results/device/iphone17-v2-full.json`, ONLY_ON_DEVICE, airplane mode).
- "With the shorthand rule" rows (commit 98405c3) re-run today's code rules offline on the same stored model answers (`rescore-test.md`). The prompt is unchanged (0 of 660 prompts differ), so the model answers would be the same. The 21 abbreviations came only from the dev split, but the held-out notes had been scored once before, so these rows are a design change checked on dev, not a fresh test. The phone rerun on a new build will replace the phone row with a measured one.
- The phone row "with the shorthand rule" is fully offline: the 13 held-out notes the on-device safety filter refused are rated by code. The 2 still missed are V227 ("patch cracked and unsound") and V517 ("spld … 1.5" dp").

What the apps do with the cloud per part (code as of 98405c3):
- iPhone: each part is rated once, on the phone, with Firebase AI Logic `PREFER_ON_DEVICE`. The cloud model rates a part only when the phone's own model is not available (Apple Intelligence off or not downloaded) and, from 98405c3 onward (not yet in an installed build), when the on-device safety filter refuses the note and there is signal. There is no per-part cloud re-check: NEEDS_CALL ratings are not sent to the cloud, they are shown for the inspector to settle. The `recheck` prompt exists in the spec but neither app calls it.
- iPhone, after the visit: one cloud call writes the visit report (trends, ranked repairs). It never changes a part's rating; a report that contradicts today's ratings is rejected and the code-drafted report stands in.
- Web /try: online, the part is rated in the cloud by Gemini 3.5 Flash-Lite unless the build sets `VITE_HYBRID_ON_DEVICE=true` and Chrome's on-device model is ready; offline, code rates it.
- So the phone's offline row is the one the iPhone ships. The cloud row is the reference, and the fallback when the phone has no model.
