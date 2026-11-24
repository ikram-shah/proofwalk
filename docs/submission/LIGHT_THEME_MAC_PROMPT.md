# Prompt for Claude Code on the Mac: build the light theme, retake iOS and web media

Paste everything below the line into Claude Code, started in `~/Desktop/ws/hybrid-ai`.

---

You are refreshing the demo media for ProofWalk, a #BuildHybridAI hackathon entry, after a switch from the dark theme to a light theme. The repo is `ikram-shah/hybrid-ai`, branch `autopilot`. Follow `CLAUDE.md`. Work on your own until it is done; don't stop to ask unless a rule below says so.

What changed (already on `autopilot`, written without Xcode or a browser, so not yet built or seen):
- Web: `web/app/src/styles.css` is now a light theme (white surfaces, dark text, blue accent `#1d4ed8`, light status banners and pills). No layout or behaviour change.
- iOS: `ElementCallApp.swift` forces `.preferredColorScheme(.light)`, `Info.plist` and `project.yml` set `UIUserInterfaceStyle: Light`, and `Views.swift` has new light `Tone` colours plus a small `Theme` enum (accent, fill, panel) in place of the old hard-coded dark greys. The note `TextEditor` now uses `.scrollContentBackground(.hidden)` so its panel colour shows.

Rules:
- Commit and push only to `autopilot`. Run `git pull --rebase origin autopilot` before every push, because other sessions push there too.
- Touch only `ios/`, `web/app/src/styles.css`, `submission/` and `docs/submission/`. Don't edit eval, spec or Firebase files. Never run `firebase deploy` or change any Firebase console setting. Stay on the free Spark plan.
- Never commit, print or paste `GoogleService-Info.plist`, `web/app/.env.local`, API keys or App Check debug tokens. Run `scripts/secret-scan.sh` before each commit.
- Keep fixes minimal. If the same build error comes back three times, stop and write it down in `submission/ios/notes.md`.
- Keep the existing file names for every screenshot and video, so `DEVPOST.md` and `submission/README.md` stay correct.

Steps:

1. `git pull --rebase origin autopilot`.

2. iOS build. Run `make ios`. Fix any Swift compile error from the theme change with the smallest diff and rebuild until it succeeds.

3. iOS look check. Launch the app on the iPhone 17 simulator in live mode (the gitignored `ios/ElementCall/GoogleService-Info.plist` must be in place, as in the last run). Open Today, a bridge, an element card with a note typed, the call box, and the Synced screen. Take a quick `xcrun simctl io booted screenshot /tmp/check-N.png` of each and look at them. Every screen must be light, with dark readable text. Fix anything still dark or low-contrast (a hard-coded colour, a `List`/`Form` background, a material) in `Views.swift`, then rebuild.

4. iOS media. Delete the old files in `submission/ios/screens/` first, so no dark shot is left behind. Start a screen recording in the background, then run the walkthrough test:
   ```bash
   xcrun simctl boot "iPhone 17" 2>/dev/null; open -a Simulator
   xcrun simctl io booted recordVideo --codec h264 --force /tmp/ios-raw.mp4 &
   REC=$!
   cd ios && TEST_RUNNER_SHOT_DIR=$PWD/../submission/ios/screens xcodebuild -project ElementCall.xcodeproj -scheme ElementCall \
     -destination 'platform=iOS Simulator,name=iPhone 17' -parallel-testing-enabled NO test; cd ..
   kill -INT $REC; wait $REC
   ```
   The test must pass and write 15 screenshots (`01-today.png` to `15-rechecked.png`). Speed the raw video up to about 85 seconds and replace `submission/ios/walkthrough.mp4`:
   ```bash
   D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 /tmp/ios-raw.mp4)
   F=$(echo "$D / 85" | bc -l)
   ffmpeg -y -i /tmp/ios-raw.mp4 -vf "setpts=PTS/$F" -an -c:v libx264 -pix_fmt yuv420p -movflags +faststart submission/ios/walkthrough.mp4
   ```
   Open three or four of the new screenshots and confirm they are light and show real model labels (Cloud, On-device or Code only, never faked).

5. Web media. In `web/app`, make sure `.env.local` holds the live web config, as in the last capture. Start `npm -w web/app run dev` (port 5173) in the background, then run the capture with the registered App Check debug token in `VITE_APPCHECK_DEBUG_TOKEN`, as before:
   ```bash
   cd web/app && node ../../submission/web/capture.mjs; cd ../..
   ```
   Every check must print `ok`. It overwrites `submission/web/01-landing.png` … `12-record-conflict.png` and writes a `.webm` into `submission/web/video/`. Convert it and remove the raw folder:
   ```bash
   ffmpeg -y -i submission/web/video/*.webm -an -c:v libx264 -pix_fmt yuv420p -movflags +faststart submission/web/web-demo.mp4
   rm -rf submission/web/video
   ```
   If Playwright has no Chromium yet, ask Ikram before installing it. Look at the landing, checklist, call and review-queue shots and confirm they are light and readable. Stop the dev server.

6. Update `submission/ios/notes.md` (date, simulator, what each call's label showed) and the web video length in `submission/README.md` and `docs/submission/DEVPOST.md` if it changed.

7. Commit with a clear message, for example `submission: light-theme iOS and web media`, pull with rebase, and push to `autopilot`. Report: what built, any fixes, the new video lengths, and any shot that was skipped and why.
