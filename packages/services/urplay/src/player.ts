import {
  SHADOW_HOST_ID,
  type ActiveCueSnapshot,
  type PlayerPlugin
} from '@langai/contracts';

export const URPLAY_CHROME_SUPPRESSION_STYLE_ID = 'langai-urplay-chrome-suppression';
const URPLAY_CAPTIONS_STYLE_ID = 'langai-urplay-captions-suppression';
const URPLAY_CHROME_ATTR = 'data-langai-chrome';
const URPLAY_UI_MARK_ATTR = 'data-langai-urplay-ui';
const URPLAY_CAPTIONS_ATTR = 'data-langai-urplay-captions';

const URPLAY_CONTAINER_SELECTORS = [
  'figure[class*="playerContainer"]',
  'div[class*="playerContainer"]',
  'div[class*="c-player"]',
  'figure[class*="player" i]',
  'div[class*="player" i]',
  '[data-testid*="player" i]',
  '.video-js',
  '.shaka-video-container',
  '[class*="videoContainer" i]',
  '[class*="videoWrapper" i]'
] as const;

const URPLAY_CHROME_SUPPRESSION_CSS = `
[${URPLAY_CHROME_ATTR}="integrated"]:fullscreen,
[${URPLAY_CHROME_ATTR}="integrated"]:-webkit-full-screen {
  width: 100% !important;
  height: 100% !important;
  max-width: none !important;
  max-height: none !important;
  inset: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  background: #000 !important;
}
[${URPLAY_CHROME_ATTR}="integrated"]:fullscreen video,
[${URPLAY_CHROME_ATTR}="integrated"]:-webkit-full-screen video {
  width: 100% !important;
  height: 100% !important;
  max-width: 100% !important;
  max-height: 100% !important;
  object-fit: contain !important;
}
[${URPLAY_CHROME_ATTR}="integrated"] [${URPLAY_UI_MARK_ATTR}="true"],
[${URPLAY_CHROME_ATTR}="integrated"] [class*="control" i]:not(#${SHADOW_HOST_ID}):not(:has(video)),
[${URPLAY_CHROME_ATTR}="integrated"] [class*="Control" i]:not(#${SHADOW_HOST_ID}):not(:has(video)),
[${URPLAY_CHROME_ATTR}="integrated"] [class*="overlay" i]:not(#${SHADOW_HOST_ID}):not(:has(video)) {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}
`;

const URPLAY_CAPTIONS_SUPPRESSION_CSS = `
video::cue {
  opacity: 0 !important;
  visibility: hidden !important;
}
[${URPLAY_CAPTIONS_ATTR}="suppressed"] .vjs-text-track-display,
[${URPLAY_CAPTIONS_ATTR}="suppressed"] [class*="subtitle" i]:not(#${SHADOW_HOST_ID}):not(:has(video)),
[${URPLAY_CAPTIONS_ATTR}="suppressed"] [class*="caption" i]:not(#${SHADOW_HOST_ID}):not(:has(video)),
[${URPLAY_CAPTIONS_ATTR}="suppressed"] [class*="textTrack" i]:not(#${SHADOW_HOST_ID}):not(:has(video)) {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}
`;

interface UrPlayChromeObserverState {
  observer: MutationObserver;
  rafId: number | null;
}

const savedNativeControlsMap = new WeakMap<HTMLVideoElement, boolean>();
const savedTextTrackModesMap = new WeakMap<TextTrack, TextTrackMode>();
const chromeObservers = new WeakMap<HTMLElement, UrPlayChromeObserverState>();

function markUrPlayUiSiblings(container: HTMLElement): void {
  const video = container.querySelector<HTMLVideoElement>('video');
  if (!video || !video.parentElement) return;

  let current: HTMLElement | null = video;
  while (current && current !== container) {
    if (typeof current.removeAttribute === 'function') {
      current.removeAttribute(URPLAY_UI_MARK_ATTR);
    }
    const parent: HTMLElement | null = current.parentElement;
    if (!parent) break;
    for (const child of Array.from(parent.children)) {
      const el = child as HTMLElement;
      const containsVideo =
        el === current ||
        el === video ||
        (typeof el.contains === 'function' ? el.contains(video) : Boolean(el.querySelector('video')));
      if (containsVideo || el.id === SHADOW_HOST_ID) {
        if (typeof el.removeAttribute === 'function') {
          el.removeAttribute(URPLAY_UI_MARK_ATTR);
        }
        continue;
      }
      const tag = el.tagName.toLowerCase();
      if (tag === 'style' || tag === 'script') {
        continue;
      }
      el.setAttribute(URPLAY_UI_MARK_ATTR, 'true');
    }
    if (parent === container) break;
    current = parent;
  }
}

