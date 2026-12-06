import type {
  AvailableTrackOption,
  SubtitleCue,
  SubtitleTrackResult
} from '@langai/contracts';
import {
  cleanSubtitleText,
  detectLanguageFromLabel,
  detectLanguageFromLabelAndCues,
  parseSubtitles,
  tokenizeText
} from '@langai/subtitle-kit';
import { getNativeFetch, isValidCueBody } from '../../probes/networkInterceptor';
import { findTightVideoContainer } from '../../shared/dom';

const TRACK_LOAD_TIMEOUT_MS = 2500;

export function getSafeDoc(doc?: Document): Document | null {
  if (doc) return doc;
  return typeof document !== 'undefined' ? document : null;
}

export function getSafeWin(win?: Window): Window | null {
  if (win) return win;
  return typeof window !== 'undefined' ? window : null;
}

/**
 * Resolves the active fullscreen element if it wraps the player container or video,
 * ensuring Shadow DOM overlays remain visible in both inline and fullscreen modes.
 */
export function resolveMountHostContainer(
  container: HTMLElement | null,
  video: HTMLVideoElement | null,
  doc?: Document
): HTMLElement | null {
  const safeDoc = getSafeDoc(doc);
  if (!safeDoc) return container;

  const fsDoc = safeDoc as Document & { webkitFullscreenElement?: Element | null };
  const fsEl = safeDoc.fullscreenElement ?? fsDoc.webkitFullscreenElement ?? null;

  if (
    typeof HTMLElement !== 'undefined' &&
    fsEl instanceof HTMLElement &&
    fsEl.tagName !== 'VIDEO'
  ) {
    if ((video && fsEl.contains(video)) || (container && fsEl.contains(container))) {
      if (container && fsEl.contains(container) && container !== fsEl) {
        return container;
      }
      return fsEl;
    }
  }

  if (container) return container;
  if (video) return findTightVideoContainer(video);
  return safeDoc.body || safeDoc.documentElement || null;
}

/**
 * Observes DOM mutations for creation or replacement of the target `<video>` element.
 */
export function observeVideoElementChanges(
  getVideo: (doc: Document) => HTMLVideoElement | null,
  onVideoChange: (video: HTMLVideoElement | null) => void,
  doc?: Document
): () => void {
  const safeDoc = getSafeDoc(doc);
  if (!safeDoc || typeof MutationObserver === 'undefined') {
    return () => {};
  }

  let lastVideo: HTMLVideoElement | null = getVideo(safeDoc);
  let rafId: number | null = null;

  const check = (): void => {
    const next = getVideo(safeDoc);
    if (next !== lastVideo || (lastVideo && !lastVideo.isConnected)) {
      lastVideo = next;
      onVideoChange(next);
    }
  };

  const observer = new MutationObserver(() => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        check();
      });
    } else {
      check();
    }
  });

  const target = safeDoc.body || safeDoc.documentElement;
  if (target) {
    observer.observe(target, { childList: true, subtree: true });
  }

  return () => {
    observer.disconnect();
    if (rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafId);
    }
  };
}

/**
 * Downloads a subtitle track directly from the player frame context so the browser
 * automatically includes CDN `Referer` headers and frame cookies.
 */
export async function fetchSubtitleTextInFrame(
  rawUrl: string,
  baseHref?: string
): Promise<string> {
  if (!rawUrl) return '';
  let resolvedUrl = rawUrl;
  try {
    const base =
      baseHref ?? (typeof window !== 'undefined' ? window.location.href : undefined);
    resolvedUrl = base ? new URL(rawUrl, base).href : rawUrl;
  } catch {
    resolvedUrl = rawUrl;
  }

  try {
    const fetchFn = getNativeFetch();
    const res = await fetchFn(resolvedUrl, { credentials: 'include' });
    if (res.ok) {
      const text = await res.text();
      if (text && text.trim().length > 0) {
        return text;
      }
    }
  } catch {
    // Retry without explicit credentials for permissive CORS endpoints with `*`
  }

  try {
    const fetchFn = getNativeFetch();
    const res = await fetchFn(resolvedUrl);
    if (res.ok) {
      const text = await res.text();
      if (text && text.trim().length > 0) {
        return text;
      }
    }
  } catch {
    // Ignore network failure in frame context
  }

  return '';
}

function convertTrackCuesToSubtitleCues(cues: TextTrackCueList | null): SubtitleCue[] {
  if (!cues || cues.length === 0) return [];
  const result: SubtitleCue[] = [];

  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i] as TextTrackCue & { text?: string };
    if (!cue || typeof cue.text !== 'string') continue;
    const text = cleanSubtitleText(cue.text);
    if (!text) continue;
    const startTime = Number.isFinite(cue.startTime) ? cue.startTime : 0;
    const endTime = Number.isFinite(cue.endTime) ? Math.max(cue.endTime, startTime + 0.1) : startTime + 2;
    result.push({
      id: `tt-${i}-${Math.round(startTime * 1000)}`,
      startTime,
      endTime,
      text,
      tokens: tokenizeText(text),
      index: result.length
    });
  }

  return result;
}

