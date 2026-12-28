import {
  CONTEXT_TIMESTAMP_TOLERANCE_SEC,
  MAX_WORD_CONTEXTS,
  areWordContextsDuplicate,
  computeWordContextId,
  createWordContext,
  getCardContexts,
  getPrimaryContext,
  mergeWordContexts,
  mergeWordEntry,
  migrateCardContexts,
  type AIExplanation,
  type CardEncounter,
  type CardOriginDirection,
  type CreateWordContextInput,
  type FSRSState,
  type LegacyVocabularyCardInput,
  type VocabularyCard,
  type WordContext,
  type WordContextSourceType
} from '@langai/contracts';
import {
  detectLanguageFromCues,
  normalizeLanguageCode,
  normalizeWord
} from '@langai/subtitle-kit';

export {
  CONTEXT_TIMESTAMP_TOLERANCE_SEC,
  MAX_WORD_CONTEXTS,
  areWordContextsDuplicate,
  computeWordContextId,
  createWordContext,
  getCardContexts,
  getPrimaryContext,
  mergeWordContexts,
  mergeWordEntry,
  migrateCardContexts,
  type CreateWordContextInput,
  type LegacyVocabularyCardInput,
  type WordContext,
  type WordContextSourceType
};

export interface CreateCardInput {
  word: string;
  lemma?: string;
  normalizedLemma?: string;
  surfaceForms?: string[];
  synonyms?: string[];
  acceptedTranslations?: string[];
  partOfSpeech?: string;
  originDirection?: CardOriginDirection;
  encounters?: CardEncounter[];
  contexts?: WordContext[];
  sourceType?: WordContextSourceType;
  location?: string;
  translation: string;
  aiExplanation?: AIExplanation | null;
  contextSentence: string;
  contextTranslation: string;
  videoId: string;
  videoTitle: string;
  timestampSec: number;
  screenshotBase64?: string | null;
  mediaBlobKey?: string;
  sourceLang: string;
  nativeLang: string;
  source?: string;
  sourceLabel?: string;
  sourceUrl?: string;
  sourceTitle?: string;
}

