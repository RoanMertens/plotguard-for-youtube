---
name: audit
description: Whole-repo health check — documentation that no longer matches the code, stale memory, issues already done, YouTube selectors that stopped matching, conventions that have quietly slipped. Use for "audit the repo", "is anything stale", "check the docs are true", or /audit. For reviewing a diff or PR instead, use the review skill.
---

# Repo audit

A periodic sweep for **drift**: places where what's written down stopped matching what's true.
Different from `review`, which judges a change.

Report findings; **don't fix anything unless asked**.

## The rule

**Verify every claim by running something, never by reading.** A finding without a command (or
a browser check) behind it isn't a finding.

**Claims about the world outside this repo get a source, not a memory**: browser extension APIs,
provider endpoints and parameters, store policies. Cite the primary source.

## Passes

### 1. Do the docs still describe the code?

Every file path, setting, default and command named in CLAUDE.md, README.md and docs/handover.md
exists and works. Ticked milestones are reflected in README.

### 2. YouTube still looks the way the selectors expect

Open YouTube (firefox-devtools MCP) and check each selector in `shared/selectors.js` still
matches on Shorts, home, search, the sidebar and the watch page. Run the handover's manual test
checklist (§10) items that touch a changed selector.

### 3. Providers

Each preset's base URL answers `GET /models`, and the request shape (`max_tokens` vs
`max_completion_tokens`, headers) still matches the provider's current docs.

### 4. Memory

`the project memory directory (`~/.claude/projects/<this repo>/memory/`)`: memories naming
something that no longer exists, duplicates, content that belongs in the repo. `MEMORY.md` has
exactly one line per memory file.

### 5. Issues

`gh issue list`: anything already implemented and not closed? Close it with a comment citing the
PR.

### 6. Conventions that slip quietly

Selectors outside `shared/selectors.js`, `storage.sync`, network calls other than the LLM client,
ad handling, observers or intervals that outlive navigation, comments that narrate.

### 7. Housekeeping

`node --test`, the manifest loads in Chrome and Firefox without warnings, any `TODO`/`FIXME`.

## What not to raise

Check CLAUDE.md and the handover first. If it's argued for there (no build step, no YouTube Data
API, title visible by default), it's a decision, not a defect. If you think one is now wrong, say
what changed.

## Output

Ranked by consequence, worst first. For each: what's stale, the command that proves it, and the
smallest fix. Say plainly if a pass found nothing.
