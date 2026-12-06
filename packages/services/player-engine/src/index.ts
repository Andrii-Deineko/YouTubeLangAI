import {
  POST_MESSAGE_SOURCE_MAIN,
  type AvailableTrackOption,
  type CapturedTrackPayload,
  type IPlayerAdapter,
  type MediaIdentity,
  type PlatformSessionCallbacks,
  type PlayerMainWorldContext,
  type ServicePlugin,
  type SubtitleCue,
  type SubtitleTrackResult
} from '@langai/contracts';
import {
  fetchSubtitleTextInFrame,
  genericHtml5Adapter,
  html5PlayerPlugin,
  iframeBalancersAdapter,
  jwplayerPlugin,
  playerjsAdapter,
  plyrPlugin,
  resolvePlayerAdapter,
  toPlayerPlugin,
  videojsPlugin,
  youtubeAdapter
} from '@langai/players';
import {
  detectLanguageFromLabel,
  detectLanguageFromLabelAndCues,
  parseSubtitles
} from '@langai/subtitle-kit';

const TITLE_SUFFIX_RE =
  /\s*[-|–—]\s*(?:watch\s*online|смотреть\s*онлайн|онлайн\s*в\s*хорошем\s*качестве).*$/i;
const FULLSCREEN_CONTAINER_SELECTOR =
  '#movie_player, .html5-video-player, #oframeplayer, #oframecdnplayer, #cdnplayer, [id^="oframe"], #kodik-player, .kodik-player, #alloha, .alloha-player, #collaps, .collaps-player, #videocdn, .videocdn-player, .jwplayer, .video-js, .plyr, [data-player]';

function extractCleanTitle(doc: Document): string {
  const og = doc
    .querySelector<HTMLMetaElement>('meta[property="og:title"], meta[name="og:title"]')
    ?.content?.trim();
  const h1 = doc.querySelector<HTMLElement>('h1')?.textContent?.trim();
  const raw = og || h1 || doc.title || '';
  return raw.replace(TITLE_SUFFIX_RE, '').trim() || 'Video';
}

function installFullscreenRedirector(): () => void {
  if (typeof Element === 'undefined') {
    return () => {};
  }

  const origRequestFullscreen = Element.prototype.requestFullscreen;
  const elemProto = Element.prototype as unknown as Record<string, unknown>;
  const origWebkitFullscreen = elemProto.webkitRequestFullscreen as
    | ((...args: unknown[]) => unknown)
    | undefined;

  let patchedRequestFullscreen: typeof Element.prototype.requestFullscreen | null = null;
  let patchedWebkitFullscreen: ((...args: unknown[]) => unknown) | null = null;

  if (typeof origRequestFullscreen === 'function') {
    patchedRequestFullscreen = function (
      this: Element,
      options?: FullscreenOptions
    ): Promise<void> {
      if (this instanceof HTMLVideoElement) {
        const container = this.closest<HTMLElement>(FULLSCREEN_CONTAINER_SELECTOR);
        if (container && container !== this && typeof container.requestFullscreen === 'function') {
          return container.requestFullscreen(options);
        }
      }
      return origRequestFullscreen.call(this, options);
    };
    Element.prototype.requestFullscreen = patchedRequestFullscreen;
  }

  if (typeof origWebkitFullscreen === 'function') {
    patchedWebkitFullscreen = function (this: Element, ...args: unknown[]): unknown {
      if (this instanceof HTMLVideoElement) {
        const container = this.closest<HTMLElement>(FULLSCREEN_CONTAINER_SELECTOR);
        const targetWebkit = container as unknown as {
          webkitRequestFullscreen?: (...a: unknown[]) => unknown;
        } | null;
        if (
          targetWebkit &&
          container !== this &&
          typeof targetWebkit.webkitRequestFullscreen === 'function'
        ) {
          return targetWebkit.webkitRequestFullscreen(...args);
        }
      }
      return origWebkitFullscreen.apply(this, args);
    };
    elemProto.webkitRequestFullscreen = patchedWebkitFullscreen;
  }

  return () => {
    if (
      patchedRequestFullscreen &&
      Element.prototype.requestFullscreen === patchedRequestFullscreen
    ) {
      Element.prototype.requestFullscreen = origRequestFullscreen;
    }
    if (
      patchedWebkitFullscreen &&
      elemProto.webkitRequestFullscreen === patchedWebkitFullscreen
    ) {
      elemProto.webkitRequestFullscreen = origWebkitFullscreen;
    }
  };
}

