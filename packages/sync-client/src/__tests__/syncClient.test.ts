import { describe, expect, it, vi } from 'vitest';
import {
  migrateCardContexts,
  type AppVersionMeta,
  type AuthSession,
  type AuthUser,
  type CardEncounter,
  type FSRSState,
  type LexiconEntry,
  type SyncOutboxItem,
  type SyncPullResponse,
  type SyncPushResponse,
  type VocabularyCard,
  type WatchHistoryItem,
  type WordPagePayload
} from '@langai/contracts';
import {
  ApiError,
  AuthClient,
  LexiconApiClient,
  SyncEngine,
  WatchSessionTracker,
  mergeVocabularyCards
} from '../index';
import type { SyncStorageAdapter, WatchSessionInput } from '../index';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-1',
    email: 'learner@example.com',
    displayName: 'Learner',
    role: 'pro',
    aiMonthlyQuota: 300,
    aiMonthlyUsed: 12,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  };
}

function makeSession(overrides: Partial<AuthSession> = {}): AuthSession {
  return {
    accessToken: 'access-token-1',
    refreshToken: 'refresh-token-1',
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    user: makeUser(),
    ...overrides
  };
}

function makeFsrs(overrides: Partial<FSRSState> = {}): FSRSState {
  return {
    due: '2026-06-01T00:00:00.000Z',
    stability: 4.5,
    difficulty: 5.0,
    elapsed_days: 1,
    scheduled_days: 4,
    learning_steps: 0,
    reps: 2,
    lapses: 0,
    state: 2,
    last_review: '2026-05-28T10:00:00.000Z',
    ...overrides
  };
}

function makeEncounter(overrides: Partial<CardEncounter> = {}): CardEncounter {
  return {
    id: 'enc-1',
    surfaceWord: 'sprang',
    contextSentence: 'Han sprang hem.',
    contextTranslation: 'He ran home.',
    videoId: 'vid-1',
    videoTitle: 'Swedish Vlog',
    timestampSec: 42.2,
    source: 'youtube',
    createdAt: '2026-05-28T10:00:00.000Z',
    ...overrides
  };
}

function makeCard(overrides: Partial<VocabularyCard> = {}): VocabularyCard {
  return migrateCardContexts({
    id: 'card-1',
    word: 'sprang',
    lemma: 'springa',
    normalizedLemma: 'springa',
    surfaceForms: ['sprang', 'springa'],
    synonyms: ['lopa'],
    acceptedTranslations: ['run'],
    partOfSpeech: 'verb',
    encounters: [makeEncounter()],
    translation: 'run',
    aiExplanation: null,
    contextSentence: 'Han sprang hem.',
    contextTranslation: 'He ran home.',
    videoId: 'vid-1',
    videoTitle: 'Swedish Vlog',
    timestampSec: 42,
    sourceLang: 'sv',
    nativeLang: 'en',
    createdAt: '2026-05-01T00:00:00.000Z',
    fsrsState: makeFsrs(),
    source: 'youtube',
    sourceLabel: 'YouTube',
    ...overrides
  });
}

function createMemoryStorage(): {
  adapter: SyncStorageAdapter;
  outbox: SyncOutboxItem[];
  cards: Map<string, VocabularyCard>;
  history: Map<string, WatchHistoryItem>;
  getStoredCursor: () => string | null;
} {
  const outbox: SyncOutboxItem[] = [];
  const cards = new Map<string, VocabularyCard>();
  const history = new Map<string, WatchHistoryItem>();
  let cursor: string | null = null;

  const adapter: SyncStorageAdapter = {
    async getOutbox() {
      return outbox.map((item) => ({ ...item }));
    },
    async enqueueOutbox(item) {
      outbox.push({ ...item });
    },
    async removeOutboxItems(ids) {
      const idSet = new Set(ids);
      for (let i = outbox.length - 1; i >= 0; i -= 1) {
        if (idSet.has(outbox[i].id)) {
          outbox.splice(i, 1);
        }
      }
    },
    async markOutboxAttempt(id, error) {
      const item = outbox.find((entry) => entry.id === id);
      if (item) {
        item.attempts += 1;
        item.lastError = error;
      }
    },
    async getCursor() {
      return cursor;
    },
    async setCursor(nextCursor) {
      cursor = nextCursor;
    },
    async getAllCards() {
      return Array.from(cards.values());
    },
    async upsertCard(card) {
      cards.set(card.id, card);
    },
    async deleteCard(cardId) {
      cards.delete(cardId);
    },
    async getAllWatchHistory() {
      return Array.from(history.values());
    },
    async upsertWatchHistory(item) {
      history.set(item.id, item);
    }
  };

  return {
    adapter,
    outbox,
    cards,
    history,
    getStoredCursor: () => cursor
  };
}

