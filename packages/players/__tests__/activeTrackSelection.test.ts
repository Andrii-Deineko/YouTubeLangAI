// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  POST_MESSAGE_SOURCE_MAIN,
  type CapturedTrackPayload,
  type PlayerMainWorldContext
} from '@langai/contracts';
import { jwplayerPlugin } from '../src/plugins/jwplayer';
import { pickBestCaptionTrack } from '../src/probes/networkInterceptor';
import { UniversalSessionController, UNIVERSAL_SERVICE_ID } from '../src/universal';

const ARABIC_VTT = `WEBVTT

00:00:01.000 --> 00:00:03.000
مرحبا بكم في العرض
`;

const ENGLISH_VTT = `WEBVTT

00:00:01.000 --> 00:00:03.000
Welcome to the show
`;

const SPANISH_VTT = `WEBVTT

00:00:01.000 --> 00:00:03.000
Bienvenidos al programa
`;

async function flushPromises(): Promise<void> {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 25));
}

describe('Player-First active subtitle track selection', () => {
  beforeEach(() => {
    document.body.innerText = '';
    delete document.documentElement.dataset.langaiSourceLang;
  });

  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).jwplayer;
    vi.restoreAllMocks();
  });

  it('JW Player: selects active English track from [Arabic, English, Spanish], ignores stray Arabic network .vtt, and switches on captionsChanged', async () => {
    const handlers = new Map<string, Array<(...args: unknown[]) => void>>();
    let currentTrackIdx = 2; // 0 = Off, 1 = Arabic, 2 = English, 3 = Spanish

    const captionsList = [
      { id: 'off', label: 'Off' },
      { id: 'ar', label: 'Arabic', file: 'https://cdn.example.test/subs/ara.vtt', language: 'ar' },
      { id: 'en', label: 'English', file: 'https://cdn.example.test/subs/eng.vtt', language: 'en' },
      { id: 'es', label: 'Spanish', file: 'https://cdn.example.test/subs/spa.vtt', language: 'es' }
    ];

    const jwInstance = {
      getCaptionsList: () => captionsList,
      getCurrentCaptions: () => currentTrackIdx,
      setCurrentCaptions: (idx: number) => {
        currentTrackIdx = idx;
      },
      getPlaylistItem: () => ({
        tracks: captionsList.slice(1).map((item) => ({
          file: item.file,
          label: item.label,
          language: item.language,
          kind: 'captions'
        }))
      }),
      on: (event: string, cb: (...args: unknown[]) => void) => {
        const list = handlers.get(event) ?? [];
        list.push(cb);
        handlers.set(event, list);
      }
    };

    (window as unknown as Record<string, unknown>).jwplayer = () => jwInstance;

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('ara.vtt')) return new Response(ARABIC_VTT, { status: 200 });
      if (url.includes('eng.vtt')) return new Response(ENGLISH_VTT, { status: 200 });
      if (url.includes('spa.vtt')) return new Response(SPANISH_VTT, { status: 200 });
      return new Response('', { status: 404 });
    });
    vi.stubGlobal('fetch', mockFetch);

    const emitted: CapturedTrackPayload[] = [];
    const ctx: PlayerMainWorldContext = {
      emitTracks: (payload) => emitted.push(payload),
      log: () => undefined
    };

    const cleanup = jwplayerPlugin.initMainWorldProbe?.(ctx);
    await flushPromises();

    // 1. Must load English (active track #2), NOT Arabic (first alphabetically)
    expect(emitted.length).toBeGreaterThanOrEqual(1);
    const initial = emitted[emitted.length - 1];
    expect(initial?.primaryMeta?.url).toBe('https://cdn.example.test/subs/eng.vtt');
    expect(initial?.primaryCues?.[0]?.text).toBe('Welcome to the show');
    expect(initial?.primaryMeta?.lang).toBe('en');
    expect(
      initial?.availableTracks?.find((t) => t.url === 'https://cdn.example.test/subs/eng.vtt')?.active
    ).toBe(true);

    // 2. A stray preloaded Arabic .vtt intercepted via window.fetch MUST NOT overwrite active English subtitles
    const countBeforeStray = emitted.length;
    await window.fetch('https://cdn.example.test/subs/ara.vtt');
    await flushPromises();
    expect(emitted.length).toBe(countBeforeStray);
    expect(emitted[emitted.length - 1]?.primaryMeta?.url).toBe('https://cdn.example.test/subs/eng.vtt');

    // 3. Switching CC in JW Player via captionsChanged immediately switches to Spanish
    currentTrackIdx = 3;
    for (const cb of handlers.get('captionsChanged') ?? []) {
      cb({ track: 3 });
    }
    await flushPromises();

    const switched = emitted[emitted.length - 1];
    expect(switched?.primaryMeta?.url).toBe('https://cdn.example.test/subs/spa.vtt');
    expect(switched?.primaryCues?.[0]?.text).toBe('Bienvenidos al programa');
    expect(switched?.primaryMeta?.lang).toBe('es');
    expect(switched?.resetPrimaryCues).toBe(true);

    cleanup?.();
    vi.unstubAllGlobals();
  });

  it('JW Player v8: resolves active track file from playlistItem.tracks when getCaptionsList omits file', async () => {
    const captionsList = [
      { id: 'off', label: 'Off' },
      { id: 'track-1', label: 'Arabic' },
      { id: 'track-2', label: 'English' },
      { id: 'track-3', label: 'Spanish' }
    ];
    const playlistTracks = [
      { file: 'https://cdn.example.test/v8/ara.vtt', label: 'Arabic', kind: 'captions' },
      { file: 'https://cdn.example.test/v8/eng.vtt', label: 'English', kind: 'captions' },
      { file: 'https://cdn.example.test/v8/spa.vtt', label: 'Spanish', kind: 'captions' }
    ];

    (window as unknown as Record<string, unknown>).jwplayer = () => ({
      getCaptionsList: () => captionsList,
      getCurrentCaptions: () => 2, // English
      getPlaylistItem: () => ({ tracks: playlistTracks }),
      on: () => undefined
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url.includes('eng.vtt')) return new Response(ENGLISH_VTT, { status: 200 });
        if (url.includes('ara.vtt')) return new Response(ARABIC_VTT, { status: 200 });
        return new Response('', { status: 404 });
      })
    );

    const emitted: CapturedTrackPayload[] = [];
    const cleanup = jwplayerPlugin.initMainWorldProbe?.({
      emitTracks: (p) => emitted.push(p),
      log: () => undefined
    });
    await flushPromises();

    expect(emitted[emitted.length - 1]?.primaryMeta?.url).toBe('https://cdn.example.test/v8/eng.vtt');
    expect(emitted[emitted.length - 1]?.primaryCues?.[0]?.text).toBe('Welcome to the show');

    cleanup?.();
    vi.unstubAllGlobals();
  });

  it('pickBestCaptionTrack falls back to user sourceLang preference rather than alphabetical index 0', () => {
    const tracks = [
      { url: 'https://cdn.example.test/ara.vtt', label: 'Arabic', language: 'ar' },
      { url: 'https://cdn.example.test/eng.vtt', label: 'English', language: 'en' },
      { url: 'https://cdn.example.test/spa.vtt', label: 'Spanish', language: 'es' }
    ];

    expect(pickBestCaptionTrack(tracks, { preferredLang: 'es' })?.url).toBe(
      'https://cdn.example.test/spa.vtt'
    );
    expect(pickBestCaptionTrack(tracks, { preferredLang: 'English' })?.url).toBe(
      'https://cdn.example.test/eng.vtt'
    );
    expect(
      pickBestCaptionTrack(tracks, {
        activeUrl: 'https://cdn.example.test/eng.vtt',
        preferredLang: 'es'
      })?.url
    ).toBe('https://cdn.example.test/eng.vtt');
  });

  it('HTML5 video: UniversalSessionController prioritizes mode === "showing" TextTrack and ignores stray network payloads', async () => {
    const listeners = new Map<string, Array<() => void>>();

    const arabicTrack = {
      kind: 'subtitles',
      label: 'Arabic',
      language: 'ar',
      mode: 'disabled',
      cues: [{ startTime: 1, endTime: 3, text: 'مرحبا' }]
    };
    const englishTrack = {
      kind: 'subtitles',
      label: 'English',
      language: 'en',
      mode: 'showing',
      cues: [{ startTime: 1, endTime: 3, text: 'Hello from HTML5' }]
    };
    const spanishTrack = {
      kind: 'subtitles',
      label: 'Spanish',
      language: 'es',
      mode: 'disabled',
      cues: [{ startTime: 1, endTime: 3, text: 'Hola desde HTML5' }]
    };

    const mockTextTracks = Object.assign([arabicTrack, englishTrack, spanishTrack], {
      addEventListener: (type: string, cb: () => void) => {
        const list = listeners.get(type) ?? [];
        list.push(cb);
        listeners.set(type, list);
      }
    });

    const video = document.createElement('video');
    Object.defineProperty(video, 'textTracks', {
      value: mockTextTracks,
      configurable: true
    });
    document.body.appendChild(video);

    const loaded: CapturedTrackPayload[] = [];
    const controller = new UniversalSessionController();
    const teardown = controller.init({
      onTracksLoaded: (payload) => loaded.push(payload)
    });
    await flushPromises();

    // 1. Must pick `English` (mode === 'showing'), NOT `textTracks[0]` (Arabic)
    expect(loaded.length).toBeGreaterThanOrEqual(1);
    expect(loaded[loaded.length - 1]?.primaryCues?.[0]?.text).toBe('Hello from HTML5');
    expect(loaded[loaded.length - 1]?.primaryMeta?.lang).toBe('en');

    // 2. Stray network fetch payload for Arabic MUST NOT overwrite active English track
    const countBeforeStray = loaded.length;
    window.dispatchEvent(
      new MessageEvent('message', {
        source: window,
        data: {
          source: POST_MESSAGE_SOURCE_MAIN,
          type: 'LANGAI_TRACKS_CAPTURED',
          serviceId: UNIVERSAL_SERVICE_ID,
          payload: {
            primaryCues: [{ id: 'ar-1', startTime: 1, endTime: 3, text: 'مرحبا', tokens: [] }],
            primaryMeta: {
              url: 'https://cdn.example.test/ara.vtt',
              lang: 'ar',
              source: 'fetch'
            }
          }
        }
      })
    );
    await flushPromises();
    expect(loaded.length).toBe(countBeforeStray);

    // 3. Switching active showing track to Spanish updates LangAI immediately
    englishTrack.mode = 'disabled';
    spanishTrack.mode = 'showing';
    for (const cb of listeners.get('change') ?? []) {
      cb();
    }
    await flushPromises();

    expect(loaded[loaded.length - 1]?.primaryCues?.[0]?.text).toBe('Hola desde HTML5');
    expect(loaded[loaded.length - 1]?.primaryMeta?.lang).toBe('es');
    expect(loaded[loaded.length - 1]?.resetPrimaryCues).toBe(true);

    teardown();
    video.remove();
  });
});
