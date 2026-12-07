import { describe, expect, it } from 'vitest';
import type { LexiconEntry } from '@langai/contracts';
import {
  PORTAL_TRANSLATIONS,
  t,
  type PortalTranslationKey
} from '../i18n/portalTranslations';
import {
  formatFormsLine,
  formatSourceAttribution,
  formatTimestampMMSS,
  splitSentenceWithHighlight
} from '../utils/formatters';
import {
  buildEmailSuggestions,
  evaluatePasswordStrength,
  generateStrongPassword
} from '../utils/passwordStrength';

describe('portalTranslations', () => {
  it('has 100% key parity between en and uk', () => {
    const enKeys = Object.keys(PORTAL_TRANSLATIONS.en).sort();
    const ukKeys = Object.keys(PORTAL_TRANSLATIONS.uk).sort();
    expect(ukKeys).toEqual(enKeys);
    expect(enKeys.length).toBeGreaterThan(40);
  });

  it('has non-empty strings and zero Russian-only Cyrillic characters (ы, э, ъ, ё)', () => {
    const russianOnlyPattern = /[ыэъёЫЭЪЁ]/;
    const emojiPattern = /\p{Extended_Pictographic}/u;

    for (const lang of ['en', 'uk'] as const) {
      for (const [key, value] of Object.entries(PORTAL_TRANSLATIONS[lang])) {
        expect(value.trim().length, `${lang}.${key} should not be empty`).toBeGreaterThan(0);
        expect(
          russianOnlyPattern.test(value),
          `${lang}.${key} contains Russian-only Cyrillic character: "${value}"`
        ).toBe(false);
        expect(
          emojiPattern.test(value),
          `${lang}.${key} contains decorative emoji: "${value}"`
        ).toBe(false);
      }
    }
  });

  it('resolves translations via helper t()', () => {
    const key: PortalTranslationKey = 'brandTitle';
    expect(t('en', key)).toBe('LangAI Lexicon');
    expect(t('uk', 'navWords')).toBe('Слова');
    expect(t('en', 'navWords')).toBe('Words');
  });
});

describe('formatTimestampMMSS', () => {
  it('formats timestamps under one hour as [MM:SS]', () => {
    expect(formatTimestampMMSS(0)).toBe('[00:00]');
    expect(formatTimestampMMSS(5)).toBe('[00:05]');
    expect(formatTimestampMMSS(75.9)).toBe('[01:15]');
    expect(formatTimestampMMSS(3599)).toBe('[59:59]');
  });

  it('formats timestamps >= 3600 seconds as [H:MM:SS]', () => {
    expect(formatTimestampMMSS(3600)).toBe('[1:00:00]');
    expect(formatTimestampMMSS(3661)).toBe('[1:01:01]');
    expect(formatTimestampMMSS(7325)).toBe('[2:02:05]');
  });

  it('safely clamps negative and non-finite inputs to [00:00]', () => {
    expect(formatTimestampMMSS(-12)).toBe('[00:00]');
    expect(formatTimestampMMSS(Number.NaN)).toBe('[00:00]');
    expect(formatTimestampMMSS(Number.POSITIVE_INFINITY)).toBe('[00:00]');
  });
});

describe('splitSentenceWithHighlight', () => {
  it('highlights surface word case-insensitively while preserving original casing', () => {
    const sentence = 'En viktig Förutsättning för framgång är tid.';
    const segments = splitSentenceWithHighlight(sentence, 'förutsättning');

    expect(segments).toEqual([
      { text: 'En viktig ', highlight: false },
      { text: 'Förutsättning', highlight: true },
      { text: ' för framgång är tid.', highlight: false }
    ]);
    expect(segments.map((s) => s.text).join('')).toBe(sentence);
  });

  it('highlights multiple occurrences and safely escapes regex characters', () => {
    const sentence = 'Use (a+b) here and (A+B) there.';
    const segments = splitSentenceWithHighlight(sentence, '(a+b)');
    const highlighted = segments.filter((s) => s.highlight).map((s) => s.text);
    expect(highlighted).toEqual(['(a+b)', '(A+B)']);
    expect(segments.map((s) => s.text).join('')).toBe(sentence);
  });

  it('handles empty sentence or empty surface word safely', () => {
    expect(splitSentenceWithHighlight('', 'word')).toEqual([]);
    expect(splitSentenceWithHighlight('Hello world', '   ')).toEqual([
      { text: 'Hello world', highlight: false }
    ]);
  });
});

