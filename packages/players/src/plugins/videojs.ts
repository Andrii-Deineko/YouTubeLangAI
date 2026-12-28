import type {
  ActiveCueSnapshot,
  AvailableTrackOption,
  PlayerMainWorldContext,
  PlayerPlugin,
  SubtitleCue
} from '@langai/contracts';
import {
  cleanSubtitleText,
  detectLanguageFromLabel,
  detectLanguageFromLabelAndCues,
  isAllowedSubtitleTrackMeta,
  isNonSubtitleCueText,
  isNonSubtitleUrl,
  tokenizeText
} from '@langai/subtitle-kit';
import { createCssCaptionSuppressor } from '../shared/cssSuppression';
import {
  findBestVideo,
  isVideoVisible,
  measureControlBarOffset,
  selectHtml5TextTrack
} from '../shared/dom';

const VIDEOJS_SUPPRESSION_CSS = `
.vjs-text-track-display,
video::cue {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}
`;

const videojsSuppressor = createCssCaptionSuppressor(
  'langai-videojs-captions-suppression',
  VIDEOJS_SUPPRESSION_CSS
);

interface VideoJsCueLike {
  startTime?: number;
  endTime?: number;
  text?: string;
}

interface VideoJsTextTrackLike {
  id?: string;
  kind?: string;
  label?: string;
  language?: string;
  src?: string;
  mode?: string;
  cues?: ArrayLike<VideoJsCueLike> | null;
}

