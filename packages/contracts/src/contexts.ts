import type {
  AIExample,
  AIExplanation,
  CardEncounter,
  CardOriginDirection,
  FSRSState,
  VocabularyCard
} from './vocabulary';

export type WordContextSourceType = 'video' | 'web' | 'book' | 'manual';

export interface WordContext {
  /** Deterministic hash identifier used for deduplication across saves and sync. */
  id: string;
  /** Medium where the word was encountered (ready for video, web articles, books, and manual entries). */
  sourceType: WordContextSourceType;
  /** Original sentence or text fragment where the word appeared. */
  sentence: string;
  /** Optional translation of `sentence` in the learner's native language. */
  translation?: string;
  /** Observed surface word form in this context (e.g. 'sprang' for lemma 'springa'). */
  surfaceWord?: string;
  /** Canonical URL of the video, web page, or book resource. */
  sourceUrl?: string;
  /** Human-readable title of the video, web page, or book. */
  sourceTitle?: string;
  /** Platform/service identifier when applicable (e.g. 'youtube', 'universal'). */
  source?: string;
  /** Short human-readable badge label (e.g. 'YouTube', 'Universal'). */
  sourceLabel?: string;
  /** Media/video identifier when applicable. */
  videoId?: string;
  /** Playback position in seconds (for `'video'` contexts). */
  timestampSec?: number;
  /** Reading location, e.g. EPUB CFI or chapter/paragraph offset (for `'book'` / `'web'` contexts). */
  location?: string;
  /** Key referencing a screenshot/media blob in `card_media` or object storage. */
  mediaBlobKey?: string;
  /** ISO-8601 timestamp when this context was captured. */
  capturedAt: string;
}

/**
 * Backwards-compatible input shape accepted by migration, primary-context selectors,
 * and deterministic merge functions. Supports both v6+ cards (`contexts: WordContext[]`)
 * and legacy pre-v6 cards (flat `contextSentence` / `sentence` / `context` / `videoUrl` / `encounters`).
 */
export interface LegacyVocabularyCardInput
  extends Omit<VocabularyCard, 'contexts' | 'contextSentence' | 'contextTranslation'> {
  contexts?: readonly WordContext[];
  contextSentence?: string;
  contextTranslation?: string;
  /** Legacy alias for `contextSentence`. */
  sentence?: string;
  /** Legacy alias for `contextSentence`. */
  context?: string;
  /** Legacy alias for `sourceUrl`. */
  videoUrl?: string;
  /** Optional legacy reading location field. */
  location?: string;
  /** Optional explicit context sourceType on legacy/imported payloads. */
  sourceType?: WordContextSourceType;
}

export interface CreateWordContextInput {
  id?: string;
  sourceType?: WordContextSourceType;
  sentence: string;
  translation?: string;
  surfaceWord?: string;
  sourceUrl?: string;
  sourceTitle?: string;
  source?: string;
  sourceLabel?: string;
  videoId?: string;
  timestampSec?: number;
  location?: string;
  mediaBlobKey?: string;
  capturedAt?: string | number;
}

export interface MergeWordContextsOptions {
  maxContexts?: number;
  toleranceSec?: number;
}

export const CONTEXT_TIMESTAMP_TOLERANCE_SEC = 5;
export const MAX_WORD_CONTEXTS = 50;
export const MAX_MERGED_ENCOUNTERS = 25;

const VALID_SOURCE_TYPES: ReadonlySet<WordContextSourceType> = new Set([
  'video',
  'web',
  'book',
  'manual'
]);

const TIMESTAMP_QUERY_PARAMS: ReadonlySet<string> = new Set([
  't',
  'start',
  'time_continue',
  'langai_t'
]);

function fnv1a32(input: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function hashDeterministic64Hex(input: string): string {
  const normalized = input.normalize('NFC');
  const high = fnv1a32(normalized, 0x811c9dc5);
  const low = fnv1a32(`langai:${normalized}`, 0x9e3779b9);
  return `${high}${low}`;
}

export function normalizeCapturedAtIso(
  raw: string | number | undefined | null,
  fallbackIso = '1970-01-01T00:00:00.000Z'
): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Support both epoch milliseconds and epoch seconds (< 1e11 => seconds)
    const ms = raw > 0 && raw < 100_000_000_000 ? raw * 1000 : raw;
    const date = new Date(ms);
    if (!Number.isNaN(date.getTime())) {
      return date.toISOString();
    }
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed) {
      const parsed = Date.parse(trimmed);
      if (!Number.isNaN(parsed)) {
        return new Date(parsed).toISOString();
      }
      const numeric = Number(trimmed);
      if (Number.isFinite(numeric)) {
        return normalizeCapturedAtIso(numeric, fallbackIso);
      }
    }
  }
  const fallbackMs = Date.parse(fallbackIso);
  return Number.isNaN(fallbackMs)
    ? '1970-01-01T00:00:00.000Z'
    : new Date(fallbackMs).toISOString();
}

function parseTimestampMs(iso: string | undefined): number {
  if (!iso) {
    return Number.NaN;
  }
  return Date.parse(iso);
}

/**
 * Normalizes a sentence for context deduplication:
 * Unicode NFC, lowercased, smart-apostrophes unified, punctuation stripped, whitespace collapsed.
 */
export function normalizeContextSentence(sentence: string): string {
  const trimmed = (sentence ?? '').normalize('NFC').trim().toLowerCase();
  if (!trimmed) {
    return '';
  }
  const unified = trimmed.replace(/[’`´]/g, "'");
  const stripped = unified
    .replace(/[^\p{L}\p{N}'\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped || unified.replace(/\s+/g, ' ');
}

function stripTimestampHash(rawHash: string): string {
  if (!rawHash || rawHash === '#') {
    return '';
  }
  const body = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;
  if (/^(?:t|langai_t)=/i.test(body)) {
    return '';
  }
  if (body.includes('=')) {
    const parts = body
      .split('&')
      .filter((segment) => {
        const eqIdx = segment.indexOf('=');
        const key = (eqIdx === -1 ? segment : segment.slice(0, eqIdx)).trim().toLowerCase();
        return !TIMESTAMP_QUERY_PARAMS.has(key);
      });
    return parts.length > 0 ? `#${parts.join('&')}` : '';
  }
  return rawHash;
}

function extractYouTubeVideoIdFromUrl(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase().replace(/^(?:www\.|m\.|music\.)/, '');
  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0];
    return seg ? seg.trim() : null;
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const v = parsed.searchParams.get('v');
    if (v && v.trim()) {
      return v.trim();
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && parts[1]) {
      return parts[1].trim();
    }
  }
  return null;
}

