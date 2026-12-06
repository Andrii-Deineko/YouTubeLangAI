import {
  POST_MESSAGE_SOURCE_ISOLATED,
  POST_MESSAGE_SOURCE_MAIN,
  type ActiveCueSnapshot,
  type AvailableTrackOption,
  type IsolatedToMainMessage,
  type MainToIsolatedMessage,
  type PlayerCommandPayload,
  type PlayerControlAdapter,
  type PlayerMainWorldContext,
  type PlayerPlugin,
  type PlayerQualityOption
} from '@langai/contracts';
import {
  detectLanguageFromLabel,
  detectLanguageFromLabelAndCues,
  parseSubtitles
} from '@langai/subtitle-kit';
import { createCssCaptionSuppressor } from '../shared/cssSuppression';
import { findBestVideo, isVideoVisible, measureControlBarOffset } from '../shared/dom';
import {
  getNativeFetch,
  isValidCueBody,
  pickBestCaptionTrack,
  subscribeNetworkSubtitles,
  type CandidateCaptionTrack
} from '../probes/networkInterceptor';
import { subscribeSpaNavigation } from '../probes/spaNavigation';

const JW_CONTAINER_SELECTORS = [
  '#player-placeholder.jwplayer',
  '.jwplayer',
  '[id^="jwplayer"]',
  '#player-placeholder'
] as const;

const JW_SUPPRESSION_CSS = `
html body .jwplayer .jw-captions,
html body .jwplayer .jw-captions-window,
html body .jwplayer .jw-text-track-cue,
html body .jwplayer .jw-text-track-container,
.jw-captions,
.jw-captions-window,
.jw-text-track-cue,
.jw-text-track-container,
video::cue {
  display: none !important;
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}
`;

export const JW_CHROME_SUPPRESSION_STYLE_ID = 'langai-jwplayer-chrome-suppression';
const JW_CHROME_ATTR = 'data-langai-chrome';

const JW_CHROME_SELECTORS = [
  '.jw-controls',
  '.jw-controlbar',
  '.jw-controls-backdrop',
  '.jw-Controls-backdrop',
  '.jw-top',
  '.jw-display',
  '.jw-title',
  '.jw-overlays',
  '.jw-settings-menu',
  '.jw-nextup-container',
  '.jw-rightclick',
  '.jw-preview',
  '.logo-overlay'
] as const;

export const JW_CHROME_SUPPRESSION_CSS =
  `
.jwplayer[${JW_CHROME_ATTR}="integrated"]:fullscreen,
.jwplayer[${JW_CHROME_ATTR}="integrated"]:-webkit-full-screen,
#player-placeholder[${JW_CHROME_ATTR}="integrated"]:fullscreen,
#player-placeholder[${JW_CHROME_ATTR}="integrated"]:-webkit-full-screen {
  width: 100% !important;
  height: 100% !important;
  max-width: none !important;
  max-height: none !important;
  inset: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  background: #000 !important;
}
.jwplayer[${JW_CHROME_ATTR}="integrated"]:fullscreen .jw-wrapper,
.jwplayer[${JW_CHROME_ATTR}="integrated"]:-webkit-full-screen .jw-wrapper,
.jwplayer[${JW_CHROME_ATTR}="integrated"]:fullscreen .jw-media,
.jwplayer[${JW_CHROME_ATTR}="integrated"]:-webkit-full-screen .jw-media,
.jwplayer[${JW_CHROME_ATTR}="integrated"]:fullscreen video,
.jwplayer[${JW_CHROME_ATTR}="integrated"]:-webkit-full-screen video {
  width: 100% !important;
  height: 100% !important;
  max-width: 100% !important;
  max-height: 100% !important;
  object-fit: contain !important;
}
` +
  JW_CHROME_SELECTORS.map(
    (sel) =>
      `html body #player-placeholder[${JW_CHROME_ATTR}="integrated"]:not(.jw-flag-ads) ${sel}, html body .jwplayer[${JW_CHROME_ATTR}="integrated"]:not(.jw-flag-ads) ${sel}, .jwplayer[${JW_CHROME_ATTR}="integrated"]:not(.jw-flag-ads) ${sel}, [${JW_CHROME_ATTR}="integrated"]:not(.jw-flag-ads) ${sel}`
  ).join(',\n') +
  `\n{\n  display: none !important;\n  opacity: 0 !important;\n  visibility: hidden !important;\n  pointer-events: none !important;\n}\n`;

