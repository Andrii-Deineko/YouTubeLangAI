import type {
  AvailableTrackOption,
  IPlayerAdapter,
  SubtitleCue,
  SubtitleTrackResult
} from '@langai/contracts';
import {
  parseJson3,
  parseSubtitles,
  parseTimedtextToJson3
} from '@langai/subtitle-kit';
import { createCssCaptionSuppressor } from '../shared/cssSuppression';
import { getNativeFetch } from '../probes/networkInterceptor';
import { registerPlayerAdapter } from './registry';
import {
  extractTracksFromVideoElement,
  getSafeDoc,
  getSafeWin,
  observeVideoElementChanges,
  resolveMountHostContainer
} from './shared/textTracks';

const YOUTUBE_SUPPRESSION_CSS = `
.ytp-caption-window-container {
  display: none !important;
}
`;

const youtubeSuppressor = createCssCaptionSuppressor(
  'langai-youtube-adapter-suppression',
  YOUTUBE_SUPPRESSION_CSS
);

interface YouTubeCaptionTrackEntry {
  baseUrl?: string;
  languageCode?: string;
  kind?: string;
  name?: { simpleText?: string; runs?: Array<{ text?: string }> };
}

interface YouTubeWindowLike extends Window {
  ytplayer?: unknown;
  ytInitialPlayerResponse?: {
    videoDetails?: { videoId?: string; title?: string };
    captions?: {
      playerCaptionsTracklistRenderer?: {
        captionTracks?: YouTubeCaptionTrackEntry[];
      };
    };
  };
}

function findYoutubeContainer(doc: Document): HTMLElement | null {
  return (
    doc.querySelector<HTMLElement>('#movie_player') ??
    doc.querySelector<HTMLElement>('.html5-video-player')
  );
}

function findYoutubeVideo(doc: Document): HTMLVideoElement | null {
  const container = findYoutubeContainer(doc);
  if (container) {
    const inside = container.querySelector<HTMLVideoElement>('video.html5-main-video, video');
    if (inside) return inside;
  }
  return doc.querySelector<HTMLVideoElement>('video.html5-main-video, video');
}

function resolveTrackLabel(track: YouTubeCaptionTrackEntry): string {
  if (track.name?.simpleText) return track.name.simpleText;
  if (Array.isArray(track.name?.runs)) {
    return track.name.runs.map((r) => r.text ?? '').join('').trim() || track.languageCode || 'Subtitles';
  }
  return track.languageCode || 'Subtitles';
}

function parseYoutubeResponseCues(rawText: string, kind?: string): SubtitleCue[] {
  const json3 = parseTimedtextToJson3(rawText);
  if (json3) {
    const cues = parseJson3(json3, { kind });
    if (cues.length > 0) return cues;
  }
  return parseSubtitles(rawText);
}

export const youtubeAdapter: IPlayerAdapter = {
  id: 'youtube',
  priority: 100,

  detect(doc: Document, win: Window): boolean {
    if (
      doc.querySelector('#movie_player') ||
      doc.querySelector('.html5-video-player') ||
      doc.querySelector('ytd-player')
    ) {
      return true;
    }
    const ytWin = win as YouTubeWindowLike;
    return Boolean(ytWin.ytplayer || ytWin.ytInitialPlayerResponse?.captions);
  },

  getVideoElement(doc?: Document): HTMLVideoElement | null {
    const safeDoc = getSafeDoc(doc);
    if (!safeDoc) return null;
    return findYoutubeVideo(safeDoc);
  },

  observeVideoElement(
    onVideoChange: (video: HTMLVideoElement | null) => void,
    doc?: Document
  ): () => void {
    return observeVideoElementChanges(findYoutubeVideo, onVideoChange, doc);
  },

  async extractTracks(doc?: Document, win?: Window): Promise<SubtitleTrackResult> {
    const safeDoc = getSafeDoc(doc);
    const safeWin = getSafeWin(win);
    if (!safeDoc || !safeWin) return {};

    const ytWin = safeWin as YouTubeWindowLike;
    const captionTracks =
      ytWin.ytInitialPlayerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks;

    if (Array.isArray(captionTracks) && captionTracks.length > 0) {
      const availableTracks: AvailableTrackOption[] = captionTracks
        .filter((tr): tr is YouTubeCaptionTrackEntry & { baseUrl: string } => Boolean(tr.baseUrl))
        .map((tr, idx) => ({
          label: resolveTrackLabel(tr),
          language: tr.languageCode || 'auto',
          url: tr.baseUrl,
          active: idx === 0
        }));

      const primaryCandidate =
        captionTracks.find((tr) => tr.baseUrl && tr.kind !== 'asr') ??
        captionTracks.find((tr) => Boolean(tr.baseUrl));

      if (primaryCandidate?.baseUrl) {
        try {
          const urlObj = new URL(primaryCandidate.baseUrl, safeWin.location.href);
          if (!urlObj.searchParams.has('fmt')) {
            urlObj.searchParams.set('fmt', 'json3');
          }
          const fetchFn = getNativeFetch();
          const res = await fetchFn(urlObj.toString());
          if (res.ok) {
            const rawText = await res.text();
            const cues = parseYoutubeResponseCues(rawText, primaryCandidate.kind);
            if (cues.length > 0) {
              const lang = primaryCandidate.languageCode || 'auto';
              return {
                primaryCues: cues,
                primaryMeta: {
                  videoId: ytWin.ytInitialPlayerResponse?.videoDetails?.videoId,
                  title: ytWin.ytInitialPlayerResponse?.videoDetails?.title,
                  lang,
                  language: lang,
                  label: resolveTrackLabel(primaryCandidate),
                  isAsr: primaryCandidate.kind === 'asr',
                  url: urlObj.toString(),
                  source: 'youtube-timedtext',
                  availableTracks
                },
                availableTracks
              };
            }
          }
        } catch {
          // Fallback to HTML5 textTracks below
        }
      }

      if (availableTracks.length > 0) {
        return { availableTracks };
      }
    }

    return extractTracksFromVideoElement(findYoutubeVideo(safeDoc), {
      sourceName: 'youtube',
      baseHref: safeWin.location.href
    });
  },

  setNativeCaptionsHidden(hidden: boolean): void {
    youtubeSuppressor.setEnabled(hidden);
  },

  getMountContainer(doc?: Document): HTMLElement | null {
    const safeDoc = getSafeDoc(doc);
    if (!safeDoc) return null;
    const container = findYoutubeContainer(safeDoc);
    const video = findYoutubeVideo(safeDoc);
    return resolveMountHostContainer(container, video, safeDoc);
  },

  isControlsHidden(container: HTMLElement): boolean {
    return container.classList.contains('ytp-autohide');
  },

  getSubtitleBottomOffset(container: HTMLElement): number {
    if (container.classList.contains('ytp-autohide')) {
      return 28;
    }
    const bottomControls = container.querySelector<HTMLElement>('.ytp-chrome-bottom');
    const rectHeight = bottomControls ? bottomControls.getBoundingClientRect().height : 0;
    const offsetHeight = bottomControls?.offsetHeight ?? 0;
    const effectiveHeight = rectHeight > 0 ? rectHeight : offsetHeight > 0 ? offsetHeight : 48;
    return Math.max(68, effectiveHeight + 16);
  }
};

registerPlayerAdapter(youtubeAdapter);
