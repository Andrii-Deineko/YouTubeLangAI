import type { AIExplanation, CardEncounter, FSRSState, VocabularyCard } from '@langai/contracts';

const MAX_MERGED_ENCOUNTERS = 25;

function mergeStringListCaseInsensitive(
  primary: readonly string[] | undefined,
  secondary: readonly string[] | undefined
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  const add = (items: readonly string[] | undefined): void => {
    if (!items) {
      return;
    }
    for (const raw of items) {
      const trimmed = raw.trim();
      if (!trimmed) {
        continue;
      }
      const key = trimmed.toLowerCase();
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      result.push(trimmed);
    }
  };

  add(primary);
  add(secondary);
  return result;
}

function parseTimestamp(iso: string | undefined): number {
  if (!iso) {
    return Number.NaN;
  }
  return Date.parse(iso);
}

function pickRichestOptionalString(a?: string, b?: string): string | undefined {
  const aTrim = a?.trim();
  const bTrim = b?.trim();
  if (aTrim && !bTrim) {
    return aTrim;
  }
  if (bTrim && !aTrim) {
    return bTrim;
  }
  if (!aTrim && !bTrim) {
    return undefined;
  }
  return (bTrim as string).length > (aTrim as string).length ? bTrim : aTrim;
}

function pickNonEmptyString(primary: string, secondary: string): string {
  const p = primary.trim();
  if (p) {
    return primary;
  }
  return secondary;
}

function pickEarlierIso(a: string, b: string): string {
  const aMs = parseTimestamp(a);
  const bMs = parseTimestamp(b);
  if (Number.isNaN(aMs)) {
    return b;
  }
  if (Number.isNaN(bMs)) {
    return a;
  }
  return aMs <= bMs ? a : b;
}

function scoreAiExplanation(explanation: AIExplanation): number {
  let score = 0;
  const stringFields: Array<string | null | undefined> = [
    explanation.lemma,
    explanation.partOfSpeech,
    explanation.contextualTranslation,
    explanation.literalTranslation,
    explanation.grammarNote,
    explanation.nuanceExplanation,
    explanation.grammarBreakdown,
    explanation.exampleSentence,
    explanation.exampleTranslation,
    explanation.culturalNote
  ];

  for (const field of stringFields) {
    if (typeof field === 'string' && field.trim().length > 0) {
      score += 2 + Math.min(field.trim().length / 100, 1);
    }
  }

  score += (explanation.examples?.length ?? 0) * 3;
  score += (explanation.synonyms?.length ?? 0);
  return score;
}

function mergeAiExplanations(
  local: AIExplanation | null,
  remote: AIExplanation | null
): AIExplanation | null {
  if (!local && !remote) {
    return null;
  }
  if (local && !remote) {
    return { ...local };
  }
  if (remote && !local) {
    return { ...remote };
  }

  const a = local as AIExplanation;
  const b = remote as AIExplanation;
  const [richer, fallback] = scoreAiExplanation(b) > scoreAiExplanation(a) ? [b, a] : [a, b];

  const mergedSynonyms = mergeStringListCaseInsensitive(richer.synonyms, fallback.synonyms);
  const mergedExamples =
    richer.examples && richer.examples.length > 0
      ? richer.examples
      : fallback.examples && fallback.examples.length > 0
        ? fallback.examples
        : undefined;

  return {
    lemma: pickNonEmptyString(richer.lemma, fallback.lemma),
    partOfSpeech: pickNonEmptyString(richer.partOfSpeech, fallback.partOfSpeech),
    contextualTranslation: pickNonEmptyString(
      richer.contextualTranslation,
      fallback.contextualTranslation
    ),
    literalTranslation: richer.literalTranslation ?? fallback.literalTranslation ?? undefined,
    grammarNote: pickRichestOptionalString(richer.grammarNote, fallback.grammarNote),
    nuanceExplanation: pickRichestOptionalString(
      richer.nuanceExplanation,
      fallback.nuanceExplanation
    ),
    grammarBreakdown: pickRichestOptionalString(richer.grammarBreakdown, fallback.grammarBreakdown),
    examples: mergedExamples,
    exampleSentence: pickRichestOptionalString(richer.exampleSentence, fallback.exampleSentence),
    exampleTranslation: pickRichestOptionalString(
      richer.exampleTranslation,
      fallback.exampleTranslation
    ),
    culturalNote: pickRichestOptionalString(richer.culturalNote, fallback.culturalNote),
    synonyms: mergedSynonyms.length > 0 ? mergedSynonyms : undefined
  };
}

function pickBetterFsrsState(local: FSRSState, remote: FSRSState): FSRSState {
  if (remote.reps !== local.reps) {
    return remote.reps > local.reps ? { ...remote } : { ...local };
  }

  const localLastReview = parseTimestamp(local.last_review);
  const remoteLastReview = parseTimestamp(remote.last_review);
  const localHasReview = !Number.isNaN(localLastReview);
  const remoteHasReview = !Number.isNaN(remoteLastReview);

  if (localHasReview && !remoteHasReview) {
    return { ...local };
  }
  if (remoteHasReview && !localHasReview) {
    return { ...remote };
  }
  if (localHasReview && remoteHasReview && localLastReview !== remoteLastReview) {
    return remoteLastReview > localLastReview ? { ...remote } : { ...local };
  }

  const localDue = parseTimestamp(local.due);
  const remoteDue = parseTimestamp(remote.due);
  if (!Number.isNaN(localDue) && !Number.isNaN(remoteDue) && localDue !== remoteDue) {
    return remoteDue > localDue ? { ...remote } : { ...local };
  }

  return { ...local };
}

