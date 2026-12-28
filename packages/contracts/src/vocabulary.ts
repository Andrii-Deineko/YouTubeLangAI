import type { WordContext } from './contexts';

export * from './contexts';

export interface AIExample {
  source: string;
  translation: string;
}

export interface AIExplanation {
  lemma: string;
  partOfSpeech: string;
  contextualTranslation: string;
  literalTranslation?: string | null;
  grammarNote?: string;
  nuanceExplanation?: string;
  grammarBreakdown?: string;
  examples?: AIExample[];
  exampleSentence?: string;
  exampleTranslation?: string;
  culturalNote?: string;
  /** Up to 4 synonyms in the target (learning) language and same part of speech. */
  synonyms?: string[];
}

export interface FSRSState {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number;
  last_review?: string;
}

export type MasteryLevel = 1 | 2 | 3 | 4;
export type MasteryStage = 'new' | 'learning' | 'familiar' | 'mastered';

/**
 * Computes the 1–4 mastery level for a card based on its FSRS state.
 * State values follow ts-fsrs: 0=New, 1=Learning, 2=Review, 3=Relearning.
 */
export function getMasteryLevel(fsrsState: FSRSState): MasteryLevel {
  const { state, stability } = fsrsState;
  if (state === 0 || state === 3 || stability < 1.5) {
    return 1;
  }
  if (state === 1 || stability < 10) {
    return 2;
  }
  if (state === 2 && stability >= 60) {
    return 4;
  }
  return 3;
}

export function getMasteryStage(fsrsState: FSRSState): MasteryStage {
  switch (getMasteryLevel(fsrsState)) {
    case 1:
      return 'new';
    case 2:
      return 'learning';
    case 3:
      return 'familiar';
    case 4:
      return 'mastered';
  }
}

export interface QuickTranslationResult {
  word: string;
  translation: string;
  alternatives: string[];
  /** Synonyms in the source language extracted from dictionary / reverse-translation entries. */
  sourceSynonyms?: string[];
  detectedLang?: string;
  partOfSpeech?: string;
  fromCache?: boolean;
}

export type CardOriginDirection = 'from-foreign' | 'from-native';

export interface CardEncounter {
  id: string;
  surfaceWord: string;
  contextSentence: string;
  contextTranslation: string;
  videoId: string;
  videoTitle: string;
  timestampSec: number;
  source: string;
  sourceLabel?: string;
  sourceUrl?: string;
  mediaBlobKey?: string;
  createdAt: string;
}

export interface SubtitleVocabIndexEntry {
  cardId: string;
  word: string;
  lemma: string;
  normalizedLemma: string;
  surfaceForms: string[];
  translation: string;
  sourceLang: string;
  masteryLevel: MasteryLevel;
}

export interface VocabularyCard {
  id: string;
  word: string;
  lemma: string;
  /** Lowercased normalized lemma used for deduplication and subtitle matching. */
  normalizedLemma: string;
  /** Distinct observed surface forms for this word (including `word` and `lemma`). */
  surfaceForms: string[];
  /** Synonyms in the learning language (`sourceLang`). */
  synonyms: string[];
  /** Alternative accepted translations in the learner's native language (`nativeLang`). */
  acceptedTranslations: string[];
  partOfSpeech?: string;
  originDirection?: CardOriginDirection;
  /** Recent video encounters (legacy mirror preserved for compatibility). */
  encounters?: CardEncounter[];
  /** Ordered encounter contexts across video, web, book, and manual sources (newest first). */
  contexts: WordContext[];
  translation: string;
  aiExplanation: AIExplanation | null;
  contextSentence: string;
  contextTranslation: string;
  videoId: string;
  videoTitle: string;
  timestampSec: number;
  /** Key referencing a WebP Blob in IndexedDB `card_media` store. */
  mediaBlobKey?: string;
  /** Optional transient base64 data URL used for backwards-compatible import/export or display hydration. */
  screenshotBase64?: string | null;
  sourceLang: string;
  nativeLang: string;
  createdAt: string;
  fsrsState: FSRSState;
  /** Open service identifier, e.g. 'youtube' | 'universal'. */
  source: string;
  /** Short human-readable badge label for UI cards, e.g. 'YouTube', 'Universal'. */
  sourceLabel?: string;
  /** Full canonical watch URL (optionally with timestamp) for navigation & export. */
  sourceUrl?: string;
  /** Legacy title alias preserved for compatibility. */
  sourceTitle?: string;
}
