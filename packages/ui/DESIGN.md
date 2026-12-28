---
name: LangAI UI
description: Translucent smoked-glass field notebook surfaces with warm ivory ink and delicate mastery markers for in-video language immersion and FSRS recall.
colors:
  indigo-mist: "#a5b4fc"
  obsidian-ink: "#0e1118"
  smoked-slate: "rgba(28, 35, 48, 0.56)"
  control-tint: "rgba(255, 255, 255, 0.06)"
  track-slate: "rgba(148, 163, 184, 0.28)"
  warm-ivory: "#f7f5f0"
  silver-mist: "#a1acbd"
  hairline-veil: "rgba(255, 255, 255, 0.13)"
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
  xl: "14px"
  2xl: "20px"
components:
  button-primary:
    backgroundColor: "{colors.indigo-mist}"
    textColor: "{colors.obsidian-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
  button-control:
    backgroundColor: "{colors.control-tint}"
    textColor: "{colors.warm-ivory}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "6px 10px"
  button-control-hover:
    backgroundColor: "rgba(165, 180, 252, 0.18)"
    textColor: "{colors.warm-ivory}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.silver-mist}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "4px 6px"
  nav-tab-active:
    backgroundColor: "rgba(165, 180, 252, 0.22)"
    textColor: "{colors.warm-ivory}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "6px 10px"
  card-section:
    backgroundColor: "{colors.smoked-slate}"
    textColor: "{colors.warm-ivory}"
    rounded: "{rounded.xl}"
    padding: "14px"
  card-well:
    backgroundColor: "rgba(13, 16, 22, 0.52)"
    textColor: "{colors.warm-ivory}"
    rounded: "{rounded.lg}"
    padding: "12px"
  input-field:
    backgroundColor: "rgba(13, 16, 22, 0.62)"
    textColor: "{colors.warm-ivory}"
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
    backgroundColor: "rgba(13, 16, 22, 0.9)"
    textColor: "{colors.warm-ivory}"
    rounded: "{rounded.xl}"
    width: "380px"
    padding: "14px"
  subtitle-hud:
    backgroundColor: "rgba(13, 16, 22, 0.72)"
    textColor: "{colors.warm-ivory}"
    rounded: "{rounded.lg}"
    padding: "10px 18px"
---

# Design System: LangAI UI

## Overview

**Creative North Star: "The Smoked-Glass Field Notebook"**

LangAI UI pairs translucent smoked-glass panels (`backdrop-filter: blur(16px)`) with warm ivory ink, calm ambient depth, and delicate color-coded vocabulary mastery markers (`Coral` L1 / `Cyan` L2 / `Sage` L3). Surfaces recede over moving video so subtitles and word lookups never interrupt playback, then open into an airy, keyboard-accessible field notebook inside the browser popup, detached window, or fullscreen trainer.

The system is strictly dark (`color-scheme: dark`), anchored by a Swiss-style geometric **Dual Monolith** emblem (`#edeae2` warm bone rounded tile, two interlocked `#111111` slanted monoliths, and a centered `#d94e34` terracotta crossbar — zero gradients, stars, letters, or glow), flat divided setting sections (no nested "boxes in boxes"), and disciplined contrast (`>= 4.5:1` WCAG AA across all six dark themes). One theme accent leads focus; semantic hues appear strictly for vocabulary mastery tiers and FSRS recall outcomes.

**Key Characteristics:**
- Translucent smoked-glass planes (`backdrop-filter: blur(16px)`) over a calm ambient dark canvas (`#0d1016`, pure black in OLED)
- Single-source `--ytai-*` tokens (`src/styles/themes.css`) driving 6 dark themes led by Midnight Glass
- Delicate mastery coding (`Coral` L1 · `Cyan` L2 · `Sage` L3) on subtitle tokens, trainer stage pills, and vocabulary cards
- Flat section containers with `1px` `divide-y` hairlines instead of nested bordered rows
- Keyboard-first WAI-ARIA `SegmentedTabs`, visible `:focus-visible` rings, 6-second Undo soft-delete, and strict `en`/`uk` i18n parity

