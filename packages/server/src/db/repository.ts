import crypto from 'node:crypto';
import { and, desc, eq, gt, ilike, isNull, or, sql } from 'drizzle-orm';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import {
  getTierCapabilities,
  mergeWordEntry,
  migrateCardContexts,
  type AppVersionMeta,
  type AuthUser,
  type LexiconEntry,
  type LexiconExample,
  type SyncCardRecord,
  type UserRole,
  type VocabularyCard,
  type WatchHistoryItem
} from '@langai/contracts';
import { WORD_CONTEXTS_MIGRATION_SQL } from './migrations';
import * as schema from './schema';

export function normalizeLemma(value: string): string {
  return value.normalize('NFC').trim().toLowerCase();
}

export interface StoredUser extends AuthUser {
  passwordHash?: string | null;
  googleSub?: string | null;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  revokedAt?: string | null;
  createdAt: string;
}

export interface CreateUserInput {
  id?: string;
  email: string;
  passwordHash?: string | null;
  googleSub?: string | null;
  displayName?: string;
  avatarUrl?: string;
  role?: UserRole;
  aiMonthlyQuota?: number;
  aiMonthlyUsed?: number;
}

export interface UpdateUserInput {
  displayName?: string;
  avatarUrl?: string;
  googleSub?: string;
  role?: UserRole;
  aiMonthlyQuota?: number;
  aiMonthlyUsed?: number;
}

export interface UpdateAppVersionMetaInput {
  latestExtensionVersion?: string;
  releaseUrl?: string | null;
  serverVersion?: string;
}

export interface KorpCacheEntry {
  lang: string;
  normalizedLemma: string;
  examples: LexiconExample[];
  fetchedAt: string;
}

export interface CardPullPage {
  records: SyncCardRecord[];
  hasMore: boolean;
}

export interface HistoryPullPage {
  items: WatchHistoryItem[];
  hasMore: boolean;
}

export interface ServerRepository {
  // Users
  findUserById(id: string): Promise<StoredUser | null>;
  findUserByEmail(email: string): Promise<StoredUser | null>;
  findUserByGoogleSub(googleSub: string): Promise<StoredUser | null>;
  createUser(input: CreateUserInput): Promise<StoredUser>;
  updateUser(id: string, patch: UpdateUserInput): Promise<StoredUser | null>;
  listUsers(): Promise<AuthUser[]>;
  incrementAiUsage(userId: string, delta?: number): Promise<AuthUser | null>;

  // Refresh tokens
  createRefreshToken(record: RefreshTokenRecord): Promise<RefreshTokenRecord>;
  findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  revokeRefreshToken(id: string, revokedAt?: string): Promise<void>;
  revokeAllUserRefreshTokens(userId: string, revokedAt?: string): Promise<void>;

  // User cards
  upsertUserCards(userId: string, records: readonly SyncCardRecord[]): Promise<number>;
  getUserCardsSince(userId: string, cursor?: string, limit?: number): Promise<CardPullPage>;
  listUserCards(userId: string): Promise<VocabularyCard[]>;
  getUserCardById(userId: string, cardId: string): Promise<VocabularyCard | null>;

  // Watch history
  upsertWatchHistory(userId: string, items: readonly WatchHistoryItem[]): Promise<number>;
  getWatchHistorySince(userId: string, cursor?: string, limit?: number): Promise<HistoryPullPage>;
  listWatchHistory(userId: string): Promise<WatchHistoryItem[]>;

  // Lexicon
  getLexiconEntry(lang: string, lemma: string): Promise<LexiconEntry | null>;
  searchLexicon(query: string, lang?: string, limit?: number): Promise<LexiconEntry[]>;
  upsertLexiconEntries(entries: readonly LexiconEntry[]): Promise<number>;

  // Korp cache
  getKorpCache(lang: string, lemma: string): Promise<KorpCacheEntry | null>;
  setKorpCache(lang: string, lemma: string, examples: readonly LexiconExample[]): Promise<KorpCacheEntry>;

  // App version meta
  getAppVersionMeta(): Promise<AppVersionMeta>;
  updateAppVersionMeta(patch: UpdateAppVersionMetaInput): Promise<AppVersionMeta>;

  init?(): Promise<void>;
  close?(): Promise<void>;
}

export function toPublicAuthUser(user: StoredUser): AuthUser {
  const result: AuthUser = {
    id: user.id,
    email: user.email,
    role: user.role,
    aiMonthlyQuota: user.aiMonthlyQuota,
    aiMonthlyUsed: user.aiMonthlyUsed,
    createdAt: user.createdAt
  };
  if (user.displayName !== undefined) {
    result.displayName = user.displayName;
  }
  if (user.avatarUrl !== undefined) {
    result.avatarUrl = user.avatarUrl;
  }
  return result;
}

export function isMeaningfulWatchHistoryItem(item: WatchHistoryItem): boolean {
  return item.translatedWordsCount > 0 || item.savedCardsCount > 0;
}

function pickNewerIso(a: string, b: string): string {
  const aMs = Date.parse(a);
  const bMs = Date.parse(b);
  if (Number.isFinite(aMs) && Number.isFinite(bMs)) {
    if (bMs !== aMs) {
      return bMs > aMs ? b : a;
    }
    return b >= a ? b : a;
  }
  if (Number.isFinite(bMs)) return b;
  if (Number.isFinite(aMs)) return a;
  return b || a;
}

