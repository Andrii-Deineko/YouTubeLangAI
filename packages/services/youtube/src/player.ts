import {
  POST_MESSAGE_SOURCE_ISOLATED,
  type ActiveCueSnapshot,
  type IsolatedToMainMessage,
  type PlayerCommandPayload,
  type PlayerControlAdapter,
  type PlayerPlugin
} from '@langai/contracts';

const YOUTUBE_NATIVE_CAPTIONS_STYLE_ID = 'langai-youtube-captions-suppression';
export const YOUTUBE_CHROME_SUPPRESSION_STYLE_ID = 'langai-youtube-chrome-suppression';
const YOUTUBE_CHROME_ATTR = 'data-langai-chrome';

const YOUTUBE_SUPPRESSION_CSS = `
.ytp-caption-window-container {
  display: none !important;
}
`;

const YOUTUBE_CHROME_SELECTORS = [
  '.ytp-chrome-bottom',
  '.ytp-chrome-top',
  '.ytp-gradient-bottom',
  '.ytp-gradient-top',
  '.ytp-bezel',
  '.ytp-bezel-text-hide',
  '.ytp-doubletap-ui',
  '.ytp-doubletap-ui-legacy',
  '.ytp-tooltip',
  '.ytp-settings-menu',
  '.ytp-Spinner'
] as const;

export const YOUTUBE_CHROME_SUPPRESSION_CSS = YOUTUBE_CHROME_SELECTORS.map(
  (sel) =>
    `#movie_player[${YOUTUBE_CHROME_ATTR}="integrated"]:not(.ad-showing):not(.ad-interrupting) ${sel}, .html5-video-player[${YOUTUBE_CHROME_ATTR}="integrated"]:not(.ad-showing):not(.ad-interrupting) ${sel}`
).join(',\n') + `\n{\n  opacity: 0 !important;\n  visibility: hidden !important;\n  pointer-events: none !important;\n}\n`;

function setYoutubeChromeStyleEnabled(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById(YOUTUBE_CHROME_SUPPRESSION_STYLE_ID);
  if (enabled) {
    if (!existing) {
      const styleEl = document.createElement('style');
      styleEl.id = YOUTUBE_CHROME_SUPPRESSION_STYLE_ID;
      styleEl.textContent = YOUTUBE_CHROME_SUPPRESSION_CSS;
      (document.head || document.documentElement).appendChild(styleEl);
    }
  } else if (existing) {
    const stillIntegrated = document.querySelector(`[${YOUTUBE_CHROME_ATTR}="integrated"]`);
    if (!stillIntegrated) {
      existing.remove();
    }
  }
}

