import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createWordContext,
  getCardContexts,
  getPrimaryContext,
  mergeWordEntry,
  migrateCardContexts,
  type LegacyVocabularyCardInput,
  type VocabularyCard
} from '@langai/contracts';
import {
  DB_NAME,
  DB_VERSION,
  Rating,
  State,
  createInitialFsrsState,
  createVocabularyCard,
  formatCardsForTelegram,
  generateVocabularyCsv,
  getDB,
  getVocabulary,
  migrateVocabularyCardsContextsInDB,
  resolveCardSourceUrl,
  resetDBInstanceForTesting,
  resetMigrationStateForTesting,
  reviewCard,
  saveVocabularyCardAndGetCard
} from '../index';

async function deleteTestDatabase(): Promise<void> {
  resetDBInstanceForTesting();
  resetMigrationStateForTesting();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

describe('PR 1.2 — WordContext[] schema, idempotent storage migration, and deterministic merge', () => {
  beforeEach(async () => {
    await deleteTestDatabase();
  });

  afterEach(async () => {
    const db = await getDB().catch(() => null);
    db?.close();
    await deleteTestDatabase();
  });

  it('migrates legacy cards (with context and without context) idempotently without resetting FSRS progress', async () => {
    const matureFsrs = {
      due: '2026-04-15T10:00:00.000Z',
      stability: 38.4,
      difficulty: 4.6,
      elapsed_days: 12,
      scheduled_days: 38,
      learning_steps: 0,
      reps: 7,
      lapses: 1,
      state: State.Review,
      last_review: '2026-03-08T10:00:00.000Z'
    };

    // 1. Seed a pre-v6 (v5) IndexedDB with:
    //    - Card A: legacy card WITH flat context fields (no `contexts` array)
    //    - Card B: legacy card WITHOUT any context sentence (no `contexts` array)
    //    - Card C: legacy card using older `sentence` + `videoUrl` field aliases
    const v5Db = await openDB(DB_NAME, 5, {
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
        db.createObjectStore('ai_explanations', { keyPath: 'key' }).createIndex('updatedAt', 'updatedAt');
        const watch = db.createObjectStore('watch_history', { keyPath: 'id' });
        watch.createIndex('videoId', 'videoId');
        watch.createIndex('lastWatchedAt', 'lastWatchedAt');
        const outbox = db.createObjectStore('sync_outbox', { keyPath: 'id' });
        outbox.createIndex('createdAt', 'createdAt');
        outbox.createIndex('entityType', 'entityType');
        db.createObjectStore('kv_meta', { keyPath: 'key' });
      }
    });

    await v5Db.put('vocabulary_cards', {
      id: 'legacy-with-ctx',
      word: 'förutsättning',
      lemma: 'förutsättning',
      normalizedLemma: 'förutsättning',
      surfaceForms: ['förutsättning'],
      synonyms: ['villkor'],
      acceptedTranslations: ['передумова'],
      translation: 'передумова',
      aiExplanation: null,
      contextSentence: 'Tillit är en viktig förutsättning för samarbete.',
      contextTranslation: 'Довіра є важливою передумовою співпраці.',
      videoId: 'svt-doc-1',
      videoTitle: 'Svenska Dokumentärer',
      timestampSec: 127,
      sourceLang: 'sv',
      nativeLang: 'uk',
      createdAt: '2026-01-10T09:30:00.000Z',
      fsrsState: matureFsrs,
      source: 'universal',
      sourceLabel: 'SVT Play',
      sourceUrl: 'https://www.svtplay.se/video/svt-doc-1#langai_t=127'
    });

    await v5Db.put('vocabulary_cards', {
      id: 'legacy-without-ctx',
      word: 'tålamod',
      lemma: 'tålamod',
      normalizedLemma: 'tålamod',
      surfaceForms: ['tålamod'],
      synonyms: [],
      acceptedTranslations: ['терпіння'],
      translation: 'терпіння',
      aiExplanation: null,
      contextSentence: '',
      contextTranslation: '',
      videoId: '',
      videoTitle: '',
      timestampSec: 0,
      sourceLang: 'sv',
      nativeLang: 'uk',
      createdAt: '2026-01-05T08:00:00.000Z',
      fsrsState: matureFsrs,
      source: 'manual'
    });

    await v5Db.put('vocabulary_cards', {
      id: 'legacy-alias-fields',
      word: 'lagom',
      lemma: 'lagom',
      normalizedLemma: 'lagom',
      surfaceForms: ['lagom'],
      synonyms: [],
      acceptedTranslations: ['у міру'],
      translation: 'у міру',
      aiExplanation: null,
      sentence: 'Kaffet är lagom varmt.',
      videoUrl: 'https://www.youtube.com/watch?v=yt999&t=55s',
      videoId: 'yt999',
      videoTitle: 'Fika Time',
      timestampSec: 55,
      sourceLang: 'sv',
      nativeLang: 'uk',
      createdAt: '2026-01-12T11:00:00.000Z',
      fsrsState: matureFsrs,
      source: 'youtube'
    });

    v5Db.close();

    // 2. Open with v6 getDB() -> triggers automatic v5 -> v6 upgrade
    const upgradedDb = await getDB();
    expect(upgradedDb.version).toBe(DB_VERSION);
    expect(DB_VERSION).toBe(6);

    const cards = await getVocabulary();
    expect(cards).toHaveLength(3);

    const withCtx = cards.find((c) => c.id === 'legacy-with-ctx')!;
    expect(withCtx.contexts).toHaveLength(1);
    expect(withCtx.contexts[0]).toMatchObject({
      sourceType: 'video',
      sentence: 'Tillit är en viktig förutsättning för samarbete.',
      translation: 'Довіра є важливою передумовою співпраці.',
      sourceUrl: 'https://www.svtplay.se/video/svt-doc-1#langai_t=127',
      sourceTitle: 'Svenska Dokumentärer',
      timestampSec: 127,
      capturedAt: '2026-01-10T09:30:00.000Z'
    });
    expect(withCtx.contexts[0].id).toMatch(/^ctx_[0-9a-f]{16}$/);
    expect(withCtx.fsrsState).toEqual(matureFsrs);
    expect(getPrimaryContext(withCtx)).toEqual(withCtx.contexts[0]);

    const withoutCtx = cards.find((c) => c.id === 'legacy-without-ctx')!;
    expect(withoutCtx.contexts).toEqual([]);
    expect(withoutCtx.fsrsState).toEqual(matureFsrs);
    expect(getPrimaryContext(withoutCtx)).toBeNull();
    expect(getCardContexts(withoutCtx)).toEqual([]);

    const aliasCard = cards.find((c) => c.id === 'legacy-alias-fields')!;
    expect(aliasCard.contexts).toHaveLength(1);
    expect(aliasCard.contexts[0].sentence).toBe('Kaffet är lagom varmt.');
    expect(aliasCard.contexts[0].sourceUrl).toBe('https://www.youtube.com/watch?v=yt999&t=55s');
    expect(aliasCard.contextSentence).toBe('Kaffet är lagom varmt.');
    expect(aliasCard.fsrsState).toEqual(matureFsrs);

    // Backwards-compatible exports must not crash on either card
    const csv = generateVocabularyCsv([withCtx, withoutCtx, aliasCard]);
    expect(csv).toContain('Tillit är en viktig förutsättning för samarbete.');
    expect(csv).toContain('tålamod');
    expect(formatCardsForTelegram([withCtx, withoutCtx])).toContain('förutsättning');
    expect(resolveCardSourceUrl(withoutCtx)).toBe('');

    // 3. Re-running migration (both pure function and DB cursor pass) must be 100% idempotent
    expect(migrateCardContexts(withCtx)).toStrictEqual(withCtx);
    expect(migrateCardContexts(withoutCtx)).toStrictEqual(withoutCtx);
    expect(migrateCardContexts(aliasCard)).toStrictEqual(aliasCard);

    const secondPass = await migrateVocabularyCardsContextsInDB();
    expect(secondPass).toEqual({ total: 3, migrated: 0 });
    const afterSecondPass = await getVocabulary();
    expect(afterSecondPass).toStrictEqual(cards);
  });

  it('saves the same word from 2 different videos, keeping both contexts and preserving FSRS progress', async () => {
    const t1 = new Date('2026-03-01T10:00:00.000Z');
    const firstVideoCard = createVocabularyCard(
      {
        word: 'sprang',
        lemma: 'springa',
        translation: 'бігти',
        contextSentence: 'Han sprang genom regnet.',
        contextTranslation: 'Він біг крізь дощ.',
        videoId: 'yt-video-alpha',
        videoTitle: 'Swedish Weather Vlog',
        timestampSec: 25,
        sourceLang: 'sv',
        nativeLang: 'uk',
        source: 'youtube',
        sourceUrl: 'https://www.youtube.com/watch?v=yt-video-alpha&t=25s'
      },
      t1
    );

    // Build real FSRS review progress across two reviews
    const afterReview1 = reviewCard(firstVideoCard, Rating.Good, t1);
    const afterReview2 = reviewCard(
      afterReview1,
      Rating.Easy,
      new Date('2026-03-03T10:00:00.000Z')
    );
    const { card: savedFirst } = await saveVocabularyCardAndGetCard(afterReview2);
    expect(savedFirst.fsrsState.reps).toBe(2);
    expect(savedFirst.contexts).toHaveLength(1);
    const preservedFsrs = { ...savedFirst.fsrsState };

    // Save the same word from a second, different video (with a fresh unreviewed FSRS state)
    const t2 = new Date('2026-03-10T18:45:00.000Z');
    const secondVideoCard = createVocabularyCard(
      {
        word: 'springer',
        lemma: 'springa',
        translation: 'бігає',
        contextSentence: 'Hon springer varje morgon vid havet.',
        contextTranslation: 'Вона бігає щоранку біля моря.',
        videoId: 'yt-video-beta',
        videoTitle: 'Morning Routine in Halmstad',
        timestampSec: 88,
        sourceLang: 'sv',
        nativeLang: 'uk',
        source: 'youtube',
        sourceUrl: 'https://www.youtube.com/watch?v=yt-video-beta&t=88s'
      },
      t2
    );

    const { card: merged, cards: allCards } =
      await saveVocabularyCardAndGetCard(secondVideoCard);

    expect(allCards).toHaveLength(1);
    expect(merged.id).toBe(savedFirst.id);
    // FSRS state MUST NOT be reset
    expect(merged.fsrsState).toEqual(preservedFsrs);

    // Both contexts preserved in deterministic newest-first order
    expect(merged.contexts).toHaveLength(2);
    expect(merged.contexts[0]).toMatchObject({
      sourceType: 'video',
      sentence: 'Hon springer varje morgon vid havet.',
      translation: 'Вона бігає щоранку біля моря.',
      sourceUrl: 'https://www.youtube.com/watch?v=yt-video-beta&t=88s',
      sourceTitle: 'Morning Routine in Halmstad',
      timestampSec: 88,
      capturedAt: '2026-03-10T18:45:00.000Z'
    });
    expect(merged.contexts[1]).toMatchObject({
      sourceType: 'video',
      sentence: 'Han sprang genom regnet.',
      translation: 'Він біг крізь дощ.',
      sourceUrl: 'https://www.youtube.com/watch?v=yt-video-alpha&t=25s',
      sourceTitle: 'Swedish Weather Vlog',
      timestampSec: 25,
      capturedAt: '2026-03-01T10:00:00.000Z'
    });

    // Future reader compatibility: saving the same word from an EPUB book adds a 3rd `'book'` context
    const t3 = new Date('2026-03-12T20:00:00.000Z');
    const bookCard = createVocabularyCard(
      {
        word: 'sprungit',
        lemma: 'springa',
        translation: 'пробіг',
        sourceType: 'book',
        location: 'epubcfi(/6/8!/4/2/14:0)',
        contextSentence: 'De hade sprungit hela vägen hem.',
        contextTranslation: 'Вони бігли всю дорогу додому.',
        videoId: '',
        videoTitle: 'Astrid Lindgren — Bröderna Lejonhjärta',
        timestampSec: 0,
        sourceLang: 'sv',
        nativeLang: 'uk',
        source: 'epub',
        sourceTitle: 'Astrid Lindgren — Bröderna Lejonhjärta'
      },
      t3
    );

    const { card: withBook } = await saveVocabularyCardAndGetCard(bookCard);
    expect(withBook.contexts).toHaveLength(3);
    expect(withBook.contexts[0]).toMatchObject({
      sourceType: 'book',
      sentence: 'De hade sprungit hela vägen hem.',
      location: 'epubcfi(/6/8!/4/2/14:0)',
      sourceTitle: 'Astrid Lindgren — Bröderna Lejonhjärta'
    });
    expect(withBook.contexts[0].timestampSec).toBeUndefined();
    expect(withBook.fsrsState).toEqual(preservedFsrs);
  });

  it('does not create duplicate contexts on repeated clicks on the same word in the same place of a video', async () => {
    const click1 = createVocabularyCard(
      {
        word: 'ephemeral',
        lemma: 'ephemeral',
        translation: 'швидкоплинний',
        contextSentence: 'Digital trends are notoriously ephemeral.',
        contextTranslation: '',
        videoId: 'dQw4w9WgXcQ',
        videoTitle: 'Design Lecture',
        timestampSec: 142,
        sourceLang: 'en',
        nativeLang: 'uk',
        source: 'youtube',
        sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=142s'
      },
      new Date('2026-04-01T12:00:00.000Z')
    );

    const { card: afterFirst } = await saveVocabularyCardAndGetCard(click1);
    expect(afterFirst.contexts).toHaveLength(1);
    const originalContextId = afterFirst.contexts[0].id;

    // Second click 1.8s later in the same subtitle cue (t=144s, different URL `&t=144s`,
    // extra whitespace/casing/punctuation, and now sentence translation arrived)
    const click2SameFrame = createVocabularyCard(
      {
        word: 'Ephemeral',
        lemma: 'ephemeral',
        translation: 'швидкоплинний',
        contextSentence: '  digital trends   are notoriously ephemeral! ',
        contextTranslation: 'Цифрові тренди горезвісно швидкоплинні.',
        videoId: 'dQw4w9WgXcQ',
        videoTitle: 'Design Lecture',
        timestampSec: 144,
        sourceLang: 'en',
        nativeLang: 'uk',
        source: 'youtube',
        sourceUrl: 'https://youtu.be/dQw4w9WgXcQ?t=144'
      },
      new Date('2026-04-01T12:00:02.000Z')
    );

    const { card: afterSecond, cards } = await saveVocabularyCardAndGetCard(click2SameFrame);
    expect(cards).toHaveLength(1);
    expect(afterSecond.contexts).toHaveLength(1);
    expect(afterSecond.contexts[0].id).toBe(originalContextId);
    expect(afterSecond.contexts[0].timestampSec).toBe(142);
    expect(afterSecond.contexts[0].translation).toBe(
      'Цифрові тренди горезвісно швидкоплинні.'
    );

    // Same sentence repeated 3 minutes later in the video recap (t=340s, outside tolerance) IS kept
    const click3RecapLater = createVocabularyCard(
      {
        word: 'ephemeral',
        lemma: 'ephemeral',
        translation: 'швидкоплинний',
        contextSentence: 'Digital trends are notoriously ephemeral.',
        contextTranslation: 'Цифрові тренди горезвісно швидкоплинні.',
        videoId: 'dQw4w9WgXcQ',
        videoTitle: 'Design Lecture',
        timestampSec: 340,
        sourceLang: 'en',
        nativeLang: 'uk',
        source: 'youtube',
        sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=340s'
      },
      new Date('2026-04-01T12:03:20.000Z')
    );

    const { card: afterThird } = await saveVocabularyCardAndGetCard(click3RecapLater);
    expect(afterThird.contexts).toHaveLength(2);
    expect(afterThird.contexts[0].timestampSec).toBe(340);
    expect(afterThird.contexts[1].timestampSec).toBe(142);
  });

  it('produces identical results regardless of sync/import merge order (merge(a, b) === merge(b, a))', () => {
    const sharedCtxVariantA = createWordContext({
      sourceType: 'video',
      sentence: 'Vi måste samarbeta för att lyckas.',
      surfaceWord: 'samarbeta',
      videoId: 'vid-shared',
      source: 'youtube',
      sourceUrl: 'https://www.youtube.com/watch?v=vid-shared&t=60s',
      timestampSec: 60,
      capturedAt: '2026-05-01T10:00:00.000Z'
    });

    const sharedCtxVariantB = createWordContext({
      sourceType: 'video',
      sentence: 'vi måste samarbeta för att lyckas!',
      translation: 'Ми повинні співпрацювати, щоб досягти успіху.',
      surfaceWord: 'samarbeta',
      videoId: 'vid-shared',
      source: 'youtube',
      sourceLabel: 'YouTube',
      sourceTitle: 'Teamwork Talk',
      sourceUrl: 'https://www.youtube.com/watch?v=vid-shared&t=62s',
      timestampSec: 62,
      mediaBlobKey: 'media:shared-frame',
      capturedAt: '2026-05-01T10:00:03.000Z'
    });

    const uniqueVideoCtxA = createWordContext({
      sourceType: 'video',
      sentence: ' Låt oss samarbeta kring projektet. ',
      translation: 'Давайте співпрацювати над проєктом.',
      surfaceWord: 'samarbeta',
      source: 'universal',
      sourceTitle: 'UR Play Ekonomi',
      sourceUrl: 'https://urplay.example/program/100#langai_t=310',
      timestampSec: 310,
      capturedAt: '2026-05-03T14:00:00.000Z'
    });

    const uniqueWebCtxB = createWordContext({
      sourceType: 'web',
      sentence: 'Företagen valde att samarbeta över gränserna.',
      translation: 'Компанії вирішили співпрацювати через кордони.',
      surfaceWord: 'samarbeta',
      sourceUrl: 'https://nyheter.example/ekonomi/samarbete',
      sourceTitle: 'Dagens Industri',
      location: 'p:4',
      capturedAt: '2026-05-05T09:15:00.000Z'
    });

    const uniqueBookCtxC = createWordContext({
      sourceType: 'book',
      sentence: 'De lärde sig tidigt att samarbeta.',
      surfaceWord: 'samarbeta',
      sourceTitle: 'Svensk Historia',
      location: 'epubcfi(/6/14!/4/2/6:0)',
      capturedAt: '2026-05-04T19:00:00.000Z'
    });

    const replicaA: VocabularyCard = migrateCardContexts({
      id: 'device-a-uuid',
      word: 'samarbeta',
      lemma: 'samarbeta',
      normalizedLemma: 'samarbeta',
      surfaceForms: ['samarbeta', 'samarbetar'],
      synonyms: ['samverka'],
      acceptedTranslations: ['співпрацювати'],
      contexts: [uniqueVideoCtxA, sharedCtxVariantA],
      translation: 'співпрацювати',
      aiExplanation: {
        lemma: 'samarbeta',
        partOfSpeech: 'verb',
        contextualTranslation: 'співпрацювати',
        grammarNote: 'Grupp 1 (-ar): samarbeta, samarbetar, samarbetade, samarbetat'
      },
      contextSentence: uniqueVideoCtxA.sentence,
      contextTranslation: uniqueVideoCtxA.translation ?? '',
      videoId: 'ur-100',
      videoTitle: 'UR Play Ekonomi',
      timestampSec: 310,
      sourceLang: 'sv',
      nativeLang: 'uk',
      createdAt: '2026-05-01T10:00:00.000Z',
      fsrsState: {
        ...createInitialFsrsState(new Date('2026-05-01T10:00:00.000Z')),
        state: State.Review,
        reps: 2,
        stability: 6.5,
        difficulty: 5.1,
        due: '2026-05-08T10:00:00.000Z',
        last_review: '2026-05-02T10:00:00.000Z'
      },
      source: 'universal'
    });

    const replicaB: VocabularyCard = migrateCardContexts({
      id: 'device-b-uuid',
      word: 'samarbetade',
      lemma: 'samarbeta',
      normalizedLemma: 'samarbeta',
      surfaceForms: ['samarbetade', 'samarbeta'],
      synonyms: ['arbeta ihop', 'SAMVERKA'],
      acceptedTranslations: ['взаємодіяти', 'співпрацювати'],
      partOfSpeech: 'verb',
      contexts: [uniqueWebCtxB, sharedCtxVariantB],
      translation: 'співпрацювати',
      aiExplanation: {
        lemma: 'samarbeta',
        partOfSpeech: 'verb',
        contextualTranslation: 'співпрацювати',
        nuanceExplanation: 'Used for active joint work toward a shared goal.',
        examples: [{ source: 'Vi samarbetar bra.', translation: 'Ми добре співпрацюємо.' }]
      },
      contextSentence: uniqueWebCtxB.sentence,
      contextTranslation: uniqueWebCtxB.translation ?? '',
      videoId: '',
      videoTitle: 'Dagens Industri',
      timestampSec: 0,
      sourceLang: 'sv',
      nativeLang: 'uk',
      createdAt: '2026-05-01T10:05:00.000Z',
      fsrsState: {
        ...createInitialFsrsState(new Date('2026-05-01T10:05:00.000Z')),
        state: State.Review,
        reps: 5,
        stability: 22.8,
        difficulty: 4.3,
        due: '2026-05-28T10:00:00.000Z',
        last_review: '2026-05-05T10:00:00.000Z'
      },
      source: 'web'
    });

    const replicaC: LegacyVocabularyCardInput = {
      id: 'device-c-uuid',
      word: 'samarbetat',
      lemma: 'samarbeta',
      normalizedLemma: 'samarbeta',
      surfaceForms: ['samarbetat'],
      synonyms: ['kooperera'],
      acceptedTranslations: ['кооперуватися'],
      contexts: [uniqueBookCtxC],
      translation: 'співпрацювати',
      aiExplanation: null,
      videoId: '',
      videoTitle: 'Svensk Historia',
      timestampSec: 0,
      sourceLang: 'sv',
      nativeLang: 'uk',
      createdAt: '2026-05-04T19:00:00.000Z',
      fsrsState: createInitialFsrsState(new Date('2026-05-04T19:00:00.000Z')),
      source: 'book'
    };

    const ab = mergeWordEntry(replicaA, replicaB);
    const ba = mergeWordEntry(replicaB, replicaA);

    // Strict commutativity (value + key ordering)
    expect(ab).toStrictEqual(ba);
    expect(JSON.stringify(ab)).toBe(JSON.stringify(ba));

    // Strict idempotency
    expect(mergeWordEntry(ab, replicaA)).toStrictEqual(ab);
    expect(mergeWordEntry(ab, replicaB)).toStrictEqual(ab);
    expect(mergeWordEntry(ab, ab)).toStrictEqual(ab);

    // All 3 unique contexts preserved (shared context deduplicated & enriched), sorted newest-first
    expect(ab.contexts).toHaveLength(3);
    expect(ab.contexts.map((c) => c.sourceType)).toEqual(['web', 'video', 'video']);
    expect(ab.contexts[2].translation).toBe(
      'Ми повинні співпрацювати, щоб досягти успіху.'
    );
    expect(ab.contexts[2].mediaBlobKey).toBe('media:shared-frame');
    expect(ab.contexts[2].timestampSec).toBe(60);

    // Preserves canonical earlier ID & higher FSRS reps
    expect(ab.id).toBe('device-a-uuid');
    expect(ab.createdAt).toBe('2026-05-01T10:00:00.000Z');
    expect(ab.fsrsState.reps).toBe(5);
    expect(ab.fsrsState.stability).toBe(22.8);
    expect(ab.aiExplanation?.grammarNote).toContain('Grupp 1');
    expect(ab.aiExplanation?.nuanceExplanation).toContain('joint work');

    // Associativity across 3 replicas in any permutation
    const abc1 = mergeWordEntry(mergeWordEntry(replicaA, replicaB), replicaC);
    const abc2 = mergeWordEntry(replicaA, mergeWordEntry(replicaB, replicaC));
    const abc3 = mergeWordEntry(mergeWordEntry(replicaC, replicaB), replicaA);
    expect(abc1).toStrictEqual(abc2);
    expect(abc1).toStrictEqual(abc3);
    expect(abc1.contexts).toHaveLength(4);
    expect(abc1.contexts.map((c) => c.sourceType)).toEqual(['web', 'book', 'video', 'video']);
  });
});