describe('AuthClient', () => {
  it('registers, logs in, and logs in with Google while persisting session', async () => {
    const sessionBox: { current: AuthSession | null } = { current: null };
    const expected = makeSession();

    const fetchFn = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/register')) {
        return jsonResponse(expected, 201);
      }
      if (url.endsWith('/api/v1/auth/login')) {
        return jsonResponse({ ...expected, accessToken: 'login-token' }, 200);
      }
      if (url.endsWith('/api/v1/auth/google')) {
        return jsonResponse({ ...expected, accessToken: 'google-token' }, 200);
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });

    const client = new AuthClient({
      serverUrl: 'https://api.example.com/',
      fetchFn,
      getSession: async () => sessionBox.current,
      setSession: async (next) => {
        sessionBox.current = next;
      }
    });

    const reg = await client.register('a@b.com', 'secret123', 'Alice');
    expect(reg.accessToken).toBe('access-token-1');
    expect(sessionBox.current?.accessToken).toBe('access-token-1');

    const logged = await client.login('a@b.com', 'secret123');
    expect(logged.accessToken).toBe('login-token');
    expect(sessionBox.current?.accessToken).toBe('login-token');

    const google = await client.loginWithGoogle('google-id-token');
    expect(google.accessToken).toBe('google-token');
    expect(sessionBox.current?.accessToken).toBe('google-token');
  });

  it('auto-refreshes token when expiresAt is within 60 seconds and deduplicates concurrent refreshes', async () => {
    let storedSession: AuthSession | null = makeSession({
      accessToken: 'expiring-soon',
      expiresAt: new Date(Date.now() + 20_000).toISOString()
    });

    const refreshedSession = makeSession({
      accessToken: 'fresh-access-token',
      refreshToken: 'fresh-refresh-token',
      expiresAt: new Date(Date.now() + 30 * 60_000).toISOString()
    });

    let refreshCalls = 0;
    const fetchFn = vi.fn<typeof fetch>(async () => {
      refreshCalls += 1;
      return jsonResponse(refreshedSession, 200);
    });

    const client = new AuthClient({
      serverUrl: 'https://api.example.com',
      fetchFn,
      getSession: async () => storedSession,
      setSession: async (next) => {
        storedSession = next;
      }
    });

    const [t1, t2] = await Promise.all([
      client.getValidAccessToken(),
      client.getValidAccessToken()
    ]);

    expect(t1).toBe('fresh-access-token');
    expect(t2).toBe('fresh-access-token');
    expect(refreshCalls).toBe(1);
    expect(storedSession?.refreshToken).toBe('fresh-refresh-token');
  });

  it('clears session on 401 refresh and always clears session on logout', async () => {
    let storedSession: AuthSession | null = makeSession();
    const fetchFn = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/refresh')) {
        return jsonResponse({ error: 'Token revoked' }, 401);
      }
      throw new TypeError('Network down');
    });

    const client = new AuthClient({
      serverUrl: 'https://api.example.com',
      fetchFn,
      getSession: async () => storedSession,
      setSession: async (next) => {
        storedSession = next;
      }
    });

    const refreshed = await client.refresh();
    expect(refreshed).toBeNull();
    expect(storedSession).toBeNull();

    storedSession = makeSession();
    await client.logout();
    expect(storedSession).toBeNull();
  });

  it('fetches current user via getMe and retries once after 401', async () => {
    let storedSession: AuthSession | null = makeSession();
    let meCalls = 0;

    const fetchFn = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        meCalls += 1;
        if (meCalls === 1) {
          return jsonResponse({ error: 'Expired' }, 401);
        }
        return jsonResponse({ user: makeUser({ displayName: 'Updated Name' }) }, 200);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        return jsonResponse(makeSession({ accessToken: 'new-token' }), 200);
      }
      return jsonResponse({}, 404);
    });

    const client = new AuthClient({
      serverUrl: 'https://api.example.com',
      fetchFn,
      getSession: async () => storedSession,
      setSession: async (next) => {
        storedSession = next;
      }
    });

    const me = await client.getMe();
    expect(me?.displayName).toBe('Updated Name');
    expect(storedSession?.user.displayName).toBe('Updated Name');
    expect(meCalls).toBe(2);
  });
});

