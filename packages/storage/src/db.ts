import { openDB, type DBSchema, type IDBPDatabase, type IDBPObjectStore } from 'idb';
import {
  isValidTranslationText,
  migrateCardContexts,
  type AIExplanation,
  type LegacyVocabularyCardInput,
  type QuickTranslationResult,
  type SyncOutboxItem,
  type VocabularyCard,
  type WatchHistoryItem
} from '@langai/contracts';
import {
  mergeUniqueStrings,
  normalizeLemmaKey,
  resolveCardSourceLang
} from './cardFactory';
import {
  clearWebKvMemoryFallbackForTesting,
  getKeyValueStorageAdapter
} from './kvAdapter';

export interface KvMetaEntry {
  key: string;
  value: unknown;
  updatedAt: number;
}

export interface CardMediaEntry {
  key: string;
  blob: Blob;
  updatedAt: number;
}

export interface CachedSubtitleEntry {
  key: string;
  translations: Record<string, string>;
  updatedAt: number;
}

export interface CachedTranslationEntry {
  key: string;
  result: QuickTranslationResult;
  updatedAt: number;
}

export interface CachedAIEntry {
  key: string;
  explanation: AIExplanation;
  updatedAt: number;
}

interface LangAIDBSchema extends DBSchema {
  vocabulary_cards: {
    key: string;
    value: VocabularyCard;
    indexes: {
      due: string;
      source: string;
      mediaId: string;
      sourceLang: string;
      langLemma: [string, string];
    };
  };
  card_media: {
    key: string;
    value: CardMediaEntry;
  };
  subtitles: {
    key: string;
    value: CachedSubtitleEntry;
    indexes: {
      updatedAt: number;
    };
  };
  translations: {
    key: string;
    value: CachedTranslationEntry;
    indexes: {
      updatedAt: number;
    };
  };
  ai_explanations: {
    key: string;
    value: CachedAIEntry;
    indexes: {
      updatedAt: number;
    };
  };
  watch_history: {
    key: string;
    value: WatchHistoryItem;
    indexes: {
      videoId: string;
      lastWatchedAt: string;
    };
  };
  sync_outbox: {
    key: string;
    value: SyncOutboxItem;
    indexes: {
      createdAt: string;
      entityType: SyncOutboxItem['entityType'];
    };
  };
  kv_meta: {
    key: string;
    value: KvMetaEntry;
  };
}

export const DB_NAME = 'yt-lang-ai-cache';
export const DB_VERSION = 6;
export const SYNC_CURSOR_KEY = 'langai_sync_cursor';

export const TRANSLATION_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const TRANSLATION_CACHE_MAX_ENTRIES = 500;

export const SUBTITLE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const SUBTITLE_CACHE_MAX_ENTRIES = 200;

export const AI_EXPLANATION_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const AI_EXPLANATION_CACHE_MAX_ENTRIES = 500;

let dbPromise: Promise<IDBPDatabase<LangAIDBSchema>> | null = null;

type CacheStoreName = 'subtitles' | 'translations' | 'ai_explanations';

