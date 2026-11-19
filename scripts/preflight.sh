#!/usr/bin/env bash
# Idempotent toolchain check/install (no sudo). Installs into $RS_TOOLS (default ~/.riserscribe-tools).
# Prints a report; anything it cannot install is listed as MISSING (goes to HUMAN_TODO).
set -u
RS_TOOLS="${RS_TOOLS:-$HOME/.riserscribe-tools}"; mkdir -p "$RS_TOOLS/bin"
export PATH="$RS_TOOLS/bin:$PATH"
OS="$(uname -s)"; ARCH="$(uname -m)"
report=(); ok(){ report+=("OK      $1"); }; miss(){ report+=("MISSING $1"); }

# Node 22
if command -v node >/dev/null && node -v | grep -qE '^v2[2-9]'; then ok "node $(node -v)"; else miss "node 22 (install from nodejs.org)"; fi
command -v npm >/dev/null && ok "npm $(npm -v)" || miss "npm"
# Java 17+ (21 for firebase emulators)
if command -v java >/dev/null; then jv=$(java -version 2>&1 | grep -oE 'version "[0-9]+' | grep -oE '[0-9]+$'); [ "${jv:-0}" -ge 21 ] && ok "java $jv" || miss "java 21 (have ${jv:-none})"; else miss "java 21"; fi

# gitleaks
GL_VER=8.28.0
if ! command -v gitleaks >/dev/null; then
  case "$OS-$ARCH" in Linux-x86_64) a=linux_x64;; Linux-aarch64) a=linux_arm64;; Darwin-arm64) a=darwin_arm64;; Darwin-x86_64) a=darwin_x64;; esac
  curl -fsSL "https://github.com/gitleaks/gitleaks/releases/download/v$GL_VER/gitleaks_${GL_VER}_${a}.tar.gz" | tar -xz -C "$RS_TOOLS/bin" gitleaks 2>/dev/null
fi
command -v gitleaks >/dev/null && ok "gitleaks $(gitleaks version)" || miss "gitleaks"

# Android SDK (command-line tools)
export ANDROID_HOME="${ANDROID_HOME:-$HOME/android-sdk}"
SDKM="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
if [ ! -x "$SDKM" ]; then
  plat=linux; [ "$OS" = Darwin ] && plat=mac
  tmp="$(mktemp -d)"
  if curl -fsSL -o "$tmp/ct.zip" "https://dl.google.com/android/repository/commandlinetools-${plat}-13114758_latest.zip"; then
    mkdir -p "$ANDROID_HOME/cmdline-tools" && (cd "$tmp" && unzip -q ct.zip) && rm -rf "$ANDROID_HOME/cmdline-tools/latest" && mv "$tmp/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest"
  fi
  rm -rf "$tmp"
fi
if [ -x "$SDKM" ]; then
  if [ ! -d "$ANDROID_HOME/platforms/android-36" ]; then
    yes | "$SDKM" --licenses >/dev/null 2>&1
    "$SDKM" "platform-tools" "platforms;android-36" "build-tools;36.0.0" >/dev/null 2>&1
  fi
  [ -d "$ANDROID_HOME/platforms/android-36" ] && ok "android sdk ($ANDROID_HOME, platform 36)" || miss "android platform 36"
else miss "android cmdline-tools"; fi
[ -e /dev/kvm ] && ok "kvm (emulator possible)" || report+=("INFO    no /dev/kvm: no Android emulator; unit + Robolectric only")

# Swift (optional on Linux)
if command -v swift >/dev/null; then ok "swift $(swift --version 2>&1 | head -1)"; else
  [ "$OS" = Linux ] && report+=("INFO    swift not installed (optional; scripts/install-swift.sh)") || miss "swift/Xcode"
fi
if [ "$OS" = Darwin ]; then command -v xcodegen >/dev/null && ok xcodegen || miss "xcodegen (brew install xcodegen)"; command -v xcodebuild >/dev/null && ok xcodebuild || miss "Xcode"; fi

echo "== preflight ($OS $ARCH) =="; printf '%s\n' "${report[@]}"
echo "export PATH=\"$RS_TOOLS/bin:\$PATH\" ANDROID_HOME=\"$ANDROID_HOME\""
