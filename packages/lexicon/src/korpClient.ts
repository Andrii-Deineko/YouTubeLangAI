import type { LexiconExample } from '@langai/contracts';
import { normalizeLemma } from './normalizer';

export interface KorpClientOptions {
  corpus?: string;
  limit?: number;
  fetchFn?: typeof fetch;
  baseUrl?: string;
  timeoutMs?: number;
}

const DEFAULT_KORP_BASE_URL = 'https://ws.spraakbanken.gu.se/ws/korp/v8/query';
const DEFAULT_KORP_CORPUS = 'SUC3';
const DEFAULT_KORP_LIMIT = 5;
const DEFAULT_KORP_TIMEOUT_MS = 8000;

interface KorpToken {
  word?: unknown;
}

interface KorpKwicItem {
  tokens?: unknown;
}

interface KorpResponse {
  kwic?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function escapeCqpValue(value: string): string {
  return value.replace(/[\\".*+?^${}()|[\]]/g, '\\$&');
}

const NO_SPACE_BEFORE = new Set([
  '.',
  ',',
  ';',
  ':',
  '!',
  '?',
  ')',
  ']',
  '}',
  '»',
  '”',
  '’',
  '%',
]);

const NO_SPACE_AFTER = new Set(['(', '[', '{', '«', '“', '‘']);

export function joinKorpTokens(tokens: readonly string[]): string {
  let result = '';
  let prevToken = '';
  let insideDoubleQuote = false;

  for (const raw of tokens) {
    const token = raw.trim();
    if (!token) continue;

    if (token === '"') {
      if (!insideDoubleQuote) {
        if (result.length > 0 && !NO_SPACE_AFTER.has(prevToken)) {
          result += ' ';
        }
        result += '"';
        insideDoubleQuote = true;
      } else {
        result += '"';
        insideDoubleQuote = false;
      }
      prevToken = token;
      continue;
    }

    const needsSpace =
      result.length > 0 &&
      !NO_SPACE_BEFORE.has(token) &&
      !NO_SPACE_AFTER.has(prevToken) &&
      !(prevToken === '"' && insideDoubleQuote);

    if (needsSpace) {
      result += ' ';
    }
    result += token;
    prevToken = token;
  }

  return result.replace(/\s+/g, ' ').trim();
}

export async function fetchKorpExamples(
  lemma: string,
  options: KorpClientOptions = {}
): Promise<LexiconExample[]> {
  const cleanedLemma = normalizeLemma(lemma);
  if (!cleanedLemma) return [];

  const corpus = options.corpus?.trim() || DEFAULT_KORP_CORPUS;
  const limit = Math.max(1, Math.min(options.limit ?? DEFAULT_KORP_LIMIT, 50));
  const baseUrl = options.baseUrl?.trim() || DEFAULT_KORP_BASE_URL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_KORP_TIMEOUT_MS;
  const fetchImpl = options.fetchFn ?? globalThis.fetch;

  if (typeof fetchImpl !== 'function') {
    return [];
  }

  const cqp = `[lemma contains "${escapeCqpValue(cleanedLemma)}"]`;
  const url = new URL(baseUrl);
  url.searchParams.set('corpus', corpus);
  url.searchParams.set('cqp', cqp);
  url.searchParams.set('start', '0');
  url.searchParams.set('end', String(limit - 1));
  url.searchParams.set('defaultcontext', '1 sentence');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      return [];
    }

    const data: unknown = await response.json();
    if (!isRecord(data)) return [];
    const kwic = (data as KorpResponse).kwic;
    if (!Array.isArray(kwic)) return [];

    const seen = new Set<string>();
    const examples: LexiconExample[] = [];

    for (const rawItem of kwic) {
      if (!isRecord(rawItem)) continue;
      const item = rawItem as KorpKwicItem;
      if (!Array.isArray(item.tokens)) continue;

      const words: string[] = [];
      for (const rawToken of item.tokens) {
        if (!isRecord(rawToken)) continue;
        const w = (rawToken as KorpToken).word;
        if (typeof w === 'string' && w.trim().length > 0) {
          words.push(w);
        }
      }

      const sentence = joinKorpTokens(words);
      if (!sentence) continue;

      const dedupeKey = normalizeLemma(sentence);
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      examples.push({
        sourceText: sentence,
        source: 'korp',
        corpus,
      });

      if (examples.length >= limit) {
        break;
      }
    }

    return examples;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
