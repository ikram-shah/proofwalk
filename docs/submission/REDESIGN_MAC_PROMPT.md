# Prompt for Claude Code on the Mac: build the redesign, retake iOS and web media

Paste everything below the line into Claude Code, started in `~/Desktop/ws/hybrid-ai`.

---

You are finishing the UI redesign of ProofWalk, a #BuildHybridAI hackathon entry, and retaking its demo media. The repo is `ikram-shah/hybrid-ai`, branch `autopilot`. Follow `CLAUDE.md`. Work on your own until it is done; stop and ask only where a rule below says so.

What changed (already on `autopilot`, written in a cloud session with no Xcode and no browser, so the iOS app has never been compiled and neither app has been looked at):
- Web (`web/app/src/`): new `ui.tsx` (icons, CS glyph, tags), rewritten `App.tsx` (sidebar shell), `Review.tsx` (tabbed queue: Needs you, Waiting, Ready, Certified, plus J/K, 1/2, C keys), `Try.tsx` (Route with a two-pane element screen), `Landing.tsx` and `styles.css`. `tsc`, `vite build`, the core tests and a jsdom walk of the whole flow passed in the cloud. The Playwright smoke and the capture script were updated for the new labels but not run.
- iOS (`ios/ElementCall/Sources/`): new `DS.swift` (colours, CS glyph, progress ring, tags, evidence chips, AI badge, notices, a `FlowLayout`), a rewritten `Views.swift` and `lastSync` in `AppModel.swift`. Navigation is an iOS 26 tab bar with two tabs, Route (home) and Outbox. A bridge is pushed inside Route, and each element call opens as a sheet that zooms from its row, with Photo, Override and Accept in a glass bottom bar. `ElementCallUITests/InspectionWalkUITests.swift` was rewritten for the new identifiers: `compileCards`, `cardsReady`, `bridge-<id>`, `element-<id>`, `savedDone`, the Outbox tab and Sync now.
- The approved design is in the two pages Ikram already has: the keyboard mocks and the proposal. Match them; don't redesign.

