import {
  POST_MESSAGE_SOURCE_ISOLATED,
  type ActiveCueSnapshot,
  type AvailableTrackOption,
  type PlayerMainWorldContext,
  type PlayerPlugin
} from '@langai/contracts';
import {
  detectLanguageFromLabel,
  detectLanguageFromLabelAndCues,
  isAllowedSubtitleTrackMeta,
  isNonSubtitleUrl,
  isNonSubtitleVttContent,
  isSameBaseLang,
  parseSubtitles
} from '@langai/subtitle-kit';
import { createCssCaptionSuppressor } from '../shared/cssSuppression';
import { findBestVideo, isVideoVisible, measureControlBarOffset } from '../shared/dom';
import {
  getNativeFetch,
  isValidCueBody,
  matchesLanguagePreference,
  pickBestCaptionTrack,
  subscribeNetworkSubtitles,
  urlsMatchCaptionTrack,
  type CandidateCaptionTrack
} from '../probes/networkInterceptor';
import { subscribeSpaNavigation } from '../probes/spaNavigation';

const JW_CONTAINER_SELECTORS = [
  '#player-placeholder.jwplayer',
  '#player-placeholder',
  '.jwplayer',
  '[id^="jwplayer"]'
] as const;

const JW_SUPPRESSION_CSS = `
.jw-captions,
.jw-captions-window,
.jw-text-track-cue,
.jw-text-track-container,
video::cue {
  opacity: 0 !important;
  pointer-events: none !important;
}
`;

const jwSuppressor = createCssCaptionSuppressor(
  'langai-jwplayer-captions-suppression',
  JW_SUPPRESSION_CSS
);

interface JwCaptionEntry {
  id?: string;
  file?: string;
  label?: string;
  language?: string;
  default?: boolean;
}

interface JwPlaylistTrack {
  file?: string;
  kind?: string;
  label?: string;
  language?: string;
  default?: boolean;
}

interface JwInstance {
  getContainer?: () => HTMLElement | null;
  getCaptionsList?: () => JwCaptionEntry[];
  getCurrentCaptions?: () => number;
  setCurrentCaptions?: (index: number) => void;
  on?: (event: string, cb: (...args: unknown[]) => void) => void;
  off?: (event: string, cb: (...args: unknown[]) => void) => void;
  getPlaylistItem?: () => { tracks?: JwPlaylistTrack[] };
  getPlaylistIndex?: () => number;
  getPlaylist?: () => Array<{ tracks?: JwPlaylistTrack[] }>;
  getConfig?: () => { tracks?: JwPlaylistTrack[] };
}

interface ResolvedJwActiveCaption {
  isOff: boolean;
  index: number;
  url: string | null;
  label?: string;
  language?: string;
}

function isJwOffEntry(item: JwCaptionEntry | undefined): boolean {
  if (!item) return true;
  const id = String(item.id ?? '').trim().toLowerCase();
  const lbl = String(item.label ?? '').trim().toLowerCase();
  return id === 'off' || lbl === 'off' || lbl === 'av' || lbl === 'none';
}

function isCaptionPlaylistTrack(tr: JwPlaylistTrack | undefined): tr is JwPlaylistTrack {
  if (!tr || typeof tr.file !== 'string' || !tr.file.trim()) return false;
  if (isNonSubtitleUrl(tr.file)) return false;
  return isAllowedSubtitleTrackMeta(
    { kind: tr.kind, label: tr.label },
    { allowEmptyKind: true, allowTextKind: true }
  );
}

