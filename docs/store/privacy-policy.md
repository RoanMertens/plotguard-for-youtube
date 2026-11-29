# Privacy policy: Spoiler Shield for YouTube

Last updated: 2026-11-29.

Spoiler Shield for YouTube has no server, no account, no analytics and no tracking. The developer
never receives any data from the extension.

## What stays in your browser

- Your keywords, aliases, linked names, progress notes, protection periods and settings, in the browser's
  extension storage (`storage.local`). They're never synced to other devices.
- Counters shown in the popup (videos skipped and blurred) and a daily count of LLM calls.
- LLM verdicts, so the same video isn't sent twice: kept for 7 days (at most 2000), then deleted.
- If you enter an API key, it's kept in the extension's own database (IndexedDB), separate from
  the other settings, which scripts running inside YouTube pages can't open.

With the LLM check off (the default), nothing about what you watch leaves your browser. The
extension only reads YouTube pages you open, and only data those pages already loaded. It makes no
requests to YouTube of its own.

## What's sent, only if you turn on the LLM check

You choose the provider (for example Anthropic, OpenAI, OpenRouter, a self-hosted server, Ollama on
your own computer, or Chrome's on-device model) and supply your own key. The extension then sends
to that provider, and nowhere else:

- For a video whose title, description, tags or channel match one of your keywords: the video's
  title, description (first 1500 characters), tags and channel name, plus the matched keyword, its
  aliases and its progress note. Videos that don't match a keyword are never sent.
- When you add a keyword: the keyword itself, to suggest aliases and linked names.

In Firefox this needs your consent, which Firefox asks for when you turn the LLM check on
("website content"). Deny it and the LLM check stays off; withdraw it later in Firefox's add-ons
manager and only keywords are used.

What the provider does with that data is governed by its own privacy policy. With Chrome's
on-device model or a local server, nothing leaves your computer.

## Signing in with OpenRouter

If you choose "Sign in with OpenRouter", the sign-in happens on openrouter.ai, and OpenRouter
returns an API key to the extension, which stores it as above. Signing out deletes the key from
the extension. The key itself stays valid at OpenRouter until you delete it there.

## Permissions

- **Storage:** keeps your settings and the verdict cache in your browser.
- **Access to youtube.com:** to skip, blur and hide matching videos there.
- **Identity:** only for the OpenRouter sign-in window.
- **Optional access to your LLM provider's address:** requested when you save LLM settings, so the
  extension can reach the server you entered.

## Buy Me a Coffee

The popup and settings page show a "Buy me a coffee" button. Its image ships with the extension, so
nothing is loaded from Buy Me a Coffee until you click it, which opens their site in a new tab.

## Contact

Questions: contact@rmertens.com. Source code: https://github.com/RoanMertens/spoiler_shield_for_youtube
