import type { VocabularyCard } from '@langai/contracts';
import { isCardDue } from '@langai/storage';
import {
  SUPPORTED_LANGUAGES,
  formatShortLangCode,
  getLanguageLabel,
  isSameBaseLang,
  normalizeLanguageCode
} from '@langai/subtitle-kit';

export interface DynamicLanguageOption {
  code: string;
  shortCode: string;
  label: string;
  totalCount: number;
  dueCount: number;
  isMix?: boolean;
}

/**
 * Builds the dynamic language selector list for Trainer and Vocabulary:
 * - Always includes the Mix/All option first
 * - Always includes all configured `learningLangs` (defaults to `['en', 'sv']`)
 * - Automatically appends any other language from `SUPPORTED_LANGUAGES` (or custom code)
 *   ONLY when the vocabulary DB contains at least 1 saved card for that language.
 */
export function buildDynamicLanguageOptions(
  cards: readonly VocabularyCard[],
  learningLangs: readonly string[],
  mixLabel: string,
  now: Date = new Date()
): DynamicLanguageOption[] {
  const configured = (learningLangs.length > 0 ? learningLangs : ['en', 'sv'])
    .map((code) => normalizeLanguageCode(code))
    .filter((code) => code !== 'auto');

  const counts = new Map<string, { total: number; due: number }>();
  let totalAll = 0;
  let dueAll = 0;

  for (const card of cards) {
    const lang = normalizeLanguageCode(card.sourceLang || 'en');
    const code = lang === 'auto' ? 'en' : lang;
    const due = isCardDue(card, now);
    totalAll++;
    if (due) dueAll++;

    const prev = counts.get(code) ?? { total: 0, due: 0 };
    prev.total += 1;
    if (due) prev.due += 1;
    counts.set(code, prev);
  }

  const orderedCodes: string[] = [];
  const seen = new Set<string>();

  for (const code of configured) {
    if (!seen.has(code)) {
      seen.add(code);
      orderedCodes.push(code);
    }
  }

  // Append any other language that has >= 1 saved card, ordered by SUPPORTED_LANGUAGES first
  for (const opt of SUPPORTED_LANGUAGES) {
    const norm = normalizeLanguageCode(opt.code);
    if (!seen.has(norm) && (counts.get(norm)?.total ?? 0) > 0) {
      seen.add(norm);
      orderedCodes.push(norm);
    }
  }

  for (const [code, stat] of counts.entries()) {
    if (!seen.has(code) && stat.total > 0) {
      seen.add(code);
      orderedCodes.push(code);
    }
  }

  const options: DynamicLanguageOption[] = [
    {
      code: 'mix',
      shortCode: 'MIX',
      label: mixLabel,
      totalCount: totalAll,
      dueCount: dueAll,
      isMix: true
    }
  ];

  for (const code of orderedCodes) {
    const stat = counts.get(code) ?? { total: 0, due: 0 };
    options.push({
      code,
      shortCode: formatShortLangCode(code),
      label: getLanguageLabel(code),
      totalCount: stat.total,
      dueCount: stat.due
    });
  }

  return options;
}

export function filterCardsByLanguage(
  cards: readonly VocabularyCard[],
  langFilter: string
): VocabularyCard[] {
  if (!langFilter || langFilter === 'mix' || langFilter === 'all') {
    return [...cards];
  }
  return cards.filter((card) => isSameBaseLang(card.sourceLang || 'en', langFilter));
}
