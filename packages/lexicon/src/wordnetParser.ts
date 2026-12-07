import type {
  LexiconEntry,
  LexiconExample,
  LexiconSense,
} from '@langai/contracts';
import {
  buildLexiconEntryId,
  mergeLexiconEntries,
  normalizeLemma,
} from './normalizer';

interface RawWordnetRecord {
  lemma?: unknown;
  word?: unknown;
  pos?: unknown;
  partOfSpeech?: unknown;
  definition?: unknown;
  definitions?: unknown;
  synonyms?: unknown;
  examples?: unknown;
}

const WORDNET_POS_MAP: Record<string, string> = {
  n: 'noun',
  v: 'verb',
  a: 'adj',
  s: 'adj',
  r: 'adv',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const str = asNonEmptyString(item);
    if (str) out.push(str);
  }
  return out;
}

function normalizePos(raw?: string): string | undefined {
  if (!raw) return undefined;
  const lower = raw.trim().toLowerCase();
  return WORDNET_POS_MAP[lower] ?? lower;
}

function convertRecord(
  record: RawWordnetRecord,
  updatedAt: string,
  fallbackLemma?: string
): LexiconEntry | null {
  const lemma =
    asNonEmptyString(record.lemma) ??
    asNonEmptyString(record.word) ??
    asNonEmptyString(fallbackLemma);
  if (!lemma) return null;

  const partOfSpeech = normalizePos(
    asNonEmptyString(record.pos) ?? asNonEmptyString(record.partOfSpeech)
  );

  const definitions = asStringArray(record.definitions);
  const singleDefinition = asNonEmptyString(record.definition);
  if (singleDefinition && !definitions.includes(singleDefinition)) {
    definitions.unshift(singleDefinition);
  }

  const synonyms = asStringArray(record.synonyms).filter(
    (syn) => normalizeLemma(syn) !== normalizeLemma(lemma)
  );

  const exampleStrings = asStringArray(record.examples);
  const examples: LexiconExample[] = exampleStrings.map((sourceText) => ({
    sourceText,
    source: 'wordnet',
  }));

  const senses: LexiconSense[] = definitions.map((definition) => ({
    definition,
    translations: [],
    examples,
    ...(synonyms.length > 0 ? { synonyms } : {}),
  }));

  return {
    id: buildLexiconEntryId('en', lemma),
    lang: 'en',
    lemma,
    normalizedLemma: normalizeLemma(lemma),
    ...(partOfSpeech ? { partOfSpeech } : {}),
    forms: [],
    translations: {},
    senses,
    synonyms,
    idioms: [],
    examples,
    sources: ['wordnet'],
    updatedAt,
  };
}

function extractRecordsFromParsed(
  parsed: unknown,
  updatedAt: string
): LexiconEntry[] {
  const entries: LexiconEntry[] = [];

  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (!isRecord(item)) continue;
      const entry = convertRecord(item as RawWordnetRecord, updatedAt);
      if (entry) entries.push(entry);
    }
    return entries;
  }

  if (!isRecord(parsed)) return entries;

  // Wrapper formats: { entries: [...] } | { words: [...] } | { synsets: [...] }
  for (const wrapperKey of ['entries', 'words', 'synsets']) {
    const candidate = parsed[wrapperKey];
    if (Array.isArray(candidate)) {
      return extractRecordsFromParsed(candidate, updatedAt);
    }
  }

  // Single record format: { lemma, pos, definitions, ... }
  if (asNonEmptyString(parsed.lemma) || asNonEmptyString(parsed.word)) {
    const single = convertRecord(parsed as RawWordnetRecord, updatedAt);
    if (single) entries.push(single);
    return entries;
  }

  // Map format keyed by lemma: { "abandon": { pos, definitions, ... } }
  for (const [key, val] of Object.entries(parsed)) {
    if (!isRecord(val)) continue;
    const entry = convertRecord(val as RawWordnetRecord, updatedAt, key);
    if (entry) entries.push(entry);
  }

  return entries;
}

export function parseWordnetJson(raw: string): LexiconEntry[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  const updatedAt = new Date().toISOString();
  const collected: LexiconEntry[] = [];

  try {
    const parsed: unknown = JSON.parse(trimmed);
    collected.push(...extractRecordsFromParsed(parsed, updatedAt));
  } catch {
    // Fallback to JSONL format
    const lines = trimmed.split(/\r?\n/);
    for (const line of lines) {
      const cleanLine = line.trim();
      if (!cleanLine) continue;
      try {
        const parsedLine: unknown = JSON.parse(cleanLine);
        collected.push(...extractRecordsFromParsed(parsedLine, updatedAt));
      } catch {
        // Skip invalid lines
      }
    }
  }

  const mergedById = new Map<string, LexiconEntry>();
  for (const entry of collected) {
    const existing = mergedById.get(entry.id);
    mergedById.set(entry.id, existing ? mergeLexiconEntries(existing, entry) : entry);
  }

  return Array.from(mergedById.values());
}