function setJwChromeStyleEnabled(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById(JW_CHROME_SUPPRESSION_STYLE_ID);
  if (enabled) {
    if (!existing) {
      const styleEl = document.createElement('style');
      styleEl.id = JW_CHROME_SUPPRESSION_STYLE_ID;
      styleEl.textContent = JW_CHROME_SUPPRESSION_CSS;
      (document.head || document.documentElement).appendChild(styleEl);
    }
  } else if (existing) {
    const stillActive = document.querySelector(`[${JW_CHROME_ATTR}="integrated"]`);
    if (!stillActive) {
      existing.remove();
    }
  }
}

function postJwCommand(payload: PlayerCommandPayload): void {
  if (typeof window === 'undefined') return;
  const msg: IsolatedToMainMessage = {
    source: POST_MESSAGE_SOURCE_ISOLATED,
    type: 'PLAYER_COMMAND',
    payload
  };
  try {
    window.postMessage(msg, '*');
  } catch {
    // Ignore postMessage errors
  }
}

const jwSuppressor = createCssCaptionSuppressor(
  'langai-jwplayer-captions-suppression',
  JW_SUPPRESSION_CSS
);

interface JwCaptionEntry {
  id?: string;
  file?: string;
  label?: string;
  language?: string;
}

interface JwPlaylistTrack {
  file?: string;
  kind?: string;
  label?: string;
  language?: string;
}

interface JwQualityLevel {
  label?: string;
  height?: number;
  width?: number;
}

interface JwInstance {
  getCaptionsList?: () => JwCaptionEntry[];
  getCurrentCaptions?: () => number;
  setCurrentCaptions?: (index: number) => void;
  on?: (event: string, cb: (...args: unknown[]) => void) => void;
  getPlaylistItem?: () => { tracks?: JwPlaylistTrack[] };
  getPlaylistIndex?: () => number;
  getPlaylist?: () => Array<{ tracks?: JwPlaylistTrack[] }>;
  getConfig?: () => { tracks?: JwPlaylistTrack[] };
  play?: (state?: boolean) => void;
  pause?: (state?: boolean) => void;
  seek?: (positionSec: number) => void;
  setVolume?: (volume0to100: number) => void;
  setMute?: (muted?: boolean) => void;
  getQualityLevels?: () => JwQualityLevel[];
  getCurrentQuality?: () => number;
  setCurrentQuality?: (index: number) => void;
}

function getJwPlayerInstances(): JwInstance[] {
  if (typeof window === 'undefined' || typeof document === 'undefined') return [];

  const win = window as unknown as Record<string, unknown>;
  const jwplayerFn = win.jwplayer as ((id?: string) => JwInstance | undefined) | undefined;
  if (typeof jwplayerFn !== 'function') return [];

  const instances: JwInstance[] = [];
  const triedIds = new Set<string>();

  const tryAddInstance = (id?: string): void => {
    const key = id ?? '__default__';
    if (triedIds.has(key)) return;
    triedIds.add(key);
    try {
      const inst = id !== undefined ? jwplayerFn(id) : jwplayerFn();
      if (inst && !instances.includes(inst)) {
        instances.push(inst);
      }
    } catch {
      // Ignore individual JWPlayer lookup failures
    }
  };

  tryAddInstance('player-placeholder');
  const jwDomEls = document.querySelectorAll<HTMLElement>('.jwplayer[id], [id^="jwplayer"]');
  for (const el of Array.from(jwDomEls)) {
    if (el.id) tryAddInstance(el.id);
  }
  tryAddInstance(undefined);

  return instances;
}

function isPlayerJsPlaceholder(el: HTMLElement): boolean {
  return el.id === 'player-placeholder' && !el.classList.contains('jwplayer') && Boolean(el.querySelector('pjsdiv'));
}