function encounterSemanticKey(encounter: CardEncounter): string {
  return `${encounter.videoId}|${Math.round(encounter.timestampSec)}|${encounter.surfaceWord.trim().toLowerCase()}`;
}

function enrichEncounter(primary: CardEncounter, secondary: CardEncounter): CardEncounter {
  return {
    ...primary,
    contextSentence: pickNonEmptyString(primary.contextSentence, secondary.contextSentence),
    contextTranslation: pickNonEmptyString(
      primary.contextTranslation,
      secondary.contextTranslation
    ),
    videoTitle: pickNonEmptyString(primary.videoTitle, secondary.videoTitle),
    sourceLabel: pickRichestOptionalString(primary.sourceLabel, secondary.sourceLabel),
    sourceUrl: pickRichestOptionalString(primary.sourceUrl, secondary.sourceUrl),
    mediaBlobKey: pickRichestOptionalString(primary.mediaBlobKey, secondary.mediaBlobKey)
  };
}

function mergeEncounters(
  localEncounters: readonly CardEncounter[] | undefined,
  remoteEncounters: readonly CardEncounter[] | undefined
): CardEncounter[] {
  const combined: CardEncounter[] = [...(localEncounters ?? []), ...(remoteEncounters ?? [])];
  if (combined.length === 0) {
    return [];
  }

  combined.sort((a, b) => {
    const aMs = parseTimestamp(a.createdAt);
    const bMs = parseTimestamp(b.createdAt);
    const safeA = Number.isNaN(aMs) ? 0 : aMs;
    const safeB = Number.isNaN(bMs) ? 0 : bMs;
    if (safeB !== safeA) {
      return safeB - safeA;
    }
    return a.id.localeCompare(b.id);
  });

  const merged: CardEncounter[] = [];
  const byId = new Map<string, number>();
  const bySemanticKey = new Map<string, number>();

  for (const encounter of combined) {
    const existingIdIdx = byId.get(encounter.id);
    const semKey = encounterSemanticKey(encounter);
    const existingSemIdx = bySemanticKey.get(semKey);
    const matchIdx = existingIdIdx ?? existingSemIdx;

    if (matchIdx !== undefined) {
      merged[matchIdx] = enrichEncounter(merged[matchIdx], encounter);
      byId.set(encounter.id, matchIdx);
      bySemanticKey.set(semKey, matchIdx);
      continue;
    }

    const nextIdx = merged.length;
    merged.push({ ...encounter });
    byId.set(encounter.id, nextIdx);
    bySemanticKey.set(semKey, nextIdx);
  }

  return merged.slice(0, MAX_MERGED_ENCOUNTERS);
}

export function mergeVocabularyCards(
  local: VocabularyCard,
  remote: VocabularyCard
): VocabularyCard {
  const mergedEncounters = mergeEncounters(local.encounters, remote.encounters);

  return {
    ...local,
    id: local.id || remote.id,
    word: pickNonEmptyString(local.word, remote.word),
    lemma: pickNonEmptyString(local.lemma, remote.lemma),
    normalizedLemma: pickNonEmptyString(local.normalizedLemma, remote.normalizedLemma),
    surfaceForms: mergeStringListCaseInsensitive(local.surfaceForms, remote.surfaceForms),
    synonyms: mergeStringListCaseInsensitive(local.synonyms, remote.synonyms),
    acceptedTranslations: mergeStringListCaseInsensitive(
      local.acceptedTranslations,
      remote.acceptedTranslations
    ),
    partOfSpeech: pickRichestOptionalString(local.partOfSpeech, remote.partOfSpeech),
    originDirection: local.originDirection ?? remote.originDirection,
    encounters: mergedEncounters,
    translation: pickNonEmptyString(local.translation, remote.translation),
    aiExplanation: mergeAiExplanations(local.aiExplanation, remote.aiExplanation),
    contextSentence: pickNonEmptyString(local.contextSentence, remote.contextSentence),
    contextTranslation: pickNonEmptyString(local.contextTranslation, remote.contextTranslation),
    videoId: pickNonEmptyString(local.videoId, remote.videoId),
    videoTitle: pickNonEmptyString(local.videoTitle, remote.videoTitle),
    timestampSec: local.timestampSec || remote.timestampSec,
    mediaBlobKey: pickRichestOptionalString(local.mediaBlobKey, remote.mediaBlobKey),
    screenshotBase64: local.screenshotBase64 ?? remote.screenshotBase64 ?? undefined,
    sourceLang: pickNonEmptyString(local.sourceLang, remote.sourceLang),
    nativeLang: pickNonEmptyString(local.nativeLang, remote.nativeLang),
    createdAt: pickEarlierIso(local.createdAt, remote.createdAt),
    fsrsState: pickBetterFsrsState(local.fsrsState, remote.fsrsState),
    source: pickNonEmptyString(local.source, remote.source),
    sourceLabel: pickRichestOptionalString(local.sourceLabel, remote.sourceLabel),
    sourceUrl: pickRichestOptionalString(local.sourceUrl, remote.sourceUrl),
    sourceTitle: pickRichestOptionalString(local.sourceTitle, remote.sourceTitle)
  };
}
