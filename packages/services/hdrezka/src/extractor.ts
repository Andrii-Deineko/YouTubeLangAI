import type { PlayerMainWorldContext } from '@langai/contracts';
import { getNativeFetch, isValidCueBody, subscribeSpaNavigation } from '@langai/players';
import {
  detectLanguageFromLabelAndCues,
  parseSubtitles
} from '@langai/subtitle-kit';
import {
  HDREZKA_ALL_DOMAINS,
  isCurrentWindowAllowed
} from './domainUtils';

const PLAYER_CONTAINER_SELECTOR =
  '#oframecdnplayer, #cdnplayer, #player-placeholder, .jwplayer, .plyr, .video-js';

interface CandidateCaptionTrack {
  url: string;
  label?: string;
  language?: string;
}

function extractMediaTitle(): string {
  if (typeof document === 'undefined') return '';
  const el = document.querySelector('.b-post__title, .b-content__main .name, h1');
  if (el?.textContent?.trim()) {
    return el.textContent.trim();
  }
  if (document.title) {
    return document.title
      .replace(/(\s*[-|–—]\s*(HDRezka|Rezka|Watch Online|Смотреть онлайн).*)$/i, '')
      .trim();
  }
  return '';
}

/**
 * Installs HDRezka-specific MAIN-world hooks:
 * - redirects `video.requestFullscreen` to the player container so the HUD stays visible in fullscreen;
 * - probes `<track>` elements and Performance resource entries as a lightweight fallback.
 *
 * Network (`fetch`/`XHR` for `/ajax/get_cdn_series/` and `.vtt`/`.srt`), `CDNPlayerInfo`,
 * inline PlayerJS script scanning, and DOM/polling probes are handled once by
 * `playerjsPlugin.initMainWorldProbe` to avoid duplicate patching and polling.
 *
 * Immediately returns a no-op teardown if the current host and `ancestorOrigins` are not allowed.
 */
