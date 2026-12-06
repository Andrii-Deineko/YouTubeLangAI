import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  genericHtml5Adapter,
  getRegisteredPlayerAdapters,
  iframeBalancersAdapter,
  playerjsAdapter,
  registerDefaultPlayerAdapters,
  resolvePlayerAdapter,
  youtubeAdapter
} from '../src/index';

interface MockDocOptions {
  queryMap?: Record<string, unknown>;
  queryAllMap?: Record<string, unknown[]>;
  body?: unknown;
  documentElement?: unknown;
  fullscreenElement?: unknown;
}

function createMockDoc(opts: MockDocOptions = {}): Document {
  const queryMap = opts.queryMap ?? {};
  const queryAllMap = opts.queryAllMap ?? {};
  return {
    body: opts.body ?? { className: '', id: '' },
    documentElement: opts.documentElement ?? { className: '' },
    fullscreenElement: opts.fullscreenElement ?? null,
    querySelector: vi.fn((selector: string) => queryMap[selector] ?? null),
    querySelectorAll: vi.fn((selector: string) => queryAllMap[selector] ?? [])
  } as unknown as Document;
}

function createMockTextTrack(opts: {
  id?: string;
  language?: string;
  label?: string;
  kind?: TextTrackKind;
  mode?: TextTrackMode;
  cues?: Array<{ startTime: number; endTime: number; text: string }>;
}) {
  const listeners = new Map<string, Set<() => void>>();
  const cues = opts.cues ?? [];
  const track = {
    id: opts.id ?? '',
    language: opts.language ?? 'en',
    label: opts.label ?? 'English',
    kind: opts.kind ?? 'subtitles',
    mode: opts.mode ?? ('disabled' as TextTrackMode),
    cues: cues as unknown as TextTrackCueList,
    addEventListener: vi.fn((type: string, cb: () => void) => {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(cb);
    }),
    removeEventListener: vi.fn((type: string, cb: () => void) => {
      listeners.get(type)?.delete(cb);
    })
  };
  return track;
}

