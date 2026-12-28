import {
  POST_MESSAGE_SOURCE_ISOLATED,
  POST_MESSAGE_SOURCE_MAIN,
  SHADOW_HOST_ID,
  type ActiveCueSnapshot,
  type AvailableTrackOption,
  type IsolatedToMainMessage,
  type MainToIsolatedMessage,
  type PlayerCommandPayload,
  type PlayerControlAdapter,
  type PlayerMainWorldContext,
  type PlayerPlugin,
  type PlayerQualityOption
} from '@langai/contracts';
import {
  cleanSubtitleText,
  convertSubtitleLnsToPlayerJs,
  detectLanguageFromLabelAndCues,
  isNonSubtitleUrl,
  isNonSubtitleVttContent,
  parsePlayerJsSubtitleString,
  parseSubtitles,
  unescapeString
} from '@langai/subtitle-kit';
import { createCssCaptionSuppressor } from '../shared/cssSuppression';
import { findBestVideo, isVideoVisible } from '../shared/dom';
import {
  extractSubtitleStringFromObject,
  getNativeFetch,
  isValidCueBody,
  subscribeNetworkSubtitles
} from '../probes/networkInterceptor';
import { subscribeSpaNavigation } from '../probes/spaNavigation';

const PLAYERJS_CONTAINER_SELECTORS = [
  '#oframecdnplayer',
  '[id^="oframe"]',
  '#cdnplayer',
  '[id*="cdnplayer"]',
  '.playerjs'
] as const;
export const PLAYERJS_CHROME_SUPPRESSION_STYLE_ID = 'langai-playerjs-chrome-suppression';
const PLAYERJS_CHROME_ATTR = 'data-langai-chrome';
const PLAYERJS_UI_MARK_ATTR = 'data-langai-pjs-ui';

const PLAYERJS_CHROME_SUPPRESSION_CSS = `
#cdnplayer:fullscreen,
#cdnplayer:-webkit-full-screen,
[${PLAYERJS_CHROME_ATTR}="integrated"]:fullscreen,
[${PLAYERJS_CHROME_ATTR}="integrated"]:-webkit-full-screen {
  width: 100% !important;
  height: 100% !important;
  max-width: none !important;
  max-height: none !important;
  inset: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  transform: none !important;
  background: #000 !important;
}
#cdnplayer:fullscreen #oframecdnplayer,
#cdnplayer:-webkit-full-screen #oframecdnplayer {
  width: 100% !important;
  height: 100% !important;
  max-width: none !important;
  max-height: none !important;
  position: relative !important;
  inset: 0 !important;
  left: 0 !important;
  top: 0 !important;
  transform: none !important;
}
#cdnplayer:fullscreen pjsdiv:has(video),
#cdnplayer:-webkit-full-screen pjsdiv:has(video),
[${PLAYERJS_CHROME_ATTR}="integrated"]:fullscreen pjsdiv:has(video),
[${PLAYERJS_CHROME_ATTR}="integrated"]:-webkit-full-screen pjsdiv:has(video),
[${PLAYERJS_CHROME_ATTR}="integrated"]:fullscreen > div:has(video),
[${PLAYERJS_CHROME_ATTR}="integrated"]:-webkit-full-screen > div:has(video) {
  width: 100% !important;
  height: 100% !important;
  max-width: 100% !important;
  max-height: 100% !important;
  left: 0 !important;
  top: 0 !important;
  transform: none !important;
}
#cdnplayer:fullscreen video,
#cdnplayer:-webkit-full-screen video,
[${PLAYERJS_CHROME_ATTR}="integrated"]:fullscreen video,
[${PLAYERJS_CHROME_ATTR}="integrated"]:-webkit-full-screen video {
  width: 100% !important;
  height: 100% !important;
  max-width: 100% !important;
  max-height: 100% !important;
  left: 0 !important;
  top: 0 !important;
  object-fit: contain !important;
}
#oframecdnplayer[${PLAYERJS_CHROME_ATTR}="integrated"] > pjsdiv:not(:has(video)),
#cdnplayer[${PLAYERJS_CHROME_ATTR}="integrated"] > pjsdiv:not(:has(video)),
[${PLAYERJS_CHROME_ATTR}="integrated"] [${PLAYERJS_UI_MARK_ATTR}="true"] {
  display: none !important;
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}
`;

interface ChromeObserverState {
  observer: MutationObserver;
  rafId: number | null;
}

const chromeObservers = new WeakMap<HTMLElement, ChromeObserverState>();

