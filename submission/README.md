# Submission media

Nov 25, evening: everything retaken after the product redesign (docs/design/REDESIGN_PLAN.md). Web: `submission/web/01-…15-*.png` (light, 1280×720 at 2×, live project) and `21-…24-*.png` (dark), `web-demo.mp4` (0:47, no audio), made by `node ../../submission/web/capture.mjs` from web/app against the dev server. iPhone: `submission/ios/screens/light/` and `screens/dark/` (every screen, onboarding 101–104, launch 100), `walkthrough.mp4` (0:59, 1.5× speed, from the launch screen), made by `scripts/ios-shots.sh` on the iPhone 18 Pro simulator against the live project. The notes below describe the earlier media.

## Earlier (Nov 24–25)

Nov 25: voice-first redesign. The web screenshots and video show it, captured in demo mode (no Firebase config, the visit report worked out in code and labelled so), light mode, 1280×960. The iPhone media was retaken twice the same day on the Mac (latest in the evening): voice-first build, live `proofwalk` project, light and dark simulator sets (deck rated on the phone, visit report by gemini-3.5-flash-lite).

| What | Where | How it was made |
| --- | --- | --- |
| Devpost story | `docs/submission/DEVPOST.md` | Draft; `[DEVICE]` and `[IPHONE-SPEED]` wait for the iPhone run. Subheading proposed, not final. |
| Demo script (3 min) | "ProofWalk demo video script" (Claude Doc) | Shot list for the final video (iPhone in airplane mode + the district page). |
| Web demo video | `submission/web/web-demo.mp4` (0:29, no audio) | `CAPTURE_DEMO=1 node ../../submission/web/capture.mjs` from web/app against the dev server. Without CAPTURE_DEMO it runs on the live project and checks for Live data and a Gemini-written report. |
| Web screenshots | `submission/web/01-*.png` … `14-*.png` | Same run: landing, phone walk (talk, follow-up question, Fair, no signal, report), district sign-off, Severe bridge, visit report, one dark-mode district shot. |
| iPhone screenshots and video | `submission/ios/` (`walkthrough.mp4` 2:17 untrimmed, no audio; 9 light shots in `screens/`, 9 dark in `screens/dark/`, plus a light home-screen icon shot) | `ios/ElementCallUITests/InspectionWalkUITests.swift` on the iPhone 17 simulator against the live `proofwalk` project; see `submission/ios/notes.md`. |
| Eval results | `eval/results/TABLE.md`, `eval/results/*.json` | `npm run eval:cloud` (all 131 calls answered in the cloud) plus the offline baselines. |

Web shots, in order (file names): landing; today; bridge; what I have; follow-up question; rated Fair; bridge parts; waiting for signal; phone report; district; Severe report; signed; visit report; district in dark mode.
