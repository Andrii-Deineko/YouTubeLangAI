import type { VocabularyCard } from '@langai/contracts';
import { isSameBaseLang } from '../languages';

export type TrainerSubmissionVerdict = 'exact' | 'synonym' | 'typo' | 'incorrect';

export interface TypoDiffChar {
  char: string;
  status: 'match' | 'mismatch';
}

export interface TrainerEvaluationResult {
  verdict: TrainerSubmissionVerdict;
  matchedText?: string;
  synonymSource?: 'card' | 'vocabulary';
  firstLetterHint?: string;
  typoDiff?: TypoDiffChar[];
}

export function normalizeTrainerAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[’`´]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ');
}

export function stripDiacritics(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/ø/g, 'o')
    .replace(/ł/g, 'l')
    .replace(/đ/g, 'd');
}

/**
 * Optimal String Alignment (Damerau-Levenshtein) distance between two strings.
 */
export function damerauLevenshtein(a: string, b: string): number {
  const s = Array.from(a);
  const t = Array.from(b);
  const m = s.length;
  const n = t.length;

  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }

  return dp[m][n];
}

function buildTypoDiff(input: string, target: string): TypoDiffChar[] {
  const inChars = Array.from(input);
  const tgtChars = Array.from(target);
  return tgtChars.map((ch, idx) => ({
    char: ch,
    status: inChars[idx]?.toLowerCase() === ch.toLowerCase() ? 'match' : 'mismatch'
  }));
}

function extractTranslationTokens(card: VocabularyCard): Set<string> {
  const set = new Set<string>();
  const add = (val?: string | null): void => {
    if (!val) return;
    for (const part of val.split(/[,;/]/)) {
      const clean = normalizeTrainerAnswer(part);
      if (clean) set.add(clean);
    }
  };
  add(card.translation);
  add(card.aiExplanation?.contextualTranslation);
  for (const tr of card.acceptedTranslations ?? []) {
    add(tr);
  }
  return set;
}

function sharesTranslation(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  for (const item of a) {
    if (b.has(item)) return true;
  }
  return false;
}

/**
 * Evaluates a learner's typed answer against a card:
 * 1. Exact match against `card.word` or `card.lemma`
 * 2. Synonym hit against `card.synonyms` OR another card in the same `sourceLang` sharing a translation
 * 3. Near-miss typo (Damerau-Levenshtein === 1 for target length >= 4, or diacritic-only omission)
 * 4. Incorrect
 */
export function evaluateTrainerSubmission(
  rawInput: string,
  card: VocabularyCard,
  sameLangCards: readonly VocabularyCard[] = []
): TrainerEvaluationResult {
  const normInput = normalizeTrainerAnswer(rawInput);
  if (!normInput) {
    return { verdict: 'incorrect' };
  }

  const targetWord = card.word.trim();
  const normWord = normalizeTrainerAnswer(targetWord);
  const normLemma = normalizeTrainerAnswer(card.lemma || '');

  // 1. Exact match
  if (normInput === normWord || (normLemma && normInput === normLemma)) {
    return {
      verdict: 'exact',
      matchedText: normInput === normWord ? targetWord : card.lemma
    };
  }

  const firstLetterHint = Array.from(targetWord)[0] ?? '';

  // 2a. Synonym hit in card.synonyms
  for (const syn of card.synonyms ?? []) {
    const normSyn = normalizeTrainerAnswer(syn);
    if (normSyn && normInput === normSyn) {
      return {
        verdict: 'synonym',
        matchedText: syn,
        synonymSource: 'card',
        firstLetterHint
      };
    }
  }

  // 2b. Synonym hit in another user card of same sourceLang with overlapping translation
  if (sameLangCards.length > 0) {
    const cardTranslations = extractTranslationTokens(card);
    for (const other of sameLangCards) {
      if (other.id === card.id) continue;
      if (!isSameBaseLang(other.sourceLang, card.sourceLang)) continue;
      const otherWord = normalizeTrainerAnswer(other.word);
      const otherLemma = normalizeTrainerAnswer(other.lemma || '');
      if (normInput === otherWord || (otherLemma && normInput === otherLemma)) {
        const otherTranslations = extractTranslationTokens(other);
        if (sharesTranslation(cardTranslations, otherTranslations)) {
          return {
            verdict: 'synonym',
            matchedText: other.word,
            synonymSource: 'vocabulary',
            firstLetterHint
          };
        }
      }
    }
  }

  // 3. Typo check (diacritic-only difference OR Damerau-Levenshtein = 1 for length >= 4)
  const targetsToCheck = [normWord];
  if (normLemma && normLemma !== normWord) {
    targetsToCheck.push(normLemma);
  }

  for (const target of targetsToCheck) {
    const diacriticFreeMatch =
      stripDiacritics(normInput) === stripDiacritics(target) && normInput !== target;
    const isOneEditTypo =
      Array.from(target).length >= 4 && damerauLevenshtein(normInput, target) === 1;

    if (diacriticFreeMatch || isOneEditTypo) {
      return {
        verdict: 'typo',
        matchedText: target === normWord ? targetWord : card.lemma,
        typoDiff: buildTypoDiff(rawInput.trim(), target === normWord ? targetWord : card.lemma)
      };
    }
  }

  // 4. Incorrect
  return {
    verdict: 'incorrect',
    firstLetterHint
  };
}
