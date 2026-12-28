import {
  migrateCardContexts,
  type SyncCardRecord,
  type SyncOutboxItem,
  type SyncPullResponse,
  type SyncPushPayload,
  type SyncPushResponse,
  type VocabularyCard,
  type WatchHistoryItem
} from '@langai/contracts';
import type { AuthClient } from './authClient';
import { mergeVocabularyCards } from './cardMerge';
import { ApiError, assertOkJson, normalizeServerUrl, resolveFetch } from './http';

const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_BASE_RETRY_DELAY_MS = 250;
const MAX_PULL_PAGES = 100;

export interface SyncStorageAdapter {
  getOutbox(): Promise<SyncOutboxItem[]>;
  enqueueOutbox(item: SyncOutboxItem): Promise<void>;
  removeOutboxItems(ids: string[]): Promise<void>;
  markOutboxAttempt(id: string, error: string): Promise<void>;
  getCursor(): Promise<string | null>;
  setCursor(cursor: string): Promise<void>;
  getAllCards(): Promise<VocabularyCard[]>;
  upsertCard(card: VocabularyCard): Promise<void>;
  deleteCard(cardId: string): Promise<void>;
  getAllWatchHistory(): Promise<WatchHistoryItem[]>;
  upsertWatchHistory(item: WatchHistoryItem): Promise<void>;
}

export interface SyncEngineOptions {
  serverUrl: string;
  authClient: Pick<AuthClient, 'getValidAccessToken'>;
  storage: SyncStorageAdapter;
  clientId?: string;
  fetchFn?: typeof fetch;
  maxRetries?: number;
  baseRetryDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

interface DeleteCardPayload {
  cardId: string;
  deletedAt: string;
}

export class SyncEngine {
  private readonly baseUrl: string;
  private readonly authClient: Pick<AuthClient, 'getValidAccessToken'>;
  private readonly storage: SyncStorageAdapter;
  private readonly clientId?: string;
  private readonly fetchFn: typeof fetch;
  private readonly maxRetries: number;
  private readonly baseRetryDelayMs: number;
  private readonly sleepFn: (ms: number) => Promise<void>;
  private outboxSequence = 0;

