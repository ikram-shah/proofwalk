# Submission media (first draft, Nov 24)

Nov 25: voice-first redesign. The web screenshots and video show it, captured in demo mode (no Firebase config, the visit report worked out in code and labelled so), light mode, 1280×960. The iPhone media below is still the Nov 24 design until the Mac retake (HUMAN_TODO E-H8).

| What | Where | How it was made |
| --- | --- | --- |
| Devpost story | `docs/submission/DEVPOST.md` | Draft; `[DEVICE]` and `[IPHONE-SPEED]` wait for the iPhone run. Subheading proposed, not final. |
| Demo script (3 min) | `docs/submission/DEMO_SCRIPT.md` | Shot list for the final video (iPhone in airplane mode + web queue). |
| Web demo video | `submission/web/web-demo.mp4` (0:29, no audio) | `CAPTURE_DEMO=1 node ../../submission/web/capture.mjs` from web/app against the dev server. Without CAPTURE_DEMO it runs on the live project and checks for Live data and a Gemini-written report. |
| Web screenshots | `submission/web/01-*.png` … `14-*.png` | Same run: landing, phone walk (talk, follow-up question, Fair, no signal, report), district sign-off, Severe bridge, visit report, one dark-mode district shot. |
| iPhone screenshots and video | `submission/ios/` (`walkthrough.mp4` 1:25, no audio; 15 screenshots) | `ios/ElementCallUITests/InspectionWalkUITests.swift` on the iPhone 17 simulator against the live `proofwalk` project; see `submission/ios/notes.md`. |
| Eval results | `eval/results/TABLE.md`, `eval/results/*.json` | `npm run eval:cloud` (all 131 calls answered in the cloud) plus the offline baselines. |

Web shots, in order: landing; the route; checklist asking for crack width; cloud call CS2 (1.0 s); no signal, CS3 asks for remaining thickness; saved offline; NSPIRE card swap (life-threatening); review queue on live Firestore; cloud disagreement on 33-1008; certified; cloud re-check agreeing with the browser's call on 33-0142 (record conflict: no photo with scale); 33-0201 record.