/**
 * Computes a normalized source identity for deduplicating contexts from the same media/page/book,
 * stripping volatile playback timestamp query/hash parameters (`?t=42s`, `#langai_t=42`, etc.).
 */
export function normalizeContextSourceIdentity(
  ctx: Partial<
    Pick<WordContext, 'sourceType' | 'sourceUrl' | 'videoId' | 'source' | 'sourceTitle'>
  >
): string {
  const rawUrl = ctx.sourceUrl?.trim();
  const rawVideoId = ctx.videoId?.trim();
  const rawSource = ctx.source?.trim().toLowerCase();

  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      const ytId = extractYouTubeVideoIdFromUrl(parsed);
      if (ytId) {
        return `youtube:${ytId}`;
      }

      const entries: Array<[string, string]> = [];
      parsed.searchParams.forEach((value, key) => {
        if (!TIMESTAMP_QUERY_PARAMS.has(key.toLowerCase())) {
          entries.push([key, value]);
        }
      });
      entries.sort(([kA, vA], [kB, vB]) =>
        kA !== kB ? (kA < kB ? -1 : 1) : vA < vB ? -1 : vA > vB ? 1 : 0
      );

      const cleanSearch =
        entries.length > 0
          ? `?${entries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
          : '';
      const cleanPath =
        parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, '') : parsed.pathname;
      const cleanHash = stripTimestampHash(parsed.hash);
      return `${parsed.protocol.toLowerCase()}//${parsed.host.toLowerCase()}${cleanPath}${cleanSearch}${cleanHash}`;
    } catch {
      return rawUrl.toLowerCase();
    }
  }

  if (rawSource === 'youtube' && rawVideoId) {
    return `youtube:${rawVideoId}`;
  }
  if (rawVideoId) {
    return `video:${rawSource ? `${rawSource}:` : ''}${rawVideoId.toLowerCase()}`;
  }
  if (ctx.sourceTitle?.trim()) {
    return `title:${ctx.sourceTitle.trim().toLowerCase()}`;
  }
  return '';
}

export function inferWordContextSourceType(params: {
  sourceType?: string;
  source?: string;
  videoId?: string;
  sourceUrl?: string;
  timestampSec?: number;
  location?: string;
}): WordContextSourceType {
  if (
    params.sourceType &&
    VALID_SOURCE_TYPES.has(params.sourceType as WordContextSourceType)
  ) {
    return params.sourceType as WordContextSourceType;
  }
  const src = params.source?.trim().toLowerCase() ?? '';
  if (src === 'book' || src === 'epub' || Boolean(params.location?.trim())) {
    return 'book';
  }
  if (src === 'web' || src === 'article' || src === 'reader') {
    return 'web';
  }
  if (
    src === 'manual' &&
    !params.videoId?.trim() &&
    !params.sourceUrl?.trim() &&
    !(typeof params.timestampSec === 'number' && params.timestampSec > 0)
  ) {
    return 'manual';
  }
  if (
    !src &&
    !params.videoId?.trim() &&
    !params.sourceUrl?.trim() &&
    !(typeof params.timestampSec === 'number' && params.timestampSec > 0)
  ) {
    return 'manual';
  }
  return 'video';
}

export function computeWordContextId(
  ctx: Pick<
    WordContext,
    | 'sourceType'
    | 'sentence'
    | 'sourceUrl'
    | 'videoId'
    | 'source'
    | 'sourceTitle'
    | 'timestampSec'
    | 'location'
  >
): string {
  const normSentence = normalizeContextSentence(ctx.sentence);
  const normSource = normalizeContextSourceIdentity(ctx);
  let positionPart = 'pos:none';
  if (
    ctx.sourceType === 'video' &&
    typeof ctx.timestampSec === 'number' &&
    Number.isFinite(ctx.timestampSec)
  ) {
    positionPart = `t:${Math.max(0, Math.floor(ctx.timestampSec))}`;
  } else if (ctx.location?.trim()) {
    positionPart = `loc:${ctx.location.trim()}`;
  }
  const payload = `${ctx.sourceType}|${normSource}|${normSentence}|${positionPart}`;
  return `ctx_${hashDeterministic64Hex(payload)}`;
}

export function createWordContext(input: CreateWordContextInput): WordContext {
  const sourceType = inferWordContextSourceType({
    sourceType: input.sourceType,
    source: input.source,
    videoId: input.videoId,
    sourceUrl: input.sourceUrl,
    timestampSec: input.timestampSec,
    location: input.location
  });

  const sentence = (input.sentence ?? '').trim();
  const translation = input.translation?.trim() || undefined;
  const surfaceWord = input.surfaceWord?.trim() || undefined;
  const sourceUrl = input.sourceUrl?.trim() || undefined;
  const sourceTitle = input.sourceTitle?.trim() || undefined;
  const source = input.source?.trim() || undefined;
  const sourceLabel = input.sourceLabel?.trim() || undefined;
  const videoId = input.videoId?.trim() || undefined;
  const location = input.location?.trim() || undefined;
  const mediaBlobKey = input.mediaBlobKey?.trim() || undefined;

  const hasValidTimestamp =
    typeof input.timestampSec === 'number' && Number.isFinite(input.timestampSec);
  const timestampSec =
    hasValidTimestamp && (sourceType === 'video' || (input.timestampSec as number) > 0)
      ? Math.max(0, Math.floor(input.timestampSec as number))
      : undefined;

  const capturedAt = normalizeCapturedAtIso(input.capturedAt);

  const baseForHash = {
    sourceType,
    sentence,
    sourceUrl,
    videoId,
    source,
    sourceTitle,
    timestampSec,
    location
  };

  const id = computeWordContextId(baseForHash);

  return {
    id,
    sourceType,
    sentence,
    ...(translation !== undefined ? { translation } : {}),
    ...(surfaceWord !== undefined ? { surfaceWord } : {}),
    ...(sourceUrl !== undefined ? { sourceUrl } : {}),
    ...(sourceTitle !== undefined ? { sourceTitle } : {}),
    ...(source !== undefined ? { source } : {}),
    ...(sourceLabel !== undefined ? { sourceLabel } : {}),
    ...(videoId !== undefined ? { videoId } : {}),
    ...(timestampSec !== undefined ? { timestampSec } : {}),
    ...(location !== undefined ? { location } : {}),
    ...(mediaBlobKey !== undefined ? { mediaBlobKey } : {}),
    capturedAt
  };
}

