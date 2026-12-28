// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  type LexiconEntry,
  type SubtitleCue
} from '@langai/contracts';
import { createVocabularyCard } from '@langai/storage';
import {
  PlatformServicesProvider,
  QuickWordCard,
  WordPopup,
  type PlatformServices,
  type WordPopupSaveParams,
  type WordSelectionPayload
} from '../entries/word-popup';
import { FlashcardTrainer } from '../entries/trainer';
import { THEMES } from '../styles/themes';
import {
  VocabularyList,
  buildEmailSuggestions,
  evaluatePasswordStrength,
  generateStrongPassword,
  isStrongPasswordAutoApproved
} from '../index';

async function flushAsyncEffects(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 15));
  });
}

describe('@langai/ui PlatformServicesProvider, WordPopup, QuickWordCard, and clean subpaths', () => {
  let hostEl: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal('chrome', undefined);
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
    vi.unstubAllGlobals();
  });

  it('renders WordPopup with universal containerEl & contextMeta via PlatformServicesProvider without chrome.runtime', async () => {
    const translateQuick = vi.fn<PlatformServices['translateQuick']>(async ({ text }) => {
      if (text === 'fönstret') {
        return {
          ok: true,
          data: {
            word: text,
            translation: 'вікно',
            alternatives: ['шибку'],
            sourceSynonyms: ['ruta'],
            partOfSpeech: 'noun',
            detectedLang: 'sv'
          }
        };
      }
      return {
        ok: true,
        data: {
          word: text,
          translation: 'Я дивлюся у вікно.',
          alternatives: [],
          detectedLang: 'sv'
        }
      };
    });

    const explainWithAi = vi.fn<PlatformServices['explainWithAi']>(async () => ({
      ok: true,
      data: {
        lemma: 'fönster',
        partOfSpeech: 'substantiv',
        contextualTranslation: 'вікно (означена форма)',
        literalTranslation: 'the window',
        grammarNote: 'ett-ord i bestämd form singular',
        nuanceExplanation: 'Уживається для фізичного вікна будинку.',
        synonyms: ['glasruta'],
        examples: [{ source: 'Stäng fönstret.', translation: 'Зачини вікно.' }]
      }
    }));

    const mockServices: PlatformServices = {
      translateQuick,
      explainWithAi,
      fetchLexiconEntry: vi.fn(async () => null),
      openExternalUrl: vi.fn(),
      isAiAvailable: true
    };

    const savedCards: WordPopupSaveParams[] = [];
    const onSaveCard = vi.fn(async (params: WordPopupSaveParams) => {
      savedCards.push(params);
    });
    const onClose = vi.fn();

    const containerEl = document.createElement('div');
    containerEl.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        right: 800,
        bottom: 600,
        width: 800,
        height: 600,
        x: 0,
        y: 0,
        toJSON: () => ({})
      }) as DOMRect;

    const cue: SubtitleCue = {
      id: 'para-4',
      startTime: 0,
      endTime: 0,
      text: 'Jag tittar ut genom fönstret.',
      tokens: []
    };

    const selection: WordSelectionPayload = {
      target: 'fönstret',
      cue,
      anchorRect: { left: 240, top: 320, bottom: 344, width: 64 },
      isPhrase: false,
      wordLang: 'sv',
      clickedSentence: 'Jag tittar ut genom fönstret.'
    };

    await act(async () => {
      root?.render(
        <PlatformServicesProvider services={mockServices}>
          <WordPopup
            selection={selection}
            containerEl={containerEl}
            contextMeta={{
              id: 'epub-book-42',
              title: 'Svenska Berättelser',
              source: 'reader',
              prevSentence: 'Det regnade ute.',
              nextSentence: 'Gatan var tom.'
            }}
            sourceLang="sv"
            nativeLang="uk"
            settings={{ ...DEFAULT_SETTINGS, uiLanguage: 'en', nativeLang: 'uk' }}
            isSaved={false}
            onSaveCard={onSaveCard}
            onClose={onClose}
          />
        </PlatformServicesProvider>
      );
    });

    await flushAsyncEffects();

    expect(translateQuick).toHaveBeenCalledWith({
      text: 'fönstret',
      sourceLang: 'sv',
      nativeLang: 'uk'
    });
    expect(hostEl.textContent).toContain('вікно');
    expect(hostEl.textContent).toContain('Я дивлюся у вікно.');

    // Click AI Breakdown button
    const buttons = Array.from(hostEl.querySelectorAll('button'));
    const aiButton = buttons.find((btn) => btn.textContent?.includes('AI Context Breakdown'));
    expect(aiButton).toBeDefined();

    await act(async () => {
      aiButton?.click();
    });
    await flushAsyncEffects();

    expect(explainWithAi).toHaveBeenCalledWith(
      expect.objectContaining({
        contextId: 'epub-book-42',
        contextTitle: 'Svenska Berättelser',
        cueId: 'para-4',
        target: 'fönstret',
        prevSentence: 'Det regnade ute.',
        nextSentence: 'Gatan var tom.',
        nativeLang: 'uk'
      })
    );
    expect(hostEl.textContent).toContain('вікно (означена форма)');
    expect(hostEl.textContent).toContain('ett-ord i bestämd form singular');

    // Click Save word button
    const updatedButtons = Array.from(hostEl.querySelectorAll('button'));
    const saveButton = updatedButtons.find((btn) => btn.textContent?.includes('Save word'));
    expect(saveButton).toBeDefined();

    await act(async () => {
      saveButton?.click();
    });
    await flushAsyncEffects();

    expect(onSaveCard).toHaveBeenCalledTimes(1);
    expect(savedCards[0]).toMatchObject({
      word: 'fönstret',
      translation: 'вікно (означена форма)',
      partOfSpeech: 'substantiv',
      sourceLang: 'sv',
      originDirection: 'from-foreign'
    });
  });

  it('renders QuickWordCard via PlatformServicesProvider and delegates lexicon lookup & external URL open', async () => {
    const lexiconEntry: LexiconEntry = {
      id: 'sv:fönster',
      lang: 'sv',
      lemma: 'fönster',
      normalizedLemma: 'fönster',
      partOfSpeech: 'substantiv',
      gender: 'ett',
      ipa: 'ˈfœnstɛr',
      forms: [
        { form: 'fönster', tags: ['indef', 'sg'] },
        { form: 'fönstret', tags: ['def', 'sg'] },
        { form: 'fönstren', tags: ['def', 'pl'] }
      ],
      translations: { uk: ['вікно'], en: ['window'] },
      senses: [],
      synonyms: ['glasruta', 'öppning'],
      idioms: [],
      examples: [],
      sources: ['folkets'],
      updatedAt: '2026-01-01T00:00:00.000Z'
    };

    const fetchLexiconEntry = vi.fn<PlatformServices['fetchLexiconEntry']>(
      async () => lexiconEntry
    );
    const openExternalUrl = vi.fn<PlatformServices['openExternalUrl']>();

    const card = createVocabularyCard({
      word: 'fönstret',
      lemma: 'fönster',
      translation: 'вікно',
      contextSentence: 'Öppna fönstret.',
      contextTranslation: 'Відчини вікно.',
      videoId: 'stream-10',
      videoTitle: 'Stream Show',
      timestampSec: 12,
      sourceLang: 'sv',
      nativeLang: 'uk',
      source: 'universal'
    });

    await act(async () => {
      root?.render(
        <PlatformServicesProvider
          services={{
            fetchLexiconEntry,
            openExternalUrl
          }}
        >
          <QuickWordCard
            card={card}
            uiLanguage="en"
            portalUrl="https://portal.langai.app/"
            onClose={() => undefined}
          />
        </PlatformServicesProvider>
      );
    });

    await flushAsyncEffects();

    expect(fetchLexiconEntry).toHaveBeenCalledWith({
      lang: 'sv',
      lemma: 'fönster'
    });
    expect(hostEl.textContent).toContain('[ˈfœnstɛr]');
    expect(hostEl.textContent).toContain('ett · fönster, fönstret, fönstren');
    expect(hostEl.textContent).toContain('glasruta · öppning');

    const fullLexiconLink = hostEl.querySelector('a');
    expect(fullLexiconLink).not.toBeNull();

    await act(async () => {
      fullLexiconLink?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
      );
    });

    expect(openExternalUrl).toHaveBeenCalledWith(
      `https://portal.langai.app/words/${encodeURIComponent(card.id)}`
    );
  });

  it('exposes clean subpath modules (themes, trainer) and shared password/email helpers', () => {
    expect(THEMES['midnight-glass'].id).toBe('midnight-glass');
    expect(typeof FlashcardTrainer).toBe('function');

    expect(buildEmailSuggestions('andrii@uk')).toEqual(['andrii@ukr.net']);
    const pwd = generateStrongPassword(20);
    expect(pwd).toHaveLength(20);
    expect(evaluatePasswordStrength(pwd).autoApproved).toBe(true);
    expect(isStrongPasswordAutoApproved(pwd)).toBe(true);
  });

  it('renders VocabularyList with compact single-row search/language/status toolbar and without export buttons', async () => {
    const card = createVocabularyCard({
      word: 'fönstret',
      lemma: 'fönster',
      translation: 'вікно',
      contextSentence: 'Jag tittar ut genom fönstret.',
      contextTranslation: 'Я дивлюся у вікно.',
      videoId: 'vid-1',
      videoTitle: 'Demo Video',
      timestampSec: 12,
      sourceLang: 'sv',
      nativeLang: 'uk',
      source: 'universal'
    });

    await act(async () => {
      root?.render(
        <VocabularyList
          cards={[card]}
          settings={{ ...DEFAULT_SETTINGS, uiLanguage: 'en' }}
          onDeleteCard={async () => undefined}
        />
      );
    });
    await flushAsyncEffects();

    const searchInput = hostEl.querySelector<HTMLInputElement>('input[type="text"]');
    const selects = Array.from(hostEl.querySelectorAll('select'));
    const statusTabs = Array.from(hostEl.querySelectorAll('button[role="tab"]'));

    expect(searchInput?.placeholder).toBe('Search...');
    expect(selects).toHaveLength(3);
    expect(selects[0]?.textContent).toContain('All langs');
    expect(Array.from(selects[1]?.options ?? []).map((o) => o.text)).toEqual([
      'All',
      'Due',
      'New',
      'Learning',
      'Review'
    ]);
    expect(Array.from(selects[2]?.options ?? []).map((o) => o.text)).toEqual([
      'Newest',
      'Due first',
      'A–Z'
    ]);
    expect(statusTabs.map((b) => b.textContent)).toEqual([
      'All',
      'Due',
      'New',
      'Learning',
      'Review'
    ]);

    // Export buttons must not appear in Vocabulary toolbar
    expect(hostEl.textContent).not.toContain('Anki Connect');
    expect(hostEl.textContent).not.toContain('Telegram');
    expect(hostEl.textContent).not.toContain('TG Copy');
    expect(
      Array.from(hostEl.querySelectorAll('button')).some((b) => b.textContent?.trim() === 'CSV')
    ).toBe(false);
  });
});
