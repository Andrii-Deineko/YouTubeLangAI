import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@langai/contracts';
import {
  DB_NAME,
  SETTINGS_KEY,
  STORAGE_SYNC_CHANNEL_NAME,
  SYNC_CURSOR_KEY,
  buildBidirectionalVocabularyCard,
  createVocabularyCard,
  getDB,
  getKeyValueStorageAdapter,
  getSettings,
  getSyncCursor,
  onSettingsChanged,
  onVocabularyChanged,
  putVocabularyCardInDB,
  resetDBInstanceForTesting,
  resetKeyValueStorageAdapterForTesting,
  resetMigrationStateForTesting,
  saveSettings,
  setSyncCursor,
  type StorageSyncBroadcastMessage
} from '../index';

async function deleteTestDatabase(): Promise<void> {
  resetDBInstanceForTesting();
  resetKeyValueStorageAdapterForTesting();
  resetMigrationStateForTesting();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

describe('KeyValueStorageAdapter in Web / PWA mode (without chrome.storage)', () => {
  beforeEach(async () => {
    vi.stubGlobal('chrome', undefined);
    await deleteTestDatabase();
  });

  afterEach(async () => {
    const db = await getDB().catch(() => null);
    db?.close();
    await deleteTestDatabase();
    vi.unstubAllGlobals();
  });

  it('persists langai_settings in IndexedDB kv_meta store across simulated reloads without chrome.storage', async () => {
    expect(getKeyValueStorageAdapter().mode).toBe('web');

    const initial = await getSettings();
    expect(initial).toEqual(DEFAULT_SETTINGS);

    const saved = await saveSettings({
      theme: 'nordic-frost',
      nativeLang: 'uk',
      subtitleFontSize: 30,
      learningLangs: ['sv', 'en']
    });

    expect(saved.theme).toBe('nordic-frost');
    expect(saved.nativeLang).toBe('uk');
    expect(saved.subtitleFontSize).toBe(30);
    expect(saved.learningLangs).toEqual(['sv', 'en']);

    // Verify raw entry exists in IndexedDB `kv_meta` object store
    const dbBeforeReload = await getDB();
    const rawEntry = await dbBeforeReload.get('kv_meta', SETTINGS_KEY);
    expect(rawEntry).toBeDefined();
    expect((rawEntry?.value as { theme?: string })?.theme).toBe('nordic-frost');
    dbBeforeReload.close();

    // Simulate page reload by clearing DB promise and in-memory fallback
    resetDBInstanceForTesting();

    const afterReload = await getSettings();
    expect(afterReload.theme).toBe('nordic-frost');
    expect(afterReload.nativeLang).toBe('uk');
    expect(afterReload.subtitleFontSize).toBe(30);
    expect(afterReload.learningLangs).toEqual(['sv', 'en']);
  });

  it('persists and removes langai_sync_cursor in IndexedDB kv_meta store across simulated reloads', async () => {
    expect(await getSyncCursor()).toBeNull();

    await setSyncCursor('cursor-web-2026-001');
    expect(await getSyncCursor()).toBe('cursor-web-2026-001');

    const dbBeforeReload = await getDB();
    const rawCursorEntry = await dbBeforeReload.get('kv_meta', SYNC_CURSOR_KEY);
    expect(rawCursorEntry?.value).toBe('cursor-web-2026-001');
    dbBeforeReload.close();

    // Simulate page reload (resets inMemorySyncCursor and inMemoryKvFallback)
    resetDBInstanceForTesting();

    expect(await getSyncCursor()).toBe('cursor-web-2026-001');

    // Clearing cursor removes entry from IndexedDB kv_meta
    await setSyncCursor(null);
    expect(await getSyncCursor()).toBeNull();

    const dbAfterClear = await getDB();
    expect(await dbAfterClear.get('kv_meta', SYNC_CURSOR_KEY)).toBeUndefined();
  });

  it('broadcasts and receives settings & vocabulary changes across tabs via BroadcastChannel', async () => {
    const peerChannel = new BroadcastChannel(STORAGE_SYNC_CHANNEL_NAME);
    const peerReceived: StorageSyncBroadcastMessage[] = [];
    peerChannel.onmessage = (e: MessageEvent<StorageSyncBroadcastMessage>) => {
      peerReceived.push(e.data);
    };

    const settingsUpdates: string[] = [];
    const unsubSettings = onSettingsChanged((next) => {
      settingsUpdates.push(next.theme);
    });

    const vocabCounts: number[] = [];
    const unsubVocab = onVocabularyChanged((cards) => {
      vocabCounts.push(cards.length);
    });

    try {
      // 1. Local saveSettings notifies local subscribers once and broadcasts to peer tab
      await saveSettings({ theme: 'emerald-noir' });
      await new Promise((r) => setTimeout(r, 25));

      expect(settingsUpdates).toEqual(['emerald-noir']);
      expect(
        peerReceived.some(
          (msg) =>
            msg.type === 'KEY_CHANGED' &&
            msg.key === SETTINGS_KEY &&
            (msg.newValue as { theme?: string })?.theme === 'emerald-noir'
        )
      ).toBe(true);

      // 2. Peer tab broadcasts a settings change -> received by onSettingsChanged
      peerChannel.postMessage({
        type: 'KEY_CHANGED',
        key: SETTINGS_KEY,
        newValue: { ...DEFAULT_SETTINGS, theme: 'warm-espresso' },
        updatedAt: Date.now(),
        senderId: 'external-tab-id'
      } satisfies StorageSyncBroadcastMessage);

      await new Promise((r) => setTimeout(r, 25));
      expect(settingsUpdates).toContain('warm-espresso');

      // 3. Peer tab writes a card to IndexedDB and broadcasts VOCABULARY_CHANGED
      const externalCard = createVocabularyCard({
        word: 'fönster',
        translation: 'window',
        contextSentence: 'Öppna fönstret.',
        contextTranslation: 'Open the window.',
        videoId: 'reader-1',
        videoTitle: 'Swedish Reader',
        timestampSec: 0,
        sourceLang: 'sv',
        nativeLang: 'en',
        source: 'reader'
      });
      await putVocabularyCardInDB(externalCard);

      peerChannel.postMessage({
        type: 'VOCABULARY_CHANGED',
        updatedAt: Date.now(),
        senderId: 'external-tab-id'
      } satisfies StorageSyncBroadcastMessage);

      await new Promise((r) => setTimeout(r, 40));
      expect(vocabCounts).toContain(1);
    } finally {
      unsubSettings();
      unsubVocab();
      peerChannel.close();
    }
  });

  it('exposes buildBidirectionalVocabularyCard directly from @langai/storage', () => {
    const foreignCard = buildBidirectionalVocabularyCard({
      clickedWord: 'förutsättning',
      clickedWordLang: 'sv',
      nativeLang: 'uk',
      translation: 'передумова',
      alternatives: ['умова'],
      originalSentence: 'En viktig förutsättning.',
      translatedSentence: 'Важлива передумова.',
      aiExplanation: null,
      videoId: 'doc-1',
      videoTitle: 'Artikel',
      timestampSec: 0,
      screenshotBase64: null,
      source: 'reader'
    });

    expect(foreignCard.word).toBe('förutsättning');
    expect(foreignCard.sourceLang).toBe('sv');
    expect(foreignCard.originDirection).toBe('from-foreign');

    const invertedCard = buildBidirectionalVocabularyCard({
      clickedWord: 'вікно',
      clickedWordLang: 'uk',
      nativeLang: 'uk',
      targetLearningLang: 'sv',
      translation: 'fönster',
      alternatives: ['ruta'],
      originalSentence: 'Відчини вікно.',
      translatedSentence: 'Öppna fönstret.',
      aiExplanation: null,
      videoId: 'doc-2',
      videoTitle: 'Artikel 2',
      timestampSec: 0,
      screenshotBase64: null,
      source: 'reader',
      originDirection: 'from-native'
    });

    expect(invertedCard.word).toBe('fönster');
    expect(invertedCard.translation).toBe('вікно');
    expect(invertedCard.sourceLang).toBe('sv');
    expect(invertedCard.originDirection).toBe('from-native');
  });
});