function setPlayerJsChromeStyleEnabled(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById(PLAYERJS_CHROME_SUPPRESSION_STYLE_ID);
  if (enabled) {
    if (!existing) {
      const styleEl = document.createElement('style');
      styleEl.id = PLAYERJS_CHROME_SUPPRESSION_STYLE_ID;
      styleEl.textContent = PLAYERJS_CHROME_SUPPRESSION_CSS;
      (document.head || document.documentElement).appendChild(styleEl);
    }
  } else if (existing) {
    const stillActive = document.querySelector(`[${PLAYERJS_CHROME_ATTR}="integrated"]`);
    if (!stillActive) {
      existing.remove();
    }
  }
}

function markPlayerJsUiChildren(container: HTMLElement): void {
  const video = container.querySelector<HTMLVideoElement>('video');
  if (!video || !video.parentElement) {
    for (const child of Array.from(container.children)) {
      const el = child as HTMLElement;
      if (el.id === SHADOW_HOST_ID) continue;
      if (el.tagName.toLowerCase() !== 'pjsdiv') continue;
      if (el.querySelector('video')) {
        el.removeAttribute(PLAYERJS_UI_MARK_ATTR);
      } else {
        el.setAttribute(PLAYERJS_UI_MARK_ATTR, 'true');
      }
    }
    return;
  }

  // Walk from <video> up to container: at every nesting level, mark all sibling
  // UI layers (pjsdiv/controls/overlays) that do not contain <video> or our HUD host.
  let current: HTMLElement | null = video;
  while (current && current !== container) {
    if (typeof current.removeAttribute === 'function') {
      current.removeAttribute(PLAYERJS_UI_MARK_ATTR);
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
          el.removeAttribute(PLAYERJS_UI_MARK_ATTR);
        }
        continue;
      }
      const tag = el.tagName.toLowerCase();
      if (tag === 'style' || tag === 'script') {
        continue;
      }
      el.setAttribute(PLAYERJS_UI_MARK_ATTR, 'true');
    }
    if (parent === container) break;
    current = parent;
  }
}

function unmarkPlayerJsUiChildren(container: HTMLElement): void {
  const marked = container.querySelectorAll<HTMLElement>(`[${PLAYERJS_UI_MARK_ATTR}]`);
  for (const el of Array.from(marked)) {
    el.removeAttribute(PLAYERJS_UI_MARK_ATTR);
  }
}

function postPlayerJsCommand(payload: PlayerCommandPayload): void {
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

interface PlayerJsApiInstance {
  api?: (command: string, value?: unknown) => unknown;
}

function findPlayerJsApiInstance(): PlayerJsApiInstance | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as Record<string, unknown>;
  const globalList = win.pljssglobal;
  if (Array.isArray(globalList)) {
    for (const item of globalList) {
      if (item && typeof item === 'object' && typeof (item as PlayerJsApiInstance).api === 'function') {
        return item as PlayerJsApiInstance;
      }
    }
  }
  const direct = win.player;
  if (direct && typeof direct === 'object' && typeof (direct as PlayerJsApiInstance).api === 'function') {
    return direct as PlayerJsApiInstance;
  }
  return null;
}

function parseStreamsQualities(streams: string): PlayerQualityOption[] {
  const out: PlayerQualityOption[] = [];
  const seen = new Set<string>();
  const re = /\[([^\]]+)\]/g;
  let match: RegExpExecArray | null = re.exec(streams);
  while (match) {
    const label = match[1]?.trim();
    if (label && !seen.has(label)) {
      seen.add(label);
      const heightMatch = label.match(/(\d{3,4})/);
      out.push({
        id: label,
        label,
        ...(heightMatch ? { height: Number.parseInt(heightMatch[1], 10) } : {})
      });
    }
    match = re.exec(streams);
  }
  return out;
}

function readPlayerJsQualities(inst: PlayerJsApiInstance | null): PlayerQualityOption[] {
  if (inst && typeof inst.api === 'function') {
    try {
      const raw = inst.api('qualities');
      const current = inst.api('quality');
      const currentStr = typeof current === 'string' ? current : '';
      if (Array.isArray(raw)) {
        const out: PlayerQualityOption[] = [];
        for (const item of raw) {
          const label = typeof item === 'string' ? item.trim() : '';
          if (!label) continue;
          const heightMatch = label.match(/(\d{3,4})/);
          out.push({
            id: label,
            label,
            ...(heightMatch ? { height: Number.parseInt(heightMatch[1], 10) } : {}),
            active: currentStr === label
          });
        }
        if (out.length > 0) return out;
      }
    } catch {
      // Ignore API read errors
    }
  }
  if (typeof window !== 'undefined') {
    const cdnInfo = (window as unknown as { CDNPlayerInfo?: { streams?: unknown } }).CDNPlayerInfo;
    if (typeof cdnInfo?.streams === 'string' && cdnInfo.streams.includes('[')) {
      return parseStreamsQualities(cdnInfo.streams);
    }
  }
  return [];
}