describe('formatFormsLine', () => {
  const baseEntry: LexiconEntry = {
    id: 'sv:förutsättning',
    lang: 'sv',
    lemma: 'förutsättning',
    normalizedLemma: 'förutsättning',
    partOfSpeech: 'substantiv',
    gender: 'en',
    ipa: 'fœːrɵtsɛtːnɪŋ',
    forms: [
      { form: 'förutsättning', tags: ['indef', 'sg'] },
      { form: 'förutsättningen', tags: ['def', 'sg'] },
      { form: 'förutsättningar', tags: ['indef', 'pl'] },
      { form: 'förutsättningarna', tags: ['def', 'pl'] }
    ],
    translations: { uk: ['передумова'], en: ['prerequisite'] },
    senses: [],
    synonyms: [],
    idioms: [],
    examples: [],
    sources: ['folkets'],
    updatedAt: '2026-01-01T00:00:00.000Z'
  };

  it('formats Swedish noun forms with gender article and middle-dot separators', () => {
    expect(formatFormsLine(baseEntry)).toBe(
      'en förutsättning · förutsättningen · förutsättningar · förutsättningarna'
    );
  });

  it('deduplicates repeated forms and avoids double article prefix', () => {
    const entry: LexiconEntry = {
      ...baseEntry,
      lemma: 'en förutsättning',
      forms: [
        { form: 'en förutsättning', tags: ['indef', 'sg'] },
        { form: 'förutsättningen', tags: ['def', 'sg'] },
        { form: 'förutsättningen', tags: ['def', 'sg'] }
      ]
    };
    expect(formatFormsLine(entry)).toBe('en förutsättning · förutsättningen');
  });

  it('returns empty string when no forms and no gender are present', () => {
    const entry: LexiconEntry = {
      ...baseEntry,
      gender: undefined,
      forms: []
    };
    expect(formatFormsLine(entry)).toBe('');
  });

  it('formats source attributions cleanly', () => {
    expect(formatSourceAttribution('folkets')).toBe('Folkets lexikon');
    expect(formatSourceAttribution('korp')).toBe('Språkbanken SUC3');
    expect(formatSourceAttribution('korp', 'SVT')).toBe('Språkbanken SVT');
    expect(formatSourceAttribution('kaikki')).toBe('Kaikki');
    expect(formatSourceAttribution('wordnet')).toBe('WordNet');
  });
});

describe('registration email suggestions and strong password auto-approval', () => {
  it('suggests common domains for local part and partial domain prefixes', () => {
    const base = buildEmailSuggestions('alex');
    expect(base).toContain('alex@gmail.com');
    expect(base).toContain('alex@ukr.net');

    const partial = buildEmailSuggestions('alex@gm');
    expect(partial).toEqual(['alex@gmail.com']);

    expect(buildEmailSuggestions('alex@gmail.com')).toEqual([]);
    expect(buildEmailSuggestions('')).toEqual([]);
  });

  it('generates strong passwords that are automatically approved', () => {
    const pwd = generateStrongPassword(20);
    expect(pwd.length).toBe(20);
    const evalResult = evaluatePasswordStrength(pwd);
    expect(evalResult.score).toBe(4);
    expect(evalResult.label).toBe('strong');
    expect(evalResult.meetsRequirements).toBe(true);
    expect(evalResult.autoApproved).toBe(true);
  });

  it('does not auto-approve weak passwords', () => {
    const evalResult = evaluatePasswordStrength('simple12');
    expect(evalResult.autoApproved).toBe(false);
    expect(evalResult.label).not.toBe('strong');
  });
});