describe('mergeVocabularyCards', () => {
  it('is idempotent and deduplicates string lists case-insensitively', () => {
    const local = makeCard({
      surfaceForms: ['Sprang', 'springa'],
      synonyms: ['Lopa', 'kuta'],
      acceptedTranslations: ['run', 'sprint'],
      partOfSpeech: undefined,
      mediaBlobKey: undefined,
      sourceUrl: 'https://youtube.com/watch?v=vid-1&t=42'
    });

    const remote = makeCard({
      surfaceForms: ['sprang', 'springer'],
      synonyms: ['lopa', 'rusa'],
      acceptedTranslations: ['RUN', 'dash'],
      partOfSpeech: 'verb',
      mediaBlobKey: 'blob-key-123',
      sourceUrl: undefined,
      aiExplanation: {
        lemma: 'springa',
        partOfSpeech: 'verb',
        contextualTranslation: 'to run',
        grammarNote: 'Irregular verb: springa - sprang - sprungit',
        examples: [{ source: 'Jag springer.', translation: 'I run.' }]
      }
    });

    const mergedOnce = mergeVocabularyCards(local, remote);
    const mergedReverse = mergeVocabularyCards(remote, local);
    const mergedTwice = mergeVocabularyCards(mergedOnce, remote);
    const mergedWithLocal = mergeVocabularyCards(mergedOnce, local);

    expect(mergedOnce.surfaceForms).toEqual(['Sprang', 'springa', 'springer']);
    expect(mergedOnce.synonyms).toEqual(['kuta', 'Lopa', 'rusa']);
    expect(mergedOnce.acceptedTranslations).toEqual(['dash', 'RUN', 'sprint']);
    expect(mergedOnce.partOfSpeech).toBe('verb');
    expect(mergedOnce.mediaBlobKey).toBe('blob-key-123');
    expect(mergedOnce.sourceUrl).toBe('https://youtube.com/watch?v=vid-1&t=42');
    expect(mergedOnce.aiExplanation?.grammarNote).toContain('Irregular verb');

    expect(mergedReverse).toEqual(mergedOnce);
    expect(mergedTwice).toEqual(mergedOnce);
    expect(mergedWithLocal).toEqual(mergedOnce);
  });

  it('picks FSRS state by higher reps, then newer last_review, then newer due', () => {
    const higherReps = makeCard({
      fsrsState: makeFsrs({ reps: 5, last_review: '2026-05-01T00:00:00.000Z' })
    });
    const lowerReps = makeCard({
      fsrsState: makeFsrs({ reps: 2, last_review: '2026-05-30T00:00:00.000Z' })
    });
    expect(mergeVocabularyCards(lowerReps, higherReps).fsrsState.reps).toBe(5);

    const olderReview = makeCard({
      fsrsState: makeFsrs({ reps: 3, last_review: '2026-05-10T00:00:00.000Z' })
    });
    const newerReview = makeCard({
      fsrsState: makeFsrs({ reps: 3, last_review: '2026-05-20T00:00:00.000Z' })
    });
    expect(mergeVocabularyCards(olderReview, newerReview).fsrsState.last_review).toBe(
      '2026-05-20T00:00:00.000Z'
    );

    const earlierDue = makeCard({
      fsrsState: makeFsrs({ reps: 0, last_review: undefined, due: '2026-06-01T00:00:00.000Z' })
    });
    const laterDue = makeCard({
      fsrsState: makeFsrs({ reps: 0, last_review: undefined, due: '2026-06-05T00:00:00.000Z' })
    });
    expect(mergeVocabularyCards(earlierDue, laterDue).fsrsState.due).toBe(
      '2026-06-05T00:00:00.000Z'
    );
  });

  it('deduplicates encounters by id and semantic key, sorts descending, and caps at 25', () => {
    const localEncounters: CardEncounter[] = [];
    const remoteEncounters: CardEncounter[] = [];

    for (let i = 0; i < 20; i += 1) {
      localEncounters.push(
        makeEncounter({
          id: `local-${i}`,
          videoId: `vid-${i}`,
          timestampSec: i * 10,
          surfaceWord: 'sprang',
          createdAt: new Date(Date.UTC(2026, 4, 1, 0, i)).toISOString()
        })
      );
    }

    for (let i = 0; i < 15; i += 1) {
      remoteEncounters.push(
        makeEncounter({
          id: `remote-${i}`,
          videoId: `remote-vid-${i}`,
          timestampSec: i * 10,
          surfaceWord: 'springer',
          createdAt: new Date(Date.UTC(2026, 4, 2, 0, i)).toISOString()
        })
      );
    }

    // Semantic duplicate of local-5 (same videoId, rounded timestampSec, lowercased surfaceWord)
    remoteEncounters.push(
      makeEncounter({
        id: 'semantic-dup',
        videoId: 'vid-5',
        timestampSec: 50.3,
        surfaceWord: 'SPRANG',
        mediaBlobKey: 'enriched-blob',
        createdAt: new Date(Date.UTC(2026, 4, 1, 0, 5)).toISOString()
      })
    );

    const merged = mergeVocabularyCards(
      makeCard({ encounters: localEncounters }),
      makeCard({ encounters: remoteEncounters })
    );

    expect(merged.encounters).toHaveLength(25);
    expect(merged.encounters?.[0].id).toBe('remote-14');

    const vid5Encounters = (merged.encounters ?? []).filter((e) => e.videoId === 'vid-5');
    expect(vid5Encounters.length).toBeLessThanOrEqual(1);

    // Check strict descending order
    const timestamps = (merged.encounters ?? []).map((e) => Date.parse(e.createdAt));
    for (let i = 1; i < timestamps.length; i += 1) {
      expect(timestamps[i - 1]).toBeGreaterThanOrEqual(timestamps[i]);
    }
  });
});