function buildTrackSignature(result: SubtitleTrackResult): string {
  const cues = result.primaryCues ?? [];
  const first = cues[0]?.text ?? '';
  const last = cues[cues.length - 1]?.text ?? '';
  const url = result.primaryMeta?.url ?? '';
  return `${url}::${cues.length}::${first}::${last}`;
}

export class PlayerEngineSessionController {
  private callbacksRef: PlatformSessionCallbacks | null = null;
  private activeAdapter: IPlayerAdapter | null = null;
  private availableTracks: AvailableTrackOption[] = [];
  private selectedTrackUrl: string | null = null;
  private lastEmittedSignature = '';
  private sessionGeneration = 0;

  private emitResult(
    callbacks: PlatformSessionCallbacks,
    result: SubtitleTrackResult,
    adapterId: string
  ): void {
    const cues = result.primaryCues;
    if (!cues || cues.length === 0) {
      if (result.availableTracks && result.availableTracks.length > 0) {
        this.availableTracks = result.availableTracks;
        callbacks.onTracksLoaded({ availableTracks: result.availableTracks });
      }
      return;
    }

    const sig = buildTrackSignature(result);
    if (sig === this.lastEmittedSignature) return;
    this.lastEmittedSignature = sig;

    if (result.availableTracks && result.availableTracks.length > 0) {
      this.availableTracks = result.availableTracks;
    }
    if (result.primaryMeta?.url) {
      this.selectedTrackUrl = result.primaryMeta.url;
    }

    const lang =
      result.primaryMeta?.lang ||
      result.primaryMeta?.language ||
      detectLanguageFromLabelAndCues(
        `${result.primaryMeta?.label ?? ''} ${result.primaryMeta?.url ?? ''}`,
        cues,
        'en'
      );

    const videoId =
      typeof window !== 'undefined'
        ? `player:${window.location.hostname}${window.location.pathname}`
        : 'player:unknown';

    callbacks.onTracksLoaded({
      primaryCues: cues,
      ...(result.translatedCues ? { translatedCues: result.translatedCues } : {}),
      primaryMeta: {
        id: result.primaryMeta?.id ?? `${adapterId}-${Date.now()}`,
        videoId: result.primaryMeta?.videoId ?? videoId,
        lang,
        language: lang,
        label: result.primaryMeta?.label ?? adapterId,
        source: result.primaryMeta?.source ?? adapterId,
        url: result.primaryMeta?.url,
        title: result.primaryMeta?.title,
        availableTracks: this.availableTracks
      },
      ...(result.translatedMeta ? { translatedMeta: result.translatedMeta } : {}),
      availableTracks: this.availableTracks
    });

    callbacks.onLog?.(
      'info',
      `Loaded subtitles (${adapterId}): ${lang.toUpperCase()} · ${cues.length} cues`
    );
  }

