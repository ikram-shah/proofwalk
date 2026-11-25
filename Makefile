# ProofWalk make targets. Nothing here publishes or deploys anything.
.PHONY: ci spec-sync spec-check eval eval-table web ios ios-core rules seed preflight

ci:            ## local CI gate (everything that exists on this machine)
	scripts/ci-local.sh
preflight:
	scripts/preflight.sh
spec-sync:     ## copy /spec, the seed and the eval notes into the iOS bundle
	scripts/spec-sync.sh
spec-check:
	node scripts/spec-check.mjs
eval:          ## offline rows (keyword baseline, code layer), Eval C, table (no credentials needed)
	npm run eval -- --provider keyword && npm run eval -- --provider code && npm -w eval/runner run evalC && npm run eval:table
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
