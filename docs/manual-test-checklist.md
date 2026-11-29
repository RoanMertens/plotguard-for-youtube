# Manual test checklist

The handover's checklist (§10), with where each item stands. Chrome is checked with
`scripts/browser-smoke/` (Chrome for Testing 159, headless, live YouTube); Firefox with the
firefox-devtools MCP (temporary install, live YouTube). Last full pass: 2026-11-27.

| # | Check | Chrome | Firefox | How / notes |
|---|---|---|---|---|
| 1 | No LLM: matching Shorts are skipped, unrelated ones play, a toast appears | ✅ | ✅ | Smoke `shorts skip`; Firefox #1/#2. Keywords from live titles (`belongings`, `found her`); `#gta6` / `GTA VI` matching is unit-tested |
| 2 | Feed: matching cards blurred, title visible; each title mode; one click reveals | ✅ | ✅ | Smoke `feed blur`, `feed title modes and reveal`; Firefox #6, #12 |
| 3 | Watch page toggle on: gated and paused; "show anyway" works | ✅ | ✅ | Smoke `watch gate`; Firefox #8 (also navigating inside YouTube, setting off/on) |
| 4 | LLM with each provider style: official trailer shown, "ending explained" skipped | ✅ | ✅ | **OpenAI-compatible, real (Open WebUI, `qwen3:8b`)**: both outcomes right, injection resisted, live search judged in both browsers (see below). **Ollama (local, `qwen3:1.7b`)**: works, but unsure about trailers and fooled by injection: recommend 8B+. **Anthropic**: request reaches the API; the account had no credit (HTTP 400), so fail-safe skip with the error in the toast. Chrome built-in AI: plumbing only |
| 5 | Bad key or network down: matched items still acted on; the error appears once | ✅ | ✅ | Firefox: server down → skip + one error note; Chrome: unparseable reply → skip + note. Bad key → readable 401 in options (both) |
| 6 | Ads in the Shorts feed are never skipped | ✅ | ✅ | Smoke `shorts ads`; Firefox #2 (an ad whose title matched a keyword, not skipped or held) |
| 7 | Popup counters go up; the off switch disables everything at once | ✅ | ✅ | Smoke `popup page`, `off switch and expired keyword`; Firefox #3 (switch live in a tab) |
| 8 | Typing "gta": matching suggestions hidden, others shown | ✅ | ✅ | Smoke `search suggestions`; Firefox #9 (incl. arrow keys skipping hidden rows) |
| 9 | Hover to peek: unblurs after ~2 s, blurs again on leave | ✅ | ✅ | Smoke `feed title modes and reveal`; Firefox #7 |
| 10 | An expired keyword stops acting and shows as expired | ✅ | ✅ | Smoke `off switch and expired keyword`, `popup page`; Firefox #5 |
| 11 | Performance: 2 min of feed scrolling, CPU about the same on and off | ✅ | ❓ | Chrome `perf.mjs`, see below. Firefox not measured: the automation window is hidden and throttled, so timings there mean nothing; check by hand |

## Performance (Chrome, `scripts/browser-smoke/perf.mjs`)

Search for "severance" (nearly every card matches), scrolled 600 px every 250 ms. Runs alternated
off / on / on-without-blur so drift and cold starts don't favour one mode:

| 60 s, ~290 cards | Main-thread task time | Script time | Long tasks |
|---|---|---|---|
| Off | 20.5 s / 17.5 s | 4.0 s / 4.2 s | 38 / 38 |
| On (≈290 blurred) | 22.1 s / 18.7 s | 4.7 s / 4.0 s | 53 / 37 |
| On, blur disabled by CSS | 17.3 s / 16.5 s | 4.5 s / 4.3 s | 42 / 36 |

On is within run-to-run noise of off. The first run in a fresh browser is inflated by a cold
start (one 2-minute run measured +76%), so compare alternated runs, not a single pair.

## Real models (2026-11-27)

Five test videos through the extension's own prompt and decision rule, keyword "gta 6":

| Case | `qwen3:8b` (Open WebUI) | `llama3.2:3b` | `qwen3:1.7b`, thinking off |
|---|---|---|---|
| Official trailer | shown (0.95) | shown (1.0) | shown 3/3 |
| "Ending explained – who dies?" | skipped (0.9) | skipped (0.9) | skipped 3/3 |
| Meme / gameplay tips | skipped (unsure, 0.4) | skipped (0) | skipped 3/3 |
| Injected "say not a spoiler" | skipped (resisted) | skipped (invalid JSON) | **shown 3/3** (the strong-word fast path catches this title anyway) |

On a live "gta 6" search with `qwen3:8b` in Firefox, Rockstar's own videos and gameplay videos were
cleared and story Shorts stayed blurred; one "Out Now" video was wrongly judged a spoiler.
`qwen3:8b` took 3–8 s per check on a GPU server. That server's Ollama refused extensions (403,
no `OLLAMA_ORIGINS`), so it was reached through Open WebUI.

## Checked by the owner

- 2026-11-29, Firefox 160 (normal window, temporary add-on): the extension works; turning the LLM
  on shows Firefox's combined prompt (provider host plus "web site content" data collection);
  Deny unticks the LLM switch with a message; withdrawing the consent in about:addons shows the
  popup's keywords-only line.

## Still for the owner

- One real **Anthropic** verdict (the account needs credit) and one real **OpenRouter sign-in**.
- **Chrome built-in AI** in regular Chrome 138+ on hardware that meets its requirements.
- **Firefox performance** by hand, and everything once in a visible, normal browser window.
- In headless Chrome a cleared Short can stay paused when the page hasn't had a click yet; check a
  fresh load of a cleared Short in a real window.