## Colors

Dark-only palette anchored by **Midnight Glass** (`[data-theme='midnight-glass']`) plus five dark siblings (`cinema-transparent`, `nordic-frost`, `warm-espresso`, `emerald-noir`, `oled-pure`). Canvas channels (`--ytai-bg-rgb: 13, 16, 22`) compose the subtle ambient `.ytai-smoked-canvas` root and recessed translucent wells (`rgba(var(--ytai-bg-rgb), 0.52–0.9)`).

### Primary
- **Indigo Mist** (`#a5b4fc`, `--ytai-accent`): Primary buttons, active tab highlights, focus rings, sliders, selected tokens, primary translations.
- **Obsidian Ink** (`#0e1118`, `--ytai-accent-fg` / `--ytai-bg-rgb: 13, 16, 22`): High-contrast dark ink on Indigo Mist fills (`> 9:1` WCAG AAA) and root canvas / recessed wells.

### Secondary
- **Mastery Coral** (`#fb923c`, `--ytai-vocab-lvl-1`): Level 1 saved-word underline, notebook dot, and subtle `32%` border tint.
- **Mastery Cyan** (`#38bdf8`, `--ytai-vocab-lvl-2` / `--ytai-trainer-synonym`): Level 2 highlight, notebook dot, synonym notices, Easy FSRS grade.
- **Mastery Sage** (`#34d399`, `--ytai-vocab-lvl-3` / `--ytai-trainer-correct`): Level 3 highlight, notebook dot, exact-recall banner, Good FSRS grade.
- **Feedback Amber** (`#fbbf24`, `--ytai-trainer-warn`): Close-typo banner, hotkey conflict warning, Hard FSRS grade.
- **Feedback Rose** (`#fb7185`, `--ytai-trainer-error`): Wrong-answer banner, typo underlines, errors, confirmation guards, Again FSRS grade.

### Neutral
- **Smoked Slate** (`rgba(28, 35, 48, 0.56)`, `--ytai-surface`): Frosted cards, nav tracks, settings panels.
- **Control Tint** (`rgba(255, 255, 255, 0.06)`, `--ytai-control-bg`): Secondary controls and subtle badges.
- **Track Slate** (`rgba(148, 163, 184, 0.28)`, `--ytai-control-track`): `ToggleSwitch` and `.ytai-range` resting tracks.
- **Warm Ivory** (`#f7f5f0`, `--ytai-text-primary`): Primary headings, body, cloze sentences, subtitles.
- **Silver Mist** (`#a1acbd`, `--ytai-text-secondary` / `--ytai-text-muted`): Secondary copy, inactive tabs, placeholders (`72%` opacity).
- **Hairline Veil** (`rgba(255, 255, 255, 0.13)`, `--ytai-border`): Universal `1px` border, divider, and scrollbar thumb.

### Named Rules
**The One-Accent Focus Rule.** Only `--ytai-accent` marks active navigation, primary actions, and focus states per theme; never introduce competing hues.

**The Cinema-Safe Darkness Rule.** Every theme preserves `color-scheme: dark` with low-glare backgrounds (`bgRgb` luminance below 20%).

**The Semantic Mastery Coding Rule.** Coral, Cyan, Sage, Amber, and Rose appear strictly on vocabulary mastery marks, outcome banners, and FSRS grade controls—never decorative chrome.

## Typography

**UI Sans / Monospace / Subtitle Fonts:** Chrome and popovers use `Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`. Timers, language codes, status pills, and typo diffs use `'JetBrains Mono', 'Cascadia Mono', Consolas, ui-monospace, SFMono-Regular, monospace`. Live subtitles choose from eight curated stacks (`FONT_FAMILY_OPTIONS` in `src/styles/themes.ts`) backed by dark strokes and shadows.

