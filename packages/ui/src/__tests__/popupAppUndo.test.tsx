// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, migrateCardContexts, type VocabularyCard } from '@langai/contracts';

const mockGetSettings = vi.fn();
const mockGetVocabulary = vi.fn();
const mockDeleteVocabularyCard = vi.fn();

vi.mock('@langai/storage', async () => {
  const actual = await vi.importActual<typeof import('@langai/storage')>('@langai/storage');
  return {
    ...actual,
    getSettings: (...args: unknown[]) => mockGetSettings(...args),
    getVocabulary: (...args: unknown[]) => mockGetVocabulary(...args),
    deleteVocabularyCard: (...args: unknown[]) => mockDeleteVocabularyCard(...args),
    onSettingsChanged: () => () => undefined,
    onVocabularyChanged: () => () => undefined
  };
});

import { createInitialFsrsState } from '@langai/storage';
import { PopupApp } from '../popup/App';

function makeSampleCard(id = 'undo-card-1', word = 'ephemeral'): VocabularyCard {
  return migrateCardContexts({
    id,
    word,
    lemma: word,
    normalizedLemma: word,
    surfaceForms: [word],
    synonyms: [],
    acceptedTranslations: ['швидкоплинний'],
    translation: 'швидкоплинний',
    aiExplanation: null,
    contextSentence: 'Fame is ephemeral.',
    contextTranslation: 'Слава швидкоплинна.',
    videoId: 'v1',
    videoTitle: 'Essay',
    timestampSec: 12,
    source: 'youtube',
    sourceLabel: 'YouTube',
    sourceUrl: 'https://www.youtube.com/watch?v=v1&t=12s',
    sourceLang: 'en',
    nativeLang: 'uk',
    fsrsState: {
      ...createInitialFsrsState(),
      due: new Date(Date.now() - 60_000).toISOString()
    },
    createdAt: new Date().toISOString()
  });
}

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('PopupApp — Soft-delete 6s Undo toast (F1) & Storage Error Recovery (F7)', () => {
  let hostEl: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    hostEl = document.createElement('div');
    document.body.appendChild(hostEl);
    root = createRoot(hostEl);
    mockGetSettings.mockReset();
    mockGetVocabulary.mockReset();
    mockDeleteVocabularyCard.mockReset();
    mockDeleteVocabularyCard.mockResolvedValue(undefined);
    window.history.replaceState(null, '', '/?tab=vocabulary');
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

  it('soft-deletes a card with a 6s Undo toast and restores it when Undo is clicked', async () => {
    vi.useFakeTimers();
    const card = makeSampleCard();
    mockGetSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, uiLanguage: 'en' });
    mockGetVocabulary.mockResolvedValue([card]);

    await act(async () => {
      root?.render(<PopupApp />);
    });
    await flushMicrotasks();

    expect(hostEl.textContent).toContain('ephemeral');

    const deleteBtn = hostEl.querySelector<HTMLButtonElement>('button[aria-label="Delete card"]');
    expect(deleteBtn).toBeTruthy();

    await act(async () => {
      deleteBtn?.click();
    });

    // Card is hidden optimistically, Undo toast is shown, storage delete not yet committed
    expect(mockDeleteVocabularyCard).not.toHaveBeenCalled();
    expect(hostEl.textContent).toContain('Deleted “ephemeral”');

    const undoBtn = Array.from(hostEl.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Undo')
    );
    expect(undoBtn).toBeTruthy();

    await act(async () => {
      undoBtn?.click();
    });

    await act(async () => {
      vi.advanceTimersByTime(7000);
    });

    expect(mockDeleteVocabularyCard).not.toHaveBeenCalled();
    expect(hostEl.textContent).toContain('ephemeral');
  });

  it('commits deleteVocabularyCard after the 6s Undo window expires', async () => {
    vi.useFakeTimers();
    const card = makeSampleCard('undo-card-2', 'serendipity');
    mockGetSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, uiLanguage: 'en' });
    mockGetVocabulary.mockResolvedValue([card]);

    await act(async () => {
      root?.render(<PopupApp />);
    });
    await flushMicrotasks();

    const deleteBtn = hostEl.querySelector<HTMLButtonElement>('button[aria-label="Delete card"]');
    await act(async () => {
      deleteBtn?.click();
    });

    expect(mockDeleteVocabularyCard).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(6100);
    });
    await flushMicrotasks();

    expect(mockDeleteVocabularyCard).toHaveBeenCalledWith('undo-card-2');
  });

  it('renders a recovery alert with Retry button when initial storage load fails', async () => {
    mockGetSettings.mockRejectedValueOnce(new Error('IndexedDB locked'));
    mockGetVocabulary.mockResolvedValueOnce([]);

    await act(async () => {
      root?.render(<PopupApp />);
    });
    await flushMicrotasks();

    const alert = hostEl.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('IndexedDB locked');

    mockGetSettings.mockResolvedValueOnce({ ...DEFAULT_SETTINGS, uiLanguage: 'en' });
    mockGetVocabulary.mockResolvedValueOnce([makeSampleCard('recovered', 'lucid')]);

    const retryBtn = Array.from(hostEl.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Retry')
    );
    expect(retryBtn).toBeTruthy();

    await act(async () => {
      retryBtn?.click();
    });
    await flushMicrotasks();

    expect(hostEl.textContent).toContain('lucid');
  });
});