export function initHdrezkaMainWorldExtractor(ctx: PlayerMainWorldContext): () => void {
  if (!isCurrentWindowAllowed(HDREZKA_ALL_DOMAINS)) {
    return () => {};
  }

  let disposed = false;
  let navGeneration = 0;
  let lastPostedSubUrl = '';
  let perfBaselineTime = 0;
  const scannedTrackSrcs = new Set<string>();

  const nativeFetch = getNativeFetch();

  // Redirect video.requestFullscreen to the player container so HUD stays visible in fullscreen
  let restoreFullscreen = (): void => {};
  if (typeof Element !== 'undefined') {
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
          const container = this.closest<HTMLElement>(PLAYER_CONTAINER_SELECTOR);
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
          const container = this.closest<HTMLElement>(PLAYER_CONTAINER_SELECTOR);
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

    restoreFullscreen = (): void => {
      if (patchedRequestFullscreen && Element.prototype.requestFullscreen === patchedRequestFullscreen) {
        Element.prototype.requestFullscreen = origRequestFullscreen;
      }
      if (patchedWebkitFullscreen && elemProto.webkitRequestFullscreen === patchedWebkitFullscreen) {
        elemProto.webkitRequestFullscreen = origWebkitFullscreen;
      }
    };
  }

  const emitRawSubtitleText = (
    rawText: string,
    url: string,
    source: 'script' | 'track',
    trackMeta?: CandidateCaptionTrack
  ): void => {
    if (disposed || !isValidCueBody(rawText)) return;
    const cues = parseSubtitles(rawText);
    if (cues.length === 0) return;

    const detectedLang = detectLanguageFromLabelAndCues(
      `${trackMeta?.language ?? ''} ${trackMeta?.label ?? ''} ${url}`,
      cues,
      'en'
    );
    lastPostedSubUrl = url;
    ctx.emitTracks({
      primaryCues: cues,
      primaryMeta: {
        url,
        label: trackMeta?.label,
        lang: detectedLang,
        language: detectedLang,
        source,
        title: extractMediaTitle() || undefined
      }
    });
  };

  const fetchAndPostTrack = (
    track: CandidateCaptionTrack,
    source: 'script' | 'track'
  ): void => {
    if (disposed) return;
    try {
      const resolvedUrl = new URL(track.url, window.location.href).href;
      if (resolvedUrl === lastPostedSubUrl) return;
      lastPostedSubUrl = resolvedUrl;
      const reqGen = navGeneration;

      nativeFetch(resolvedUrl)
        .then((res) => (res.ok ? res.text() : ''))
        .then((rawText) => {
          if (disposed || reqGen !== navGeneration) return;
          if (isValidCueBody(rawText)) {
            emitRawSubtitleText(rawText, resolvedUrl, source, track);
          } else {
            ctx.emitTracks({
              primaryMeta: {
                url: resolvedUrl,
                label: track.label,
                lang: track.language,
                language: track.language,
                source,
                title: extractMediaTitle() || undefined
              }
            });
          }
        })
        .catch(() => {
          if (disposed || reqGen !== navGeneration) return;
          ctx.emitTracks({
            primaryMeta: {
              url: resolvedUrl,
              label: track.label,
              lang: track.language,
              language: track.language,
              source,
              title: extractMediaTitle() || undefined
            }
          });
        });
    } catch {
      // Ignore invalid URL
    }
  };

  const scanTrackElements = (): void => {
    if (disposed || typeof document === 'undefined') return;
    try {
      const trackEls = document.querySelectorAll<HTMLTrackElement>('video track, track');
      for (const tr of Array.from(trackEls)) {
        const src = tr.src || tr.getAttribute('src') || '';
        if (!src || scannedTrackSrcs.has(src)) continue;
        if (
          !src.includes('.vtt') &&
          !src.includes('.srt') &&
          !src.includes('subtitles')
        ) {
          continue;
        }
        scannedTrackSrcs.add(src);
        fetchAndPostTrack(
          {
            url: src,
            label: tr.label || undefined,
            language: tr.srclang || undefined
          },
          'track'
        );
        break;
      }
    } catch {
      // Ignore track scan errors
    }
  };

  const scanPerformanceResources = (): void => {
    if (disposed || lastPostedSubUrl) return;
    try {
      if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') {
        return;
      }
      const entries = performance.getEntriesByType('resource');
      for (let i = entries.length - 1; i >= 0; i--) {
        const entry = entries[i];
        if (
          perfBaselineTime > 0 &&
          typeof entry?.startTime === 'number' &&
          entry.startTime < perfBaselineTime
        ) {
          continue;
        }
        const name = entry?.name;
        if (!name || typeof name !== 'string') continue;
        const lower = name.toLowerCase();
        if (lower.includes('.vtt') || lower.includes('.srt')) {
          fetchAndPostTrack({ url: name }, 'script');
          break;
        }
      }
    } catch {
      // Ignore performance API errors
    }
  };

  const runFallbackProbes = (): void => {
    if (disposed) return;
    scanTrackElements();
    scanPerformanceResources();
  };

  const unsubscribeSpa = subscribeSpaNavigation(() => {
    if (disposed) return;
    navGeneration += 1;
    perfBaselineTime = typeof performance !== 'undefined' ? performance.now() : 0;
    lastPostedSubUrl = '';
    scannedTrackSrcs.clear();
    runFallbackProbes();
  });

  const handlePlay = (e: Event): void => {
    if (disposed) return;
    if (e.target instanceof HTMLVideoElement) {
      runFallbackProbes();
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('play', handlePlay, true);
  }

  runFallbackProbes();

  return () => {
    disposed = true;
    restoreFullscreen();
    unsubscribeSpa();
    if (typeof document !== 'undefined') {
      document.removeEventListener('play', handlePlay, true);
    }
  };
}