function detectJwContainer(root?: ParentNode): HTMLElement | null {
  const searchRoot: ParentNode | null =
    root ?? (typeof document !== 'undefined' ? document : null);
  if (!searchRoot) return null;

  if (typeof document !== 'undefined') {
    const fsEl = document.fullscreenElement as HTMLElement | null;
    if (
      fsEl &&
      (fsEl.classList.contains('jwplayer') || fsEl.classList.contains('jw-wrapper'))
    ) {
      return fsEl;
    }
  }

  const candidates: HTMLElement[] = [];
  for (const selector of JW_CONTAINER_SELECTORS) {
    const matches = Array.from(searchRoot.querySelectorAll<HTMLElement>(selector));
    for (const el of matches) {
      if (isPlayerJsPlaceholder(el)) continue;
      if (!candidates.includes(el)) {
        candidates.push(el);
      }
    }
  }

  for (const el of candidates) {
    const video = el.querySelector<HTMLVideoElement>('video.jw-video, video');
    if (video && isVideoVisible(video)) {
      return el;
    }
  }

  return candidates[0] ?? null;
}

function toAvailableTracks(candidates: readonly CandidateCaptionTrack[]): AvailableTrackOption[] {
  const seen = new Set<string>();
  const out: AvailableTrackOption[] = [];
  for (const c of candidates) {
    if (!c.url || seen.has(c.url)) continue;
    seen.add(c.url);
    out.push({
      label: c.label || c.language || 'Captions',
      language: c.language || detectLanguageFromLabel(c.label || c.url) || 'auto',
      url: c.url
    });
  }
  return out;
}

