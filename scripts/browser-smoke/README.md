# Browser smoke test

Loads the extension into Chrome for Testing (headless) and checks each feature on live YouTube:
options page, popup, Shorts skip, feed blur, search suggestions, watch gate, LLM verdict and
alias generation. No dependencies: it speaks the Chrome DevTools Protocol over Node's built-in
`WebSocket`, and seeds settings through the extension's own service worker.

Branded Chrome no longer loads unpacked extensions from the command line (since 137), so it
needs Chromium or Chrome for Testing. Playwright's copy is the default path; set `CHROME` to
use another.

```bash
mkdir -p /tmp/ext && git ls-files | grep -vE '^(\.|docs/|test/|scripts/|README|CLAUDE)' \
  | while read -r f; do mkdir -p "/tmp/ext/$(dirname "$f")"; cp "$f" "/tmp/ext/$f"; done
FAKE_LLM_DIR=/tmp python3 scripts/browser-smoke/fake-llm.py &   # OpenAI-compatible, key "good"
node scripts/browser-smoke/smoke.mjs /tmp/ext                   # all steps
node scripts/browser-smoke/smoke.mjs /tmp/ext search            # steps whose name starts with "search"
```

Performance: `node scripts/browser-smoke/perf.mjs /tmp/ext 60` scrolls a matching search with the
extension off and on (`PERF_PLAN=off,on,noblur,off,on,noblur` to alternate and isolate the blur)
and prints Chrome's task, script, style and layout time and the long-task count. Compare
alternated runs: the first run in a fresh browser includes a cold start.

The fake LLM answers with the contents of `$FAKE_LLM_DIR/verdict.json` and saves each request
to `last_request.json`, so write the verdict (or `{"aliases": [...]}`) you want first.

Chrome's built-in AI (Gemini Nano) needs branded Chrome, with the model downloaded into a
profile kept for it (about 4 GB, a few minutes; `LanguageModel.create()` from any page with
`--enable-features=OptimizationGuideOnDeviceModel:BypassPerfRequirement/true` starts it).
`builtin-ai.mjs` loads the extension into that profile and runs four verdicts through `askModel`:

```bash
node scripts/browser-smoke/builtin-ai.mjs <profile-with-the-model> /tmp/ext
```

Use a fresh copy of the profile each run (`cp -cR` clones it instantly on APFS): a reused one
remembers earlier loads of the extension, and the script can end up talking to an old copy.
The first check is slow (12-15 s) while the model loads.

Firefox is checked with the firefox-devtools MCP instead, using the test copy and bridge in
[`../firefox-debug/`](../firefox-debug/). The MCP can't open extension pages: test those through a
plain page with a stand-in for `chrome.storage`.
