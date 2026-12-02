import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubtitleCue, SyncOutboxItem, WatchHistoryItem } from '@langai/contracts';
import {
  DB_NAME,
  DB_VERSION,
  enqueueSyncOutboxInDB,
  getAllWatchHistoryFromDB,
  getDB,
  getSyncCursor,
  getSyncOutboxFromDB,
  getWatchHistoryByVideoIdFromDB,
  markSyncOutboxAttemptInDB,
  putWatchHistoryInDB,
  removeSyncOutboxItemsInDB,
  resetDBInstanceForTesting,
  setSyncCursor
} from '@langai/storage';
import { VideoController, type VideoControllerCallbacks } from '../engine/VideoController';

interface EventTargetMock {
  addEventListener: (
    type: string,
    listener: (event: unknown) => void,
    options?: { signal?: AbortSignal }
  ) => void;
  removeEventListener: (type: string, listener: (event: unknown) => void) => void;
  dispatch: (type: string, event?: unknown) => void;
}

function createEventTargetMock(): EventTargetMock {
  const listeners = new Map<string, Set<(event: unknown) => void>>();

  return {
    addEventListener(
      type: string,
      listener: (event: unknown) => void,
      options?: { signal?: AbortSignal }
    ) {
      if (options?.signal?.aborted) return;
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
      options?.signal?.addEventListener(
        'abort',
        () => {
          set?.delete(listener);
        },
        { once: true }
      );
    },
    removeEventListener(type: string, listener: (event: unknown) => void) {
      listeners.get(type)?.delete(listener);
    },
    dispatch(type: string, event: unknown = {}) {
      const set = listeners.get(type);
      if (!set) return;
      for (const fn of Array.from(set)) {
        fn(event);
      }
    }
  };
}

interface MockVideoElement extends EventTargetMock {
  currentTime: number;
  paused: boolean;
  ended: boolean;
  playbackRate: number;
  preservesPitch: boolean;
  mozPreservesPitch?: boolean;
  webkitPreservesPitch?: boolean;
  play: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
}

function createMockVideo(overrides?: Partial<MockVideoElement>): MockVideoElement {
  const target = createEventTargetMock();
  const mock: MockVideoElement = {
    ...target,
    currentTime: 0,
    paused: false,
    ended: false,
    playbackRate: 1.0,
    preservesPitch: false,
    play: vi.fn(async () => {
      mock.paused = false;
    }),
    pause: vi.fn(() => {
      mock.paused = true;
    }),
    ...overrides
  };
  return mock;
}

function createCallbacks(
  overrides: Partial<VideoControllerCallbacks> = {}
): VideoControllerCallbacks {
  return {
    onTimeUpdate: vi.fn(),
    onSeeked: vi.fn(),
    onRepeatCue: vi.fn(() => true),
    onPreviousCue: vi.fn(() => true),
    onNextCue: vi.fn(() => true),
    onSaveActiveWord: vi.fn(() => true),
    onClosePopup: vi.fn(),
    onAltKeyChange: vi.fn(),
    isPopupOpen: () => false,
    hasCues: () => true,
    isOverlayEnabled: () => true,
    isAdShowing: () => false,
    ...overrides
  };
}

function makeCue(id: string, startTime: number, endTime: number, text: string): SubtitleCue {
  return {
    id,
    startTime,
    endTime,
    text,
    tokens: text.split(/\s+/).map((word, idx) => ({
      id: `${id}-tok-${idx}`,
      text: word,
      normalized: word.toLowerCase(),
      isWord: true,
      startTime,
      endTime
    }))
  };
}