const PLAYERJS_SUPPRESSION_CSS = `
.pjs-subtitles,
.playerjs-subtitles,
video::cue {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}
`;

const playerJsSuppressor = createCssCaptionSuppressor(
  'langai-playerjs-captions-suppression',
  PLAYERJS_SUPPRESSION_CSS
);

const PLAYER_UI_NOISE_RE =
  /^(?:\d{1,2}:\d{2}(?::\d{2})?(?:\s*\/\s*\d{1,2}:\d{2}(?::\d{2})?)?|\d{1,4}[pPkK]?|\d+(?:\.\d+)?[xх%]|hd|full\s*hd|uhd|auto|авто|off|выкл|вкл|on|cc|sub|subs|субтитры|звук|качество|скорость)$/i;

const hiddenNativeNodes = new Set<HTMLElement>();
const knownSubtitleContainers = new Set<HTMLElement>();

interface SuppressionObserverState {
  observer: MutationObserver;
  rafId: number | null;
  latestActiveCue: ActiveCueSnapshot | undefined;
}

const activeObservers = new WeakMap<HTMLElement, SuppressionObserverState>();

/**
 * Restores visibility on all native PlayerJS elements previously hidden.
 */
export function restorePlayerJsNativeNodes(): void {
  hiddenNativeNodes.forEach((el) => {
    try {
      el.style.removeProperty('visibility');
      el.style.removeProperty('opacity');
    } catch {
      // Element might be disconnected
    }
  });
  hiddenNativeNodes.clear();
  knownSubtitleContainers.clear();
}

