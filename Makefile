# ProofWalk make targets. Nothing here publishes or deploys anything.
.PHONY: ci spec-sync spec-check eval eval-c eval-v1 eval-table web ios ios-core rules seed preflight

ci:            ## local CI gate (everything that exists on this machine)
	scripts/ci-local.sh
preflight:
	scripts/preflight.sh
spec-sync:     ## copy /spec, the seed and the eval notes into the iOS bundle
	scripts/spec-sync.sh
spec-check:
	node scripts/spec-check.mjs
eval:          ## reruns the headline's offline rows (keyword, code; test and dev) and Eval V's code row, then TABLES.md; no credentials. git diff eval/results should show only timestamps
	for p in keyword code; do for s in test dev; do npm run v2 -w eval/runner -- --provider $$p --split $$s || exit 1; done; done
	npm run visit -w eval/runner -- --provider code && npm run reportv2 -w eval/runner
eval-c:        ## Eval C (condition changes between cycles); needs the public NBI element XML for Delaware 2023 and 2025 in data/raw/nbi first
	npm -w eval/runner run evalC
eval-v1:       ## the older seed-set eval (superseded numbers, kept for history)
	npm run eval -- --provider keyword && npm run eval -- --provider code && npm run eval:table
eval-table:
	npm run eval:table
web:
	npm -w web/app run build
ios-core:      ## ElementCore golden + field-flow tests (Linux or macOS)
	cd ios/ElementCore && swift test
ios:           ## macOS only: generate the Xcode project and build for the simulator
	scripts/spec-sync.sh && cd ios && xcodegen generate && xcodebuild -project ElementCall.xcodeproj -scheme ElementCall -destination 'generic/platform=iOS Simulator' build
rules:         ## Firestore rules tests on the emulator
	npm -w firebase/rules-tests test
seed:          ## rebuild seed.json from firebase/seed/build.ts, then the emulator import data
	npm run seed:build && npm -w firebase/rules-tests run seed:export && scripts/spec-sync.sh