export const jwplayerPlugin: PlayerPlugin = {
  id: 'jwplayer',
  supportsChromeReplacement: true,

  detectContainer(root?: ParentNode): HTMLElement | null {
    return detectJwContainer(root);
  },

  canReplaceChrome(container: HTMLElement): boolean {
    return !container.classList.contains('jw-flag-ads');
  },

  suppressNativeChrome(container: HTMLElement, suppress: boolean): () => void {
    if (suppress) {
      container.setAttribute(JW_CHROME_ATTR, 'integrated');
      setJwChromeStyleEnabled(true);
      return () => {
        container.removeAttribute(JW_CHROME_ATTR);
        setJwChromeStyleEnabled(false);
      };
    }
    container.removeAttribute(JW_CHROME_ATTR);
    setJwChromeStyleEnabled(false);
    return () => {};
  },

  createControlAdapter(video: HTMLVideoElement, _container: HTMLElement): PlayerControlAdapter {
    return {
      async play(): Promise<boolean> {
        postJwCommand({ command: 'play' });
        if (video.paused) {
          try {
            await video.play();
          } catch {
            // JWPlayer API may handle play
          }
        }
        return true;
      },
      pause(): void {
        postJwCommand({ command: 'pause' });
        if (!video.paused) {
          try {
            video.pause();
          } catch {
            // Ignore pause errors
          }
        }
      },
      async togglePlay(): Promise<boolean> {
        if (video.paused || video.ended) {
          return this.play();
        }
        this.pause();
        return true;
      },
      seekTo(timeSec: number): boolean {
        if (!Number.isFinite(timeSec)) return false;
        const clamped = Math.max(0, timeSec);
        postJwCommand({ command: 'seek', value: clamped });
        try {
          video.currentTime = clamped;
        } catch {
          // Ignore seek errors
        }
        return true;
      },
      setVolume(volume0to1: number): void {
        const clamped = Math.max(0, Math.min(1, volume0to1));
        postJwCommand({ command: 'setVolume', value: clamped });
        try {
          video.volume = clamped;
          if (clamped > 0 && video.muted) {
            video.muted = false;
            postJwCommand({ command: 'setMuted', value: false });
          }
        } catch {
          // Ignore volume errors
        }
      },
      setMuted(muted: boolean): void {
        postJwCommand({ command: 'setMuted', value: muted });
        try {
          video.muted = muted;
        } catch {
          // Ignore mute errors
        }
      },
      setQuality(qualityId: string): void {
        if (!qualityId) return;
        postJwCommand({ command: 'setQuality', value: qualityId });
      },
      async toggleFullscreen(): Promise<void> {
        if (typeof document === 'undefined') return;
        const doc = document as Document & {
          webkitFullscreenElement?: Element | null;
          webkitExitFullscreen?: () => Promise<void> | void;
        };
        const target = _container as HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        };
        try {
          if (doc.fullscreenElement || doc.webkitFullscreenElement) {
            if (typeof doc.exitFullscreen === 'function') {
              await doc.exitFullscreen();
            } else if (typeof doc.webkitExitFullscreen === 'function') {
              await doc.webkitExitFullscreen();
            }
          } else if (typeof target.requestFullscreen === 'function') {
            await target.requestFullscreen();
          } else if (typeof target.webkitRequestFullscreen === 'function') {
            await target.webkitRequestFullscreen();
          }
        } catch {
          // Ignore fullscreen transition errors
        }
      }
    };
  },

  findVideo(container: HTMLElement | null, root?: ParentNode): HTMLVideoElement | null {
    const target = container ?? detectJwContainer(root);
    if (!target) return null;
    const direct = target.querySelector<HTMLVideoElement>('video.jw-video, video');
    if (direct && direct.isConnected) return direct;
    return findBestVideo(target);
  },

  isControlsHidden(container: HTMLElement): boolean {
    return container.classList.contains('jw-flag-user-inactive');
  },

  getSubtitleBottomOffset(container: HTMLElement): number {
    if (container.classList.contains('jw-flag-user-inactive')) {
      return 28;
    }
    return measureControlBarOffset(container, '.jw-controlbar', 44, 60, 16);
  },

  suppressNativeCaptions(
    _container: HTMLElement,
    suppress: boolean,
    _activeCue?: ActiveCueSnapshot
  ): () => void {
    // Never set video.textTracks[i].mode = 'hidden' on JWPlayer — keep cue rendering intact via CSS.
    jwSuppressor.setEnabled(suppress);
    if (!suppress) {
      return () => {};
    }
    return () => {
      jwSuppressor.setEnabled(false);
    };
  },

  selectTrackInPage(trackIdOrUrl: string): void {
    const target = trackIdOrUrl.trim();
    if (!target) return;

    const instances = getJwPlayerInstances();
    for (const jw of instances) {
      if (typeof jw.getCaptionsList !== 'function' || typeof jw.setCurrentCaptions !== 'function') {
        continue;
      }
      const list = jw.getCaptionsList();
      if (!Array.isArray(list)) continue;

      const lowerTarget = target.toLowerCase();
      const idx = list.findIndex((item, index) => {
        if (!item) return false;
        return (
          String(index) === target ||
          (item.id && item.id.toLowerCase() === lowerTarget) ||
          (item.file && item.file === target) ||
          (item.label && item.label.toLowerCase() === lowerTarget) ||
          (item.language && item.language.toLowerCase() === lowerTarget)
        );
      });

      if (idx !== -1) {
        try {
          jw.setCurrentCaptions(idx);
        } catch {
          // Ignore setCurrentCaptions errors
        }
      }
    }
  },

  initMainWorldProbe(ctx: PlayerMainWorldContext): () => void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return () => {};
    }

    let disposed = false;
    let navGeneration = 0;
    let lastPostedSubUrl = '';
    let hasAuthoritativeTrack = false;
    let autoEnabledJwCaptions = false;
    let pollIntervalId: number | null = null;
    let mutationTimerId: number | null = null;
    const pendingTimeouts = new Set<number>();
    const hookedInstances = new WeakSet<object>();
    const scannedTrackSrcs = new Set<string>();
    let latestAvailableTracks: AvailableTrackOption[] = [];

    const isUrPlay = /(?:^|\.)ur(?:play)?\.se$/i.test(window.location.hostname);
    const nativeFetch = getNativeFetch();

    const fetchAndEmitTrack = (
      track: CandidateCaptionTrack,
      source: 'jwplayer' | 'track',
      availableTracks: AvailableTrackOption[]
    ): void => {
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
              const cues = parseSubtitles(rawText);
              if (cues.length > 0) {
                const defaultLang = isUrPlay ? 'sv' : 'en';
                const explicitLang = track.language
                  ? detectLanguageFromLabel(track.language)
                  : '';
                const detectedLang =
                  explicitLang ||
                  detectLanguageFromLabelAndCues(
                    `${track.label ?? ''} ${resolvedUrl}`,
                    cues,
                    defaultLang
                  );
                hasAuthoritativeTrack = true;
                ctx.emitTracks({
                  primaryCues: cues,
                  primaryMeta: {
                    url: resolvedUrl,
                    label: track.label,
                    lang: detectedLang,
                    language: detectedLang,
                    source,
                    availableTracks
                  },
                  availableTracks
                });
                return;
              }
            }

            // Fallback metadata emission so isolated world can fetch via SW
            ctx.emitTracks({
              primaryMeta: {
                url: resolvedUrl,
                label: track.label,
                language: track.language,
                lang: track.language,
                source,
                availableTracks
              },
              availableTracks
            });
          })
          .catch(() => {
            if (disposed || reqGen !== navGeneration) return;
            ctx.emitTracks({
              primaryMeta: {
                url: resolvedUrl,
                label: track.label,
                language: track.language,
                lang: track.language,
                source,
                availableTracks
              },
              availableTracks
            });
          });
      } catch {
        // Ignore invalid URL
      }
    };

    const checkJwPlayerCaptions = (): void => {
      if (disposed) return;
      try {
        const instances = getJwPlayerInstances();
        if (instances.length === 0) return;

        const candidates: CandidateCaptionTrack[] = [];
        const pushTracks = (tracks?: JwPlaylistTrack[]): void => {
          if (!Array.isArray(tracks)) return;
          for (const tr of tracks) {
            if (tr?.file && typeof tr.file === 'string') {
              candidates.push({
                url: tr.file,
                label: tr.label,
                language: tr.language,
                kind: tr.kind
              });
            }
          }
        };

        for (const jw of instances) {
          if (typeof jw.on === 'function' && !hookedInstances.has(jw)) {
            hookedInstances.add(jw);
            try {
              jw.on('captionsList', () => {
                if (!disposed) checkJwPlayerCaptions();
              });
              jw.on('playlistItem', () => {
                if (disposed) return;
                navGeneration += 1;
                autoEnabledJwCaptions = false;
                lastPostedSubUrl = '';
                hasAuthoritativeTrack = false;
                latestAvailableTracks = [];
                ctx.emitTracks({ resetPrimaryCues: true });
                const timer = window.setTimeout(() => {
                  pendingTimeouts.delete(timer);
                  checkJwPlayerCaptions();
                }, 250);
                pendingTimeouts.add(timer);
              });
            } catch {
              // Ignore event hook failures
            }
          }

          if (typeof jw.getCaptionsList === 'function') {
            const list = jw.getCaptionsList();
            if (Array.isArray(list)) {
              for (const item of list) {
                if (item?.file && typeof item.file === 'string' && item.id !== 'off') {
                  candidates.push({
                    url: item.file,
                    label: item.label,
                    language: item.language
                  });
                }
              }

              // Auto-enable captions on JWPlayer (e.g. UR Play HLS/DASH) so subtitles load without manual click
              if (
                !autoEnabledJwCaptions &&
                list.length > 1 &&
                typeof jw.getCurrentCaptions === 'function' &&
                typeof jw.setCurrentCaptions === 'function'
              ) {
                const currentIdx = jw.getCurrentCaptions();
                if (currentIdx === 0) {
                  const validEntries = list
                    .map((item, idx) => ({ item, idx }))
                    .filter(({ item, idx }) => {
                      if (idx === 0) return false;
                      const id = String(item?.id ?? '').toLowerCase();
                      const lbl = String(item?.label ?? '').trim().toLowerCase();
                      return id !== 'off' && lbl !== 'off' && lbl !== 'av' && lbl !== 'none';
                    });
                  const standardEntries = validEntries.filter(({ item }) => {
                    const combined =
                      `${item?.label ?? ''} ${item?.language ?? ''} ${item?.id ?? ''}`.toLowerCase();
                    return (
                      !combined.includes('syntolk') &&
                      !combined.includes('teckenspr') &&
                      !combined.includes('description')
                    );
                  });
                  const pool = standardEntries.length > 0 ? standardEntries : validEntries;
                  if (pool.length > 0) {
                    let chosen = pool[0];
                    if (isUrPlay) {
                      const svEntry = pool.find(({ item }) => {
                        const s = `${item?.label ?? ''} ${item?.language ?? ''}`.toLowerCase();
                        return s.includes('svensk') || /\b(sv|swe|sve)(?:[-_][a-z0-9]+)?\b/.test(s);
                      });
                      if (svEntry) chosen = svEntry;
                    }
                    if (chosen) {
                      try {
                        jw.setCurrentCaptions(chosen.idx);
                        autoEnabledJwCaptions = true;
                        ctx.log(
                          'info',
                          `JWPlayer: auto-enabled captions (${chosen.item?.label || chosen.item?.language || `#${chosen.idx}`})`
                        );
                      } catch {
                        // Ignore setCurrentCaptions error
                      }
                    }
                  }
                }
              }
            }
          }

          if (typeof jw.getPlaylistItem === 'function') {
            pushTracks(jw.getPlaylistItem()?.tracks);
          }
          if (typeof jw.getPlaylist === 'function') {
            const idx = typeof jw.getPlaylistIndex === 'function' ? jw.getPlaylistIndex() : 0;
            const pl = jw.getPlaylist();
            if (Array.isArray(pl)) {
              pushTracks(pl[idx]?.tracks ?? pl[0]?.tracks);
            }
          }
          if (typeof jw.getConfig === 'function') {
            pushTracks(jw.getConfig()?.tracks);
          }
        }

        const availableTracks = toAvailableTracks(candidates);
        if (availableTracks.length > 0) {
          latestAvailableTracks = availableTracks;
        }
        const best = pickBestCaptionTrack(candidates);
        if (best) {
          fetchAndEmitTrack(best, 'jwplayer', availableTracks);
        }
      } catch {
        // Ignore JWPlayer probe errors
      }
    };

    const scanTrackElements = (): void => {
      if (disposed || hasAuthoritativeTrack) return;
      try {
        const trackEls = document.querySelectorAll<HTMLTrackElement>('video track, track');
        const candidates: CandidateCaptionTrack[] = [];
        for (const tr of Array.from(trackEls)) {
          const src = tr.src || tr.getAttribute('src') || '';
          if (!src || scannedTrackSrcs.has(src)) continue;
          candidates.push({
            url: src,
            label: tr.label || undefined,
            language: tr.srclang || undefined,
            kind: tr.kind || undefined
          });
        }
        const best = pickBestCaptionTrack(candidates);
        if (best) {
          scannedTrackSrcs.add(best.url);
          fetchAndEmitTrack(best, 'track', toAvailableTracks(candidates));
        }
      } catch {
        // Ignore track scan errors
      }
    };

    const unsubscribeNetwork = subscribeNetworkSubtitles((event) => {
      if (disposed || event.kind !== 'subtitle-text') return;
      const cues = parseSubtitles(event.rawText);
      if (cues.length === 0) return;

      const defaultLang = isUrPlay ? 'sv' : 'en';
      const detectedLang = detectLanguageFromLabelAndCues(event.url, cues, defaultLang);
      lastPostedSubUrl = event.url;
      hasAuthoritativeTrack = true;
      ctx.emitTracks({
        primaryCues: cues,
        primaryMeta: {
          url: event.url,
          lang: detectedLang,
          language: detectedLang,
          source: event.source,
          availableTracks: latestAvailableTracks.length > 0 ? latestAvailableTracks : undefined
        },
        availableTracks: latestAvailableTracks.length > 0 ? latestAvailableTracks : undefined
      });
    });

    const handleSpaNavigate = (): void => {
      if (disposed) return;
      navGeneration += 1;
      autoEnabledJwCaptions = false;
      lastPostedSubUrl = '';
      hasAuthoritativeTrack = false;
      latestAvailableTracks = [];
      scannedTrackSrcs.clear();
      checkJwPlayerCaptions();
      scanTrackElements();
    };
    const unsubscribeSpa = subscribeSpaNavigation(handleSpaNavigate);

    const handlePlay = (e: Event): void => {
      if (e.target instanceof HTMLVideoElement && !hasAuthoritativeTrack) {
        checkJwPlayerCaptions();
        scanTrackElements();
      }
    };
    document.addEventListener('play', handlePlay, true);

    const observer = new MutationObserver(() => {
      if (disposed || hasAuthoritativeTrack || mutationTimerId !== null) return;
      mutationTimerId = window.setTimeout(() => {
        mutationTimerId = null;
        if (!disposed && !hasAuthoritativeTrack) {
          checkJwPlayerCaptions();
          scanTrackElements();
        }
      }, 250);
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });

    let attempts = 0;
    pollIntervalId = window.setInterval(() => {
      attempts += 1;
      if (!disposed) {
        checkJwPlayerCaptions();
        scanTrackElements();
      }
      if (attempts >= 30 || hasAuthoritativeTrack) {
        if (pollIntervalId !== null) {
          window.clearInterval(pollIntervalId);
          pollIntervalId = null;
        }
      }
    }, 1000);

    const emitJwMetadata = (): void => {
      if (disposed) return;
      const instances = getJwPlayerInstances();
      const jw = instances[0];
      if (!jw || typeof jw.getQualityLevels !== 'function') return;
      try {
        const levels = jw.getQualityLevels();
        if (!Array.isArray(levels) || levels.length === 0) return;
        const currentIdx =
          typeof jw.getCurrentQuality === 'function' ? jw.getCurrentQuality() : -1;
        const qualities: PlayerQualityOption[] = levels.map((lvl, index) => ({
          id: String(index),
          label: lvl.label || (lvl.height ? `${lvl.height}p` : index === 0 ? 'Auto' : `#${index}`),
          ...(typeof lvl.height === 'number' && lvl.height > 0 ? { height: lvl.height } : {}),
          active: currentIdx === index
        }));
        const msg: MainToIsolatedMessage = {
          source: POST_MESSAGE_SOURCE_MAIN,
          type: 'PLAYER_METADATA',
          payload: { qualities }
        };
        window.postMessage(msg, '*');
      } catch {
        // Ignore JWPlayer quality metadata errors
      }
    };

    const handleCommandMessage = (event: MessageEvent<unknown>): void => {
      if (disposed || event.source !== window) return;
      if (typeof event.data !== 'object' || event.data === null) return;
      const msg = event.data as Partial<IsolatedToMainMessage>;
      if (msg.source !== POST_MESSAGE_SOURCE_ISOLATED || msg.type !== 'PLAYER_COMMAND' || !msg.payload) {
        return;
      }
      const jw = getJwPlayerInstances()[0];
      const { command, value } = msg.payload;
      try {
        if (jw) {
          if (command === 'play') jw.play?.(true);
          else if (command === 'pause') jw.pause?.(true);
          else if (command === 'seek' && typeof value === 'number') jw.seek?.(value);
          else if (command === 'setVolume' && typeof value === 'number') {
            jw.setVolume?.(Math.round(Math.max(0, Math.min(1, value)) * 100));
          } else if (command === 'setMuted') {
            jw.setMute?.(Boolean(value));
          } else if (command === 'setQuality' && typeof value === 'string') {
            const idx = Number.parseInt(value, 10);
            if (Number.isFinite(idx) && idx >= 0) {
              jw.setCurrentQuality?.(idx);
              window.setTimeout(() => emitJwMetadata(), 80);
            }
          }
        }
        if (command === 'requestMetadata') {
          emitJwMetadata();
        }
      } catch {
        // Ignore JWPlayer API command errors
      }
    };
    window.addEventListener('message', handleCommandMessage);

    checkJwPlayerCaptions();
    scanTrackElements();
    emitJwMetadata();

    return () => {
      disposed = true;
      window.removeEventListener('message', handleCommandMessage);
      unsubscribeNetwork();
      unsubscribeSpa();
      document.removeEventListener('play', handlePlay, true);
      observer.disconnect();
      if (pollIntervalId !== null) {
        window.clearInterval(pollIntervalId);
        pollIntervalId = null;
      }
      if (mutationTimerId !== null) {
        window.clearTimeout(mutationTimerId);
        mutationTimerId = null;
      }
      pendingTimeouts.forEach((id) => window.clearTimeout(id));
      pendingTimeouts.clear();
    };
  }
};