export function getDB(): Promise<IDBPDatabase<LangAIDBSchema>> {
  if (!dbPromise) {
    const opening = openDB<LangAIDBSchema>(DB_NAME, DB_VERSION, {
      async upgrade(db, oldVersion, _newVersion, tx) {
        if (!db.objectStoreNames.contains('vocabulary_cards')) {
          const vocabStore = db.createObjectStore('vocabulary_cards', { keyPath: 'id' });
          vocabStore.createIndex('due', 'fsrsState.due');
          vocabStore.createIndex('source', 'source');
          vocabStore.createIndex('mediaId', 'videoId');
          vocabStore.createIndex('sourceLang', 'sourceLang');
          vocabStore.createIndex('langLemma', ['sourceLang', 'normalizedLemma']);
        } else {
          const vocabStore = tx.objectStore('vocabulary_cards');
          if (!vocabStore.indexNames.contains('due')) {
            vocabStore.createIndex('due', 'fsrsState.due');
          }
          if (!vocabStore.indexNames.contains('source')) {
            vocabStore.createIndex('source', 'source');
          }
          if (!vocabStore.indexNames.contains('mediaId')) {
            vocabStore.createIndex('mediaId', 'videoId');
          }
          if (!vocabStore.indexNames.contains('sourceLang')) {
            vocabStore.createIndex('sourceLang', 'sourceLang');
          }
          if (!vocabStore.indexNames.contains('langLemma')) {
            vocabStore.createIndex('langLemma', ['sourceLang', 'normalizedLemma']);
          }

          if (oldVersion > 0 && oldVersion < 6) {
            let cursor = await vocabStore.openCursor();
            while (cursor) {
              const card = cursor.value as LegacyVocabularyCardInput;
              let baseCard: LegacyVocabularyCardInput = card;
              if (oldVersion < 3) {
                const lemma = (card.lemma || card.word || '').trim();
                const normalizedLemma =
                  card.normalizedLemma?.trim().toLowerCase() ||
                  normalizeLemmaKey(lemma || card.word);
                const surfaceForms = mergeUniqueStrings(card.surfaceForms, [card.word, lemma]);
                const synonyms = mergeUniqueStrings(card.synonyms, card.aiExplanation?.synonyms);
                const acceptedTranslations = mergeUniqueStrings(card.acceptedTranslations, [
                  card.translation,
                  card.aiExplanation?.contextualTranslation ?? ''
                ]);
                const rawSentence =
                  card.contextSentence || card.sentence || card.context || '';
                const sourceLang = resolveCardSourceLang(
                  card.sourceLang,
                  `${rawSentence} ${card.word || ''}`.trim()
                );

                baseCard = {
                  ...card,
                  lemma: lemma || card.word,
                  normalizedLemma,
                  surfaceForms,
                  synonyms,
                  acceptedTranslations,
                  sourceLang
                };
              }

              const upgraded: VocabularyCard = migrateCardContexts(baseCard);
              await cursor.update(upgraded);
              cursor = await cursor.continue();
            }
          }
        }

        if (!db.objectStoreNames.contains('card_media')) {
          db.createObjectStore('card_media', { keyPath: 'key' });
        }

        const cacheStores: CacheStoreName[] = ['subtitles', 'translations', 'ai_explanations'];
        for (const storeName of cacheStores) {
          if (!db.objectStoreNames.contains(storeName)) {
            const store = db.createObjectStore(storeName, { keyPath: 'key' });
            store.createIndex('updatedAt', 'updatedAt');
          } else {
            const store = tx.objectStore(storeName);
            if (!store.indexNames.contains('updatedAt')) {
              store.createIndex('updatedAt', 'updatedAt');
            }
          }
        }

        if (!db.objectStoreNames.contains('watch_history')) {
          const watchStore = db.createObjectStore('watch_history', { keyPath: 'id' });
          watchStore.createIndex('videoId', 'videoId');
          watchStore.createIndex('lastWatchedAt', 'lastWatchedAt');
        } else {
          const watchStore = tx.objectStore('watch_history');
          if (!watchStore.indexNames.contains('videoId')) {
            watchStore.createIndex('videoId', 'videoId');
          }
          if (!watchStore.indexNames.contains('lastWatchedAt')) {
            watchStore.createIndex('lastWatchedAt', 'lastWatchedAt');
          }
        }

        if (!db.objectStoreNames.contains('sync_outbox')) {
          const outboxStore = db.createObjectStore('sync_outbox', { keyPath: 'id' });
          outboxStore.createIndex('createdAt', 'createdAt');
          outboxStore.createIndex('entityType', 'entityType');
        } else {
          const outboxStore = tx.objectStore('sync_outbox');
          if (!outboxStore.indexNames.contains('createdAt')) {
            outboxStore.createIndex('createdAt', 'createdAt');
          }
          if (!outboxStore.indexNames.contains('entityType')) {
            outboxStore.createIndex('entityType', 'entityType');
          }
        }

        if (!db.objectStoreNames.contains('kv_meta')) {
          db.createObjectStore('kv_meta', { keyPath: 'key' });
        }
      },
      blocking(_currentVersion, _blockedVersion, event) {
        const target = event.target as IDBDatabase | null;
        try {
          target?.close();
        } catch {
          // Ignore close errors
        }
        if (dbPromise === wrapped) {
          dbPromise = null;
        }
      },
      terminated() {
        if (dbPromise === wrapped) {
          dbPromise = null;
        }
      }
    });

    const wrapped: Promise<IDBPDatabase<LangAIDBSchema>> = opening
      .then((db) => {
        db.addEventListener('versionchange', () => {
          try {
            db.close();
          } catch {
            // Ignore close errors
          }
          if (dbPromise === wrapped) {
            dbPromise = null;
          }
        });
        db.addEventListener('close', () => {
          if (dbPromise === wrapped) {
            dbPromise = null;
          }
        });
        return db;
      })
      .catch((err: unknown) => {
        if (dbPromise === wrapped) {
          dbPromise = null;
        }
        throw err;
      });

    dbPromise = wrapped;
  }
  return dbPromise;
}

