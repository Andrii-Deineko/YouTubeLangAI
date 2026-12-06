import type {
  ActiveCueSnapshot,
  AvailableTrackOption,
  IPlayerAdapter,
  SubtitleCue,
  SubtitleTrackResult
} from '@langai/contracts';
import {
  convertSubtitleLnsToPlayerJs,
  detectLanguageFromLabel,
  detectLanguageFromLabelAndCues,
  parsePlayerJsSubtitleString,
  parseSubtitles,
  unescapeString
} from '@langai/subtitle-kit';
import { playerjsPlugin } from '../plugins/playerjs';
import { extractSubtitleStringFromObject, isValidCueBody } from '../probes/networkInterceptor';
import { registerPlayerAdapter } from './registry';
import {
  extractTracksFromVideoElement,
  fetchSubtitleTextInFrame,
  getSafeDoc,
  getSafeWin,
  observeVideoElementChanges,
  resolveMountHostContainer
} from './shared/textTracks';

const PLAYERJS_DOM_SELECTORS = [
  '#oframeplayer',
  '#oframecdnplayer',
  '#cdnplayer',
  '[id^="oframe"]',
  'pjsdiv',
  '[class*="pjs"]'
] as const;

interface PlayerJsWindowLike extends Window {
  Playerjs?: unknown;
  CDNPlayerInfo?: Record<string, unknown>;
  playerjsSubtitle?: string;
}

function hasPlayerJsSignatures(doc: Document, win: Window): boolean {
  for (const selector of PLAYERJS_DOM_SELECTORS) {
    if (doc.querySelector(selector)) {
      return true;
    }
  }

  const pjsWin = win as PlayerJsWindowLike;
  if (
    typeof pjsWin.Playerjs === 'function' ||
    (pjsWin.CDNPlayerInfo && typeof pjsWin.CDNPlayerInfo === 'object') ||
    typeof pjsWin.playerjsSubtitle === 'string'
  ) {
    return true;
  }

  const scripts = Array.from(doc.querySelectorAll<HTMLScriptElement>('script:not([src])'));
  return scripts.some((script) => {
    const content = script.textContent || '';
    return (
      content.includes('Playerjs(') ||
      content.includes('new Playerjs') ||
      content.includes('initCDN') ||
      content.includes('CDNPlayerInfo') ||
      content.includes('subtitle_lns')
    );
  });
}

