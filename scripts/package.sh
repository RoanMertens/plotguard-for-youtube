#!/bin/bash
# Builds the zip uploaded to the Chrome Web Store and Firefox Add-ons (the same file for both):
# only what the extension loads, never tests, scripts, docs or agent files.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
cd "$repo"
version=$(python3 -I -c 'import json; print(json.load(open("manifest.json"))["version"])')
out="$repo/dist/spoiler-shield-$version.zip"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
git ls-files | grep -vE '^(\.|docs/|test/|scripts/|README|CLAUDE|AGENTS)|\.svg$' | while read -r f; do
  mkdir -p "$stage/$(dirname "$f")"; cp "$f" "$stage/$f"
done
for f in "$stage"/*.js "$stage"/shared/*.js; do node --check "$f"; done
mkdir -p "$repo/dist" && rm -f "$out"
(cd "$stage" && zip -qrX "$out" .)
echo "$out"
