# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are self-directed language learners immersing in authentic foreign-language video on YouTube and other streaming sites, turning passive watching into active vocabulary capture and spaced-repetition recall.

## Product Purpose

Help learners understand real-world spoken video in the moment without breaking immersion, capture unfamiliar words and phrases with rich multimodal context (sentence, video frame, timestamp), and retain them long-term via spaced repetition—all inside their browser without mandatory cloud accounts or vendor lock-in.

Success means a learner can watch real video comfortably at speed, resolve unknown words or idioms with one click or keystroke, and convert encountered vocabulary into durable active recall inside the built-in trainer or their existing Anki workflow.

## Positioning

Combines four capabilities rarely united without subscriptions or cloud lock-in:

1. **Local-first & BYOK privacy:** Full watching, dictionary lookup, vocabulary storage, and FSRS review work locally without an account. AI contextual breakdowns use the learner's own OpenAI-compatible API key (OpenAI, Gemini, OpenRouter, or local Ollama), and cloud sync is strictly optional.
2. **Zero-friction immersion while watching:** Keyboard-first playback controls, Shadow DOM subtitle HUD, active-listening blur/auto-pause, and non-blocking click-to-inspect popups keep attention on the video.
3. **Deep learning retention loop:** Captured words keep their surrounding spoken sentence, a `320x180` WebP video frame, and a deep-link timestamp, feeding into a 3-stage progressive FSRS (`ts-fsrs`) cloze trainer (MCQ → Partial Cloze → Full Recall), Classic flip review, and one-click AnkiConnect / CSV / Telegram export.
4. **Universal streaming support:** Built-in YouTube support plus an opt-in Universal Player Engine that adapts subtitles and unified player controls to arbitrary HTML5 and embedded video players across the web.

## Operating Context

`@langai/ui` powers the user-facing React 19 surfaces of the Chrome MV3 extension (and shares trainer, word-popup, theme, and auth primitives with the companion `web-portal`):

- **In-video HUD overlay (Shadow DOM):** Mounted inside video players (YouTube `#movie_player` and universal HTML5/embedded players). Must survive fullscreen transitions, isolate itself from host page CSS, suppress itself during ads, and avoid obstructing video controls.
- **Extension workspace (`PopupApp`):** Runs in three viewport modes—Chrome MV3 action popup (hard `800x600` CSS px limit, scalable via `popupScale`), detached resizable tall window, and fullscreen browser tab—organized into **Trainer**, **Vocabulary**, and **Settings** (6 sub-tabs: General, Style, Player, Keys, Integrations, Cloud).
- **Companion ecosystem:** Integrates optionally with Anki Desktop (`127.0.0.1:8765` via AnkiConnect), local Ollama endpoints, Telegram study digests, CSV export, and an optional self-hosted/cloud sync server + web portal.

## Capabilities and Constraints

### Confirmed Capabilities
- Dual clickable subtitles (primary + translation) with ASR sentence merging, draggable/resizable HUD placement, saved-word highlighting by mastery level, active-listening blur (`Alt` to peek), and end-of-cue auto-pause.
- Two-tier word/phrase lookup: instant dictionary/translation lookup (manual provider choice: Google Dict, MyMemory, DeepL, or Google GTX with no silent third-party fallback) plus on-demand BYOK LLM contextual breakdown (meaning in context, idioms, slang, grammar).
- Built-in FSRS (`ts-fsrs`) spaced-repetition trainer supporting automatic mastery progression (Level 1 MCQ → Level 2 Partial Cloze → Level 3 Full Recall), Classic reveal mode, Free Practice, and source/language filtering.
- Vocabulary manager with search, FSRS state filters, frame thumbnails, timestamp deep links, and AnkiConnect / CSV (UTF-8 BOM) / Telegram export.
- Universal Player Engine banner and per-site/iframe opt-in permission controls, plus optional Cloud Account registration/login and sync.

