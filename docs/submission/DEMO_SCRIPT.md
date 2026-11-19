# Demo script (5 beats, at most 3:00)

Rules for the recording: every note is typed or dictated live; the app never fakes input. The HUD values come from the SDK response. No third-party logos or real product screens anywhere in frame. Building and history are the invented seed ("Building 7, Harbor Commons").

Devices: Phone A = Android with Gemini Nano downloaded (AICore), live build. Phone B = iPhone with Apple Intelligence on, or an Android phone or emulator without the on-device model, for the fallback beat. Both signed in to the same demo org.

| Time | On screen | Type or dictate | Voiceover | HUD must show |
| --- | --- | --- | --- | --- |
| 0:00 to 0:40 | Phone A in airplane mode in a mechanical room. Route → Building 7 → context header: wet, light, full (3 taps) → Start walk. | `3rd fl corridor 2 escs gone, fdc caps missing east side, 5 yr not done per tag` | "When sprinklers failed to operate, 61% of the time the system had been shut off [CITE-61]. What the tech writes here is what the fire marshal reads. No signal in the riser room, so the model runs on the phone." Tap one follow-up chip. | `ON_DEVICE` · model from response · bytes sent 0 |
| 0:40 to 1:10 | Same phone, still offline. | `main ctrl vlv clsd no tag` then `aux drain verified closed after test` | "A closed control valve is an impairment. The red card and the clock come from code, not the model: AHJ notification deadline if uncorrected, 72 hours, notify the owner immediately. The second note is a drain closed after a test: normal, no impairment. That's a safety system, not a keyword filter." | Red card with `72:00:00` countdown; second capture adds no impairment |
| 1:10 to 1:45 | Review on Phone A: the missing-escutcheons card shows Check this (jurisdiction-sensitive). Open the queued second opinion → Show masked excerpt → Approve. Cut to Phone B: capture the same escutcheons note. | Phone B: `3rd fl corridor 2 escs gone` | "Anything jurisdiction-sensitive gets a cloud second opinion, but only after I see exactly what leaves the phone: codes and phone numbers are masked. On a phone with no on-device model, the same app just works: the SDK serves the request from the cloud." | Phone B HUD flips to `IN_CLOUD` with the Gemini model name read from the response |
| 1:45 to 2:30 | Phone A: airplane mode off. Badge goes Online, queued jobs run. Run close check → approve. | (none) | "Signal's back. The close check reads the whole report plus last year's history. It flags the escutcheons as a repeat from last year, so no GREEN tag while that's open, under 69A-46.041(4)(a). Florida gives the owner 30 days and the AHJ 90 days for this one. A class change shows as Escalated by cloud review; I accept it, and the clock does not reset." Accept the repeat; sign off with the disclaimer; Export → share sheet (CSV + notices). | `IN_CLOUD` · masked; "No GREEN tag" banner; escalation diff |
| 2:30 to 3:00 | Settings → role senior. Correct one card (Correct this → pick rule → reason). Back to Walk as tech; capture a similar note. Cut to the eval table and the second platform for at least 15 s. | A note similar to the corrected one | "A senior's correction becomes a company rule. The next capture gets it right on the phone, offline too. On-device versus cloud calls are counted here. RiserScribe drafts, never decides: the licensed tech signs every entry." | Counter `on-device N · cloud M`; eval table on screen |

Notes for the edit:
- Keep each beat inside its time box; total at most 3:00.
- The second platform (iOS or web sandbox) must be on screen for at least 15 seconds across the video.
- The 61% stat: replace [CITE-61] with the confirmed NFPA citation (HUMAN_TODO H14). 79% may appear only as a footnote.
- Missed 5-year test shows as an Observation, not a deficiency. Do not call it a deficiency in the voiceover.

## Shot list and settings (for HUMAN_TODO H12)

1. Wide: tech at the riser with Phone A, airplane-mode icon visible (2 s).
2. Screen recording Phone A, 1080p, 30 fps, Do Not Disturb on, battery above 50%.
3. Close-up: red card and countdown (3 s).
4. Screen recording Phone B for the fallback beat.
5. Screen recording of the Review screen with the masked excerpt, then the close check.
6. Screen recording of Settings → senior correction, then the capture that uses it.
7. Browser capture of the landing page eval table.
Audio: lavalier or quiet room; record voiceover separately and lay it over.
