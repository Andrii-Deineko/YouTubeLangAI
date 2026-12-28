import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  migrateCardContexts,
  type AppVersionMeta,
  type AuthSession,
  type AuthUser,
  type LexiconEntry,
  type LexiconExample,
  type ProAiExampleItem,
  type SyncCardRecord,
  type SyncPullResponse,
  type SyncPushResponse,
  type VocabularyCard,
  type WatchHistoryItem,
  type WordPagePayload
} from '@langai/contracts';
import { buildServer, InMemoryMediaStorage, InMemoryRepository } from '../index';

function createSampleCard(overrides: Partial<VocabularyCard> = {}): VocabularyCard {
  return migrateCardContexts({
    id: 'card-lagom-1',
    word: 'lagom',
    lemma: 'lagom',
    normalizedLemma: 'lagom',
    surfaceForms: ['lagom'],
    synonyms: ['passande'],
    acceptedTranslations: ['just right', 'moderate'],
    partOfSpeech: 'adjective',
    translation: 'just right',
    aiExplanation: {
      lemma: 'lagom',
      partOfSpeech: 'adjective',
      contextualTranslation: 'just right',
      examples: [
        {
          source: 'Rummet är lagom stort.',
          translation: 'The room is just big enough.'
        }
      ]
    },
    contextSentence: 'Kaffet är lagom varmt.',
    contextTranslation: 'The coffee is just warm enough.',
    videoId: 'yt-vid-1',
    videoTitle: 'Swedish Daily Vlogs',
    timestampSec: 42,
    sourceLang: 'sv',
    nativeLang: 'en',
    createdAt: '2026-02-01T10:00:00.000Z',
    fsrsState: {
      due: '2026-02-02T10:00:00.000Z',
      stability: 2.5,
      difficulty: 4.0,
      elapsed_days: 0,
      scheduled_days: 1,
      learning_steps: 0,
      reps: 1,
      lapses: 0,
      state: 1
    },
    source: 'youtube',
    sourceLabel: 'YouTube',
    sourceUrl: 'https://www.youtube.com/watch?v=yt-vid-1&t=42s',
    ...overrides
  });
}

function createSampleHistory(overrides: Partial<WatchHistoryItem> = {}): WatchHistoryItem {
  return {
    id: 'hist-1',
    videoId: 'yt-vid-1',
    videoTitle: 'Swedish Daily Vlogs',
    source: 'youtube',
    sourceLabel: 'YouTube',
    sourceUrl: 'https://www.youtube.com/watch?v=yt-vid-1',
    sourceLang: 'sv',
    nativeLang: 'en',
    translatedWordsCount: 5,
    savedCardsCount: 1,
    lastWatchedAt: '2026-02-01T10:05:00.000Z',
    createdAt: '2026-02-01T10:00:00.000Z',
    updatedAt: '2026-02-01T10:05:00.000Z',
    ...overrides
  };
}

