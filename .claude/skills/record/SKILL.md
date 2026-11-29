---
name: record
description: Write a change down in the right place — README, CLAUDE.md, docs/handover.md, or project memory. Use after shipping a feature, changing a decision, or learning something that will be forgotten. Also for "record this", "update the docs", "remember this", or /record.
---

# Recording a change

Each surface has one job. Most changes belong on exactly one. Putting the same prose on two is
how they drift.

## Decide where it goes

| It is… | Goes in |
|---|---|
| What a feature does, or a decision and its *why* | **README.md**, under its feature |
| A convention, code-level trap, or something someone would "simplify" back into a bug | **CLAUDE.md** |
| An owner answer to an open question, or a change to scope, rules or defaults | **docs/handover.md** (rewrite the text) and README.md for the why |
| A YouTube or provider fact verified in a real browser (a **Verify** item) | **docs/handover.md**, replacing the guess, with the date checked |
| User preference or a finding not derivable from the repo | **memory** |
| A task | a **GitHub issue**, never a doc |

## Verify before you write

Every factual claim gets checked first: paths, setting names, defaults, selectors. Run
something. A confident wrong line in CLAUDE.md is worse than no line.

## README.md

The feature and decision record, organised by feature. Ships in the **same PR** as the change.
Reversing a decision means rewriting the old text. Deliberate non-features belong here too.

## CLAUDE.md

How to write code here without breaking something. A trap earns its place; a restatement
doesn't. When you add a document, register it here.

## Memory

`the project memory directory (`~/.claude/projects/<this repo>/memory/`)`, one fact per file,
with frontmatter (`name`, `description`, `metadata.type` of user/feedback/project/reference).

- Check for an existing file first and update it.
- Don't save what the repo already records.
- Exactly one pointer line in `MEMORY.md`; never the content.
- Delete memories that turn out wrong. Convert relative dates to absolute. Link with `[[name]]`.

## Then

Repo changes go through a PR like anything else. Memory updates need no PR.
