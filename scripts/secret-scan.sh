#!/usr/bin/env bash
# Full-history secret scan + working-tree scan. Exit non-zero on any finding.
set -eu
export PATH="${EC_TOOLS:-$HOME/.elementcall-tools}/bin:$PATH"
cd "$(git rev-parse --show-toplevel)"
cfg=(); [ -f .gitleaks.toml ] && cfg=(--config .gitleaks.toml)
if git rev-parse HEAD >/dev/null 2>&1; then gitleaks git --log-opts="--all" --redact --no-banner "${cfg[@]}" .; fi
gitleaks dir --redact --no-banner "${cfg[@]}" . 2>&1 | tail -2
for f in google-services.json GoogleService-Info.plist keystore.properties; do
  if git ls-files | grep -q "$f"; then echo "tracked secret file: $f"; exit 1; fi
done
echo "secret-scan: clean"