function createTombstoneVocabularyCard(cardId: string, timestamp: string): VocabularyCard {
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

function mergeCardRecord(
  existing: SyncCardRecord | undefined,
  incoming: SyncCardRecord
): SyncCardRecord {
  const normalizedIncomingCard = migrateCardContexts(incoming.card);
  if (!existing) {
    return {
      card: normalizedIncomingCard,
      updatedAt: incoming.updatedAt,
      deletedAt: incoming.deletedAt ?? null
    };
  }

  const normalizedExistingCard = migrateCardContexts(existing.card);
  const existingTs = Date.parse(existing.updatedAt);
  const incomingTs = Date.parse(incoming.updatedAt);
  const incomingIsOlder =
    Number.isFinite(existingTs) && Number.isFinite(incomingTs) && incomingTs < existingTs;

  // Handle tombstones deterministically by updatedAt
  if (incoming.deletedAt) {
    if (incomingIsOlder) {
      return {
        ...existing,
        card: normalizedExistingCard
      };
    }
    return {
      card: normalizedIncomingCard,
      updatedAt: incoming.updatedAt,
      deletedAt: incoming.deletedAt
    };
  }

  if (existing.deletedAt) {
    if (incomingIsOlder) {
      return {
        ...existing,
        card: normalizedExistingCard
      };
    }
    return {
      card: normalizedIncomingCard,
      updatedAt: incoming.updatedAt,
      deletedAt: null
    };
  }

  // Both active: commutative & idempotent merge preserving all contexts and FSRS state
  const mergedCard = mergeWordEntry(normalizedExistingCard, normalizedIncomingCard);
  return {
    card: mergedCard,
    updatedAt: pickNewerIso(existing.updatedAt, incoming.updatedAt),
    deletedAt: null
  };
}

function mergeWatchHistoryItem(
  existing: WatchHistoryItem | undefined,
  incoming: WatchHistoryItem
): WatchHistoryItem {
  if (!existing) {
    return { ...incoming };
  }
  const existingUpdated = Date.parse(existing.updatedAt);
  const incomingUpdated = Date.parse(incoming.updatedAt);
  const winner =
    Number.isFinite(existingUpdated) && Number.isFinite(incomingUpdated) && incomingUpdated < existingUpdated
      ? existing
      : incoming;
  const lastWatchedAt =
    Date.parse(incoming.lastWatchedAt) >= Date.parse(existing.lastWatchedAt)
      ? incoming.lastWatchedAt
      : existing.lastWatchedAt;

  return {
    ...winner,
    translatedWordsCount: Math.max(existing.translatedWordsCount, incoming.translatedWordsCount),
    savedCardsCount: Math.max(existing.savedCardsCount, incoming.savedCardsCount),
    lastWatchedAt,
    createdAt:
      Date.parse(existing.createdAt) <= Date.parse(incoming.createdAt)
        ? existing.createdAt
        : incoming.createdAt,
    updatedAt:
      Date.parse(incoming.updatedAt) >= Date.parse(existing.updatedAt)
        ? incoming.updatedAt
        : existing.updatedAt
  };
}

export const DEFAULT_SEED_LEXICON_ENTRIES: readonly LexiconEntry[] = [
  {
    id: 'sv:lagom',
    lang: 'sv',
    lemma: 'lagom',
    normalizedLemma: 'lagom',
    partOfSpeech: 'adjective',
    ipa: '/ˈlɑːɡɔm/',
    forms: [
      { form: 'lagom', tags: ['invariable'] }
    ],
    translations: {
      en: ['just right', 'not too much, not too little', 'moderate'],
      uk: ['у міру', 'саме те', 'помірно']
    },
    senses: [
      {
        definition: 'Neither too much nor too little; just the right amount.',
        translations: ['just right', 'moderate'],
        examples: [
          {
            sourceText: 'Kaffet är lagom varmt.',
            translationText: 'The coffee is just warm enough.',
            source: 'seed'
          }
        ],
        synonyms: ['passande', 'lämplig']
      }
    ],
    synonyms: ['passande', 'lämplig', 'måttlig'],
    idioms: [
      {
        expression: 'lagom är bäst',
        translation: 'enough is as good as a feast',
        explanation: 'Classic Swedish proverb praising moderation.',
        source: 'seed'
      }
    ],
    examples: [
      {
        sourceText: 'Vattnet är lagom kallt för att bada.',
        translationText: 'The water is just the right temperature for swimming.',
        source: 'seed'
      }
    ],
    sources: ['seed'],
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'sv:fika',
    lang: 'sv',
    lemma: 'fika',
    normalizedLemma: 'fika',
    partOfSpeech: 'noun',
    gender: 'en',
    ipa: '/ˈfiːka/',
    forms: [
      { form: 'fika', tags: ['infinitive', 'singular', 'indefinite'] },
      { form: 'fikar', tags: ['present'] },
      { form: 'fikade', tags: ['past'] },
      { form: 'fikat', tags: ['supine'] }
    ],
    translations: {
      en: ['coffee break', 'have coffee and pastries'],
      uk: ['перерва на каву', 'пити каву зі смаколиками']
    },
    senses: [
      {
        definition: 'A Swedish social coffee break, often accompanied by pastries.',
        translations: ['coffee break', 'have coffee'],
        examples: [
          {
            sourceText: 'Ska vi ta en fika efter jobbet?',
            translationText: 'Shall we have a coffee break after work?',
            source: 'seed'
          }
        ]
      }
    ],
    synonyms: ['kaffepaus'],
    idioms: [],
    examples: [
      {
        sourceText: 'Vi brukar fika tillsammans på fredagar.',
        translationText: 'We usually have fika together on Fridays.',
        source: 'seed'
      }
    ],
    sources: ['seed'],
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'en:resilient',
    lang: 'en',
    lemma: 'resilient',
    normalizedLemma: 'resilient',
    partOfSpeech: 'adjective',
    ipa: '/rɪˈzɪljənt/',
    forms: [
      { form: 'resilient', tags: ['positive'] },
      { form: 'resilience', tags: ['noun'] }
    ],
    translations: {
      uk: ['стійкий', 'життєстійкий', 'пружний'],
      sv: ['motståndskraftig', 'tålig']
    },
    senses: [
      {
        definition: 'Able to withstand or recover quickly from difficult conditions.',
        translations: ['стійкий', 'життєстійкий'],
        examples: [
          {
            sourceText: 'Local communities proved remarkably resilient after the storm.',
            translationText: 'Місцеві громади виявилися надзвичайно стійкими після бурі.',
            source: 'seed'
          }
        ],
        synonyms: ['tough', 'adaptable', 'hardy']
      }
    ],
    synonyms: ['tough', 'adaptable', 'hardy'],
    idioms: [],
    examples: [
      {
        sourceText: 'She built a resilient architecture that handles offline mode gracefully.',
        translationText: 'Вона створила стійку архітектуру, яка надійно працює в офлайн-режимі.',
        source: 'seed'
      }
    ],
    sources: ['seed'],
    updatedAt: '2026-01-01T00:00:00.000Z'
  }
];

function makeLexiconKey(lang: string, lemma: string): string {
  return `${lang.trim().toLowerCase()}:${normalizeLemma(lemma)}`;
}

export class InMemoryRepository implements ServerRepository {
  private readonly usersById = new Map<string, StoredUser>();
  private readonly refreshTokensById = new Map<string, RefreshTokenRecord>();
  private readonly cardsByUser = new Map<string, Map<string, SyncCardRecord>>();
  private readonly historyByUser = new Map<string, Map<string, WatchHistoryItem>>();
  private readonly lexiconByKey = new Map<string, LexiconEntry>();
  private readonly korpCacheByKey = new Map<string, KorpCacheEntry>();
  private appVersionMeta: AppVersionMeta;

  constructor(
    initialLexicon: readonly LexiconEntry[] = DEFAULT_SEED_LEXICON_ENTRIES,
    initialAppMeta: Partial<AppVersionMeta> = {}
  ) {
    this.appVersionMeta = {
      latestExtensionVersion: initialAppMeta.latestExtensionVersion ?? '2.1.0',
      serverVersion: initialAppMeta.serverVersion ?? '2.0.0',
      releaseUrl: initialAppMeta.releaseUrl,
      updatedAt: initialAppMeta.updatedAt ?? new Date().toISOString()
    };
    for (const entry of initialLexicon) {
      this.lexiconByKey.set(makeLexiconKey(entry.lang, entry.normalizedLemma || entry.lemma), entry);
    }
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const user = this.usersById.get(id);
    return user ? { ...user } : null;
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const normalized = email.trim().toLowerCase();
    for (const user of this.usersById.values()) {
      if (user.email.toLowerCase() === normalized) {
        return { ...user };
      }
    }
    return null;
  }

  async findUserByGoogleSub(googleSub: string): Promise<StoredUser | null> {
    for (const user of this.usersById.values()) {
      if (user.googleSub && user.googleSub === googleSub) {
        return { ...user };
      }
    }
    return null;
  }

  async createUser(input: CreateUserInput): Promise<StoredUser> {
    const role: UserRole = input.role ?? 'free';
    const capabilities = getTierCapabilities(role);
    const id = input.id ?? crypto.randomUUID();
    const user: StoredUser = {
      id,
      email: input.email.trim().toLowerCase(),
      passwordHash: input.passwordHash ?? null,
      googleSub: input.googleSub ?? null,
      displayName: input.displayName,
      avatarUrl: input.avatarUrl,
      role,
      aiMonthlyQuota: input.aiMonthlyQuota ?? capabilities.proAiMonthlyQuota,
      aiMonthlyUsed: input.aiMonthlyUsed ?? 0,
      createdAt: new Date().toISOString()
    };
    this.usersById.set(id, user);
    return { ...user };
  }

  async updateUser(id: string, patch: UpdateUserInput): Promise<StoredUser | null> {
    const existing = this.usersById.get(id);
    if (!existing) {
      return null;
    }
    const nextRole = patch.role ?? existing.role;
    const nextQuota =
      patch.aiMonthlyQuota !== undefined
        ? patch.aiMonthlyQuota
        : patch.role && patch.role !== existing.role
          ? getTierCapabilities(nextRole).proAiMonthlyQuota
          : existing.aiMonthlyQuota;

    const updated: StoredUser = {
      ...existing,
      displayName: patch.displayName !== undefined ? patch.displayName : existing.displayName,
      avatarUrl: patch.avatarUrl !== undefined ? patch.avatarUrl : existing.avatarUrl,
      googleSub: patch.googleSub !== undefined ? patch.googleSub : existing.googleSub,
      role: nextRole,
      aiMonthlyQuota: nextQuota,
      aiMonthlyUsed: patch.aiMonthlyUsed !== undefined ? patch.aiMonthlyUsed : existing.aiMonthlyUsed
    };
    this.usersById.set(id, updated);
    return { ...updated };
  }

  async listUsers(): Promise<AuthUser[]> {
    return Array.from(this.usersById.values())
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(toPublicAuthUser);
  }

  async incrementAiUsage(userId: string, delta = 1): Promise<AuthUser | null> {
    const existing = this.usersById.get(userId);
    if (!existing) {
      return null;
    }
    const updated: StoredUser = {
      ...existing,
      aiMonthlyUsed: existing.aiMonthlyUsed + delta
    };
    this.usersById.set(userId, updated);
    return toPublicAuthUser(updated);
  }

  async createRefreshToken(record: RefreshTokenRecord): Promise<RefreshTokenRecord> {
    this.refreshTokensById.set(record.id, { ...record });
    return { ...record };
  }

  async findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    for (const token of this.refreshTokensById.values()) {
      if (token.tokenHash === tokenHash) {
        return { ...token };
      }
    }
    return null;
  }

  async revokeRefreshToken(id: string, revokedAt = new Date().toISOString()): Promise<void> {
    const existing = this.refreshTokensById.get(id);
    if (existing) {
      this.refreshTokensById.set(id, { ...existing, revokedAt });
    }
  }

  async revokeAllUserRefreshTokens(
    userId: string,
    revokedAt = new Date().toISOString()
  ): Promise<void> {
    for (const [id, token] of this.refreshTokensById.entries()) {
      if (token.userId === userId && !token.revokedAt) {
        this.refreshTokensById.set(id, { ...token, revokedAt });
      }
    }
  }

  async upsertUserCards(userId: string, records: readonly SyncCardRecord[]): Promise<number> {
    let userMap = this.cardsByUser.get(userId);
    if (!userMap) {
      userMap = new Map<string, SyncCardRecord>();
      this.cardsByUser.set(userId, userMap);
    }
    let accepted = 0;
    for (const record of records) {
      let existing = userMap.get(record.card.id);
      if (
        !existing &&
        !record.deletedAt &&
        record.card.sourceLang.trim() &&
        record.card.normalizedLemma.trim()
      ) {
        const targetLang = record.card.sourceLang.trim().toLowerCase();
        const targetLemma = record.card.normalizedLemma.trim().toLowerCase();
        for (const candidate of userMap.values()) {
          if (
            !candidate.deletedAt &&
            candidate.card.sourceLang.trim().toLowerCase() === targetLang &&
            candidate.card.normalizedLemma.trim().toLowerCase() === targetLemma
          ) {
            existing = candidate;
            break;
          }
        }
      }

      const merged = mergeCardRecord(existing, record);
      userMap.set(merged.card.id, merged);

      // Tombstone any superseded duplicate card IDs created offline on separate devices
      for (const obsoleteId of [existing?.card.id, record.card.id]) {
        if (obsoleteId && obsoleteId !== merged.card.id && userMap.has(obsoleteId)) {
          userMap.set(obsoleteId, {
            card: createTombstoneVocabularyCard(obsoleteId, merged.updatedAt),
            updatedAt: merged.updatedAt,
            deletedAt: merged.updatedAt
          });
        }
      }
      accepted += 1;
    }
    return accepted;
  }

  async getUserCardsSince(userId: string, cursor?: string, limit = 500): Promise<CardPullPage> {
    const userMap = this.cardsByUser.get(userId);
    if (!userMap) {
      return { records: [], hasMore: false };
    }
    const cursorTs = cursor ? Date.parse(cursor) : Number.NaN;
    const filtered = Array.from(userMap.values())
      .filter((record) => {
        if (!Number.isFinite(cursorTs)) {
          return true;
        }
        return Date.parse(record.updatedAt) > cursorTs;
      })
      .sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt))
      .map((record) => ({
        ...record,
        card: migrateCardContexts(record.card)
      }));

    const hasMore = filtered.length > limit;
    return {
      records: filtered.slice(0, limit),
      hasMore
    };
  }

  async listUserCards(userId: string): Promise<VocabularyCard[]> {
    const userMap = this.cardsByUser.get(userId);
    if (!userMap) {
      return [];
    }
    return Array.from(userMap.values())
      .filter((record) => !record.deletedAt)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .map((record) => migrateCardContexts(record.card));
  }

  async getUserCardById(userId: string, cardId: string): Promise<VocabularyCard | null> {
    const record = this.cardsByUser.get(userId)?.get(cardId);
    if (!record || record.deletedAt) {
      return null;
    }
    return migrateCardContexts(record.card);
  }

  async upsertWatchHistory(userId: string, items: readonly WatchHistoryItem[]): Promise<number> {
    let userMap = this.historyByUser.get(userId);
    if (!userMap) {
      userMap = new Map<string, WatchHistoryItem>();
      this.historyByUser.set(userId, userMap);
    }
    let accepted = 0;
    for (const item of items) {
      if (!isMeaningfulWatchHistoryItem(item)) {
        continue;
      }
      const existing = userMap.get(item.id);
      userMap.set(item.id, mergeWatchHistoryItem(existing, item));
      accepted += 1;
    }
    return accepted;
  }

  async getWatchHistorySince(
    userId: string,
    cursor?: string,
    limit = 500
  ): Promise<HistoryPullPage> {
    const userMap = this.historyByUser.get(userId);
    if (!userMap) {
      return { items: [], hasMore: false };
    }
    const cursorTs = cursor ? Date.parse(cursor) : Number.NaN;
    const filtered = Array.from(userMap.values())
      .filter((item) => {
        if (!Number.isFinite(cursorTs)) {
          return true;
        }
        return Date.parse(item.updatedAt) > cursorTs;
      })
      .sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt));

    const hasMore = filtered.length > limit;
    return {
      items: filtered.slice(0, limit),
      hasMore
    };
  }

  async listWatchHistory(userId: string): Promise<WatchHistoryItem[]> {
    const userMap = this.historyByUser.get(userId);
    if (!userMap) {
      return [];
    }
    return Array.from(userMap.values())
      .filter(isMeaningfulWatchHistoryItem)
      .sort((a, b) => Date.parse(b.lastWatchedAt) - Date.parse(a.lastWatchedAt))
      .map((item) => ({ ...item }));
  }

  async getLexiconEntry(lang: string, lemma: string): Promise<LexiconEntry | null> {
    const normalizedLang = lang.trim().toLowerCase();
    const normalized = normalizeLemma(lemma);
    const direct = this.lexiconByKey.get(`${normalizedLang}:${normalized}`);
    if (direct) {
      return direct;
    }
    for (const entry of this.lexiconByKey.values()) {
      if (entry.lang.toLowerCase() !== normalizedLang) {
        continue;
      }
      if (entry.forms.some((f) => normalizeLemma(f.form) === normalized)) {
        return entry;
      }
    }
    return null;
  }

  async searchLexicon(query: string, lang?: string, limit = 20): Promise<LexiconEntry[]> {
    const normalizedQuery = normalizeLemma(query);
    if (!normalizedQuery) {
      return [];
    }
    const normalizedLang = lang?.trim().toLowerCase();
    const matches: LexiconEntry[] = [];
    for (const entry of this.lexiconByKey.values()) {
      if (normalizedLang && entry.lang.toLowerCase() !== normalizedLang) {
        continue;
      }
      const inLemma = entry.normalizedLemma.includes(normalizedQuery);
      const inForms = entry.forms.some((f) => normalizeLemma(f.form).includes(normalizedQuery));
      const inTranslations = Object.values(entry.translations).some((list) =>
        list.some((t) => normalizeLemma(t).includes(normalizedQuery))
      );
      if (inLemma || inForms || inTranslations) {
        matches.push(entry);
      }
    }
    matches.sort((a, b) => {
      const aExact = a.normalizedLemma === normalizedQuery ? 0 : 1;
      const bExact = b.normalizedLemma === normalizedQuery ? 0 : 1;
      if (aExact !== bExact) {
        return aExact - bExact;
      }
      const aPrefix = a.normalizedLemma.startsWith(normalizedQuery) ? 0 : 1;
      const bPrefix = b.normalizedLemma.startsWith(normalizedQuery) ? 0 : 1;
      if (aPrefix !== bPrefix) {
        return aPrefix - bPrefix;
      }
      return a.lemma.localeCompare(b.lemma);
    });
    return matches.slice(0, Math.max(1, limit));
  }

  async upsertLexiconEntries(entries: readonly LexiconEntry[]): Promise<number> {
    let count = 0;
    for (const entry of entries) {
      const normalized = normalizeLemma(entry.normalizedLemma || entry.lemma);
      const normalizedEntry: LexiconEntry = {
        ...entry,
        lang: entry.lang.trim().toLowerCase(),
        normalizedLemma: normalized,
        updatedAt: entry.updatedAt || new Date().toISOString()
      };
      this.lexiconByKey.set(makeLexiconKey(normalizedEntry.lang, normalized), normalizedEntry);
      count += 1;
    }
    return count;
  }

  async getKorpCache(lang: string, lemma: string): Promise<KorpCacheEntry | null> {
    return this.korpCacheByKey.get(makeLexiconKey(lang, lemma)) ?? null;
  }

  async setKorpCache(
    lang: string,
    lemma: string,
    examples: readonly LexiconExample[]
  ): Promise<KorpCacheEntry> {
    const entry: KorpCacheEntry = {
      lang: lang.trim().toLowerCase(),
      normalizedLemma: normalizeLemma(lemma),
      examples: [...examples],
      fetchedAt: new Date().toISOString()
    };
    this.korpCacheByKey.set(makeLexiconKey(entry.lang, entry.normalizedLemma), entry);
    return entry;
  }

  async getAppVersionMeta(): Promise<AppVersionMeta> {
    return { ...this.appVersionMeta };
  }

  async updateAppVersionMeta(patch: UpdateAppVersionMetaInput): Promise<AppVersionMeta> {
    this.appVersionMeta = {
      latestExtensionVersion:
        patch.latestExtensionVersion ?? this.appVersionMeta.latestExtensionVersion,
      serverVersion: patch.serverVersion ?? this.appVersionMeta.serverVersion,
      releaseUrl:
        patch.releaseUrl === null
          ? undefined
          : patch.releaseUrl !== undefined
            ? patch.releaseUrl
            : this.appVersionMeta.releaseUrl,
      updatedAt: new Date().toISOString()
    };
    return { ...this.appVersionMeta };
  }
}