describe('SyncEngine', () => {
  it('retries push on 5xx errors with exponential backoff and removes outbox items on success', async () => {
    const store = createMemoryStorage();
    const sleeps: number[] = [];
    let pushAttempts = 0;

    const fetchFn = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/sync/push')) {
        pushAttempts += 1;
        if (pushAttempts < 3) {
          return jsonResponse({ error: 'Temporary outage' }, 503);
        }
        const res: SyncPushResponse = {
          acceptedCards: 1,
          acceptedHistory: 1,
          cursor: 'cursor-1',
          serverTime: '2026-06-01T12:00:00.000Z'
        };
        return jsonResponse(res, 200);
      }
      return jsonResponse({}, 404);
    });

    const engine = new SyncEngine({
      serverUrl: 'https://api.example.com',
      authClient: { getValidAccessToken: async () => 'valid-token' },
      storage: store.adapter,
      fetchFn,
      baseRetryDelayMs: 100,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      }
    });

    await engine.queueCardUpsert(makeCard());
    await engine.queueWatchHistoryUpsert({
      id: 'youtube:vid-1',
      videoId: 'vid-1',
      videoTitle: 'Swedish Vlog',
      source: 'youtube',
      translatedWordsCount: 3,
      savedCardsCount: 1,
      lastWatchedAt: '2026-06-01T10:00:00.000Z',
      createdAt: '2026-06-01T09:00:00.000Z',
      updatedAt: '2026-06-01T10:00:00.000Z'
    });

    expect(store.outbox).toHaveLength(2);

    const pushResult = await engine.push();
    expect(pushAttempts).toBe(3);
    expect(sleeps).toEqual([100, 200]);
    expect(pushResult.acceptedCards).toBe(1);
    expect(pushResult.acceptedHistory).toBe(1);
    expect(store.outbox).toHaveLength(0);
  });

  it('marks outbox attempt and does not retry on 4xx errors', async () => {
    const store = createMemoryStorage();
    let calls = 0;

    const fetchFn = vi.fn<typeof fetch>(async () => {
      calls += 1;
      return jsonResponse({ error: 'Bad payload' }, 400);
    });

    const engine = new SyncEngine({
      serverUrl: 'https://api.example.com',
      authClient: { getValidAccessToken: async () => 'valid-token' },
      storage: store.adapter,
      fetchFn,
      baseRetryDelayMs: 0
    });

    await engine.queueCardDelete('card-99');
    await expect(engine.push()).rejects.toBeInstanceOf(ApiError);
    expect(calls).toBe(1);
    expect(store.outbox).toHaveLength(1);
    expect(store.outbox[0].attempts).toBe(1);
    expect(store.outbox[0].lastError).toBe('Bad payload');
  });

  it('pulls remote changes, merges cards, deletes tombstones, updates history and cursor via syncNow', async () => {
    const store = createMemoryStorage();
    await store.adapter.upsertCard(
      makeCard({
        id: 'card-1',
        surfaceForms: ['sprang'],
        fsrsState: makeFsrs({ reps: 1 })
      })
    );
    await store.adapter.upsertCard(makeCard({ id: 'card-to-delete' }));

    const fetchFn = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/sync/pull')) {
        const pullResponse: SyncPullResponse = {
          cards: [
            {
              card: makeCard({
                id: 'card-1',
                surfaceForms: ['springer'],
                fsrsState: makeFsrs({ reps: 4 })
              }),
              updatedAt: '2026-06-01T12:00:00.000Z',
              deletedAt: null
            },
            {
              card: makeCard({ id: 'card-to-delete' }),
              updatedAt: '2026-06-01T12:00:00.000Z',
              deletedAt: '2026-06-01T12:00:00.000Z'
            }
          ],
          watchHistory: [
            {
              id: 'youtube:vid-2',
              videoId: 'vid-2',
              videoTitle: 'News Clip',
              source: 'youtube',
              translatedWordsCount: 5,
              savedCardsCount: 2,
              lastWatchedAt: '2026-06-01T11:00:00.000Z',
              createdAt: '2026-06-01T10:00:00.000Z',
              updatedAt: '2026-06-01T11:00:00.000Z'
            }
          ],
          cursor: 'cursor-42',
          hasMore: false,
          serverTime: '2026-06-01T12:00:00.000Z'
        };
        return jsonResponse(pullResponse, 200);
      }
      return jsonResponse({}, 404);
    });

    const engine = new SyncEngine({
      serverUrl: 'https://api.example.com',
      authClient: { getValidAccessToken: async () => 'valid-token' },
      storage: store.adapter,
      fetchFn
    });

    const result = await engine.syncNow();
    expect(result.pulledCards).toBe(2);
    expect(result.pulledHistory).toBe(1);
    expect(result.cursor).toBe('cursor-42');
    expect(store.getStoredCursor()).toBe('cursor-42');

    const mergedCard = store.cards.get('card-1');
    expect(mergedCard?.surfaceForms).toEqual(['sprang', 'springer']);
    expect(mergedCard?.fsrsState.reps).toBe(4);
    expect(store.cards.has('card-to-delete')).toBe(false);
    expect(store.history.get('youtube:vid-2')?.translatedWordsCount).toBe(5);
  });
});