let inMemorySyncCursor: string | null = null;

export function resetDBInstanceForTesting(): void {
  dbPromise = null;
  inMemorySyncCursor = null;
  clearWebKvMemoryFallbackForTesting();
}

export async function seedLegacyV3DatabaseForTesting(): Promise<void> {
  resetDBInstanceForTesting();
  const v3Db = await openDB(DB_NAME, 3, {
    upgrade(db) {
      const vocab = db.createObjectStore('vocabulary_cards', { keyPath: 'id' });
      vocab.createIndex('due', 'fsrsState.due');
      vocab.createIndex('source', 'source');
      vocab.createIndex('mediaId', 'videoId');
      vocab.createIndex('sourceLang', 'sourceLang');
      vocab.createIndex('langLemma', ['sourceLang', 'normalizedLemma']);
      db.createObjectStore('card_media', { keyPath: 'key' });
      db.createObjectStore('subtitles', { keyPath: 'key' }).createIndex('updatedAt', 'updatedAt');
      db.createObjectStore('translations', { keyPath: 'key' }).createIndex('updatedAt', 'updatedAt');
      db.createObjectStore('ai_explanations', { keyPath: 'key' }).createIndex(
        'updatedAt',
        'updatedAt'
      );
    }
  });
  v3Db.close();
}

// ---------------------------------------------------------------------------
// Media Blob conversion & storage
// ---------------------------------------------------------------------------

export function dataUrlToBlob(dataUrl: string): Blob {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match?.[2]) {
    throw new Error('Invalid base64 data URL');
  }
  const mimeType = match[1] || 'image/webp';
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const mimeType = blob.type || 'image/webp';
  return `data:${mimeType};base64,${btoa(binary)}`;
}

export async function saveCardMedia(key: string, dataUrlOrBlob: string | Blob): Promise<void> {
  const db = await getDB();
  const blob = typeof dataUrlOrBlob === 'string' ? dataUrlToBlob(dataUrlOrBlob) : dataUrlOrBlob;
  await db.put('card_media', {
    key,
    blob,
    updatedAt: Date.now()
  });
}

export async function getCardMediaBlob(key: string): Promise<Blob | null> {
  if (!key) return null;
  const db = await getDB();
  const entry = await db.get('card_media', key);
  return entry?.blob ?? null;
}

export async function getCardMediaDataUrl(key: string): Promise<string | null> {
  const blob = await getCardMediaBlob(key);
  if (!blob) return null;
  return blobToDataUrl(blob);
}

export async function deleteCardMedia(key: string): Promise<void> {
  if (!key) return;
  const db = await getDB();
  await db.delete('card_media', key);
}

// ---------------------------------------------------------------------------
// Vocabulary IndexedDB CRUD (O(1) single-card updates)
// ---------------------------------------------------------------------------

/**
 * Idempotently scans all `vocabulary_cards` records in IndexedDB and ensures
 * `contexts: WordContext[]` is populated without modifying FSRS progress.
 */
export async function migrateVocabularyCardsContextsInDB(): Promise<{
  total: number;
  migrated: number;
}> {
  const db = await getDB();
  const tx = db.transaction('vocabulary_cards', 'readwrite');
  let cursor = await tx.store.openCursor();
  let total = 0;
  let migrated = 0;

  while (cursor) {
    total += 1;
    const raw = cursor.value as LegacyVocabularyCardInput;
    const normalized = migrateCardContexts(raw);
    if (JSON.stringify(raw) !== JSON.stringify(normalized)) {
      await cursor.update(normalized);
      migrated += 1;
    }
    cursor = await cursor.continue();
  }

  await tx.done;
  return { total, migrated };
}

