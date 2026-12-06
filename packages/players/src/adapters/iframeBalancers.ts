import type { IPlayerAdapter, SubtitleTrackResult } from '@langai/contracts';
import { createCssCaptionSuppressor } from '../shared/cssSuppression';
import { findBestVideo, queryFirstSelector, selectHtml5TextTrack } from '../shared/dom';
import { registerPlayerAdapter } from './registry';
import {
  extractTracksFromVideoElement,
  getSafeDoc,
  getSafeWin,
  observeVideoElementChanges,
  resolveMountHostContainer
} from './shared/textTracks';

const BALANCER_CONTAINER_SELECTORS = [
  '#kodik-player',
  '.kodik-player',
  '[data-kodik]',
  '.kodik-video',
  '#alloha',
  '.alloha-player',
  '[data-alloha]',
  '#collaps',
  '.collaps-player',
  '[data-collaps]',
  '#videocdn',
  '.videocdn-player',
  '[data-videocdn]',
  '.player_box',
  '#player_wrapper',
  '.fp-player'
] as const;

const BALANCER_SUPPRESSION_CSS = `
video::cue,
.vjs-text-track-display,
.plyr__captions,
.jw-captions,
.fp-captions,
.kodik-captions,
.subtitles-container,
[class*="subtitle-overlay"],
[class*="captions-display"] {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}
`;

const balancerSuppressor = createCssCaptionSuppressor(
  'langai-balancer-captions-suppression',
  BALANCER_SUPPRESSION_CSS
);

const BALANCER_SIGNATURE_RE = /\b(kodik|alloha|collaps|videocdn|vcdn|makeplayer)\b/i;

function isInsideIframe(win: Window): boolean {
  try {
    return win !== win.top;
  } catch {
    return true;
  }
}

function hasBalancerSignatures(doc: Document, win: Window): boolean {
  if (queryFirstSelector(doc, BALANCER_CONTAINER_SELECTORS)) {
    return true;
  }

  const metaOrHtml = `${doc.documentElement?.className ?? ''} ${doc.body?.className ?? ''} ${doc.body?.id ?? ''}`;
  if (BALANCER_SIGNATURE_RE.test(metaOrHtml)) {
    return true;
  }

  const scripts = Array.from(doc.querySelectorAll<HTMLScriptElement>('script'));
  for (const script of scripts) {
    const src = script.src || '';
    const text = script.textContent || '';
    if (BALANCER_SIGNATURE_RE.test(src) || BALANCER_SIGNATURE_RE.test(text)) {
      return true;
    }
  }

  // Embedded iframe with a <video> and standard balancer shell (.video-js / .plyr / #player)
  if (isInsideIframe(win)) {
    const video = findBestVideo(doc);
    if (
      video &&
      (doc.querySelector('.video-js, .plyr, .jwplayer, #player, [data-player]') ||
        video.textTracks.length > 0 ||
        video.querySelector('track') !== null)
    ) {
      return true;
    }
  }

  return false;
}

function findBalancerContainer(doc: Document): HTMLElement | null {
  const direct = queryFirstSelector(doc, BALANCER_CONTAINER_SELECTORS);
  if (direct) return direct;

  return (
    doc.querySelector<HTMLElement>('.video-js, .plyr, .jwplayer, #player, [data-player]') ??
    null
  );
}

function findBalancerVideo(doc: Document): HTMLVideoElement | null {
  const container = findBalancerContainer(doc);
  if (container) {
    const inside = findBestVideo(container);
    if (inside) return inside;
  }
  return findBestVideo(doc);
}

export const iframeBalancersAdapter: IPlayerAdapter = {
  id: 'iframe-balancers',
  priority: 60,

  detect(doc: Document, win: Window): boolean {
    return hasBalancerSignatures(doc, win);
  },

  getVideoElement(doc?: Document): HTMLVideoElement | null {
    const safeDoc = getSafeDoc(doc);
    if (!safeDoc) return null;
    return findBalancerVideo(safeDoc);
  },

  observeVideoElement(
    onVideoChange: (video: HTMLVideoElement | null) => void,
    doc?: Document
  ): () => void {
    return observeVideoElementChanges(findBalancerVideo, onVideoChange, doc);
  },

  async extractTracks(doc?: Document, win?: Window): Promise<SubtitleTrackResult> {
    const safeDoc = getSafeDoc(doc);
    const safeWin = getSafeWin(win);
    if (!safeDoc) return {};

    const video = findBalancerVideo(safeDoc);
    return extractTracksFromVideoElement(video, {
      sourceName: 'iframe-balancer',
      baseHref: safeWin?.location?.href
    });
  },

  setNativeCaptionsHidden(hidden: boolean): void {
    balancerSuppressor.setEnabled(hidden);
  },

  getMountContainer(doc?: Document): HTMLElement | null {
    const safeDoc = getSafeDoc(doc);
    if (!safeDoc) return null;
    const container = findBalancerContainer(safeDoc);
    const video = findBalancerVideo(safeDoc);
    return resolveMountHostContainer(container, video, safeDoc);
  },

  selectTrack(trackIdOrUrl: string, doc?: Document): void {
    const safeDoc = getSafeDoc(doc);
    if (!safeDoc) return;
    const videos = safeDoc.querySelectorAll<HTMLVideoElement>('video');
    selectHtml5TextTrack(videos, trackIdOrUrl);
  }
};

registerPlayerAdapter(iframeBalancersAdapter);