### Technical & Architectural Constraints
- **Chrome MV3 security & privacy:** External API requests run in the Background Service Worker; subtitle interception runs in `MAIN` world; dynamic scripts never match `*://*/*` or `<all_urls>`; optional host permissions are requested explicitly via `chrome.permissions.request` for custom sites, iframes, AnkiConnect, local LLMs, and cloud servers.
- **Local-first persistence:** Settings live in `chrome.storage.local` (`langai_settings`, synchronized via Web Locks); vocabulary cards and WebP frame blobs live in IndexedDB (`vocabulary_cards`, `card_media`).
- **Package boundaries:** `@langai/ui` must never import `@langai/players`, `@langai/service-*`, or `@langai/extension`, and must never hardcode site domains or player-specific DOM selectors.
- **Localization:** Strictly two supported UI languages—English (`en`) and Ukrainian (`uk`)—with zero hardcoded user-facing strings outside `packages/ui/src/i18n/translations.ts`.
- **Popup viewport ceiling:** Extension action popup must remain usable within Chrome's `800x600` CSS px maximum across `popupScale` values.

### Explicitly Undecided
- **Final multi-site brand name:** Currently transitioning away from "YouTube Lang AI" toward a broader brand name (final name undecided).
- **Distribution & hosting model:** Public Chrome Web Store launch and hosted vs. self-hosted cloud sync positioning are not yet finalized.
- **Editorial voice guide:** Formal tone/copy guidelines beyond clear, concise UI copy are undecided.

## Brand Commitments

- **Current working name:** `YouTube Lang AI` (in manifest and existing strings; workspace scope `@langai/*`), evolving toward a broader non-YouTube-exclusive brand name (undecided). New UI copy for universal features should avoid assuming YouTube is the only platform.
- **Existing visual asset:** Vector logo at `public/logo.svg` and `assets/logo.svg` (and derived extension PNG icons `icon16.png`, `icon32.png`, `icon48.png`, `icon128.png`).
- **UI language commitment:** First-class parity between English (`en`) and Ukrainian (`uk`).

## Evidence on Hand

- **Working codebase:** Production Chrome MV3 monorepo (`packages/ui`, `packages/extension`, `packages/web-portal`, `packages/core`, `packages/storage`, `packages/subtitle-kit`, `packages/translators`, `packages/sync-client`, `packages/server`).
- **Existing assets & docs:** `assets/logo.svg`, `packages/ui/src/i18n/translations.ts`, `README.md`, `AGENTS.md`, MIT `LICENSE`.
- **Absences (do not fabricate):** No user testimonials, store ratings, active user counts, learning-outcome benchmarks, press mentions, or pricing tiers exist.

## Product Principles

1. **Immersion first, chrome second:** During video playback, overlays and popups must stay fast, lightweight, keyboard-drivable, and immediately dismissible so the video always leads.
2. **Local-first ownership and BYOK privacy:** Every core watching, lookup, saving, and review workflow must remain fully usable without an account; cloud sync, LLM keys, and site permissions are explicit opt-ins.
3. **Context drives retention:** Vocabulary stays anchored to real spoken sentences, visual video frames, and timestamp links, progressing from recognition to active recall rather than isolated word translation.
4. **Transparent, predictable control:** Never silently switch translation providers, hide permission requests, or swallow errors; surface state and failures plainly.
5. **Platform-agnostic UI craft:** Surfaces in `@langai/ui` must adapt cleanly across YouTube, arbitrary HTML5/embedded players, Chrome popup limits, detached/fullscreen windows, and companion portal consumers without site-specific hacks.

## Accessibility & Inclusion

- **Baseline target:** WCAG AA readable contrast (including subtitle legibility over arbitrary light/dark video frames) and complete keyboard navigation across playback shortcuts (`R`, `A`/`D`, `←`/`→`, `S`, `Esc`, `[`/`]`, hold `Alt`) and flashcard review (`Space`, `1`–`4`).
- **Language inclusion:** Full `en` and `uk` UI localization coverage. No additional formal compliance standard is required beyond solid keyboard navigation and readable contrast.
