#!/usr/bin/env bash
# Local CI gate: runs every check that exists on this machine and prints a summary.
set -u
cd "$(git rev-parse --show-toplevel)"
export PATH="${EC_TOOLS:-$HOME/.elementcall-tools}/bin:$PATH"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/android-sdk}"
[ -d "${EC_TOOLS:-$HOME/.elementcall-tools}/swift/usr/bin" ] && export PATH="${EC_TOOLS:-$HOME/.elementcall-tools}/swift/usr/bin:$PATH"
results=(); fail=0
run() { local name="$1"; shift; local log=".autopilot/ci-${name// /_}.log"; mkdir -p .autopilot
  if "$@" >"$log" 2>&1; then results+=("PASS  $name"); else results+=("FAIL  $name  (see $log)"); fail=1; fi; }
skip() { results+=("SKIP  $1  ($2)"); }

run "spec check" node scripts/spec-check.mjs
run "spec sync" scripts/spec-sync.sh --check
run "ts typecheck" npm run -s typecheck
run "ts tests+golden" npm test --silent
if [ -f web/app/package.json ] && grep -q '"build"' web/app/package.json; then run "web build" npm -w web/app run -s build; else skip "web build" "not yet"; fi
if [ -f web/app/package.json ] && grep -q '"lint"' web/app/package.json; then run "web lint" npm -w web/app run -s lint; fi
if [ -f firebase/rules-tests/package.json ] && grep -q '"test"' firebase/rules-tests/package.json; then run "rules tests" npm -w firebase/rules-tests test --silent; else skip "rules tests" "not yet"; fi
if [ -d web/app/dist ] && grep -q "\"smoke\"" web/app/package.json; then run "web smoke (playwright, mock)" npm -w web/app run -s smoke; fi
if [ -f eval/runner/package.json ] && grep -q '"smoke"' eval/runner/package.json; then run "eval smoke" npm -w eval/runner run -s smoke; else skip "eval smoke" "not yet"; fi
if [ -x android/gradlew ]; then run "android test+assemble" bash -c "cd android && ./gradlew --no-daemon -q :core:test :app:testDebugUnitTest :app:assembleDebug"; else skip "android" "not yet"; fi
if command -v swift >/dev/null && [ -f ios/ElementCore/Package.swift ]; then run "swift test" bash -c "cd ios/ElementCore && swift test"; else skip "swift test" "no toolchain or package"; fi
if [[ "$(uname)" == Darwin ]] && command -v xcodebuild >/dev/null && [ -f ios/project.yml ]; then run "ios build" make ios; else skip "ios app build" "macOS only"; fi
run "secret scan" scripts/secret-scan.sh
run "pii scan" scripts/pii-scan.sh

echo "== ci-local =="; printf '%s\n' "${results[@]}"
exit $fail
