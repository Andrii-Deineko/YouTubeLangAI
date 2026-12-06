import type { IPlayerAdapter, SubtitleTrackResult } from '@langai/contracts';
import { createCssCaptionSuppressor } from '../shared/cssSuppression';
import {
  findBestVideo,
  findTightVideoContainer,
  selectHtml5TextTrack
} from '../shared/dom';
import { registerPlayerAdapter } from './registry';
import {
  extractTracksFromVideoElement,
  getSafeDoc,
  getSafeWin,
  observeVideoElementChanges,
  resolveMountHostContainer
} from './shared/textTracks';

const GENERIC_HTML5_SUPPRESSION_CSS = `
.art-subtitle,
video::cue {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}
`;

const genericHtml5Suppressor = createCssCaptionSuppressor(
  'langai-generic-html5-captions-suppression',
  GENERIC_HTML5_SUPPRESSION_CSS
);

function hasReadyVideoWithTracks(doc: Document): boolean {
  const videos = Array.from(doc.querySelectorAll<HTMLVideoElement>('video'));
  return videos.some((video) => {
    const hasDimensionsOrData = video.videoWidth > 0 || video.readyState >= 1;
    const hasTrackOrTextTracks =
      video.querySelectorAll('track').length > 0 || (video.textTracks?.length ?? 0) > 0;
    return hasDimensionsOrData && hasTrackOrTextTracks;
  });
}

function findGenericHtml5Video(doc: Document): HTMLVideoElement | null {
  return findBestVideo(doc);
}

export const genericHtml5Adapter: IPlayerAdapter = {
  id: 'generic-html5',
  priority: 10,

  detect(doc: Document, _win: Window): boolean {
    return hasReadyVideoWithTracks(doc);
  },

  getVideoElement(doc?: Document): HTMLVideoElement | null {
    const safeDoc = getSafeDoc(doc);
    if (!safeDoc) return null;
    return findGenericHtml5Video(safeDoc);
  },

  observeVideoElement(
    onVideoChange: (video: HTMLVideoElement | null) => void,
    doc?: Document
  ): () => void {
    return observeVideoElementChanges(findGenericHtml5Video, onVideoChange, doc);
  },

  async extractTracks(doc?: Document, win?: Window): Promise<SubtitleTrackResult> {
    const safeDoc = getSafeDoc(doc);
    const safeWin = getSafeWin(win);
    if (!safeDoc) return {};

    const video = findGenericHtml5Video(safeDoc);
    return extractTracksFromVideoElement(video, {
      sourceName: 'html5',
      baseHref: safeWin?.location?.href
    });
  },

  setNativeCaptionsHidden(hidden: boolean): void {
    genericHtml5Suppressor.setEnabled(hidden);
  },

  getMountContainer(doc?: Document): HTMLElement | null {
    const safeDoc = getSafeDoc(doc);
    if (!safeDoc) return null;
    const video = findGenericHtml5Video(safeDoc);
    const container = video ? findTightVideoContainer(video) : null;
    return resolveMountHostContainer(container, video, safeDoc);
  },

  selectTrack(trackIdOrUrl: string, doc?: Document): void {
    const safeDoc = getSafeDoc(doc);
    if (!safeDoc) return;
    const videos = safeDoc.querySelectorAll<HTMLVideoElement>('video');
    selectHtml5TextTrack(videos, trackIdOrUrl);
  }
};

registerPlayerAdapter(genericHtml5Adapter);
