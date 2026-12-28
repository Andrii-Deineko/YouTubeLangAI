// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, migrateCardContexts, type VocabularyCard } from '@langai/contracts';
import { createInitialFsrsState } from '@langai/storage';
import { BrandMark } from '../popup/BrandMark';
import { FlashcardTrainer } from '../popup/FlashcardTrainer';
import { VocabularyList } from '../popup/VocabularyList';
import { CloudAccountTab } from '../popup/settings/CloudAccountTab';
import { Level1McqStage } from '../popup/trainer/Level1McqStage';
import { formatTimestamp } from '../utils/export';

function makeCard(overrides: Partial<VocabularyCard> = {}): VocabularyCard {
  return migrateCardContexts({
    id: 'card-w2-1',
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
    videoId: 'vid-w2',
    videoTitle: 'Long Lecture',
    timestampSec: 3847,
    source: 'youtube',
    sourceLabel: 'YouTube',
    sourceUrl: 'https://www.youtube.com/watch?v=vid-w2&t=3847s',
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

describe('Impeccable Wave 2 — minimal logo, export dropdown, clarity, typeset & onboard', () => {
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

  it('formatTimestamp formats seconds into m:ss and h:mm:ss cleanly', () => {
    expect(formatTimestamp(0)).toBe('0:00');
    expect(formatTimestamp(42)).toBe('0:42');
    expect(formatTimestamp(125)).toBe('2:05');
    expect(formatTimestamp(3847)).toBe('1:04:07');
    expect(formatTimestamp(-5)).toBe('0:00');
    expect(formatTimestamp(Number.NaN)).toBe('0:00');
  });

  it('BrandMark renders Swiss Dual Monolith SVG without gradients, text, or glow filters', async () => {
    await act(async () => {
      root?.render(<BrandMark />);
    });

    const svg = hostEl.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute('viewBox')).toBe('0 0 64 64');
    expect(svg?.querySelector('linearGradient')).toBeNull();
    expect(svg?.querySelector('filter')).toBeNull();
    expect(svg?.querySelector('text')).toBeNull();
    expect(svg?.querySelectorAll('rect').length).toBe(1);
    expect(svg?.querySelector('rect')?.getAttribute('fill')).toBe('#edeae2');
    expect(svg?.querySelectorAll('polygon').length).toBe(3);
  });

  it('VocabularyList shows compact Export ▾ dropdown, formatted timestamps, and >=28px row buttons', async () => {
    const card = makeCard();

    await act(async () => {
      root?.render(
        <VocabularyList
          cards={[card]}
          settings={{ ...DEFAULT_SETTINGS, uiLanguage: 'en' }}
          onDeleteCard={async () => undefined}
        />
      );
    });

    expect(hostEl.textContent).toContain('1:04:07');
    expect(hostEl.textContent).not.toContain('3847s');

    const deleteBtn = hostEl.querySelector<HTMLButtonElement>('button[aria-label="Delete card"]');
    expect(deleteBtn?.className).toContain('h-7');
    expect(deleteBtn?.className).toContain('w-7');

    const exportBtn = hostEl.querySelector<HTMLButtonElement>(
      'button[aria-label="Export vocabulary"]'
    );
    expect(exportBtn).toBeTruthy();
    expect(hostEl.querySelector('[role="menu"]')).toBeNull();

    await act(async () => {
      exportBtn?.click();
    });

    const menu = hostEl.querySelector('[role="menu"]');
    expect(menu).toBeTruthy();
    expect(menu?.textContent).toContain('AnkiConnect');
    expect(menu?.textContent).toContain('CSV');
    expect(menu?.textContent).toContain('Telegram');
  });

  it('FlashcardTrainer renders 3-step quick-start card when vocabulary is empty', async () => {
    const onOpenSettings = vi.fn();

    await act(async () => {
      root?.render(
        <FlashcardTrainer
          cards={[]}
          settings={{ ...DEFAULT_SETTINGS, uiLanguage: 'en' }}
          uiLanguage="en"
          onOpenSettings={onOpenSettings}
        />
      );
    });

    expect(hostEl.querySelectorAll('ol li').length).toBe(3);
    const settingsBtn = Array.from(hostEl.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Set languages')
    );
    expect(settingsBtn).toBeTruthy();

    await act(async () => {
      settingsBtn?.click();
    });
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('FlashcardTrainer shows empty-language state with Switch to Mix and toggles ? help popover', async () => {
    const enCard = makeCard({ sourceLang: 'en' });

    await act(async () => {
      root?.render(
        <FlashcardTrainer
          cards={[enCard]}
          settings={{
            ...DEFAULT_SETTINGS,
            uiLanguage: 'en',
            learningLangs: ['en', 'sv'],
            activeTrainerLang: 'sv'
          }}
          uiLanguage="en"
        />
      );
    });

    expect(hostEl.textContent).not.toContain('All caught up!');
    expect(hostEl.textContent).toContain('No cards in');
    expect(hostEl.textContent).toContain('Switch to Mix');

    // Open ? help popover
    const helpBtn = hostEl.querySelector<HTMLButtonElement>('button[aria-label="Trainer guide"]');
    expect(helpBtn).toBeTruthy();
    await act(async () => {
      helpBtn?.click();
    });
    expect(hostEl.textContent).toContain('Keyboard shortcuts');
    expect(hostEl.textContent).toContain('L1 · Recognition');

    // Switch back to Mix -> active card renders with formatted timestamp 1:04:07
    const switchBtn = Array.from(hostEl.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Switch to Mix')
    );
    await act(async () => {
      switchBtn?.click();
    });
    expect(hostEl.textContent).toContain('1:04:07');
  });

  it('Level1McqStage adds tooltips and 2-line wrapping on option labels', async () => {
    const card = makeCard({
      word: 'extraordinarily-long-expression'
    });
    const otherCards = [
      card,
      makeCard({ id: 'c2', word: 'second-option', normalizedLemma: 'second-option' }),
      makeCard({ id: 'c3', word: 'third-option', normalizedLemma: 'third-option' }),
      makeCard({ id: 'c4', word: 'fourth-option', normalizedLemma: 'fourth-option' })
    ];

    await act(async () => {
      root?.render(
        <Level1McqStage
          card={card}
          allCards={otherCards}
          roundSeed="seed-1"
          onSelect={() => undefined}
        />
      );
    });

    const buttons = Array.from(hostEl.querySelectorAll<HTMLButtonElement>('button'));
    expect(buttons.length).toBeGreaterThan(0);
    for (const btn of buttons) {
      expect(btn.title.length).toBeGreaterThan(0);
      expect(btn.querySelector('span')?.className).toContain('line-clamp-2');
    }
  });

  it('CloudAccountTab collapses self-hosted URL inputs inside a closed <details> disclosure', async () => {
    await act(async () => {
      root?.render(
        <CloudAccountTab
          settings={{ ...DEFAULT_SETTINGS, uiLanguage: 'en' }}
          onUpdateSettings={async () => undefined}
        />
      );
    });

    const details = hostEl.querySelector('details');
    expect(details).toBeTruthy();
    expect(details?.open).toBe(false);
    expect(details?.textContent).toContain('Self-hosted server (Advanced)');
  });
});
