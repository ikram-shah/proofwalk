#!/usr/bin/env bash
# Copy /spec into the Android and iOS bundles and record a hash. `--check` fails on drift.
set -eu
cd "$(git rev-parse --show-toplevel)"
targets=(android/app/src/main/assets/spec ios/RiserScribe/Resources/spec)
hash_of() { (cd "$1" && find . -type f ! -name SPEC_HASH ! -path './golden/*' ! -name 'inputs.json' | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1); }
src_hash=$(hash_of spec)
if [ "${1:-}" = "--check" ]; then
  rc=0
  for t in "${targets[@]}"; do
    [ -d "$(dirname "$t")" ] || continue
    if [ ! -d "$t" ] || [ "$(hash_of "$t")" != "$src_hash" ]; then echo "spec drift: $t (run scripts/spec-sync.sh)"; rc=1; fi
  done
  [ $rc -eq 0 ] && echo "spec-sync: in sync ($src_hash)"
  exit $rc
fi
for t in "${targets[@]}"; do
  [ -d "$(dirname "$(dirname "$t")")" ] || continue
  rm -rf "$t"; mkdir -p "$t"
  (cd spec && find . -type f ! -path './golden/*' ! -name 'inputs.json' -print0 | xargs -0 -I{} cp --parents {} "../$t/")
  echo "$src_hash" > "$t/SPEC_HASH"
  echo "synced $t"
done
# Seed data and eval notes ride along with the spec (same files as web and emulator).
for d in android/app/src/main/assets ios/RiserScribe/Resources; do
  [ -d "$(dirname "$d")" ] || continue
  mkdir -p "$d/eval"; cp web/app/public/seed.json "$d/seed.json"; cp eval/notes/notes.jsonl "$d/eval/notes.jsonl"
  cp eval/notes/notes.jsonl web/app/public/eval-notes.jsonl
  if ls eval/fixtures/*.json >/dev/null 2>&1; then node -e 'const fs=require("fs");const a=[];for(const f of fs.readdirSync("eval/fixtures"))if(f.endsWith(".json"))a.push(...JSON.parse(fs.readFileSync("eval/fixtures/"+f)));fs.writeFileSync(process.argv[1],JSON.stringify(a))' "$d/fixtures.json"; fi
done
