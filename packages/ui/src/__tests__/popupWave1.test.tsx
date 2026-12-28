// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  migrateCardContexts,
  type VocabularyCard
} from '@langai/contracts';
import { Rating, createInitialFsrsState, previewCardGrades } from '@langai/storage';
import { FlashcardTrainer } from '../popup/FlashcardTrainer';
import { SettingsPanel } from '../popup/SettingsPanel';
import { VocabularyList } from '../popup/VocabularyList';
import { PlayerTab } from '../popup/settings/PlayerTab';
import { AnswerRevealPanel } from '../popup/trainer/AnswerRevealPanel';
import { THEMES } from '../styles/themes';

function makeMockCard(overrides: Partial<VocabularyCard> = {}): VocabularyCard {
  return migrateCardContexts({
    id: 'card-1',
    word: 'persevere',
    lemma: 'persevere',
    normalizedLemma: 'persevere',
    surfaceForms: ['persevere'],
    synonyms: [],
    acceptedTranslations: ['наполягати'],
    translation: 'наполягати',
    aiExplanation: null,
    contextSentence: 'We must persevere through winter.',
    contextTranslation: 'Ми маємо витримати зиму.',
    videoId: 'vid-1',
    videoTitle: 'Demo Talk',
    timestampSec: 42,
    source: 'youtube',
    sourceLabel: 'YouTube',
    sourceUrl: 'https://www.youtube.com/watch?v=vid-1&t=42s',
    sourceLang: 'en',
    nativeLang: 'uk',
    fsrsState: {
      ...createInitialFsrsState(),
      due: new Date(Date.now() - 60_000).toISOString()
    },
    createdAt: new Date().toISOString(),
    ...overrides
  });
}

describe('Impeccable Wave 1 — PopupApp UI distill, adapt, bolder & colorize', () => {
  let hostEl: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    hostEl = document.createElement('div');
    document.body.appendChild(hostEl);
    root = createRoot(hostEl);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    hostEl.remove();
    vi.restoreAllMocks();
  });

  it('SettingsPanel consolidates into 4 job-oriented tabs with en/uk parity', async () => {
    await act(async () => {
      root?.render(
        <SettingsPanel
          settings={{ ...DEFAULT_SETTINGS, uiLanguage: 'en' }}
          onUpdateSettings={async () => undefined}
        />
      );
    });

    const tabButtons = Array.from(hostEl.querySelectorAll<HTMLButtonElement>('button')).slice(0, 4);
    expect(tabButtons.map((b) => b.title)).toEqual([
      'General',
      'Player',
      'Style & Keys',
      'AI & Sync'
    ]);

    // Switch to Style & Keys and confirm both Style and Hotkeys sections render
    await act(async () => {
      tabButtons[2]?.click();
    });
    expect(hostEl.textContent).toContain('Live Preview');
    expect(hostEl.textContent).toContain('Keyboard Shortcuts');

    // Switch to AI & Sync and confirm both LLM/Anki and Cloud sections render
    await act(async () => {
      tabButtons[3]?.click();
    });
    expect(hostEl.textContent).toContain('AnkiConnect');
    expect(hostEl.textContent).toContain('Cloud Account & Sync');
  });

  it('PlayerTab renders selected language chips + Add language picker and collapsed Advanced playback', async () => {
    const onUpdateSettings = vi.fn(async () => undefined);

    await act(async () => {
      root?.render(
        <PlayerTab
          settings={{
            ...DEFAULT_SETTINGS,
            uiLanguage: 'en',
            learningLangs: ['en', 'sv'],
            adaptivePauseEnabled: false,
            cueSlowdownEnabled: false
          }}
          onUpdateSettings={onUpdateSettings}
        />
      );
    });

    // Only selected chips + add select (not 14 flat language chip buttons)
    const addSelect = hostEl.querySelector<HTMLSelectElement>('select[aria-label="+ Add language"]');
    expect(addSelect).toBeTruthy();
    expect(hostEl.querySelector('button[aria-label="Remove English"]')).toBeTruthy();
    expect(hostEl.querySelector('button[aria-label="Remove Swedish (Svenska)"]')).toBeTruthy();

    // Advanced playback is collapsed by default
    expect(hostEl.textContent).toContain('Advanced playback');
    expect(hostEl.textContent).not.toContain('Adaptive Pause');
    expect(hostEl.textContent).not.toContain('Cue Slowdown');

    const advButton = Array.from(hostEl.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Advanced playback')
    );
    expect(advButton).toBeTruthy();

    await act(async () => {
      advButton?.click();
    });

    expect(hostEl.textContent).toContain('Adaptive Pause');
    expect(hostEl.textContent).toContain('Cue Slowdown');
  });

  it('AnswerRevealPanel renders only 4 FSRS rating buttons and marks recommended with [Enter]', async () => {
    const card = makeMockCard();
    const previews = previewCardGrades(card);
    const onGrade = vi.fn();

    await act(async () => {
      root?.render(
        <AnswerRevealPanel
          card={card}
          gradePreviews={previews}
          recommendedGrade={Rating.Good}
          outcome={{ kind: 'exact' }}
          submitting={false}
          uiLanguage="en"
          onGrade={onGrade}
        />
      );
    });

    expect(hostEl.textContent).not.toContain('Next (Enter)');
    expect(hostEl.textContent).toContain('[Enter]');

    const ratingButtons = hostEl.querySelectorAll('button.ytai-rating-again, button.ytai-rating-hard, button.ytai-rating-good, button.ytai-rating-easy');
    expect(ratingButtons.length).toBe(4);
  });

  it('FlashcardTrainer collapses filter controls behind a single popover trigger', async () => {
    const card = makeMockCard();

    await act(async () => {
      root?.render(
        <FlashcardTrainer
          cards={[card]}
          settings={{ ...DEFAULT_SETTINGS, uiLanguage: 'en' }}
          uiLanguage="en"
        />
      );
    });

    // Popover closed initially -> no select dropdowns mounted in header
    expect(hostEl.querySelectorAll('select').length).toBe(0);

    const filterBtn = hostEl.querySelector<HTMLButtonElement>('button[title="Filters"]');
    expect(filterBtn).toBeTruthy();

    await act(async () => {
      filterBtn?.click();
    });

    expect(hostEl.querySelectorAll('select').length).toBe(2);
    expect(hostEl.textContent).toContain('Deck language');
    expect(hostEl.textContent).toContain('Review mode');
  });

  it('VocabularyList keeps filtered/total counter always visible without hidden class', async () => {
    const card = makeMockCard();

    await act(async () => {
      root?.render(
        <VocabularyList
          cards={[card]}
          settings={{ ...DEFAULT_SETTINGS, uiLanguage: 'en' }}
          onDeleteCard={async () => undefined}
        />
      );
    });

    const counterSpan = Array.from(hostEl.querySelectorAll('span')).find(
      (s) => s.textContent?.trim() === '1/1'
    );
    expect(counterSpan).toBeTruthy();
    expect(counterSpan?.className).not.toContain('hidden');
  });

  it('Theme tokens enforce WCAG AA contrast and decouple Cinema Minimal subtitle yellow', () => {
    expect(THEMES['midnight-glass'].accent).toBe('#A5B4FC');
    expect(THEMES['midnight-glass'].accentFg).toBe('#0E1118');
    expect(THEMES['cinema-transparent'].textSecondary).toBe('#B8B2A6');
    expect(THEMES['cinema-transparent'].subtitleSecondary).toBe('#FDE047');
    expect(THEMES['nordic-frost'].accent).toBe('#88C0D0');
    expect(THEMES['emerald-noir'].accent).toBe('#34B388');
  });
});
