# Architecture

## One spec, three ports

```
spec/                         JSON + prompt text, read by code on every platform
  spec.json                   versions, file map, enums, labels
  rulepack.bridge.v1.json     15 elements, 12 defects: CS cells, measurement bands, severity cues, evidence per CS
  rulepack.nspire.v1.json     4 elements, 5 deficiencies (closing swap)
  evidence.json               deterministic parser: units, measurement regexes, locations, negators
  confidence.json budget.json mask.json mock.json remoteconfig.defaults.json
  schema.{ondevice,recheck,record,card}.json
  prompts/{call,compile_card,recheck,record_check}.txt
  golden/*.json               123 vectors frozen from TypeScript (npm run golden:freeze)

web/core (TS reference)  ──►  ios/ElementCore (Swift)  ──►  android/core (Kotlin)
     same functions, same outputs; scripts/spec-sync.sh copies spec/ into the app bundles
```

## The call, step by step

1. **Card** (`compileCard`, night before). From the rule pack and last cycle: element, unit, total quantity, fracture-critical flag, last cycle's CS/quantity/note, the element's defects with their cells, bands and the evidence each CS needs, plus district overrides. `cardText` renders it for the model (~300-500 tokens for most bridge elements). The cloud compile (`compile_card.txt`) may rewrite cells and overrides; numbers stay from the pack.
2. **Live pass** (`liveCall`, every keystroke, no model). `parseEvidence` lowercases, applies replacements, extracts measurements in a fixed order (thickness, depth, diameter, width, area, length, count, percent; each match is blanked so it is not read twice), finds locations, and tokenizes. Defect = most non-negated keyword hits. Measured CS from the card's bands; cue floor from severity words (3-token negation: "does not warrant structural review" does not fire). Checklist = evidence for the CS the note implies, plus the change evidence when the CS rose since last cycle. One primary amber item.
3. **Model call** (`runCall`, on a 700 ms pause or a sentence end). `buildCallPrompt` fits system + card + note + output within 4,096 tokens (compacts to mentioned defects, then to nearby cells). The provider answers `{"d","cs","q","m"}`. `parseCall` validates.
4. **Guard in code** (`callElement`). Final CS = max(model CS, measured CS, cue floor). Quantity from the note beats the model's. Clear elements ("no defects") are CS1 for the whole quantity. Confidence: schema valid, defect on card, evidence complete, no hedge words, threshold agrees → Ready / Check this / Needs your call.
5. **Sync** (iPhone `AppModel.sync`). Calls upload to Firestore (offline cache queues writes); a downscaled JPEG goes to `calls/{id}/photo/main`. The cloud re-check (`recheckPayload`, MaskedText only, photo inline) returns AGREE / DISAGREE / UNSURE with a reason.
6. **Queue** (`/review`). `recordCheck` per bridge (quantities over the element total, elements not called, CS rises without the change evidence, SNBI items blank) and `queueRow` sort bridges into Disagreement, Record conflict, Waiting, Ready to certify. The manager keeps the field call or takes the cloud call, then certifies.

## Data model (Firestore, `firebase/firestore.rules`)

| Path | Who writes | Notes |
| --- | --- | --- |
| `orgs/{org}/members/{uid}` | the user, once | role `inspector` or `manager` |
| `orgs/{org}/bridges/{structureId}` | manager; inspectors only `record` (SNBI items) | elements, totals, record items |
| `.../bridges/{id}/history/{elementId-year}` | nobody (inventory import) | last cycles |
| `.../bridges/{id}/cards/{elementId}` | members | `compiledBy` = `code` or `cloud` |
| `orgs/{org}/inspections/{id}/calls/{callId}` | members | `rev` starts at 0, +1 per edit |
| `.../calls/{callId}/photo/main` | members, once | base64 JPEG < 1 MB (no Storage bucket on Spark) |
| `.../calls/{callId}/rechecks/{id}` | members, append-only | carries the `baseRev` it read |
| `orgs/{org}/certifications/{id}` | managers, as themselves, append-only | a person certifies |
| `orgs/{org}/overrides/{id}` | managers | district rules merged into cards |

## Providers

Every platform has the same interface: `call(prompt, note, mode)` for the element call and `cloud(maskedPayload, kind, image?)` for re-check, record check and card compile. Selection: Firebase AI Logic when a config file is present, else Fixture replay when a recording matches the exact prompt, else Mock (the code layer answering in the model's format, labelled MOCK). The model label on screen comes from the response (`inferenceSource` / `modelVersion`), never from configuration.

## Offline

- iPhone: `FieldState` (ElementCore) holds the route, history, calls, cloud cards and the upload/re-check queue as one Codable file; Firestore's persistent cache queues writes. Cards compile in code on the phone if the cloud compile never ran.
- Web: `/try` keeps calls in the tab and drains re-checks when the "no signal" toggle is turned off.