### Hierarchy
- **Headline** (`700`, `1.125rem` / `18px`, `1.35`, `-0.01em`): Inspected `WordPopup` and revealed card headwords.
- **Title** (`700`, `0.875rem` / `14px`, `1.35`, `-0.01em`): Header title, primary translations, cloze sentences (`400`, `1.6`).
- **Body** (`400`–`600`, `0.75rem` / `12px`, `1.5`): Tabs, settings rows, buttons, inputs, context quotes, AI notes.
- **Label** (`500`–`600`, `0.6875rem` / `11px`, `1.3`): Counters, utility buttons, alternative chips, mastery bars.
- **Micro** (`600`–`700`, `0.625rem` / `10px`, `1.2`, `0.05em` uppercase): Settings tabs, section kickers, POS tags, due badges (never below `10px`).
- **Mono** (`700`, `0.6875rem` / `11px`, `1.2`, `0.04em`): Language badges (`EN`, `SV`, `UK`), formatted timestamps (`m:ss` / `h:mm:ss`), countdown pills, typo diffs.

### Named Rules
**The Video-Over-Chrome Legibility Rule.** Subtitles stay readable even at `0%` backdrop opacity via `paint-order: stroke fill`, `--ytai-text-stroke` (`1.4px–2.2px #000000`), and multi-directional `#000` `--ytai-text-shadow`.

**The Hover-Marquee Overflow Rule.** Clipped labels (especially longer `uk` strings) wrap in `.ytai-marquee-wrap` with an edge fade and slow hover/focus pan (disabled under `prefers-reduced-motion: reduce`).

## Layout

- **Popup & Windows:** Action popup sizes `420px–760px` × `540px–600px` (`html` rem = `16px * popupScale`), staying under Chrome MV3's `800x600` limit with `12px` padding, sticky header/nav (`10px` gaps), and one `flex-1 overflow-y-auto` pane. Detached windows fill `100%` height (`460px–640px` × `740px–960px`); fullscreen centers inside `max-w-3xl` (`768px`, `20px` padding). Active `tab` and Settings `subtab` sync via `history.replaceState` in detached/fullscreen modes.
- **HUD & WordPopup:** `SubtitleOverlay` anchors above player controls (`bottomOffset: 48px`) or user-dragged coordinates with optional fixed-box resizing. `WordPopup` spans `380px` (`420px` at `>= 640px`, max `calc(100% - 24px)`).
- **Spacing Rhythm:** Airier `4px` grid (`4px / 8px / 10px / 12px / 14px / 20px`) with `>= 28px` (`h-7`) interactive hit targets.

## Elevation & Depth

Translucent smoked planes (`--ytai-surface` + `backdrop-filter: blur(16px)`) float gently over the ambient `.ytai-smoked-canvas` root, using `1px` `--ytai-border` hairlines and `divide-y` separators instead of nested card borders or heavy drop shadows.

**Shadow Vocabulary:**
- **Floating Overlay** (`0 25px 50px -12px rgba(0, 0, 0, 0.25)`): `SubtitleOverlay` (none when `bgAlpha <= 0`), `WordPopup`, popovers, fullscreen shell.
- **Auto-Pause Glow** (`0 0 10px rgba(var(--ytai-accent-rgb), 0.38)`): Active countdown pill in `SubtitleOverlay`.
- **Slider Thumb** (`0 1px 4px rgba(0, 0, 0, 0.45)`): `.ytai-range` thumbs.
- **Control Lift** (`0 1px 2px 0 rgba(0, 0, 0, 0.05)`): Active nav pills and `ToggleSwitch` knobs.

### Named Rules
**The Flat Smoked-Glass Plane Rule.** Use a single smoked section container with `divide-y` horizontal hairlines for grouped rows; never stack 3+ nested bordered cards, and never add decorative glows to the brand mark, cards, or buttons.

## Shapes

