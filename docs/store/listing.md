# Store listing drafts

Drafts for the Chrome Web Store and Firefox Add-ons (AMO). Nothing is submitted until the owner
says so. Keep these true to the code: when a feature changes, change the text here too.

## Name and summary

- **Name:** Spoiler Shield for YouTube
- **Summary** (Chrome ≤ 132 characters, also the manifest description):
  Skips spoiler Shorts and blurs spoiler videos on YouTube by your keywords, with an optional LLM check.

## Description

Watching a show or playing a game and don't want it spoiled? Add it as a keyword, and Spoiler
Shield keeps it out of your YouTube:

- **Shorts:** matching Shorts are skipped before they play.
- **Feeds and search:** matching videos are blurred, with the title visible or hidden as you
  prefer. Click to reveal one, or hold the pointer on it to peek.
- **Search suggestions:** matching suggestions are hidden as you type.
- **Watch page (optional):** a matching video is paused and covered until you choose to watch.
- **Aliases and progress notes:** "gta 6" also catches "GTA VI"; note "up to season 2" so only
  later events count as spoilers.
- **Protection periods:** protect a keyword forever, for a set number of days, or until a date.
- **Ads are never touched.**

**Optional LLM check.** Keywords alone hide everything that matches. Set a keyword to "Only
spoilers" and an LLM tells trailers, memes and gameplay tips apart from real spoilers. Bring your
own key for Anthropic, OpenAI, Google Gemini, Mistral, Groq, xAI or OpenRouter (or sign in with
OpenRouter), use your own Ollama or OpenAI-compatible server, or Chrome's on-device AI where
available. Matching videos stay hidden until the LLM answers, so it's slower than keywords alone.

**Private by design.** No server, no account, no analytics. With the LLM off, nothing leaves your
browser. With it on, only videos that already match a keyword are sent, and only to the provider
you chose.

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

## Firefox: data collection declaration (decide before submitting)

New AMO extensions must declare data collection in the manifest under
`browser_specific_settings.gecko.data_collection_permissions` (required since 2025-11-03). Sending
matched videos' data to the user's LLM provider most likely counts as transmitting website content,
even though the user picks the provider. The likely shape:

```json
"data_collection_permissions": { "required": ["none"], "optional": ["websiteContent"] }
```

with `permissions.request({ data_collection: ["websiteContent"] })` when the user turns the LLM on,
and the LLM disabled where consent is refused. Firefox below 140 has no built-in consent, so either
raise `strict_min_version` from 128 to 140 or keep the LLM off there. Check Mozilla's add-on
policies page before building this; it's a ticket of its own.

## Screenshots to take (1280×800)

1. Shorts: the "Skipped: matched …" toast.
2. Search results with matching videos blurred and one revealed.
3. Settings: a keyword with aliases, progress note, protection period and filter mode.
4. Settings: the LLM section with a provider chosen.
5. The popup with counters.

## Before publishing

- Privacy policy hosted at a public URL (the repo is private): GitHub Pages or a gist.
- Contact address in the privacy policy.
- Chrome Web Store developer account (one-time fee) and an AMO account.
- Version bump from 0.1.0.
