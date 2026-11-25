#!/usr/bin/env bash
# Secret scan: secret files must be untracked and gitignored, no key patterns in tracked files, then gitleaks
# (full history + working tree) when it is installed. Exit non-zero on any finding. Values are never printed.
set -eu
export PATH="${EC_TOOLS:-$HOME/.elementcall-tools}/bin:$PATH"
cd "$(git rev-parse --show-toplevel)"
fail=0
# 1. Secret files: never tracked.
tracked=$(git ls-files | grep -E '(^|/)(GoogleService-Info\.plist|google-services\.json|\.env(\..+)?|Local\.xcconfig|appcheck-debug-token\.xcconfig)$|admin-key.*\.json$|service-account.*\.json$|\.(p8|p12|pem|mobileprovision)$' | grep -vE '\.example$' || true)
[ -z "$tracked" ] || { echo "tracked secret file(s):"; echo "$tracked"; fail=1; }
# 2. The places setup scripts write secrets to must be gitignored.
for f in ios/ElementCall/GoogleService-Info.plist ios/appcheck-debug-token.xcconfig ios/Local.xcconfig web/app/.env.local web/app/.env.development.local; do
  git check-ignore -q "$f" || { echo "not gitignored: $f"; fail=1; }
done
# 3. Key patterns in tracked text files (Google API keys, private keys). Prints file:line only.
hits=$(git grep -nIE 'AIza[0-9A-Za-z_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----' -- . ':!scripts/secret-scan.sh' | cut -d: -f1,2 || true)
[ -z "$hits" ] || { echo "key pattern in:"; echo "$hits"; fail=1; }
# 4. gitleaks, when installed (CI runs it as its own job).
if command -v gitleaks >/dev/null; then
  cfg=(); [ -f .gitleaks.toml ] && cfg=(--config .gitleaks.toml)
  gitleaks git --log-opts="--all" --redact --no-banner "${cfg[@]}" . || fail=1
  gitleaks dir --redact --no-banner "${cfg[@]}" . >/dev/null 2>&1 || { echo "gitleaks dir: findings"; fail=1; }
else echo "secret-scan: gitleaks not installed, pattern checks only"; fi
[ $fail -eq 0 ] && echo "secret-scan: clean" || { echo "secret-scan: FINDINGS"; exit 1; }