describe('@langai/server', () => {
  const appsToClose: FastifyInstance[] = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) {
        await app.close();
      }
    }
  });

  async function createTestApp(
    options: Parameters<typeof buildServer>[0] = {}
  ): Promise<{
    app: FastifyInstance;
    repository: InMemoryRepository;
    mediaStorage: InMemoryMediaStorage;
  }> {
    const repository =
      (options.repository as InMemoryRepository | undefined) ??
      new InMemoryRepository(undefined, {
        latestExtensionVersion: options.config?.latestExtensionVersion ?? '2.1.0',
        serverVersion: options.config?.serverVersion ?? '2.0.0',
        releaseUrl:
          options.config?.extensionReleaseUrl ?? 'https://example.com/releases/2.1.0'
      });
    const mediaStorage =
      (options.mediaStorage as InMemoryMediaStorage | undefined) ?? new InMemoryMediaStorage();
    const app = await buildServer({
      ...options,
      config: {
        jwtSecret: 'test-jwt-secret-12345',
        latestExtensionVersion: '2.1.0',
        extensionReleaseUrl: 'https://example.com/releases/2.1.0',
        ...options.config
      },
      repository,
      mediaStorage
    });
    appsToClose.push(app);
    return { app, repository, mediaStorage };
  }

  async function registerUser(
    app: FastifyInstance,
    email: string,
    password = 'strong-password-123',
    displayName = 'Test Learner'
  ): Promise<AuthSession> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email, password, displayName }
    });
    expect(res.statusCode).toBe(201);
    return res.json<AuthSession>();
  }

  it('serves /health and /api/v1/meta/version publicly', async () => {
    const { app } = await createTestApp();

    const healthRes = await app.inject({ method: 'GET', url: '/health' });
    expect(healthRes.statusCode).toBe(200);
    const health = healthRes.json<{ status: string; time: string }>();
    expect(health.status).toBe('ok');
    expect(Number.isNaN(Date.parse(health.time))).toBe(false);

    const metaRes = await app.inject({ method: 'GET', url: '/api/v1/meta/version' });
    expect(metaRes.statusCode).toBe(200);
    const meta = metaRes.json<AppVersionMeta>();
    expect(meta.latestExtensionVersion).toBe('2.1.0');
    expect(meta.serverVersion).toBe('2.0.0');
    expect(meta.releaseUrl).toBe('https://example.com/releases/2.1.0');
  });

  it('handles register, login, /me, refresh token rotation, logout, and Google auth', async () => {
    const googleVerifier = vi.fn(async (idToken: string) => {
      if (idToken === 'valid-google-token') {
        return {
          sub: 'google-sub-99',
          email: 'google.user@example.com',
          displayName: 'Google Learner',
          avatarUrl: 'https://example.com/avatar.png',
          emailVerified: true
        };
      }
      return null;
    });

    const { app } = await createTestApp({ googleTokenVerifier: googleVerifier });

    // Validation error on short password
    const shortPwdRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'short@example.com', password: '123' }
    });
    expect(shortPwdRes.statusCode).toBe(400);

    // Register
    const session = await registerUser(app, 'alice@example.com');
    expect(session.user.email).toBe('alice@example.com');
    expect(session.user.role).toBe('free');
    expect(session.accessToken.length).toBeGreaterThan(20);
    expect(session.refreshToken.length).toBeGreaterThan(20);

    // Duplicate email rejected
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'alice@example.com', password: 'strong-password-123' }
    });
    expect(dupRes.statusCode).toBe(409);

    // Login wrong password
    const badLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'alice@example.com', password: 'wrong-password' }
    });
    expect(badLogin.statusCode).toBe(401);

    // Login success
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'alice@example.com', password: 'strong-password-123' }
    });
    expect(loginRes.statusCode).toBe(200);
    const loginSession = loginRes.json<AuthSession>();

    // GET /me
    const meRes = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${loginSession.accessToken}` }
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json<AuthUser>().email).toBe('alice@example.com');

    // Refresh token rotation
    const refreshRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: loginSession.refreshToken }
    });
    expect(refreshRes.statusCode).toBe(200);
    const rotated = refreshRes.json<AuthSession>();
    expect(rotated.refreshToken).not.toBe(loginSession.refreshToken);

    // Reusing old refresh token fails
    const reuseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: loginSession.refreshToken }
    });
    expect(reuseRes.statusCode).toBe(401);

    // Logout revokes current refresh token
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      payload: { refreshToken: rotated.refreshToken }
    });
    expect(logoutRes.statusCode).toBe(200);

    const afterLogoutRefresh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: rotated.refreshToken }
    });
    expect(afterLogoutRefresh.statusCode).toBe(401);

    // Google login invalid token
    const badGoogle = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'invalid-token' }
    });
    expect(badGoogle.statusCode).toBe(401);

    // Google login valid token
    const goodGoogle = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'valid-google-token' }
    });
    expect(goodGoogle.statusCode).toBe(200);
    const googleSession = goodGoogle.json<AuthSession>();
    expect(googleSession.user.email).toBe('google.user@example.com');
    expect(googleSession.user.displayName).toBe('Google Learner');
    expect(googleVerifier).toHaveBeenCalledTimes(2);
  });

  it('enforces RBAC across free, pro, and admin roles including quota 429 and media access', async () => {
    const aiProvider = vi.fn(
      async (): Promise<ProAiExampleItem[]> => [
        {
          level: 'B1',
          source: 'Det är lagom varmt ute idag.',
          translation: 'It is just warm enough outside today.'
        }
      ]
    );

    const { app, repository } = await createTestApp({ aiExamplesProvider: aiProvider });

    const freeSession = await registerUser(app, 'free@example.com');
    const proSession = await registerUser(app, 'pro@example.com');
    const adminSession = await registerUser(app, 'admin@example.com');

    // Promote admin directly in repository
    await repository.updateUser(adminSession.user.id, { role: 'admin' });

    // Free user gets 403 on pro AI, pro media, and admin endpoints
    const freeAiRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/examples',
      headers: { authorization: `Bearer ${freeSession.accessToken}` },
      payload: { word: 'lagom', sourceLang: 'sv', nativeLang: 'en' }
    });
    expect(freeAiRes.statusCode).toBe(403);

    const freeMediaRes = await app.inject({
      method: 'POST',
      url: '/api/v1/media/upload',
      headers: { authorization: `Bearer ${freeSession.accessToken}` },
      payload: {
        key: 'shot-1.webp',
        base64: Buffer.from('fake-webp-bytes').toString('base64'),
        contentType: 'image/webp'
      }
    });
    expect(freeMediaRes.statusCode).toBe(403);

    const freeAdminRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/users',
      headers: { authorization: `Bearer ${freeSession.accessToken}` }
    });
    expect(freeAdminRes.statusCode).toBe(403);

    // Admin lists users and upgrades pro user with quota = 1
    const usersRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/users',
      headers: { authorization: `Bearer ${adminSession.accessToken}` }
    });
    expect(usersRes.statusCode).toBe(200);
    expect(usersRes.json<AuthUser[]>().length).toBe(3);

    const promoteRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/users/${proSession.user.id}`,
      headers: { authorization: `Bearer ${adminSession.accessToken}` },
      payload: { role: 'pro', aiMonthlyQuota: 1 }
    });
    expect(promoteRes.statusCode).toBe(200);
    expect(promoteRes.json<AuthUser>().role).toBe('pro');
    expect(promoteRes.json<AuthUser>().aiMonthlyQuota).toBe(1);

    // Pro user calls AI examples -> succeeds on 1st call, 429 on 2nd call
    const proAi1 = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/examples',
      headers: { authorization: `Bearer ${proSession.accessToken}` },
      payload: { word: 'lagom', sourceLang: 'sv', nativeLang: 'en', count: 1 }
    });
    expect(proAi1.statusCode).toBe(200);
    const proAi1Body = proAi1.json<{ examples: ProAiExampleItem[]; quotaRemaining: number }>();
    expect(proAi1Body.examples).toHaveLength(1);
    expect(proAi1Body.quotaRemaining).toBe(0);

    const proAi2 = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/examples',
      headers: { authorization: `Bearer ${proSession.accessToken}` },
      payload: { word: 'lagom', sourceLang: 'sv', nativeLang: 'en' }
    });
    expect(proAi2.statusCode).toBe(429);

    // Pro user uploads and downloads media
    const uploadPayload = Buffer.concat([
      Buffer.from('RIFF\x0c\x00\x00\x00WEBP', 'binary'),
      Buffer.from('VP8 -payload', 'binary')
    ]);
    const uploadRes = await app.inject({
      method: 'POST',
      url: '/api/v1/media/upload',
      headers: { authorization: `Bearer ${proSession.accessToken}` },
      payload: {
        key: 'frame-42.webp',
        base64: uploadPayload.toString('base64'),
        contentType: 'image/webp'
      }
    });
    expect(uploadRes.statusCode).toBe(201);

    const downloadRes = await app.inject({
      method: 'GET',
      url: '/api/v1/media/frame-42.webp',
      headers: { authorization: `Bearer ${proSession.accessToken}` }
    });
    expect(downloadRes.statusCode).toBe(200);
    expect(downloadRes.headers['content-type']).toBe('image/webp');
    expect(downloadRes.headers['x-content-type-options']).toBe('nosniff');
    expect(downloadRes.rawPayload.equals(uploadPayload)).toBe(true);

    const invalidTypeUpload = await app.inject({
      method: 'POST',
      url: '/api/v1/media/upload',
      headers: { authorization: `Bearer ${proSession.accessToken}` },
      payload: {
        key: 'xss.html',
        base64: Buffer.from('<script>alert(1)</script>').toString('base64'),
        contentType: 'text/html'
      }
    });
    expect(invalidTypeUpload.statusCode).toBe(400);

    const spoofedBytesUpload = await app.inject({
      method: 'POST',
      url: '/api/v1/media/upload',
      headers: { authorization: `Bearer ${proSession.accessToken}` },
      payload: {
        key: 'spoofed.webp',
        base64: Buffer.from('<script>alert(1)</script>').toString('base64'),
        contentType: 'image/webp'
      }
    });
    expect(spoofedBytesUpload.statusCode).toBe(400);

    const mismatchedExtUpload = await app.inject({
      method: 'POST',
      url: '/api/v1/media/upload',
      headers: { authorization: `Bearer ${proSession.accessToken}` },
      payload: {
        key: 'xss.html',
        base64: uploadPayload.toString('base64'),
        contentType: 'image/webp'
      }
    });
    expect(mismatchedExtUpload.statusCode).toBe(400);

    // Admin updates app version meta
    const patchMetaRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/meta/version',
      headers: { authorization: `Bearer ${adminSession.accessToken}` },
      payload: {
        latestExtensionVersion: '2.2.0',
        releaseUrl: 'https://example.com/releases/2.2.0'
      }
    });
    expect(patchMetaRes.statusCode).toBe(200);
    expect(patchMetaRes.json<AppVersionMeta>().latestExtensionVersion).toBe('2.2.0');

    // Admin imports a new lexicon entry
    const newEntry: LexiconEntry = {
      id: 'sv:mysig',
      lang: 'sv',
      lemma: 'mysig',
      normalizedLemma: 'mysig',
      partOfSpeech: 'adjective',
      forms: [{ form: 'mysigt', tags: ['neuter'] }],
      translations: { en: ['cozy', 'pleasant'], uk: ['затишний'] },
      senses: [],
      synonyms: ['trevlig'],
      idioms: [],
      examples: [],
      sources: ['kaikki'],
      updatedAt: '2026-02-01T00:00:00.000Z'
    };
    const importRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/lexicon/import',
      headers: { authorization: `Bearer ${adminSession.accessToken}` },
      payload: { entries: [newEntry] }
    });
    expect(importRes.statusCode).toBe(200);
    expect(importRes.json<{ imported: number }>().imported).toBe(1);

    const importedLookup = await app.inject({
      method: 'GET',
      url: '/api/v1/lexicon/sv/mysig'
    });
    expect(importedLookup.statusCode).toBe(200);
    expect(importedLookup.json<LexiconEntry>().lemma).toBe('mysig');
  });

  it('syncs cards & watch history, filters empty watch history, and serves lexicon & word page payload', async () => {
    const korpFetcher = vi.fn(
      async (_lang: string, lemma: string): Promise<LexiconExample[]> => [
        {
          sourceText: `Det var helt ${lemma} i dag.`,
          source: 'korp',
          corpus: 'SUC3'
        }
      ]
    );

    const { app } = await createTestApp({ korpExamplesFetcher: korpFetcher });
    const session = await registerUser(app, 'learner@example.com');

    const card = createSampleCard();
    const cardRecord: SyncCardRecord = {
      card,
      updatedAt: '2026-02-01T10:05:00.000Z'
    };
    const meaningfulHistory = createSampleHistory({
      id: 'hist-meaningful',
      translatedWordsCount: 3,
      savedCardsCount: 0,
      updatedAt: '2026-02-01T10:06:00.000Z'
    });
    const emptyHistory = createSampleHistory({
      id: 'hist-empty',
      videoId: 'yt-ignored',
      translatedWordsCount: 0,
      savedCardsCount: 0,
      updatedAt: '2026-02-01T10:07:00.000Z'
    });

    const pushRes = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      headers: { authorization: `Bearer ${session.accessToken}` },
      payload: {
        clientId: 'ext-1',
        cards: [cardRecord],
        watchHistory: [meaningfulHistory, emptyHistory]
      }
    });
    expect(pushRes.statusCode).toBe(200);
    const pushBody = pushRes.json<SyncPushResponse>();
    expect(pushBody.acceptedCards).toBe(1);
    expect(pushBody.acceptedHistory).toBe(1);

    // Pull without cursor returns card + only meaningful history
    const pullRes = await app.inject({
      method: 'GET',
      url: '/api/v1/sync/pull',
      headers: { authorization: `Bearer ${session.accessToken}` }
    });
    expect(pullRes.statusCode).toBe(200);
    const pullBody = pullRes.json<SyncPullResponse>();
    expect(pullBody.cards).toHaveLength(1);
    expect(pullBody.watchHistory).toHaveLength(1);
    expect(pullBody.watchHistory[0]?.id).toBe('hist-meaningful');

    // Pull with cursor at latest returns empty delta
    const deltaRes = await app.inject({
      method: 'GET',
      url: `/api/v1/sync/pull?cursor=${encodeURIComponent(pullBody.cursor)}`,
      headers: { authorization: `Bearer ${session.accessToken}` }
    });
    expect(deltaRes.statusCode).toBe(200);
    const deltaBody = deltaRes.json<SyncPullResponse>();
    expect(deltaBody.cards).toHaveLength(0);
    expect(deltaBody.watchHistory).toHaveLength(0);

    // Direct /cards and /history endpoints
    const cardsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/cards',
      headers: { authorization: `Bearer ${session.accessToken}` }
    });
    expect(cardsRes.statusCode).toBe(200);
    expect(cardsRes.json<VocabularyCard[]>()).toHaveLength(1);

    const historyRes = await app.inject({
      method: 'GET',
      url: '/api/v1/history',
      headers: { authorization: `Bearer ${session.accessToken}` }
    });
    expect(historyRes.statusCode).toBe(200);
    expect(historyRes.json<WatchHistoryItem[]>()).toHaveLength(1);

    // Lexicon lookup and search
    const lexRes = await app.inject({ method: 'GET', url: '/api/v1/lexicon/sv/lagom' });
    expect(lexRes.statusCode).toBe(200);
    expect(lexRes.json<LexiconEntry>().lemma).toBe('lagom');

    const lexMissing = await app.inject({ method: 'GET', url: '/api/v1/lexicon/sv/nonexistentword' });
    expect(lexMissing.statusCode).toBe(404);

    const searchRes = await app.inject({
      method: 'GET',
      url: '/api/v1/lexicon/search?q=coffee&lang=sv'
    });
    expect(searchRes.statusCode).toBe(200);
    expect(searchRes.json<LexiconEntry[]>().some((e) => e.lemma === 'fika')).toBe(true);

    // Word page payload (fetches Korp once, then serves from cache)
    const wordRes1 = await app.inject({
      method: 'GET',
      url: `/api/v1/words/${card.id}`,
      headers: { authorization: `Bearer ${session.accessToken}` }
    });
    expect(wordRes1.statusCode).toBe(200);
    const wordPayload = wordRes1.json<WordPagePayload>();
    expect(wordPayload.card?.id).toBe(card.id);
    expect(wordPayload.lexicon?.lemma).toBe('lagom');
    expect(wordPayload.korpExamples).toHaveLength(1);
    expect(wordPayload.aiExamples).toHaveLength(1);
    expect(wordPayload.canGenerateAiExamples).toBe(false);

    // Second request uses Korp cache
    const wordRes2 = await app.inject({
      method: 'GET',
      url: `/api/v1/words/${card.id}`,
      headers: { authorization: `Bearer ${session.accessToken}` }
    });
    expect(wordRes2.statusCode).toBe(200);
    expect(korpFetcher).toHaveBeenCalledTimes(1);
  });

  it('seeds the default test admin account only when explicitly enabled outside production', async () => {
    const { app: defaultApp } = await createTestApp();
    const defaultLoginRes = await defaultApp.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'admin', password: 'admin' }
    });
    expect(defaultLoginRes.statusCode).toBe(401);

    const { app } = await createTestApp({ config: { seedTestAdmin: true } });

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'admin', password: 'admin' }
    });
    expect(loginRes.statusCode).toBe(200);
    const session = loginRes.json<AuthSession>();
    expect(session.user.email).toBe('admin');
    expect(session.user.role).toBe('admin');
    expect(session.user.aiMonthlyQuota).toBe(10000);

    const adminUsersRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/users',
      headers: { authorization: `Bearer ${session.accessToken}` }
    });
    expect(adminUsersRes.statusCode).toBe(200);
    expect(adminUsersRes.json<AuthUser[]>().some((u) => u.email === 'admin')).toBe(true);
  });

  it('refuses to link an unverified Google email to an existing account', async () => {
    const { app } = await createTestApp({
      googleTokenVerifier: async () => ({
        sub: 'google-unverified-sub',
        email: 'victim@example.com',
        emailVerified: false,
        displayName: 'Attacker'
      })
    });

    await registerUser(app, 'victim@example.com');

    const googleRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'unverified-token' }
    });
    expect(googleRes.statusCode).toBe(403);
  });

  it('enforces production JWT_SECRET, explicit CORS_ORIGIN, and disables test admin seeding in production', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await expect(
        buildServer({
          config: { corsOrigin: 'https://app.example.com' }
        })
      ).rejects.toThrow(/JWT_SECRET/i);

      await expect(
        buildServer({
          config: {
            jwtSecret: 'strong-production-secret-value-123',
            corsOrigin: '*'
          }
        })
      ).rejects.toThrow(/CORS_ORIGIN/i);

      const prodApp = await buildServer({
        config: {
          jwtSecret: 'strong-production-secret-value-123',
          corsOrigin: 'https://app.example.com',
          seedTestAdmin: true
        }
      });
      appsToClose.push(prodApp);

      const adminLogin = await prodApp.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'admin', password: 'admin' }
      });
      expect(adminLogin.statusCode).toBe(401);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });

  it('migrates legacy cards without contexts[] on sync push and merges conflicting pushes commutatively', async () => {
    const { app: appOrderAB } = await createTestApp();
    const { app: appOrderBA } = await createTestApp();
    const sessionAB = await registerUser(appOrderAB, 'sync-ab@example.com');
    const sessionBA = await registerUser(appOrderBA, 'sync-ba@example.com');

    // Legacy payload lacking `contexts` property (simulating an older extension client)
    const baseCardA = createSampleCard({
      id: 'device-a-card',
      createdAt: '2026-02-01T10:00:00.000Z',
      contextSentence: 'Kaffet är lagom varmt.',
      contextTranslation: 'The coffee is just warm enough.',
      videoId: 'yt-vid-1',
      videoTitle: 'Swedish Daily Vlogs',
      timestampSec: 42,
      sourceUrl: 'https://www.youtube.com/watch?v=yt-vid-1&t=42s',
      fsrsState: {
        due: '2026-02-10T10:00:00.000Z',
        stability: 14.2,
        difficulty: 4.1,
        elapsed_days: 3,
        scheduled_days: 14,
        learning_steps: 0,
        reps: 4,
        lapses: 0,
        state: 2,
        last_review: '2026-02-03T10:00:00.000Z'
      }
    });
    const { contexts: _omittedContexts, ...legacyPayloadWithoutContexts } = baseCardA;

    const deviceBCard = createSampleCard({
      id: 'device-b-card',
      createdAt: '2026-02-02T12:00:00.000Z',
      contextSentence: 'Det är lagom långt till stranden.',
      contextTranslation: 'It is a reasonable distance to the beach.',
      videoId: 'yt-vid-2',
      videoTitle: 'Summer in Halland',
      timestampSec: 115,
      sourceUrl: 'https://www.youtube.com/watch?v=yt-vid-2&t=115s',
      fsrsState: {
        due: '2026-02-03T12:00:00.000Z',
        stability: 2.0,
        difficulty: 5.0,
        elapsed_days: 0,
        scheduled_days: 1,
        learning_steps: 0,
        reps: 1,
        lapses: 0,
        state: 1,
        last_review: '2026-02-02T12:00:00.000Z'
      }
    });

    const recordA = {
      card: legacyPayloadWithoutContexts,
      updatedAt: '2026-02-03T10:00:00.000Z'
    };
    const recordB: SyncCardRecord = {
      card: deviceBCard,
      updatedAt: '2026-02-04T12:00:00.000Z'
    };

    // Server 1 receives A then B
    expect(
      (
        await appOrderAB.inject({
          method: 'POST',
          url: '/api/v1/sync/push',
          headers: { authorization: `Bearer ${sessionAB.accessToken}` },
          payload: { cards: [recordA] }
        })
      ).statusCode
    ).toBe(200);
    expect(
      (
        await appOrderAB.inject({
          method: 'POST',
          url: '/api/v1/sync/push',
          headers: { authorization: `Bearer ${sessionAB.accessToken}` },
          payload: { cards: [recordB] }
        })
      ).statusCode
    ).toBe(200);

    // Server 2 receives B then A
    expect(
      (
        await appOrderBA.inject({
          method: 'POST',
          url: '/api/v1/sync/push',
          headers: { authorization: `Bearer ${sessionBA.accessToken}` },
          payload: { cards: [recordB] }
        })
      ).statusCode
    ).toBe(200);
    expect(
      (
        await appOrderBA.inject({
          method: 'POST',
          url: '/api/v1/sync/push',
          headers: { authorization: `Bearer ${sessionBA.accessToken}` },
          payload: { cards: [recordA] }
        })
      ).statusCode
    ).toBe(200);

    const cardsAB = (
      await appOrderAB.inject({
        method: 'GET',
        url: '/api/v1/cards',
        headers: { authorization: `Bearer ${sessionAB.accessToken}` }
      })
    ).json<VocabularyCard[]>();

    const cardsBA = (
      await appOrderBA.inject({
        method: 'GET',
        url: '/api/v1/cards',
        headers: { authorization: `Bearer ${sessionBA.accessToken}` }
      })
    ).json<VocabularyCard[]>();

    expect(cardsAB).toHaveLength(1);
    expect(cardsBA).toHaveLength(1);
    expect(cardsAB[0]).toEqual(cardsBA[0]);
    expect(cardsAB[0]?.contexts).toHaveLength(2);
    expect(cardsAB[0]?.fsrsState.reps).toBe(4);
    expect(cardsAB[0]?.fsrsState.stability).toBe(14.2);
  });
});