function unmarkUrPlayUiSiblings(container: HTMLElement): void {
  const marked = container.querySelectorAll<HTMLElement>(`[${URPLAY_UI_MARK_ATTR}]`);
  for (const el of Array.from(marked)) {
    el.removeAttribute(URPLAY_UI_MARK_ATTR);
  }
}

function suppressVideoTextTracks(container: HTMLElement, suppress: boolean): void {
  const videos = container.querySelectorAll<HTMLVideoElement>('video');
  for (const video of Array.from(videos)) {
    const tracks = video.textTracks;
    if (!tracks) continue;
    for (let i = 0; i < tracks.length; i += 1) {
      const track = tracks[i];
      if (!track) continue;
      if (suppress) {
        if (track.mode === 'showing') {
          if (!savedTextTrackModesMap.has(track)) {
            savedTextTrackModesMap.set(track, track.mode);
          }
          try {
            track.mode = 'hidden';
          } catch {
            // Ignore read-only textTrack mode
          }
        }
      } else if (savedTextTrackModesMap.has(track)) {
        const prev = savedTextTrackModesMap.get(track);
        savedTextTrackModesMap.delete(track);
        if (prev) {
          try {
            track.mode = prev;
          } catch {
            // Ignore restore errors
          }
        }
      }
    }
  }
}

function setStyleTag(id: string, css: string, enabled: boolean, guardSelector?: string): void {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById(id);
  if (enabled) {
    if (!existing) {
      const styleEl = document.createElement('style');
      styleEl.id = id;
      styleEl.textContent = css;
      (document.head || document.documentElement).appendChild(styleEl);
    }
  } else if (existing) {
    if (!guardSelector || !document.querySelector(guardSelector)) {
      existing.remove();
    }
  }
}

function isJwPlayerElement(el: HTMLElement): boolean {
  if (el.classList.contains('jwplayer')) return true;
  if (typeof el.querySelector === 'function' && el.querySelector('.jwplayer')) return true;
  if (typeof el.closest === 'function' && el.closest('.jwplayer')) return true;
  return false;
}

function findTightUrPlayVideoContainer(video: HTMLVideoElement): HTMLElement | null {
  const videoRect =
    typeof video.getBoundingClientRect === 'function'
      ? video.getBoundingClientRect()
      : { width: 0, height: 0 };
  let best: HTMLElement | null = video.parentElement;
  let curr: HTMLElement | null = video.parentElement;
  let depth = 0;

  while (curr && depth < 5) {
    const tag = curr.tagName?.toLowerCase();
    if (tag === 'body' || tag === 'html' || tag === 'main' || tag === 'article') {
      break;
    }
    if (isJwPlayerElement(curr)) {
      return null;
    }
    if (typeof curr.getBoundingClientRect === 'function' && videoRect.width > 0 && videoRect.height > 0) {
      const rect = curr.getBoundingClientRect();
      if (
        rect.width >= videoRect.width - 4 &&
        rect.height >= videoRect.height - 4 &&
        rect.width <= videoRect.width + 80 &&
        rect.height <= videoRect.height + 120
      ) {
        best = curr;
      } else {
        break;
      }
    } else {
      best = curr;
    }
    curr = curr.parentElement;
    depth += 1;
  }

  return best;
}

function detectUrPlayContainer(root?: ParentNode): HTMLElement | null {
  const searchRoot: ParentNode | null =
    root ?? (typeof document !== 'undefined' ? document : null);
  if (!searchRoot) return null;

  // If the page is currently fullscreen on a container holding <video>, prefer it
  // so the Shadow DOM HUD never disappears in fullscreen.
  if (typeof document !== 'undefined') {
    const fsEl = document.fullscreenElement as HTMLElement | null;
    if (fsEl && fsEl.tagName?.toLowerCase() !== 'video' && !isJwPlayerElement(fsEl)) {
      const fsVideo = fsEl.querySelector<HTMLVideoElement>('video');
      if (fsVideo && fsVideo.isConnected) {
        return fsEl;
      }
    }
  }

  for (const selector of URPLAY_CONTAINER_SELECTORS) {
    let matches: HTMLElement[] = [];
    try {
      matches = Array.from(searchRoot.querySelectorAll<HTMLElement>(selector));
    } catch {
      continue;
    }
    for (const el of matches) {
      if (isJwPlayerElement(el)) {
        continue;
      }
      const tag = el.tagName?.toLowerCase();
      if (tag === 'body' || tag === 'html' || tag === 'main') {
        continue;
      }
      const video = el.querySelector<HTMLVideoElement>('video');
      if (video && video.isConnected) {
        return el;
      }
    }
  }

  // Fallback: locate the active <video> and wrap its tight player container
  // so UR Play's hashed CSS-module class names never break integrated mode.
  const videos = Array.from(searchRoot.querySelectorAll<HTMLVideoElement>('video'));
  let bestVideo: HTMLVideoElement | null = null;
  let bestArea = -1;
  for (const v of videos) {
    if (!v.isConnected) continue;
    if (typeof v.closest === 'function' && v.closest('.jwplayer')) continue;
    const rect =
      typeof v.getBoundingClientRect === 'function'
        ? v.getBoundingClientRect()
        : { width: 0, height: 0 };
    const area = rect.width * rect.height;
    if (area > bestArea) {
      bestArea = area;
      bestVideo = v;
    }
  }
  if (bestVideo) {
    return findTightUrPlayVideoContainer(bestVideo);
  }

  return null;
}