export async function getAllVocabularyCardsFromDB(): Promise<VocabularyCard[]> {
  const db = await getDB();
  const cards = await db.getAll('vocabulary_cards');
  return cards
    .map((card) => migrateCardContexts(card))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function getVocabularyCardFromDB(id: string): Promise<VocabularyCard | null> {
  const db = await getDB();
  const found = await db.get('vocabulary_cards', id);
  return found ? migrateCardContexts(found) : null;
}

export async function getVocabularyCardsByMediaIdFromDB(
  videoId: string
): Promise<VocabularyCard[]> {
  const db = await getDB();
  const cards = await db.getAllFromIndex('vocabulary_cards', 'mediaId', videoId);
  return cards.map((card) => migrateCardContexts(card));
}

export async function getVocabularyCardsByLangFromDB(
  sourceLang: string
): Promise<VocabularyCard[]> {
  const db = await getDB();
  const cards = await db.getAllFromIndex('vocabulary_cards', 'sourceLang', sourceLang);
  return cards.map((card) => migrateCardContexts(card));
}

export async function getVocabularyCardByLangLemmaFromDB(
  sourceLang: string,
  normalizedLemma: string
): Promise<VocabularyCard | null> {
  const db = await getDB();
  const found = await db.getFromIndex('vocabulary_cards', 'langLemma', [
    sourceLang,
    normalizedLemma
  ]);
  return found ? migrateCardContexts(found) : null;
}

export async function getDueVocabularyCardsFromDB(
  now: Date = new Date()
): Promise<VocabularyCard[]> {
  const db = await getDB();
  const cards = await db.getAllFromIndex(
    'vocabulary_cards',
    'due',
    IDBKeyRange.upperBound(now.toISOString())
  );
  return cards.map((card) => migrateCardContexts(card));
}

export async function putVocabularyCardInDB(
  card: VocabularyCard | LegacyVocabularyCardInput
): Promise<void> {
  const db = await getDB();
  await db.put('vocabulary_cards', migrateCardContexts(card));
}

export async function deleteVocabularyCardFromDB(cardId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['vocabulary_cards', 'card_media'], 'readwrite');
  const vocabStore = tx.objectStore('vocabulary_cards');
  const mediaStore = tx.objectStore('card_media');
  const existing = await vocabStore.get(cardId);
  await vocabStore.delete(cardId);
  const mediaKeys = new Set<string>();
  if (existing?.mediaBlobKey) {
    mediaKeys.add(existing.mediaBlobKey);
  }
  for (const ctx of existing?.contexts ?? []) {
    if (ctx.mediaBlobKey) {
      mediaKeys.add(ctx.mediaBlobKey);
    }
  }
  for (const enc of existing?.encounters ?? []) {
    if (enc.mediaBlobKey) {
      mediaKeys.add(enc.mediaBlobKey);
    }
  }
  for (const key of mediaKeys) {
    await mediaStore.delete(key);
  }
  await tx.done;
}

// ---------------------------------------------------------------------------
// Cursor-based cache eviction (zero store.getAll())
// ---------------------------------------------------------------------------

async function evictCacheStore<S extends CacheStoreName>(
  db: IDBPDatabase<LangAIDBSchema>,
  storeName: S,
  ttlMs: number,
  maxEntries: number,
  now: number
): Promise<void> {
  try {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName) as unknown as IDBPObjectStore<
      LangAIDBSchema,
      [S],
      S,
      'readwrite'
    >;
    const updatedAtIndex = store.index('updatedAt');

    // 1. Delete expired entries using upperBound on updatedAt
    const cutoff = now - ttlMs;
    if (cutoff > 0) {
      let expiredCursor = await updatedAtIndex.openCursor(IDBKeyRange.upperBound(cutoff, true));
      while (expiredCursor) {
        await expiredCursor.delete();
        expiredCursor = await expiredCursor.continue();
      }
    }

    // 2. Enforce max entry cap using ascending updatedAt cursor (oldest first)
    const count = await store.count();
    let excess = count - maxEntries;
    if (excess > 0) {
      let oldestCursor = await updatedAtIndex.openCursor();
      while (oldestCursor && excess > 0) {
        await oldestCursor.delete();
        excess--;
        oldestCursor = await oldestCursor.continue();
      }
    }

    await tx.done;
  } catch {
    // Ignore eviction errors
  }
}

