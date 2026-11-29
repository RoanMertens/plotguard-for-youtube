# Firefox debug bridge

The firefox-devtools MCP can't open extension pages and can only run scripts in web pages, so
Firefox is tested through a **test copy** of the extension with a small bridge added: page
scripts post a message, the bridge's content script (or background, via `runtime.sendMessage`)
acts on it and writes the answer to a `data-` attribute on `<html>`.

```bash
scripts/firefox-debug/build.sh /tmp/ss-firefox    # copies the extension, adds the bridge, syntax-checks
```

Then `install_extension` (type `path`) with that folder. **Never use the test copy for real:**
the bridge lets any script in a YouTube page change settings and the API key.

| Post this from the page | Answer in `document.documentElement.dataset` |
|---|---|
| `{ ssSet: {...} }` | writes `storage.local`; `ssSetDone` |
| `{ ssDump: true }` | `ssDump`: storage plus the Shorts script's state |
| `{ ssJudge: { videoId, term, urgent, data } }` | `ssJudged`: the background's decision and time, or `rejected` |
| `{ ssVerdicts: true }` | `ssVerdicts`: stored verdicts and whether a key is set |
| `{ ssFetchKey: true }` | `ssKeyFetched`: loads a key from `keyserver.py` (below) |

## Handing over an API key without showing it

`keyserver.py` serves one value once on `127.0.0.1:8799`, then exits. Read the key from the
password manager into its environment in the same command, so it never appears in output:

```bash
K="$(<your password manager's CLI, printing the key>)" python3 -I scripts/firefox-debug/keyserver.py &
```

then post `{ ssFetchKey: true }`.

## Traps found the hard way

- **Mute first.** Before playing YouTube, set localStorage `yt-player-volume` to muted and mute
  every `<video>`; the Chrome smoke test runs with `--mute-audio`.
- **Reinstalling can wipe the extension's storage and key.** Re-apply settings with `ssSet`
  (and the key with the key server) after each `install_extension`.
- **After a reinstall, load a different URL.** Navigating to the URL already open doesn't reload
  it, and the old content scripts are cut off: their messages never answer.
- **A syntax error in one content script stops them all** in Firefox; `build.sh` runs
  `node --check` for that reason.
- **YouTube's consent page comes back** after Firefox restarts: click the last "Reject all".
- **A hidden or background window throttles timers** and YouTube ignores even its own Shorts
  "next" button there (`document.hidden` is true). Trust Chrome for skip timing, or bring the
  window to the front.
- **Firefox ends an idle background after 30 s** even mid-request; the extension keeps it awake
  while LLM checks are queued (see README). A test hook that waits longer than that without
  activity is cut off the same way.