describe('WatchSessionTracker', () => {
  const sampleVideo: WatchSessionInput = {
    videoId: 'vid-untouched',
    videoTitle: 'Random Video',
    source: 'youtube',
    sourceLabel: 'YouTube',
    sourceUrl: 'https://youtube.com/watch?v=vid-untouched',
    sourceLang: 'sv',
    nativeLang: 'en'
  };

  it('NEVER persists untouched sessions started with startSession', () => {
    const persisted: WatchHistoryItem[] = [];
    const tracker = new WatchSessionTracker({
      onPersist: (item) => {
        persisted.push(item);
      }
    });

    tracker.startSession(sampleVideo);

    expect(persisted).toHaveLength(0);
    expect(tracker.getSession(sampleVideo.videoId)).toBeNull();
  });

  it('persists and increments counts when words are translated or cards are saved', async () => {
    const persisted: WatchHistoryItem[] = [];
    let tick = 0;
    const tracker = new WatchSessionTracker({
      onPersist: (item) => {
        persisted.push(item);
      },
      now: () => {
        tick += 1;
        return `2026-06-01T12:00:0${tick}.000Z`;
      }
    });

    tracker.startSession(sampleVideo);
    expect(persisted).toHaveLength(0);

    const afterTranslate1 = await tracker.recordWordTranslated({
      videoId: sampleVideo.videoId,
      videoTitle: sampleVideo.videoTitle,
      source: sampleVideo.source
    });
    expect(afterTranslate1.translatedWordsCount).toBe(1);
    expect(afterTranslate1.savedCardsCount).toBe(0);
    expect(afterTranslate1.sourceUrl).toBe(sampleVideo.sourceUrl);
    expect(afterTranslate1.sourceLang).toBe('sv');

    const afterTranslate2 = await tracker.recordWordTranslated(sampleVideo);
    expect(afterTranslate2.translatedWordsCount).toBe(2);
    expect(afterTranslate2.savedCardsCount).toBe(0);

    const afterSave = await tracker.recordCardSaved(sampleVideo);
    expect(afterSave.translatedWordsCount).toBe(2);
    expect(afterSave.savedCardsCount).toBe(1);
    expect(afterSave.createdAt).toBe('2026-06-01T12:00:01.000Z');
    expect(afterSave.updatedAt).toBe('2026-06-01T12:00:03.000Z');

    expect(persisted).toHaveLength(3);
    expect(tracker.getSession(sampleVideo.videoId)?.savedCardsCount).toBe(1);
    expect(tracker.getSession(sampleVideo.videoId)?.translatedWordsCount).toBe(2);
  });
});

