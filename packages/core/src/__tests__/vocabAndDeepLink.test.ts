import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appendDeepLinkTimestamp,
  buildTimestampDeepLinkUrl,
  extractDeepLinkTimestamp,
  type VocabularyCard
} from '@langai/contracts';
import {
  DB_NAME,
  getDB,
  resetDBInstanceForTesting,
  resetMigrationStateForTesting
} from '@langai/storage';
import { initServiceWorker } from '../background/service-worker';
import { buildBidirectionalVocabularyCard } from '../content/vocabCardBuilder';

async function clearDb(): Promise<void> {
  resetDBInstanceForTesting();
  resetMigrationStateForTesting();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

describe('Deep-link timestamps, Service Worker VOCAB RPC, and bidirectional saving', () => {
  const sessionStore = new Map<string, unknown>();
  const localStore = new Map<string, unknown>();

  beforeEach(async () => {
    await clearDb();
    sessionStore.clear();
    localStore.clear();

    vi.stubGlobal('chrome', {
      runtime: {
        id: 'test-ext-id',
        onInstalled: { addListener: vi.fn(), removeListener: vi.fn() },
        onStartup: { addListener: vi.fn(), removeListener: vi.fn() },
        onMessage: { addListener: vi.fn(), removeListener: vi.fn() }
      },
      permissions: {
        onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
        contains: vi.fn(async () => true)
      },
      storage: {
        local: {
          get: vi.fn(async (keys: string | string[]) => {
            const list = Array.isArray(keys) ? keys : [keys];
            const out: Record<string, unknown> = { langai_migrated_v2: true };
            for (const k of list) {
              if (localStore.has(k)) out[k] = localStore.get(k);
            }
            return out;
          }),
          set: vi.fn(async (obj: Record<string, unknown>) => {
            for (const [k, v] of Object.entries(obj)) {
              localStore.set(k, v);
            }
          })
        },
        session: {
          get: vi.fn(async (key: string) => {
            return sessionStore.has(key) ? { [key]: sessionStore.get(key) } : {};
          }),
          set: vi.fn(async (obj: Record<string, unknown>) => {
            for (const [k, v] of Object.entries(obj)) {
              sessionStore.set(k, v);
            }
          })
        }
      }
    });
  });

  afterEach(async () => {
    const db = await getDB().catch(() => null);
    db?.close();
    await clearDb();
    vi.unstubAllGlobals();
  });

  it('builds and parses deep-link timestamp URLs for both native buildTimestampUrl and hash fallback', () => {
    const ytUrl = buildTimestampDeepLinkUrl(
      {
        canonicalUrl: 'https://www.youtube.com/watch?v=abc',
        buildTimestampUrl: (sec) => `https://www.youtube.com/watch?v=abc&t=${sec}s`
      },
      142.8
    );
    expect(ytUrl).toBe('https://www.youtube.com/watch?v=abc&t=142s');

    const streamUrl = buildTimestampDeepLinkUrl(
      { canonicalUrl: 'https://stream.example.org/program/12345' },
      95.4
    );
    expect(streamUrl).toBe('https://stream.example.org/program/12345#langai_t=95');
    expect(extractDeepLinkTimestamp(streamUrl)).toBe(95);
    expect(extractDeepLinkTimestamp('#langai_t=42')).toBe(42);
    expect(extractDeepLinkTimestamp('#other=1&langai_t=300')).toBe(300);
    expect(extractDeepLinkTimestamp('https://stream.example.org/program/12345')).toBeNull();
    expect(appendDeepLinkTimestamp('https://example.com/watch#old', 15)).toBe(
      'https://example.com/watch#langai_t=15'
    );
  });

  it('consumes #langai_t once per (tabId, urlWithoutHash, sec) via CONSUME_DEEP_LINK_TIMESTAMP', async () => {
    const sw = initServiceWorker([]);
    const subframeSender = {
      frameId: 2,
      url: 'https://cdn-player.example/embed/99',
      tab: { id: 7, url: 'https://stream.example/movie/42#langai_t=142', title: 'Great Movie' }
    } as chrome.runtime.MessageSender;

    const first = await sw.processMessage({ type: 'CONSUME_DEEP_LINK_TIMESTAMP' }, subframeSender);
    expect(first).toEqual({ ok: true, data: { timestampSec: 142 } });

    // Second call for the same tab + URL + timestamp returns null (already consumed)
    const second = await sw.processMessage({ type: 'CONSUME_DEEP_LINK_TIMESTAMP' }, subframeSender);
    expect(second).toEqual({ ok: true, data: { timestampSec: null } });

    sw.destroy();
  });

  it('routes VOCAB_* RPC messages and enriches sub-frame saves with top tab URL and title', async () => {
    const sw = initServiceWorker([]);
    const rawCard = buildBidirectionalVocabularyCard({
      clickedWord: 'fönster',
      clickedWordLang: 'sv',
      nativeLang: 'uk',
      translation: 'вікно',
      originalSentence: 'Titta ut genom fönstret.',
      translatedSentence: 'Подивися у вікно.',
      aiExplanation: null,
      videoId: 'cdn-vid-1',
      videoTitle: 'player',
      timestampSec: 64,
      screenshotBase64: null,
      source: 'universal',
      sourceLabel: 'Universal',
      sourceUrl: 'https://cdn-iframe.example/embed/xyz'
    });

    const subframeSender = {
      frameId: 5,
      url: 'https://cdn-iframe.example/embed/xyz',
      tab: {
        id: 11,
        url: 'https://cinema.example/films/nordic-film.html',
        title: 'Nordic Film (2025)'
      }
    } as chrome.runtime.MessageSender;

    const saveRes = await sw.processMessage(
      { type: 'VOCAB_SAVE_CARD', payload: { card: rawCard } },
      subframeSender
    );
    expect(saveRes.ok).toBe(true);
    const saved = (saveRes as { ok: true; data: VocabularyCard }).data;
    expect(saved.sourceUrl).toBe('https://cinema.example/films/nordic-film.html#langai_t=64');
    expect(saved.videoTitle).toBe('Nordic Film (2025)');

    const indexRes = await sw.processMessage(
      { type: 'VOCAB_GET_SUBTITLE_INDEX', payload: { lang: 'sv' } },
      subframeSender
    );
    expect(indexRes.ok).toBe(true);
    expect((indexRes as { ok: true; data: unknown[] }).data).toHaveLength(1);

    const allRes = await sw.processMessage({ type: 'VOCAB_GET_ALL' }, subframeSender);
    expect(allRes.ok).toBe(true);
    expect((allRes as { ok: true; data: VocabularyCard[] }).data).toHaveLength(1);

    const delRes = await sw.processMessage(
      { type: 'VOCAB_DELETE_CARD', payload: { cardId: saved.id } },
      subframeSender
    );
    expect(delRes).toEqual({ ok: true, data: true });

    const afterDel = await sw.processMessage({ type: 'VOCAB_GET_ALL' }, subframeSender);
    expect((afterDel as { ok: true; data: VocabularyCard[] }).data).toHaveLength(0);

    sw.destroy();
  });

  it('inverts vocabulary card on bidirectional from-native save while preserving video metadata', () => {
    const inverted = buildBidirectionalVocabularyCard({
      clickedWord: 'вікно',
      clickedWordLang: 'uk',
      nativeLang: 'uk',
      targetLearningLang: 'sv',
      translation: 'fönster',
      alternatives: ['fönster', 'ruta', 'glugg'],
      originalSentence: 'Подивися у вікно.',
      translatedSentence: 'Titta ut genom fönstret.',
      aiExplanation: null,
      videoId: 'yt-123',
      videoTitle: 'Ukrainian Vlog',
      timestampSec: 88,
      screenshotBase64: null,
      source: 'youtube',
      sourceLabel: 'YouTube',
      sourceUrl: 'https://www.youtube.com/watch?v=yt-123&t=88s',
      originDirection: 'from-native'
    });

    expect(inverted.originDirection).toBe('from-native');
    expect(inverted.sourceLang).toBe('sv');
    expect(inverted.nativeLang).toBe('uk');
    expect(inverted.word).toBe('fönster');
    expect(inverted.translation).toBe('вікно');
    expect(inverted.contextSentence).toBe('Titta ut genom fönstret.');
    expect(inverted.contextTranslation).toBe('Подивися у вікно.');
    expect(inverted.synonyms).toEqual(expect.arrayContaining(['ruta', 'glugg']));
    expect(inverted.synonyms).not.toContain('fönster');
    expect(inverted.sourceUrl).toBe('https://www.youtube.com/watch?v=yt-123&t=88s');
    expect(inverted.timestampSec).toBe(88);
  });
});
