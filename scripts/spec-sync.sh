#!/usr/bin/env bash
# Copy /spec into the Android and iOS bundles and record a hash. `--check` fails on drift.
set -eu
cd "$(git rev-parse --show-toplevel)"
targets=(android/app/src/main/assets/spec ios/ElementCall/Resources/spec)
sha() { if command -v sha256sum >/dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }  # macOS ships shasum
hash_of() { (cd "$1" && find . -type f ! -name SPEC_HASH ! -path './golden/*' ! -name 'inputs.json' | LC_ALL=C sort | while IFS= read -r f; do sha "$f"; done | sha | cut -d' ' -f1); }
src_hash=$(hash_of spec)
if [ "${1:-}" = "--check" ]; then
  rc=0
  for t in "${targets[@]}"; do
    [ -d "$(dirname "$t")" ] || continue
    if [ ! -d "$t" ] || [ "$(hash_of "$t")" != "$src_hash" ]; then echo "spec drift: $t (run scripts/spec-sync.sh)"; rc=1; fi
  done
  for d in android/app/src/main/assets ios/ElementCall/Resources; do
    [ -d "$d" ] || continue
    cmp -s web/app/public/seed.json "$d/seed.json" || { echo "seed drift: $d"; rc=1; }
    [ ! -f eval/notes/seed.jsonl ] || cmp -s eval/notes/seed.jsonl "$d/eval/seed.jsonl" || { echo "eval drift: $d"; rc=1; }
  done
  [ ! -f eval/notes/v2-device.jsonl ] || [ ! -d ios/ElementCall/Resources ] || cmp -s eval/notes/v2-device.jsonl ios/ElementCall/Resources/eval/v2-device.jsonl || { echo "eval v2 drift: ios"; rc=1; }
  [ $rc -eq 0 ] && echo "spec-sync: in sync ($src_hash)"
  exit $rc
fi
for t in "${targets[@]}"; do
  [ -d "$(dirname "$(dirname "$t")")" ] || continue
  rm -rf "$t"; mkdir -p "$t"
  (cd spec && find . -type f ! -path './golden/*' ! -name 'inputs.json' | while IFS= read -r f; do mkdir -p "../$t/$(dirname "$f")"; cp "$f" "../$t/$f"; done)
  echo "$src_hash" > "$t/SPEC_HASH"
  echo "synced $t"
done
# Seed data and the Eval A seed notes ride along with the spec (same files as web and emulator).
for d in android/app/src/main/assets ios/ElementCall/Resources; do
  [ -d "$(dirname "$d")" ] || continue
  mkdir -p "$d"; cp web/app/public/seed.json "$d/seed.json"
  if [ -f eval/notes/seed.jsonl ]; then mkdir -p "$d/eval"; cp eval/notes/seed.jsonl "$d/eval/seed.jsonl"; fi
  # fixtures.json always exists (the iOS project lists it); [] when nothing is recorded yet.
  # The v2 eval calls go to iOS only: the on-device run is on the iPhone (Apple's on-device model).
  if [ "$d" = ios/ElementCall/Resources ] && [ -f eval/notes/v2-device.jsonl ]; then cp eval/notes/v2-device.jsonl "$d/eval/v2-device.jsonl"; fi
  if ! ls eval/fixtures/*.json >/dev/null 2>&1; then echo '[]' > "$d/fixtures.json"; else node -e 'const fs=require("fs");const a=[];for(const f of fs.readdirSync("eval/fixtures"))if(f.endsWith(".json"))a.push(...JSON.parse(fs.readFileSync("eval/fixtures/"+f)));fs.writeFileSync(process.argv[1],JSON.stringify(a))' "$d/fixtures.json"; fi
done