function mapDbUser(row: typeof schema.users.$inferSelect): StoredUser {
  const user: StoredUser = {
    id: row.id,
    email: row.email,
    passwordHash: row.passwordHash,
    googleSub: row.googleSub,
    role: (row.role as UserRole) ?? 'free',
    aiMonthlyQuota: row.aiMonthlyQuota,
    aiMonthlyUsed: row.aiMonthlyUsed,
    createdAt: row.createdAt.toISOString()
  };
  if (row.displayName !== null) {
    user.displayName = row.displayName;
  }
  if (row.avatarUrl !== null) {
    user.avatarUrl = row.avatarUrl;
  }
  return user;
}

function mapDbRefreshToken(row: typeof schema.refreshTokens.$inferSelect): RefreshTokenRecord {
  return {
    id: row.id,
    userId: row.userId,
    tokenHash: row.tokenHash,
    expiresAt: row.expiresAt.toISOString(),
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString()
  };
}

function mapDbWatchHistory(row: typeof schema.watchHistory.$inferSelect): WatchHistoryItem {
  const item: WatchHistoryItem = {
    id: row.id,
    videoId: row.videoId,
    videoTitle: row.videoTitle,
    source: row.source,
    translatedWordsCount: row.translatedWordsCount,
    savedCardsCount: row.savedCardsCount,
    lastWatchedAt: row.lastWatchedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
  if (row.sourceLabel !== null) item.sourceLabel = row.sourceLabel;
  if (row.sourceUrl !== null) item.sourceUrl = row.sourceUrl;
  if (row.sourceLang !== null) item.sourceLang = row.sourceLang;
  if (row.nativeLang !== null) item.nativeLang = row.nativeLang;
  return item;
}

function mapDbLexiconEntry(row: typeof schema.lexiconEntries.$inferSelect): LexiconEntry {
  const entry: LexiconEntry = {
    id: row.id,
    lang: row.lang,
    lemma: row.lemma,
    normalizedLemma: row.normalizedLemma,
    forms: row.forms,
    translations: row.translations,
    senses: row.senses,
    synonyms: row.synonyms,
    idioms: row.idioms,
    examples: row.examples,
    sources: row.sources,
    updatedAt: row.updatedAt.toISOString()
  };
  if (row.partOfSpeech !== null) entry.partOfSpeech = row.partOfSpeech;
  if (row.gender !== null) entry.gender = row.gender;
  if (row.ipa !== null) entry.ipa = row.ipa;
  if (row.audioUrl !== null) entry.audioUrl = row.audioUrl;
  return entry;
}

const APP_META_KEY = 'default';

export class PostgresRepository implements ServerRepository {
  private readonly sqlClient: postgres.Sql;
  private readonly db: PostgresJsDatabase<typeof schema>;
  private readonly defaultAppMeta: AppVersionMeta;
  private readonly initialLexicon: readonly LexiconEntry[];

  constructor(
    databaseUrl: string,
    initialAppMeta: Partial<AppVersionMeta> = {},
    initialLexicon: readonly LexiconEntry[] = DEFAULT_SEED_LEXICON_ENTRIES
  ) {
    this.sqlClient = postgres(databaseUrl, { max: 10 });
    this.db = drizzle(this.sqlClient, { schema });
    this.initialLexicon = initialLexicon;
    this.defaultAppMeta = {
      latestExtensionVersion: initialAppMeta.latestExtensionVersion ?? '2.1.0',
      serverVersion: initialAppMeta.serverVersion ?? '2.0.0',
      releaseUrl: initialAppMeta.releaseUrl,
      updatedAt: initialAppMeta.updatedAt ?? new Date().toISOString()
    };
  }

  async init(): Promise<void> {
    await this.sqlClient.unsafe(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        password_hash TEXT,
        google_sub TEXT,
        display_name TEXT,
        avatar_url TEXT,
        role TEXT NOT NULL DEFAULT 'free',
        ai_monthly_quota INTEGER NOT NULL DEFAULT 0,
        ai_monthly_used INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users (email);
      CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_idx ON users (google_sub);

      CREATE TABLE IF NOT EXISTS refresh_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        revoked_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS refresh_tokens_hash_idx ON refresh_tokens (token_hash);
      CREATE INDEX IF NOT EXISTS refresh_tokens_user_idx ON refresh_tokens (user_id);

      CREATE TABLE IF NOT EXISTS user_cards (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        card_id TEXT NOT NULL,
        source_lang TEXT NOT NULL,
        normalized_lemma TEXT NOT NULL,
        card_json JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        deleted_at TIMESTAMPTZ,
        PRIMARY KEY (user_id, card_id)
      );
      CREATE INDEX IF NOT EXISTS user_cards_updated_idx ON user_cards (user_id, updated_at);
      CREATE INDEX IF NOT EXISTS user_cards_lemma_idx ON user_cards (user_id, source_lang, normalized_lemma);

      CREATE TABLE IF NOT EXISTS card_encounters (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        card_id TEXT NOT NULL,
        surface_word TEXT NOT NULL,
        context_sentence TEXT NOT NULL,
        context_translation TEXT NOT NULL,
        video_id TEXT NOT NULL,
        video_title TEXT NOT NULL,
        timestamp_sec DOUBLE PRECISION NOT NULL,
        source TEXT NOT NULL,
        source_label TEXT,
        source_url TEXT,
        media_blob_key TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS card_encounters_user_card_idx ON card_encounters (user_id, card_id);

      CREATE TABLE IF NOT EXISTS watch_history (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        id TEXT NOT NULL,
        video_id TEXT NOT NULL,
        video_title TEXT NOT NULL,
        source TEXT NOT NULL,
        source_label TEXT,
        source_url TEXT,
        source_lang TEXT,
        native_lang TEXT,
        translated_words_count INTEGER NOT NULL DEFAULT 0,
        saved_cards_count INTEGER NOT NULL DEFAULT 0,
        last_watched_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (user_id, id)
      );
      CREATE INDEX IF NOT EXISTS watch_history_updated_idx ON watch_history (user_id, updated_at);

      CREATE TABLE IF NOT EXISTS lexicon_entries (
        id TEXT PRIMARY KEY,
        lang TEXT NOT NULL,
        lemma TEXT NOT NULL,
        normalized_lemma TEXT NOT NULL,
        part_of_speech TEXT,
        gender TEXT,
        ipa TEXT,
        audio_url TEXT,
        forms JSONB NOT NULL,
        translations JSONB NOT NULL,
        senses JSONB NOT NULL,
        synonyms JSONB NOT NULL,
        idioms JSONB NOT NULL,
        examples JSONB NOT NULL,
        sources JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS lexicon_entries_lang_lemma_idx ON lexicon_entries (lang, normalized_lemma);

      CREATE TABLE IF NOT EXISTS korp_cache (
        lang TEXT NOT NULL,
        normalized_lemma TEXT NOT NULL,
        examples JSONB NOT NULL,
        fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (lang, normalized_lemma)
      );

      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        latest_extension_version TEXT NOT NULL,
        server_version TEXT NOT NULL,
        release_url TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.sqlClient.unsafe(WORD_CONTEXTS_MIGRATION_SQL);

    if (this.initialLexicon.length > 0) {
      const existing = await this.db.select({ id: schema.lexiconEntries.id }).from(schema.lexiconEntries).limit(1);
      if (existing.length === 0) {
        await this.upsertLexiconEntries(this.initialLexicon);
      }
    }
  }

  async close(): Promise<void> {
    await this.sqlClient.end();
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const rows = await this.db.select().from(schema.users).where(eq(schema.users.id, id)).limit(1);
    return rows[0] ? mapDbUser(rows[0]) : null;
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const normalized = email.trim().toLowerCase();
    const rows = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, normalized))
      .limit(1);
    return rows[0] ? mapDbUser(rows[0]) : null;
  }

  async findUserByGoogleSub(googleSub: string): Promise<StoredUser | null> {
    const rows = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.googleSub, googleSub))
      .limit(1);
    return rows[0] ? mapDbUser(rows[0]) : null;
  }

  async createUser(input: CreateUserInput): Promise<StoredUser> {
    const role: UserRole = input.role ?? 'free';
    const capabilities = getTierCapabilities(role);
    const id = input.id ?? crypto.randomUUID();
    const now = new Date();

    const [inserted] = await this.db
      .insert(schema.users)
      .values({
        id,
        email: input.email.trim().toLowerCase(),
        passwordHash: input.passwordHash ?? null,
        googleSub: input.googleSub ?? null,
        displayName: input.displayName ?? null,
        avatarUrl: input.avatarUrl ?? null,
        role,
        aiMonthlyQuota: input.aiMonthlyQuota ?? capabilities.proAiMonthlyQuota,
        aiMonthlyUsed: input.aiMonthlyUsed ?? 0,
        createdAt: now,
        updatedAt: now
      })
      .returning();

    if (!inserted) {
      throw new Error('Failed to create user');
    }
    return mapDbUser(inserted);
  }

  async updateUser(id: string, patch: UpdateUserInput): Promise<StoredUser | null> {
    const existing = await this.findUserById(id);
    if (!existing) {
      return null;
    }
    const nextRole = patch.role ?? existing.role;
    const nextQuota =
      patch.aiMonthlyQuota !== undefined
        ? patch.aiMonthlyQuota
        : patch.role && patch.role !== existing.role
          ? getTierCapabilities(nextRole).proAiMonthlyQuota
          : existing.aiMonthlyQuota;

    const [updated] = await this.db
      .update(schema.users)
      .set({
        displayName: patch.displayName !== undefined ? patch.displayName : existing.displayName ?? null,
        avatarUrl: patch.avatarUrl !== undefined ? patch.avatarUrl : existing.avatarUrl ?? null,
        googleSub: patch.googleSub !== undefined ? patch.googleSub : existing.googleSub ?? null,
        role: nextRole,
        aiMonthlyQuota: nextQuota,
        aiMonthlyUsed: patch.aiMonthlyUsed !== undefined ? patch.aiMonthlyUsed : existing.aiMonthlyUsed,
        updatedAt: new Date()
      })
      .where(eq(schema.users.id, id))
      .returning();

    return updated ? mapDbUser(updated) : null;
  }

  async listUsers(): Promise<AuthUser[]> {
    const rows = await this.db.select().from(schema.users).orderBy(desc(schema.users.createdAt));
    return rows.map((row) => toPublicAuthUser(mapDbUser(row)));
  }

  async incrementAiUsage(userId: string, delta = 1): Promise<AuthUser | null> {
    const [updated] = await this.db
      .update(schema.users)
      .set({
        aiMonthlyUsed: sql`${schema.users.aiMonthlyUsed} + ${delta}`,
        updatedAt: new Date()
      })
      .where(eq(schema.users.id, userId))
      .returning();

    return updated ? toPublicAuthUser(mapDbUser(updated)) : null;
  }

  async createRefreshToken(record: RefreshTokenRecord): Promise<RefreshTokenRecord> {
    const [inserted] = await this.db
      .insert(schema.refreshTokens)
      .values({
        id: record.id,
        userId: record.userId,
        tokenHash: record.tokenHash,
        expiresAt: new Date(record.expiresAt),
        revokedAt: record.revokedAt ? new Date(record.revokedAt) : null,
        createdAt: new Date(record.createdAt)
      })
      .returning();
    if (!inserted) {
      throw new Error('Failed to create refresh token');
    }
    return mapDbRefreshToken(inserted);
  }

  async findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    const rows = await this.db
      .select()
      .from(schema.refreshTokens)
      .where(eq(schema.refreshTokens.tokenHash, tokenHash))
      .limit(1);
    return rows[0] ? mapDbRefreshToken(rows[0]) : null;
  }

  async revokeRefreshToken(id: string, revokedAt = new Date().toISOString()): Promise<void> {
    await this.db
      .update(schema.refreshTokens)
      .set({ revokedAt: new Date(revokedAt) })
      .where(eq(schema.refreshTokens.id, id));
  }

  async revokeAllUserRefreshTokens(
    userId: string,
    revokedAt = new Date().toISOString()
  ): Promise<void> {
    await this.db
      .update(schema.refreshTokens)
      .set({ revokedAt: new Date(revokedAt) })
      .where(eq(schema.refreshTokens.userId, userId));
  }

  async upsertUserCards(userId: string, records: readonly SyncCardRecord[]): Promise<number> {
    let accepted = 0;
    for (const record of records) {
      let existingRows = await this.db
        .select()
        .from(schema.userCards)
        .where(and(eq(schema.userCards.userId, userId), eq(schema.userCards.cardId, record.card.id)))
        .limit(1);

      if (
        existingRows.length === 0 &&
        !record.deletedAt &&
        record.card.sourceLang.trim() &&
        record.card.normalizedLemma.trim()
      ) {
        existingRows = await this.db
          .select()
          .from(schema.userCards)
          .where(
            and(
              eq(schema.userCards.userId, userId),
              eq(schema.userCards.sourceLang, record.card.sourceLang.trim()),
              eq(schema.userCards.normalizedLemma, record.card.normalizedLemma.trim()),
              isNull(schema.userCards.deletedAt)
            )
          )
          .limit(1);
      }

      const existing: SyncCardRecord | undefined = existingRows[0]
        ? {
            card: existingRows[0].cardJson,
            updatedAt: existingRows[0].updatedAt.toISOString(),
            deletedAt: existingRows[0].deletedAt ? existingRows[0].deletedAt.toISOString() : null
          }
        : undefined;

      const merged = mergeCardRecord(existing, record);
      const updatedAtDate = new Date(merged.updatedAt);
      const deletedAtDate = merged.deletedAt ? new Date(merged.deletedAt) : null;

      await this.db
        .insert(schema.userCards)
        .values({
          userId,
          cardId: merged.card.id,
          sourceLang: merged.card.sourceLang,
          normalizedLemma: merged.card.normalizedLemma,
          cardJson: merged.card,
          updatedAt: updatedAtDate,
          deletedAt: deletedAtDate
        })
        .onConflictDoUpdate({
          target: [schema.userCards.userId, schema.userCards.cardId],
          set: {
            sourceLang: merged.card.sourceLang,
            normalizedLemma: merged.card.normalizedLemma,
            cardJson: merged.card,
            updatedAt: updatedAtDate,
            deletedAt: deletedAtDate
          }
        });

      for (const obsoleteId of [existing?.card.id, record.card.id]) {
        if (obsoleteId && obsoleteId !== merged.card.id) {
          await this.db
            .update(schema.userCards)
            .set({
              cardJson: createTombstoneVocabularyCard(obsoleteId, merged.updatedAt),
              updatedAt: updatedAtDate,
              deletedAt: updatedAtDate
            })
            .where(
              and(eq(schema.userCards.userId, userId), eq(schema.userCards.cardId, obsoleteId))
            );
        }
      }

      if (!merged.deletedAt && merged.card.contexts.length > 0) {
        for (const ctx of merged.card.contexts) {
          await this.db
            .insert(schema.wordContexts)
            .values({
              userId,
              cardId: merged.card.id,
              id: ctx.id,
              sourceType: ctx.sourceType,
              sentence: ctx.sentence,
              translation: ctx.translation ?? null,
              surfaceWord: ctx.surfaceWord ?? null,
              sourceUrl: ctx.sourceUrl ?? null,
              sourceTitle: ctx.sourceTitle ?? null,
              source: ctx.source ?? null,
              sourceLabel: ctx.sourceLabel ?? null,
              videoId: ctx.videoId ?? null,
              timestampSec: ctx.timestampSec ?? null,
              location: ctx.location ?? null,
              mediaBlobKey: ctx.mediaBlobKey ?? null,
              capturedAt: new Date(ctx.capturedAt)
            })
            .onConflictDoUpdate({
              target: [
                schema.wordContexts.userId,
                schema.wordContexts.cardId,
                schema.wordContexts.id
              ],
              set: {
                sentence: ctx.sentence,
                translation: ctx.translation ?? null,
                surfaceWord: ctx.surfaceWord ?? null,
                sourceUrl: ctx.sourceUrl ?? null,
                sourceTitle: ctx.sourceTitle ?? null,
                source: ctx.source ?? null,
                sourceLabel: ctx.sourceLabel ?? null,
                videoId: ctx.videoId ?? null,
                timestampSec: ctx.timestampSec ?? null,
                location: ctx.location ?? null,
                mediaBlobKey: ctx.mediaBlobKey ?? null,
                capturedAt: new Date(ctx.capturedAt)
              }
            });
        }
      }

      if (merged.card.encounters?.length) {
        for (const enc of merged.card.encounters) {
          await this.db
            .insert(schema.cardEncounters)
            .values({
              id: enc.id,
              userId,
              cardId: merged.card.id,
              surfaceWord: enc.surfaceWord,
              contextSentence: enc.contextSentence,
              contextTranslation: enc.contextTranslation,
              videoId: enc.videoId,
              videoTitle: enc.videoTitle,
              timestampSec: enc.timestampSec,
              source: enc.source,
              sourceLabel: enc.sourceLabel ?? null,
              sourceUrl: enc.sourceUrl ?? null,
              mediaBlobKey: enc.mediaBlobKey ?? null,
              createdAt: new Date(enc.createdAt)
            })
            .onConflictDoNothing();
        }
      }
      accepted += 1;
    }
    return accepted;
  }

  async getUserCardsSince(userId: string, cursor?: string, limit = 500): Promise<CardPullPage> {
    const cursorDate = cursor ? new Date(cursor) : null;
    const condition =
      cursorDate && !Number.isNaN(cursorDate.getTime())
        ? and(eq(schema.userCards.userId, userId), gt(schema.userCards.updatedAt, cursorDate))
        : eq(schema.userCards.userId, userId);

    const rows = await this.db
      .select()
      .from(schema.userCards)
      .where(condition)
      .orderBy(schema.userCards.updatedAt)
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const records: SyncCardRecord[] = rows.slice(0, limit).map((row) => ({
      card: migrateCardContexts(row.cardJson),
      updatedAt: row.updatedAt.toISOString(),
      deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null
    }));
    return { records, hasMore };
  }

  async listUserCards(userId: string): Promise<VocabularyCard[]> {
    const rows = await this.db
      .select()
      .from(schema.userCards)
      .where(eq(schema.userCards.userId, userId))
      .orderBy(desc(schema.userCards.updatedAt));

    return rows
      .filter((row) => row.deletedAt === null)
      .map((row) => migrateCardContexts(row.cardJson));
  }

  async getUserCardById(userId: string, cardId: string): Promise<VocabularyCard | null> {
    const rows = await this.db
      .select()
      .from(schema.userCards)
      .where(and(eq(schema.userCards.userId, userId), eq(schema.userCards.cardId, cardId)))
      .limit(1);
    if (!rows[0] || rows[0].deletedAt !== null) {
      return null;
    }
    return migrateCardContexts(rows[0].cardJson);
  }

  async upsertWatchHistory(userId: string, items: readonly WatchHistoryItem[]): Promise<number> {
    let accepted = 0;
    for (const item of items) {
      if (!isMeaningfulWatchHistoryItem(item)) {
        continue;
      }
      const existingRows = await this.db
        .select()
        .from(schema.watchHistory)
        .where(and(eq(schema.watchHistory.userId, userId), eq(schema.watchHistory.id, item.id)))
        .limit(1);

      const merged = mergeWatchHistoryItem(
        existingRows[0] ? mapDbWatchHistory(existingRows[0]) : undefined,
        item
      );

      await this.db
        .insert(schema.watchHistory)
        .values({
          userId,
          id: merged.id,
          videoId: merged.videoId,
          videoTitle: merged.videoTitle,
          source: merged.source,
          sourceLabel: merged.sourceLabel ?? null,
          sourceUrl: merged.sourceUrl ?? null,
          sourceLang: merged.sourceLang ?? null,
          nativeLang: merged.nativeLang ?? null,
          translatedWordsCount: merged.translatedWordsCount,
          savedCardsCount: merged.savedCardsCount,
          lastWatchedAt: new Date(merged.lastWatchedAt),
          createdAt: new Date(merged.createdAt),
          updatedAt: new Date(merged.updatedAt)
        })
        .onConflictDoUpdate({
          target: [schema.watchHistory.userId, schema.watchHistory.id],
          set: {
            videoTitle: merged.videoTitle,
            sourceLabel: merged.sourceLabel ?? null,
            sourceUrl: merged.sourceUrl ?? null,
            sourceLang: merged.sourceLang ?? null,
            nativeLang: merged.nativeLang ?? null,
            translatedWordsCount: merged.translatedWordsCount,
            savedCardsCount: merged.savedCardsCount,
            lastWatchedAt: new Date(merged.lastWatchedAt),
            updatedAt: new Date(merged.updatedAt)
          }
        });
      accepted += 1;
    }
    return accepted;
  }

  async getWatchHistorySince(
    userId: string,
    cursor?: string,
    limit = 500
  ): Promise<HistoryPullPage> {
    const cursorDate = cursor ? new Date(cursor) : null;
    const condition =
      cursorDate && !Number.isNaN(cursorDate.getTime())
        ? and(eq(schema.watchHistory.userId, userId), gt(schema.watchHistory.updatedAt, cursorDate))
        : eq(schema.watchHistory.userId, userId);

    const rows = await this.db
      .select()
      .from(schema.watchHistory)
      .where(condition)
      .orderBy(schema.watchHistory.updatedAt)
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    return {
      items: rows.slice(0, limit).map(mapDbWatchHistory),
      hasMore
    };
  }

  async listWatchHistory(userId: string): Promise<WatchHistoryItem[]> {
    const rows = await this.db
      .select()
      .from(schema.watchHistory)
      .where(eq(schema.watchHistory.userId, userId))
      .orderBy(desc(schema.watchHistory.lastWatchedAt));
    return rows.map(mapDbWatchHistory).filter(isMeaningfulWatchHistoryItem);
  }

  async getLexiconEntry(lang: string, lemma: string): Promise<LexiconEntry | null> {
    const normalizedLang = lang.trim().toLowerCase();
    const normalized = normalizeLemma(lemma);
    const rows = await this.db
      .select()
      .from(schema.lexiconEntries)
      .where(
        and(
          eq(schema.lexiconEntries.lang, normalizedLang),
          eq(schema.lexiconEntries.normalizedLemma, normalized)
        )
      )
      .limit(1);

    return rows[0] ? mapDbLexiconEntry(rows[0]) : null;
  }

  async searchLexicon(query: string, lang?: string, limit = 20): Promise<LexiconEntry[]> {
    const normalizedQuery = normalizeLemma(query);
    if (!normalizedQuery) {
      return [];
    }
    const pattern = `%${normalizedQuery}%`;
    const matchCondition = or(
      ilike(schema.lexiconEntries.normalizedLemma, pattern),
      ilike(schema.lexiconEntries.lemma, pattern)
    );
    const condition = lang
      ? and(eq(schema.lexiconEntries.lang, lang.trim().toLowerCase()), matchCondition)
      : matchCondition;

    const rows = await this.db
      .select()
      .from(schema.lexiconEntries)
      .where(condition)
      .limit(Math.max(1, limit));

    return rows.map(mapDbLexiconEntry);
  }

  async upsertLexiconEntries(entries: readonly LexiconEntry[]): Promise<number> {
    let count = 0;
    for (const entry of entries) {
      const normalizedLang = entry.lang.trim().toLowerCase();
      const normalized = normalizeLemma(entry.normalizedLemma || entry.lemma);
      const updatedAt = entry.updatedAt ? new Date(entry.updatedAt) : new Date();

      await this.db
        .insert(schema.lexiconEntries)
        .values({
          id: entry.id,
          lang: normalizedLang,
          lemma: entry.lemma,
          normalizedLemma: normalized,
          partOfSpeech: entry.partOfSpeech ?? null,
          gender: entry.gender ?? null,
          ipa: entry.ipa ?? null,
          audioUrl: entry.audioUrl ?? null,
          forms: entry.forms,
          translations: entry.translations,
          senses: entry.senses,
          synonyms: entry.synonyms,
          idioms: entry.idioms,
          examples: entry.examples,
          sources: entry.sources,
          updatedAt
        })
        .onConflictDoUpdate({
          target: [schema.lexiconEntries.lang, schema.lexiconEntries.normalizedLemma],
          set: {
            lemma: entry.lemma,
            partOfSpeech: entry.partOfSpeech ?? null,
            gender: entry.gender ?? null,
            ipa: entry.ipa ?? null,
            audioUrl: entry.audioUrl ?? null,
            forms: entry.forms,
            translations: entry.translations,
            senses: entry.senses,
            synonyms: entry.synonyms,
            idioms: entry.idioms,
            examples: entry.examples,
            sources: entry.sources,
            updatedAt
          }
        });
      count += 1;
    }
    return count;
  }

  async getKorpCache(lang: string, lemma: string): Promise<KorpCacheEntry | null> {
    const normalizedLang = lang.trim().toLowerCase();
    const normalized = normalizeLemma(lemma);
    const rows = await this.db
      .select()
      .from(schema.korpCache)
      .where(
        and(
          eq(schema.korpCache.lang, normalizedLang),
          eq(schema.korpCache.normalizedLemma, normalized)
        )
      )
      .limit(1);

    if (!rows[0]) {
      return null;
    }
    return {
      lang: rows[0].lang,
      normalizedLemma: rows[0].normalizedLemma,
      examples: rows[0].examples,
      fetchedAt: rows[0].fetchedAt.toISOString()
    };
  }

  async setKorpCache(
    lang: string,
    lemma: string,
    examples: readonly LexiconExample[]
  ): Promise<KorpCacheEntry> {
    const normalizedLang = lang.trim().toLowerCase();
    const normalized = normalizeLemma(lemma);
    const fetchedAt = new Date();
    const examplesCopy = [...examples];

    await this.db
      .insert(schema.korpCache)
      .values({
        lang: normalizedLang,
        normalizedLemma: normalized,
        examples: examplesCopy,
        fetchedAt
      })
      .onConflictDoUpdate({
        target: [schema.korpCache.lang, schema.korpCache.normalizedLemma],
        set: {
          examples: examplesCopy,
          fetchedAt
        }
      });

    return {
      lang: normalizedLang,
      normalizedLemma: normalized,
      examples: examplesCopy,
      fetchedAt: fetchedAt.toISOString()
    };
  }

  async getAppVersionMeta(): Promise<AppVersionMeta> {
    const rows = await this.db
      .select()
      .from(schema.appMeta)
      .where(eq(schema.appMeta.key, APP_META_KEY))
      .limit(1);

    if (!rows[0]) {
      return { ...this.defaultAppMeta };
    }
    const meta: AppVersionMeta = {
      latestExtensionVersion: rows[0].latestExtensionVersion,
      serverVersion: rows[0].serverVersion,
      updatedAt: rows[0].updatedAt.toISOString()
    };
    if (rows[0].releaseUrl !== null) {
      meta.releaseUrl = rows[0].releaseUrl;
    }
    return meta;
  }

  async updateAppVersionMeta(patch: UpdateAppVersionMetaInput): Promise<AppVersionMeta> {
    const current = await this.getAppVersionMeta();
    const nextLatest = patch.latestExtensionVersion ?? current.latestExtensionVersion;
    const nextServer = patch.serverVersion ?? current.serverVersion;
    const nextReleaseUrl =
      patch.releaseUrl === null
        ? null
        : patch.releaseUrl !== undefined
          ? patch.releaseUrl
          : current.releaseUrl ?? null;
    const updatedAt = new Date();

    await this.db
      .insert(schema.appMeta)
      .values({
        key: APP_META_KEY,
        latestExtensionVersion: nextLatest,
        serverVersion: nextServer,
        releaseUrl: nextReleaseUrl,
        updatedAt
      })
      .onConflictDoUpdate({
        target: schema.appMeta.key,
        set: {
          latestExtensionVersion: nextLatest,
          serverVersion: nextServer,
          releaseUrl: nextReleaseUrl,
          updatedAt
        }
      });

    const result: AppVersionMeta = {
      latestExtensionVersion: nextLatest,
      serverVersion: nextServer,
      updatedAt: updatedAt.toISOString()
    };
    if (nextReleaseUrl !== null) {
      result.releaseUrl = nextReleaseUrl;
    }
    return result;
  }
}

export function createRepository(
  databaseUrl?: string,
  initialLexicon: readonly LexiconEntry[] = DEFAULT_SEED_LEXICON_ENTRIES,
  initialAppMeta?: Partial<AppVersionMeta>
): ServerRepository {
  if (databaseUrl && databaseUrl.trim().length > 0) {
    return new PostgresRepository(databaseUrl, initialAppMeta, initialLexicon);
  }
  return new InMemoryRepository(initialLexicon, initialAppMeta);
}