describe('LexiconApiClient', () => {
  it('fetches lexicon entry, word page, Pro AI examples, and version meta', async () => {
    const lexiconEntry: LexiconEntry = {
      id: 'sv:springa',
      lang: 'sv',
      lemma: 'springa',
      normalizedLemma: 'springa',
      partOfSpeech: 'verb',
      forms: [{ form: 'sprang', tags: ['past'] }],
      translations: { en: ['run'] },
      senses: [],
      synonyms: ['lopa'],
      idioms: [],
      examples: [],
      sources: ['folkets'],
      updatedAt: '2026-06-01T00:00:00.000Z'
    };

    const wordPage: WordPagePayload = {
      card: makeCard(),
      lexicon: lexiconEntry,
      korpExamples: [],
      aiExamples: [{ level: 'B1', source: 'Vi sprang till bussen.', translation: 'We ran to the bus.' }],
      canGenerateAiExamples: true,
      aiQuotaRemaining: 288
    };

    const versionMeta: AppVersionMeta = {
      latestExtensionVersion: '2.1.0',
      serverVersion: '2.0.0',
      releaseUrl: 'https://github.com/example/releases/v2.1.0',
      updatedAt: '2026-06-01T00:00:00.000Z'
    };

    const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/lexicon/sv/springa')) {
        return jsonResponse(lexiconEntry, 200);
      }
      if (url.endsWith('/api/v1/lexicon/sv/missing')) {
        return jsonResponse({ error: 'Not found' }, 404);
      }
      if (url.endsWith('/api/v1/words/card-1')) {
        expect((init?.headers as Record<string, string>)?.Authorization).toBe('Bearer pro-token');
        return jsonResponse(wordPage, 200);
      }
      if (url.endsWith('/api/v1/ai/examples')) {
        expect((init?.headers as Record<string, string>)?.Authorization).toBe('Bearer pro-token');
        return jsonResponse(
          {
            examples: [{ level: 'A2', source: 'Hon springer snabbt.', translation: 'She runs fast.' }],
            aiQuotaRemaining: 287
          },
          200
        );
      }
      if (url.endsWith('/api/v1/meta/version')) {
        return jsonResponse(versionMeta, 200);
      }
      return jsonResponse({}, 404);
    });

    const client = new LexiconApiClient({
      serverUrl: 'https://api.example.com',
      authClient: { getValidAccessToken: async () => 'pro-token' },
      fetchFn
    });

    const entry = await client.fetchLexiconEntry('sv', 'springa');
    expect(entry?.lemma).toBe('springa');

    const missing = await client.fetchLexiconEntry('sv', 'missing');
    expect(missing).toBeNull();

    const page = await client.fetchWordPage('card-1');
    expect(page.canGenerateAiExamples).toBe(true);
    expect(page.lexicon?.id).toBe('sv:springa');

    const ai = await client.requestProAiExamples({
      word: 'sprang',
      lemma: 'springa',
      sourceLang: 'sv',
      nativeLang: 'en'
    });
    expect(ai.examples).toHaveLength(1);
    expect(ai.aiQuotaRemaining).toBe(287);

    const meta = await client.fetchVersionMeta();
    expect(meta.latestExtensionVersion).toBe('2.1.0');
  });
});
