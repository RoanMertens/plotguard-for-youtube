# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Documents

- **[docs/handover.md](docs/handover.md)** is the build brief: goals, non-goals, settings, decision
  flow, architecture, YouTube notes, milestones and the manual test checklist. Read it before
  starting a milestone. Sections marked **Verify** depend on YouTube's live page or third-party
  APIs, so check them in a real browser before building on them.
- **README.md** is the feature and decision record: what each part does, what was decided and
  *why*, including deliberate non-features. It also holds install, provider notes and privacy.
- **This file** is for the agent: conventions, code-level traps, and reasoning someone would
  otherwise "simplify" back into a bug.

**Shipping a feature or changing a decision means updating README.md in the same PR.** Reversing
a decision means rewriting the old text, not appending a correction. Owner answers to open
questions get rewritten into the handover or README. Don't add per-PR status lines here.

## Project Overview

Spoiler Shield for YouTube: a Manifest V3 browser extension for Chrome and Firefox. It skips
keyword-matched Shorts and blurs keyword-matched long videos, with an optional bring-your-own-key
LLM check. Plain JavaScript, no build step, no npm dependencies.

Greenfield: keep it minimal. No bundler, framework, TypeScript or npm package for hypothetical
needs.

## Common Commands

```bash
node --test                      # unit tests (node:test, built in)
```

Load the extension unpacked: `chrome://extensions` → Developer mode → Load unpacked, or
`about:debugging` → This Firefox → Load Temporary Add-on (pick `manifest.json`). The
firefox-devtools MCP can install it too (`install_extension`).

**Every ticket is checked in both browsers before it merges.** Chrome:
`scripts/browser-smoke/` (Chrome for Testing, headless, live YouTube; see its README). Firefox:
the firefox-devtools MCP with the test copy from `scripts/firefox-debug/` (its README lists the
traps: reinstall wipes storage, same-URL navigation leaves dead scripts, hidden windows stall
Shorts). **Mute audio in every browser test**: the owner can't reach a headless browser to
silence it.

**Local checks stand in for CI** (GitHub Actions can't run on this repo: billing). Before a merge:

```bash
node --test
docker run --rm -v "$PWD:/repo" ghcr.io/gitleaks/gitleaks:v8.30.1 dir --no-banner --redact /repo
docker run --rm -v "$PWD:/src" semgrep/semgrep semgrep scan --config p/javascript --quiet --error /src
```

The owner's standing permission: when these and both browser checks pass, squash-merge your
own PR without asking; say in the PR what couldn't be verified.

## Rules that come from the handover

- **No credentials needed.** Everything must work with keywords only; the LLM is optional.
- **`chrome.storage.local` only, never `storage.sync`**: sync would copy API keys.
- **Never check, skip or blur ads.** The extension must not look like an ad blocker.
- **Only use data the page already loaded.** No background fetches of YouTube pages, no YouTube
  Data API, no comments, transcripts or frames.
- **Fail safe.** An LLM error, timeout or unparseable reply means act (skip/blur), never show.
- **Privacy:** data goes only to the user's chosen LLM provider, and only for keyword-matched
  items. No backend, no analytics.
- **Every YouTube selector lives in `shared/selectors.js`**, with fallbacks, so a layout change
  is a one-file fix.
- **Performance is a feature.** Run only on YouTube, one shared MutationObserver per surface,
  batch work, never rescan the whole document per mutation.

## Conventions

- **Ask the owner before** adding any dependency, paid service, or anything needing an account or
  API key.
- **Don't publish.** Store material lives in `docs/store/`; nothing is submitted, and no store
  account is created, until the owner says they're happy with the extension. Where the handover is silent, pick the simplest option and note it in the PR.
- **Content scripts share one scope**, in the order the manifest lists them. `feed.js`, `watch.js`
  and `search.js` use `content.js`'s state and helpers (`keywords`, `enabled`, `pageData`,
  `judgeVideo`, `countUp`, `showToast`, `sleep`, `LLM_KEYS`), and `content.js` calls
  `rescanFeed` and `onWatchNavigate`. Keep the order, and don't reuse a top-level name.
- **Setting defaults live in `shared/settings.js`** (`DEFAULTS`, `defaultsFor(...keys)`). Read
  only the keys a script needs.
- **Comments**: only when they explain a *why* that matters and isn't obvious. No narration, no
  section banners. Rename rather than comment where possible. `.claude/hooks/check_comments.sh`
  bounces any added comment back for justification.

## Testing Conventions

- **Build test-first by default**: every feature or fix with logic in it goes through the `tdd`
  skill, without being asked. Config, docs and pure markup changes don't need it.
- **`node:test` and `node:assert` only.** No Jest, Vitest or other test dependency.
- **Verify every claim by running something, never by reading the code.** When a test passes
  first time, check it *can* fail.
- **Pure logic is unit-tested; YouTube integration is checked in a real browser** against the
  handover's manual test checklist (§10). Don't mock the YouTube DOM to unit-test selectors.

## Skills and hooks

`.claude/skills/` holds `review` (judge a diff), `audit` (sweep for drift) and `record` (write a
change down in the right place).

Hooks in `.claude/settings.json`: after every Edit/Write, `check_comments.sh` flags added
comments. Before any Bash command, `check_pushed_before_merge.sh` blocks `gh pr merge` while the
PR's head on GitHub differs from the local branch: push as its own command, check it landed, then
merge. The pre-commit hook (`.githooks/`, enable with `git config core.hooksPath .githooks`) runs
the unit tests.

## Issues

GitHub Issues on this repo, via `gh`. See `docs/agents/issue-tracker.md` and
`docs/agents/triage-labels.md`. Our own `review` skill is the code review.

## Commits, PRs and remotes

- One PR per milestone or ticket, off `main`. Squash merge. Reference the issue (`Fixes #N`).
- PR description: a short "why" intro, then a `## What` bullet list, then assumptions made and
  anything the owner needs to decide.
- After a squash merge: `git fetch origin && git merge --ff-only origin/main`.
