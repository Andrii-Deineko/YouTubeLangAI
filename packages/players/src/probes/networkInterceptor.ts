import {
  convertSubtitleLnsToPlayerJs,
  detectLanguageFromLabel,
  isAllowedSubtitleTrackMeta,
  isNonSubtitleUrl,
  isNonSubtitleVttContent,
  isSameBaseLang,
  normalizeLanguageCode,
  unescapeString
} from '@langai/subtitle-kit';

export interface CandidateCaptionTrack {
  url: string;
  label?: string;
  language?: string;
  kind?: string;
  active?: boolean;
  isDefault?: boolean;
}

interface CaptionTrackSelectionOptions {
  activeUrl?: string | null;
  preferredLang?: string | null;
}

type NetworkSubtitleEvent =
  | {
      kind: 'subtitle-text';
      source: 'fetch' | 'xhr';
      url: string;
      rawText: string;
    }
  | {
      kind: 'cdn-series-json';
      url: string;
      playerJsString: string;
    };

type NetworkListener = (event: NetworkSubtitleEvent) => void;

const NETWORK_HUB_KEY = '__LANGAI_NETWORK_INTERCEPTOR_HUB__';

interface NetworkInterceptorHub {
  listeners: Set<NetworkListener>;
  originalFetch: typeof window.fetch;
  cleanup: () => void;
}

function getWindowRecord(): Record<string, unknown> | null {
  return typeof window !== 'undefined'
    ? (window as unknown as Record<string, unknown>)
    : null;
}

function getExistingHub(): NetworkInterceptorHub | null {
  const rec = getWindowRecord();
  if (!rec) return null;
  const hub = rec[NETWORK_HUB_KEY];
  if (
    hub &&
    typeof hub === 'object' &&
    'listeners' in hub &&
    'originalFetch' in hub &&
    'cleanup' in hub
  ) {
    return hub as NetworkInterceptorHub;
  }
  return null;
}

const localListeners = new Set<NetworkListener>();
let localInstalledCleanup: (() => void) | null = null;
let capturedOriginalFetch: typeof window.fetch | null = null;

/**
 * Returns true if the network interceptor hooks are currently installed on this window.
 */
export function isNetworkInterceptorInstalled(): boolean {
  return Boolean(getExistingHub() || localInstalledCleanup);
}

/**
 * Returns the original unpatched fetch function when available.
 */
export function getNativeFetch(): typeof window.fetch {
  const hub = getExistingHub();
  if (hub?.originalFetch) {
    return hub.originalFetch;
  }
  if (capturedOriginalFetch) {
    return capturedOriginalFetch;
  }
  return window.fetch.bind(window);
}

/**
 * Checks whether a URL looks like a subtitle track request rather than media/assets or preview sprites.
 */
export function isSubtitleCandidateUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  if (isNonSubtitleUrl(rawUrl)) return false;
  const lowerUrl = rawUrl.toLowerCase();
  if (
    /\.(m3u8|mpd|mp4|m4s|ts|aac|mp3|webm|jpg|jpeg|png|webp|avif|gif|svg|woff2?|bif)(\?|$)/i.test(
      lowerUrl
    )
  ) {
    return false;
  }
  return (
    lowerUrl.includes('.vtt') ||
    lowerUrl.includes('.srt') ||
    lowerUrl.includes('format=vtt') ||
    lowerUrl.includes('format=webvtt') ||
    lowerUrl.includes('undertexter.ur.se') ||
    lowerUrl.includes('subtitles') ||
    lowerUrl.includes('caption')
  );
}

/**
 * Checks whether a fetched text payload contains valid WebVTT/SRT subtitle cues
 * (excluding thumbnail/sprite WebVTT tracks).
 */
export function isValidCueBody(rawText: string): boolean {
  if (!rawText) return false;
  const clean = rawText.replace(/^\uFEFF/, '').trimStart();
  if (!clean.includes('-->') && !clean.startsWith('WEBVTT')) return false;
  return !isNonSubtitleVttContent(clean);
}

/**
 * Checks whether a caption track represents audio descriptions or sign language.
 */
function isAccessibilityDescriptionTrack(track: CandidateCaptionTrack): boolean {
  const combined =
    `${track.label ?? ''} ${track.language ?? ''} ${track.kind ?? ''} ${track.url}`.toLowerCase();
  return (
    combined.includes('syntolk') ||
    combined.includes('teckenspr') ||
    combined.includes('audio description') ||
    combined.includes('descriptions')
  );
}

