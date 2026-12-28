import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  migrateCardContexts,
  type SyncCardRecord,
  type SyncPullResponse,
  type SyncPushResponse,
  type VocabularyCard,
  type WatchHistoryItem,
  type WordContext
} from '@langai/contracts';
import type { AuthService } from '../auth/authService';
import { isMeaningfulWatchHistoryItem, type ServerRepository } from '../db/repository';
import type { MediaStorage } from '../storage/mediaStorage';

const aiExampleSchema = z.object({
  source: z.string(),
  translation: z.string()
});

const aiExplanationSchema = z.object({
  lemma: z.string(),
  partOfSpeech: z.string(),
  contextualTranslation: z.string(),
  literalTranslation: z.string().nullable().optional(),
  grammarNote: z.string().optional(),
  nuanceExplanation: z.string().optional(),
  grammarBreakdown: z.string().optional(),
  examples: z.array(aiExampleSchema).optional(),
  exampleSentence: z.string().optional(),
  exampleTranslation: z.string().optional(),
  culturalNote: z.string().optional(),
  synonyms: z.array(z.string()).optional()
});

const fsrsStateSchema = z.object({
  due: z.string(),
  stability: z.number(),
  difficulty: z.number(),
  elapsed_days: z.number(),
  scheduled_days: z.number(),
  learning_steps: z.number(),
  reps: z.number(),
  lapses: z.number(),
  state: z.number(),
  last_review: z.string().optional()
});

const cardEncounterSchema = z.object({
  id: z.string().min(1),
  surfaceWord: z.string(),
  contextSentence: z.string(),
  contextTranslation: z.string(),
  videoId: z.string(),
  videoTitle: z.string(),
  timestampSec: z.number(),
  source: z.string(),
  sourceLabel: z.string().optional(),
  sourceUrl: z.string().optional(),
  mediaBlobKey: z.string().optional(),
  createdAt: z.string()
});

const wordContextSchema: z.ZodType<WordContext> = z.object({
  id: z.string().min(1),
  sourceType: z.enum(['video', 'web', 'book', 'manual']),
  sentence: z.string(),
  translation: z.string().optional(),
  surfaceWord: z.string().optional(),
  sourceUrl: z.string().optional(),
  sourceTitle: z.string().optional(),
  source: z.string().optional(),
  sourceLabel: z.string().optional(),
  videoId: z.string().optional(),
  timestampSec: z.number().optional(),
  location: z.string().optional(),
  mediaBlobKey: z.string().optional(),
  capturedAt: z.string()
});

const rawVocabularyCardSchema = z.object({
  id: z.string().min(1),
  word: z.string(),
  lemma: z.string(),
  normalizedLemma: z.string(),
  surfaceForms: z.array(z.string()),
  synonyms: z.array(z.string()),
  acceptedTranslations: z.array(z.string()),
  partOfSpeech: z.string().optional(),
  originDirection: z.enum(['from-foreign', 'from-native']).optional(),
  encounters: z.array(cardEncounterSchema).optional(),
  contexts: z.array(wordContextSchema).optional(),
  translation: z.string(),
  aiExplanation: aiExplanationSchema.nullable(),
  contextSentence: z.string().optional(),
  contextTranslation: z.string().optional(),
  sentence: z.string().optional(),
  context: z.string().optional(),
  videoUrl: z.string().optional(),
  videoId: z.string(),
  videoTitle: z.string(),
  timestampSec: z.number(),
  mediaBlobKey: z.string().optional(),
  screenshotBase64: z.string().nullable().optional(),
  sourceLang: z.string(),
  nativeLang: z.string(),
  createdAt: z.string(),
  fsrsState: fsrsStateSchema,
  source: z.string(),
  sourceLabel: z.string().optional(),
  sourceUrl: z.string().optional(),
  sourceTitle: z.string().optional()
});

const vocabularyCardSchema: z.ZodType<VocabularyCard, z.ZodTypeDef, unknown> =
  rawVocabularyCardSchema.transform((raw) => migrateCardContexts(raw));

