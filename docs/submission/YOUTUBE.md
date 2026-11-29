# YouTube upload (draft)

Fill the bracketed placeholders after the final runs. Chapters follow the shot times in the "ProofWalk demo video script" doc; re-time them against the final cut (YouTube needs the first at 0:00 and each at least 10 seconds long).

## Title (pick one, under 100 characters)
1. **Bridge inspectors often have no signal. This phone rates each part offline. #BuildHybridAI** (recommended: it opens on the situation, like the description and the video)
2. ProofWalk: every bridge part rated on the phone, one cloud call for the report | #BuildHybridAI

## Description
```
Under a bridge deck there is usually no signal. ProofWalk lets a bridge inspector talk through each part: the phone rates it on the spot with its own model, asks for the one detail the rating still needs, and works in airplane mode. When the bridge is done and signal is back, one Gemini call reads the visit against past inspections, links problems between parts and ranks the repairs for Sam, the district engineer, to sign.

Built for #BuildHybridAI on Firebase AI Logic hybrid inference: Apple's on-device model on iPhone, Chrome's built-in Gemini Nano on the web, Gemini Flash-Lite in the cloud.

Try it in your browser: [HOSTED-URL]/try (press "Run a sample bridge")
Code (Apache-2.0): [REPO-URL]

Chapters
0:00 Under the bridge, no signal
0:12 Why the rating matters
0:30 Airplane mode on: the phone rates a part
1:08 The rest of the bridge
1:20 One cloud call for the whole visit
1:59 The district view and sign-off
2:20 Does it get the rating right?
2:38 How it's built

How it splits
- On the phone (PREFER_ON_DEVICE; with no signal, only the phone's model or code answers): the part, the defect, how much, the condition, and one follow-up question.
- In the cloud (ONLY_IN_CLOUD, one call per visit): trends across past inspections, links between parts, record checks, ranked repairs.
- Code has the last word on thresholds: the model can raise a rating, never lower it.

Results (held-out test, 348 synthetic notes from the public Caltrans element manual, 196 of them Poor or Severe): the phone, offline, catches 99.0% of Poor or Severe parts and gets 79.6% exact. Poor or Severe parts missed: keyword rules 62, code alone 13, the phone 2, Gemini 3.5 Flash-Lite with code 0 (98.3% exact). These use the code with the shorthand rule on the stored answers; as run before it, the phone caught 96.4%. Details and limits: [REPO-URL]/blob/main/eval/results/v2/headline.md

Sources
- Bridge count: FHWA, Bridge Condition by Highway System 2025 (as of June 15, 2025)
- Inspection interval: 23 CFR 650.311
- Rating spread across 49 inspectors: FHWA reliability study (2001)
- SNBI recoding deadline, March 15, 2028: FHWA memo (May 2022)
- Lift truck cost, $3,500 to $7,000 a day to rent: Roads & Bridges (May 2025), https://www.roadsbridges.com/equipment/article/55288018/the-benefits-of-a-ubi
- Bridge repair backlog, over $400 billion: ARTBA 2025 Bridge Report ($467 billion, 2025 National Bridge Inventory), https://artbabridgereport.org/reports/2025-ARTBA-Bridge-Report.pdf
- Rating rules: Caltrans Bridge Element Inspection Manual (2017)

ProofWalk is a demo. Bridge names and places are used for illustration, and every inspection, rating and report is sample data that does not reflect any real structure's condition; it is not for engineering or safety decisions and is not affiliated with or endorsed by any agency.
```

## Upload settings
- Visibility: Public. Check it in a signed-out window after upload (rules: publicly visible on YouTube).
- Captions: upload the edited .srt as English, besides the burned-in captions.
- Thumbnail: the phone's question card "How wide is the widest crack?" with "No signal" in the status bar. No third-party logos (rules).
- Paste the video link into Devpost.