function areSameVideoResource(a: WordContext, b: WordContext): boolean {
  const idA = normalizeContextSourceIdentity(a);
  const idB = normalizeContextSourceIdentity(b);
  if (idA && idB && idA === idB) {
    return true;
  }
  const vidA = a.videoId?.trim();
  const vidB = b.videoId?.trim();
  if (vidA && vidB && vidA === vidB) {
    const srcA = a.source?.trim().toLowerCase() ?? '';
    const srcB = b.source?.trim().toLowerCase() ?? '';
    if (!srcA || !srcB || srcA === srcB) {
      return true;
    }
  }
  return !idA && !idB;
}

/**
 * Checks whether two `WordContext` records represent the same word encounter:
 * - Same `sourceType`
 * - Same normalized sentence
 * - Same normalized source resource (`sourceUrl` without timestamp params, or `videoId`)
 * - Within `toleranceSec` for `'video'` timestamps (so re-clicking the same subtitle frame never duplicates),
 *   or matching `location` for `'book'` / `'web'` when both specify a location.
 */
export function areWordContextsDuplicate(
  a: WordContext,
  b: WordContext,
  toleranceSec: number = CONTEXT_TIMESTAMP_TOLERANCE_SEC
): boolean {
  if (a.sourceType !== b.sourceType) {
    return false;
  }

  const sentA = normalizeContextSentence(a.sentence);
  const sentB = normalizeContextSentence(b.sentence);
  if (sentA !== sentB) {
    return false;
  }

  if (a.sourceType === 'video') {
    if (!areSameVideoResource(a, b)) {
      return false;
    }
    if (
      typeof a.timestampSec === 'number' &&
      Number.isFinite(a.timestampSec) &&
      typeof b.timestampSec === 'number' &&
      Number.isFinite(b.timestampSec)
    ) {
      return Math.abs(a.timestampSec - b.timestampSec) <= Math.max(0, toleranceSec);
    }
    return true;
  }

  const idA = normalizeContextSourceIdentity(a);
  const idB = normalizeContextSourceIdentity(b);
  if (idA !== idB) {
    return false;
  }

  const locA = a.location?.trim() ?? '';
  const locB = b.location?.trim() ?? '';
  if (locA && locB && locA !== locB) {
    return false;
  }

  return true;
}

function pickCanonicalRichestString(a: string, b: string): string {
  const aTrim = (a ?? '').trim();
  const bTrim = (b ?? '').trim();
  if (aTrim && !bTrim) {
    return aTrim;
  }
  if (bTrim && !aTrim) {
    return bTrim;
  }
  if (!aTrim && !bTrim) {
    return '';
  }
  if (aTrim.length !== bTrim.length) {
    return bTrim.length > aTrim.length ? bTrim : aTrim;
  }
  return aTrim <= bTrim ? aTrim : bTrim;
}

function pickCanonicalOptionalString(a?: string, b?: string): string | undefined {
  const chosen = pickCanonicalRichestString(a ?? '', b ?? '');
  return chosen.length > 0 ? chosen : undefined;
}

function pickEarlierIso(a: string, b: string): string {
  const aMs = parseTimestampMs(a);
  const bMs = parseTimestampMs(b);
  const aValid = !Number.isNaN(aMs);
  const bValid = !Number.isNaN(bMs);
  if (aValid && !bValid) {
    return a;
  }
  if (bValid && !aValid) {
    return b;
  }
  if (aValid && bValid && aMs !== bMs) {
    return aMs < bMs ? a : b;
  }
  if (!a) return b;
  if (!b) return a;
  return a <= b ? a : b;
}

function pickLaterIso(a: string, b: string): string {
  const aMs = parseTimestampMs(a);
  const bMs = parseTimestampMs(b);
  const aValid = !Number.isNaN(aMs);
  const bValid = !Number.isNaN(bMs);
  if (aValid && !bValid) {
    return a;
  }
  if (bValid && !aValid) {
    return b;
  }
  if (aValid && bValid && aMs !== bMs) {
    return bMs > aMs ? b : a;
  }
  if (!a) return b;
  if (!b) return a;
  return b >= a ? b : a;
}

function mergeDuplicateWordContexts(a: WordContext, b: WordContext): WordContext {
  let timestampSec: number | undefined;
  if (typeof a.timestampSec === 'number' && typeof b.timestampSec === 'number') {
    timestampSec = Math.min(a.timestampSec, b.timestampSec);
  } else {
    timestampSec = a.timestampSec ?? b.timestampSec;
  }

  return createWordContext({
    sourceType: a.sourceType,
    sentence: pickCanonicalRichestString(a.sentence, b.sentence),
    translation: pickCanonicalOptionalString(a.translation, b.translation),
    surfaceWord: pickCanonicalOptionalString(a.surfaceWord, b.surfaceWord),
    sourceUrl: pickCanonicalOptionalString(a.sourceUrl, b.sourceUrl),
    sourceTitle: pickCanonicalOptionalString(a.sourceTitle, b.sourceTitle),
    source: pickCanonicalOptionalString(a.source, b.source),
    sourceLabel: pickCanonicalOptionalString(a.sourceLabel, b.sourceLabel),
    videoId: pickCanonicalOptionalString(a.videoId, b.videoId),
    timestampSec,
    location: pickCanonicalOptionalString(a.location, b.location),
    mediaBlobKey: pickCanonicalOptionalString(a.mediaBlobKey, b.mediaBlobKey),
    capturedAt: pickEarlierIso(a.capturedAt, b.capturedAt)
  });
}

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareContextsForClustering(a: WordContext, b: WordContext): number {
  const typeCmp = compareLex(a.sourceType, b.sourceType);
  if (typeCmp !== 0) return typeCmp;

  const sentCmp = compareLex(
    normalizeContextSentence(a.sentence),
    normalizeContextSentence(b.sentence)
  );
  if (sentCmp !== 0) return sentCmp;

  const tsA = typeof a.timestampSec === 'number' ? a.timestampSec : -1;
  const tsB = typeof b.timestampSec === 'number' ? b.timestampSec : -1;
  if (tsA !== tsB) return tsA - tsB;

  const idCmp = compareLex(
    normalizeContextSourceIdentity(a),
    normalizeContextSourceIdentity(b)
  );
  if (idCmp !== 0) return idCmp;

  const locCmp = compareLex(a.location ?? '', b.location ?? '');
  if (locCmp !== 0) return locCmp;

  const capMsA = parseTimestampMs(a.capturedAt);
  const capMsB = parseTimestampMs(b.capturedAt);
  const safeCapA = Number.isNaN(capMsA) ? 0 : capMsA;
  const safeCapB = Number.isNaN(capMsB) ? 0 : capMsB;
  if (safeCapA !== safeCapB) return safeCapA - safeCapB;

  const capStrCmp = compareLex(a.capturedAt, b.capturedAt);
  if (capStrCmp !== 0) return capStrCmp;

  const hashCmp = compareLex(a.id, b.id);
  if (hashCmp !== 0) return hashCmp;

  return compareLex(JSON.stringify(a), JSON.stringify(b));
}