const syncCardRecordSchema: z.ZodType<SyncCardRecord, z.ZodTypeDef, unknown> = z
  .object({
    card: vocabularyCardSchema,
    updatedAt: z.string(),
    deletedAt: z.string().nullable().optional()
  })
  .refine((record) => Boolean(record.deletedAt) || record.card.word.trim().length > 0, {
    message: 'Active vocabulary card must have a non-empty word',
    path: ['card', 'word']
  });

const watchHistoryItemSchema: z.ZodType<WatchHistoryItem> = z.object({
  id: z.string().min(1),
  videoId: z.string().min(1),
  videoTitle: z.string(),
  source: z.string().min(1),
  sourceLabel: z.string().optional(),
  sourceUrl: z.string().optional(),
  sourceLang: z.string().optional(),
  nativeLang: z.string().optional(),
  translatedWordsCount: z.number().int().min(0),
  savedCardsCount: z.number().int().min(0),
  lastWatchedAt: z.string(),
  createdAt: z.string(),
  updatedAt: z.string()
});

const syncPushSchema = z.object({
  clientId: z.string().optional(),
  cards: z.array(syncCardRecordSchema).max(1000).optional(),
  watchHistory: z.array(watchHistoryItemSchema).max(1000).optional()
});

const syncPullQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional()
});

const ALLOWED_MEDIA_CONTENT_TYPES = ['image/webp', 'image/png', 'image/jpeg'] as const;
type AllowedMediaContentType = (typeof ALLOWED_MEDIA_CONTENT_TYPES)[number];

const EXTENSION_TO_CONTENT_TYPE: Readonly<Record<string, AllowedMediaContentType>> = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg'
};

function detectRasterImageContentType(bytes: Uint8Array): AllowedMediaContentType | null {
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  return null;
}

function isMediaKeyExtensionValid(key: string, contentType: AllowedMediaContentType): boolean {
  const dotIdx = key.lastIndexOf('.');
  if (dotIdx === -1) {
    return true;
  }
  const ext = key.slice(dotIdx).toLowerCase();
  return EXTENSION_TO_CONTENT_TYPE[ext] === contentType;
}

const mediaUploadSchema = z.object({
  key: z
    .string()
    .min(1)
    .max(200)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Media key must contain only safe filename characters'),
  base64: z.string().min(1),
  contentType: z.enum(ALLOWED_MEDIA_CONTENT_TYPES)
});

const mediaKeyParamsSchema = z.object({
  key: z
    .string()
    .min(1)
    .max(200)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Invalid media key')
});

function latestIsoTimestamp(timestamps: readonly string[], fallback: string): string {
  let best = fallback;
  let bestMs = Date.parse(fallback);
  for (const ts of timestamps) {
    const ms = Date.parse(ts);
    if (Number.isFinite(ms) && (!Number.isFinite(bestMs) || ms > bestMs)) {
      bestMs = ms;
      best = ts;
    }
  }
  return best;
}

function decodeBase64Payload(input: string): Uint8Array {
  const commaIdx = input.indexOf(',');
  const raw = input.startsWith('data:') && commaIdx !== -1 ? input.slice(commaIdx + 1) : input;
  return new Uint8Array(Buffer.from(raw, 'base64'));
}

export interface SyncRoutesDeps {
  repository: ServerRepository;
  authService: AuthService;
  mediaStorage: MediaStorage;
}

