#!/usr/bin/env bash
# Build a TestFlight-ready archive on a Mac. Upload is done by Ikram (HUMAN_TODO H9); this script never uploads.
set -eu
cd "$(dirname "$0")/.."
[ -f Local.xcconfig ] || { echo "Create ios/Local.xcconfig with DEVELOPMENT_TEAM (see Local.xcconfig.example)"; exit 1; }
xcodegen generate
xcodebuild -project ElementCall.xcodeproj -scheme ElementCall -configuration Release -destination 'generic/platform=iOS' -archivePath build/ElementCall.xcarchive archive
xcodebuild -exportArchive -archivePath build/ElementCall.xcarchive -exportOptionsPlist ExportOptions.plist -exportPath build/export
echo "Archive: ios/build/ElementCall.xcarchive  IPA: ios/build/export (upload with Xcode Organizer or Transporter)"
