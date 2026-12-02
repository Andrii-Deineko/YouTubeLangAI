import type { LexiconEntry, LexiconExample } from './lexicon';
import type { VocabularyCard } from './vocabulary';

export interface WatchHistoryItem {
  id: string;
  videoId: string;
  videoTitle: string;
  source: string;
  sourceLabel?: string;
  sourceUrl?: string;
  sourceLang?: string;
  nativeLang?: string;
  translatedWordsCount: number;
  savedCardsCount: number;
  lastWatchedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface SyncCardRecord {
  card: VocabularyCard;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface SyncOutboxItem {
  id: string;
  entityType: 'card' | 'watch_history';
  entityId: string;
  operation: 'upsert' | 'delete';
  payload: unknown;
  createdAt: string;
  attempts: number;
  lastError?: string;
}

export interface SyncPushPayload {
  clientId?: string;
  cards?: SyncCardRecord[];
  watchHistory?: WatchHistoryItem[];
}

export interface SyncPushResponse {
  acceptedCards: number;
  acceptedHistory: number;
  cursor: string;
  serverTime: string;
}

export interface SyncPullResponse {
  cards: SyncCardRecord[];
  watchHistory: WatchHistoryItem[];
  cursor: string;
  hasMore: boolean;
  serverTime: string;
}

export interface ProAiExampleItem {
  level: string;
  source: string;
  translation: string;
  note?: string;
}

export interface WordPagePayload {
  card: VocabularyCard | null;
  lexicon: LexiconEntry | null;
  korpExamples: LexiconExample[];
  aiExamples: ProAiExampleItem[];
  canGenerateAiExamples: boolean;
  aiQuotaRemaining?: number;
}

export interface AppVersionMeta {
  latestExtensionVersion: string;
  serverVersion: string;
  releaseUrl?: string;
  updatedAt: string;
}