describe('PlayerAdapterRegistry & player-engine adapters', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    registerDefaultPlayerAdapters();
  });

  it('orders registered adapters by descending priority', () => {
    const adapters = getRegisteredPlayerAdapters();
    expect(adapters.map((a) => a.id)).toEqual([
      'youtube',
      'playerjs',
      'iframe-balancers',
      'generic-html5'
    ]);
    expect(youtubeAdapter.priority).toBeGreaterThan(playerjsAdapter.priority);
    expect(playerjsAdapter.priority).toBeGreaterThan(iframeBalancersAdapter.priority);
    expect(iframeBalancersAdapter.priority).toBeGreaterThan(genericHtml5Adapter.priority);
  });

  it('detects YouTube adapter via DOM/JS signatures without checking location.hostname', () => {
    const doc = createMockDoc({
      queryMap: {
        '#movie_player': { id: 'movie_player' }
      }
    });
    const win = { location: { hostname: 'totally-unrelated.example' } } as unknown as Window;

    expect(youtubeAdapter.detect(doc, win)).toBe(true);
    expect(resolvePlayerAdapter(doc, win)?.id).toBe('youtube');
  });

  it('detects PlayerJS via DOM/JS signatures (#oframeplayer, pjsdiv, window.Playerjs) and extracts tracks in-frame', async () => {
    const doc = createMockDoc({
      queryMap: {
        '#oframeplayer': { id: 'oframeplayer', querySelector: vi.fn(() => null) }
      },
      queryAllMap: {
        'script:not([src])': [
          {
            textContent:
              'new Playerjs({ id: "oframeplayer", subtitle: "[English]https://cdn.example.com/en.vtt,[Русский]https://cdn.example.com/ru.vtt" });'
          }
        ]
      }
    });
    const win = {
      location: { href: 'https://cinema.example.com/watch/1', hostname: 'cinema.example.com' }
    } as unknown as Window;

    expect(playerjsAdapter.detect(doc, win)).toBe(true);
    expect(resolvePlayerAdapter(doc, win)?.id).toBe('playerjs');

    const fetchMock = vi.fn(async () => ({
      ok: true,
      text: async () => 'WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHello world from CDN\n'
    }));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('window', {
      ...win,
      fetch: fetchMock
    });

    const result = await playerjsAdapter.extractTracks(doc, win);
    expect(fetchMock).toHaveBeenCalledWith('https://cdn.example.com/en.vtt', {
      credentials: 'include'
    });
    expect(result.availableTracks).toHaveLength(2);
    expect(result.primaryCues).toHaveLength(1);
    expect(result.primaryCues?.[0]?.text).toBe('Hello world from CDN');
    expect(result.primaryMeta?.lang).toBe('en');
  });

  it('detects iframe-balancers (kodik, alloha, collaps, videocdn) and flips disabled textTracks to hidden', async () => {
    const enTrack = createMockTextTrack({
      id: 'en-sub',
      language: 'en',
      label: 'English',
      mode: 'disabled',
      cues: [{ startTime: 1, endTime: 4, text: 'First cue' }]
    });
    const ruTrack = createMockTextTrack({
      id: 'ru-sub',
      language: 'ru',
      label: 'Русский',
      mode: 'disabled',
      cues: [{ startTime: 1, endTime: 4, text: 'Первая реплика' }]
    });

    const videoEl = {
      isConnected: true,
      paused: false,
      readyState: 2,
      videoWidth: 1280,
      textTracks: [enTrack, ruTrack],
      querySelectorAll: vi.fn(() => []),
      getBoundingClientRect: () => ({ width: 640, height: 360 })
    } as unknown as HTMLVideoElement;

    const kodikContainer = {
      id: 'kodik-player',
      isConnected: true,
      querySelectorAll: vi.fn((sel: string) => (sel === 'video' ? [videoEl] : [])),
      getBoundingClientRect: () => ({ width: 640, height: 360 })
    };

    const doc = createMockDoc({
      queryMap: {
        '#kodik-player': kodikContainer
      },
      queryAllMap: {
        video: [videoEl]
      }
    });
    const win = {
      top: {},
      location: { href: 'https://kodik.example/serial/123' }
    } as unknown as Window;

    expect(iframeBalancersAdapter.detect(doc, win)).toBe(true);
    expect(resolvePlayerAdapter(doc, win)?.id).toBe('iframe-balancers');

    const result = await iframeBalancersAdapter.extractTracks(doc, win);
    expect(enTrack.mode).toBe('hidden');
    expect(ruTrack.mode).toBe('hidden');
    expect(result.primaryCues?.[0]?.text).toBe('First cue');
    expect(result.translatedCues?.[0]?.text).toBe('Первая реплика');
    expect(result.availableTracks).toHaveLength(2);
  });

  it('generic-html5 matches only when video has dimensions/readyState >= 1 and tracks exist', () => {
    const emptyVideo = {
      videoWidth: 0,
      readyState: 0,
      textTracks: [],
      querySelectorAll: vi.fn(() => [])
    };
    const docEmpty = createMockDoc({ queryAllMap: { video: [emptyVideo] } });
    const win = { location: { href: 'https://site.example/page' } } as unknown as Window;

    expect(genericHtml5Adapter.detect(docEmpty, win)).toBe(false);

    const readyVideoWithTracks = {
      videoWidth: 1920,
      readyState: 2,
      textTracks: [createMockTextTrack({ cues: [{ startTime: 0, endTime: 2, text: 'Hi' }] })],
      querySelectorAll: vi.fn(() => [])
    };
    const docReady = createMockDoc({ queryAllMap: { video: [readyVideoWithTracks] } });

    expect(genericHtml5Adapter.detect(docReady, win)).toBe(true);
    expect(resolvePlayerAdapter(docReady, win)?.id).toBe('generic-html5');
  });
});
