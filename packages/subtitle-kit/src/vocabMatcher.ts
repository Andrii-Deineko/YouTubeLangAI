import type { SubtitleVocabIndexEntry, WordToken } from '@langai/contracts';
import { isSameBaseLang } from './languages';
import { normalizeWord } from './tokenizer';

export interface MatchedVocabToken {
  entry: SubtitleVocabIndexEntry;
  isPhrase: boolean;
  phraseGroupId?: string;
}

const MAX_PHRASE_WORDS = 4;

function normalizePhraseKey(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/[^\p{L}\p{N}'-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Matches subtitle tokens against a compact vocabulary index in O(N) time
 * with respect to cue length. Matches multi-word phrases (2-4 words) first,
 * then single words via surfaceForms and normalizedLemma.
 */
export function matchSubtitleTokensWithVocab(
  tokens: readonly WordToken[],
  vocabEntries: readonly SubtitleVocabIndexEntry[],
  trackLang?: string
): Map<string, MatchedVocabToken> {
  const result = new Map<string, MatchedVocabToken>();
  if (tokens.length === 0 || vocabEntries.length === 0) {
    return result;
  }

  const singleMap = new Map<string, SubtitleVocabIndexEntry>();
  const phraseMap = new Map<string, SubtitleVocabIndexEntry>();
  let maxPhraseLen = 0;

  for (const entry of vocabEntries) {
    if (trackLang && trackLang !== 'auto' && !isSameBaseLang(entry.sourceLang, trackLang)) {
      continue;
    }

    const candidates = new Set<string>();
    if (entry.word) candidates.add(entry.word);
    if (entry.lemma) candidates.add(entry.lemma);
    if (entry.normalizedLemma) candidates.add(entry.normalizedLemma);
    if (Array.isArray(entry.surfaceForms)) {
      for (const form of entry.surfaceForms) {
        if (form) candidates.add(form);
      }
    }

    for (const candidate of candidates) {
      const phraseKey = normalizePhraseKey(candidate);
      if (!phraseKey) continue;
      const wordCount = phraseKey.split(' ').length;
      if (wordCount >= 2 && wordCount <= MAX_PHRASE_WORDS) {
        const existing = phraseMap.get(phraseKey);
        if (!existing || entry.masteryLevel < existing.masteryLevel) {
          phraseMap.set(phraseKey, entry);
        }
        if (wordCount > maxPhraseLen) {
          maxPhraseLen = wordCount;
        }
      } else if (wordCount === 1) {
        const singleKey = normalizeWord(phraseKey);
        if (!singleKey) continue;
        const existing = singleMap.get(singleKey);
        if (!existing || entry.masteryLevel < existing.masteryLevel) {
          singleMap.set(singleKey, entry);
        }
      }
    }
  }

  if (singleMap.size === 0 && phraseMap.size === 0) {
    return result;
  }

  // Collect indices of word tokens so multi-word scanning is O(N)
  const wordIndices: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].isWord && tokens[i].normalized) {
      wordIndices.push(i);
    }
  }

  let wi = 0;
  while (wi < wordIndices.length) {
    let matchedPhrase = false;

    if (maxPhraseLen >= 2) {
      const maxSpan = Math.min(maxPhraseLen, wordIndices.length - wi);
      for (let span = maxSpan; span >= 2; span--) {
        const parts: string[] = [];
        for (let k = 0; k < span; k++) {
          parts.push(tokens[wordIndices[wi + k]].normalized.replace(/[’`]/g, "'"));
        }
        const key = parts.join(' ');
        const entry = phraseMap.get(key);
        if (entry) {
          const groupId = `${entry.cardId}:${wordIndices[wi]}`;
          for (let k = 0; k < span; k++) {
            const tok = tokens[wordIndices[wi + k]];
            result.set(tok.id, {
              entry,
              isPhrase: true,
              phraseGroupId: groupId
            });
          }
          wi += span;
          matchedPhrase = true;
          break;
        }
      }
    }

    if (matchedPhrase) {
      continue;
    }

    const tok = tokens[wordIndices[wi]];
    const singleKey = tok.normalized.replace(/[’`]/g, "'");
    const entry = singleMap.get(singleKey);
    if (entry) {
      result.set(tok.id, {
        entry,
        isPhrase: false
      });
    }
    wi += 1;
  }

  return result;
}
