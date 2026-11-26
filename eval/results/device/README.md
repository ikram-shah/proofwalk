# On-device runs (iPhone 17, Apple's on-device model through Firebase AI Logic, ONLY_ON_DEVICE)

| file | set | run by | notes |
| --- | --- | --- | --- |
| iphone17-seed-set1.json | 61 seed notes (eval/notes/seed.jsonl) | Ikram, 2026-11-25 PT | Raw rows as shared from the app. Build commit not recorded in the file. 59 of 61 answered on device; D03 and D04 were refused by the on-device safety filter ("Response may contain sensitive or unsafe content") and fell back to the code layer, not the cloud. |

Seed rows carry `gold` and are scored by `npm run eval:table`. v2 rows carry no labels and are scored by `npm run device -w eval/runner -- ingest --file <file>`.
