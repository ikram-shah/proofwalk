#!/usr/bin/env bash
# Idempotent toolchain check/install (no sudo). Installs into $EC_TOOLS (default ~/.elementcall-tools).
# Prints a report; anything it cannot install is listed as MISSING (goes to HUMAN_TODO).
set -u
EC_TOOLS="${EC_TOOLS:-$HOME/.elementcall-tools}"; mkdir -p "$EC_TOOLS/bin"
export PATH="$EC_TOOLS/bin:$PATH"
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
  curl -fsSL "https://github.com/gitleaks/gitleaks/releases/download/v$GL_VER/gitleaks_${GL_VER}_${a}.tar.gz" | tar -xz -C "$EC_TOOLS/bin" gitleaks 2>/dev/null
fi
command -v gitleaks >/dev/null && ok "gitleaks $(gitleaks version)" || miss "gitleaks"

# Swift (optional on Linux)
if command -v swift >/dev/null; then ok "swift $(swift --version 2>&1 | head -1)"; else
  [ "$OS" = Linux ] && report+=("INFO    swift not installed (optional on Linux; CI runs swift test in a swift container)") || miss "swift/Xcode"
fi
if [ "$OS" = Darwin ]; then command -v xcodegen >/dev/null && ok xcodegen || miss "xcodegen (brew install xcodegen)"; command -v xcodebuild >/dev/null && ok xcodebuild || miss "Xcode"; fi

echo "== preflight ($OS $ARCH) =="; printf '%s\n' "${report[@]}"
echo "export PATH=\"$EC_TOOLS/bin:\$PATH\""