  selectTrack(trackIdOrUrl: string): void {
    if (!trackIdOrUrl || !this.callbacksRef) return;
    const callbacks = this.callbacksRef;
    const gen = this.sessionGeneration;

    void (async () => {
      if (this.activeAdapter?.selectTrack) {
        const res = await this.activeAdapter.selectTrack(trackIdOrUrl, document);
        if (gen !== this.sessionGeneration) return;
        if (res && res.primaryCues && res.primaryCues.length > 0) {
          this.lastEmittedSignature = '';
          this.emitResult(callbacks, res, this.activeAdapter.id);
          return;
        }
      }

      if (
        trackIdOrUrl.startsWith('http') ||
        trackIdOrUrl.startsWith('/') ||
        trackIdOrUrl.includes('.vtt') ||
        trackIdOrUrl.includes('.srt')
      ) {
        const rawText = await fetchSubtitleTextInFrame(trackIdOrUrl);
        if (gen !== this.sessionGeneration || !rawText) return;
        const cues: SubtitleCue[] = parseSubtitles(rawText);
        if (cues.length === 0) return;

        const match = this.availableTracks.find((t) => t.url === trackIdOrUrl);
        const lang =
          (match?.language && match.language !== 'auto'
            ? detectLanguageFromLabel(match.language)
            : '') || detectLanguageFromLabelAndCues(`${match?.label ?? ''} ${trackIdOrUrl}`, cues, 'en');

        this.selectedTrackUrl = trackIdOrUrl;
        this.lastEmittedSignature = '';
        this.availableTracks = this.availableTracks.map((t) => ({
          ...t,
          active: t.url === trackIdOrUrl
        }));

        this.emitResult(
          callbacks,
          {
            primaryCues: cues,
            primaryMeta: {
              url: trackIdOrUrl,
              label: match?.label ?? 'Subtitles',
              lang,
              language: lang,
              source: this.activeAdapter?.id ?? 'player-engine'
            },
            availableTracks: this.availableTracks
          },
          this.activeAdapter?.id ?? 'player-engine'
        );
      }
    })();
  }

  init(callbacks: PlatformSessionCallbacks): () => void {
    this.callbacksRef = callbacks;
    this.sessionGeneration += 1;
    const currentGen = this.sessionGeneration;

    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return () => {};
    }

    let disposed = false;
    let videoObserverTeardown: (() => void) | null = null;
    let extractInFlight = false;

    const probeActiveAdapter = async (): Promise<void> => {
      if (disposed || extractInFlight || currentGen !== this.sessionGeneration) return;
      const adapter = resolvePlayerAdapter(document, window);
      if (!adapter) return;

      if (this.activeAdapter !== adapter) {
        this.activeAdapter = adapter;
        videoObserverTeardown?.();
        videoObserverTeardown =
          adapter.observeVideoElement?.((video) => {
            if (disposed) return;
            callbacks.onVideoElementChange?.(video);
            if (video) {
              this.lastEmittedSignature = '';
              void probeActiveAdapter();
            }
          }, document) ?? null;
      }

      extractInFlight = true;
      try {
        const result = await adapter.extractTracks(document, window);
        if (disposed || currentGen !== this.sessionGeneration) return;
        if (result.primaryCues && result.primaryCues.length > 0) {
          this.emitResult(callbacks, result, adapter.id);
        } else if (result.availableTracks && result.availableTracks.length > 0) {
          this.availableTracks = result.availableTracks;
          callbacks.onTracksLoaded({ availableTracks: result.availableTracks });
        }
      } finally {
        extractInFlight = false;
      }
    };

    const handleMessage = (event: MessageEvent): void => {
      if (event.source !== window || !event.data || typeof event.data !== 'object') return;
      const msg = event.data as {
        source?: unknown;
        type?: unknown;
        serviceId?: unknown;
        payload?: unknown;
      };
      if (msg.source !== POST_MESSAGE_SOURCE_MAIN) return;
      if (typeof msg.serviceId === 'string' && msg.serviceId !== 'player-engine') return;

      if (msg.type === 'LANGAI_MAIN_LOG' && msg.payload && typeof msg.payload === 'object') {
        const logPayload = msg.payload as { level?: unknown; message?: unknown };
        if (typeof logPayload.message === 'string') {
          const level =
            logPayload.level === 'warn' || logPayload.level === 'error'
              ? logPayload.level
              : 'info';
          callbacks.onLog?.(level, logPayload.message);
        }
        return;
      }

      if (msg.type === 'LANGAI_TRACKS_CAPTURED' && msg.payload && typeof msg.payload === 'object') {
        const captured = msg.payload as CapturedTrackPayload;
        if (captured.primaryCues && captured.primaryCues.length > 0) {
          this.emitResult(
            callbacks,
            {
              primaryCues: captured.primaryCues,
              translatedCues: captured.translatedCues,
              primaryMeta: captured.primaryMeta,
              translatedMeta: captured.translatedMeta,
              availableTracks: captured.availableTracks
            },
            captured.primaryMeta?.source ?? this.activeAdapter?.id ?? 'player-engine'
          );
          return;
        }

        if (captured.availableTracks && captured.availableTracks.length > 0) {
          this.availableTracks = captured.availableTracks;
          const first = captured.availableTracks[0];
          if (first && !this.selectedTrackUrl) {
            this.selectTrack(first.url);
          } else {
            callbacks.onTracksLoaded({ availableTracks: captured.availableTracks });
          }
          return;
        }

        if (captured.primaryMeta?.url) {
          this.selectTrack(captured.primaryMeta.url);
        }
      }
    };