function compareContextsForDisplay(a: WordContext, b: WordContext): number {
  const aMs = parseTimestampMs(a.capturedAt);
  const bMs = parseTimestampMs(b.capturedAt);
  const safeA = Number.isNaN(aMs) ? 0 : aMs;
  const safeB = Number.isNaN(bMs) ? 0 : bMs;
  if (safeB !== safeA) {
    return safeB - safeA;
  }
  const isoCmp = compareLex(b.capturedAt, a.capturedAt);
  if (isoCmp !== 0) {
    return isoCmp;
  }
  return compareLex(a.id, b.id);
}

/**
 * Deterministically merges, deduplicates, sorts (newest `capturedAt` first),
 * and caps `WordContext` lists. Strictly commutative and idempotent.
 */
export function mergeWordContexts(
  a: readonly WordContext[] | undefined,
  b: readonly WordContext[] | undefined = [],
  options: MergeWordContextsOptions = {}
): WordContext[] {
  const maxContexts = Math.max(1, options.maxContexts ?? MAX_WORD_CONTEXTS);
  const toleranceSec = options.toleranceSec ?? CONTEXT_TIMESTAMP_TOLERANCE_SEC;

  const normalizedPool: WordContext[] = [];
  for (const raw of [...(a ?? []), ...(b ?? [])]) {
    if (!raw || typeof raw.sentence !== 'string') {
      continue;
    }
    const cleanSentence = raw.sentence.trim();
    if (!cleanSentence) {
      continue;
    }
    normalizedPool.push(
      createWordContext({
        id: raw.id,
        sourceType: raw.sourceType,
        sentence: cleanSentence,
        translation: raw.translation,
        surfaceWord: raw.surfaceWord,
        sourceUrl: raw.sourceUrl,
        sourceTitle: raw.sourceTitle,
        source: raw.source,
        sourceLabel: raw.sourceLabel,
        videoId: raw.videoId,
        timestampSec: raw.timestampSec,
        location: raw.location,
        mediaBlobKey: raw.mediaBlobKey,
        capturedAt: raw.capturedAt
      })
    );
  }

  if (normalizedPool.length === 0) {
    return [];
  }

  normalizedPool.sort(compareContextsForClustering);

  const deduplicated: WordContext[] = [];
  for (const candidate of normalizedPool) {
    let matchedIdx = -1;
    for (let i = 0; i < deduplicated.length; i += 1) {
      if (areWordContextsDuplicate(deduplicated[i], candidate, toleranceSec)) {
        matchedIdx = i;
        break;
      }
    }
    if (matchedIdx >= 0) {
      deduplicated[matchedIdx] = mergeDuplicateWordContexts(
        deduplicated[matchedIdx],
        candidate
      );
    } else {
      deduplicated.push(candidate);
    }
  }

  deduplicated.sort(compareContextsForDisplay);
  return deduplicated.slice(0, maxContexts);
}

function encounterToWordContext(
  enc: CardEncounter,
  fallbackCapturedAt: string
): WordContext | null {
  const sentence = (enc.contextSentence ?? '').trim();
  if (!sentence) {
    return null;
  }
  return createWordContext({
    sourceType: inferWordContextSourceType({
      source: enc.source,
      videoId: enc.videoId,
      sourceUrl: enc.sourceUrl,
      timestampSec: enc.timestampSec
    }),
    sentence,
    translation: enc.contextTranslation,
    surfaceWord: enc.surfaceWord,
    sourceUrl: enc.sourceUrl,
    sourceTitle: enc.videoTitle,
    source: enc.source,
    sourceLabel: enc.sourceLabel,
    videoId: enc.videoId,
    timestampSec: enc.timestampSec,
    mediaBlobKey: enc.mediaBlobKey,
    capturedAt: normalizeCapturedAtIso(enc.createdAt, fallbackCapturedAt)
  });
}

function extractLegacyFlatContext(
  card: VocabularyCard | LegacyVocabularyCardInput
): WordContext | null {
  const legacy = card as LegacyVocabularyCardInput;
  const rawSentence =
    legacy.contextSentence ?? legacy.sentence ?? legacy.context ?? '';
  const sentence = typeof rawSentence === 'string' ? rawSentence.trim() : '';
  if (!sentence) {
    return null;
  }

  const rawSourceUrl = card.sourceUrl ?? legacy.videoUrl;
  const sourceUrl = typeof rawSourceUrl === 'string' ? rawSourceUrl.trim() : undefined;
  const rawSourceTitle = card.sourceTitle || card.videoTitle;
  const sourceTitle =
    typeof rawSourceTitle === 'string' ? rawSourceTitle.trim() : undefined;
  const capturedAt = normalizeCapturedAtIso(card.createdAt);

  return createWordContext({
    sourceType: inferWordContextSourceType({
      sourceType: legacy.sourceType,
      source: card.source,
      videoId: card.videoId,
      sourceUrl,
      timestampSec: card.timestampSec,
      location: legacy.location
    }),
    sentence,
    translation:
      typeof legacy.contextTranslation === 'string'
        ? legacy.contextTranslation
        : undefined,
    surfaceWord: card.word,
    sourceUrl,
    sourceTitle,
    source: card.source,
    sourceLabel: card.sourceLabel,
    videoId: card.videoId,
    timestampSec: card.timestampSec,
    location: legacy.location,
    mediaBlobKey: card.mediaBlobKey,
    capturedAt
  });
}

