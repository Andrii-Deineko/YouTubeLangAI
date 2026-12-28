import { describe, expect, it } from 'vitest';
import {
  migrateCardContexts,
  type SubtitleVocabIndexEntry,
  type VocabularyCard
} from '@langai/contracts';
import {
  damerauLevenshtein,
  evaluateTrainerSubmission,
  generateMcqOptions,
  generateOrthographicDistractor,
  generatePartialWordMask,
  matchSubtitleTokensWithVocab,
  tokenizeText
} from '../index';

function makeCard(overrides: Partial<VocabularyCard>): VocabularyCard {
  const word = overrides.word ?? 'fönster';
  const lemma = overrides.lemma ?? word;
  return migrateCardContexts({
    id: overrides.id ?? `card-${word}`,
    word,
    lemma,
    normalizedLemma: overrides.normalizedLemma ?? lemma.toLowerCase(),
    surfaceForms: overrides.surfaceForms ?? [word, lemma],
    synonyms: overrides.synonyms ?? [],
    acceptedTranslations: overrides.acceptedTranslations ?? [overrides.translation ?? 'window'],
    translation: overrides.translation ?? 'window',
    aiExplanation: null,
    contextSentence: overrides.contextSentence ?? `Titta genom ${word}.`,
    contextTranslation: overrides.contextTranslation ?? 'Look through the window.',
    videoId: 'vid-1',
    videoTitle: 'Demo',
    timestampSec: 12,
    sourceLang: overrides.sourceLang ?? 'sv',
    nativeLang: overrides.nativeLang ?? 'en',
    createdAt: '2026-01-01T00:00:00.000Z',
    fsrsState: {
      due: '2026-01-01T00:00:00.000Z',
      stability: overrides.fsrsState?.stability ?? 0,
      difficulty: 0,
      elapsed_days: 0,
      scheduled_days: 0,
      learning_steps: 0,
      reps: 0,
      lapses: 0,
      state: overrides.fsrsState?.state ?? 0
    },
    source: 'universal',
    ...overrides
  });
}

describe('matchSubtitleTokensWithVocab', () => {
  const vocabEntries: SubtitleVocabIndexEntry[] = [
    {
      cardId: 'c1',
      word: 'give up',
      lemma: 'give up',
      normalizedLemma: 'give up',
      surfaceForms: ['give up', 'gave up'],
      translation: 'здаватися',
      sourceLang: 'en',
      masteryLevel: 1
    },
    {
      cardId: 'c2',
      word: 'running',
      lemma: 'run',
      normalizedLemma: 'run',
      surfaceForms: ['running', 'ran', 'run'],
      translation: 'бігти',
      sourceLang: 'en',
      masteryLevel: 2
    },
    {
      cardId: 'c3',
      word: 'bra',
      lemma: 'bra',
      normalizedLemma: 'bra',
      surfaceForms: ['bra'],
      translation: 'добре',
      sourceLang: 'sv',
      masteryLevel: 1
    }
  ];

  it('matches multi-word phrases first, then single words and surface forms', () => {
    const tokens = tokenizeText('Never gave up while running fast');
    const matched = matchSubtitleTokensWithVocab(tokens, vocabEntries, 'en');

    const gaveTok = tokens.find((t) => t.text === 'gave')!;
    const upTok = tokens.find((t) => t.text === 'up')!;
    const runningTok = tokens.find((t) => t.text === 'running')!;
    const fastTok = tokens.find((t) => t.text === 'fast')!;

    expect(matched.get(gaveTok.id)?.entry.cardId).toBe('c1');
    expect(matched.get(gaveTok.id)?.isPhrase).toBe(true);
    expect(matched.get(upTok.id)?.entry.cardId).toBe('c1');
    expect(matched.get(runningTok.id)?.entry.cardId).toBe('c2');
    expect(matched.get(runningTok.id)?.isPhrase).toBe(false);
    expect(matched.get(fastTok.id)).toBeUndefined();
  });

  it('prevents cross-language false positives', () => {
    // "bra" is saved in Swedish ('sv'), should NOT match in English ('en') subtitles
    const enTokens = tokenizeText('That bra is expensive');
    const enMatches = matchSubtitleTokensWithVocab(enTokens, vocabEntries, 'en');
    expect(enMatches.size).toBe(0);

    const svTokens = tokenizeText('Det var mycket bra');
    const svMatches = matchSubtitleTokensWithVocab(svTokens, vocabEntries, 'sv');
    expect(svMatches.size).toBe(1);
  });
});

