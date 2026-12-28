import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  POST_MESSAGE_SOURCE_ISOLATED,
  POST_MESSAGE_SOURCE_MAIN,
  type IsolatedToMainMessage,
  type MainToIsolatedMessage
} from '@langai/contracts';
import {
  YOUTUBE_CHROME_SUPPRESSION_STYLE_ID,
  extractYouTubeChapters,
  initYoutubeMainWorldInterceptor,
  mapYouTubeQualityLevels,
  youtubePlayerPlugin,
  youtubeService
} from '../index';

function createMockElement(id = '', closestMatches: readonly string[] = []) {
  const attrs = new Map<string, string>();
  const children: Array<Record<string, unknown>> = [];
  return {
    id,
    attrs,
    children,
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    getAttribute: (k: string) => attrs.get(k) ?? null,
    hasAttribute: (k: string) => attrs.has(k),
    removeAttribute: (k: string) => attrs.delete(k),
    closest: (sel: string) => (closestMatches.some((m) => sel.includes(m)) ? {} : null),
    querySelector: () => null,
    appendChild: (c: Record<string, unknown>) => {
      children.push(c);
      return c;
    },
    remove: vi.fn()
  };
}

function stubMinimalDom() {
  const styles = new Map<string, { id: string; textContent: string; remove: () => void }>();
  const elementsById = new Map<string, unknown>();
  const winListeners = new Map<string, Set<(e: unknown) => void>>();
  const postedMessages: unknown[] = [];
  const integratedContainers = new Set<{ hasAttribute: (k: string) => boolean }>();

  const docMock = {
    head: {
      appendChild: (el: { id: string; textContent: string; remove: () => void }) => {
        styles.set(el.id, el);
        return el;
      }
    },
    documentElement: {
      appendChild: (el: { id: string; textContent: string; remove: () => void }) => {
        styles.set(el.id, el);
        return el;
      }
    },
    createElement: (_tag: string) => {
      const styleObj = {
        id: '',
        textContent: '',
        remove: () => {
          styles.delete(styleObj.id);
        }
      };
      return styleObj;
    },
    getElementById: (id: string) => styles.get(id) ?? elementsById.get(id) ?? null,
    querySelector: (sel: string) => {
      if (sel.includes('data-langai-chrome="integrated"')) {
        for (const c of integratedContainers) {
          if (c.hasAttribute('data-langai-chrome')) return c;
        }
        return null;
      }
      return null;
    }
  };

  const winMock = {
    location: {
      href: 'https://www.youtube.com/watch?v=abc123',
      origin: 'https://www.youtube.com',
      hostname: 'www.youtube.com'
    },
    fetch: vi.fn(),
    localStorage: { getItem: () => null, setItem: () => {} },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener: (type: string, cb: (e: unknown) => void) => {
      let set = winListeners.get(type);
      if (!set) {
        set = new Set();
        winListeners.set(type, set);
      }
      set.add(cb);
    },
    removeEventListener: (type: string, cb: (e: unknown) => void) => {
      winListeners.get(type)?.delete(cb);
    },
    postMessage: (msg: unknown) => {
      postedMessages.push(msg);
    }
  };

  vi.stubGlobal('document', docMock);
  vi.stubGlobal('window', winMock);

  return {
    styles,
    elementsById,
    winListeners,
    postedMessages,
    integratedContainers,
    winMock,
    dispatchWinEvent: (type: string, event: unknown) => {
      for (const cb of Array.from(winListeners.get(type) ?? [])) {
        cb(event);
      }
    }
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('@langai/service-youtube integrated player chrome', () => {
  it('enables integratedPlayerChrome capability on youtubeService', () => {
    expect(youtubeService.capabilities.integratedPlayerChrome).toBe(true);
    expect(youtubePlayerPlugin.supportsChromeReplacement).toBe(true);
  });

  it('excludes YouTube Shorts, miniplayer, and inline preview in canReplaceChrome', () => {
    const player = createMockElement('movie_player') as unknown as HTMLElement;
    expect(
      youtubePlayerPlugin.canReplaceChrome?.(player, new URL('https://www.youtube.com/watch?v=abc123'))
    ).toBe(true);
    expect(
      youtubePlayerPlugin.canReplaceChrome?.(player, new URL('https://www.youtube.com/shorts/abc123'))
    ).toBe(false);

    const miniPlayer = createMockElement('', ['ytd-miniplayer']) as unknown as HTMLElement;
    expect(
      youtubePlayerPlugin.canReplaceChrome?.(
        miniPlayer,
        new URL('https://www.youtube.com/watch?v=abc123')
      )
    ).toBe(false);

    const preview = createMockElement('inline-preview-player') as unknown as HTMLElement;
    expect(
      youtubePlayerPlugin.canReplaceChrome?.(
        preview,
        new URL('https://www.youtube.com/watch?v=abc123')
      )
    ).toBe(false);
  });

  it('keeps integrated chrome eligible across .ytp-autohide, hidden .ytp-miniplayer-ui, hover previews, and recreated controls', () => {
    const watchUrl = new URL('https://www.youtube.com/watch?v=abc123');

    // Hidden .ytp-miniplayer-ui (opacity: 0 or visibility: hidden with non-zero rect) + .ytp-autohide + 0-opacity .ytp-chrome-bottom
    let chromeBottomNode = {
      getBoundingClientRect: () => ({ width: 1280, height: 48 }),
      offsetHeight: 48
    };
    let rightControlsNode = { id: 'ytp-right-controls-v1' };
    const hiddenMiniUi = {
      style: { display: 'block', visibility: 'hidden', opacity: '0' },
      getBoundingClientRect: () => ({ width: 1280, height: 720 })
    };
    const classSet = new Set<string>(['html5-video-player', 'playing-mode']);

    const watchPlayer = {
      ...createMockElement('movie_player'),
      classList: {
        contains: (cls: string) => classSet.has(cls),
        add: (cls: string) => classSet.add(cls),
        remove: (cls: string) => classSet.delete(cls)
      },
      querySelector: (sel: string) => {
        if (sel === '.ytp-miniplayer-ui') return hiddenMiniUi;
        if (sel === '.ytp-chrome-bottom') return chromeBottomNode;
        if (sel === '.ytp-right-controls') return rightControlsNode;
        return null;
      }
    } as unknown as HTMLElement;

    expect(youtubePlayerPlugin.canReplaceChrome?.(watchPlayer, watchUrl)).toBe(true);

    // 1) Simulate mouse leaving window -> YouTube adds .ytp-autohide
    classSet.add('ytp-autohide');
    expect(youtubePlayerPlugin.isControlsHidden(watchPlayer)).toBe(true);
    expect(youtubePlayerPlugin.canReplaceChrome?.(watchPlayer, watchUrl)).toBe(true);

    // 2) Simulate YouTube recreating .ytp-chrome-bottom and .ytp-right-controls DOM nodes
    chromeBottomNode = {
      getBoundingClientRect: () => ({ width: 1280, height: 52 }),
      offsetHeight: 52
    };
    rightControlsNode = { id: 'ytp-right-controls-v2' };
    classSet.delete('ytp-autohide');
    expect(youtubePlayerPlugin.canReplaceChrome?.(watchPlayer, watchUrl)).toBe(true);

    // 3) Simulate hover inline-preview & inactive miniplayer earlier in DOM: detectContainer still picks watch #movie_player
    const previewContainer = createMockElement('inline-preview-player', ['ytd-video-preview']);
    const miniContainer = createMockElement('movie_player', ['ytd-miniplayer']);
    const docRoot = {
      querySelectorAll: (sel: string) => {
        if (sel.includes('ytd-watch-flexy #movie_player')) {
          return [watchPlayer];
        }
        return [miniContainer, previewContainer, watchPlayer];
      },
      querySelector: () => miniContainer
    } as unknown as ParentNode;

    expect(youtubePlayerPlugin.detectContainer(docRoot)).toBe(watchPlayer);
  });

  it('suppresses native chrome non-destructively with :not(.ad-showing) and restores cleanly', () => {
    const { styles, integratedContainers } = stubMinimalDom();
    const player = createMockElement('movie_player');
    integratedContainers.add(player);

    const teardown = youtubePlayerPlugin.suppressNativeChrome?.(
      player as unknown as HTMLElement,
      true
    );
    expect(player.getAttribute('data-langai-chrome')).toBe('integrated');
    const styleEl = styles.get(YOUTUBE_CHROME_SUPPRESSION_STYLE_ID);
    expect(styleEl).toBeDefined();
    expect(styleEl?.textContent).toContain(':not(.ad-showing):not(.ad-interrupting)');
    expect(styleEl?.textContent).toContain('.ytp-chrome-bottom');

    teardown?.();
    expect(player.hasAttribute('data-langai-chrome')).toBe(false);
    expect(styles.has(YOUTUBE_CHROME_SUPPRESSION_STYLE_ID)).toBe(false);
  });

  it('parses chapters from YouTube playerResponse and maps quality levels', () => {
    const mockResponse = {
      playerOverlays: {
        playerOverlayRenderer: {
          decoratedPlayerBarRenderer: {
            decoratedPlayerBarRenderer: {
              playerBar: {
                multiMarkersPlayerBarRenderer: {
                  markersMap: [
                    {
                      key: 'DESCRIPTION_CHAPTERS',
                      value: {
                        chapters: [
                          {
                            chapterRenderer: {
                              title: { simpleText: 'Intro' },
                              timeRangeStartMillis: 0
                            }
                          },
                          {
                            chapterRenderer: {
                              title: { runs: [{ text: 'Main Topic' }] },
                              timeRangeStartMillis: 65000
                            }
                          }
                        ]
                      }
                    }
                  ]
                }
              }
            }
          }
        }
      }
    };

    const chapters = extractYouTubeChapters(mockResponse, 180);
    expect(chapters).toEqual([
      { title: 'Intro', startTimeSec: 0, endTimeSec: 65 },
      { title: 'Main Topic', startTimeSec: 65, endTimeSec: 180 }
    ]);

    const qualities = mapYouTubeQualityLevels(['hd1080', 'hd720', 'auto'], 'hd720');
    expect(qualities).toEqual([
      { id: 'hd1080', label: '1080p', height: 1080, active: false },
      { id: 'hd720', label: '720p', height: 720, active: true },
      { id: 'auto', label: 'Auto', active: false }
    ]);
  });

  it('handles PLAYER_COMMAND and emits PLAYER_METADATA in MAIN-world interceptor', async () => {
    const { elementsById, postedMessages, winMock, dispatchWinEvent } = stubMinimalDom();
    const sizeClickSpy = vi.fn();
    const player = {
      id: 'movie_player',
      playVideo: vi.fn(),
      pauseVideo: vi.fn(),
      seekTo: vi.fn(),
      setVolume: vi.fn(),
      mute: vi.fn(),
      setPlaybackQualityRange: vi.fn(),
      getAvailableQualityLevels: () => ['hd1080', 'hd720'],
      getPlaybackQuality: () => 'hd1080',
      getDuration: () => 120,
      querySelector: (sel: string) => (sel === '.ytp-size-button' ? { click: sizeClickSpy } : null)
    };
    elementsById.set('movie_player', player);

    const teardown = initYoutubeMainWorldInterceptor();

    const sendCmd = (
      payload: Extract<IsolatedToMainMessage, { type: 'PLAYER_COMMAND' }>['payload']
    ) => {
      dispatchWinEvent('message', {
        source: winMock,
        data: {
          source: POST_MESSAGE_SOURCE_ISOLATED,
          type: 'PLAYER_COMMAND',
          payload
        } satisfies IsolatedToMainMessage
      });
    };

    sendCmd({ command: 'play' });
    sendCmd({ command: 'pause' });
    sendCmd({ command: 'seek', value: 42 });
    sendCmd({ command: 'setVolume', value: 0.5 });
    sendCmd({ command: 'setMuted', value: true });
    sendCmd({ command: 'setQuality', value: 'hd720' });
    sendCmd({ command: 'toggleTheater' });
    sendCmd({ command: 'requestMetadata' });

    expect(player.playVideo).toHaveBeenCalledTimes(1);
    expect(player.pauseVideo).toHaveBeenCalledTimes(1);
    expect(player.seekTo).toHaveBeenCalledWith(42, true);
    expect(player.setVolume).toHaveBeenCalledWith(50);
    expect(player.mute).toHaveBeenCalledTimes(1);
    expect(player.setPlaybackQualityRange).toHaveBeenCalledWith('hd720', 'hd720');
    expect(sizeClickSpy).toHaveBeenCalledTimes(1);

    await new Promise((r) => setTimeout(r, 100));
    const metaMsgs = postedMessages.filter(
      (m) =>
        typeof m === 'object' &&
        m !== null &&
        (m as Partial<MainToIsolatedMessage>).source === POST_MESSAGE_SOURCE_MAIN &&
        (m as Partial<MainToIsolatedMessage>).type === 'PLAYER_METADATA'
    );
    expect(metaMsgs.length).toBeGreaterThan(0);

    teardown();
  });
});
