import {
  pgTable,
  text,
  integer,
  timestamp,
  jsonb,
  doublePrecision,
  primaryKey,
  uniqueIndex,
  index
} from 'drizzle-orm/pg-core';
import type {
  LexiconExample,
  LexiconForm,
  LexiconIdiom,
  LexiconSense,
  LexiconSource,
  VocabularyCard,
  WordContextSourceType
} from '@langai/contracts';

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    passwordHash: text('password_hash'),
    googleSub: text('google_sub'),
    displayName: text('display_name'),
    avatarUrl: text('avatar_url'),
    role: text('role').notNull().default('free'),
    aiMonthlyQuota: integer('ai_monthly_quota').notNull().default(0),
    aiMonthlyUsed: integer('ai_monthly_used').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('users_email_idx').on(table.email),
    uniqueIndex('users_google_sub_idx').on(table.googleSub)
  ]
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('refresh_tokens_hash_idx').on(table.tokenHash),
    index('refresh_tokens_user_idx').on(table.userId)
  ]
);

export const userCards = pgTable(
  'user_cards',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    cardId: text('card_id').notNull(),
    sourceLang: text('source_lang').notNull(),
    normalizedLemma: text('normalized_lemma').notNull(),
    cardJson: jsonb('card_json').$type<VocabularyCard>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true })
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.cardId] }),
    index('user_cards_updated_idx').on(table.userId, table.updatedAt),
    index('user_cards_lemma_idx').on(table.userId, table.sourceLang, table.normalizedLemma)
  ]
);

export const wordContexts = pgTable(
  'word_contexts',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    cardId: text('card_id').notNull(),
    id: text('id').notNull(),
    sourceType: text('source_type').$type<WordContextSourceType>().notNull(),
    sentence: text('sentence').notNull(),
    translation: text('translation'),
    surfaceWord: text('surface_word'),
    sourceUrl: text('source_url'),
    sourceTitle: text('source_title'),
    source: text('source'),
    sourceLabel: text('source_label'),
    videoId: text('video_id'),
    timestampSec: doublePrecision('timestamp_sec'),
    location: text('location'),
    mediaBlobKey: text('media_blob_key'),
    capturedAt: timestamp('captured_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.cardId, table.id] }),
    index('word_contexts_user_card_idx').on(table.userId, table.cardId, table.capturedAt)
  ]
);

export const cardEncounters = pgTable(
  'card_encounters',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    cardId: text('card_id').notNull(),
    surfaceWord: text('surface_word').notNull(),
    contextSentence: text('context_sentence').notNull(),
    contextTranslation: text('context_translation').notNull(),
    videoId: text('video_id').notNull(),
    videoTitle: text('video_title').notNull(),
    timestampSec: doublePrecision('timestamp_sec').notNull(),
    source: text('source').notNull(),
    sourceLabel: text('source_label'),
    sourceUrl: text('source_url'),
    mediaBlobKey: text('media_blob_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index('card_encounters_user_card_idx').on(table.userId, table.cardId)]
);

export const watchHistory = pgTable(
  'watch_history',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    id: text('id').notNull(),
    videoId: text('video_id').notNull(),
    videoTitle: text('video_title').notNull(),
    source: text('source').notNull(),
    sourceLabel: text('source_label'),
    sourceUrl: text('source_url'),
    sourceLang: text('source_lang'),
    nativeLang: text('native_lang'),
    translatedWordsCount: integer('translated_words_count').notNull().default(0),
    savedCardsCount: integer('saved_cards_count').notNull().default(0),
    lastWatchedAt: timestamp('last_watched_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull()
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.id] }),
    index('watch_history_updated_idx').on(table.userId, table.updatedAt)
  ]
);

export const lexiconEntries = pgTable(
  'lexicon_entries',
  {
    id: text('id').primaryKey(),
    lang: text('lang').notNull(),
    lemma: text('lemma').notNull(),
    normalizedLemma: text('normalized_lemma').notNull(),
    partOfSpeech: text('part_of_speech'),
    gender: text('gender'),
    ipa: text('ipa'),
    audioUrl: text('audio_url'),
    forms: jsonb('forms').$type<LexiconForm[]>().notNull(),
    translations: jsonb('translations').$type<Record<string, string[]>>().notNull(),
    senses: jsonb('senses').$type<LexiconSense[]>().notNull(),
    synonyms: jsonb('synonyms').$type<string[]>().notNull(),
    idioms: jsonb('idioms').$type<LexiconIdiom[]>().notNull(),
    examples: jsonb('examples').$type<LexiconExample[]>().notNull(),
    sources: jsonb('sources').$type<LexiconSource[]>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('lexicon_entries_lang_lemma_idx').on(table.lang, table.normalizedLemma)
  ]
);

export const korpCache = pgTable(
  'korp_cache',
  {
    lang: text('lang').notNull(),
    normalizedLemma: text('normalized_lemma').notNull(),
    examples: jsonb('examples').$type<LexiconExample[]>().notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [primaryKey({ columns: [table.lang, table.normalizedLemma] })]
);

export const appMeta = pgTable('app_meta', {
  key: text('key').primaryKey(),
  latestExtensionVersion: text('latest_extension_version').notNull(),
  serverVersion: text('server_version').notNull(),
  releaseUrl: text('release_url'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});