function normalizeTrackUrlForCompare(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const base =
      typeof window !== 'undefined' && window.location?.href
        ? window.location.href
        : 'https://example.invalid/';
    const parsed = new URL(trimmed, base);
    parsed.hash = '';
    return parsed.href;
  } catch {
    return trimmed;
  }
}

/**
 * Checks whether two subtitle track URLs refer to the same track resource
 * (exact normalized URL match or matching origin + pathname when signed query tokens rotate).
 */
export function urlsMatchCaptionTrack(urlA: string | null | undefined, urlB: string | null | undefined): boolean {
  if (!urlA || !urlB) return false;
  const normA = normalizeTrackUrlForCompare(urlA);
  const normB = normalizeTrackUrlForCompare(urlB);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  try {
    const base =
      typeof window !== 'undefined' && window.location?.href
        ? window.location.href
        : 'https://example.invalid/';
    const parsedA = new URL(normA, base);
    const parsedB = new URL(normB, base);
    if (
      parsedA.origin === parsedB.origin &&
      parsedA.pathname === parsedB.pathname &&
      parsedA.pathname.length > 1 &&
      !parsedA.pathname.endsWith('/')
    ) {
      return true;
    }
  } catch {
    // Ignore URL parse errors
  }

  return false;
}

/**
 * Checks whether a caption track matches a target language code or label (e.g. 'en', 'eng', 'English').
 */
