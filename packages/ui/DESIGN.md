---
name: LangAI UI
description: Quiet cinema glass and disciplined dark study surfaces for in-video language immersion and FSRS recall.
colors:
  electric-iris: "#818cf8"
  theater-black: "#0f1117"
  frosted-graphite: "rgba(30, 41, 59, 0.78)"
  control-tint: "rgba(255, 255, 255, 0.07)"
  track-slate: "rgba(148, 163, 184, 0.3)"
  ghost-ink: "#f8fafc"
  slate-mist: "#94a3b8"
  hairline-veil: "rgba(255, 255, 255, 0.14)"
  mastery-coral: "#fb923c"
  mastery-cyan: "#38bdf8"
  mastery-sage: "#34d399"
  feedback-amber: "#fbbf24"
  feedback-rose: "#fb7185"
typography:
  headline:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0em"
  micro:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.625rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.05em"
  mono:
    fontFamily: "'JetBrains Mono', 'Cascadia Mono', Consolas, ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.6875rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.04em"
rounded:
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "10px"
  lg: "12px"
  xl: "16px"
  2xl: "20px"
components:
  button-primary:
    backgroundColor: "{colors.electric-iris}"
    textColor: "{colors.theater-black}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
  button-control:
    backgroundColor: "{colors.control-tint}"
    textColor: "{colors.ghost-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "6px 10px"
  button-control-hover:
    backgroundColor: "rgba(129, 140, 248, 0.18)"
    textColor: "{colors.ghost-ink}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.slate-mist}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "4px 6px"
  nav-tab-active:
    backgroundColor: "{colors.electric-iris}"
    textColor: "{colors.theater-black}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "6px 10px"
  card-section:
    backgroundColor: "{colors.frosted-graphite}"
    textColor: "{colors.ghost-ink}"
    rounded: "{rounded.lg}"
    padding: "12px"
  card-well:
    backgroundColor: "rgba(15, 17, 23, 0.65)"
    textColor: "{colors.ghost-ink}"
    rounded: "{rounded.lg}"
    padding: "12px"
  input-field:
    backgroundColor: "rgba(15, 17, 23, 0.85)"
    textColor: "{colors.ghost-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "6px 10px"
  toggle-switch:
    backgroundColor: "{colors.track-slate}"
    rounded: "{rounded.full}"
    width: "36px"
    height: "20px"
    padding: "2px"
  word-popup:
    backgroundColor: "rgba(15, 17, 23, 0.96)"
    textColor: "{colors.ghost-ink}"
    rounded: "{rounded.xl}"
    width: "380px"
    padding: "14px"
  subtitle-hud:
    backgroundColor: "rgba(15, 17, 23, 0.72)"
    textColor: "{colors.ghost-ink}"
    rounded: "{rounded.lg}"
    padding: "10px 18px"
---

# Design System: LangAI UI

## Overview

**Creative North Star: "The Cinema Study Booth"**

LangAI UI pairs low-glare screening-room glass with a calm, focused study desk. Surfaces recede over moving video so subtitles and word lookups never interrupt playback, then settle into a dense, keyboard-drivable workspace inside the browser popup, detached window, or fullscreen trainer.

The system is strictly dark (`color-scheme: dark`), built from quiet cinema planes, `1px` hairlines, and minimal HUD restraint. It explicitly rejects bright white chrome that glares against video, gamified cartoon clutter (mascots, confetti, arcade badges), opaque blocking modals over playback, and decorative rainbow accents. One theme accent leads focus; semantic hues appear strictly for vocabulary mastery tiers and FSRS recall outcomes.

**Key Characteristics:**
- Quiet cinema planes built on frosted dark glass (`backdrop-filter: blur(6px–12px)`) and `1px` hairlines
- Single-source `--ytai-*` tokens (`src/styles/themes.css`) driving 6 dark themes led by Midnight Glass
- Strict semantic color discipline: one focus accent, three mastery hues (Coral, Cyan, Sage), four FSRS grades
- Compact density for Chrome's `800x600` popup cap with `popupScale` scaling and hover-marquee text protection

## Colors

Dark-only palette anchored by **Midnight Glass** (`[data-theme='midnight-glass']`) plus five dark siblings (`cinema-transparent`, `nordic-frost`, `warm-espresso`, `emerald-noir`, `oled-pure`). Canvas channels **Theater Black** (`--ytai-bg-rgb: 15, 17, 23`) compose opaque roots and recessed translucent wells (`rgba(var(--ytai-bg-rgb), 0.55–0.96)`).