function normalizeForSubMatch(text: string): string {
  return cleanSubtitleText(text)
    .toLowerCase()
    .replace(/[\u2018\u2019\u201A\u201B`]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F«»]/g, '"')
    .replace(/[\u2013\u2014\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripPunctuationForSubMatch(text: string): string {
  return normalizeForSubMatch(text)
    .replace(/[.,/#!$%^&*;:{}=\-_`~()?"'«»[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function collectActiveSubtitleLines(activeCue?: ActiveCueSnapshot): Set<string> {
  const activeLines = new Set<string>();

  const addString = (raw: string | undefined): void => {
    if (!raw) return;
    const full = normalizeForSubMatch(raw);
    if (full.length >= 2) {
      activeLines.add(full);
      const noDash = full.replace(/^[-–—•*]\s*/, '').trim();
      if (noDash.length >= 2) {
        activeLines.add(noDash);
      }
    }
    const lines = raw.split(/\r?\n|<br\s*\/?>/i);
    if (lines.length > 1) {
      for (const line of lines) {
        const norm = normalizeForSubMatch(line);
        if (norm.length >= 2) {
          activeLines.add(norm);
          const noDashLine = norm.replace(/^[-–—•*]\s*/, '').trim();
          if (noDashLine.length >= 2) {
            activeLines.add(noDashLine);
          }
        }
      }
    }
  };

  if (activeCue) {
    addString(activeCue.primaryText);
    addString(activeCue.secondaryText);
  }

  return activeLines;
}

function resolveSearchRoot(playerContainer: HTMLElement): HTMLElement {
  if (
    playerContainer.id === 'oframecdnplayer' ||
    playerContainer.id === 'cdnplayer' ||
    playerContainer.querySelector('pjsdiv')
  ) {
    return playerContainer;
  }
  if (typeof document !== 'undefined') {
    const oframe = document.querySelector<HTMLElement>('#oframecdnplayer, #cdnplayer');
    if (oframe) return oframe;
  }
  return playerContainer;
}

/**
 * Hides PlayerJS (`<pjsdiv>`) native subtitles with strict UI safety guards.
 * Uses an early return for already-matched containers and relies strictly on the
 * current `activeCue` snapshot (no fallback to `currentCues[0]` during cue pauses).
 */
export function syncPlayerJsSubtitles(
  playerContainer: HTMLElement,
  overlayEnabled: boolean,
  activeCue?: ActiveCueSnapshot
): void {
  if (!overlayEnabled) {
    restorePlayerJsNativeNodes();
    return;
  }

  if (typeof document === 'undefined') {
    return;
  }

  const searchRoot = resolveSearchRoot(playerContainer);
  const playerRect = searchRoot.getBoundingClientRect();
  if (playerRect.width === 0 || playerRect.height === 0) {
    return;
  }

  const activeLines = collectActiveSubtitleLines(activeCue);
  const cleanActiveLines: string[] = [];
  for (const line of activeLines) {
    const clean = stripPunctuationForSubMatch(line);
    if (clean.length >= 2) {
      cleanActiveLines.push(clean);
    }
  }
  const cleanActiveSet = new Set<string>(cleanActiveLines);

  const pjsNodes = searchRoot.querySelectorAll('pjsdiv');
  const matchedNodes = new Set<HTMLElement>();

  // Keep previously confirmed subtitle nodes hidden while overlay is enabled
  knownSubtitleContainers.forEach((el) => {
    if (!el.isConnected) {
      knownSubtitleContainers.delete(el);
    } else {
      matchedNodes.add(el);
    }
  });

  pjsNodes.forEach((node) => {
    const el = node as HTMLElement;
    if (matchedNodes.has(el)) return;

    // Guard 1: Must NOT contain video, iframe, canvas, button, input, svg, img, a
    if (el.querySelector('video, iframe, canvas, button, input, svg, img, a')) {
      return;
    }

    // Guard 2: Neither el nor any ancestor up to searchRoot/body can have
    // cursor: pointer (buttons/menu items) or overflow-y: auto / scroll (dropdown menus)
    const selfStyle =
      typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
        ? window.getComputedStyle(el)
        : el.style;
    if (selfStyle.cursor === 'pointer') {
      return;
    }

    let hasPointerEventsNone = selfStyle.pointerEvents === 'none';
    let curr: HTMLElement | null = el.parentElement;
    let isBlockedByAncestor = false;

    while (curr && curr !== searchRoot && curr !== document.body && curr !== document.documentElement) {
      const style =
        typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
          ? window.getComputedStyle(curr)
          : curr.style;
      if (
        style.cursor === 'pointer' ||
        style.overflowY === 'auto' ||
        style.overflowY === 'scroll' ||
        style.overflow === 'auto' ||
        style.overflow === 'scroll'
      ) {
        isBlockedByAncestor = true;
        break;
      }
      if (style.pointerEvents === 'none') {
        hasPointerEventsNone = true;
      }
      curr = curr.parentElement;
    }

    if (isBlockedByAncestor) {
      return;
    }

    // Guard 3: Bottom control bar and height checks
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      return;
    }

    if (rect.top >= playerRect.bottom - 46) {
      return;
    }

    if (rect.height >= playerRect.height * 0.4) {
      return;
    }

    // Condition 3: Normalized text analysis (using textContent only, NO innerHTML)
    const rawText = (el.textContent || '').trim();
    const normText = normalizeForSubMatch(rawText);
    if (normText.length < 2) {
      return;
    }

    const noDash = normText.replace(/^[-–—•*]\s*/, '').trim();
    const cleanNorm = stripPunctuationForSubMatch(normText);

    // 3a. Exact or split-cue containment match against active cue lines
    let isTextMatch =
      activeLines.has(normText) ||
      (noDash.length >= 2 && activeLines.has(noDash)) ||
      (cleanNorm.length >= 2 && cleanActiveSet.has(cleanNorm));

    if (!isTextMatch && cleanNorm.length >= 6 && cleanActiveLines.length > 0) {
      isTextMatch = cleanActiveLines.some(
        (active) =>
          active.length >= 6 &&
          (cleanNorm.includes(active) || active.includes(cleanNorm))
      );
    }

    if (isTextMatch) {
      matchedNodes.add(el);
      if (!el.querySelector('pjsdiv')) {
        knownSubtitleContainers.add(el);
      }
      return;
    }

    // 3b. Structural PlayerJS subtitle layer fallback (handles different track language)
    if (
      hasPointerEventsNone &&
      !PLAYER_UI_NOISE_RE.test(normText) &&
      /[a-zA-Z\u0400-\u04FF\u00C0-\u024F]{2,}/.test(normText)
    ) {
      const centerX = rect.left + rect.width / 2;
      const playerCenterX = playerRect.left + playerRect.width / 2;
      const isHorizontallyCentered = Math.abs(centerX - playerCenterX) <= playerRect.width * 0.22;
      const isInLowerHalf = rect.bottom >= playerRect.top + playerRect.height * 0.52;
      const isCenterAligned = selfStyle.textAlign === 'center' || isHorizontallyCentered;

      if (isCenterAligned && isInLowerHalf && !el.querySelector('pjsdiv')) {
        matchedNodes.add(el);
        knownSubtitleContainers.add(el);
      }
    }
  });

  // 1. Restore elements that no longer match
  hiddenNativeNodes.forEach((el) => {
    if (!matchedNodes.has(el)) {
      try {
        el.style.removeProperty('visibility');
        el.style.removeProperty('opacity');
      } catch {
        // disconnected
      }
      hiddenNativeNodes.delete(el);
    }
  });

  // 2. Hide matched elements
  matchedNodes.forEach((el) => {
    if (!hiddenNativeNodes.has(el)) {
      el.style.setProperty('visibility', 'hidden', 'important');
      el.style.setProperty('opacity', '0', 'important');
      hiddenNativeNodes.add(el);
    }
  });
}

function stopObserverForContainer(container: HTMLElement): void {
  const state = activeObservers.get(container);
  if (!state) return;
  if (state.rafId !== null && typeof window !== 'undefined') {
    window.cancelAnimationFrame(state.rafId);
  }
  state.observer.disconnect();
  activeObservers.delete(container);
}

function detectPlayerJsContainer(root?: ParentNode): HTMLElement | null {
  const searchRoot: ParentNode | null =
    root ?? (typeof document !== 'undefined' ? document : null);
  if (!searchRoot) return null;

  for (const selector of PLAYERJS_CONTAINER_SELECTORS) {
    const matches = Array.from(searchRoot.querySelectorAll<HTMLElement>(selector));
    const withVisibleVideo = matches.find((el) => {
      const v = el.querySelector<HTMLVideoElement>('video');
      return v ? isVideoVisible(v) : false;
    });
    if (withVisibleVideo) return withVisibleVideo;
    if (matches[0]) return matches[0];
  }

  const pjsNode = searchRoot.querySelector<HTMLElement>('pjsdiv');
  if (pjsNode && typeof pjsNode.closest === 'function') {
    const ancestor = pjsNode.closest<HTMLElement>('[id^="oframe"], #player-placeholder, #player, [data-player]');
    if (ancestor) return ancestor;
  }

  return null;
}

export const playerjsPlugin: PlayerPlugin = {
  id: 'playerjs',
  displayName: 'PlayerJS',
  supportsChromeReplacement: true,

  detectContainer(root?: ParentNode): HTMLElement | null {
    return detectPlayerJsContainer(root);
  },

  canReplaceChrome(container: HTMLElement): boolean {
    const video = container.querySelector<HTMLVideoElement>('video');
    if (!video || !video.isConnected) {
      return false;
    }
    const containerRect = container.getBoundingClientRect();
    const minAdWidth = containerRect.width > 0 ? Math.max(120, containerRect.width * 0.4) : 120;
    const minAdHeight = containerRect.height > 0 ? Math.max(120, containerRect.height * 0.4) : 120;
    const iframes = container.querySelectorAll<HTMLIFrameElement>('iframe');
    for (const iframe of Array.from(iframes)) {
      const rect = iframe.getBoundingClientRect();
      const computed =
        typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
          ? window.getComputedStyle(iframe)
          : iframe.style;
      if (
        computed.display !== 'none' &&
        computed.visibility !== 'hidden' &&
        computed.pointerEvents !== 'none' &&
        rect.width >= minAdWidth &&
        rect.height >= minAdHeight
      ) {
        return false;
      }
    }
    return true;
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
      container.removeAttribute(PLAYERJS_CHROME_ATTR);
      unmarkPlayerJsUiChildren(container);
      setPlayerJsChromeStyleEnabled(false);
    };

    if (!suppress) {
      teardown();
      return () => {};
    }

    container.setAttribute(PLAYERJS_CHROME_ATTR, 'integrated');
    markPlayerJsUiChildren(container);
    setPlayerJsChromeStyleEnabled(true);

    if (!chromeObservers.has(container) && typeof MutationObserver !== 'undefined') {
      const state: ChromeObserverState = {
        rafId: null,
        observer: new MutationObserver(() => {
          if (state.rafId !== null || typeof window === 'undefined') return;
          state.rafId = window.requestAnimationFrame(() => {
            state.rafId = null;
            if (container.getAttribute(PLAYERJS_CHROME_ATTR) === 'integrated') {
              markPlayerJsUiChildren(container);
            }
          });
        })
      };
      state.observer.observe(container, { childList: true, subtree: true });
      chromeObservers.set(container, state);
    }

    return teardown;
  },

  createControlAdapter(video: HTMLVideoElement, _container: HTMLElement): PlayerControlAdapter {
    return {
      async play(): Promise<boolean> {
        postPlayerJsCommand({ command: 'play' });
        if (video.paused) {
          try {
            await video.play();
          } catch {
            // PlayerJS API may handle play
          }
        }
        return true;
      },
      pause(): void {
        postPlayerJsCommand({ command: 'pause' });
        if (!video.paused) {
          try {
            video.pause();
          } catch {
            // Ignore pause errors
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
        postPlayerJsCommand({ command: 'seek', value: clamped });
        try {
          video.currentTime = clamped;
        } catch {
          // Ignore seek errors
        }
        return true;
      },
      setVolume(volume0to1: number): void {
        const clamped = Math.max(0, Math.min(1, volume0to1));
        postPlayerJsCommand({ command: 'setVolume', value: clamped });
        try {
          video.volume = clamped;
          if (clamped > 0 && video.muted) {
            video.muted = false;
            postPlayerJsCommand({ command: 'setMuted', value: false });
          }
        } catch {
          // Ignore volume errors
        }
      },
      setMuted(muted: boolean): void {
        postPlayerJsCommand({ command: 'setMuted', value: muted });
        try {
          video.muted = muted;
        } catch {
          // Ignore mute errors
        }
      },
      setQuality(qualityId: string): void {
        if (!qualityId) return;
        postPlayerJsCommand({ command: 'setQuality', value: qualityId });
      },
      async toggleFullscreen(): Promise<void> {
        if (typeof document === 'undefined') return;
        const doc = document as Document & {
          webkitFullscreenElement?: Element | null;
          webkitExitFullscreen?: () => Promise<void> | void;
        };
        const target = _container as HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        };
        try {
          if (doc.fullscreenElement || doc.webkitFullscreenElement) {
            if (typeof doc.exitFullscreen === 'function') {
              await doc.exitFullscreen();
            } else if (typeof doc.webkitExitFullscreen === 'function') {
              await doc.webkitExitFullscreen();
            }
          } else if (typeof target.requestFullscreen === 'function') {
            await target.requestFullscreen();
          } else if (typeof target.webkitRequestFullscreen === 'function') {
            await target.webkitRequestFullscreen();
          }
        } catch {
          // Ignore fullscreen transition errors
        } finally {
          if (typeof window !== 'undefined') {
            const syncLayout = (): void => {
              if (_container.getAttribute(PLAYERJS_CHROME_ATTR) === 'integrated') {
                markPlayerJsUiChildren(_container);
              }
              try {
                window.dispatchEvent(new Event('resize'));
              } catch {
                // Ignore resize dispatch errors
              }
            };
            window.requestAnimationFrame(syncLayout);
            window.setTimeout(syncLayout, 160);
          }
        }
      }
    };
  },

  findVideo(container: HTMLElement | null, root?: ParentNode): HTMLVideoElement | null {
    const target = container ?? detectPlayerJsContainer(root);
    if (!target) return null;
    const direct = target.querySelector<HTMLVideoElement>('video');
    if (direct && direct.isConnected) return direct;
    return findBestVideo(target);
  },

  isControlsHidden(_container: HTMLElement): boolean {
    return false;
  },

  getSubtitleBottomOffset(_container: HTMLElement): number {
    return 48;
  },

  suppressNativeCaptions(
    container: HTMLElement,
    suppress: boolean,
    activeCue?: ActiveCueSnapshot
  ): () => void {
    playerJsSuppressor.setEnabled(suppress);

    if (!suppress) {
      stopObserverForContainer(container);
      restorePlayerJsNativeNodes();
      return () => {};
    }

    syncPlayerJsSubtitles(container, true, activeCue);

    const existing = activeObservers.get(container);
    if (existing) {
      existing.latestActiveCue = activeCue;
    } else if (typeof MutationObserver !== 'undefined') {
      const searchRoot = resolveSearchRoot(container);
      const state: SuppressionObserverState = {
        latestActiveCue: activeCue,
        rafId: null,
        observer: new MutationObserver(() => {
          if (state.rafId !== null || typeof window === 'undefined') return;
          state.rafId = window.requestAnimationFrame(() => {
            state.rafId = null;
            syncPlayerJsSubtitles(container, true, state.latestActiveCue);
          });
        })
      };
      state.observer.observe(searchRoot, {
        childList: true,
        subtree: true,
        characterData: true
      });
      activeObservers.set(container, state);
    }

    return () => {
      stopObserverForContainer(container);
      restorePlayerJsNativeNodes();
      playerJsSuppressor.setEnabled(false);
    };
  },

  initMainWorldProbe(ctx: PlayerMainWorldContext): () => void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return () => {};
    }

    let disposed = false;
    let navGeneration = 0;
    let lastCdnSubtitle = '';
    let pollIntervalId: number | null = null;
    let mutationTimerId: number | null = null;
    let metadataTimerId: number | null = null;
    const scannedScripts = new WeakSet<HTMLScriptElement>();
    const nativeFetch = getNativeFetch();

    const emitPlayerJsManifest = (playerJsString: string, resetPrevious: boolean): void => {
      if (disposed) return;
      const tracks = parsePlayerJsSubtitleString(playerJsString, window.location?.href).filter(
        (t) => !isNonSubtitleUrl(t.url)
      );
      if (tracks.length === 0) {
        if (resetPrevious) {
          ctx.emitTracks({ resetPrimaryCues: true, availableTracks: [] });
        }
        return;
      }

      const availableTracks: AvailableTrackOption[] = tracks.map((t, index) => ({
        label: t.label,
        language: t.language || 'auto',
        url: t.url,
        active: tracks.length === 1 && index === 0
      }));

      ctx.log(
        'info',
        `PlayerJS: found ${tracks.length} tracks (${tracks
          .map((t) => (t.language ? t.language.toUpperCase() : 'AUTO'))
          .join(', ')})`
      );

      if (tracks.length === 1 && tracks[0]) {
        const single = tracks[0];
        const reqGen = navGeneration;
        nativeFetch(single.url)
          .then((res) => (res.ok ? res.text() : ''))
          .then((rawText) => {
            if (disposed || reqGen !== navGeneration) return;
            if (rawText && isNonSubtitleVttContent(rawText)) {
              return;
            }
            if (isValidCueBody(rawText)) {
              const cues = parseSubtitles(rawText);
              if (cues.length > 0) {
                const detectedLang = detectLanguageFromLabelAndCues(
                  `${single.label} ${single.url}`,
                  cues,
                  'en'
                );
                ctx.emitTracks({
                  primaryCues: cues,
                  resetPrimaryCues: resetPrevious,
                  primaryMeta: {
                    url: single.url,
                    label: single.label,
                    lang: detectedLang,
                    language: detectedLang,
                    source: 'playerjs',
                    availableTracks
                  },
                  availableTracks
                });
                return;
              }
            }
            ctx.emitTracks({
              resetPrimaryCues: resetPrevious,
              primaryMeta: {
                url: single.url,
                label: single.label,
                language: single.language || undefined,
                lang: single.language || undefined,
                source: 'playerjs',
                availableTracks
              },
              availableTracks
            });
          })
          .catch(() => {
            if (disposed || reqGen !== navGeneration) return;
            ctx.emitTracks({
              resetPrimaryCues: resetPrevious,
              primaryMeta: {
                url: single.url,
                label: single.label,
                language: single.language || undefined,
                lang: single.language || undefined,
                source: 'playerjs',
                availableTracks
              },
              availableTracks
            });
          });
      } else {
        ctx.emitTracks({
          resetPrimaryCues: resetPrevious,
          primaryMeta: {
            source: 'playerjs',
            availableTracks
          },
          availableTracks
        });
      }
    };

    const checkCdnPlayerInfo = (): void => {
      if (disposed) return;
      const cdnWin = window as Window & {
        CDNPlayerInfo?: Record<string, unknown>;
        playerjsSubtitle?: string;
      };

      let subtitleStr = '';
      if (cdnWin.CDNPlayerInfo && typeof cdnWin.CDNPlayerInfo === 'object') {
        subtitleStr = extractSubtitleStringFromObject(cdnWin.CDNPlayerInfo);
      }
      if (!subtitleStr && typeof cdnWin.playerjsSubtitle === 'string') {
        subtitleStr = unescapeString(cdnWin.playerjsSubtitle);
      }

      if (subtitleStr && subtitleStr !== lastCdnSubtitle) {
        lastCdnSubtitle = subtitleStr;
        emitPlayerJsManifest(subtitleStr, true);
      }
    };

    const scanInlineScripts = (): void => {
      if (disposed) return;
      try {
        const scripts = document.querySelectorAll<HTMLScriptElement>('script:not([src])');
        for (const script of Array.from(scripts)) {
          if (scannedScripts.has(script)) continue;
          const content = script.textContent;
          if (!content || !content.trim()) continue;
          scannedScripts.add(script);

          if (content.includes('subtitle') || content.includes('initCDN')) {
            let foundSub = '';
            const subMatch = content.match(/["']subtitle["']\s*:\s*["']([^"']+)["']/);
            if (subMatch?.[1]) {
              foundSub = unescapeString(subMatch[1]);
            }

            const lnsMatch = content.match(/["']subtitle_lns["']\s*:\s*(\{[^}]+\})/);
            if (lnsMatch?.[1]) {
              try {
                const parsed = JSON.parse(unescapeString(lnsMatch[1])) as Record<string, string>;
                const converted = convertSubtitleLnsToPlayerJs(parsed);
                if (converted) {
                  foundSub = foundSub ? `${foundSub},${converted}` : converted;
                }
              } catch {
                // Ignore JSON parse error
              }
            }

            if (foundSub && foundSub !== lastCdnSubtitle) {
              lastCdnSubtitle = foundSub;
              emitPlayerJsManifest(foundSub, false);
            }
          }
        }
      } catch {
        // Ignore inline script scan errors
      }
    };

    const unsubscribeNetwork = subscribeNetworkSubtitles((event) => {
      if (disposed) return;

      if (event.kind === 'cdn-series-json') {
        lastCdnSubtitle = event.playerJsString;
        emitPlayerJsManifest(event.playerJsString, true);
        return;
      }

      if (event.kind === 'subtitle-text') {
        // Only handle raw network subtitle-text when PlayerJS is actually present on the page;
        // otherwise let JW Player / Video.js / HTML5 active-track probes filter network subtitles.
        if (!findPlayerJsApiInstance() && !detectPlayerJsContainer()) {
          return;
        }
        const cues = parseSubtitles(event.rawText);
        if (cues.length === 0) return;
        const detectedLang = detectLanguageFromLabelAndCues(event.url, cues, 'en');
        ctx.emitTracks({
          primaryCues: cues,
          primaryMeta: {
            url: event.url,
            lang: detectedLang,
            language: detectedLang,
            source: event.source
          }
        });
      }
    });

    const handleSpaUrlChange = (): void => {
      if (disposed) return;
      navGeneration += 1;
      lastCdnSubtitle = '';
      checkCdnPlayerInfo();
      scanInlineScripts();
    };
    const unsubscribeSpa = subscribeSpaNavigation(handleSpaUrlChange);

    const handlePlay = (e: Event): void => {
      if (e.target instanceof HTMLVideoElement) {
        checkCdnPlayerInfo();
      }
    };
    document.addEventListener('play', handlePlay, true);

    const observer = new MutationObserver(() => {
      if (disposed) return;
      if (mutationTimerId !== null) return;
      mutationTimerId = window.setTimeout(() => {
        mutationTimerId = null;
        if (!disposed) {
          scanInlineScripts();
          checkCdnPlayerInfo();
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
        scanInlineScripts();
        checkCdnPlayerInfo();
      }
      if (attempts >= 30) {
        if (pollIntervalId !== null) {
          window.clearInterval(pollIntervalId);
          pollIntervalId = null;
        }
      }
    }, 1000);

    const emitPlayerJsMetadata = (): void => {
      if (disposed) return;
      const inst = findPlayerJsApiInstance();
      const qualities = readPlayerJsQualities(inst);
      if (qualities.length === 0) return;
      const msg: MainToIsolatedMessage = {
        source: POST_MESSAGE_SOURCE_MAIN,
        type: 'PLAYER_METADATA',
        payload: { qualities }
      };
      window.postMessage(msg, '*');
    };

    const handleCommandMessage = (event: MessageEvent<unknown>): void => {
      if (disposed || event.source !== window) return;
      if (typeof event.data !== 'object' || event.data === null) return;
      const msg = event.data as Partial<IsolatedToMainMessage>;
      if (msg.source !== POST_MESSAGE_SOURCE_ISOLATED || msg.type !== 'PLAYER_COMMAND' || !msg.payload) {
        return;
      }
      const inst = findPlayerJsApiInstance();
      const { command, value } = msg.payload;
      try {
        if (inst && typeof inst.api === 'function') {
          if (command === 'play') inst.api('play');
          else if (command === 'pause') inst.api('pause');
          else if (command === 'seek' && typeof value === 'number') inst.api('seek', value);
          else if (command === 'setVolume' && typeof value === 'number') inst.api('volume', value);
          else if (command === 'setMuted') inst.api(value ? 'mute' : 'unmute');
          else if (command === 'setQuality' && typeof value === 'string') {
            inst.api('quality', value);
            if (metadataTimerId !== null) {
              window.clearTimeout(metadataTimerId);
            }
            metadataTimerId = window.setTimeout(() => {
              metadataTimerId = null;
              emitPlayerJsMetadata();
            }, 80);
          }
        }
        if (command === 'requestMetadata') {
          emitPlayerJsMetadata();
        }
      } catch {
        // Ignore PlayerJS API command errors
      }
    };
    window.addEventListener('message', handleCommandMessage);

    scanInlineScripts();
    checkCdnPlayerInfo();
    emitPlayerJsMetadata();

    return () => {
      disposed = true;
      window.removeEventListener('message', handleCommandMessage);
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
      if (metadataTimerId !== null) {
        window.clearTimeout(metadataTimerId);
        metadataTimerId = null;
      }
    };
  }
};
