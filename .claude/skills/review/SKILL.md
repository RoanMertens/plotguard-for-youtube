---
name: review
description: Review a pull request, commit or working diff against this project's standards (the handover's rules, privacy, ad safety, fail-safe LLM handling, selectors in one file, performance, lean tests). Use for "review this PR", "review my diff", "review the last commit", or /review.
---

# Code review (PlotGuard)

Review the current diff (or the PR given as an argument, via `gh pr diff <n>` /
`gh pr view <n>`) against CLAUDE.md, docs/handover.md, and the criteria below. Apply all of
them, don't just restate CLAUDE.md.

## What to check, in order

1. **Does it match the handover?** Settings, defaults, the decision flow (§3) and matching rules
   (§4) follow docs/handover.md. Flag any silent deviation; a deliberate one must be noted in the
   PR description and README.

2. **Non-goals stay out.** No account connections, comments, transcripts, frames, YouTube Data
   API, or background fetches of YouTube pages. Only data the page already loaded.

3. **Privacy.** Nothing in `storage.sync`. No request leaves the browser except to the user's
   chosen LLM provider, and only for keyword-matched items. API keys never reach logs, toasts or
   error messages. No analytics.

4. **Ads are never touched.** Every new surface (Shorts, feed card, watch page) skips ad items
   before matching.

5. **Fail safe.** LLM errors, timeouts and unparseable replies lead to acting, not showing. A
   Short stays blurred and paused until it has a verdict. Video data in prompts is marked
   untrusted.

6. **Selectors live in `shared/selectors.js`.** A YouTube selector or tag name anywhere else is a
   bug.

7. **Performance.** One observer per surface, batched work, no whole-document scans per mutation,
   no timers left running after navigating away. Content scripts run only on YouTube.

8. **Cross-browser.** Chrome and Firefox (min 140) both work: no Chrome-only API without a
   fallback, and the manifest keeps both `service_worker` and `scripts`.

9. **No dependencies, no build step.** Flag anything that reinvents a platform feature (CSS over
   JS, native `<input>`/`<dialog>` over custom widgets).

10. **Duplication: rule of three.** Don't suggest extracting on the second occurrence. Call out a
    third.

11. **Tests, lean not exhaustive.** Pure logic (`shared/match.js`, prompt parsing, cache keys,
    expiry) is covered on every branch with `node:test`. Behaviour through the public function,
    not internals. A test that passed first time is checked that it *can* fail. YouTube DOM work
    is checked against the handover's manual checklist, not with a mocked DOM.

12. **Confidence, not defensiveness.** Flag guards on values that can't be missing. Validation
    belongs at trust boundaries: settings from storage, LLM replies, page data.

13. **Names and deletion.** Booleans are predicates, functions are verbs. Indirection without
    reuse is noise. Ask what could be **deleted**; the smallest correct diff wins.

14. **Accessibility** for the options page, popup, overlays and toasts: labels, keyboard access,
    focus, contrast in light and dark themes, and toasts announced politely.

## Output

Findings most-severe first. For each: file:line, what's wrong, which criterion above it
violates, and the concrete fix. Surface the full set at once. Skip nitpicks that don't trace back
to a criterion.
