#!/usr/bin/env bash
# Before the repo goes public: scan every commit on every branch, not just the working tree.
# Checks file names ever tracked, key patterns, App Check debug tokens and personal data in every blob.
# Prints commit, path and the kind of finding only; never the matched value. Exit 1 on any finding.
set -u
cd "$(git rev-parse --show-toplevel)"
fail=0
say() { echo "$1"; fail=1; }
# 1. Secret files ever committed.
names=$(git log --all --pretty=format: --name-only | sort -u | grep -E '(^|/)(GoogleService-Info\.plist|google-services\.json|\.env(\.[a-z.]+)?|Local\.xcconfig|appcheck-debug-token\.xcconfig)$|admin-key.*\.json$|service-account.*\.json$|\.(p8|p12|pem|mobileprovision|keystore|jks)$' | grep -vE '\.example$' || true)
[ -z "$names" ] || say "secret file name in history: $(echo $names)"
# 2. Patterns in every blob of every commit. Kinds: Google API key, private key, App Check debug token assignment,
#    service-account JSON, OAuth refresh token, personal paths and emails (allowlisted like pii-scan).
declare -A pat=(
  [google-api-key]='AIza[0-9A-Za-z_-]{30,}'
  [private-key]='-----BEGIN [A-Z ]*PRIVATE KEY-----'
  [service-account]='"type": *"service_account"'
  [appcheck-debug-token]='(APPCHECK_DEBUG_TOKEN|AppCheckDebugToken|FIRAAppCheckDebugToken)[^\n]{0,8}[=:][ "]*[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-'
  [refresh-token]='1//0[0-9A-Za-z_-]{20,}'
  [home-path]='/(Users|home)/[a-z][a-z0-9_-]+/'
  [email]='[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
)
for kind in "${!pat[@]}"; do
  hits=$(git grep -IlE "${pat[$kind]}" $(git rev-list --all) -- . ':!scripts/history-scan.sh' ':!scripts/secret-scan.sh' ':!scripts/pii-scan.sh' ':(exclude,glob)**/package-lock.json' 2>/dev/null | sed 's/^[0-9a-f]\{40\}://' | sort -u || true)
  if [ "$kind" = email ] || [ "$kind" = home-path ]; then
    # Same allowlist as pii-scan, applied to the matched lines (values stay unprinted).
    keep=""; for f in $hits; do
      lines=$(git grep -hIE "${pat[$kind]}" $(git rev-list --all) -- "$f" 2>/dev/null | grep -oE "${pat[$kind]}" | sort -u)
      [ -f .pii-allow ] && lines=$(printf '%s\n' "$lines" | grep -vEf .pii-allow || true)
      lines=$(printf '%s\n' "$lines" | grep -vE 'noreply@anthropic\.com|@example\.(com|org)|users\.noreply\.github\.com|^/home/(user|runner|claude)/' | sed '/^$/d')
      [ -z "$lines" ] || keep="$keep $f"
    done; hits=$keep
  fi
  [ -z "$(echo $hits)" ] || say "$kind in history: $(echo $hits)"
done
# 3. Commit authors and committers: only addresses that are meant to be public.
authors=$(git log --all --format='%ae%n%ce' | sort -u | grep -vE 'noreply' || true)
[ -z "$authors" ] || say "commit author/committer emails that are not noreply: $(echo "$authors" | wc -l | tr -d ' ') (git log --all --format='%ae' to see)"
[ $fail -eq 0 ] && echo "history-scan: clean" || { echo "history-scan: FINDINGS"; exit 1; }