async function deleteTestDatabase(): Promise<void> {
  resetDBInstanceForTesting();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

describe('VideoController playback rate, dynamic slowdown, fallback, and 50ms pause timer', () => {
  let nextRafId = 1;
  let windowMock: EventTargetMock & {
    requestAnimationFrame: (cb: FrameRequestCallback) => number;
    cancelAnimationFrame: (id: number) => void;
    setInterval: (cb: () => void, ms?: number) => ReturnType<typeof setInterval>;
    clearInterval: (id: ReturnType<typeof setInterval>) => void;
    clearTimeout: (id: ReturnType<typeof setTimeout>) => void;
  };
  let documentMock: EventTargetMock & {
    hidden: boolean;
    activeElement: null;
  };

  beforeEach(() => {
    nextRafId = 1;
    const winTarget = createEventTargetMock();
    windowMock = {
      ...winTarget,
      requestAnimationFrame: vi.fn(() => nextRafId++),
      cancelAnimationFrame: vi.fn(),
      setInterval: (cb: () => void, ms?: number) => globalThis.setInterval(cb, ms),
      clearInterval: (id: ReturnType<typeof setInterval>) => globalThis.clearInterval(id),
      clearTimeout: (id: ReturnType<typeof setTimeout>) => globalThis.clearTimeout(id)
    };
    const docTarget = createEventTargetMock();
    documentMock = {
      ...docTarget,
      hidden: false,
      activeElement: null
    };
    vi.stubGlobal('window', windowMock);
    vi.stubGlobal('document', documentMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('quantizes playbackRate to 0.05 steps and enables preservesPitch + vendor flags', () => {
    const onPlaybackRateApplied = vi.fn();
    const controller = new VideoController(createCallbacks({ onPlaybackRateApplied }));
    const video = createMockVideo();
    controller.attach(video as unknown as HTMLVideoElement);

    const ok = controller.setPlaybackRate(0.83);
    expect(ok).toBe(true);
    expect(video.playbackRate).toBe(0.85);
    expect(video.preservesPitch).toBe(true);
    expect(video.mozPreservesPitch).toBe(true);
    expect(video.webkitPreservesPitch).toBe(true);
    expect(onPlaybackRateApplied).toHaveBeenCalledWith(0.85);

    controller.destroy();
  });

  it('recovers from external ratechange resets up to 3 times per 500ms', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    const onPlaybackRateApplied = vi.fn();
    const controller = new VideoController(createCallbacks({ onPlaybackRateApplied }));
    const video = createMockVideo();
    controller.attach(video as unknown as HTMLVideoElement);

    expect(controller.setPlaybackRate(0.75)).toBe(true);
    expect(video.playbackRate).toBe(0.75);
    onPlaybackRateApplied.mockClear();

    // 3 external resets within 500ms should each be restored
    for (let i = 0; i < 3; i += 1) {
      video.playbackRate = 1.0;
      video.dispatch('ratechange');
      expect(video.playbackRate).toBe(0.75);
    }
    expect(onPlaybackRateApplied).toHaveBeenCalledTimes(3);

    // 4th reset within the same 500ms window is capped (not restored immediately)
    video.playbackRate = 1.0;
    video.dispatch('ratechange');
    expect(video.playbackRate).toBe(1.0);
    expect(onPlaybackRateApplied).toHaveBeenCalledTimes(3);

    // After 500ms passes, recovery is allowed again
    vi.advanceTimersByTime(550);
    video.dispatch('ratechange');
    expect(video.playbackRate).toBe(0.75);
    expect(onPlaybackRateApplied).toHaveBeenCalledTimes(4);

    controller.destroy();
  });

  it('triggers onPlaybackRateFallback when playbackRate setter throws', () => {
    const onPlaybackRateFallback = vi.fn();
    const controller = new VideoController(createCallbacks({ onPlaybackRateFallback }));
    const target = createEventTargetMock();
    const throwingVideo = {
      ...target,
      currentTime: 0,
      paused: false,
      ended: false,
      preservesPitch: false,
      play: vi.fn(async () => undefined),
      pause: vi.fn(),
      get playbackRate() {
        return 1.0;
      },
      set playbackRate(_val: number) {
        throw new Error('Blocked by player');
      }
    };
    controller.attach(throwingVideo as unknown as HTMLVideoElement);

    expect(controller.isPlaybackRateSupported()).toBe(true);
    const ok = controller.setPlaybackRate(0.7);
    expect(ok).toBe(false);
    expect(controller.isPlaybackRateSupported()).toBe(false);
    expect(onPlaybackRateFallback).toHaveBeenCalledTimes(1);

    // Reset restores support flag
    controller.resetPlaybackRateSupport();
    expect(controller.isPlaybackRateSupported()).toBe(true);

    controller.destroy();
  });

  it('triggers onPlaybackRateFallback when video ignores playbackRate assignment', () => {
    const onPlaybackRateFallback = vi.fn();
    const controller = new VideoController(createCallbacks({ onPlaybackRateFallback }));
    const target = createEventTargetMock();
    const lockedVideo = {
      ...target,
      currentTime: 0,
      paused: false,
      ended: false,
      preservesPitch: false,
      play: vi.fn(async () => undefined),
      pause: vi.fn(),
      get playbackRate() {
        return 1.0;
      },
      set playbackRate(_val: number) {
        // Silently ignore writes
      }
    };
    controller.attach(lockedVideo as unknown as HTMLVideoElement);

    const ok = controller.setPlaybackRate(0.75);
    expect(ok).toBe(false);
    expect(controller.isPlaybackRateSupported()).toBe(false);
    expect(onPlaybackRateFallback).toHaveBeenCalledTimes(1);

    controller.destroy();
  });

  it('switches between basePlaybackRate and cuePlaybackRate with anti-flutter hysteresis', () => {
    const onPlaybackRateApplied = vi.fn();
    const controller = new VideoController(createCallbacks({ onPlaybackRateApplied }));
    const video = createMockVideo();
    controller.attach(video as unknown as HTMLVideoElement);

    const cues: SubtitleCue[] = [
      makeCue('c1', 2.0, 4.0, 'First line'),
      makeCue('c2', 4.2, 6.0, 'Second line with short gap'),
      makeCue('c3', 8.0, 10.0, 'Third line after long gap')
    ];
    const opts = {
      cueSlowdownEnabled: true,
      basePlaybackRate: 1.25,
      cuePlaybackRate: 0.75
    };

    // Before first cue -> base rate
    expect(controller.applyDynamicPlaybackRate(0.5, cues, opts)).toBe(1.25);
    expect(video.playbackRate).toBe(1.25);
    expect(onPlaybackRateApplied).toHaveBeenCalledTimes(1);

    // Same window -> does not redundantly re-apply
    expect(controller.applyDynamicPlaybackRate(0.6, cues, opts)).toBe(1.25);
    expect(onPlaybackRateApplied).toHaveBeenCalledTimes(1);

    // Inside cue 1 -> cue rate
    expect(controller.applyDynamicPlaybackRate(2.5, cues, opts)).toBe(0.75);
    expect(video.playbackRate).toBe(0.75);
    expect(onPlaybackRateApplied).toHaveBeenCalledTimes(2);

    // Short 0.2s gap between c1 (4.0) and c2 (4.2) -> stays at cue rate (anti-flutter)
    expect(controller.applyDynamicPlaybackRate(4.1, cues, opts)).toBe(0.75);
    expect(video.playbackRate).toBe(0.75);
    expect(onPlaybackRateApplied).toHaveBeenCalledTimes(2);

    // Long 2.0s gap between c2 (6.0) and c3 (8.0) -> returns to base rate
    expect(controller.applyDynamicPlaybackRate(7.0, cues, opts)).toBe(1.25);
    expect(video.playbackRate).toBe(1.25);
    expect(onPlaybackRateApplied).toHaveBeenCalledTimes(3);

    controller.destroy();
  });

  it('ticks schedulePauseTimer on a 50ms interval and resumes video when countdown completes', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    const setIntervalSpy = vi.spyOn(windowMock, 'setInterval');
    const ticks: Array<number | null> = [];
    const controller = new VideoController(
      createCallbacks({
        onPauseTimerTick: (sec) => ticks.push(sec)
      })
    );
    const video = createMockVideo({ paused: true });
    controller.attach(video as unknown as HTMLVideoElement);

    controller.schedulePauseTimer(0.3);
    expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), 50);
    expect(ticks[0]).toBe(0.3);

    vi.advanceTimersByTime(100);
    expect(ticks).toContain(0.2);

    vi.advanceTimersByTime(250);
    expect(ticks[ticks.length - 1]).toBeNull();
    expect(video.play).toHaveBeenCalledTimes(1);

    controller.destroy();
  });
});