function collectPlayerJsManifestString(doc: Document, win: Window): string {
  const pjsWin = win as PlayerJsWindowLike;
  const candidates: string[] = [];

  if (pjsWin.CDNPlayerInfo && typeof pjsWin.CDNPlayerInfo === 'object') {
    const extracted = extractSubtitleStringFromObject(pjsWin.CDNPlayerInfo);
    if (extracted) candidates.push(extracted);
  }

  if (typeof pjsWin.playerjsSubtitle === 'string' && pjsWin.playerjsSubtitle.trim()) {
    candidates.push(unescapeString(pjsWin.playerjsSubtitle.trim()));
  }

  const scripts = Array.from(doc.querySelectorAll<HTMLScriptElement>('script:not([src])'));
  for (const script of scripts) {
    const content = script.textContent || '';
    if (!content.includes('subtitle') && !content.includes('initCDN') && !content.includes('Playerjs')) {
      continue;
    }

    const subMatch = content.match(/(?:["']subtitle["']|\bsubtitle)\s*:\s*["']([^"']+)["']/);
    if (subMatch?.[1]) {
      candidates.push(unescapeString(subMatch[1]));
    }

    const lnsMatch = content.match(/(?:["']subtitle_lns["']|\bsubtitle_lns)\s*:\s*(\{[^}]+\})/);
    if (lnsMatch?.[1]) {
      try {
        const parsed = JSON.parse(unescapeString(lnsMatch[1])) as Record<string, string>;
        const converted = convertSubtitleLnsToPlayerJs(parsed);
        if (converted) candidates.push(converted);
      } catch {
        // Ignore malformed inline subtitle_lns JSON
      }
    }
  }

  return candidates.filter(Boolean).join(',');
}

function findPlayerJsVideo(doc: Document): HTMLVideoElement | null {
  const container = playerjsPlugin.detectContainer(doc);
  return playerjsPlugin.findVideo(container, doc);
}

let activeSuppressTeardown: (() => void) | null = null;

export const playerjsAdapter: IPlayerAdapter = {
  id: 'playerjs',
  priority: 80,

  detect(doc: Document, win: Window): boolean {
    return hasPlayerJsSignatures(doc, win);
  },

  getVideoElement(doc?: Document): HTMLVideoElement | null {
    const safeDoc = getSafeDoc(doc);
    if (!safeDoc) return null;
    return findPlayerJsVideo(safeDoc);
  },

  observeVideoElement(
    onVideoChange: (video: HTMLVideoElement | null) => void,
    doc?: Document
  ): () => void {
    return observeVideoElementChanges(findPlayerJsVideo, onVideoChange, doc);
  },

  async extractTracks(doc?: Document, win?: Window): Promise<SubtitleTrackResult> {
    const safeDoc = getSafeDoc(doc);
    const safeWin = getSafeWin(win);
    if (!safeDoc || !safeWin) return {};

    const baseHref = safeWin.location?.href;
    const manifestString = collectPlayerJsManifestString(safeDoc, safeWin);

    if (manifestString) {
      const parsedTracks = parsePlayerJsSubtitleString(manifestString, baseHref);
      if (parsedTracks.length > 0) {
        const availableTracks: AvailableTrackOption[] = parsedTracks.map((t, idx) => ({
          label: t.label,
          language: t.language || 'auto',
          url: t.url,
          active: idx === 0
        }));

        // Prefer non-Russian/non-Ukrainian original track first if multiple tracks exist
        const primaryTrack =
          parsedTracks.find((t) => {
            const lang = t.language ? detectLanguageFromLabel(t.language) : '';
            return lang === 'en' || /\b(eng|english|orig|ориг)\b/i.test(t.label);
          }) ?? parsedTracks[0];

        let primaryCues: SubtitleCue[] | undefined;
        let detectedLang = primaryTrack.language || 'auto';

        // Download directly in frame context so browser passes CDN Referer & cookies
        const rawText = await fetchSubtitleTextInFrame(primaryTrack.url, baseHref);
        if (isValidCueBody(rawText)) {
          const cues = parseSubtitles(rawText);
          if (cues.length > 0) {
            primaryCues = cues;
            detectedLang =
              (primaryTrack.language ? detectLanguageFromLabel(primaryTrack.language) : '') ||
              detectLanguageFromLabelAndCues(`${primaryTrack.label} ${primaryTrack.url}`, cues, 'en');
          }
        }

        return {
          ...(primaryCues ? { primaryCues } : {}),
          primaryMeta: {
            url: primaryTrack.url,
            label: primaryTrack.label,
            lang: detectedLang,
            language: detectedLang,
            source: 'playerjs',
            availableTracks
          },
          availableTracks: availableTracks.map((t) => ({
            ...t,
            active: t.url === primaryTrack.url
          }))
        };
      }
    }

    // Fallback: scan video.textTracks / <track> elements inside PlayerJS frame
    return extractTracksFromVideoElement(findPlayerJsVideo(safeDoc), {
      sourceName: 'playerjs',
      baseHref
    });
  },

  setNativeCaptionsHidden(hidden: boolean, activeCue?: ActiveCueSnapshot): void {
    const safeDoc = getSafeDoc();
    if (!safeDoc) return;
    const container =
      playerjsPlugin.detectContainer(safeDoc) ?? safeDoc.body ?? safeDoc.documentElement;
    if (!container) return;

    activeSuppressTeardown?.();
    activeSuppressTeardown = null;

    if (playerjsPlugin.suppressNativeCaptions) {
      const teardown = playerjsPlugin.suppressNativeCaptions(container, hidden, activeCue);
      activeSuppressTeardown = hidden ? teardown : null;
    }
  },

  getMountContainer(doc?: Document): HTMLElement | null {
    const safeDoc = getSafeDoc(doc);
    if (!safeDoc) return null;
    const container = playerjsPlugin.detectContainer(safeDoc);
    const video = findPlayerJsVideo(safeDoc);
    return resolveMountHostContainer(container, video, safeDoc);
  },

  async selectTrack(trackIdOrUrl: string, doc?: Document): Promise<SubtitleTrackResult | null> {
    const safeDoc = getSafeDoc(doc);
    const baseHref = typeof window !== 'undefined' ? window.location.href : undefined;
    if (trackIdOrUrl.startsWith('http') || trackIdOrUrl.startsWith('/') || trackIdOrUrl.includes('.vtt') || trackIdOrUrl.includes('.srt')) {
      const rawText = await fetchSubtitleTextInFrame(trackIdOrUrl, baseHref);
      if (isValidCueBody(rawText)) {
        const cues = parseSubtitles(rawText);
        if (cues.length > 0) {
          const lang = detectLanguageFromLabelAndCues(trackIdOrUrl, cues, 'en');
          return {
            primaryCues: cues,
            primaryMeta: {
              url: trackIdOrUrl,
              lang,
              language: lang,
              source: 'playerjs'
            }
          };
        }
      }
    }
    if (safeDoc && playerjsPlugin.selectTrackInPage) {
      playerjsPlugin.selectTrackInPage(trackIdOrUrl);
    }
    return null;
  },

  initMainWorldProbe(ctx) {
    return playerjsPlugin.initMainWorldProbe ? playerjsPlugin.initMainWorldProbe(ctx) : () => {};
  }
};

registerPlayerAdapter(playerjsAdapter);