### Primary
- **Electric Iris** (`#818cf8`, `--ytai-accent`): Primary buttons, active tabs, focus borders, sliders, selected tokens, primary translations.
- **Theater Black** (`#0f1117`, `--ytai-accent-fg` / `--ytai-bg-rgb: 15, 17, 23`): High-contrast dark ink on Electric Iris accent fills (`6.33:1` WCAG AA) and root canvas / recessed translucent wells.

### Secondary
- **Mastery Coral** (`#fb923c`, `--ytai-vocab-lvl-1`): Level 1 saved-word `2px` underline and `16%` tint.
- **Mastery Cyan** (`#38bdf8`, `--ytai-vocab-lvl-2` / `--ytai-trainer-synonym`): Level 2 highlight (`13%` tint), synonyms, Easy FSRS grade.
- **Mastery Sage** (`#34d399`, `--ytai-vocab-lvl-3` / `--ytai-trainer-correct`): Level 3 highlight (`10%` tint), exact-recall banner, Good FSRS grade.
- **Feedback Amber** (`#fbbf24`, `--ytai-trainer-warn`): Close-typo banner and Hard FSRS grade.
- **Feedback Rose** (`#fb7185`, `--ytai-trainer-error`): Wrong-answer banner, typo underlines, errors, Again FSRS grade.

### Neutral
- **Frosted Graphite** (`rgba(30, 41, 59, 0.78)`, `--ytai-surface`): Cards, nav tracks, settings panels.
- **Control Tint** (`rgba(255, 255, 255, 0.07)`, `--ytai-control-bg`): Secondary controls and subtle badges.
- **Track Slate** (`rgba(148, 163, 184, 0.3)`, `--ytai-control-track`): `ToggleSwitch` and `.ytai-range` resting tracks.
- **Ghost Ink** (`#f8fafc`, `--ytai-text-primary`): Primary headings, body, cloze sentences, subtitles.
- **Slate Mist** (`#94a3b8`, `--ytai-text-secondary` / `--ytai-text-muted`): Secondary copy, inactive tabs, placeholders (`70%` opacity).
- **Hairline Veil** (`rgba(255, 255, 255, 0.14)`, `--ytai-border`): Universal `1px` border, divider, and scrollbar thumb.

### Named Rules
**The One-Accent Focus Rule.** Only `--ytai-accent` marks active navigation, primary actions, and focus states per theme; never introduce competing hues. Audit test: confirm interactive chrome uses `--ytai-accent` rather than hardcoded Tailwind indigo/violet utilities.

**The Cinema-Safe Darkness Rule.** Every theme preserves `color-scheme: dark` with low-glare backgrounds (`bgRgb` luminance below 20%). Audit test: verify `src/styles/themes.css` contains no light-mode canvas.

**The Semantic Mastery Coding Rule.** Coral, Cyan, Sage, Amber, and Rose appear strictly on vocabulary mastery marks, outcome banners, and FSRS grade controls—never decorative chrome.

## Typography

**UI Sans / Monospace / Subtitle Fonts:** Chrome and popovers use `Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`. Timers, language codes, status pills, and typo diffs use `'JetBrains Mono', 'Cascadia Mono', Consolas, ui-monospace, SFMono-Regular, monospace`. Live subtitles choose from eight curated stacks (`FONT_FAMILY_OPTIONS` in `src/styles/themes.ts`) backed by dark strokes and shadows.

### Hierarchy
- **Headline** (`700`, `1.125rem` / `18px`, `1.35`, `-0.01em`): Inspected `WordPopup` and revealed card headwords.
- **Title** (`700`, `0.875rem` / `14px`, `1.35`, `-0.01em`): Header title, primary translations, cloze sentences (`400`, `1.6`).
- **Body** (`400`–`600`, `0.75rem` / `12px`, `1.5`): Tabs, settings rows, buttons, inputs, context quotes, AI notes.
- **Label** (`500`–`600`, `0.6875rem` / `11px`, `1.3`): Counters, utility buttons, alternative chips, mastery bars.
- **Micro** (`600`–`700`, `0.625rem` / `10px`, `1.2`, `0.05em` uppercase): Settings mini-tabs, section kickers, POS tags, due badges.
- **Mono** (`700`, `0.6875rem` / `11px`, `1.2`, `0.04em`): Language badges (`EN`, `SV`, `UK`), countdown pills, typo diffs.

