#!/usr/bin/env bash
# iPhone screenshots from the UI test, light and dark. macOS only. Nothing leaves the machine.
# The runner reads TEST_RUNNER_* variables from the ENVIRONMENT of xcodebuild (the TEST_RUNNER_ prefix is stripped before the
# test sees them). Passed as `xcodebuild ... TEST_RUNNER_SHOT_DIR=x` they become build settings and never reach the test.
# Usage: scripts/ios-shots.sh <outDir> [simulator name] [extra xcodebuild args]
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
mkdir -p "${1:?out dir}"; OUT="$(cd "$1" && pwd)"; SIM="${2:-iPhone 18 Pro}"; shift $(( $# > 1 ? 2 : 1 ))
# Names repeat across runtimes, so resolve the name to one device id (the booted one first).
if [[ ! "$SIM" =~ ^[0-9A-F-]{36}$ ]]; then
  SIM="$(xcrun simctl list devices available | grep -F "    $SIM (" | sort -k2 -r | grep -m1 -o '[0-9A-F-]\{36\}')"
fi
scripts/spec-sync.sh >/dev/null && (cd ios && xcodegen generate >/dev/null)
xcrun simctl boot "$SIM" 2>/dev/null || true
for mode in ${MODES:-light dark}; do
  mkdir -p "$OUT/$mode"; rm -f "$OUT/$mode"/*.png
  xcrun simctl ui "$SIM" appearance "$mode"
  dark=0; [ "$mode" = dark ] && dark=1
  TEST_RUNNER_SHOT_DIR="$OUT/$mode" TEST_RUNNER_SHOT_DARK="$dark" \
    xcodebuild test -project ios/ElementCall.xcodeproj -scheme ElementCall -destination "platform=iOS Simulator,id=$SIM" "$@" 2>&1 | tail -15 || echo "ios-shots: the $mode run reported a failure (shots so far are kept)"
  ls "$OUT/$mode"
done
xcrun simctl ui "$SIM" appearance light