async function waitForTrackCues(
  track: TextTrack,
  trackEl?: HTMLTrackElement,
  timeoutMs = TRACK_LOAD_TIMEOUT_MS
): Promise<SubtitleCue[]> {
  if (track.mode === 'disabled') {
    track.mode = 'hidden';
  }

  const immediate = convertTrackCuesToSubtitleCues(track.cues);
  if (immediate.length > 0) {
    return immediate;
  }

  return new Promise<SubtitleCue[]>((resolve) => {
    let settled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let pollId: ReturnType<typeof setInterval> | null = null;

    const finish = (): void => {
      if (settled) return;
      settled = true;
      if (timerId !== null) clearTimeout(timerId);
      if (pollId !== null) clearInterval(pollId);
      if (trackEl) {
        trackEl.removeEventListener('load', onLoadOrCue);
        trackEl.removeEventListener('error', onError);
      }
      track.removeEventListener('cuechange', onLoadOrCue);
      resolve(convertTrackCuesToSubtitleCues(track.cues));
    };

    const onLoadOrCue = (): void => {
      if (track.cues && track.cues.length > 0) {
        finish();
      }
    };

    const onError = (): void => {
      finish();
    };

    if (trackEl) {
      trackEl.addEventListener('load', onLoadOrCue);
      trackEl.addEventListener('error', onError);
    }
    track.addEventListener('cuechange', onLoadOrCue);

    pollId = setInterval(() => {
      if (track.cues && track.cues.length > 0) {
        finish();
      }
    }, 150);

    timerId = setTimeout(finish, timeoutMs);
  });
}

export interface ExtractedVideoTrackEntry {
  id: string;
  label: string;
  language: string;
  url: string;
  cues: SubtitleCue[];
}

export interface ExtractVideoTracksOptions {
  sourceName: string;
  timeoutMs?: number;
  baseHref?: string;
}

/**
 * Scans `video.textTracks` and `<track>` elements, flips `disabled` -> `hidden` so
 * browsers fetch CDN VTT tracks, waits for `load` / `cues`, and falls back to
 * in-frame `fetch()` for `<track src>` URLs when cues remain empty.
 */
export async function extractTracksFromVideoElement(
  video: HTMLVideoElement | null,
  options: ExtractVideoTracksOptions
): Promise<SubtitleTrackResult> {
  if (!video) return {};

  const trackElements = Array.from(video.querySelectorAll<HTMLTrackElement>('track'));
  const textTracks = Array.from(video.textTracks ?? []);
  const entries: ExtractedVideoTrackEntry[] = [];

  for (let i = 0; i < textTracks.length; i++) {
    const track = textTracks[i];
    if (!track) continue;
    const kind = (track.kind || '').toLowerCase();
    if (kind && kind !== 'subtitles' && kind !== 'captions' && kind !== 'metadata') {
      if (kind === 'thumbnails' || kind === 'chapters' || kind === 'descriptions') {
        continue;
      }
    }

    const matchingEl = trackElements.find((el) => el.track === track);
    const trackUrl = matchingEl?.src || track.id || `${options.sourceName}-track-${i}`;
    const rawLabel = track.label || matchingEl?.label || track.language || matchingEl?.srclang || `Track ${i + 1}`;
    const explicitLang = track.language || matchingEl?.srclang || '';

    // Flip disabled -> hidden so browser genuinely downloads the VTT/SRT file
    if (track.mode === 'disabled') {
      track.mode = 'hidden';
    }

    let cues = await waitForTrackCues(track, matchingEl, options.timeoutMs ?? TRACK_LOAD_TIMEOUT_MS);

    if (cues.length === 0 && matchingEl?.src) {
      const rawText = await fetchSubtitleTextInFrame(matchingEl.src, options.baseHref);
      if (isValidCueBody(rawText)) {
        cues = parseSubtitles(rawText);
      }
    }

    if (cues.length === 0) continue;

    const detectedLang =
      (explicitLang ? detectLanguageFromLabel(explicitLang) : '') ||
      detectLanguageFromLabelAndCues(`${rawLabel} ${trackUrl}`, cues, 'en');

    entries.push({
      id: track.id || trackUrl,
      label: rawLabel,
      language: detectedLang,
      url: trackUrl,
      cues
    });
  }

  // Also check standalone `<track>` elements whose `.track` wasn't already populated
  for (let i = 0; i < trackElements.length; i++) {
    const el = trackElements[i];
    if (!el?.src) continue;
    if (entries.some((e) => e.url === el.src)) continue;

    const rawText = await fetchSubtitleTextInFrame(el.src, options.baseHref);
    if (!isValidCueBody(rawText)) continue;
    const cues = parseSubtitles(rawText);
    if (cues.length === 0) continue;

    const rawLabel = el.label || el.srclang || `Track ${i + 1}`;
    const detectedLang =
      (el.srclang ? detectLanguageFromLabel(el.srclang) : '') ||
      detectLanguageFromLabelAndCues(`${rawLabel} ${el.src}`, cues, 'en');

    entries.push({
      id: el.id || el.src,
      label: rawLabel,
      language: detectedLang,
      url: el.src,
      cues
    });
  }

  if (entries.length === 0) return {};

  const primary = entries[0];
  const secondary = entries.length > 1 ? entries[1] : undefined;

  const availableTracks: AvailableTrackOption[] = entries.map((entry, idx) => ({
    label: entry.label,
    language: entry.language || 'auto',
    url: entry.url,
    active: idx === 0
  }));

  return {
    primaryCues: primary.cues,
    primaryMeta: {
      id: primary.id,
      lang: primary.language,
      language: primary.language,
      label: primary.label,
      url: primary.url,
      source: options.sourceName,
      availableTracks
    },
    ...(secondary
      ? {
          translatedCues: secondary.cues,
          translatedMeta: {
            id: secondary.id,
            lang: secondary.language,
            language: secondary.language,
            tlang: secondary.language,
            label: secondary.label,
            url: secondary.url,
            source: options.sourceName
          }
        }
      : {}),
    availableTracks
  };
}