/**
 * Returns the normalized `WordContext[]` list for a card, seamlessly falling back
 * to legacy `encounters` and flat `contextSentence` / `sentence` / `context` / `videoUrl` fields
 * when `card.contexts` has not yet been populated.
 */
export function getCardContexts(
  card: VocabularyCard | LegacyVocabularyCardInput | null | undefined
): WordContext[] {
  if (!card) {
    return [];
  }

  const legacy = card as LegacyVocabularyCardInput;
  if (Array.isArray(legacy.contexts)) {
    if (legacy.contexts.length > 0) {
      return mergeWordContexts(legacy.contexts);
    }
    // Explicit empty `contexts: []` with no legacy fields -> return empty array
    const fallbackFlat = extractLegacyFlatContext(card);
    const hasEncounters = Array.isArray(card.encounters) && card.encounters.length > 0;
    if (!fallbackFlat && !hasEncounters) {
      return [];
    }
  }

  const extracted: WordContext[] = [];
  const fallbackCapturedAt = normalizeCapturedAtIso(card.createdAt);

  if (Array.isArray(card.encounters)) {
    for (const enc of card.encounters) {
      if (!enc) continue;
      const ctx = encounterToWordContext(enc, fallbackCapturedAt);
      if (ctx) {
        extracted.push(ctx);
      }
    }
  }

  const flatCtx = extractLegacyFlatContext(card);
  if (flatCtx) {
    extracted.push(flatCtx);
  }

  return mergeWordContexts(extracted);
}

/**
 * Unified selector returning a card's primary (most recent) `WordContext`,
 * or `null` if the card has no recorded context.
 */
export function getPrimaryContext(
  card: VocabularyCard | LegacyVocabularyCardInput | null | undefined
): WordContext | null {
  const contexts = getCardContexts(card);
  return contexts[0] ?? null;
}

/**
 * Idempotently migrates a legacy or partially-populated card so `card.contexts`
 * is always a normalized `WordContext[]` without losing data or resetting `fsrsState`.
 */
export function migrateCardContexts(
  rawCard: VocabularyCard | LegacyVocabularyCardInput
): VocabularyCard {
  const legacy = rawCard as LegacyVocabularyCardInput;
  const contexts = getCardContexts(rawCard);
  const primary = contexts[0] ?? null;

  const fallbackSentence =
    typeof legacy.contextSentence === 'string'
      ? legacy.contextSentence
      : typeof legacy.sentence === 'string'
        ? legacy.sentence
        : typeof legacy.context === 'string'
          ? legacy.context
          : '';
  const fallbackTranslation =
    typeof legacy.contextTranslation === 'string' ? legacy.contextTranslation : '';
  const fallbackUrl =
    typeof rawCard.sourceUrl === 'string' && rawCard.sourceUrl.trim()
      ? rawCard.sourceUrl.trim()
      : typeof legacy.videoUrl === 'string' && legacy.videoUrl.trim()
        ? legacy.videoUrl.trim()
        : undefined;

  const contextSentence = primary ? primary.sentence : fallbackSentence;
  const contextTranslation = primary
    ? (primary.translation ?? fallbackTranslation)
    : fallbackTranslation;
  const sourceUrl = primary?.sourceUrl ?? fallbackUrl;
  const videoTitle = rawCard.videoTitle || primary?.sourceTitle || '';
  const sourceTitle = rawCard.sourceTitle ?? (primary?.sourceTitle || (videoTitle || undefined));
  const videoId = rawCard.videoId || primary?.videoId || '';
  const timestampSec =
    typeof rawCard.timestampSec === 'number' && Number.isFinite(rawCard.timestampSec)
      ? rawCard.timestampSec
      : (primary?.timestampSec ?? 0);

  const rest: Record<string, unknown> = { ...(rawCard as unknown as Record<string, unknown>) };
  delete rest.sentence;
  delete rest.context;
  delete rest.videoUrl;
  delete rest.location;
  delete rest.sourceType;

  return {
    ...(rest as unknown as Omit<VocabularyCard, 'contexts'>),
    contexts,
    contextSentence,
    contextTranslation,
    videoId,
    videoTitle,
    timestampSec,
    ...(sourceUrl ? { sourceUrl } : {}),
    ...(sourceTitle !== undefined ? { sourceTitle } : {})
  };
}

// ---------------------------------------------------------------------------
// Commutative & Idempotent Word Entry Merge (`mergeWordEntry`)
// ---------------------------------------------------------------------------

function mergeCanonicalStringList(
  ...lists: Array<readonly string[] | undefined | null>
): string[] {
  const byLower = new Map<string, string>();
  for (const list of lists) {
    if (!list) continue;
    for (const raw of list) {
      if (typeof raw !== 'string') continue;
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      const prev = byLower.get(key);
      if (prev === undefined || trimmed < prev) {
        byLower.set(key, trimmed);
      }
    }
  }
  return Array.from(byLower.entries())
    .sort(([kA, vA], [kB, vB]) => (kA !== kB ? compareLex(kA, kB) : compareLex(vA, vB)))
    .map(([, val]) => val);
}

function isConcreteLangCode(code: string | undefined): boolean {
  const trimmed = (code ?? '').trim().toLowerCase();
  return (
    trimmed.length > 0 &&
    trimmed !== 'auto' &&
    trimmed !== 'unknown' &&
    trimmed !== 'und'
  );
}

function pickCanonicalLangCode(a: string, b: string): string {
  const aConcrete = isConcreteLangCode(a);
  const bConcrete = isConcreteLangCode(b);
  if (aConcrete && !bConcrete) return a.trim();
  if (bConcrete && !aConcrete) return b.trim();
  return pickCanonicalRichestString(a, b);
}