### Named Rules
**The Video-Over-Chrome Legibility Rule.** Subtitles stay readable even at `0%` backdrop opacity via `paint-order: stroke fill`, `--ytai-text-stroke` (`1.4px–2.2px #000000`), and multi-directional `#000` `--ytai-text-shadow`.

**The Hover-Marquee Overflow Rule.** Clipped labels (especially longer `uk` strings) wrap in `.ytai-marquee-wrap` with an edge fade and slow hover/focus pan (disabled under `prefers-reduced-motion: reduce`).

## Layout

- **Popup & Windows:** Action popup sizes `420px–760px` × `540px–600px` (`html` rem = `16px * popupScale`), staying under Chrome MV3's `800x600` limit with `12px` padding, sticky header/nav (`10px` gaps), and one `flex-1 overflow-y-auto` pane. Detached windows fill `100%` height (`460px–640px` × `740px–960px`); fullscreen centers inside `max-w-3xl` (`768px`, `20px` padding).
- **HUD & WordPopup:** `SubtitleOverlay` anchors above player controls (`bottomOffset: 48px`) or user-dragged coordinates with optional fixed-box resizing. `WordPopup` spans `380px` (`420px` at `>= 640px`, max `calc(100% - 24px)`) with pinned header, scrollable middle stack (`8px` gap), and pinned footer.
- **Spacing Rhythm:** Tight `4px` grid (`4px / 8px / 10px / 12px / 16px / 20px`).

## Elevation & Depth

Layered frosted planes replace heavy skeuomorphic shadows: recessed Theater Black wells (`rgba(var(--ytai-bg-rgb), 0.55–0.72)`) sit inside Frosted Graphite cards (`--ytai-surface`) with `1px` `--ytai-border` hairlines and `backdrop-filter: blur(6px–12px)`. Deep shadows ground only floating video overlays and fullscreen frames.

**Shadow Vocabulary:**
- **Floating Overlay** (`0 25px 50px -12px rgba(0, 0, 0, 0.25)`): `SubtitleOverlay` (none when `bgAlpha <= 0`), `WordPopup`, fullscreen shell.
- **Brand Mark Halo** (`0 4px 14px rgba(var(--ytai-accent-rgb), 0.35)`): `32x32` header emblem.
- **Auto-Pause Glow** (`0 0 10px rgba(var(--ytai-accent-rgb), 0.38)`): Active countdown pill in `SubtitleOverlay`.
- **Slider Thumb** (`0 1px 4px rgba(0, 0, 0, 0.45)`): `.ytai-range` thumbs.
- **Control Lift** (`0 1px 2px 0 rgba(0, 0, 0, 0.05)`): Active nav pills and `ToggleSwitch` knobs.

### Named Rules
**The Quiet Glass Plane Rule.** Use translucent tonal stepping (`bg-rgb` wells inside `surface` cards) and `1px` hairlines for hierarchy; reserve `shadow-2xl` strictly for overlays over video or fullscreen frames, and never add decorative glows to cards or buttons.

## Shapes

- **Micro (`4px`):** Subtitle word tokens, POS tags, HUD drag/lock micro-buttons.
- **Chips (`6px`):** Alternative translations, synonym chips, language badges, timestamp links.
- **Nested (`8px`):** Active tab pills, icon buttons, pronunciation triggers.
- **Standard (`12px`):** Buttons, inputs, selects, settings cards, recessed wells, nav tracks.
- **Floating (`16px`):** `WordPopup`, `FlashcardTrainer` cards, empty states, fullscreen shell.
- **Full Pills (`9999px`):** `ToggleSwitch`, `.ytai-range` tracks/thumbs, due badges, countdown pills.
- **Borders:** `1px solid var(--ytai-border)`; saved subtitle tokens use a `2px solid` bottom underline only.

## Components

### Primary Accent Button
Single high-priority action per panel (`12px` radius, `8px 16px`, `--ytai-accent` fill, `--ytai-accent-fg` ink). Hover softens to `90%` opacity; disabled sits at `50%`.

### Control & Ghost Buttons
`.ytai-control-btn` (`12px`, `6px 10px`) uses `--ytai-control-bg` and tints `rgba(var(--ytai-accent-rgb), 0.18)` on hover. `.ytai-ghost-btn` (`8px`, `4px–6px`) rests transparent in `--ytai-text-muted` and fills `rgba(var(--ytai-accent-rgb), 0.15)` with Ghost Ink on hover.