Rules:
- Commit and push only to `autopilot`, with `git -c push.negotiate=true push -u origin autopilot`. Run `git pull --rebase origin autopilot` before every push, because other sessions push there too. Never force-push.
- Touch only `ios/`, `web/app/`, `submission/` and `docs/submission/`. Don't edit eval, spec or Firebase files. Never run `firebase deploy`, `gcloud` or change any Firebase console setting. Stay on the free Spark plan and use nothing paid.
- Never commit, print or paste `GoogleService-Info.plist`, `web/app/.env.local`, API keys or App Check debug tokens. Run `scripts/secret-scan.sh` before each commit.
- Keep fixes minimal and keep the design. Keep every feature working: compile cards, offline call with the live evidence checklist, model label from the SDK response (never faked), Why, Override, photo, scale, accept, sync and cloud re-check, record conflicts, the on-device eval and Reset demo (both under More on Route).
- If the same build error comes back three times, stop and write it in `submission/ios/notes.md`.
- Keep the existing file names for every screenshot and video, so `DEVPOST.md` and `submission/README.md` stay correct. The first iOS shot keeps the name `01-today.png` even though the screen is now Route.
- Ask Ikram before installing anything (for example Playwright's Chromium or ffmpeg) if it isn't there already.

Steps:

1. `git pull --rebase origin autopilot`.

2. iOS build. Run `make ios` (it runs XcodeGen, which picks up the new `DS.swift`). Fix every compile error with the smallest diff that keeps the look. These are the likeliest spots, all iOS 26 SwiftUI:
   - `.buttonStyle(.glass)` / `.buttonStyle(.glassProminent)` (on Buttons, a `PhotosPicker` and a `Menu`). If a `Menu` won't take it, wrap its label instead.
   - `Tab(_:systemImage:value:)` with `.badge(Int)`, and `.tabBarMinimizeBehavior(.onScrollDown)` on the `TabView`.
   - `.navigationSubtitle(_:)` on iOS. If it isn't available, put the subtitle in a `ToolbarItem(placement: .principal)` VStack.
   - `.matchedTransitionSource(id:in:)` on the element rows and `.navigationTransition(.zoom(sourceID:in:))` inside the sheet.
   - `Section(String)` inside a `Menu`, a `ToolbarItem` whose content is only an `if`, `.tint(Color.primary)`, `Color(.systemBackground)`, and the `FlowLayout: Layout` in `DS.swift`.
   Then build the UI test target too.

3. iOS look check. Launch on the iPhone 17 simulator in live mode (the gitignored `ios/ElementCall/GoogleService-Info.plist` must be in place, as in the last run). Look at each of these with `xcrun simctl io booted screenshot /tmp/check-N.png`, and compare them with the mocks:
   - Route before and after "Get cards for today" (large title, bridge rows with progress rings, the footer line "15 cards on this phone · updated …");
   - a bridge (inline title with the bridge name as subtitle, element rows with CS glyphs);
   - the element sheet empty, while typing (keyboard up with a Done bar, bottom bar hidden), and after Done (glass bar with camera, Override, Accept);
   - after Accept (saved notice, Done button);
   - Outbox (status line, Needs a fix, per-bridge rows with Agrees, Disagrees, Unsure or Waiting tags) and the tab badge.
   Everything must be light, with readable text and nothing clipped at the default text size. Fix what's off in `Views.swift` or `DS.swift`, then rebuild.

4. iOS media. Delete the old files in `submission/ios/screens/` first, so no old shot is left behind. Start a screen recording in the background, then run the walkthrough test:
   ```bash
   xcrun simctl boot "iPhone 17" 2>/dev/null; open -a Simulator
   xcrun simctl io booted recordVideo --codec h264 --force /tmp/ios-raw.mp4 &
   REC=$!
   cd ios && TEST_RUNNER_SHOT_DIR=$PWD/../submission/ios/screens xcodebuild -project ElementCall.xcodeproj -scheme ElementCall \
     -destination 'platform=iOS Simulator,name=iPhone 17' -parallel-testing-enabled NO test; cd ..
   kill -INT $REC; wait $REC
   ```
   The test must pass and write 15 screenshots (`01-today.png` to `15-rechecked.png`). If it fails on an element lookup, fix the test (or add an `accessibilityIdentifier`), not the flow. Speed the raw video up to about 85 seconds and replace `submission/ios/walkthrough.mp4`:
   ```bash
   D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 /tmp/ios-raw.mp4)
   F=$(echo "$D / 85" | bc -l)
   ffmpeg -y -i /tmp/ios-raw.mp4 -vf "setpts=PTS/$F" -an -c:v libx264 -pix_fmt yuv420p -movflags +faststart submission/ios/walkthrough.mp4
   ```
   Open four or five of the new screenshots and confirm they match the design and show real model labels (Cloud, On-device or Code only).

5. Web smoke. Start `npm -w web/app run dev` (port 5173) in the background and run the Playwright smoke in `web/app/tests/smoke.mjs` the way the repo runs it (check `web/app/package.json` or the Makefile). Fix failures in the app or the test with the smallest diff; the jsdom walk already proved the flow, so a failure is most likely a selector or a timing issue.

6. Web look check and media. Open `/`, `/try` and `/review` at 1440×900 and at 390×844 and look at them: sidebar shell, Route list, the two-pane element screen with the checklist and call card, the Review tabs and detail. Fix anything broken or unreadable. Then make sure `web/app/.env.local` holds the live web config, as in the last capture, and run the capture with the registered App Check debug token in `VITE_APPCHECK_DEBUG_TOKEN`, as before:
   ```bash
   cd web/app && node ../../submission/web/capture.mjs; cd ../..
   ```
   Every check must print `ok`. It overwrites the numbered PNGs in `submission/web/` and writes a `.webm` into `submission/web/video/`. Convert it and remove the raw folder:
   ```bash
   ffmpeg -y -i submission/web/video/*.webm -an -c:v libx264 -pix_fmt yuv420p -movflags +faststart submission/web/web-demo.mp4
   rm -rf submission/web/video
   ```
   Stop the dev server.

7. Update `submission/ios/notes.md` (date, simulator, what each call's label showed), remove the "still show the old UI" line at the top of `submission/README.md`, and update the video lengths in `submission/README.md` and `docs/submission/DEVPOST.md` if they changed. Add one line to `DECISIONS.md` with what you fixed.

8. Run `scripts/secret-scan.sh`, commit with a clear message, for example `Redesign: iOS compile fixes, new iOS and web media`, pull with rebase, and push to `autopilot`. Report: whether iOS built and what you fixed, whether the smoke and the walkthrough passed, the new video lengths, and any screen that doesn't match the design or any shot you skipped, with the reason.