// ---------------------------------------------------------------------------
// Translation, Subtitle Cue, and AI Explanation caches
// ---------------------------------------------------------------------------

export function buildTranslationCacheKey(
  sourceLang: string,
  nativeLang: string,
  text: string
): string {
  return `${sourceLang.toLowerCase()}:${nativeLang.toLowerCase()}:${text.trim().toLowerCase()}`;
}

export function buildAIExplanationCacheKey(
  videoId: string,
  cueId: string,
  target: string,
  nativeLang: string
): string {
  const normalizedTarget = target.trim().toLowerCase().replace(/\s+/g, ' ');
  return `${videoId}:${cueId}:${normalizedTarget}:${nativeLang.toLowerCase()}`;
}

export async function getCachedTranslation(
  key: string
): Promise<QuickTranslationResult | null> {
  const db = await getDB();
  const entry = await db.get('translations', key);
  if (!entry) return null;
  if (
    Date.now() - entry.updatedAt > TRANSLATION_CACHE_TTL_MS ||
    !isValidTranslationText(entry.result?.translation)
  ) {
    void db.delete('translations', key);
    return null;
  }
  return entry.result;
}

export async function setCachedTranslation(
  key: string,
  result: QuickTranslationResult
): Promise<void> {
  if (!isValidTranslationText(result?.translation)) return;
  const db = await getDB();
  const now = Date.now();
  await db.put('translations', {
    key,
    result,
    updatedAt: now
  });

  await evictCacheStore(
    db,
    'translations',
    TRANSLATION_CACHE_TTL_MS,
    TRANSLATION_CACHE_MAX_ENTRIES,
    now
  );
}

function buildSubtitleCueCacheKey(
  videoId: string,
  targetLang: string,
  provider = 'google',
  sourceLang?: string
): string {
  const normTarget = targetLang.trim().toLowerCase();
  const normSource = sourceLang?.trim().toLowerCase();
  if (normSource && normSource !== 'auto' && normSource !== 'unknown' && normSource !== 'und') {
    return `tr:${provider}:${videoId}:${normSource}:${normTarget}`;
  }
  return `tr:${provider}:${videoId}:${normTarget}`;
}

export async function getCachedCueTranslations(
  videoId: string,
  targetLang: string,
  provider = 'google',
  sourceLang?: string
): Promise<Record<string, string>> {
  if (!videoId || videoId === 'unknown' || !targetLang) return {};
  try {
    const db = await getDB();
    const key = buildSubtitleCueCacheKey(videoId, targetLang, provider, sourceLang);
    const entry = await db.get('subtitles', key);
    if (!entry?.translations) return {};
    if (Date.now() - entry.updatedAt > SUBTITLE_CACHE_TTL_MS) {
      void db.delete('subtitles', key);
      return {};
    }
    return Object.fromEntries(
      Object.entries(entry.translations).filter(([, tr]) => isValidTranslationText(tr))
    );
  } catch {
    return {};
  }
}

export async function saveCachedCueTranslations(
  videoId: string,
  targetLang: string,
  updates: Record<string, string>,
  provider = 'google',
  sourceLang?: string
): Promise<void> {
  if (!videoId || videoId === 'unknown' || !targetLang) return;
  const clean = Object.fromEntries(
    Object.entries(updates)
      .filter(([text, tr]) => Boolean(text) && isValidTranslationText(tr))
      .map(([text, tr]) => [text, tr.trim()])
  );
  if (Object.keys(clean).length === 0) return;

  try {
    const db = await getDB();
    const now = Date.now();
    const key = buildSubtitleCueCacheKey(videoId, targetLang, provider, sourceLang);
    const existing = await db.get('subtitles', key);
    const merged: Record<string, string> = {};
    if (existing?.translations) {
      for (const [k, v] of Object.entries(existing.translations)) {
        if (isValidTranslationText(v)) merged[k] = v;
      }
    }
    await db.put('subtitles', {
      key,
      translations: { ...merged, ...clean },
      updatedAt: now
    });

    await evictCacheStore(
      db,
      'subtitles',
      SUBTITLE_CACHE_TTL_MS,
      SUBTITLE_CACHE_MAX_ENTRIES,
      now
    );
  } catch {
    // Ignore
  }
}

