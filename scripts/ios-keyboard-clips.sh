#!/usr/bin/env bash
# Runs the keyboard UI tests on a simulator, one screen at a time, and records a clip of each. macOS only; nothing leaves the machine.
# Usage: scripts/ios-keyboard-clips.sh <outDir> [simulator name or id, default "iPhone 17"]
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"
mkdir -p "${1:?out dir}"; OUT="$(cd "$1" && pwd)"; SIM="${2:-iPhone 17}"
if [[ ! "$SIM" =~ ^[0-9A-F-]{36}$ ]]; then
  SIM="$(xcrun simctl list devices available | grep -F "    $SIM (" | head -1 | grep -o '[0-9A-F-]\{36\}')"
fi
[ -n "$SIM" ] || { echo "no simulator"; exit 1; }
# The Mac's keyboard would hide the software one, and these tests are about the software keyboard.
# The setting is read at boot, so set it first and boot the simulator fresh.
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
xcrun simctl shutdown "$SIM" 2>/dev/null || true
xcrun simctl boot "$SIM" 2>/dev/null || true
xcrun simctl bootstatus "$SIM" >/dev/null 2>&1
fail=0
for t in ${TESTS:-testPartNoteKeyboard testLongPartNameWhileTyping testBridgesSearchKeyboard}; do
  xcrun simctl io "$SIM" recordVideo --codec=h264 --force "$OUT/$t.mp4" >/dev/null 2>&1 & rec=$!
  sleep 2
  TEST_RUNNER_SHOT_DIR="$OUT" xcodebuild test -project ios/ElementCall.xcodeproj -scheme ElementCall \
    -destination "platform=iOS Simulator,id=$SIM" -derivedDataPath /tmp/pw-dd-sim -only-testing:"ElementCallUITests/InspectionWalkUITests/$t" >"$OUT/$t.log" 2>&1
  code=$?
  kill -INT $rec; wait $rec 2>/dev/null
  if [ $code -eq 0 ]; then echo "PASS $t"; else echo "FAIL $t (see $OUT/$t.log)"; grep -E "error:|XCTAssert|failed" "$OUT/$t.log" | head -8; fail=1; fi
done
exit $fail
