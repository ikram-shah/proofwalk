# Eval v2 headline numbers (quote these)

Held-out split: 348 synthetic notes (360 minus 12 marked ambiguous by the blind relabel), 196 of them gold Poor or Severe (CS3/CS4). The notes are synthetic; labels by two Claude sessions, 30 spot-checked by Ikram with no changes.

| System | Poor or Severe missed (of 196) | Poor or Severe caught | Exact rating |
| --- | --- | --- | --- |
| Keyword rules (baseline, no parser, no model) | 62 | 68.4% [62-74] | 48.0% [43-53] |
| Code rules alone, as run (no model) | 35 | 82.1% [76-87] | 85.3% [81-89] |
| Code rules alone, with the shorthand rule | 13 | 93.4% [89-96] | 93.1% [90-95] |
| Phone offline (Apple on-device model + code rules), Nov 25 run, before the shorthand rule | 7 | 96.4% [93-98] | 76.4% [72-81] |
| **Phone offline, Nov 30 run on iPhone 17, with the shorthand rule** | **5** | **97.4% [94-99]** | **78.4% [74-82]** |
| Cloud: Gemini 3.5 Flash-Lite + code rules, as run | 0 | 100% [98-100] | 97.4% [95-99] |
| Cloud: Gemini 3.5 Flash-Lite + code rules, with the shorthand rule | 0 | 100% [98-100] | 98.3% [96-99] |

95% Wilson intervals in brackets.

Which way the errors go (held-out, 348 notes; code from `rescore-test.json`, today's code; phone as run on Nov 30, fully offline):
- Code rules alone: 23 rated too low, 1 too high (93.1% exact). Every rating is left for the inspector to settle (NEEDS_CALL).
- Phone offline (Apple's on-device model + code rules): 5 rated too low, 68 too high, 2 with no rating (78.4% exact). So the model lowers exact rating by 14.7 points and cuts the too-low ratings, the unsafe direction, from 23 to 5.
- How the phone labels its 348 ratings: 41 READY (39 right), 233 CHECK (176 right), 74 NEEDS_CALL (58 right). Most over-ratings are shown to the inspector as CHECK or NEEDS_CALL; two READY ratings are wrong.

Phone latency (iPhone 17, Nov 30 run, 348 test notes answered by the phone's model, the 12 ambiguous ones included; 336 of the 348 held-out): median 1.6 s a part, p90 3.6 s. The Nov 25 run had a median of 2.1 s (p90 3.2 s), slower after its first 180 calls, likely heat or power mode. The video's "about two seconds a part" covers both runs.

Cloud refresh on 4af5fd5 (Nov 26, same prompt c2, cached answers reused, 3.1's last 7 Eval D calls made today):
- Held-out: Gemini 3.5 Flash-Lite 98.3% [96-99] exact, 196/196 Poor or Severe, Eval D 80/80. Gemini 3.1 Flash-Lite 99.1% [97-100], 196/196, Eval D 79/80. 3.1 minus 3.5 = +0.9 points (95% CI -0.3 to 2.3), McNemar p = 0.38, so no measurable difference.
- Dev (175 notes, now on c2 for both): 3.5 172/175 exact, 97/97 Poor or Severe, Eval D 40/40; 3.1 171/175, 97/97, Eval D 39/40.
- Latency: 3.5 has the steadier tail (held-out p95 6.5 s vs 48.7 s; dev today 4.4 s vs 36 s). The medians swap between runs (held-out 0.9 s vs 5.3 s; dev today 1.7 s vs 0.8 s), so "faster" alone is not a fair claim.

Which baseline is which:
- "Keyword rules miss 62 (68.4% caught)" is the keyword baseline: severity words only, it reads no numbers. It does not use the code rules, so the shorthand rule does not change it.
- "35 missed" and "13 missed" are the code rules on their own (the evidence parser, card thresholds and severity cues, no model), before and after the shorthand rule.
- "As run" rows are measured: cloud at b685004 (prompt c2). Phone rows on Ikram's iPhone 17, ONLY_ON_DEVICE, airplane mode: Nov 25 (`eval/results/device/iphone17-v2-full.json`, frozen scores in `eval/results/device/scored-2026-11-25/`) and Nov 30 on the build with the shorthand rule (`eval/results/device/iphone17-v2.json`), with the ratings the phone stored.
- "With the shorthand rule" rows (commit 98405c3) re-run today's code rules offline on the same stored model answers (`rescore-test.md`). The prompt is unchanged (0 of 660 prompts differ), so the model answers would be the same. The 21 abbreviations came only from the dev split, but the held-out notes had been scored once before, so these rows are a design change checked on dev, not a fresh test. The phone row is now measured on the Nov 30 run; today's code on its stored answers gives the same 348 ratings the phone stored (`rescore-test.md`, first and third rows).
- The Nov 30 phone row is fully offline. Apple's model answered 336 of the 348; its safety filter refused 12, which the phone rated with code (10) or left unrated for the inspector to settle (2). 3 of the 5 missed are such refusals: V355, V404 (no rating) and V535 (rated Fair), all labelled NEEDS_CALL; the model answered all three on Nov 25. The other 2 are V227 ("patch cracked and unsound") and V517 ("spld … 1.5" dp"), which the model rated Fair, the same 2 the Nov 25 answers re-scored with the shorthand rule missed (194 of 196 then).
- With signal, the app sends refused notes to the cloud. On the Nov 30 answers that would catch 194 of 196 (simulated, `rescore-test.md` "refusals go to the cloud"); in airplane mode it can't.

What the apps do with the cloud per part (code as of 98405c3):
- iPhone: each part is rated once, on the phone, with Firebase AI Logic `PREFER_ON_DEVICE`. The cloud model rates a part only when the phone's own model is not available (Apple Intelligence off or not downloaded) and from 98405c3 onward (in the builds since Nov 29), when the on-device safety filter refuses the note and there is signal. There is no per-part cloud re-check: NEEDS_CALL ratings are not sent to the cloud, they are shown for the inspector to settle. The `recheck` prompt exists in the spec but neither app calls it.
- iPhone, after the visit: one cloud call writes the visit report (trends, ranked repairs). It never changes a part's rating; a report that contradicts today's ratings is rejected and the code-drafted report stands in.
- Web /try: online, the part is rated in the cloud by Gemini 3.5 Flash-Lite unless the build sets `VITE_HYBRID_ON_DEVICE=true` and Chrome's on-device model is ready; offline, code rates it.
- So the phone's offline row is the one the iPhone ships. The cloud row is the reference, and the fallback when the phone has no model.