    window.addEventListener('message', handleMessage);

    // Request MAIN-world probe injection for this frame
    try {
      if (
        typeof chrome !== 'undefined' &&
        chrome.runtime?.id &&
        typeof chrome.runtime.sendMessage === 'function'
      ) {
        chrome.runtime.sendMessage(
          { type: 'INJECT_MAIN_INTERCEPTOR', payload: { serviceId: 'player-engine' } },
          () => {
            try {
              void chrome.runtime?.lastError;
            } catch {
              // Ignore invalidated context
            }
          }
        );
      }
    } catch {
      // Ignore runtime message errors
    }

    let attempts = 0;
    const pollId = window.setInterval(() => {
      if (disposed) return;
      attempts += 1;
      void probeActiveAdapter();
      if (attempts >= 15) {
        window.clearInterval(pollId);
      }
    }, 1000);

    void probeActiveAdapter();

    return () => {
      disposed = true;
      window.removeEventListener('message', handleMessage);
      window.clearInterval(pollId);
      videoObserverTeardown?.();
      videoObserverTeardown = null;
      this.callbacksRef = null;
      this.activeAdapter = null;
    };
  }
}

export function createPlayerEngineService(): ServicePlugin {
  const session = new PlayerEngineSessionController();

  return {
    id: 'player-engine',
    name: 'Universal Video Players',
    badgeLabel: 'Player',
    hostMatches: [],
    allFrames: true,
    needsMainWorldInterceptor: true,
    capabilities: {
      cueSeeking: true,
      nativeTranslatedTrack: false,
      dynamicModule: true
    },
    players: [
      toPlayerPlugin(youtubeAdapter),
      toPlayerPlugin(playerjsAdapter),
      toPlayerPlugin(iframeBalancersAdapter),
      jwplayerPlugin,
      videojsPlugin,
      plyrPlugin,
      toPlayerPlugin(genericHtml5Adapter),
      html5PlayerPlugin
    ],

    matchesUrl(url: URL, _frameChainHosts: readonly string[]): boolean {
      return url.protocol === 'http:' || url.protocol === 'https:';
    },

    resolveMediaIdentity(url: URL, doc: Document): MediaIdentity | null {
      return {
        mediaId: `player:${url.hostname}${url.pathname}${url.search}`,
        serviceId: 'player-engine',
        badgeLabel: 'Player',
        title: extractCleanTitle(doc),
        canonicalUrl: url.href
      };
    },

    initMainWorldExtractor(ctx: PlayerMainWorldContext): () => void {
      if (
        typeof window === 'undefined' ||
        typeof document === 'undefined' ||
        !/^https?:$/i.test(window.location.protocol)
      ) {
        return () => {};
      }

      const restoreFullscreen = installFullscreenRedirector();
      const adapter = resolvePlayerAdapter(document, window);
      if (adapter) {
        void adapter.extractTracks(document, window).then((res) => {
          if (res.primaryCues && res.primaryCues.length > 0) {
            ctx.emitTracks(res);
          }
        });
      }

      return () => {
        restoreFullscreen();
      };
    },

    initIsolatedSession(callbacks: PlatformSessionCallbacks): () => void {
      return session.init(callbacks);
    },

    selectTrack(trackIdOrUrl: string): void {
      session.selectTrack(trackIdOrUrl);
    }
  };
}

export const playerEngineService: ServicePlugin = createPlayerEngineService();
export default playerEngineService;
