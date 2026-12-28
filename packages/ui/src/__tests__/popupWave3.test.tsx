// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, migrateCardContexts, type VocabularyCard } from '@langai/contracts';
import { State, createInitialFsrsState } from '@langai/storage';
import { getLocalizedCardStateLabel, getUiStrings, pluralizeUk } from '../i18n/translations';
import { FlashcardTrainer } from '../popup/FlashcardTrainer';
import { QuickWordCard } from '../popup/QuickWordCard';
import { SegmentedTabs } from '../popup/SegmentedTabs';
import { VocabularyList } from '../popup/VocabularyList';
import { HotkeysTab } from '../popup/settings/HotkeysTab';
import { ClozeSentence, buildClozeRegex } from '../popup/trainer/ClozeSentence';

function makeCard(overrides: Partial<VocabularyCard> = {}): VocabularyCard {
  return migrateCardContexts({
    id: 'card-w3-1',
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
    videoId: 'vid-w3',
    videoTitle: 'Demo Video',
    timestampSec: 95,
    source: 'youtube',
    sourceLabel: 'YouTube',
    sourceUrl: 'https://www.youtube.com/watch?v=vid-w3&t=95s',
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

describe('Impeccable Wave 3 — Smoked-Glass Field Notebook, harden, audit & polish', () => {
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
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('pluralizeUk and uk i18n strings handle 3-form Ukrainian pluralization and remove surzhyk', () => {
    expect(pluralizeUk(1, 'слово', 'слова', 'слів')).toBe('слово');
    expect(pluralizeUk(2, 'слово', 'слова', 'слів')).toBe('слова');
    expect(pluralizeUk(4, 'слово', 'слова', 'слів')).toBe('слова');
    expect(pluralizeUk(5, 'слово', 'слова', 'слів')).toBe('слів');
    expect(pluralizeUk(11, 'слово', 'слова', 'слів')).toBe('слів');
    expect(pluralizeUk(12, 'слово', 'слова', 'слів')).toBe('слів');
    expect(pluralizeUk(21, 'слово', 'слова', 'слів')).toBe('слово');
    expect(pluralizeUk(23, 'слово', 'слова', 'слів')).toBe('слова');

    const uk = getUiStrings('uk');
    expect(uk.wordsDue(1, 1)).toBe('1 слово · 1 на повторення');
    expect(uk.wordsDue(3, 2)).toBe('3 слова · 2 на повторення');
    expect(uk.wordsDue(5, 0)).toBe('5 слів · 0 на повторення');
    expect(uk.modeStealth).toBe('Прихований');
    expect(uk.trainerTypoFeedback).toContain('одрук');
    expect(uk.trainerTypoFeedback).not.toContain('опечатка');
    expect(uk.trainerTypoFeedback).not.toContain('вірно');

    expect(getLocalizedCardStateLabel(State.New, 'uk')).toBe('Нове');
    expect(getLocalizedCardStateLabel(State.Learning, 'uk')).toBe('Вивчається');
    expect(getLocalizedCardStateLabel(State.Review, 'uk')).toBe('Повторення');
    expect(getLocalizedCardStateLabel(State.Relearning, 'uk')).toBe('Повторне вивчення');
  });

  it('ClozeSentence uses Unicode word-boundary matching for Cyrillic and diacritics', async () => {
    // Cyrillic: "сон" must NOT match inside "сонце", only standalone "сон"
    const cyrRegex = buildClozeRegex('сон');
    expect('Сонце світить, але сон минув.'.split(cyrRegex)).toEqual([
      'Сонце світить, але ',
      'сон',
      ' минув.'
    ]);

    // Swedish diacritics: "år" must NOT match inside "dårlig"
    const svRegex = buildClozeRegex('år');
    expect('En dårlig dag detta år.'.split(svRegex)).toEqual([
      'En dårlig dag detta ',
      'år',
      '.'
    ]);

    await act(async () => {
      root?.render(
        <ClozeSentence
          sentence="Сонце світить, але сон минув."
          targetWord="сон"
          revealed={false}
          emptySentenceText="No sentence"
        />
      );
    });

    expect(hostEl.textContent).toContain('Сонце світить, але');
    expect(hostEl.textContent).toContain('[ ... ]');
    expect(hostEl.textContent).not.toContain('[ ... ]це');
  });

  it('SegmentedTabs exposes WAI-ARIA tablist roles and supports ArrowRight / ArrowLeft / Home / End', async () => {
    const onChange = vi.fn();

    await act(async () => {
      root?.render(
        <SegmentedTabs
          ariaLabel="Demo tabs"
          value="a"
          onChange={onChange}
          items={[
            { id: 'a', label: 'Alpha' },
            { id: 'b', label: 'Beta' },
            { id: 'c', label: 'Gamma' }
          ]}
        />
      );
    });

    const tablist = hostEl.querySelector('[role="tablist"]');
    expect(tablist).toBeTruthy();
    const tabs = Array.from(hostEl.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    expect(tabs.length).toBe(3);
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');
    expect(tabs[0]?.tabIndex).toBe(0);
    expect(tabs[1]?.tabIndex).toBe(-1);

    await act(async () => {
      tabs[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith('b');

    await act(async () => {
      tabs[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith('c');
  });

  it('QuickWordCard hides localhost:4173 full-lexicon link in guest mode and shows it when signed in', async () => {
    const card = makeCard();

    await act(async () => {
      root?.render(
        <QuickWordCard
          card={card}
          uiLanguage="en"
          portalUrl="http://localhost:4173"
          isSignedIn={false}
          onClose={() => undefined}
        />
      );
    });

    expect(hostEl.querySelector('a[href*="localhost:4173"]')).toBeNull();
    expect(hostEl.textContent).not.toContain('Open full lexicon entry');

    await act(async () => {
      root?.render(
        <QuickWordCard
          card={card}
          uiLanguage="en"
          portalUrl="http://localhost:4173"
          isSignedIn={true}
          onClose={() => undefined}
        />
      );
    });

    const link = hostEl.querySelector('a[href*="/words/"]');
    expect(link).toBeTruthy();
  });

  it('FlashcardTrainer supports Reveal in Level 3 and 1-step Undo after grading', async () => {
    const card1 = makeCard({
      id: 'c1',
      word: 'resilient',
      fsrsState: {
        ...createInitialFsrsState(),
        reps: 5,
        difficulty: 5,
        stability: 12,
        state: State.Review,
        due: new Date(Date.now() - 60_000).toISOString()
      }
    });
    const updatedCards: VocabularyCard[] = [];
    const onUpdateCard = vi.fn(async (next: VocabularyCard) => {
      updatedCards.push(next);
    });

    await act(async () => {
      root?.render(
        <FlashcardTrainer
          cards={[card1]}
          settings={{ ...DEFAULT_SETTINGS, uiLanguage: 'en' }}
          uiLanguage="en"
          onUpdateCard={onUpdateCard}
        />
      );
    });

    // Level 3 active -> click Reveal button
    const revealBtn = hostEl.querySelector<HTMLButtonElement>('button[aria-label="Reveal"]');
    expect(revealBtn).toBeTruthy();

    await act(async () => {
      revealBtn?.click();
    });

    // Answer panel revealed -> grade Again
    const againBtn = hostEl.querySelector<HTMLButtonElement>('button.ytai-rating-again');
    expect(againBtn).toBeTruthy();

    await act(async () => {
      againBtn?.click();
    });

    expect(onUpdateCard).toHaveBeenCalledTimes(1);
    const undoBtn = hostEl.querySelector<HTMLButtonElement>('button[aria-label="Undo"]');
    expect(undoBtn).toBeTruthy();

    await act(async () => {
      undoBtn?.click();
    });

    expect(onUpdateCard).toHaveBeenCalledTimes(2);
    expect(updatedCards[1]?.fsrsState.reps).toBe(card1.fsrsState.reps);
  });

  it('VocabularyList supports search clear, Reset filters, A-Z sorting, inline accordion, and TTS button', async () => {
    const cardB = makeCard({
      id: 'b',
      word: 'zephyr',
      createdAt: '2026-01-02T00:00:00.000Z'
    });
    const cardA = makeCard({
      id: 'a',
      word: 'aurora',
      createdAt: '2026-01-01T00:00:00.000Z'
    });

    await act(async () => {
      root?.render(
        <VocabularyList
          cards={[cardB, cardA]}
          settings={{ ...DEFAULT_SETTINGS, uiLanguage: 'en' }}
          onDeleteCard={async () => undefined}
        />
      );
    });

    // Row TTS button exists
    expect(hostEl.querySelector('button[aria-label="Pronounce zephyr"]')).toBeTruthy();

    // Sort A-Z
    const sortSelect = hostEl.querySelector<HTMLSelectElement>('select[aria-label="Sort cards"]');
    expect(sortSelect).toBeTruthy();
    await act(async () => {
      if (sortSelect) {
        sortSelect.value = 'az';
        sortSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    const wordHeadings = Array.from(
      hostEl.querySelectorAll<HTMLButtonElement>('button[title="Quick Word Card"][aria-expanded]')
    )
      .map((b) => b.textContent?.trim())
      .filter((txt): txt is string => Boolean(txt));
    expect(wordHeadings[0]).toBe('aurora');

    // Type non-matching search -> Clear search button & Reset filters CTA appear
    const searchInput = hostEl.querySelector<HTMLInputElement>('input[type="text"]');
    expect(searchInput).toBeTruthy();
    const nativeInputSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value'
    )?.set;

    await act(async () => {
      nativeInputSetter?.call(searchInput, 'zzzz-missing');
      searchInput?.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(hostEl.querySelector('button[aria-label="Clear search"]')).toBeTruthy();
    const resetFiltersBtn = Array.from(hostEl.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Reset filters')
    );
    expect(resetFiltersBtn).toBeTruthy();

    await act(async () => {
      resetFiltersBtn?.click();
    });
    expect(hostEl.textContent).toContain('aurora');
  });

  it('HotkeysTab explicitly names the conflicting hotkey action and guards Reset with confirmation', async () => {
    const onUpdateSettings = vi.fn(async () => undefined);
    const conflictSettings = {
      ...DEFAULT_SETTINGS,
      uiLanguage: 'en' as const,
      keybindings: {
        ...DEFAULT_SETTINGS.keybindings,
        quickSaveCard: { code: 'KeyR' },
        repeatCue: { code: 'KeyR' }
      }
    };

    await act(async () => {
      root?.render(
        <HotkeysTab settings={conflictSettings} onUpdateSettings={onUpdateSettings} />
      );
    });

    expect(hostEl.textContent).toContain('Conflicts with:');

    // Clicking Reset first asks for Confirm instead of resetting immediately
    const resetBtn = Array.from(hostEl.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.trim() === 'Reset'
    );
    expect(resetBtn).toBeTruthy();

    await act(async () => {
      resetBtn?.click();
    });
    expect(onUpdateSettings).not.toHaveBeenCalled();

    const confirmBtn = Array.from(hostEl.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.trim() === 'Confirm'
    );
    expect(confirmBtn).toBeTruthy();

    await act(async () => {
      confirmBtn?.click();
    });
    expect(onUpdateSettings).toHaveBeenCalledTimes(1);
  });
});
