# Prompt for Claude Code on the Mac: build ProofWalk iOS, record simulator media

Paste everything below the line into Claude Code, started in `~/Desktop/ws/hybrid-ai`.

---

You are finishing the iOS part of ProofWalk, a #BuildHybridAI hackathon entry. The repo is `ikram-shah/hybrid-ai`, branch `autopilot`. Follow `CLAUDE.md`.

Rules:
- Commit and push only to `autopilot`. Run `git pull --rebase origin autopilot` before every push, because another session pushes there too.
- Change only `ios/`, plus `submission/ios/` for media. Don't edit web, eval or spec files. Never run `firebase deploy`.
- Never commit, print or paste `GoogleService-Info.plist`, API keys or App Check debug tokens.
- Stay on the free Spark plan, and don't change any Firebase console setting.
- Keep fixes minimal. If you hit the same build error three times, stop and write it down in `submission/ios/NOTES.md`.

Steps:
1. `git pull --rebase origin autopilot && make ios`. Fix any Swift compile errors with the smallest diff and rebuild until it succeeds. The last three iOS commits were written without Xcode, so they are the likely culprits:
   - `3fe3d45` member join and retry, in `FirebaseLive.swift` and `FirebaseHybridProvider.swift`
   - `6818f12` public inits
   - `a7b1a6e`

   Check the Firebase AI Logic API shapes against the installed firebase-ios-sdk.
2. Make sure `ios/ElementCall/GoogleService-Info.plist` is in place (gitignored) so the app runs in live mode against the `proofwalk` project. In a Debug run, the Xcode console prints `App Check debug token: ...`. That token must be listed under Firebase console > App Check > Apps > ProofWalk iOS > Manage debug tokens. If it isn't, write in `NOTES.md` that Ikram must add it, and carry on.
3. Boot an iPhone 17 Pro simulator, install and run the app, then reset the demo state in the app.
4. Save each screenshot with `xcrun simctl io booted screenshot submission/ios/NN-name.png`. Record one video with `xcrun simctl io booted recordVideo --codec h264 submission/ios/ios-demo.mp4` (Ctrl-C to stop), following `docs/submission/DEMO_SCRIPT.md` rows 3-5. Shot list:
   1. `01-today.png`: Today, the route list.
   2. `02-cards-compiled.png`: tap "Compile cards for today's route"; the banner shows cards ready (cloud or code).
   3. `03-deck-width-missing.png`: 33-0142 > element 12 deck. Type "unsealed map cracking span 2 near north joint, about 40 sf". The crack width item is amber.
   4. `04-deck-cs2.png`: add ", widest 0.02 in". CS2 Fair, 40 sf, "Changed since 2024: was CS1", and the model label pill. The simulator has no Apple Intelligence, so expect "Cloud" or "Code only". Don't fake "On-device".
   5. `05-bearing-cs3.png`: 33-0177 > 107 girder. Type "rust bleeding at bearing, some section loss at bottom flange". CS3 Poor, remaining thickness amber.
   6. `06-synced.png`: the Synced screen after upload and re-check. The re-check line names gemini-3.5-flash, or the call stays "waiting" if the free quota is busy.
   7. `07-offline.png`, optional: only if you can cut the simulator's network, for example with Network Link Conditioner at 100% loss. Show a call saved offline. Skip it if you can't.
5. Write `submission/ios/NOTES.md`: what built, which fixes were needed, which shots were taken or skipped and why, and the model label each call showed.
6. Commit with a clear message and push (pull --rebase first).

Not possible in the simulator, and left for Ikram on the real iPhone 17: on-device speed and the on-device eval row (`[DEVICE]`, `[IPHONE-SPEED]` in `docs/submission/DEVPOST.md`, HUMAN_TODO E-H6), and the airplane-mode rehearsal (E-H7).