### Segmented Navigation & Settings Mini-Tab Bar
Frosted Graphite tracks (`12px`, `1px` border, `4px` padding) with `8px` `MarqueeText` buttons. Main 3-tab bar uses solid `--ytai-accent` + `--ytai-accent-fg` (`shadow-sm`); Settings 6-tab bar uses `rgba(var(--ytai-accent-rgb), 0.2)` with `--ytai-accent` bold ink.

### Frosted Section & Nested Well Cards
`sectionCardStyle` (`12px–16px`, `--ytai-surface`, `1px` border, `12px–16px` padding) houses recessed `innerCardStyle` wells (`12px`, `rgba(var(--ytai-bg-rgb), 0.55–0.72)`, `10px–12px` padding) for context quotes and cloze prompts.

### Theme-Aware Inputs & Range Sliders
`.ytai-input` (`12px`, `6px 10px`, `rgba(var(--ytai-bg-rgb), 0.85)`, `1px` border) shifts border to `--ytai-accent` on focus. `.ytai-range` pairs a `6px` `--ytai-control-track` pill with a `14px` `--ytai-accent` thumb (`2px` canvas border, `1.12x` hover scale).

### Toggle Switch
Compact `36px × 20px` pill (`2px` padding, `1px` border) with a `14px` knob (`150ms` slide): `--ytai-control-track` + Ghost Ink when off, `--ytai-accent` + `--ytai-accent-fg` when on, `50%` opacity when disabled.

### Signature: Dual Subtitle HUD & Mastery Word Tokens
Shadow DOM plane (`SubtitleOverlay`) in `rgba(var(--ytai-bg-rgb), bgAlpha)` with `backdrop-filter: blur(12px)` and `shadow-2xl` (borderless/shadowless at `bgAlpha === 0`). Tokens (`4px`) tint `0.35` on hover, `0.75` when selected, and show `2px` bottom underlines + `10%–16%` tint for mastery Levels 1–3 (Coral, Cyan, Sage). Active-listening blur (`6px`, `150ms ease`) clears on hover or `Alt`.

### Signature: Floating Word Inspector (`WordPopup`)
Dismissible `380px` (`420px` at `>= 640px`) dark glass popover (`16px`, `rgba(var(--ytai-bg-rgb), 0.96)`, `blur(16px)`, `shadow-2xl`, `12px–14px` padding) with pinned headword/TTS/close header, scrollable translation + chips + recessed context well + AI breakdown, and pinned Save footer.

### Signature: FSRS Cloze Card & 4-Grade Rating Bar
`16px` Frosted Graphite card (`FlashcardTrainer`) pairing optional `320x180` WebP frame headers and timestamp links with a recessed cloze well and progressive recall stages. `AnswerRevealPanel` renders a semantic outcome banner over four FSRS rating buttons (`Again` Rose, `Hard` Amber, `Good` Sage, `Easy` Cyan) at `15%` fill, `30%` border, and `25%` hover.

## Do's and Don'ts

### Do:
- **Do** use `--ytai-*` custom properties from `src/styles/themes.css` across all backgrounds, surfaces, borders, text, and accents so all six dark themes stay synchronized.
- **Do** step hierarchy with recessed `rgba(var(--ytai-bg-rgb), 0.55–0.72)` wells inside `--ytai-surface` cards and `1px` `--ytai-border` hairlines instead of heavy drop shadows.
- **Do** wrap constrained button, tab, and header labels in `MarqueeText` so longer `uk` translations stay readable inside the popup.
- **Do** preserve `--ytai-text-stroke` and multi-directional `#000` `--ytai-text-shadow` on live subtitle text across all backdrop opacities.
- **Do** honor `prefers-reduced-motion: reduce` and keep HUD transitions crisp (`120ms–200ms`).
- **Do** reserve `--ytai-vocab-lvl-1..3` and `--ytai-trainer-*` colors strictly for vocabulary mastery states and FSRS outcomes.

### Don't:
- **Don't** introduce bright white backgrounds, light-mode chrome, or high-glare panels over dark video playback.
- **Don't** add gamified clutter (mascots, confetti, streak badges, or arcade visual effects) to the trainer or HUD.
- **Don't** block the video player with opaque modals; keep overlays translucent, compact, and dismissible via `Esc` or outside click.
- **Don't** hardcode raw Tailwind palette colors where a `--ytai-*` token exists, or hardcode user-facing copy outside `src/i18n/translations.ts`.
- **Don't** exceed Chrome MV3's `800x600` popup ceiling or introduce unscaled fixed widths that overflow at higher `popupScale` values.
