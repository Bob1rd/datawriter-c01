#!/bin/sh
# After research files change: validate them, rebuild the officials files and the registry, and refresh
# the coverage and follow-up reports. Run from anywhere: sh tools/rebuild.sh [snapshot.json]
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
snapshot=${1:-$(ls research/snapshot/*.json | sort | tail -1)}
node tools/build-leaders.mjs --check | tail -1
node tools/build-leaders.mjs > /dev/null
node tools/build-states.mjs
node tools/coverage.mjs "$snapshot" | head -1
node tools/follow-up.mjs
