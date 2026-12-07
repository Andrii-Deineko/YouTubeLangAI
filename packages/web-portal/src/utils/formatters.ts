import type { LexiconEntry, LexiconSource } from '@langai/contracts';

export interface HighlightSegment {
  text: string;
  highlight: boolean;
}

/**
 * Formats seconds into `[MM:SS]` or `[H:MM:SS]` when >= 3600 seconds.
 */
export function formatTimestampMMSS(seconds: number): string {
  const safeSeconds = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const secs = safeSeconds % 60;

  const pad2 = (n: number): string => String(n).padStart(2, '0');

  if (hours > 0) {
    return `[${hours}:${pad2(minutes)}:${pad2(secs)}]`;
  }
  return `[${pad2(minutes)}:${pad2(secs)}]`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Splits a sentence into plain and highlighted segments matching `surfaceWord`
 * case-insensitively without mutating original casing.
 */
export function splitSentenceWithHighlight(
  sentence: string,
  surfaceWord: string
): HighlightSegment[] {
  if (!sentence) {
    return [];
  }

  const target = surfaceWord.trim();
  if (!target) {
    return [{ text: sentence, highlight: false }];
  }

  const escaped = escapeRegExp(target);
  const boundaryRegex = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu');
  const fallbackRegex = new RegExp(escaped, 'giu');

  const regex = boundaryRegex.test(sentence) ? boundaryRegex : fallbackRegex;
  regex.lastIndex = 0;

  const segments: HighlightSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null = regex.exec(sentence);

  while (match !== null) {
    const matchText = match[0];
    if (matchText.length === 0) {
      break;
    }

    if (match.index > lastIndex) {
      segments.push({
        text: sentence.slice(lastIndex, match.index),
        highlight: false
      });
    }

    segments.push({
      text: matchText,
      highlight: true
    });

    lastIndex = match.index + matchText.length;
    match = regex.exec(sentence);
  }

  if (lastIndex < sentence.length) {
    segments.push({
      text: sentence.slice(lastIndex),
      highlight: false
    });
  }

  return segments.length > 0 ? segments : [{ text: sentence, highlight: false }];
}

const ARTICLE_GENDERS = new Set(['en', 'ett', 'der', 'die', 'das', 'le', 'la', 'el']);

/**
 * Formats grammatical inflection forms into a concise middle-dot separated line,
 * e.g. `en förutsättning · förutsättningen · förutsättningar · förutsättningarna`.
 */
export function formatFormsLine(entry: LexiconEntry): string {
  const seen = new Set<string>();
  const orderedForms: string[] = [];

  const pushUnique = (value: string): void => {
    const trimmed = value.trim();
    if (!trimmed) {
      return;
    }
    const key = trimmed.toLocaleLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      orderedForms.push(trimmed);
    }
  };

  if (entry.forms.length > 0) {
    pushUnique(entry.lemma);
    for (const item of entry.forms) {
      pushUnique(item.form);
    }
  } else if (entry.gender?.trim() && entry.lemma.trim()) {
    pushUnique(entry.lemma);
  }

  if (orderedForms.length === 0) {
    return '';
  }

  const gender = entry.gender?.trim();
  if (gender && ARTICLE_GENDERS.has(gender.toLocaleLowerCase())) {
    const first = orderedForms[0];
    const prefix = `${gender} `;
    if (!first.toLocaleLowerCase().startsWith(prefix.toLocaleLowerCase())) {
      orderedForms[0] = `${gender} ${first}`;
    }
  }

  return orderedForms.join(' · ');
}

/**
 * Formats a LexiconSource and optional corpus name for editorial attribution.
 */
export function formatSourceAttribution(source: LexiconSource, corpus?: string): string {
  switch (source) {
    case 'folkets':
      return 'Folkets lexikon';
    case 'kaikki':
      return 'Kaikki';
    case 'wordnet':
      return 'WordNet';
    case 'korp':
      return corpus ? `Språkbanken ${corpus}` : 'Språkbanken SUC3';
    case 'seed':
      return 'Lexicon';
  }
}

/**
 * Formats an ISO date string into a concise editorial YYYY-MM-DD HH:MM representation.
 */
export function formatEditorialDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  const yyyy = parsed.getFullYear();
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const dd = String(parsed.getDate()).padStart(2, '0');
  const hh = String(parsed.getHours()).padStart(2, '0');
  const min = String(parsed.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}