  constructor(options: SyncEngineOptions) {
    this.baseUrl = normalizeServerUrl(options.serverUrl);
    this.authClient = options.authClient;
    this.storage = options.storage;
    this.clientId = options.clientId;
    this.fetchFn = resolveFetch(options.fetchFn);
    this.maxRetries = Math.max(1, options.maxRetries ?? DEFAULT_MAX_RETRIES);
    this.baseRetryDelayMs = Math.max(0, options.baseRetryDelayMs ?? DEFAULT_BASE_RETRY_DELAY_MS);
    this.sleepFn =
      options.sleepFn ??
      ((ms: number) =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, ms);
        }));
  }

  async queueCardUpsert(card: VocabularyCard): Promise<void> {
    const now = new Date().toISOString();
    const record: SyncCardRecord = {
      card,
      updatedAt: now,
      deletedAt: null
    };
    await this.storage.enqueueOutbox({
      id: this.nextOutboxId('card-upsert', card.id),
      entityType: 'card',
      entityId: card.id,
      operation: 'upsert',
      payload: record,
      createdAt: now,
      attempts: 0
    });
  }

  async queueCardDelete(cardId: string): Promise<void> {
    const now = new Date().toISOString();
    const payload: DeleteCardPayload = {
      cardId,
      deletedAt: now
    };
    await this.storage.enqueueOutbox({
      id: this.nextOutboxId('card-delete', cardId),
      entityType: 'card',
      entityId: cardId,
      operation: 'delete',
      payload,
      createdAt: now,
      attempts: 0
    });
  }

  async queueWatchHistoryUpsert(item: WatchHistoryItem): Promise<void> {
    const now = new Date().toISOString();
    await this.storage.enqueueOutbox({
      id: this.nextOutboxId('history-upsert', item.id),
      entityType: 'watch_history',
      entityId: item.id,
      operation: 'upsert',
      payload: item,
      createdAt: now,
      attempts: 0
    });
  }

  async push(): Promise<SyncPushResponse> {
    const outbox = await this.storage.getOutbox();
    if (outbox.length === 0) {
      const cursor = (await this.storage.getCursor()) ?? '';
      return {
        acceptedCards: 0,
        acceptedHistory: 0,
        cursor,
        serverTime: new Date().toISOString()
      };
    }

    const token = await this.requireAccessToken();
    const payload = buildPushPayload(outbox, this.clientId);
    const outboxIds = outbox.map((item) => item.id);

    let lastError: unknown;
    for (let attempt = 1; attempt <= this.maxRetries; attempt += 1) {
      try {
        const response = await this.fetchFn(`${this.baseUrl}/api/v1/sync/push`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });

        const result = await assertOkJson<SyncPushResponse>(response, 'Sync push failed');
        await this.storage.removeOutboxItems(outboxIds);
        return result;
      } catch (error) {
        lastError = error;
        const retryable = isRetryableSyncError(error);
        if (!retryable || attempt >= this.maxRetries) {
          const message = error instanceof Error ? error.message : 'Sync push failed';
          for (const id of outboxIds) {
            await this.storage.markOutboxAttempt(id, message);
          }
          throw error;
        }

        const delayMs = this.baseRetryDelayMs * 2 ** (attempt - 1);
        if (delayMs > 0) {
          await this.sleepFn(delayMs);
        }
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Sync push failed');
  }

  async pull(forceFull = false): Promise<{
    pulledCards: number;
    pulledHistory: number;
    cursor: string;
  }> {
    const token = await this.requireAccessToken();
    let cursor = forceFull ? '' : ((await this.storage.getCursor()) ?? '');

    const localCards = await this.storage.getAllCards();
    const localCardMap = new Map<string, VocabularyCard>(
      localCards.map((card) => [card.id, migrateCardContexts(card)])
    );
    const makeLemmaKey = (c: VocabularyCard): string =>
      c.sourceLang && c.normalizedLemma
        ? `${c.sourceLang.trim().toLowerCase()}:${c.normalizedLemma.trim().toLowerCase()}`
        : '';
    const localLemmaMap = new Map<string, string>();
    for (const card of localCardMap.values()) {
      const key = makeLemmaKey(card);
      if (key) {
        localLemmaMap.set(key, card.id);
      }
    }

    const localHistory = await this.storage.getAllWatchHistory();
    const localHistoryMap = new Map<string, WatchHistoryItem>(
      localHistory.map((item) => [item.id, item])
    );

    let pulledCards = 0;
    let pulledHistory = 0;

    for (let page = 0; page < MAX_PULL_PAGES; page += 1) {
      const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
      const response = await this.fetchFn(`${this.baseUrl}/api/v1/sync/pull${query}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      const data = await assertOkJson<SyncPullResponse>(response, 'Sync pull failed');

      for (const record of data.cards) {
        if (record.deletedAt) {
          const prev = localCardMap.get(record.card.id);
          await this.storage.deleteCard(record.card.id);
          localCardMap.delete(record.card.id);
          if (prev) {
            const key = makeLemmaKey(prev);
            if (key && localLemmaMap.get(key) === prev.id) {
              localLemmaMap.delete(key);
            }
          }
        } else {
          const normalizedRemote = migrateCardContexts(record.card);
          const remoteLemmaKey = makeLemmaKey(normalizedRemote);
          const existingById = localCardMap.get(normalizedRemote.id);
          const existingByLemmaId =
            !existingById && remoteLemmaKey ? localLemmaMap.get(remoteLemmaKey) : undefined;
          const existing =
            existingById ??
            (existingByLemmaId ? localCardMap.get(existingByLemmaId) : undefined);

          const nextCard = existing
            ? mergeVocabularyCards(existing, normalizedRemote)
            : normalizedRemote;

          if (existing && existing.id !== nextCard.id) {
            await this.storage.deleteCard(existing.id);
            localCardMap.delete(existing.id);
          }

          await this.storage.upsertCard(nextCard);
          localCardMap.set(nextCard.id, nextCard);
          const nextKey = makeLemmaKey(nextCard);
          if (nextKey) {
            localLemmaMap.set(nextKey, nextCard.id);
          }
        }
        pulledCards += 1;
      }

      for (const remoteItem of data.watchHistory) {
        const existing = localHistoryMap.get(remoteItem.id);
        const merged = existing ? mergeWatchHistoryItems(existing, remoteItem) : remoteItem;
        await this.storage.upsertWatchHistory(merged);
        localHistoryMap.set(merged.id, merged);
        pulledHistory += 1;
      }

      const previousCursor = cursor;
      cursor = data.cursor;
      if (cursor) {
        await this.storage.setCursor(cursor);
      }

      if (!data.hasMore || cursor === previousCursor) {
        break;
      }
    }

    return {
      pulledCards,
      pulledHistory,
      cursor
    };
  }

  async syncNow(forceFull = false): Promise<
    SyncPushResponse & { pulledCards: number; pulledHistory: number }
  > {
    const pushResult = await this.push();
    const pullResult = await this.pull(forceFull);
    return {
      ...pushResult,
      cursor: pullResult.cursor || pushResult.cursor,
      pulledCards: pullResult.pulledCards,
      pulledHistory: pullResult.pulledHistory
    };
  }

  private async requireAccessToken(): Promise<string> {
    const token = await this.authClient.getValidAccessToken();
    if (!token) {
      throw new ApiError('Not authenticated', 401, 'UNAUTHENTICATED');
    }
    return token;
  }

  private nextOutboxId(prefix: string, entityId: string): string {
    this.outboxSequence += 1;
    return `${prefix}:${entityId}:${Date.now()}:${this.outboxSequence}`;
  }
}

function isRetryableSyncError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status >= 500 || error.status === 0;
  }
  return true;
}

function isSyncCardRecord(value: unknown): value is SyncCardRecord {
  return (
    typeof value === 'object' &&
    value !== null &&
    'card' in value &&
    typeof (value as SyncCardRecord).card === 'object' &&
    (value as SyncCardRecord).card !== null
  );
}

function isVocabularyCard(value: unknown): value is VocabularyCard {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    'fsrsState' in value
  );
}

function isWatchHistoryItem(value: unknown): value is WatchHistoryItem {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    'videoId' in value
  );
}

function createTombstoneCard(cardId: string, timestamp: string): VocabularyCard {
  return {
    id: cardId,
    word: '',
    lemma: '',
    normalizedLemma: '',
    surfaceForms: [],
    synonyms: [],
    acceptedTranslations: [],
    contexts: [],
    translation: '',
    aiExplanation: null,
    contextSentence: '',
    contextTranslation: '',
    videoId: '',
    videoTitle: '',
    timestampSec: 0,
    sourceLang: '',
    nativeLang: '',
    createdAt: timestamp,
    fsrsState: {
      due: timestamp,
      stability: 0,
      difficulty: 0,
      elapsed_days: 0,
      scheduled_days: 0,
      learning_steps: 0,
      reps: 0,
      lapses: 0,
      state: 0
    },
    source: ''
  };
}

function buildPushPayload(outbox: readonly SyncOutboxItem[], clientId?: string): SyncPushPayload {
  const cardRecords = new Map<string, SyncCardRecord>();
  const historyRecords = new Map<string, WatchHistoryItem>();

  for (const item of outbox) {
    if (item.entityType === 'card') {
      if (item.operation === 'delete') {
        const deletedPayload = item.payload as Partial<DeleteCardPayload> | null;
        const deletedAt =
          typeof deletedPayload?.deletedAt === 'string'
            ? deletedPayload.deletedAt
            : item.createdAt;
        cardRecords.set(item.entityId, {
          card: createTombstoneCard(item.entityId, deletedAt),
          updatedAt: deletedAt,
          deletedAt
        });
      } else if (isSyncCardRecord(item.payload)) {
        cardRecords.set(item.entityId, item.payload);
      } else if (isVocabularyCard(item.payload)) {
        cardRecords.set(item.entityId, {
          card: item.payload,
          updatedAt: item.createdAt,
          deletedAt: null
        });
      }
    } else if (item.entityType === 'watch_history' && isWatchHistoryItem(item.payload)) {
      historyRecords.set(item.entityId, item.payload);
    }
  }

  const payload: SyncPushPayload = {};
  if (clientId) {
    payload.clientId = clientId;
  }
  if (cardRecords.size > 0) {
    payload.cards = Array.from(cardRecords.values());
  }
  if (historyRecords.size > 0) {
    payload.watchHistory = Array.from(historyRecords.values());
  }
  return payload;
}

function mergeWatchHistoryItems(
  local: WatchHistoryItem,
  remote: WatchHistoryItem
): WatchHistoryItem {
  const localLast = Date.parse(local.lastWatchedAt);
  const remoteLast = Date.parse(remote.lastWatchedAt);
  const lastWatchedAt =
    !Number.isNaN(remoteLast) && (Number.isNaN(localLast) || remoteLast > localLast)
      ? remote.lastWatchedAt
      : local.lastWatchedAt;

  const localCreated = Date.parse(local.createdAt);
  const remoteCreated = Date.parse(remote.createdAt);
  const createdAt =
    !Number.isNaN(remoteCreated) && (Number.isNaN(localCreated) || remoteCreated < localCreated)
      ? remote.createdAt
      : local.createdAt;

  const localUpdated = Date.parse(local.updatedAt);
  const remoteUpdated = Date.parse(remote.updatedAt);
  const updatedAt =
    !Number.isNaN(remoteUpdated) && (Number.isNaN(localUpdated) || remoteUpdated > localUpdated)
      ? remote.updatedAt
      : local.updatedAt;

  return {
    id: local.id || remote.id,
    videoId: local.videoId || remote.videoId,
    videoTitle: local.videoTitle.trim() ? local.videoTitle : remote.videoTitle,
    source: local.source || remote.source,
    sourceLabel: local.sourceLabel ?? remote.sourceLabel,
    sourceUrl: local.sourceUrl ?? remote.sourceUrl,
    sourceLang: local.sourceLang ?? remote.sourceLang,
    nativeLang: local.nativeLang ?? remote.nativeLang,
    translatedWordsCount: Math.max(local.translatedWordsCount, remote.translatedWordsCount),
    savedCardsCount: Math.max(local.savedCardsCount, remote.savedCardsCount),
    lastWatchedAt,
    createdAt,
    updatedAt
  };
}
