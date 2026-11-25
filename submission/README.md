# Submission media (first draft, Nov 24)

Nov 24: both apps were redesigned (light, tab bar on iOS, sidebar shell on web). The iPhone screenshots and video show the new UI. The web screenshots and `web-demo.mp4` still show the old web UI: the live capture needs the registered App Check debug token, which was not available on the Mac run (see `submission/ios/notes.md`).

| What | Where | How it was made |
| --- | --- | --- |
| Devpost story | `docs/submission/DEVPOST.md` | Draft; `[DEVICE]` and `[IPHONE-SPEED]` wait for the iPhone run. Subheading proposed, not final. |
| Demo script (3 min) | `docs/submission/DEMO_SCRIPT.md` | Shot list for the final video (iPhone in airplane mode + web queue). |
| Web demo video | `submission/web/web-demo.mp4` (1:44, no audio) | `submission/web/capture.mjs` against the dev server on the live `proofwalk` project. |
| Web screenshots | `submission/web/01-*.png` … `12-*.png` | Same run. |
| iPhone screenshots and video | `submission/ios/` (`walkthrough.mp4` 1:25, no audio; 15 screenshots) | `ios/ElementCallUITests/InspectionWalkUITests.swift` on the iPhone 17 simulator against the live `proofwalk` project; see `submission/ios/notes.md`. |
| Eval results | `eval/results/TABLE.md`, `eval/results/*.json` | `npm run eval:cloud` (all 131 calls answered in the cloud) plus the offline baselines. |

Web shots, in order: landing; today's route; checklist asking for crack width; cloud call CS2 (0.8 s); no signal, CS3 asks for remaining thickness; saved offline; NSPIRE card swap (life-threatening); review queue on live Firestore; cloud disagreement on 33-1008; certified; cloud re-check agreeing with the browser's call on 33-0142 (record conflict: no photo with scale); 33-0201 record.