- **Micro (`4px`):** Subtitle word tokens, POS tags, HUD drag/lock micro-buttons.
- **Chips (`6px`):** Alternative translations, synonym chips, language badges, timestamp links.
- **Nested (`8px`):** Active tab pills, icon buttons (`>= 28x28px`), pronunciation triggers.
- **Standard (`12px`):** Buttons, inputs, selects, vocabulary cards, recessed wells, nav tracks.
- **Floating (`16px`):** `WordPopup`, `FlashcardTrainer` cards, settings sections, empty states, fullscreen shell.
- **Full Pills (`9999px`):** `ToggleSwitch`, `.ytai-range` tracks/thumbs, due badges, mastery dots, countdown pills.

## Components

### Brand Mark (Dual Monolith)
Swiss-style geometric **Dual Monolith** (`BrandMark.tsx`, `public/logo.svg` & `assets/logo.svg`, `viewBox="0 0 64 64"`) on a `14px`-radius warm bone (`#edeae2`) tile with two 180°-symmetric interlocked `#111111` angular brackets and a floating `#d94e34` terracotta crossbar suspended in the central negative space — zero gradients, zero stars, zero letters, zero glow.

### Accessible `SegmentedTabs`
Reusable WAI-ARIA tablist (`SegmentedTabs.tsx`) with `role="tablist"`, `role="tab"`, `aria-selected`, roving `tabIndex`, and `ArrowLeft` / `ArrowRight` / `Home` / `End` keyboard navigation across primary navigation, 4-tab Settings bar, and vocabulary status/source filters.

### Toggle Switch & Global Focus Rings
Compact `36px × 20px` `role="switch"` pill with `peer-focus-visible:ring-2` and global `:where(button, a, input, select, textarea, summary):focus-visible` outlines (`2px solid var(--ytai-accent)`).

### Smoked-Glass Vocabulary Row & Inline `QuickWordCard` Accordion
Each vocabulary card displays a mastery-coded dot and subtle border tint (`Coral` L1 / `Cyan` L2 / `Sage` L3), row-level TTS pronunciation, formatted `m:ss` / `h:mm:ss` timestamp, soft-delete with 6-second `Undo` toast, and an inline expanding `QuickWordCard` accordion (hiding dead `localhost` portal links in guest mode).

### Signature: Dual Subtitle HUD & Floating `WordPopup`
Shadow DOM smoked glass (`blur(16px)`) with 3-tier mastery tokens, instant word inspection, and bidirectional save controls.

### Signature: FSRS Cloze Card, `Reveal`, `Undo` & 4-Grade Rating Bar
Unicode word-boundary cloze matching (Cyrillic & diacritic safe), progressive L1/L2/L3 recall stages with `Reveal` (`Esc`/`Ctrl+Enter`), 1-step `Undo` (`Z`), and 4 semantic FSRS rating buttons highlighting the recommended grade with `[Enter]`.

## Do's and Don'ts

### Do:
- **Do** use `--ytai-*` custom properties from `src/styles/themes.css` across all backgrounds, surfaces, borders, text, and accents so all six dark themes stay synchronized.
- **Do** flatten grouped settings rows with `divide-y` inside a single smoked-glass `<section>` instead of nesting bordered cards inside cards.
- **Do** protect destructive actions with 6-second Undo toasts or inline 2-step confirmation guards, and debounce text inputs with unmount flush.
- **Do** wrap constrained labels in `MarqueeText` and maintain strict `en` / `uk` parity (including 3-form Ukrainian pluralization).
- **Do** reserve `--ytai-vocab-lvl-1..3` and `--ytai-trainer-*` colors strictly for vocabulary mastery states and FSRS outcomes.

### Don't:
- **Don't** introduce bright white backgrounds, light-mode chrome, or decorative glows/gradients on the brand mark or cards.
- **Don't** suppress `:focus-visible` outlines or omit `aria-label` / `htmlFor` bindings on controls.
- **Don't** hardcode raw Tailwind palette colors where a `--ytai-*` token exists, or hardcode user-facing copy outside `src/i18n/translations.ts`.
- **Don't** exceed Chrome MV3's `800x600` popup ceiling or introduce unscaled fixed widths that overflow at higher `popupScale` values.
