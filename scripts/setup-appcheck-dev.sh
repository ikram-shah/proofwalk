#!/usr/bin/env bash
# One-time App Check debug token setup for this Mac (bash 3.2 safe).
#
# Writes one fixed debug token per platform into gitignored files, only if the file has none yet:
#   web/app/.env.development.local   VITE_APPCHECK_DEBUG_TOKEN=...   (web dev server + eval runner)
#   ios/appcheck-debug-token.xcconfig APPCHECK_DEBUG_TOKEN = ...     (iOS Debug builds, survives xcodegen and reinstalls)
# Values are never printed. Register each once: Firebase console > App Check > Apps > the app's menu >
# Manage debug tokens > Add debug token, and paste the value. Debug tokens don't expire, so that's the only manual step.
#
# Usage:
#   scripts/setup-appcheck-dev.sh               create missing tokens, then show where each lives
#   scripts/setup-appcheck-dev.sh --copy web    put the web token on the clipboard (pbcopy) for the console
#   scripts/setup-appcheck-dev.sh --copy ios    same for the iOS token
set -eu
cd "$(git rev-parse --show-toplevel)"

WEB_FILE="web/app/.env.development.local"; WEB_KEY="VITE_APPCHECK_DEBUG_TOKEN"
IOS_FILE="ios/appcheck-debug-token.xcconfig"; IOS_KEY="APPCHECK_DEBUG_TOKEN"

new_uuid() {
  if command -v uuidgen >/dev/null 2>&1; then uuidgen | tr 'A-Z' 'a-z'
  elif [ -r /proc/sys/kernel/random/uuid ]; then cat /proc/sys/kernel/random/uuid
  else python3 -c 'import uuid; print(uuid.uuid4())'; fi
}

# Prints the value for KEY in FILE (KEY=v or KEY = v, optional quotes); empty if none. Callers capture it, never echo it.
read_token() {
  [ -f "$2" ] || return 0
  sed -e 's/^[[:space:]]*export[[:space:]][[:space:]]*//' "$2" | sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" | tail -n 1 | tr -d "\"' \r"
}

ensure_ignored() {
  if ! git check-ignore -q "$1"; then echo "refusing: $1 is not gitignored" >&2; exit 1; fi
}

# ensure FILE KEY SEPARATOR HEADER
ensure() {
  ensure_ignored "$1"
  local current; current="$(read_token "$2" "$1")"
  if [ -n "$current" ]; then echo "kept      $1 already holds $2"; return 0; fi
  if [ ! -f "$1" ]; then printf '%s\n' "$4" > "$1"; fi
  # Start on a fresh line if the file doesn't end with one.
  if [ -n "$(tail -c 1 "$1")" ]; then printf '\n' >> "$1"; fi
  printf '%s%s%s\n' "$2" "$3" "$(new_uuid)" >> "$1"
  chmod 600 "$1"
  echo "created   $1 now holds $2 (new token, register it once)"
}

if [ "${1:-}" = "--copy" ]; then
  case "${2:-}" in
    web) f="$WEB_FILE"; k="$WEB_KEY" ;;
    ios) f="$IOS_FILE"; k="$IOS_KEY" ;;
    *) echo "usage: $0 --copy web|ios" >&2; exit 2 ;;
  esac
  v="$(read_token "$k" "$f")"
  [ -n "$v" ] || { echo "no token in $f yet: run $0 first" >&2; exit 1; }
  command -v pbcopy >/dev/null 2>&1 || { echo "pbcopy not found: open $f and copy the value after $k" >&2; exit 1; }
  printf '%s' "$v" | pbcopy
  echo "copied the $2 token from $f to the clipboard"
  exit 0
fi

ensure "$WEB_FILE" "$WEB_KEY" "=" "# Local dev only, gitignored. App Check debug token for the web dev server and the eval runner (scripts/setup-appcheck-dev.sh)."
ensure "$IOS_FILE" "$IOS_KEY" " = " "// Local only, gitignored. App Check debug token for iOS Debug builds, read via ios/Config/Debug.xcconfig (scripts/setup-appcheck-dev.sh)."

# A shell variable overrides the file; say so without showing either value.
if [ -n "${APPCHECK_DEBUG_TOKEN:-}" ] && [ "$APPCHECK_DEBUG_TOKEN" != "$(read_token "$WEB_KEY" "$WEB_FILE")" ]; then
  echo "note      APPCHECK_DEBUG_TOKEN is exported in this shell and differs from $WEB_FILE; the eval runner uses the shell one. Remove it from your shell profile to use the file."
fi
if [ -n "${VITE_APPCHECK_DEBUG_TOKEN:-}" ] && [ "$VITE_APPCHECK_DEBUG_TOKEN" != "$(read_token "$WEB_KEY" "$WEB_FILE")" ]; then
  echo "note      VITE_APPCHECK_DEBUG_TOKEN is exported in this shell and differs from $WEB_FILE; Vite uses the shell one. Unset it to use the file."
fi

cat <<EOF

One-time console step (skip a platform whose token is already registered):
  Firebase console > App Check > Apps > web app > menu > Manage debug tokens > Add debug token
    paste:  $0 --copy web
  Firebase console > App Check > Apps > iOS app (dev.proofwalk.app) > menu > Manage debug tokens > Add debug token
    paste:  $0 --copy ios
Then restart the web dev server and rebuild iOS (make ios). The eval runner reads the web token itself.
EOF
