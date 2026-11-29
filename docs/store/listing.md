# Store listing drafts

Drafts for the Chrome Web Store and Firefox Add-ons (AMO). Nothing is submitted until the owner
says so. Keep these true to the code: when a feature changes, change the text here too.

## Name and summary

- **Name:** PlotGuard for YouTube ("Spoiler Shield for YouTube" was taken on Firefox Add-ons by
  another developer; renamed 2026-11-29)
- **Summary** (Chrome ≤ 132 characters, also the manifest description):
  Skips spoiler Shorts and blurs spoiler videos on YouTube by your keywords, with an optional LLM check.

## Description

Watching a show or playing a game and don't want it spoiled? Add it as a keyword, and PlotGuard keeps it out of your YouTube:

- **Shorts:** matching Shorts are skipped before they play, in the direction you're scrolling.
  After five in a row it stops and lets you scroll on, so a topic-heavy feed doesn't flicker.
- **Feeds and search:** matching videos are blurred, with the title visible or hidden as you
  prefer, or removed entirely. Click to reveal one, or hold the pointer on it to peek. A video
  you reveal stays revealed when you open it.
- **Search suggestions:** matching suggestions are hidden as you type.
- **Watch page (optional):** a matching video is paused and covered until you choose to watch,
  and its time and progress bar can be hidden so the length can't give the result away.
- **Aliases and linked names:** "gta 6" also catches "GTA VI"; characters' names like "lucia" and
  "jason" count only when two appear together, so a Jason Momoa interview stays visible.
- **Progress notes and protection periods:** note "up to season 2" so only later events count as
  spoilers, and protect a keyword forever, for a set number of days, or until a date.
- **Keyword backup:** export your keywords to a file and import them on another browser.
- **Ads are never touched.**

**Optional LLM check.** Keywords alone hide everything that matches. Set a keyword to "Only
spoilers" and an AI model tells trailers, memes and gameplay tips apart from real spoilers. Use
your own API key with a hosted AI provider, a model running on your own computer or server, or
Chrome's built-in on-device AI where available. Matching videos stay hidden until the model
answers, so it's slower than keywords alone.

**Private by design.** No server, no account, no analytics. With the LLM off, nothing leaves your
browser. With it on, only videos that already match a keyword are sent, and only to the provider
you chose.

**Free and open source** (MIT): https://github.com/RoanMertens/plotguard-for-youtube

## Store text rules

Don't list AI providers or other brand names in store text: the Chrome Web Store rejected the first
submission (2026-11-29) for that as "keyword spam".

## Category, tags

- Chrome category: Productivity (or Social & Communication). AMO: Social & Communication.
- Tags: youtube, spoilers, shorts, filter, blur

## Permission justifications (Chrome Web Store form)

- **storage:** saves the user's keywords, settings, counters and cached verdicts locally.
- **identity:** opens the OpenRouter sign-in window (OAuth with PKCE) when the user chooses it.
- **Host permission www.youtube.com (content scripts):** reads video titles already on the page to
  skip, blur or hide matching ones. No requests are made to YouTube.
- **Optional host permissions (`https://*/*`, `http://*/*`):** requested for one address only, the
  LLM provider URL the user enters, when they save LLM settings. Needed because the user can
  choose any provider or self-hosted server.
- **Remote code:** none. All code ships in the package; LLM replies are parsed as JSON data only.
- **Single purpose:** hiding spoilers on YouTube.

## Chrome data-use disclosures

- Data collected by the developer: none.
- Website content (video titles, descriptions, tags, channel names) is sent to the user's chosen
  LLM provider only when the user turns the LLM on, only for keyword-matched videos. Not sold, not
  used for anything else.

## Firefox: data collection declaration

Declared in the manifest (required for new AMO listings since 2025-11-03):

```json
"data_collection_permissions": { "required": ["none"], "optional": ["websiteContent"] }
```

Nothing is collected by default. Turning the LLM on asks for `websiteContent` together with the
provider's host permission; Deny turns the LLM back off, and a withdrawn consent means keywords
only (the popup says so). Minimum Firefox is 140, the first with this built-in consent (owner
decision 2026-11-29). Submit for **Firefox desktop only**: the extension runs on www.youtube.com,
and Firefox for Android gets m.youtube.com (and needs 142 for the consent).

## Package

`scripts/package.sh` builds `dist/plotguard-<version>.zip`: the same file for both stores,
with only what the extension loads. `npx web-ext lint` on it (2026-11-29): no errors, two expected
warnings (Firefox ignores `service_worker`; the consent key needs Firefox for Android 142).

## Screenshots (1280×800, in `docs/store/screenshots/`)

1. `1-shorts-skipped.png`: a Short skipped, with the "Skipped: matched …" toast.
2. `2-search-blurred.png`: search results with matching videos and their titles blurred, ads left alone.
3. `3-settings-keywords.png`: keywords with aliases, linked names, progress note, filter mode and
   protection period.
4. `4-settings-llm.png`: the LLM section with a provider chosen.
5. `5-popup.png`: the popup with counters.

Taken on live YouTube in Chrome for Testing; they show YouTube's page and third-party thumbnails
(blurred where they match).

## Before submitting (owner)

- Chrome Web Store developer account (one-time fee) and an addons.mozilla.org account.
- Privacy policy URL: https://github.com/RoanMertens/plotguard-for-youtube/blob/main/docs/store/privacy-policy.md
- Homepage / support URL: https://github.com/RoanMertens/plotguard-for-youtube
- Upload `dist/plotguard-1.0.0.zip` (build it with `scripts/package.sh`).