describe('MCQ distractors and orthographic mutations', () => {
  it('generates plausible orthographic distractors for sv, en, de, and other languages without colliding', () => {
    const svForbidden = new Set(['fönster', 'ruta']);
    const svMut = generateOrthographicDistractor('fönster', 'sv', svForbidden, 'seed-1');
    expect(svMut).not.toBe('fönster');
    expect(svForbidden.has(svMut.toLowerCase())).toBe(false);

    const enForbidden = new Set(['believe', 'trust']);
    const enMut = generateOrthographicDistractor('believe', 'en', enForbidden, 'seed-1');
    expect(enMut).not.toBe('believe');
    expect(enForbidden.has(enMut.toLowerCase())).toBe(false);

    const deForbidden = new Set(['straße']);
    const deMut = generateOrthographicDistractor('Straße', 'de', deForbidden, 'seed-1');
    expect(deMut.toLowerCase()).not.toBe('straße');
  });

  it('always produces 4 unique deterministic options even with only 1 saved card', () => {
    const singleCard = makeCard({ word: 'fönster', sourceLang: 'sv', synonyms: ['glugg'] });
    const opts1 = generateMcqOptions(singleCard, [singleCard], 'round-0');
    const opts2 = generateMcqOptions(singleCard, [singleCard], 'round-0');

    expect(opts1).toHaveLength(4);
    expect(opts1).toEqual(opts2);
    expect(opts1.filter((o) => o.isCorrect)).toHaveLength(1);
    expect(new Set(opts1.map((o) => o.text.toLowerCase())).size).toBe(4);
    expect(opts1.some((o) => o.text.toLowerCase() === 'glugg')).toBe(false);
  });

  it('excludes synonyms and same-translation cards from user vocabulary distractors', () => {
    const card = makeCard({
      id: 'c1',
      word: 'fast',
      translation: 'швидкий',
      synonyms: ['quick'],
      sourceLang: 'en'
    });
    const sameMeaningCard = makeCard({
      id: 'c2',
      word: 'rapid',
      translation: 'швидкий',
      sourceLang: 'en'
    });
    const distinctCard = makeCard({
      id: 'c3',
      word: 'calm',
      translation: 'спокійний',
      sourceLang: 'en'
    });

    const opts = generateMcqOptions(card, [card, sameMeaningCard, distinctCard], 'round-1');
    expect(opts).toHaveLength(4);
    expect(opts.some((o) => o.text === 'rapid')).toBe(false);
    expect(opts.some((o) => o.text === 'quick')).toBe(false);
    expect(opts.some((o) => o.text === 'calm' && o.kind === 'vocab')).toBe(true);
  });
});

describe('Level 2 partial word mask generator', () => {
  it('reveals ~45-50% for stability < 4 and ~30% for stability >= 4, keeping first letter & separators revealed', () => {
    const lowStabMask = generatePartialWordMask('understanding', 2.0, 'seed-1');
    const highStabMask = generatePartialWordMask('understanding', 7.5, 'seed-1');

    expect(lowStabMask.slots[0].revealed).toBe(true);
    expect(highStabMask.slots[0].revealed).toBe(true);
    expect(lowStabMask.revealedRatio).toBeGreaterThan(highStabMask.revealedRatio);
    expect(lowStabMask.hiddenIndices.length).toBeGreaterThan(0);
    expect(highStabMask.hiddenIndices.length).toBeGreaterThan(0);

    const phraseMask = generatePartialWordMask("don't give-up", 2.0, 'seed-2');
    const apostrophe = phraseMask.slots.find((s) => s.char === "'");
    const space = phraseMask.slots.find((s) => s.char === ' ');
    const hyphen = phraseMask.slots.find((s) => s.char === '-');
    expect(apostrophe?.revealed).toBe(true);
    expect(space?.revealed).toBe(true);
    expect(hyphen?.revealed).toBe(true);
  });
});

describe('evaluateTrainerSubmission', () => {
  const card = makeCard({
    id: 'c-sv',
    word: 'fönster',
    lemma: 'fönster',
    translation: 'вікно',
    synonyms: ['glugg'],
    sourceLang: 'sv'
  });

  const neighborCard = makeCard({
    id: 'c-sv-2',
    word: 'ruta',
    lemma: 'ruta',
    translation: 'вікно, шибка',
    sourceLang: 'sv'
  });

  it('recognizes exact matches, card synonyms, vocabulary synonyms, 1-char typos, and diacritic omissions', () => {
    expect(damerauLevenshtein('fönster', 'fönsetr')).toBe(1);

    // Exact
    expect(evaluateTrainerSubmission('  Fönster ', card, [card, neighborCard]).verdict).toBe(
      'exact'
    );

    // Synonym from card.synonyms
    const cardSyn = evaluateTrainerSubmission('glugg', card, [card, neighborCard]);
    expect(cardSyn.verdict).toBe('synonym');
    expect(cardSyn.synonymSource).toBe('card');
    expect(cardSyn.firstLetterHint).toBe('f');

    // Synonym from neighboring user card with overlapping translation
    const vocabSyn = evaluateTrainerSubmission('ruta', card, [card, neighborCard]);
    expect(vocabSyn.verdict).toBe('synonym');
    expect(vocabSyn.synonymSource).toBe('vocabulary');

    // 1-char transposition typo (Damerau-Levenshtein = 1)
    const typoRes = evaluateTrainerSubmission('fönsetr', card, [card, neighborCard]);
    expect(typoRes.verdict).toBe('typo');
    expect(typoRes.typoDiff?.some((d) => d.status === 'mismatch')).toBe(true);

    // Diacritic omission (o instead of ö)
    const diaRes = evaluateTrainerSubmission('fonster', card, [card, neighborCard]);
    expect(diaRes.verdict).toBe('typo');

    // Incorrect
    expect(evaluateTrainerSubmission('dörr', card, [card, neighborCard]).verdict).toBe(
      'incorrect'
    );
  });
});
