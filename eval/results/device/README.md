# On-device runs (iPhone 17, Apple's on-device model through Firebase AI Logic, ONLY_ON_DEVICE)

| file | set | run by | notes |
| --- | --- | --- | --- |
| iphone17-seed-set1.json | 61 seed notes (eval/notes/seed.jsonl) | Ikram, 2026-11-25 PT | Raw rows as shared from the app. Build commit not recorded in the file. 59 of 61 answered on device; D03 and D04 were refused by the on-device safety filter ("Response may contain sensitive or unsafe content") and fell back to the code layer, not the cloud. |
| iphone17-v2-full.json | v2 set, 660 calls (540 notes + 120 missing-detail variants, test and dev) | Ikram, 2026-11-25 PT | Raw rows as shared from the app, prompt c2. Build commit not recorded. 643 answered on device, none in the cloud; 17 refused by the on-device safety filter (no model answer, code layer only). All 643 answers wrapped in ```json fences. Latency steps from ~1.5 s to ~2.9 s median after call ~180 with the same prompt sizes, so likely the phone slowing down (heat or power mode), not the notes. Scored into eval/results/v2/apple-on-device-{test,dev}.json; the phone's final ratings match today's TypeScript code layer on the same answers (417 of 540 exact both ways). |

Seed rows carry `gold` and are scored by `npm run eval:table`. v2 rows carry no labels and are scored by `npm run device -w eval/runner -- ingest --file <file>`.

**Frozen scores of the Nov 25 run:** `scored-2026-11-25/apple-on-device-{test,dev}.json` are copies of `eval/results/v2/apple-on-device-*.json` as scored from `iphone17-v2-full.json`. `ingest` overwrites the v2 files, so Sunday's rerun replaces them there; these copies keep the "first run missed 7" evidence the README links to. Re-create them any time with `ingest --file iphone17-v2-full.json` on the same commit.

**Sunday's partial file works as is:** a dry run on the first 440 calls of the Nov 25 file (Nov 29) wrote the held-out file and left dev alone ("dev: 220 calls missing, not written"); `rescore` and `reportv2` then ran clean. `ingest` stamps the Mac's current commit, not the phone build's, so write the build commit into the README row by hand.