export function normalizeLemmaKey(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[’`´]/g, "'")
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  if (cleaned.includes(' ')) {
    return cleaned
      .split(' ')
      .map((part) => normalizeWord(part) || part)
      .filter(Boolean)
      .join(' ');
  }
  return normalizeWord(cleaned) || cleaned;
}

export function mergeUniqueStrings(
  ...lists: Array<readonly string[] | undefined | null>
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const list of lists) {
    if (!list) continue;
    for (const item of list) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(trimmed);
    }
  }
  return result;
}

/**
 * Resolves a concrete ISO language code for a card's `sourceLang`.
 * Never returns `'auto'`, `'unknown'`, `'und'`, or empty string.
 */
export function resolveCardSourceLang(
  rawLang: string | undefined | null,
  textSample?: string,
  fallbackLang = 'en'
): string {
  const normalized = normalizeLanguageCode(rawLang);
  if (normalized && normalized !== 'auto' && normalized !== 'unknown' && normalized !== 'und') {
    return normalized;
  }

  const sample = (textSample ?? '').trim();
  if (sample) {
    const detected = detectLanguageFromCues(
      [{ id: 'sample', startTime: 0, endTime: 1, text: sample, tokens: [] }],
      fallbackLang
    );
    const normDetected = normalizeLanguageCode(detected);
    if (normDetected && normDetected !== 'auto') {
      return normDetected;
    }
  }

  const normFallback = normalizeLanguageCode(fallbackLang);
  return normFallback && normFallback !== 'auto' ? normFallback : 'en';
}

export function createInitialFsrsState(now: Date = new Date()): FSRSState {
  return {
    due: now.toISOString(),
    stability: 0,
    difficulty: 0,
    elapsed_days: 0,
    scheduled_days: 0,
    learning_steps: 0,
    reps: 0,
    lapses: 0,
    state: 0, // State.New
    last_review: undefined
  };
}

/** Legacy alias preserved for compatibility. */
export const createInitialFSRSState = createInitialFsrsState;

function formatDefaultSourceLabel(source: string): string {
  switch (source) {
    case 'youtube':
      return 'YouTube';
    case 'universal':
      return 'Universal';
    default:
      return source;
  }
}

export function createEncounterId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `enc-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function createVocabularyCard(
  input: CreateCardInput,
  now: Date = new Date()
): VocabularyCard {
  const cleanWord = input.word.trim();
  const cleanLemma = (input.lemma ?? input.aiExplanation?.lemma ?? cleanWord).trim() || cleanWord;
  const normalizedLemma =
    input.normalizedLemma?.trim().toLowerCase() || normalizeLemmaKey(cleanLemma || cleanWord);

  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `card-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  const source = input.source?.trim() || 'youtube';
  const sourceLabel = input.sourceLabel?.trim() || formatDefaultSourceLabel(source);
  const screenshotBase64 = input.screenshotBase64 ?? null;
  const mediaBlobKey =
    input.mediaBlobKey?.trim() || (screenshotBase64 ? `media:${id}` : undefined);

  const resolvedSourceLang = resolveCardSourceLang(
    input.sourceLang,
    `${input.contextSentence} ${cleanWord}`.trim()
  );
  const resolvedNativeLang = normalizeLanguageCode(input.nativeLang || 'uk');

  const surfaceForms = mergeUniqueStrings(input.surfaceForms, [cleanWord, cleanLemma]);
  const synonyms = mergeUniqueStrings(input.synonyms, input.aiExplanation?.synonyms).filter(
    (syn) => normalizeLemmaKey(syn) !== normalizedLemma && syn.toLowerCase() !== cleanWord.toLowerCase()
  );
  const cleanTranslation = input.translation.trim();
  const acceptedTranslations = mergeUniqueStrings(
    input.acceptedTranslations,
    [cleanTranslation, input.aiExplanation?.contextualTranslation ?? '']
  );

  const partOfSpeech = input.partOfSpeech?.trim() || input.aiExplanation?.partOfSpeech?.trim();
  const timestampSec = Math.max(0, Math.floor(input.timestampSec));
  const createdAt = now.toISOString();

  const cleanContextSentence = input.contextSentence.trim();
  const cleanContextTranslation = input.contextTranslation.trim();
  const cleanSourceUrl = input.sourceUrl?.trim() || undefined;
  const effectiveSourceTitle = input.sourceTitle ?? input.videoTitle;

  const initialEncounter: CardEncounter = {
    id: createEncounterId(),
    surfaceWord: cleanWord,
    contextSentence: cleanContextSentence,
    contextTranslation: cleanContextTranslation,
    videoId: input.videoId,
    videoTitle: input.videoTitle,
    timestampSec,
    source,
    sourceLabel,
    ...(cleanSourceUrl ? { sourceUrl: cleanSourceUrl } : {}),
    ...(mediaBlobKey ? { mediaBlobKey } : {}),
    createdAt
  };

  const initialContexts: WordContext[] =
    input.contexts !== undefined
      ? mergeWordContexts(input.contexts)
      : cleanContextSentence
        ? [
            createWordContext({
              sourceType: input.sourceType,
              sentence: cleanContextSentence,
              translation: cleanContextTranslation || undefined,
              surfaceWord: cleanWord,
              sourceUrl: cleanSourceUrl,
              sourceTitle: effectiveSourceTitle || undefined,
              source,
              sourceLabel,
              videoId: input.videoId || undefined,
              timestampSec,
              location: input.location,
              mediaBlobKey,
              capturedAt: createdAt
            })
          ]
        : [];

  return {
    id,
    word: cleanWord,
    lemma: cleanLemma,
    normalizedLemma,
    surfaceForms,
    synonyms,
    acceptedTranslations,
    ...(partOfSpeech ? { partOfSpeech } : {}),
    ...(input.originDirection ? { originDirection: input.originDirection } : {}),
    encounters: input.encounters ?? (cleanContextSentence ? [initialEncounter] : []),
    contexts: initialContexts,
    translation: cleanTranslation,
    aiExplanation: input.aiExplanation ?? null,
    contextSentence: cleanContextSentence,
    contextTranslation: cleanContextTranslation,
    videoId: input.videoId,
    videoTitle: input.videoTitle,
    timestampSec,
    ...(mediaBlobKey ? { mediaBlobKey } : {}),
    screenshotBase64,
    sourceLang: resolvedSourceLang,
    nativeLang: resolvedNativeLang === 'auto' ? 'en' : resolvedNativeLang,
    createdAt,
    fsrsState: createInitialFsrsState(now),
    source,
    sourceLabel,
    ...(cleanSourceUrl ? { sourceUrl: cleanSourceUrl } : {}),
    sourceTitle: effectiveSourceTitle
  };
}

/** Legacy alias preserved for compatibility. */
export const createNewCard = createVocabularyCard;