function resolveJwActiveCaption(
  jw: JwInstance,
  playlistTracks: readonly JwPlaylistTrack[],
  explicitIndex?: number
): ResolvedJwActiveCaption | null {
  if (typeof jw.getCaptionsList !== 'function') return null;
  const list = jw.getCaptionsList();
  if (!Array.isArray(list) || list.length === 0) return null;

  const currentIdx =
    typeof explicitIndex === 'number'
      ? explicitIndex
      : typeof jw.getCurrentCaptions === 'function'
        ? jw.getCurrentCaptions()
        : -1;

  if (typeof currentIdx !== 'number' || currentIdx < 0 || currentIdx >= list.length) {
    return null;
  }

  const activeItem = list[currentIdx];
  if (!activeItem || isJwOffEntry(activeItem)) {
    return { isOff: true, index: currentIdx, url: null };
  }

  let resolvedUrl: string | null =
    typeof activeItem.file === 'string' && activeItem.file.trim() ? activeItem.file.trim() : null;

  if (!resolvedUrl && playlistTracks.length > 0) {
    const captionTracks = playlistTracks.filter(isCaptionPlaylistTrack);
    const activeLabel = (activeItem.label ?? '').trim().toLowerCase();
    const activeLang = (activeItem.language ?? '').trim().toLowerCase();

    const byLabel = activeLabel
      ? captionTracks.find((tr) => (tr.label ?? '').trim().toLowerCase() === activeLabel)
      : undefined;
    const byLang =
      !byLabel && activeLang
        ? captionTracks.find((tr) => (tr.language ?? '').trim().toLowerCase() === activeLang)
        : undefined;
    const hasLeadingOff = isJwOffEntry(list[0]);
    const trackPos = hasLeadingOff ? currentIdx - 1 : currentIdx;
    const byIndex =
      !byLabel && !byLang && trackPos >= 0 && trackPos < captionTracks.length
        ? captionTracks[trackPos]
        : undefined;

    const matched = byLabel ?? byLang ?? byIndex;
    if (matched?.file) {
      resolvedUrl = matched.file.trim();
    }
  }

  return {
    isOff: false,
    index: currentIdx,
    url: resolvedUrl,
    label: activeItem.label,
    language: activeItem.language
  };
}

function findShowingDomTrackUrl(): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const trackEls = Array.from(document.querySelectorAll<HTMLTrackElement>('video track, track'));
    for (const tr of trackEls) {
      if (tr.track?.mode === 'showing') {
        const kind = (tr.kind || tr.getAttribute('kind') || '').trim().toLowerCase();
        if (
          !isAllowedSubtitleTrackMeta(
            { kind, label: tr.label, id: tr.id },
            { allowEmptyKind: true }
          )
        ) {
          continue;
        }
        const src = tr.src || tr.getAttribute('src') || '';
        if (src && !isNonSubtitleUrl(src)) return src;
      }
    }
  } catch {
    // Ignore DOM track inspection errors
  }
  return null;
}