export function matchesLanguagePreference(
  track: { label?: string; language?: string; url?: string },
  preferredLang: string | null | undefined
): boolean {
  if (!preferredLang) return false;
  const trimmedPref = preferredLang.trim();
  if (!trimmedPref || trimmedPref.toLowerCase() === 'auto') return false;

  const targetCode =
    detectLanguageFromLabel(trimmedPref) || normalizeLanguageCode(trimmedPref);
  if (!targetCode || targetCode === 'auto') return false;

  const candidates = [track.language, track.label, track.url];
  for (const field of candidates) {
    if (!field || !field.trim()) continue;
    const detected = detectLanguageFromLabel(field);
    if (detected && isSameBaseLang(detected, targetCode)) {
      return true;
    }
    const normalized = normalizeLanguageCode(field);
    if (
      normalized &&
      normalized.length <= 5 &&
      /^[a-z]{2,3}(?:-[a-z0-9]+)?$/.test(normalized) &&
      isSameBaseLang(normalized, targetCode)
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Selects the best subtitle track from candidate caption entries.
 * Priority:
 * 1. Currently active track in player (`options.activeUrl` or `track.active`)
 * 2. User's preferred source language (`options.preferredLang`)
 * 3. Track explicitly marked default (`track.isDefault`)
 * 4. Page language heuristic (e.g. Swedish on `.se` / `lang="sv"`, else English when available)
 * 5. First standard track fallback
 */
export function pickBestCaptionTrack(
  tracks: readonly CandidateCaptionTrack[],
  options: CaptionTrackSelectionOptions = {}
): CandidateCaptionTrack | null {
  const valid = tracks.filter((t) => {
    if (!t.url || typeof t.url !== 'string') return false;
    if (isNonSubtitleUrl(t.url)) return false;
    const lbl = (t.label ?? '').trim().toLowerCase();
    if (lbl === 'off' || lbl === 'av' || lbl === 'none') return false;
    if (
      !isAllowedSubtitleTrackMeta(
        { kind: t.kind, label: t.label },
        { allowEmptyKind: true, allowTextKind: true }
      )
    ) {
      return false;
    }
    return (
      t.url.includes('.vtt') ||
      t.url.includes('.srt') ||
      t.url.includes('undertexter') ||
      t.url.includes('subtitles') ||
      Boolean(t.active)
    );
  });

  if (valid.length === 0) return null;

  // 1. Respect the player's currently active track above all else
  if (options.activeUrl) {
    const activeByUrl = valid.find((t) => urlsMatchCaptionTrack(t.url, options.activeUrl));
    if (activeByUrl) return activeByUrl;
  }
  const activeFlagged = valid.find((t) => t.active);
  if (activeFlagged) return activeFlagged;

  const standardTracks = valid.filter((t) => !isAccessibilityDescriptionTrack(t));
  const pool = standardTracks.length > 0 ? standardTracks : valid;

  // 2. User's configured source language (e.g. 'en', 'eng', 'English')
  if (options.preferredLang && options.preferredLang.toLowerCase() !== 'auto') {
    const byUserPref = pool.find((t) => matchesLanguagePreference(t, options.preferredLang));
    if (byUserPref) return byUserPref;
  }

  // 3. Explicit default track in playlist / <track default>
  const explicitDefault = pool.find((t) => t.isDefault);
  if (explicitDefault) return explicitDefault;

  // 4. Page language heuristic (Swedish on .se / lang="sv", otherwise English if present)
  const pageLang =
    typeof document !== 'undefined'
      ? (document.documentElement?.lang || '').trim().toLowerCase().split(/[-_]/)[0]
      : '';
  const prefersSwedish =
    pageLang === 'sv' ||
    (typeof window !== 'undefined' && /\.se$/i.test(window.location.hostname));
  if (prefersSwedish) {
    const svTrack = pool.find((t) => matchesLanguagePreference(t, 'sv'));
    if (svTrack) return svTrack;
  }

  if (pool.length > 1) {
    const enTrack = pool.find((t) => matchesLanguagePreference(t, 'en'));
    if (enTrack) return enTrack;
  }

  return pool[0] ?? null;
}

/**
 * Extracts a PlayerJS subtitle manifest string from `subtitle` and `subtitle_lns` fields.
 */
export function extractSubtitleStringFromObject(obj: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof obj.subtitle === 'string' && obj.subtitle.trim()) {
    parts.push(unescapeString(obj.subtitle.trim()));
  }
  if (obj.subtitle_lns && typeof obj.subtitle_lns === 'object') {
    const converted = convertSubtitleLnsToPlayerJs(obj.subtitle_lns);
    if (converted) {
      parts.push(converted);
    }
  }
  return parts.filter(Boolean).join(',');
}

function notifyListeners(event: NetworkSubtitleEvent): void {
  const hub = getExistingHub();
  const activeSet = hub ? hub.listeners : localListeners;
  activeSet.forEach((listener) => {
    try {
      listener(event);
    } catch {
      // Ignore individual subscriber errors
    }
  });
}

function decodeXhrBody(xhr: XMLHttpRequest): Promise<string> | string {
  try {
    if (!xhr.responseType || xhr.responseType === 'text') {
      return xhr.responseText || '';
    }
    if (xhr.responseType === 'arraybuffer' && xhr.response instanceof ArrayBuffer) {
      return new TextDecoder('utf-8').decode(xhr.response);
    }
    if (xhr.responseType === 'blob' && xhr.response instanceof Blob) {
      return xhr.response.text();
    }
    if (typeof xhr.response === 'string') {
      return xhr.response;
    }
  } catch {
    // Ignore read errors
  }
  return '';
}

function installNetworkHooks(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const rawOriginalFetch = window.fetch;
  const originalFetch = rawOriginalFetch.bind(window);
  capturedOriginalFetch = originalFetch;

  const patchedFetch: typeof window.fetch = async function (...args) {
    const response = await originalFetch(...args);

    try {
      const requestUrl =
        typeof args[0] === 'string'
          ? args[0]
          : args[0] instanceof Request
            ? args[0].url
            : args[0] instanceof URL
              ? args[0].href
              : '';

      const lowerUrl = requestUrl.toLowerCase();
      const isSubtitleUrl = isSubtitleCandidateUrl(requestUrl);
      const isRezkaCdnSeries = lowerUrl.includes('/ajax/get_cdn_series/');

      if (isSubtitleUrl) {
        const clone = response.clone();
        const contentType = (clone.headers.get('content-type') || '').toLowerCase();
        const isBinaryMedia =
          contentType.includes('video/') ||
          contentType.includes('audio/') ||
          contentType.includes('image/') ||
          contentType.includes('mp2t');

        if (!isBinaryMedia) {
          clone
            .text()
            .then((rawText) => {
              if (isValidCueBody(rawText)) {
                notifyListeners({
                  kind: 'subtitle-text',
                  source: 'fetch',
                  url: requestUrl,
                  rawText
                });
              }
            })
            .catch(() => {});
        }
      } else if (isRezkaCdnSeries) {
        const clone = response.clone();
        clone
          .json()
          .then((json: unknown) => {
            if (json && typeof json === 'object') {
              const extracted = extractSubtitleStringFromObject(json as Record<string, unknown>);
              notifyListeners({
                kind: 'cdn-series-json',
                url: requestUrl,
                playerJsString: extracted || ''
              });
            }
          })
          .catch(() => {});
      }
    } catch {
      // Ignore fetch inspection errors
    }

    return response;
  };

  window.fetch = patchedFetch;

  const hasXhr = typeof XMLHttpRequest !== 'undefined';
  const originalXhrOpen = hasXhr ? XMLHttpRequest.prototype.open : null;
  const originalXhrSend = hasXhr ? XMLHttpRequest.prototype.send : null;
  const xhrUrls = new WeakMap<XMLHttpRequest, string>();

  const patchedXhrOpen = function (
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null
  ): void {
    xhrUrls.set(this, typeof url === 'string' ? url : url.href);
    originalXhrOpen?.call(
      this,
      method,
      url,
      async ?? true,
      username ?? null,
      password ?? null
    );
  };

  const patchedXhrSend = function (
    this: XMLHttpRequest,
    body?: Document | XMLHttpRequestBodyInit | null
  ): void {
    this.addEventListener('load', () => {
      try {
        if (this.status < 200 || this.status >= 300) return;
        const url = xhrUrls.get(this) || '';
        const lowerUrl = url.toLowerCase();
        const isSubtitleUrl = isSubtitleCandidateUrl(url);
        const isRezkaCdnSeries = lowerUrl.includes('/ajax/get_cdn_series/');

        if (isSubtitleUrl) {
          const decoded = decodeXhrBody(this);
          const handleRaw = (rawText: string): void => {
            if (isValidCueBody(rawText)) {
              notifyListeners({
                kind: 'subtitle-text',
                source: 'xhr',
                url,
                rawText
              });
            }
          };
          if (typeof decoded === 'string') {
            handleRaw(decoded);
          } else {
            void decoded.then(handleRaw).catch(() => {});
          }
        } else if (isRezkaCdnSeries) {
          const decoded = decodeXhrBody(this);
          if (typeof decoded === 'string' && decoded) {
            try {
              const json = JSON.parse(decoded) as Record<string, unknown>;
              const extracted = extractSubtitleStringFromObject(json);
              notifyListeners({
                kind: 'cdn-series-json',
                url,
                playerJsString: extracted || ''
              });
            } catch {
              // Ignore non-JSON payloads
            }
          }
        }
      } catch {
        // Ignore XHR inspection errors
      }
    });

    originalXhrSend?.call(this, body);
  };

  if (hasXhr && originalXhrOpen && originalXhrSend) {
    XMLHttpRequest.prototype.open = patchedXhrOpen as typeof XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.send = patchedXhrSend;
  }

  return () => {
    if (window.fetch === patchedFetch) {
      window.fetch = rawOriginalFetch;
    }
    capturedOriginalFetch = null;
    if (hasXhr && originalXhrOpen && originalXhrSend) {
      if (XMLHttpRequest.prototype.open === patchedXhrOpen) {
        XMLHttpRequest.prototype.open = originalXhrOpen;
      }
      if (XMLHttpRequest.prototype.send === patchedXhrSend) {
        XMLHttpRequest.prototype.send = originalXhrSend;
      }
    }
  };
}

/**
 * Subscribes a main-world probe to ref-counted fetch/XHR subtitle interceptions.
 * Uses a window-level singleton hub so fetch/XHR are never double-wrapped even
 * across multiple MAIN-world bundles or repeated script injections.
 */
export function subscribeNetworkSubtitles(listener: NetworkListener): () => void {
  const winRec = getWindowRecord();
  if (winRec) {
    let hub = getExistingHub();
    if (!hub) {
      const listeners = new Set<NetworkListener>();
      const cleanup = installNetworkHooks();
      hub = {
        listeners,
        originalFetch: capturedOriginalFetch ?? window.fetch.bind(window),
        cleanup: () => {
          cleanup();
          if (winRec[NETWORK_HUB_KEY] === hub) {
            delete winRec[NETWORK_HUB_KEY];
          }
        }
      };
      winRec[NETWORK_HUB_KEY] = hub;
    }

    hub.listeners.add(listener);
    const activeHub = hub;

    return () => {
      activeHub.listeners.delete(listener);
      if (activeHub.listeners.size === 0) {
        activeHub.cleanup();
      }
    };
  }

  localListeners.add(listener);
  if (!localInstalledCleanup) {
    localInstalledCleanup = installNetworkHooks();
  }

  return () => {
    localListeners.delete(listener);
    if (localListeners.size === 0 && localInstalledCleanup) {
      localInstalledCleanup();
      localInstalledCleanup = null;
    }
  };
}