function normalizeAiExamples(
  a: readonly AIExample[] | undefined,
  b: readonly AIExample[] | undefined
): AIExample[] | undefined {
  const combined = [...(a ?? []), ...(b ?? [])];
  if (combined.length === 0) {
    return undefined;
  }
  const bySource = new Map<string, AIExample>();
  for (const item of combined) {
    if (!item || typeof item.source !== 'string') continue;
    const src = item.source.trim();
    if (!src) continue;
    const tr = (item.translation ?? '').trim();
    const key = src.toLowerCase();
    const prev = bySource.get(key);
    if (!prev) {
      bySource.set(key, { source: src, translation: tr });
    } else {
      bySource.set(key, {
        source: pickCanonicalRichestString(prev.source, src),
        translation: pickCanonicalRichestString(prev.translation, tr)
      });
    }
  }
  if (bySource.size === 0) {
    return undefined;
  }
  return Array.from(bySource.entries())
    .sort(([kA], [kB]) => compareLex(kA, kB))
    .map(([, ex]) => ex);
}

function mergeAiExplanationsCanonical(
  a: AIExplanation | null | undefined,
  b: AIExplanation | null | undefined
): AIExplanation | null {
  if (!a && !b) {
    return null;
  }
  const left = a ?? b!;
  const right = b ?? a!;

  const mergedSynonyms = mergeCanonicalStringList(left.synonyms, right.synonyms);
  const mergedExamples = normalizeAiExamples(left.examples, right.examples);
  const literalStr = pickCanonicalOptionalString(
    typeof left.literalTranslation === 'string' ? left.literalTranslation : undefined,
    typeof right.literalTranslation === 'string' ? right.literalTranslation : undefined
  );
  const hasNullLiteral =
    literalStr === undefined &&
    (left.literalTranslation === null || right.literalTranslation === null);

  const grammarNote = pickCanonicalOptionalString(left.grammarNote, right.grammarNote);
  const nuanceExplanation = pickCanonicalOptionalString(
    left.nuanceExplanation,
    right.nuanceExplanation
  );
  const grammarBreakdown = pickCanonicalOptionalString(
    left.grammarBreakdown,
    right.grammarBreakdown
  );
  const exampleSentence = pickCanonicalOptionalString(
    left.exampleSentence,
    right.exampleSentence
  );
  const exampleTranslation = pickCanonicalOptionalString(
    left.exampleTranslation,
    right.exampleTranslation
  );
  const culturalNote = pickCanonicalOptionalString(left.culturalNote, right.culturalNote);

  return {
    lemma: pickCanonicalRichestString(left.lemma, right.lemma),
    partOfSpeech: pickCanonicalRichestString(left.partOfSpeech, right.partOfSpeech),
    contextualTranslation: pickCanonicalRichestString(
      left.contextualTranslation,
      right.contextualTranslation
    ),
    ...(literalStr !== undefined
      ? { literalTranslation: literalStr }
      : hasNullLiteral
        ? { literalTranslation: null }
        : {}),
    ...(grammarNote !== undefined ? { grammarNote } : {}),
    ...(nuanceExplanation !== undefined ? { nuanceExplanation } : {}),
    ...(grammarBreakdown !== undefined ? { grammarBreakdown } : {}),
    ...(mergedExamples !== undefined ? { examples: mergedExamples } : {}),
    ...(exampleSentence !== undefined ? { exampleSentence } : {}),
    ...(exampleTranslation !== undefined ? { exampleTranslation } : {}),
    ...(culturalNote !== undefined ? { culturalNote } : {}),
    ...(mergedSynonyms.length > 0 ? { synonyms: mergedSynonyms } : {})
  };
}

function isBrandNewFsrsState(s: FSRSState): boolean {
  return (
    s.state === 0 &&
    s.reps === 0 &&
    s.lapses === 0 &&
    s.learning_steps === 0 &&
    s.stability === 0 &&
    !s.last_review
  );
}

function cloneFsrsState(s: FSRSState): FSRSState {
  return {
    due: s.due,
    stability: s.stability,
    difficulty: s.difficulty,
    elapsed_days: s.elapsed_days,
    scheduled_days: s.scheduled_days,
    learning_steps: s.learning_steps,
    reps: s.reps,
    lapses: s.lapses,
    state: s.state,
    ...(s.last_review !== undefined ? { last_review: s.last_review } : {})
  };
}

function compareFsrsStates(a: FSRSState, b: FSRSState): number {
  if (a.reps !== b.reps) {
    return a.reps - b.reps;
  }

  const aReviewMs = parseTimestampMs(a.last_review);
  const bReviewMs = parseTimestampMs(b.last_review);
  const aHasReview = !Number.isNaN(aReviewMs);
  const bHasReview = !Number.isNaN(bReviewMs);
  if (aHasReview !== bHasReview) {
    return aHasReview ? 1 : -1;
  }
  if (aHasReview && bHasReview && aReviewMs !== bReviewMs) {
    return aReviewMs - bReviewMs;
  }

  const aBrandNew = isBrandNewFsrsState(a);
  const bBrandNew = isBrandNewFsrsState(b);
  if (aBrandNew !== bBrandNew) {
    return aBrandNew ? -1 : 1;
  }

  // If BOTH cards are completely unreviewed State.New cards, keep the earlier `due`
  // so re-saving a word never postpones its initial due timestamp.
  if (aBrandNew && bBrandNew) {
    const earlierDue = pickEarlierIso(a.due, b.due);
    if (a.due !== b.due) {
      return earlierDue === a.due ? 1 : -1;
    }
    return 0;
  }

  if (a.stability !== b.stability) {
    return a.stability - b.stability;
  }
  if (a.state !== b.state) {
    return a.state - b.state;
  }

  const aDueMs = parseTimestampMs(a.due);
  const bDueMs = parseTimestampMs(b.due);
  if (!Number.isNaN(aDueMs) && !Number.isNaN(bDueMs) && aDueMs !== bDueMs) {
    return aDueMs - bDueMs;
  }
  if (a.scheduled_days !== b.scheduled_days) {
    return a.scheduled_days - b.scheduled_days;
  }
  if (a.elapsed_days !== b.elapsed_days) {
    return a.elapsed_days - b.elapsed_days;
  }
  if (a.lapses !== b.lapses) {
    return a.lapses - b.lapses;
  }
  if (a.learning_steps !== b.learning_steps) {
    return a.learning_steps - b.learning_steps;
  }
  if (a.difficulty !== b.difficulty) {
    return a.difficulty - b.difficulty;
  }
  return compareLex(a.due, b.due);
}