function readPreferredSourceLang(cachedPref: string): string {
  if (cachedPref && cachedPref !== 'auto') return cachedPref;
  if (typeof document !== 'undefined') {
    const fromDom = document.documentElement?.dataset?.langaiSourceLang?.trim();
    if (fromDom && fromDom !== 'auto') return fromDom;
  }
  return '';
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

  if (candidates.length === 0) {
    for (const inst of getJwPlayerInstances()) {
      try {
        const container = inst.getContainer?.();
        if (
          container &&
          container.isConnected !== false &&
          !isPlayerJsPlaceholder(container) &&
          !candidates.includes(container)
        ) {
          candidates.push(container);
        }
      } catch {
        // Ignore getContainer errors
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

function toAvailableTracks(
  candidates: readonly CandidateCaptionTrack[],
  activeUrl?: string | null
): AvailableTrackOption[] {
  const seen = new Set<string>();
  const out: AvailableTrackOption[] = [];
  for (const c of candidates) {
    if (!c.url || seen.has(c.url)) continue;
    seen.add(c.url);
    out.push({
      label: c.label || c.language || 'Captions',
      language: c.language || detectLanguageFromLabel(c.label || c.url) || 'auto',
      url: c.url,
      active: Boolean(c.active || (activeUrl && urlsMatchCaptionTrack(c.url, activeUrl)))
    });
  }
  return out;
}

export const jwplayerPlugin: PlayerPlugin = {
  id: 'jwplayer',
  displayName: 'JW Player',

  detectContainer(root?: ParentNode): HTMLElement | null {
    return detectJwContainer(root);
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
    let preferredSourceLang = '';
    let activeJwCaption: ResolvedJwActiveCaption | null = null;
    let pollIntervalId: number | null = null;
    let mutationTimerId: number | null = null;
    const pendingTimeouts = new Set<number>();
    const hookedInstances = new WeakSet<object>();
    let latestAvailableTracks: AvailableTrackOption[] = [];

    const pageLang =
      typeof document !== 'undefined'
        ? (document.documentElement?.lang || '').trim().toLowerCase().split(/[-_]/)[0]
        : '';
    const prefersSwedish =
      pageLang === 'sv' || /\.se$/i.test(window.location.hostname);
    const nativeFetch = getNativeFetch();

    const fetchAndEmitTrack = (
      track: CandidateCaptionTrack,
      source: 'jwplayer' | 'track',
      availableTracks: AvailableTrackOption[],
      forceReset = false
    ): void => {
      try {
        const resolvedUrl = new URL(track.url, window.location.href).href;
        if (isNonSubtitleUrl(resolvedUrl)) return;
        if (!forceReset && resolvedUrl === lastPostedSubUrl) return;
        lastPostedSubUrl = resolvedUrl;
        const reqGen = navGeneration;
        const markedAvailable = availableTracks.map((item) => ({
          ...item,
          active: urlsMatchCaptionTrack(item.url, resolvedUrl)
        }));

        nativeFetch(resolvedUrl)
          .then((res) => (res.ok ? res.text() : ''))
          .then((rawText) => {
            if (disposed || reqGen !== navGeneration) return;
            if (rawText && isNonSubtitleVttContent(rawText)) {
              return;
            }
            if (isValidCueBody(rawText)) {
              const cues = parseSubtitles(rawText);
              if (cues.length > 0) {
                const defaultLang = prefersSwedish ? 'sv' : 'en';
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
                    availableTracks: markedAvailable
                  },
                  availableTracks: markedAvailable,
                  ...(forceReset ? { resetPrimaryCues: true } : {})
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
                availableTracks: markedAvailable
              },
              availableTracks: markedAvailable,
              ...(forceReset ? { resetPrimaryCues: true } : {})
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
                availableTracks: markedAvailable
              },
              availableTracks: markedAvailable,
              ...(forceReset ? { resetPrimaryCues: true } : {})
            });
          });
      } catch {
        // Ignore invalid URL
      }
    };

    const checkJwPlayerCaptions = (forceSwitch = false, explicitActiveIdx?: number): void => {
      if (disposed) return;
      try {
        const instances = getJwPlayerInstances();
        if (instances.length === 0) return;

        const preferredLang = readPreferredSourceLang(preferredSourceLang);
        const candidates: CandidateCaptionTrack[] = [];
        const addCandidate = (candidate: CandidateCaptionTrack): void => {
          if (!candidate.url || typeof candidate.url !== 'string') return;
          if (isNonSubtitleUrl(candidate.url)) return;
          if (
            !isAllowedSubtitleTrackMeta(
              { kind: candidate.kind, label: candidate.label },
              { allowEmptyKind: true, allowTextKind: true }
            )
          ) {
            return;
          }
          const existing = candidates.find((c) => urlsMatchCaptionTrack(c.url, candidate.url));
          if (existing) {
            if (candidate.active) existing.active = true;
            if (candidate.isDefault) existing.isDefault = true;
            if (!existing.label && candidate.label) existing.label = candidate.label;
            if (!existing.language && candidate.language) existing.language = candidate.language;
            return;
          }
          candidates.push(candidate);
        };

        let resolvedActive: ResolvedJwActiveCaption | null = null;

        for (const jw of instances) {
          if (typeof jw.on === 'function' && !hookedInstances.has(jw)) {
            hookedInstances.add(jw);
            try {
              jw.on('captionsList', () => {
                if (!disposed) checkJwPlayerCaptions();
              });
              jw.on('captionsChanged', (event: unknown) => {
                if (disposed) return;
                const ev = event as { track?: unknown } | undefined;
                const nextIdx =
                  typeof ev?.track === 'number'
                    ? ev.track
                    : typeof jw.getCurrentCaptions === 'function'
                      ? jw.getCurrentCaptions()
                      : undefined;
                if (typeof nextIdx === 'number') {
                  const list = typeof jw.getCaptionsList === 'function' ? jw.getCaptionsList() : [];
                  const selected = Array.isArray(list) ? list[nextIdx] : undefined;
                  if (isJwOffEntry(selected)) {
                    autoEnabledJwCaptions = true;
                    activeJwCaption = { isOff: true, index: nextIdx, url: null };
                    return;
                  }
                  lastPostedSubUrl = '';
                  checkJwPlayerCaptions(true, nextIdx);
                } else {
                  lastPostedSubUrl = '';
                  checkJwPlayerCaptions(true);
                }
              });
              jw.on('playlistItem', () => {
                if (disposed) return;
                navGeneration += 1;
                autoEnabledJwCaptions = false;
                lastPostedSubUrl = '';
                hasAuthoritativeTrack = false;
                activeJwCaption = null;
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

          const playlistTracks: JwPlaylistTrack[] = [];
          const collectPlaylistTracks = (tracks?: JwPlaylistTrack[]): void => {
            if (!Array.isArray(tracks)) return;
            for (const tr of tracks) {
              if (tr?.file && typeof tr.file === 'string') {
                playlistTracks.push(tr);
              }
            }
          };

          if (typeof jw.getPlaylistItem === 'function') {
            collectPlaylistTracks(jw.getPlaylistItem()?.tracks);
          }
          if (typeof jw.getPlaylist === 'function') {
            const idx = typeof jw.getPlaylistIndex === 'function' ? jw.getPlaylistIndex() : 0;
            const pl = jw.getPlaylist();
            if (Array.isArray(pl)) {
              collectPlaylistTracks(pl[idx]?.tracks ?? pl[0]?.tracks);
            }
          }
          if (typeof jw.getConfig === 'function') {
            collectPlaylistTracks(jw.getConfig()?.tracks);
          }

          let activeForInstance = resolveJwActiveCaption(jw, playlistTracks, explicitActiveIdx);

          if (typeof jw.getCaptionsList === 'function') {
            const list = jw.getCaptionsList();
            if (Array.isArray(list)) {
              // Auto-enable captions on JWPlayer only when captions are initially Off (index 0)
              if (
                !autoEnabledJwCaptions &&
                activeForInstance?.isOff &&
                list.length > 1 &&
                typeof jw.setCurrentCaptions === 'function'
              ) {
                const validEntries = list
                  .map((item, idx) => ({ item, idx }))
                  .filter(({ item }) => !isJwOffEntry(item));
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
                  let chosen =
                    (preferredLang
                      ? pool.find(({ item }) =>
                          matchesLanguagePreference(
                            { label: item?.label, language: item?.language, url: item?.file },
                            preferredLang
                          )
                        )
                      : undefined) ??
                    pool.find(({ item }) => Boolean(item?.default));

                  if (!chosen && prefersSwedish) {
                    chosen = pool.find(({ item }) =>
                      matchesLanguagePreference(
                        { label: item?.label, language: item?.language, url: item?.file },
                        'sv'
                      )
                    );
                  }
                  if (!chosen && pool.length > 1) {
                    chosen = pool.find(({ item }) =>
                      matchesLanguagePreference(
                        { label: item?.label, language: item?.language, url: item?.file },
                        'en'
                      )
                    );
                  }
                  chosen = chosen ?? pool[0];

                  if (chosen) {
                    try {
                      jw.setCurrentCaptions(chosen.idx);
                      autoEnabledJwCaptions = true;
                      activeForInstance = resolveJwActiveCaption(jw, playlistTracks, chosen.idx);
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

              const captionPlaylist = playlistTracks.filter(isCaptionPlaylistTrack);
              const hasLeadingOff = isJwOffEntry(list[0]);

              for (let idx = 0; idx < list.length; idx++) {
                const item = list[idx];
                if (!item || isJwOffEntry(item)) continue;
                let fileUrl = typeof item.file === 'string' && item.file.trim() ? item.file.trim() : '';
                if (!fileUrl && captionPlaylist.length > 0) {
                  const itemLabel = (item.label ?? '').trim().toLowerCase();
                  const matched =
                    (itemLabel
                      ? captionPlaylist.find(
                          (tr) => (tr.label ?? '').trim().toLowerCase() === itemLabel
                        )
                      : undefined) ??
                    captionPlaylist[hasLeadingOff ? idx - 1 : idx];
                  if (matched?.file) {
                    fileUrl = matched.file.trim();
                  }
                }
                if (fileUrl) {
                  const isActive =
                    Boolean(activeForInstance && !activeForInstance.isOff) &&
                    (activeForInstance?.index === idx ||
                      Boolean(
                        activeForInstance?.url &&
                          urlsMatchCaptionTrack(fileUrl, activeForInstance.url)
                      ));
                  addCandidate({
                    url: fileUrl,
                    label: item.label,
                    language: item.language,
                    active: isActive,
                    isDefault: Boolean(item.default)
                  });
                }
              }
            }
          }

          for (const tr of playlistTracks) {
            if (!tr.file) continue;
            const isActive = Boolean(
              activeForInstance &&
                !activeForInstance.isOff &&
                activeForInstance.url &&
                urlsMatchCaptionTrack(tr.file, activeForInstance.url)
            );
            addCandidate({
              url: tr.file,
              label: tr.label,
              language: tr.language,
              kind: tr.kind,
              active: isActive,
              isDefault: Boolean(tr.default)
            });
          }

          if (activeForInstance && !activeForInstance.isOff && !resolvedActive) {
            resolvedActive = activeForInstance;
          }
        }

        if (resolvedActive) {
          activeJwCaption = resolvedActive;
        }

        const activeUrl = resolvedActive?.url ?? activeJwCaption?.url ?? null;
        const best = pickBestCaptionTrack(candidates, {
          activeUrl,
          preferredLang
        });
        const availableTracks = toAvailableTracks(candidates, best?.url ?? activeUrl);
        if (availableTracks.length > 0) {
          latestAvailableTracks = availableTracks;
        }
        if (best) {
          fetchAndEmitTrack(best, 'jwplayer', availableTracks, forceSwitch);
        }
      } catch {
        // Ignore JWPlayer probe errors
      }
    };

    const scanTrackElements = (): void => {
      if (disposed) return;
      try {
        const trackEls = document.querySelectorAll<HTMLTrackElement>('video track, track');
        const candidates: CandidateCaptionTrack[] = [];
        let showingUrl: string | null = null;
        for (const tr of Array.from(trackEls)) {
          const kind = (tr.kind || tr.getAttribute('kind') || '').trim().toLowerCase();
          if (
            !isAllowedSubtitleTrackMeta(
              { kind, label: tr.label, id: tr.id },
              { allowEmptyKind: true }
            )
          ) {
            continue;
          }
          const src = tr.src || tr.getAttribute('src') || '';
          if (!src || isNonSubtitleUrl(src)) continue;
          const isShowing = tr.track?.mode === 'showing';
          if (isShowing && !showingUrl) {
            showingUrl = src;
          }
          candidates.push({
            url: src,
            label: tr.label || undefined,
            language: tr.srclang || undefined,
            kind: kind || undefined,
            active: isShowing,
            isDefault: Boolean(tr.default)
          });
        }
        if (candidates.length === 0) return;

        // If we already have an authoritative track and no new showing track differs, skip
        if (hasAuthoritativeTrack && (!showingUrl || urlsMatchCaptionTrack(showingUrl, lastPostedSubUrl))) {
          return;
        }

        const preferredLang = readPreferredSourceLang(preferredSourceLang);
        const best = pickBestCaptionTrack(candidates, {
          activeUrl: showingUrl,
          preferredLang
        });
        if (best) {
          const isTrackSwitch = Boolean(
            hasAuthoritativeTrack && showingUrl && !urlsMatchCaptionTrack(best.url, lastPostedSubUrl)
          );
          const availableTracks = toAvailableTracks(candidates, best.url);
          if (availableTracks.length > 0 && latestAvailableTracks.length === 0) {
            latestAvailableTracks = availableTracks;
          }
          fetchAndEmitTrack(best, 'track', availableTracks, isTrackSwitch);
        }
      } catch {
        // Ignore track scan errors
      }
    };

    const handlePrefsMessage = (event: MessageEvent): void => {
      if (disposed || event.source !== window || !event.data || typeof event.data !== 'object') {
        return;
      }
      const msg = event.data as {
        source?: unknown;
        type?: unknown;
        payload?: { sourceLang?: unknown };
      };
      if (msg.source !== POST_MESSAGE_SOURCE_ISOLATED || msg.type !== 'LANGAI_PLAYER_PREFS') {
        return;
      }
      const nextSourceLang =
        typeof msg.payload?.sourceLang === 'string' ? msg.payload.sourceLang.trim() : '';
      if (nextSourceLang !== preferredSourceLang) {
        preferredSourceLang = nextSourceLang;
        // Re-evaluate only if player does not already have an explicit active track
        if (!activeJwCaption || activeJwCaption.isOff) {
          checkJwPlayerCaptions(false);
          scanTrackElements();
        }
      }
    };
    window.addEventListener('message', handlePrefsMessage);

    const unsubscribeNetwork = subscribeNetworkSubtitles((event) => {
      if (disposed || event.kind !== 'subtitle-text') return;

      // Refresh JW Player active state before deciding whether to accept intercepted network subtitle
      const instances = getJwPlayerInstances();
      if (instances.length > 0 && (!activeJwCaption || !activeJwCaption.url)) {
        for (const jw of instances) {
          const playlistTracks = jw.getPlaylistItem?.()?.tracks ?? [];
          const resolved = resolveJwActiveCaption(jw, playlistTracks);
          if (resolved && !resolved.isOff) {
            activeJwCaption = resolved;
            break;
          }
        }
      }

      const activeTrackUrl =
        (activeJwCaption && !activeJwCaption.isOff ? activeJwCaption.url : null) ||
        findShowingDomTrackUrl();

      // 1. If the player exposes an active track URL, ignore any network subtitle for a different track
      if (activeTrackUrl && !urlsMatchCaptionTrack(event.url, activeTrackUrl)) {
        return;
      }

      const cues = parseSubtitles(event.rawText);
      if (cues.length === 0) return;

      const defaultLang = prefersSwedish ? 'sv' : 'en';
      const detectedLang = detectLanguageFromLabelAndCues(event.url, cues, defaultLang);

      // 2. If JW Player has an active track without a direct file URL (e.g. HLS captions),
      //    ensure the intercepted track's language matches the active caption label/language
      if (!activeTrackUrl && activeJwCaption && !activeJwCaption.isOff) {
        const expectedLang =
          (activeJwCaption.language ? detectLanguageFromLabel(activeJwCaption.language) : '') ||
          (activeJwCaption.label ? detectLanguageFromLabel(activeJwCaption.label) : '');
        if (expectedLang && detectedLang && !isSameBaseLang(expectedLang, detectedLang)) {
          return;
        }
      }

      // 3. Do not overwrite an already loaded authoritative track with a random unrelated network track
      if (
        hasAuthoritativeTrack &&
        lastPostedSubUrl &&
        !urlsMatchCaptionTrack(event.url, lastPostedSubUrl) &&
        !activeTrackUrl
      ) {
        return;
      }

      // 4. When no active track is selected yet, respect user sourceLang / available tracks priority
      if (!activeTrackUrl && latestAvailableTracks.length > 1) {
        const preferredLang = readPreferredSourceLang(preferredSourceLang);
        const preferred = pickBestCaptionTrack(
          latestAvailableTracks.map((t) => ({
            url: t.url,
            label: t.label,
            language: t.language,
            active: t.active
          })),
          { preferredLang }
        );
        if (preferred && !urlsMatchCaptionTrack(event.url, preferred.url)) {
          return;
        }
      }

      lastPostedSubUrl = event.url;
      hasAuthoritativeTrack = true;
      const markedAvailable =
        latestAvailableTracks.length > 0
          ? latestAvailableTracks.map((t) => ({
              ...t,
              active: urlsMatchCaptionTrack(t.url, event.url)
            }))
          : undefined;
      ctx.emitTracks({
        primaryCues: cues,
        primaryMeta: {
          url: event.url,
          label: activeJwCaption?.label,
          lang: detectedLang,
          language: detectedLang,
          source: event.source,
          availableTracks: markedAvailable
        },
        availableTracks: markedAvailable
      });
    });

    const handleSpaNavigate = (): void => {
      if (disposed) return;
      navGeneration += 1;
      autoEnabledJwCaptions = false;
      lastPostedSubUrl = '';
      hasAuthoritativeTrack = false;
      activeJwCaption = null;
      latestAvailableTracks = [];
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

    checkJwPlayerCaptions();
    scanTrackElements();

    return () => {
      disposed = true;
      window.removeEventListener('message', handlePrefsMessage);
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
