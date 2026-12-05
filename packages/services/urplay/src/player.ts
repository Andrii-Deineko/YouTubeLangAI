import {
  SHADOW_HOST_ID,
  type ActiveCueSnapshot,
  type PlayerPlugin
} from '@langai/contracts';

export const URPLAY_CHROME_SUPPRESSION_STYLE_ID = 'langai-urplay-chrome-suppression';
const URPLAY_CAPTIONS_STYLE_ID = 'langai-urplay-captions-suppression';
const URPLAY_CHROME_ATTR = 'data-langai-chrome';

const URPLAY_CONTAINER_SELECTORS = [
  'figure[class*="playerContainer"]',
  'div[class*="playerContainer"]',
  'div[class*="c-player"]'
] as const;

const URPLAY_CHROME_SUPPRESSION_CSS = `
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
`;

const savedNativeControlsMap = new WeakMap<HTMLVideoElement, boolean>();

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

function detectUrPlayContainer(root?: ParentNode): HTMLElement | null {
  const searchRoot: ParentNode | null =
    root ?? (typeof document !== 'undefined' ? document : null);
  if (!searchRoot) return null;

  for (const selector of URPLAY_CONTAINER_SELECTORS) {
    const matches = Array.from(searchRoot.querySelectorAll<HTMLElement>(selector));
    for (const el of matches) {
      if (el.classList.contains('jwplayer') || el.querySelector('.jwplayer')) {
        continue;
      }
      const video = el.querySelector<HTMLVideoElement>('video');
      if (video && video.isConnected) {
        return el;
      }
    }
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
    _container: HTMLElement,
    suppress: boolean,
    _activeCue?: ActiveCueSnapshot
  ): () => void {
    setStyleTag(URPLAY_CAPTIONS_STYLE_ID, URPLAY_CAPTIONS_SUPPRESSION_CSS, suppress);
    if (!suppress) return () => {};
    return () => {
      setStyleTag(URPLAY_CAPTIONS_STYLE_ID, URPLAY_CAPTIONS_SUPPRESSION_CSS, false);
    };
  },

  canReplaceChrome(container: HTMLElement): boolean {
    if (container.classList.contains('jwplayer')) return false;
    const video = container.querySelector<HTMLVideoElement>('video');
    return Boolean(video && video.isConnected);
  },

  suppressNativeChrome(container: HTMLElement, suppress: boolean): () => void {
    const teardown = (): void => {
      container.removeAttribute(URPLAY_CHROME_ATTR);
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

    return teardown;
  }
};
