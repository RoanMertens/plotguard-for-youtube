#!/bin/bash
# Builds a test copy of the extension with the debug bridge added. Never load this copy for real
# use: the bridge lets any script in a YouTube page change settings and the API key.
set -euo pipefail
out=${1:?usage: build.sh <output dir>}
repo=$(cd "$(dirname "$0")/../.." && pwd)
rm -rf "$out" && mkdir -p "$out"
cd "$repo"
git ls-files | grep -vE '^(\.|docs/|test/|scripts/|README|CLAUDE|AGENTS)' | while read -r f; do
  mkdir -p "$out/$(dirname "$f")"; cp "$f" "$out/$f"
done
cp scripts/firefox-debug/debug.js scripts/firefox-debug/debug-bg.js "$out/"
for f in "$out"/*.js "$out"/shared/*.js; do node --check "$f"; done
python3 -I - "$out/manifest.json" <<'PY'
import json, sys
path = sys.argv[1]
manifest = json.load(open(path))
manifest['content_scripts'][-1]['js'].append('debug.js')
manifest['background']['scripts'] += ['shared/openrouter.js', 'debug-bg.js']
json.dump(manifest, open(path, 'w'), indent=2)
PY
echo "built $out"