export async function getCachedAIExplanation(key: string): Promise<AIExplanation | null> {
  const db = await getDB();
  const entry = await db.get('ai_explanations', key);
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > AI_EXPLANATION_CACHE_TTL_MS) {
    void db.delete('ai_explanations', key);
    return null;
  }
  return entry.explanation;
}

export async function setCachedAIExplanation(
  key: string,
  explanation: AIExplanation
): Promise<void> {
  const db = await getDB();
  const now = Date.now();
  await db.put('ai_explanations', {
    key,
    explanation,
    updatedAt: now
  });

  await evictCacheStore(
    db,
    'ai_explanations',
    AI_EXPLANATION_CACHE_TTL_MS,
    AI_EXPLANATION_CACHE_MAX_ENTRIES,
    now
  );
}

export async function clearAllCaches(): Promise<void> {
  const db = await getDB();
  await Promise.all([
    db.clear('subtitles'),
    db.clear('translations'),
    db.clear('ai_explanations')
  ]);
}

// ---------------------------------------------------------------------------
// Watch History IndexedDB CRUD (v4)
// ---------------------------------------------------------------------------

export async function putWatchHistoryInDB(item: WatchHistoryItem): Promise<void> {
  const db = await getDB();
  await db.put('watch_history', item);
}

export async function getAllWatchHistoryFromDB(): Promise<WatchHistoryItem[]> {
  const db = await getDB();
  const items = await db.getAll('watch_history');
  return items.sort(
    (a, b) => new Date(b.lastWatchedAt).getTime() - new Date(a.lastWatchedAt).getTime()
  );
}

export async function getWatchHistoryByVideoIdFromDB(
  videoId: string
): Promise<WatchHistoryItem | null> {
  if (!videoId) return null;
  const db = await getDB();
  return (await db.getFromIndex('watch_history', 'videoId', videoId)) ?? null;
}

// ---------------------------------------------------------------------------
// Sync Outbox IndexedDB CRUD & Sync Cursor (v4)
// ---------------------------------------------------------------------------

export async function enqueueSyncOutboxInDB(item: SyncOutboxItem): Promise<void> {
  const db = await getDB();
  await db.put('sync_outbox', item);
}

export async function getSyncOutboxFromDB(): Promise<SyncOutboxItem[]> {
  const db = await getDB();
  const items = await db.getAllFromIndex('sync_outbox', 'createdAt');
  return items;
}

export async function removeSyncOutboxItemsInDB(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDB();
  const tx = db.transaction('sync_outbox', 'readwrite');
  const store = tx.objectStore('sync_outbox');
  for (const id of ids) {
    await store.delete(id);
  }
  await tx.done;
}

export async function markSyncOutboxAttemptInDB(id: string, error: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('sync_outbox', 'readwrite');
  const store = tx.objectStore('sync_outbox');
  const existing = await store.get(id);
  if (existing) {
    await store.put({
      ...existing,
      attempts: (existing.attempts ?? 0) + 1,
      lastError: error
    });
  }
  await tx.done;
}

export async function getSyncCursor(): Promise<string | null> {
  try {
    const val = await getKeyValueStorageAdapter().get<unknown>(SYNC_CURSOR_KEY);
    return typeof val === 'string' && val.length > 0 ? val : null;
  } catch {
    return inMemorySyncCursor;
  }
}

export async function setSyncCursor(cursor: string | null): Promise<void> {
  const normalized = cursor && cursor.length > 0 ? cursor : null;
  inMemorySyncCursor = normalized;
  try {
    const adapter = getKeyValueStorageAdapter();
    if (normalized === null) {
      await adapter.remove(SYNC_CURSOR_KEY);
    } else {
      await adapter.set(SYNC_CURSOR_KEY, normalized);
    }
  } catch {
    // Fallback already updated in memory
  }
}
