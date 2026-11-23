#!/usr/bin/env bash
# Optional (Linux): install a Swift toolchain without sudo into ~/.elementcall-tools/swift so ElementCore runs `swift test`.
set -eu
V="${SWIFT_VERSION:-6.4.2}"
DEST="${EC_TOOLS:-$HOME/.elementcall-tools}/swift"
[ -x "$DEST/usr/bin/swift" ] && { "$DEST/usr/bin/swift" --version | head -1; exit 0; }
. /etc/os-release
case "$VERSION_ID" in 24.04) P=ubuntu2404; T=ubuntu24.04;; 22.04) P=ubuntu2204; T=ubuntu22.04;; *) echo "unsupported distro $VERSION_ID"; exit 1;; esac
URL="https://download.swift.org/swift-$V-release/$P/swift-$V-RELEASE/swift-$V-RELEASE-$T.tar.gz"
mkdir -p "$DEST"; tmp="$(mktemp -d)"
curl -fsSL "$URL" -o "$tmp/swift.tgz"
tar -xzf "$tmp/swift.tgz" -C "$tmp"
cp -a "$tmp"/swift-$V-RELEASE-$T/usr "$DEST/"
rm -rf "$tmp"
"$DEST/usr/bin/swift" --version | head -1