function restoreVideoControls(container: HTMLElement): void {
  const videos = container.querySelectorAll<HTMLVideoElement>('video');
  for (const video of Array.from(videos)) {
    if (savedNativeControlsMap.has(video)) {
      const prev = savedNativeControlsMap.get(video);
      savedNativeControlsMap.delete(video);
      if (typeof prev === 'boolean') {
        video.controls = prev;
      }
    }
  }
}

export const urplayPlayerPlugin: PlayerPlugin = {
  id: 'urplay-html5',
  supportsChromeReplacement: true,

  detectContainer(root?: ParentNode): HTMLElement | null {
    return detectUrPlayContainer(root);
  },

  findVideo(container: HTMLElement | null, root?: ParentNode): HTMLVideoElement | null {
    const target = container ?? detectUrPlayContainer(root);
    if (!target) return null;
    const video = target.querySelector<HTMLVideoElement>('video');
    return video && video.isConnected ? video : null;
  },

  isControlsHidden(_container: HTMLElement): boolean {
    return false;
  },

  getSubtitleBottomOffset(_container: HTMLElement): number {
    return 56;
  },

  suppressNativeCaptions(
    container: HTMLElement,
    suppress: boolean,
    _activeCue?: ActiveCueSnapshot
  ): () => void {
    const teardown = (): void => {
      container.removeAttribute(URPLAY_CAPTIONS_ATTR);
      suppressVideoTextTracks(container, false);
      setStyleTag(
        URPLAY_CAPTIONS_STYLE_ID,
        URPLAY_CAPTIONS_SUPPRESSION_CSS,
        false,
        `[${URPLAY_CAPTIONS_ATTR}="suppressed"]`
      );
    };

    if (!suppress) {
      teardown();
      return () => {};
    }

    container.setAttribute(URPLAY_CAPTIONS_ATTR, 'suppressed');
    suppressVideoTextTracks(container, true);
    setStyleTag(URPLAY_CAPTIONS_STYLE_ID, URPLAY_CAPTIONS_SUPPRESSION_CSS, true);
    return teardown;
  },

  canReplaceChrome(container: HTMLElement): boolean {
    if (container.classList.contains('jwplayer')) return false;
    const video = container.querySelector<HTMLVideoElement>('video');
    return Boolean(video && video.isConnected);
  },

  suppressNativeChrome(container: HTMLElement, suppress: boolean): () => void {
    const teardown = (): void => {
      const existingObs = chromeObservers.get(container);
      if (existingObs) {
        if (existingObs.rafId !== null && typeof window !== 'undefined') {
          window.cancelAnimationFrame(existingObs.rafId);
        }
        existingObs.observer.disconnect();
        chromeObservers.delete(container);
      }
      container.removeAttribute(URPLAY_CHROME_ATTR);
      unmarkUrPlayUiSiblings(container);
      restoreVideoControls(container);
      setStyleTag(
        URPLAY_CHROME_SUPPRESSION_STYLE_ID,
        URPLAY_CHROME_SUPPRESSION_CSS,
        false,
        `[${URPLAY_CHROME_ATTR}="integrated"]`
      );
    };

    if (!suppress) {
      teardown();
      return () => {};
    }

    container.setAttribute(URPLAY_CHROME_ATTR, 'integrated');
    markUrPlayUiSiblings(container);
    const videos = container.querySelectorAll<HTMLVideoElement>('video');
    for (const video of Array.from(videos)) {
      if (!savedNativeControlsMap.has(video)) {
        savedNativeControlsMap.set(video, Boolean(video.controls));
      }
      if (video.controls) {
        video.controls = false;
      }
    }

    setStyleTag(URPLAY_CHROME_SUPPRESSION_STYLE_ID, URPLAY_CHROME_SUPPRESSION_CSS, true);

    if (!chromeObservers.has(container) && typeof MutationObserver !== 'undefined') {
      const state: UrPlayChromeObserverState = {
        rafId: null,
        observer: new MutationObserver(() => {
          if (state.rafId !== null || typeof window === 'undefined') return;
          state.rafId = window.requestAnimationFrame(() => {
            state.rafId = null;
            if (container.getAttribute(URPLAY_CHROME_ATTR) === 'integrated') {
              markUrPlayUiSiblings(container);
            }
          });
        })
      };
      state.observer.observe(container, { childList: true, subtree: true });
      chromeObservers.set(container, state);
    }

    return teardown;
  }
};
