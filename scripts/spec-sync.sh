#!/usr/bin/env bash
# Copy /spec, the seed and the eval notes into the iOS bundle and record a hash. `--check` fails on any drift.
set -eu
cd "$(git rev-parse --show-toplevel)"
res=ios/ElementCall/Resources
target=$res/spec
[ -d "$res" ] || { echo "spec-sync: $res is missing" >&2; exit 1; }
sha() { if command -v sha256sum >/dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }  # macOS ships shasum
hash_of() { (cd "$1" && find . -type f ! -name SPEC_HASH ! -path './golden/*' ! -name 'inputs.json' | LC_ALL=C sort | while IFS= read -r f; do sha "$f"; done | sha | cut -d' ' -f1); }
src_hash=$(hash_of spec)
# Copied as they are (source:bundle path). Same files as the web app and the emulator seed.
copies=("web/app/public/seed.json:$res/seed.json" "eval/notes/seed.jsonl:$res/eval/seed.jsonl" "eval/notes/v2-device.jsonl:$res/eval/v2-device.jsonl")

if [ "${1:-}" = "--check" ]; then
  rc=0
  if [ ! -d "$target" ] || [ "$(hash_of "$target")" != "$src_hash" ]; then echo "spec drift: $target (run scripts/spec-sync.sh)"; rc=1; fi
  for c in "${copies[@]}"; do cmp -s "${c%%:*}" "${c#*:}" || { echo "drift: ${c#*:} differs from ${c%%:*} (run scripts/spec-sync.sh)"; rc=1; }; done
  [ $rc -eq 0 ] && echo "spec-sync: in sync ($src_hash)"
  exit $rc
fi

rm -rf "$target"; mkdir -p "$target"
(cd spec && find . -type f ! -path './golden/*' ! -name 'inputs.json' | while IFS= read -r f; do mkdir -p "../$target/$(dirname "$f")"; cp "$f" "../$target/$f"; done)
echo "$src_hash" > "$target/SPEC_HASH"
for c in "${copies[@]}"; do mkdir -p "$(dirname "${c#*:}")"; cp "${c%%:*}" "${c#*:}"; done
# fixtures.json always exists (the iOS project lists it); [] when nothing is recorded yet.
if ! ls eval/fixtures/*.json >/dev/null 2>&1; then echo '[]' > "$res/fixtures.json"; else node -e 'const fs=require("fs");const a=[];for(const f of fs.readdirSync("eval/fixtures"))if(f.endsWith(".json"))a.push(...JSON.parse(fs.readFileSync("eval/fixtures/"+f)));fs.writeFileSync(process.argv[1],JSON.stringify(a))' "$res/fixtures.json"; fi
echo "spec-sync: synced $target ($src_hash)"
