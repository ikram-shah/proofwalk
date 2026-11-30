# YouTube upload (draft)

Fill the bracketed placeholders after the final runs. Chapters are timed to the scene starts of the 2:33 final cut (Nov 29); if the uploaded file has a countdown or a different edit, shift them to match (YouTube needs the first at 0:00, at least three chapters, each at least 10 seconds long).

## Title (pick one, under 100 characters)
1. **Bridge inspectors often have no signal. This phone rates each part offline. #BuildHybridAI** (recommended: it opens on the situation, like the description and the video)
2. ProofWalk: every bridge part rated on the phone, one cloud call for the report | #BuildHybridAI

## Description
```
Under a bridge deck there is usually no signal. ProofWalk lets a bridge inspector talk through each part: the phone rates it on the spot with its own model, asks for the one detail the rating still needs, and works in airplane mode. When the bridge is done and signal is back, one Gemini call reads the visit against past inspections, links problems between parts and ranks the repairs for Sam, the district engineer, to sign.

Built for #BuildHybridAI on Firebase AI Logic hybrid inference: Apple's on-device model on iPhone, Chrome's built-in Gemini Nano on the web, Gemini Flash-Lite in the cloud.

Try it in your browser: https://proofwalk.web.app/try (press "Run a sample bridge")
Code (Apache-2.0): [REPO-URL]

Chapters
0:00 Under the bridge, no signal
0:09 One visit feeds every step
0:22 Today: typed up later
0:32 Airplane mode on: the phone rates each part
1:07 Sam and the repair backlog
1:18 One cloud call, then Sam signs off
1:41 Why hybrid: one Firebase AI Logic SDK
1:57 Does it catch the serious defects?
2:17 What changes

How it splits
- On the phone (iPhone: HybridModel with Apple's model first; web: PREFER_ON_DEVICE; with no signal, only the phone's model or code answers): the part, the defect, how much, the condition, and one follow-up question.
- In the cloud (one Gemini 3.5 Flash-Lite call per visit): trends across past inspections, links between parts, record checks, ranked repairs.
- Code has the last word on thresholds: the model can raise a rating, never lower it.

Results: Offline, the phone caught 191 of 196 Poor or Severe parts, 1.6 s a part, on iPhone 17 in Airplane mode. Poor or Severe parts missed, of 196 (fewer is better): keyword search 62, rules alone 13, rules + phone model 5, rules + Gemini 0 but it needs signal. None of the other five was marked Good: 3 still flagged as worn, 2 handed back to the inspector instead of guessed. When it's unsure, the inspector decides. (Held-out test: 348 synthetic notes from the public Caltrans element manual.) Details and limits: [REPO-URL]/blob/main/eval/results/v2/headline.md

Sources
- Bridge count: FHWA, Bridge Condition by Highway System 2025 (as of June 15, 2025), https://www.fhwa.dot.gov/bridge/nbi/no10/condition25.cfm
- Inspection interval: 23 CFR 650.311, https://www.law.cornell.edu/cfr/text/23/650.311
- Rating spread across 49 inspectors: FHWA reliability study (2001), https://www.fhwa.dot.gov/publications/research/nde/pdfs/01020a.pdf
- SNBI recoding deadline, March 15, 2028: FHWA memo (May 2022), https://www.fhwa.dot.gov/bridge/pubs/Memo-Implementation_Specifications_National_Bridge_Inventory_FINAL.pdf
- Lift truck cost, $3,500 to $7,000 a day to rent: Roads & Bridges (May 2025), https://www.roadsbridges.com/equipment/article/55288018/the-benefits-of-a-ubi
- Bridge repair backlog, over $400 billion: ARTBA 2025 Bridge Report ($467 billion, 2025 National Bridge Inventory), https://artbabridgereport.org/reports/2025-ARTBA-Bridge-Report.pdf
- Rating rules: Caltrans Bridge Element Inspection Manual (2017), https://dot.ca.gov/-/media/dot-media/programs/maintenance/documents/f0009170-elem-man-a11y.pdf

ProofWalk is a demo. Bridge names and places are used for illustration, and every inspection, rating and report is sample data that does not reflect any real structure's condition; it is not for engineering or safety decisions and is not affiliated with or endorsed by any agency.
```

## Upload settings
- Visibility: Public. Check it in a signed-out window after upload (rules: publicly visible on YouTube).
- Captions: upload the edited .srt as English, besides the burned-in captions.
- Thumbnail: the phone's question card "How wide is the widest crack?" with "No signal" in the status bar. No third-party logos (rules).
- Paste the video link into Devpost.