function pickBetterFsrsState(a: FSRSState, b: FSRSState): FSRSState {
  return compareFsrsStates(b, a) > 0 ? cloneFsrsState(b) : cloneFsrsState(a);
}

function pickCanonicalIdAndCreatedAt(
  a: { id: string; createdAt: string },
  b: { id: string; createdAt: string }
): { id: string; createdAt: string } {
  const createdAt = pickEarlierIso(a.createdAt, b.createdAt);
  const aMs = parseTimestampMs(a.createdAt);
  const bMs = parseTimestampMs(b.createdAt);
  const aValid = !Number.isNaN(aMs);
  const bValid = !Number.isNaN(bMs);

  const aId = a.id.trim();
  const bId = b.id.trim();
  if (!aId) return { id: bId, createdAt };
  if (!bId) return { id: aId, createdAt };

  if (aValid && bValid && aMs !== bMs) {
    return { id: aMs < bMs ? aId : bId, createdAt };
  }
  if (aValid && !bValid) {
    return { id: aId, createdAt };
  }
  if (bValid && !aValid) {
    return { id: bId, createdAt };
  }
  if (a.createdAt !== b.createdAt) {
    return { id: a.createdAt < b.createdAt ? aId : bId, createdAt };
  }
  return { id: aId <= bId ? aId : bId, createdAt };
}

function encounterSemanticKey(enc: CardEncounter): string {
  return `${enc.videoId}|${Math.round(enc.timestampSec)}|${enc.surfaceWord.trim().toLowerCase()}`;
}

function enrichEncounterCanonical(a: CardEncounter, b: CardEncounter): CardEncounter {
  const createdAt = pickLaterIso(a.createdAt, b.createdAt);
  const aMs = parseTimestampMs(a.createdAt);
  const bMs = parseTimestampMs(b.createdAt);
  let id: string;
  if (!Number.isNaN(aMs) && !Number.isNaN(bMs) && aMs !== bMs) {
    id = bMs > aMs ? b.id : a.id;
  } else {
    id = a.id <= b.id ? a.id : b.id;
  }
  const sourceLabel = pickCanonicalOptionalString(a.sourceLabel, b.sourceLabel);
  const sourceUrl = pickCanonicalOptionalString(a.sourceUrl, b.sourceUrl);
  const mediaBlobKey = pickCanonicalOptionalString(a.mediaBlobKey, b.mediaBlobKey);

  return {
    id,
    surfaceWord: pickCanonicalRichestString(a.surfaceWord, b.surfaceWord),
    contextSentence: pickCanonicalRichestString(a.contextSentence, b.contextSentence),
    contextTranslation: pickCanonicalRichestString(
      a.contextTranslation,
      b.contextTranslation
    ),
    videoId: pickCanonicalRichestString(a.videoId, b.videoId),
    videoTitle: pickCanonicalRichestString(a.videoTitle, b.videoTitle),
    timestampSec: Math.min(a.timestampSec, b.timestampSec),
    source: pickCanonicalRichestString(a.source, b.source),
    ...(sourceLabel !== undefined ? { sourceLabel } : {}),
    ...(sourceUrl !== undefined ? { sourceUrl } : {}),
    ...(mediaBlobKey !== undefined ? { mediaBlobKey } : {}),
    createdAt
  };
}

function mergeEncountersCanonical(
  aEncounters: readonly CardEncounter[] | undefined,
  bEncounters: readonly CardEncounter[] | undefined
): CardEncounter[] | undefined {
  const combined: CardEncounter[] = [...(aEncounters ?? []), ...(bEncounters ?? [])];
  if (combined.length === 0) {
    return undefined;
  }

  combined.sort((a, b) => {
    const aMs = parseTimestampMs(a.createdAt);
    const bMs = parseTimestampMs(b.createdAt);
    const safeA = Number.isNaN(aMs) ? 0 : aMs;
    const safeB = Number.isNaN(bMs) ? 0 : bMs;
    if (safeB !== safeA) {
      return safeB - safeA;
    }
    const isoCmp = compareLex(b.createdAt, a.createdAt);
    if (isoCmp !== 0) {
      return isoCmp;
    }
    return compareLex(a.id, b.id);
  });

  const merged: CardEncounter[] = [];
  const byId = new Map<string, number>();
  const bySemanticKey = new Map<string, number>();

  for (const enc of combined) {
    const existingIdIdx = byId.get(enc.id);
    const semKey = encounterSemanticKey(enc);
    const existingSemIdx = bySemanticKey.get(semKey);
    const matchIdx = existingIdIdx ?? existingSemIdx;

    if (matchIdx !== undefined) {
      const updated = enrichEncounterCanonical(merged[matchIdx], enc);
      merged[matchIdx] = updated;
      byId.set(enc.id, matchIdx);
      byId.set(updated.id, matchIdx);
      bySemanticKey.set(semKey, matchIdx);
      bySemanticKey.set(encounterSemanticKey(updated), matchIdx);
      continue;
    }

    const nextIdx = merged.length;
    const normalized: CardEncounter = {
      id: enc.id,
      surfaceWord: enc.surfaceWord,
      contextSentence: enc.contextSentence,
      contextTranslation: enc.contextTranslation,
      videoId: enc.videoId,
      videoTitle: enc.videoTitle,
      timestampSec: enc.timestampSec,
      source: enc.source,
      ...(enc.sourceLabel?.trim() ? { sourceLabel: enc.sourceLabel.trim() } : {}),
      ...(enc.sourceUrl?.trim() ? { sourceUrl: enc.sourceUrl.trim() } : {}),
      ...(enc.mediaBlobKey?.trim() ? { mediaBlobKey: enc.mediaBlobKey.trim() } : {}),
      createdAt: enc.createdAt
    };
    merged.push(normalized);
    byId.set(normalized.id, nextIdx);
    bySemanticKey.set(semKey, nextIdx);
  }

  merged.sort((a, b) => {
    const aMs = parseTimestampMs(a.createdAt);
    const bMs = parseTimestampMs(b.createdAt);
    const safeA = Number.isNaN(aMs) ? 0 : aMs;
    const safeB = Number.isNaN(bMs) ? 0 : bMs;
    if (safeB !== safeA) {
      return safeB - safeA;
    }
    const isoCmp = compareLex(b.createdAt, a.createdAt);
    if (isoCmp !== 0) {
      return isoCmp;
    }
    return compareLex(a.id, b.id);
  });

  return merged.slice(0, MAX_MERGED_ENCOUNTERS);
}