function postYoutubeCommand(payload: PlayerCommandPayload): void {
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

export function setYoutubeNativeCaptionSuppression(enabled: boolean): void {
  if (typeof document === 'undefined') return;

  const existing = document.getElementById(YOUTUBE_NATIVE_CAPTIONS_STYLE_ID);
  if (enabled) {
    if (!existing) {
      const styleEl = document.createElement('style');
      styleEl.id = YOUTUBE_NATIVE_CAPTIONS_STYLE_ID;
      styleEl.textContent = YOUTUBE_SUPPRESSION_CSS;
      (document.head || document.documentElement).appendChild(styleEl);
    }
  } else if (existing) {
    existing.remove();
  }
}

function isExcludedYoutubeContainer(el: HTMLElement): boolean {
  if (el.id === 'inline-preview-player') {
    return true;
  }
  if (el.classList?.contains('ytp-player-minimized')) {
    return true;
  }
  if (typeof el.closest === 'function') {
    if (
      el.closest('ytd-miniplayer') ||
      el.closest('#inline-preview-player') ||
      el.closest('ytd-video-preview') ||
      el.closest('[hidden]')
    ) {
      return true;
    }
  }
  return false;
}

function detectYoutubeContainer(root?: ParentNode): HTMLElement | null {
  const searchRoot: ParentNode | null =
    root ?? (typeof document !== 'undefined' ? document : null);
  if (!searchRoot) return null;

  if (typeof searchRoot.querySelectorAll === 'function') {
    const watchCandidates = Array.from(
      searchRoot.querySelectorAll<HTMLElement>(
        'ytd-watch-flexy #movie_player, #full-bleed-container #movie_player, #player-container #movie_player'
      )
    );
    for (const candidate of watchCandidates) {
      if (!isExcludedYoutubeContainer(candidate)) {
        return candidate;
      }
    }

    const allPlayers = Array.from(
      searchRoot.querySelectorAll<HTMLElement>('#movie_player, .html5-video-player')
    );
    for (const candidate of allPlayers) {
      if (!isExcludedYoutubeContainer(candidate)) {
        return candidate;
      }
    }
  }

  return (
    searchRoot.querySelector<HTMLElement>('#movie_player') ??
    searchRoot.querySelector<HTMLElement>('.html5-video-player')
  );
}

/**
 * YouTube HTML5 player plugin encapsulating `#movie_player`, `ytp-autohide` state,
 * control bar bottom offset calculation, and native `.ytp-caption-window-container` suppression.
 */
export const youtubePlayerPlugin: PlayerPlugin = {
  id: 'youtube-html5',
  supportsChromeReplacement: true,

  detectContainer(root?: ParentNode): HTMLElement | null {
    return detectYoutubeContainer(root);
  },

  canReplaceChrome(container: HTMLElement, url: URL): boolean {
    if (/\/shorts\//i.test(url.pathname)) {
      return false;
    }
    if (isExcludedYoutubeContainer(container)) {
      return false;
    }
    const miniUi = container.querySelector<HTMLElement>('.ytp-miniplayer-ui');
    if (miniUi) {
      const rect = miniUi.getBoundingClientRect();
      const computed =
        typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
          ? window.getComputedStyle(miniUi)
          : miniUi.style;
      const opacityRaw = computed.opacity;
      const isVisiblyOpaque =
        opacityRaw === undefined || opacityRaw === '' || Number.parseFloat(String(opacityRaw)) > 0;
      if (
        computed.display !== 'none' &&
        computed.visibility !== 'hidden' &&
        isVisiblyOpaque &&
        rect.width > 0 &&
        rect.height > 0
      ) {
        return false;
      }
    }
    return true;
  },

  suppressNativeChrome(container: HTMLElement, suppress: boolean): () => void {
    if (suppress) {
      container.setAttribute(YOUTUBE_CHROME_ATTR, 'integrated');
      setYoutubeChromeStyleEnabled(true);
      return () => {
        container.removeAttribute(YOUTUBE_CHROME_ATTR);
        setYoutubeChromeStyleEnabled(false);
      };
    }

    container.removeAttribute(YOUTUBE_CHROME_ATTR);
    setYoutubeChromeStyleEnabled(false);
    return () => {};
  },

  createControlAdapter(video: HTMLVideoElement, _container: HTMLElement): PlayerControlAdapter {
    return {
      async play(): Promise<boolean> {
        postYoutubeCommand({ command: 'play' });
        if (video.paused) {
          try {
            await video.play();
          } catch {
            // Main-world API handles playback if direct call rejected
          }
        }
        return true;
      },
      pause(): void {
        postYoutubeCommand({ command: 'pause' });
        if (!video.paused) {
          try {
            video.pause();
          } catch {
            // Ignore direct pause errors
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
        postYoutubeCommand({ command: 'seek', value: clamped });
        try {
          video.currentTime = clamped;
        } catch {
          // Ignore optimistic seek errors
        }
        return true;
      },
      setVolume(volume0to1: number): void {
        const clamped = Math.max(0, Math.min(1, volume0to1));
        postYoutubeCommand({ command: 'setVolume', value: clamped });
        try {
          video.volume = clamped;
          if (clamped > 0 && video.muted) {
            video.muted = false;
            postYoutubeCommand({ command: 'setMuted', value: false });
          }
        } catch {
          // Ignore optimistic volume errors
        }
      },
      setMuted(muted: boolean): void {
        postYoutubeCommand({ command: 'setMuted', value: muted });
        try {
          video.muted = muted;
        } catch {
          // Ignore optimistic mute errors
        }
      },
      setQuality(qualityId: string): void {
        if (!qualityId) return;
        postYoutubeCommand({ command: 'setQuality', value: qualityId });
      },
      toggleTheaterMode(): void {
        postYoutubeCommand({ command: 'toggleTheater' });
      }
    };
  },

  findVideo(container: HTMLElement | null, root?: ParentNode): HTMLVideoElement | null {
    const target = container ?? detectYoutubeContainer(root);
    if (target) {
      const inside = target.querySelector<HTMLVideoElement>('video.html5-main-video, video');
      if (inside) return inside;
    }

    const searchRoot: ParentNode | null =
      root ?? (typeof document !== 'undefined' ? document : null);
    if (!searchRoot) return null;

    if (typeof searchRoot.querySelectorAll === 'function') {
      const videos = Array.from(
        searchRoot.querySelectorAll<HTMLVideoElement>('video.html5-main-video, video')
      );
      for (const video of videos) {
        if (
          typeof video.closest === 'function' &&
          video.closest('ytd-miniplayer, #inline-preview-player, ytd-video-preview, [hidden]')
        ) {
          continue;
        }
        return video;
      }
    }

    return searchRoot.querySelector<HTMLVideoElement>('video.html5-main-video, video');
  },

  isControlsHidden(container: HTMLElement): boolean {
    return container.classList.contains('ytp-autohide');
  },

  getSubtitleBottomOffset(container: HTMLElement): number {
    if (container.classList.contains('ytp-autohide')) {
      return 28;
    }

    const bottomControls =
      container.querySelector<HTMLElement>('.ytp-chrome-bottom') ??
      (typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>('.ytp-chrome-bottom')
        : null);

    const rectHeight = bottomControls ? bottomControls.getBoundingClientRect().height : 0;
    const offsetHeight = bottomControls?.offsetHeight ?? 0;
    const effectiveHeight = rectHeight > 0 ? rectHeight : offsetHeight > 0 ? offsetHeight : 48;

    return Math.max(68, effectiveHeight + 16);
  },

  suppressNativeCaptions(
    _container: HTMLElement,
    suppress: boolean,
    _activeCue?: ActiveCueSnapshot
  ): () => void {
    setYoutubeNativeCaptionSuppression(suppress);
    if (!suppress) {
      return () => {};
    }
    return () => {
      setYoutubeNativeCaptionSuppression(false);
    };
  }
};
