# RiserScribe make targets. Nothing here publishes or deploys anything.
.PHONY: ci spec-sync spec-check eval eval-table web android ios ios-core rules seed preflight

ci:            ## local CI gate (everything that exists on this machine)
	scripts/ci-local.sh
preflight:
	scripts/preflight.sh
spec-sync:     ## copy /spec, seed and eval notes into the Android and iOS bundles
	scripts/spec-sync.sh
spec-check:
	node scripts/spec-check.mjs
eval:          ## guard-only and mock rows (no credentials needed)
	npm run eval -- --provider guard && npm run eval -- --provider mock && npm run eval:table
eval-table:
	npm run eval:table
web:
	npm -w web/app run build
android:       ## unit tests + debug APK into dist/
	cd android && ./gradlew --no-daemon :core:test :app:testDebugUnitTest :app:assembleDebug && mkdir -p ../dist && cp app/build/outputs/apk/debug/app-debug.apk ../dist/riserscribe-debug.apk
ios-core:      ## ElementCore golden + field-flow tests (Linux or macOS)
	cd ios/ElementCore && swift test
ios:           ## macOS only: generate the Xcode project and build for the simulator
	scripts/spec-sync.sh && cd ios && xcodegen generate && xcodebuild -project ElementCall.xcodeproj -scheme ElementCall -destination 'generic/platform=iOS Simulator' build
rules:         ## Firestore rules tests on the emulator
	npm -w firebase/rules-tests test
seed:          ## regenerate emulator import data and the web seed JSON
	npm -w firebase/rules-tests run seed:export && npm -w firebase/rules-tests run seed:web