function pickCanonicalOriginDirection(
  a?: CardOriginDirection,
  b?: CardOriginDirection
): CardOriginDirection | undefined {
  if (!a) return b;
  if (!b) return a;
  if (a === b) return a;
  return 'from-foreign';
}

function pickCanonicalScreenshot(
  a?: string | null,
  b?: string | null
): string | null | undefined {
  const chosenStr = pickCanonicalOptionalString(
    typeof a === 'string' ? a : undefined,
    typeof b === 'string' ? b : undefined
  );
  if (chosenStr !== undefined) {
    return chosenStr;
  }
  if (a === null || b === null) {
    return null;
  }
  return undefined;
}

/**
 * Pure, deterministic, commutative, and idempotent merge of two word entries
 * (`mergeWordEntry(a, b)` deep-equals `mergeWordEntry(b, a)` and `mergeWordEntry(merged, b)` deep-equals `merged`):
 * - Never overwrites or drops existing contexts; deduplicates and appends new contexts in `contexts[]` (newest first).
 * - Never resets FSRS scheduling state or review statistics.
 * - Preserves all surface forms, synonyms, accepted translations, and richest AI explanation fields.
 */
export function mergeWordEntry(
  existing: VocabularyCard | LegacyVocabularyCardInput,
  incoming: VocabularyCard | LegacyVocabularyCardInput
): VocabularyCard {
  const left = migrateCardContexts(existing);
  const right = migrateCardContexts(incoming);

  const mergedContexts = mergeWordContexts(left.contexts, right.contexts);
  const primary = mergedContexts[0] ?? null;

  const { id, createdAt } = pickCanonicalIdAndCreatedAt(left, right);
  const aiExplanation = mergeAiExplanationsCanonical(left.aiExplanation, right.aiExplanation);
  const fsrsState = pickBetterFsrsState(left.fsrsState, right.fsrsState);

  const lemma = pickCanonicalRichestString(left.lemma, right.lemma);
  const normalizedLemma = pickCanonicalRichestString(
    left.normalizedLemma,
    right.normalizedLemma
  );
  const word =
    primary?.surfaceWord?.trim() || pickCanonicalRichestString(left.word, right.word);
  const translation = pickCanonicalRichestString(left.translation, right.translation);

  const leftForms =
    left.surfaceForms && left.surfaceForms.length > 0
      ? left.surfaceForms
      : [left.word, left.lemma];
  const rightForms =
    right.surfaceForms && right.surfaceForms.length > 0
      ? right.surfaceForms
      : [right.word, right.lemma];
  const surfaceForms = mergeCanonicalStringList(leftForms, rightForms);
  const synonyms = mergeCanonicalStringList(
    left.synonyms,
    right.synonyms,
    aiExplanation?.synonyms
  ).filter((syn) => syn.toLowerCase() !== normalizedLemma.toLowerCase());
  const acceptedTranslations = mergeCanonicalStringList(
    left.acceptedTranslations,
    right.acceptedTranslations,
    [left.translation, right.translation]
  );

  const partOfSpeech = pickCanonicalOptionalString(
    left.partOfSpeech ?? aiExplanation?.partOfSpeech,
    right.partOfSpeech ?? aiExplanation?.partOfSpeech
  );
  const originDirection = pickCanonicalOriginDirection(
    left.originDirection,
    right.originDirection
  );
  const mergedEncounters = mergeEncountersCanonical(left.encounters, right.encounters);

  const contextSentence =
    primary?.sentence ??
    pickCanonicalRichestString(left.contextSentence, right.contextSentence);
  const contextTranslation =
    primary?.translation ??
    pickCanonicalRichestString(left.contextTranslation, right.contextTranslation);
  const videoId =
    primary?.videoId ?? pickCanonicalRichestString(left.videoId, right.videoId);
  const videoTitle =
    primary?.sourceTitle ?? pickCanonicalRichestString(left.videoTitle, right.videoTitle);
  const timestampSec =
    primary?.timestampSec ??
    (left.timestampSec > 0 && right.timestampSec > 0
      ? Math.min(left.timestampSec, right.timestampSec)
      : left.timestampSec || right.timestampSec || 0);

  const source =
    primary?.source ?? pickCanonicalRichestString(left.source, right.source);
  const sourceLabel =
    primary?.sourceLabel ?? pickCanonicalOptionalString(left.sourceLabel, right.sourceLabel);
  const sourceUrl =
    primary?.sourceUrl ?? pickCanonicalOptionalString(left.sourceUrl, right.sourceUrl);
  const sourceTitle =
    primary?.sourceTitle ?? pickCanonicalOptionalString(left.sourceTitle, right.sourceTitle);
  const mediaBlobKey =
    primary?.mediaBlobKey ?? pickCanonicalOptionalString(left.mediaBlobKey, right.mediaBlobKey);
  const screenshotBase64 = pickCanonicalScreenshot(
    left.screenshotBase64,
    right.screenshotBase64
  );

  const sourceLang = pickCanonicalLangCode(left.sourceLang, right.sourceLang);
  const nativeLang = pickCanonicalLangCode(left.nativeLang, right.nativeLang);

  return {
    id,
    word,
    lemma,
    normalizedLemma,
    surfaceForms,
    synonyms,
    acceptedTranslations,
    ...(partOfSpeech !== undefined ? { partOfSpeech } : {}),
    ...(originDirection !== undefined ? { originDirection } : {}),
    ...(mergedEncounters !== undefined ? { encounters: mergedEncounters } : {}),
    contexts: mergedContexts,
    translation,
    aiExplanation,
    contextSentence,
    contextTranslation,
    videoId,
    videoTitle,
    timestampSec,
    ...(mediaBlobKey !== undefined ? { mediaBlobKey } : {}),
    ...(screenshotBase64 !== undefined ? { screenshotBase64 } : {}),
    sourceLang,
    nativeLang,
    createdAt,
    fsrsState,
    source,
    ...(sourceLabel !== undefined ? { sourceLabel } : {}),
    ...(sourceUrl !== undefined ? { sourceUrl } : {}),
    ...(sourceTitle !== undefined ? { sourceTitle } : {})
  };
}
