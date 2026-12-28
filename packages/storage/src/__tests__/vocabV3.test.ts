import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { VocabularyCard } from '@langai/contracts';
import {
  createVocabularyCard,
  DB_NAME,
  DB_VERSION,
  getCardMediaBlob,
  getDB,
  getMasteryLevel,
  getMasteryStage,
  getSubtitleVocabIndex,
  getVocabulary,
  Rating,
  recommendTrainerGrade,
  resetDBInstanceForTesting,
  resetMigrationStateForTesting,
  reviewCard,
  saveVocabularyCardAndGetCard,
  State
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

describe('@langai/storage v3 schema, migration, smart merge, and mastery levels', () => {
  beforeEach(async () => {
    await deleteTestDatabase();
  });

  afterEach(async () => {
    const db = await getDB().catch(() => null);
    db?.close();
    await deleteTestDatabase();
  });

  it('migrates IndexedDB v2 -> v3, creates sourceLang/langLemma indexes, and backfills legacy cards', async () => {
    // 1. Seed a v2 database with a legacy card lacking v3 fields and having sourceLang: 'auto'
    const v2Db = await openDB(DB_NAME, 2, {
      upgrade(db) {
        const store = db.createObjectStore('vocabulary_cards', { keyPath: 'id' });
        store.createIndex('due', 'fsrsState.due');
        store.createIndex('source', 'source');
        store.createIndex('mediaId', 'videoId');
        db.createObjectStore('card_media', { keyPath: 'key' });
        db.createObjectStore('subtitles', { keyPath: 'key' }).createIndex('updatedAt', 'updatedAt');
        db.createObjectStore('translations', { keyPath: 'key' }).createIndex('updatedAt', 'updatedAt');
        db.createObjectStore('ai_explanations', { keyPath: 'key' }).createIndex('updatedAt', 'updatedAt');
      }
    });

    await v2Db.put('vocabulary_cards', {
      id: 'legacy-v2-card',
      word: 'Fönstret',
      lemma: 'fönster',
      translation: 'вікно',
      aiExplanation: null,
      contextSentence: 'Jag tittar ut genom fönstret i kväll.',
      contextTranslation: 'Я дивлюся у вікно сьогодні ввечері.',
      videoId: 'ur-1',
      videoTitle: 'UR Play',
      timestampSec: 18,
      sourceLang: 'auto',
      nativeLang: 'uk',
      createdAt: '2026-01-01T10:00:00.000Z',
      fsrsState: {
        due: '2026-01-02T10:00:00.000Z',
        stability: 5.2,
        difficulty: 4.1,
        elapsed_days: 1,
        scheduled_days: 5,
        learning_steps: 0,
        reps: 2,
        lapses: 0,
        state: State.Review
      },
      source: 'universal',
      sourceLabel: 'Universal'
    });
    v2Db.close();

    // 2. Open with latest getDB() and verify upgrade + backfill
    const v3Db = await getDB();
    expect(v3Db.version).toBe(DB_VERSION);
    const tx = v3Db.transaction('vocabulary_cards', 'readonly');
    expect(tx.store.indexNames.contains('sourceLang')).toBe(true);
    expect(tx.store.indexNames.contains('langLemma')).toBe(true);
    await tx.done;

    const cards = await getVocabulary();
    expect(cards).toHaveLength(1);
    const migrated = cards[0];
    expect(migrated.id).toBe('legacy-v2-card');
    expect(migrated.sourceLang).toBe('sv'); // resolved from Swedish context sentence, never 'auto'
    expect(migrated.normalizedLemma).toBe('fönster');
    expect(migrated.surfaceForms).toEqual(expect.arrayContaining(['Fönstret', 'fönster']));
    expect(migrated.acceptedTranslations).toContain('вікно');
    expect(migrated.fsrsState.reps).toBe(2);
  });

  it('merges duplicates by (sourceLang, normalizedLemma) without resetting fsrsState and caps encounters at 10', async () => {
    const now = new Date('2026-02-01T12:00:00.000Z');
    const initial = createVocabularyCard(
      {
        word: 'running',
        lemma: 'run',
        translation: 'бігти',
        synonyms: ['sprint'],
        contextSentence: 'He is running fast.',
        contextTranslation: 'Він швидко біжить.',
        videoId: 'vid-1',
        videoTitle: 'Video 1',
        timestampSec: 10,
        screenshotBase64: 'data:image/webp;base64,AAAA',
        sourceLang: 'en',
        nativeLang: 'uk',
        source: 'youtube'
      },
      now
    );

    // Review initial card so it has non-zero FSRS history
    const reviewed = reviewCard(initial, Rating.Good, now);
    const { card: savedFirst } = await saveVocabularyCardAndGetCard(reviewed);
    expect(savedFirst.fsrsState.reps).toBe(1);
    const originalDue = savedFirst.fsrsState.due;
    const originalStability = savedFirst.fsrsState.stability;

    // Save another encounter of the same lemma with a different surface form and synonym
    const second = createVocabularyCard(
      {
        word: 'ran',
        lemma: 'run',
        translation: 'побіг',
        synonyms: ['jog', 'sprint'],
        acceptedTranslations: ['бігати'],
        contextSentence: 'She ran to the station.',
        contextTranslation: 'Вона побігла на станцію.',
        videoId: 'vid-2',
        videoTitle: 'Video 2',
        timestampSec: 45,
        screenshotBase64: 'data:image/webp;base64,BBBB',
        sourceLang: 'en',
        nativeLang: 'uk',
        source: 'universal'
      },
      new Date('2026-02-02T12:00:00.000Z')
    );

    const { card: merged, cards: allCards } = await saveVocabularyCardAndGetCard(second);
    expect(allCards).toHaveLength(1);
    expect(merged.id).toBe(savedFirst.id);
    // FSRS state MUST NOT be reset
    expect(merged.fsrsState.reps).toBe(1);
    expect(merged.fsrsState.due).toBe(originalDue);
    expect(merged.fsrsState.stability).toBe(originalStability);
    // Deduplicated merges
    expect(merged.surfaceForms).toEqual(expect.arrayContaining(['running', 'run', 'ran']));
    expect(merged.synonyms).toEqual(expect.arrayContaining(['sprint', 'jog']));
    expect(merged.acceptedTranslations).toEqual(
      expect.arrayContaining(['бігти', 'побіг', 'бігати'])
    );
    expect(merged.encounters).toHaveLength(2);
    expect(merged.videoId).toBe('vid-2');

    // Add 10 more distinct encounters -> total encounters capped at 10, oldest media evicted
    const firstMediaKey = savedFirst.mediaBlobKey!;
    expect(await getCardMediaBlob(firstMediaKey)).not.toBeNull();

    let latestCard: VocabularyCard = merged;
    for (let i = 3; i <= 12; i++) {
      const nextEnc = createVocabularyCard({
        word: 'runs',
        lemma: 'run',
        translation: 'біжить',
        contextSentence: `Scene ${i} runs smoothly.`,
        contextTranslation: `Сцена ${i}`,
        videoId: `vid-${i}`,
        videoTitle: `Video ${i}`,
        timestampSec: i * 10,
        screenshotBase64: 'data:image/webp;base64,CCCC',
        sourceLang: 'en',
        nativeLang: 'uk',
        source: 'youtube'
      });
      const res = await saveVocabularyCardAndGetCard(nextEnc);
      latestCard = res.card;
    }

    expect(latestCard.encounters).toHaveLength(10);
    // Oldest encounter (vid-1) was evicted and its orphaned media blob cleaned up
    expect(await getCardMediaBlob(firstMediaKey)).toBeNull();

    // Subtitle vocab index returns compact entries only for matching language
    const enIndex = await getSubtitleVocabIndex('en');
    expect(enIndex).toHaveLength(1);
    expect(enIndex[0].normalizedLemma).toBe('run');
    expect(enIndex[0].surfaceForms).toEqual(expect.arrayContaining(['running', 'ran', 'runs']));
    const svIndex = await getSubtitleVocabIndex('sv');
    expect(svIndex).toHaveLength(0);
  });

  it('computes 4-tier MasteryLevel and recommends FSRS grades accurately', () => {
    const base = {
      due: '2026-01-01T00:00:00.000Z',
      difficulty: 5,
      elapsed_days: 0,
      scheduled_days: 0,
      learning_steps: 0,
      reps: 0,
      lapses: 0
    };

    expect(getMasteryLevel({ ...base, state: State.New, stability: 0 })).toBe(1);
    expect(getMasteryStage({ ...base, state: State.New, stability: 0 })).toBe('new');
    expect(getMasteryLevel({ ...base, state: State.Relearning, stability: 20 })).toBe(1);
    expect(getMasteryLevel({ ...base, state: State.Review, stability: 1.2 })).toBe(1);

    expect(getMasteryLevel({ ...base, state: State.Learning, stability: 2 })).toBe(2);
    expect(getMasteryStage({ ...base, state: State.Review, stability: 5 })).toBe('learning');

    expect(getMasteryLevel({ ...base, state: State.Review, stability: 15 })).toBe(3);
    expect(getMasteryStage({ ...base, state: State.Review, stability: 59.9 })).toBe('familiar');

    expect(getMasteryLevel({ ...base, state: State.Review, stability: 60 })).toBe(4);
    expect(getMasteryStage({ ...base, state: State.Review, stability: 120 })).toBe('mastered');

    expect(recommendTrainerGrade({ level: 1 })).toBe(Rating.Good);
    expect(recommendTrainerGrade({ level: 2, usedHint: true })).toBe(Rating.Hard);
    expect(recommendTrainerGrade({ level: 3, hadTypo: true })).toBe(Rating.Hard);
    expect(recommendTrainerGrade({ level: 3, responseTimeMs: 3200 })).toBe(Rating.Easy);
    expect(recommendTrainerGrade({ level: 3, responseTimeMs: 8000 })).toBe(Rating.Good);
  });
});