interface VideoJsTrackListLike {
  length?: number;
  [index: number]: VideoJsTextTrackLike | undefined;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface VideoJsPlayerLike {
  el?: () => HTMLElement | null;
  textTracks?: () => VideoJsTrackListLike | null;
  remoteTextTracks?: () => VideoJsTrackListLike | null;
}

interface VideoJsGlobalLike {
  getAllPlayers?: () => VideoJsPlayerLike[];
  players?: Record<string, VideoJsPlayerLike | undefined>;
}

function getVideoJsPlayers(): VideoJsPlayerLike[] {
  if (typeof window === 'undefined') return [];
  const win = window as unknown as { videojs?: VideoJsGlobalLike };
  const vjs = win.videojs;
  if (!vjs) return [];

  const list: VideoJsPlayerLike[] = [];
  try {
    if (typeof vjs.getAllPlayers === 'function') {
      const all = vjs.getAllPlayers();
      if (Array.isArray(all)) {
        for (const p of all) {
          if (p && !list.includes(p)) list.push(p);
        }
      }
    }
    if (vjs.players && typeof vjs.players === 'object') {
      for (const p of Object.values(vjs.players)) {
        if (p && !list.includes(p)) list.push(p);
      }
    }
  } catch {
    // Ignore Video.js lookup errors
  }
  return list;
}

function detectVideoJsContainer(root?: ParentNode): HTMLElement | null {
  const searchRoot: ParentNode | null =
    root ?? (typeof document !== 'undefined' ? document : null);
  if (!searchRoot) return null;

  const containers = Array.from(searchRoot.querySelectorAll<HTMLElement>('.video-js'));
  if (containers.length === 0) {
    for (const player of getVideoJsPlayers()) {
      try {
        const el = player.el?.();
        if (el && el.isConnected !== false && !containers.includes(el)) {
          containers.push(el);
        }
      } catch {
        // Ignore player.el() errors
      }
    }
  }

  const withVisibleVideo = containers.find((el) => {
    const video = el.querySelector<HTMLVideoElement>('video.vjs-tech, video');
    return video ? isVideoVisible(video) : false;
  });
  return withVisibleVideo ?? containers[0] ?? null;
}

function extractCuesFromTrack(track: VideoJsTextTrackLike): { cues: SubtitleCue[]; invalid: boolean } {
  if (!isAllowedSubtitleTrackMeta({ kind: track.kind, label: track.label, id: track.id })) {
    return { cues: [], invalid: true };
  }
  const rawCues = track.cues;
  if (!rawCues || rawCues.length === 0) return { cues: [], invalid: false };
  const cues: SubtitleCue[] = [];
  for (let i = 0; i < rawCues.length; i++) {
    const item = rawCues[i];
    if (!item || typeof item.text !== 'string') continue;
    const text = cleanSubtitleText(item.text);
    if (isNonSubtitleCueText(item.text) || isNonSubtitleCueText(text)) {
      return { cues: [], invalid: true };
    }
    if (!text) continue;
    const startTime = typeof item.startTime === 'number' && Number.isFinite(item.startTime)
      ? item.startTime
      : 0;
    const endTime = typeof item.endTime === 'number' && Number.isFinite(item.endTime)
      ? Math.max(startTime + 0.2, item.endTime)
      : startTime + 2;
    cues.push({
      id: `vjs-${i}-${Math.round(startTime * 1000)}`,
      startTime,
      endTime,
      text,
      tokens: tokenizeText(text)
    });
  }
  return { cues, invalid: false };
}

function readTrackList(list: VideoJsTrackListLike | null | undefined): VideoJsTextTrackLike[] {
  if (!list || typeof list.length !== 'number') return [];
  const out: VideoJsTextTrackLike[] = [];
  for (let i = 0; i < list.length; i++) {
    const tr = list[i];
    if (tr) out.push(tr);
  }
  return out;
}

export const videojsPlugin: PlayerPlugin = {
  id: 'videojs',
  displayName: 'Video.js',

  detectContainer(root?: ParentNode): HTMLElement | null {
    return detectVideoJsContainer(root);
  },

  findVideo(container: HTMLElement | null, root?: ParentNode): HTMLVideoElement | null {
    const target = container ?? detectVideoJsContainer(root);
    if (!target) return null;
    const direct = target.querySelector<HTMLVideoElement>('video.vjs-tech, video');
    if (direct && direct.isConnected) return direct;
    return findBestVideo(target);
  },

  isControlsHidden(container: HTMLElement): boolean {
    return container.classList.contains('vjs-user-inactive');
  },

  getSubtitleBottomOffset(container: HTMLElement): number {
    if (container.classList.contains('vjs-user-inactive')) {
      return 28;
    }
    return measureControlBarOffset(container, '.vjs-control-bar', 44, 60, 16);
  },

  suppressNativeCaptions(
    _container: HTMLElement,
    suppress: boolean,
    _activeCue?: ActiveCueSnapshot
  ): () => void {
    videojsSuppressor.setEnabled(suppress);
    if (!suppress) {
      return () => {};
    }
    return () => {
      videojsSuppressor.setEnabled(false);
    };
  },

  selectTrackInPage(trackIdOrUrl: string): void {
    if (typeof document === 'undefined') return;
    const target = trackIdOrUrl.trim().toLowerCase();
    if (!target) return;

    for (const player of getVideoJsPlayers()) {
      const tracks = readTrackList(player.textTracks?.());
      const matchedIdx = tracks.findIndex((tr) => {
        const id = (tr.id ?? '').toLowerCase();
        const lang = (tr.language ?? '').toLowerCase();
        const label = (tr.label ?? '').toLowerCase();
        const src = (tr.src ?? '').toLowerCase();
        return id === target || lang === target || label === target || src === target;
      });
      if (matchedIdx !== -1) {
        tracks.forEach((tr, idx) => {
          try {
            tr.mode = idx === matchedIdx ? 'showing' : 'disabled';
          } catch {
            // Ignore read-only mode errors
          }
        });
      }
    }

    const videos = document.querySelectorAll<HTMLVideoElement>('.video-js video');
    selectHtml5TextTrack(videos, trackIdOrUrl);
  },

  initMainWorldProbe(ctx: PlayerMainWorldContext): () => void {
    if (typeof window === 'undefined') {
      return () => {};
    }

    let disposed = false;
    let lastSignature = '';
    const hookedTrackLists = new WeakSet<object>();

    const scanVideoJsTracks = (): void => {
      if (disposed) return;
      const players = getVideoJsPlayers();
      if (players.length === 0) return;

      const availableTracks: AvailableTrackOption[] = [];
      let showingTrack: VideoJsTextTrackLike | null = null;
      let showingCues: SubtitleCue[] = [];
      let showingUrl = '';
      let fallbackCues: SubtitleCue[] = [];
      let fallbackTrack: VideoJsTextTrackLike | null = null;
      let fallbackUrl = '';

      for (const player of players) {
        const textTrackList = player.textTracks?.();
        if (textTrackList && !hookedTrackLists.has(textTrackList)) {
          hookedTrackLists.add(textTrackList);
          try {
            textTrackList.addEventListener?.('addtrack', scanVideoJsTracks);
            textTrackList.addEventListener?.('change', scanVideoJsTracks);
          } catch {
            // Ignore listener errors
          }
        }

        const combined = [
          ...readTrackList(player.remoteTextTracks?.()),
          ...readTrackList(textTrackList)
        ];

        for (const tr of combined) {
          if (!isAllowedSubtitleTrackMeta({ kind: tr.kind, label: tr.label, id: tr.id })) {
            continue;
          }

          const url = tr.src ? new URL(tr.src, window.location.href).href : '';
          if (url && isNonSubtitleUrl(url)) continue;

          const extracted = extractCuesFromTrack(tr);
          if (extracted.invalid) continue;
          const cues = extracted.cues;

          const label = tr.label || tr.language || 'Captions';
          const lang =
            (tr.language ? detectLanguageFromLabel(tr.language) : '') ||
            detectLanguageFromLabel(label) ||
            'auto';
          const isShowing = tr.mode === 'showing';

          if (url) {
            const existing = availableTracks.find((item) => item.url === url);
            if (existing) {
              if (isShowing) existing.active = true;
            } else {
              availableTracks.push({
                label,
                language: lang,
                url,
                active: isShowing
              });
            }
          }

          if (isShowing) {
            if (!showingTrack || cues.length > showingCues.length || (!showingUrl && url)) {
              showingTrack = tr;
              if (cues.length > 0) showingCues = cues;
              if (url) showingUrl = url;
            }
          } else {
            if (!fallbackUrl && url) {
              fallbackUrl = url;
              fallbackTrack = tr;
            }
            if (cues.length > fallbackCues.length) {
              fallbackCues = cues;
              fallbackTrack = tr;
              if (url) fallbackUrl = url;
            }
          }
        }
      }

      const bestTrack = showingTrack ?? fallbackTrack;
      const bestCues = showingTrack ? showingCues : fallbackCues;
      const bestTrackUrl = showingTrack ? showingUrl : fallbackUrl;
      const isShowingSwitch = Boolean(showingTrack && lastSignature !== '');

      if (bestCues.length > 0 && bestTrack) {
        const sig = `cues:${bestTrackUrl}:${bestTrack.label ?? ''}:${bestCues.length}:${bestCues[0]?.text ?? ''}`;
        if (sig === lastSignature) return;
        lastSignature = sig;

        const explicit = bestTrack.language ? detectLanguageFromLabel(bestTrack.language) : '';
        const detectedLang =
          explicit ||
          detectLanguageFromLabelAndCues(
            `${bestTrack.label ?? ''} ${bestTrackUrl}`,
            bestCues,
            'en'
          );

        ctx.emitTracks({
          primaryCues: bestCues,
          primaryMeta: {
            url: bestTrackUrl || undefined,
            label: bestTrack.label || 'Video.js Subtitles',
            lang: detectedLang,
            language: detectedLang,
            source: 'videojs',
            availableTracks: availableTracks.length > 0 ? availableTracks : undefined
          },
          availableTracks: availableTracks.length > 0 ? availableTracks : undefined,
          ...(isShowingSwitch ? { resetPrimaryCues: true } : {})
        });
      } else if (bestTrackUrl && bestTrack) {
        const sig = `url:${bestTrackUrl}`;
        if (sig === lastSignature) return;
        lastSignature = sig;

        const lang = bestTrack.language ? detectLanguageFromLabel(bestTrack.language) : undefined;
        ctx.emitTracks({
          primaryMeta: {
            url: bestTrackUrl,
            label: bestTrack.label || 'Video.js Subtitles',
            lang,
            language: lang,
            source: 'videojs',
            availableTracks: availableTracks.length > 0 ? availableTracks : undefined
          },
          availableTracks: availableTracks.length > 0 ? availableTracks : undefined,
          ...(isShowingSwitch ? { resetPrimaryCues: true } : {})
        });
      }
    };

    let attempts = 0;
    const pollId = window.setInterval(() => {
      attempts += 1;
      scanVideoJsTracks();
      if (attempts >= 20 || lastSignature.startsWith('cues:')) {
        window.clearInterval(pollId);
      }
    }, 1000);

    scanVideoJsTracks();

    return () => {
      disposed = true;
      window.clearInterval(pollId);
    };
  }
};