export async function registerSyncRoutes(
  fastify: FastifyInstance,
  deps: SyncRoutesDeps
): Promise<void> {
  const { repository, authService, mediaStorage } = deps;
  const syncAccess = [authService.requireAuth, authService.requireRoles(['free', 'pro', 'admin'])];
  const proMediaAccess = [authService.requireAuth, authService.requireRoles(['pro', 'admin'])];

  fastify.post('/api/v1/sync/push', { preHandler: syncAccess }, async (request, reply) => {
    const parsed = syncPushSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten()
      });
    }

    const user = request.authUser;
    if (!user) {
      return reply.code(401).send({ error: 'Unauthorized' });
    }

    const cards = parsed.data.cards ?? [];
    const meaningfulHistory = (parsed.data.watchHistory ?? []).filter(isMeaningfulWatchHistoryItem);

    const acceptedCards =
      cards.length > 0 ? await repository.upsertUserCards(user.id, cards) : 0;
    const acceptedHistory =
      meaningfulHistory.length > 0
        ? await repository.upsertWatchHistory(user.id, meaningfulHistory)
        : 0;

    const serverTime = new Date().toISOString();
    const allTimestamps = [
      ...cards.map((c) => c.updatedAt),
      ...meaningfulHistory.map((h) => h.updatedAt)
    ];
    const cursor = latestIsoTimestamp(allTimestamps, serverTime);

    const response: SyncPushResponse = {
      acceptedCards,
      acceptedHistory,
      cursor,
      serverTime
    };
    return reply.code(200).send(response);
  });

  fastify.get('/api/v1/sync/pull', { preHandler: syncAccess }, async (request, reply) => {
    const parsed = syncPullQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten()
      });
    }

    const user = request.authUser;
    if (!user) {
      return reply.code(401).send({ error: 'Unauthorized' });
    }

    const limit = parsed.data.limit ?? 500;
    const [cardPage, historyPage] = await Promise.all([
      repository.getUserCardsSince(user.id, parsed.data.cursor, limit),
      repository.getWatchHistorySince(user.id, parsed.data.cursor, limit)
    ]);

    const serverTime = new Date().toISOString();
    const timestamps = [
      ...cardPage.records.map((c) => c.updatedAt),
      ...historyPage.items.map((h) => h.updatedAt)
    ];
    const cursor =
      timestamps.length > 0
        ? latestIsoTimestamp(timestamps, parsed.data.cursor ?? serverTime)
        : parsed.data.cursor ?? serverTime;

    const response: SyncPullResponse = {
      cards: cardPage.records,
      watchHistory: historyPage.items,
      cursor,
      hasMore: cardPage.hasMore || historyPage.hasMore,
      serverTime
    };
    return reply.code(200).send(response);
  });

  fastify.get(
    '/api/v1/history',
    { preHandler: [authService.requireAuth] },
    async (request, reply) => {
      const user = request.authUser;
      if (!user) {
        return reply.code(401).send({ error: 'Unauthorized' });
      }
      const items = await repository.listWatchHistory(user.id);
      return reply.code(200).send(items);
    }
  );

  fastify.get(
    '/api/v1/cards',
    { preHandler: [authService.requireAuth] },
    async (request, reply) => {
      const user = request.authUser;
      if (!user) {
        return reply.code(401).send({ error: 'Unauthorized' });
      }
      const cards = await repository.listUserCards(user.id);
      return reply.code(200).send(cards);
    }
  );

  fastify.post('/api/v1/media/upload', { preHandler: proMediaAccess }, async (request, reply) => {
    const parsed = mediaUploadSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten()
      });
    }

    const user = request.authUser;
    if (!user) {
      return reply.code(401).send({ error: 'Unauthorized' });
    }

    if (!isMediaKeyExtensionValid(parsed.data.key, parsed.data.contentType)) {
      return reply.code(400).send({
        error: 'Media key file extension does not match declared image contentType'
      });
    }

    const bytes = decodeBase64Payload(parsed.data.base64);
    const detectedType = detectRasterImageContentType(bytes);
    if (!detectedType || detectedType !== parsed.data.contentType) {
      return reply.code(400).send({
        error: 'Uploaded payload binary signature does not match declared image contentType'
      });
    }

    const scopedKey = `${user.id}/${parsed.data.key}`;
    await mediaStorage.putObject(scopedKey, bytes, parsed.data.contentType);

    return reply.code(201).send({
      key: parsed.data.key,
      contentType: parsed.data.contentType,
      size: bytes.byteLength
    });
  });

  fastify.get('/api/v1/media/:key', { preHandler: proMediaAccess }, async (request, reply) => {
    const parsed = mediaKeyParamsSchema.safeParse(request.params);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Invalid media key',
        details: parsed.error.flatten()
      });
    }

    const user = request.authUser;
    if (!user) {
      return reply.code(401).send({ error: 'Unauthorized' });
    }

    const scopedKey = `${user.id}/${parsed.data.key}`;
    const object = await mediaStorage.getObject(scopedKey);
    if (!object) {
      return reply.code(404).send({ error: 'Media object not found' });
    }

    return reply
      .code(200)
      .header('Content-Type', object.contentType)
      .header('X-Content-Type-Options', 'nosniff')
      .send(Buffer.from(object.body));
  });
}
