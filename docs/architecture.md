# Architecture

## One spec, two implementations

```
spec/                         JSON + prompt text, read by code on every platform
  spec.json                   versions, file map, enums, labels
  rulepack.bridge.v1.json     15 elements, 12 defects: CS cells, measurement bands, severity cues, evidence per CS
  evidence.json               deterministic parser: units, measurement regexes, locations, negators
  confidence.json budget.json mask.json mock.json remoteconfig.defaults.json
  schema.{ondevice,record,recheck,card}.json
  prompts/{call,record_check,recheck,compile_card}.txt
  golden/*.json               vectors frozen from TypeScript (npm run golden:freeze)

web/core (TypeScript reference)  ──►  ios/ElementCore (Swift port)
     same functions, same outputs on every golden vector
     scripts/spec-sync.sh copies spec/, the demo seed and the eval notes into the iPhone bundle
     (--check fails CI when the bundle drifts)
```

## A visit, step by step

1. **Card** (`compileCard`, on the phone, no signal needed). From the rule pack and last cycle: element, unit, total quantity, fracture-critical flag, last cycle's CS/quantity/note, the element's defects with their cells, bands and the evidence each CS needs, plus district overrides. `cardText` renders it for the model.
2. **Live pass** (`liveCall`, every keystroke, no model). `parseEvidence` lowercases, applies replacements, extracts measurements in a fixed order (each match is blanked so it is not read twice), finds locations and tokenizes. Defect = most non-negated keyword hits. Measured CS from the card's bands; cue floor from severity words (3-token negation). Checklist = evidence for the CS the note implies, plus the change evidence when the CS rose since last cycle.
3. **On-device call** (`runCall`, one per part). `buildCallPrompt` fits system + card + note + output within the on-device budget. The provider answers `{"d","cs","q","m"}`; `parseCall` validates.
4. **Guard in code** (`callElement`). Final CS = max(model CS, measured CS, cue floor). Quantity from the note beats the model's. Clear elements are CS1 for the whole quantity. Confidence: schema valid, defect on card, evidence complete, no hedge words, threshold agrees → Ready / Check this / Needs your call.
5. **Visit report** (one cloud call per visit, kind `RECORD`). When the inspector finishes the bridge, `recordPayload` sends masked text only; `recordCheck` runs the same checks in code (quantities over the element total, parts not inspected, CS rises without change evidence, record items blank) and the cloud answer is merged with them.
6. **District** (`/district` on the web). Bridges sorted by what needs a person; Sam, the district engineer (role `manager` in the rules), signs the visit.

The spec still carries the `recheck` and `compile_card` prompts and schemas. Neither app calls them today; they stay until the Swift port can be rebuilt and tested without them.

## Data model (Firestore, `firebase/firestore.rules`)

| Path | Who writes | Notes |
| --- | --- | --- |
| `orgs/{org}/members/{uid}` | the user, once | role `inspector` or `manager` |
| `orgs/{org}/bridges/{structureId}` | manager; inspectors only `record` (SNBI items) | elements, totals, record items |
| `.../bridges/{id}/history/{elementId-year}` | nobody (inventory import) | past cycles, seeded once |
| `.../bridges/{id}/cards/{elementId}` | members | |
| `orgs/{org}/inspections/{id}/calls/{callId}` | members | `rev` starts at 0, +1 per edit |
| `.../calls/{callId}/photo/main` | members, once | base64 JPEG < 1 MB (no Storage bucket on Spark) |
| `.../calls/{callId}/rechecks/{id}` | members, append-only | |
| `orgs/{org}/certifications/{id}` | managers, as themselves, append-only | a person signs |
| `orgs/{org}/overrides/{id}` | managers | district rules merged into cards |

Past inspections are seeded once (`firebase/seed`, `web/app/public/seed.json`). Nothing loads further years on a schedule.

## Providers

Both platforms share one interface: `call(prompt, note, mode)` for the part call and `cloud(maskedPayload, kind, image?)` for the visit report. Selection: Firebase AI Logic when a config file is present, else Fixture replay when a recording matches the exact prompt, else Mock (the code layer answering in the model's format, labelled MOCK). The model label on screen comes from the response (`inferenceSource` / `modelVersion`), never from configuration.

## Offline

- iPhone: `FieldState` (ElementCore) holds the route, history, calls and the upload queue as one Codable file; Firestore's persistent cache queues writes. Cards always compile on the phone.
- Web: `/try` keeps calls in the tab and sends the visit report when the "no signal" toggle is turned off.
