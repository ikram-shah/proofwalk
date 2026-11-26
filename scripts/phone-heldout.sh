#!/usr/bin/env bash
# Score an iPhone v2 run made on a build with the shorthand rule (evidence.json v2) against the held-out labels.
#   scripts/phone-heldout.sh ~/Downloads/<shared file>.json
# On the phone: Today > top-right menu > On-device eval > "v2 set (660 calls)", airplane mode on. The first 440 calls are
# the held-out notes, so "Stop and keep results" after 440 is enough; then Share results and pass the file here.
set -eu
cd "$(git rev-parse --show-toplevel)"
src=${1:?usage: scripts/phone-heldout.sh <shared results JSON>}
dst=eval/results/device/iphone17-v2-rule.json
cp "$src" "$dst"
python3 -I - "$dst" <<'PY'
import json, sys, collections
r = json.load(open(sys.argv[1]))
c = collections.Counter(x.get("source") for x in r)
print(f"{len(r)} calls; answered {dict(c)}")
if c.get("IN_CLOUD"): sys.exit("this run has cloud answers; set airplane mode and run again")
if len(r) < 440: sys.exit("fewer than 440 calls: the held-out notes are not all there yet")
PY
npm run -s device -w eval/runner -- ingest --file "$PWD/$dst" 2>&1 | grep -v "App Check debug token"
npm run -s reportv2 -w eval/runner 2>&1 | grep -v "App Check debug token" | grep -E "^\| On-device" | head -2
npm run -s rescore -w eval/runner -- --split test 2>&1 | grep -v "App Check debug token" | grep -E "As shipped|caught on the phone"
echo "Tables: eval/results/v2/TABLES.md. Commit $dst and eval/results/v2/ when it looks right."