describe('@langai/storage IndexedDB v4 watch_history, sync_outbox, and sync cursor', () => {
  beforeEach(async () => {
    await deleteTestDatabase();
  });

  afterEach(async () => {
    const db = await getDB().catch(() => null);
    db?.close();
    await deleteTestDatabase();
  });

  it('upgrades seamlessly from v3 to v4 preserving existing stores and creating v4 stores', async () => {
    const v3Db = await openDB(DB_NAME, 3, {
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
      }
    });
    v3Db.close();

    const v4Db = await getDB();
    expect(v4Db.version).toBe(DB_VERSION);
    expect(v4Db.version).toBe(4);
    expect(v4Db.objectStoreNames.contains('vocabulary_cards')).toBe(true);
    expect(v4Db.objectStoreNames.contains('watch_history')).toBe(true);
    expect(v4Db.objectStoreNames.contains('sync_outbox')).toBe(true);
  });

  it('performs full watch_history CRUD and videoId index lookup', async () => {
    const older: WatchHistoryItem = {
      id: 'youtube:vid-1',
      videoId: 'vid-1',
      videoTitle: 'First Video',
      source: 'youtube',
      sourceLabel: 'YouTube',
      translatedWordsCount: 3,
      savedCardsCount: 1,
      lastWatchedAt: '2026-01-01T10:00:00.000Z',
      createdAt: '2026-01-01T09:00:00.000Z',
      updatedAt: '2026-01-01T10:00:00.000Z'
    };
    const newer: WatchHistoryItem = {
      id: 'urplay:vid-2',
      videoId: 'vid-2',
      videoTitle: 'Second Video',
      source: 'urplay',
      sourceLabel: 'UR Play',
      translatedWordsCount: 5,
      savedCardsCount: 2,
      lastWatchedAt: '2026-01-02T12:00:00.000Z',
      createdAt: '2026-01-02T11:00:00.000Z',
      updatedAt: '2026-01-02T12:00:00.000Z'
    };

    await putWatchHistoryInDB(older);
    await putWatchHistoryInDB(newer);

    const all = await getAllWatchHistoryFromDB();
    expect(all).toHaveLength(2);
    expect(all[0].videoId).toBe('vid-2');
    expect(all[1].videoId).toBe('vid-1');

    const byVideo = await getWatchHistoryByVideoIdFromDB('vid-1');
    expect(byVideo?.videoTitle).toBe('First Video');
    expect(await getWatchHistoryByVideoIdFromDB('missing')).toBeNull();
  });

  it('performs sync_outbox enqueue, FIFO read, attempt marking, removal, and sync cursor fallback', async () => {
    const item1: SyncOutboxItem = {
      id: 'out-1',
      entityType: 'card',
      entityId: 'card-1',
      operation: 'upsert',
      payload: { id: 'card-1' },
      createdAt: '2026-01-01T10:00:00.000Z',
      attempts: 0
    };
    const item2: SyncOutboxItem = {
      id: 'out-2',
      entityType: 'watch_history',
      entityId: 'youtube:vid-1',
      operation: 'upsert',
      payload: { id: 'youtube:vid-1' },
      createdAt: '2026-01-01T10:05:00.000Z',
      attempts: 0
    };

    await enqueueSyncOutboxInDB(item2);
    await enqueueSyncOutboxInDB(item1);

    const outbox = await getSyncOutboxFromDB();
    expect(outbox.map((i) => i.id)).toEqual(['out-1', 'out-2']);

    await markSyncOutboxAttemptInDB('out-1', 'Network timeout');
    const afterAttempt = await getSyncOutboxFromDB();
    const marked = afterAttempt.find((i) => i.id === 'out-1');
    expect(marked?.attempts).toBe(1);
    expect(marked?.lastError).toBe('Network timeout');

    await removeSyncOutboxItemsInDB(['out-1']);
    const remaining = await getSyncOutboxFromDB();
    expect(remaining.map((i) => i.id)).toEqual(['out-2']);

    expect(await getSyncCursor()).toBeNull();
    await setSyncCursor('cursor-abc-123');
    expect(await getSyncCursor()).toBe('cursor-abc-123');
    await setSyncCursor(null);
    expect(await getSyncCursor()).toBeNull();
  });
});
