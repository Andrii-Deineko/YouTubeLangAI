import type {
  AIExplanation,
  CardOriginDirection,
  VocabularyCard
} from '@langai/contracts';
import { createVocabularyCard, type CreateCardInput } from '@langai/storage';
import { isSameBaseLang, normalizeLanguageCode } from '@langai/subtitle-kit';

export interface BidirectionalCardBuildParams {
  clickedWord: string;
  clickedWordLang: string;
  nativeLang: string;
  /** For `from-native` saves, the target learning language (e.g. 'en' | 'sv'). */
  targetLearningLang?: string;
  /** Chosen translation of `clickedWord` (in `nativeLang` for foreign, or in `targetLearningLang` for native). */
  translation: string;
  /** Alternative translations from quick translate. */
  alternatives?: string[];
  /** Source synonyms from quick translate (in `clickedWordLang`). */
  sourceSynonyms?: string[];
  /** Original subtitle line text. */
  originalSentence: string;
  /** Translated subtitle line text (in `nativeLang` for foreign, or in `targetLearningLang` for native). */
  translatedSentence: string;
  aiExplanation: AIExplanation | null;
  partOfSpeech?: string;
  videoId: string;
  videoTitle: string;
  timestampSec: number;
  screenshotBase64: string | null;
  source: string;
  sourceLabel?: string;
  sourceUrl?: string;
  sourceTitle?: string;
  originDirection?: CardOriginDirection;
}

/**
 * Constructs a `VocabularyCard` supporting both:
 * - Scenario A (`from-foreign`): learner clicked a foreign word -> saved under `clickedWordLang`.
 * - Scenario B (`from-native`): learner clicked a word in their native language -> inverted so
 *   `sourceLang = targetLearningLang`, `word = chosen foreign translation`, `translation = original native word`,
 *   `contextSentence = translated foreign sentence`, `contextTranslation = original native sentence`,
 *   `synonyms = other foreign alternatives`.
 */
export function buildBidirectionalVocabularyCard(
  params: BidirectionalCardBuildParams,
  now: Date = new Date()
): VocabularyCard {
  const normNative = normalizeLanguageCode(params.nativeLang || 'uk');
  const normClickedLang = normalizeLanguageCode(params.clickedWordLang || 'auto');

  const isFromNative =
    params.originDirection === 'from-native' ||
    (Boolean(params.targetLearningLang) &&
      normClickedLang !== 'auto' &&
      isSameBaseLang(normClickedLang, normNative));

  if (isFromNative && params.targetLearningLang) {
    const targetLang = normalizeLanguageCode(params.targetLearningLang);
    const foreignWord = params.translation.trim() || params.clickedWord.trim();
    const foreignLemma = params.aiExplanation?.lemma?.trim() || foreignWord;
    const nativeWord = params.clickedWord.trim();

    const foreignSynonyms = [
      ...(params.alternatives ?? []),
      ...(params.aiExplanation?.synonyms ?? [])
    ].filter(
      (item) =>
        item.trim().length > 0 &&
        item.trim().toLowerCase() !== foreignWord.toLowerCase()
    );

    const input: CreateCardInput = {
      word: foreignWord,
      lemma: foreignLemma,
      translation: nativeWord,
      synonyms: foreignSynonyms,
      acceptedTranslations: [nativeWord],
      partOfSpeech: params.partOfSpeech ?? params.aiExplanation?.partOfSpeech,
      originDirection: 'from-native',
      aiExplanation: params.aiExplanation,
      contextSentence: params.translatedSentence.trim() || foreignWord,
      contextTranslation: params.originalSentence.trim(),
      videoId: params.videoId,
      videoTitle: params.videoTitle,
      timestampSec: params.timestampSec,
      screenshotBase64: params.screenshotBase64,
      sourceLang: targetLang === 'auto' ? 'en' : targetLang,
      nativeLang: normNative === 'auto' ? 'en' : normNative,
      source: params.source,
      sourceLabel: params.sourceLabel,
      sourceUrl: params.sourceUrl,
      sourceTitle: params.sourceTitle ?? params.videoTitle
    };

    return createVocabularyCard(input, now);
  }

  const foreignWord = params.clickedWord.trim();
  const foreignLemma = params.aiExplanation?.lemma?.trim() || foreignWord;
  const bestTranslation =
    params.aiExplanation?.contextualTranslation?.trim() || params.translation.trim();

  const input: CreateCardInput = {
    word: foreignWord,
    lemma: foreignLemma,
    translation: bestTranslation,
    synonyms: [
      ...(params.sourceSynonyms ?? []),
      ...(params.aiExplanation?.synonyms ?? [])
    ],
    acceptedTranslations: [
      bestTranslation,
      params.translation.trim(),
      ...(params.alternatives ?? [])
    ],
    partOfSpeech: params.partOfSpeech ?? params.aiExplanation?.partOfSpeech,
    originDirection: 'from-foreign',
    aiExplanation: params.aiExplanation,
    contextSentence: params.originalSentence.trim(),
    contextTranslation: params.translatedSentence.trim(),
    videoId: params.videoId,
    videoTitle: params.videoTitle,
    timestampSec: params.timestampSec,
    screenshotBase64: params.screenshotBase64,
    sourceLang: normClickedLang,
    nativeLang: normNative === 'auto' ? 'en' : normNative,
    source: params.source,
    sourceLabel: params.sourceLabel,
    sourceUrl: params.sourceUrl,
    sourceTitle: params.sourceTitle ?? params.videoTitle
  };

  return createVocabularyCard(input, now);
}
