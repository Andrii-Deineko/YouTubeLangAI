import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_KEYBINDINGS,
  DEFAULT_SETTINGS,
  type ActiveChromeMode,
  type PlayerPlugin,
  type ServicePlugin,
  type UserSettings
} from '@langai/contracts';
import {
  ChromeModeController,
  VideoController,
  initContentRunner,
  type ChromeModeEvaluationInput
} from '../index';
import { createModuleManager } from '../background/moduleManager';

interface EventTargetMock {
  addEventListener: (
    type: string,
    listener: (event: unknown) => void,
    options?: { signal?: AbortSignal; capture?: boolean }
  ) => void;
  removeEventListener: (type: string, listener: (event: unknown) => void) => void;
  dispatch: (type: string, event?: unknown) => void;
}

function createEventTargetMock(): EventTargetMock {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  return {
    addEventListener(type, listener, options) {
      if (options?.signal?.aborted) return;
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
      options?.signal?.addEventListener(
        'abort',
        () => {
          set?.delete(listener);
        },
        { once: true }
      );
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    dispatch(type, event = {}) {
      const set = listeners.get(type);
      if (!set) return;
      for (const listener of Array.from(set)) {
        listener(event);
      }
    }
  };
}

function stubNodeWindowAndDocument() {
  const winTarget = createEventTargetMock();
  const docTarget = createEventTargetMock();

  const winMock = {
    addEventListener: winTarget.addEventListener,
    removeEventListener: winTarget.removeEventListener,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    requestAnimationFrame: (cb: FrameRequestCallback) =>
      globalThis.setTimeout(() => cb(Date.now()), 16) as unknown as number,
    cancelAnimationFrame: (id: number) => globalThis.clearTimeout(id)
  };

  const docMock = {
    hidden: false,
    activeElement: null as unknown,
    fullscreenElement: null as Element | null,
    addEventListener: docTarget.addEventListener,
    removeEventListener: docTarget.removeEventListener
  };

  vi.stubGlobal('window', winMock);
  vi.stubGlobal('document', docMock);

  return { winTarget, docTarget, docMock };
}

function createMockContainer(width = 800, height = 450): {
  el: HTMLElement;
  setRect: (w: number, h: number) => void;
} {
  let w = width;
  let h = height;
  const el = {
    isConnected: true,
    getBoundingClientRect: () => ({
      width: w,
      height: h,
      top: 0,
      left: 0,
      right: w,
      bottom: h,
      x: 0,
      y: 0,
      toJSON: () => ({})
    })
  } as unknown as HTMLElement;
  return {
    el,
    setRect: (nw, nh) => {
      w = nw;
      h = nh;
    }
  };
}

function createMockService(integratedSupported = true): ServicePlugin {
  return {
    id: 'test-service',
    name: 'Test Service',
    badgeLabel: 'Test',
    hostMatches: ['*://example.com/*'],
    capabilities: {
      cueSeeking: true,
      nativeTranslatedTrack: false,
      dynamicModule: false,
      integratedPlayerChrome: integratedSupported
    },
    needsMainWorldInterceptor: false,
    players: [],
    matchesUrl: () => true,
    resolveMediaIdentity: () => null,
    initIsolatedSession: () => () => {}
  };
}

function createMockPlayer(
  suppressSpy = vi.fn(),
  canReplace = true,
  supportsChrome = true
): PlayerPlugin {
  return {
    id: 'test-player',
    supportsChromeReplacement: supportsChrome,
    detectContainer: () => null,
    findVideo: () => null,
    isControlsHidden: () => false,
    getSubtitleBottomOffset: () => 48,
    canReplaceChrome: () => canReplace,
    suppressNativeChrome: (container, suppress) => {
      suppressSpy(container, suppress);
      return () => suppressSpy(container, false);
    }
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ChromeModeController', () => {
  it('enters integrated mode, yields during ads, supports passthrough, and restores on disable', () => {
    stubNodeWindowAndDocument();
    const suppressSpy = vi.fn();
    const modeChanges: string[] = [];
    const controller = new ChromeModeController({
      onModeChange: (mode) => modeChanges.push(mode)
    });

    const { el: container } = createMockContainer(800, 450);
    const host = { isConnected: true } as unknown as HTMLElement;
    const video = {
      isConnected: true,
      getBoundingClientRect: () => ({ width: 800, height: 450 })
    } as unknown as HTMLVideoElement;

    const baseInput: ChromeModeEvaluationInput = {
      settings: { ...DEFAULT_SETTINGS, enabled: true, playerUiMode: 'auto' },
      service: createMockService(true),
      player: createMockPlayer(suppressSpy),
      container,
      video,
      hostElement: host,
      isAdShowing: false,
      currentUrl: new URL('https://example.com/watch?v=123')
    };

    expect(controller.evaluate(baseInput)).toBe('integrated');
    expect(suppressSpy).toHaveBeenCalledWith(container, true);

    expect(controller.evaluate({ ...baseInput, isAdShowing: true })).toBe('yielded_ad');
    expect(suppressSpy).toHaveBeenLastCalledWith(container, false);

    expect(controller.evaluate({ ...baseInput, isAdShowing: false })).toBe('integrated');
    expect(suppressSpy).toHaveBeenLastCalledWith(container, true);

    expect(controller.togglePassthrough()).toBe('yielded_passthrough');
    expect(suppressSpy).toHaveBeenLastCalledWith(container, false);

    expect(controller.togglePassthrough()).toBe('integrated');
    expect(suppressSpy).toHaveBeenLastCalledWith(container, true);

    expect(
      controller.evaluate({
        ...baseInput,
        settings: { ...DEFAULT_SETTINGS, enabled: false }
      })
    ).toBe('fallback_overlay');
    expect(suppressSpy).toHaveBeenLastCalledWith(container, false);
    expect(modeChanges).toEqual([
      'integrated',
      'yielded_ad',
      'integrated',
      'yielded_passthrough',
      'integrated',
      'fallback_overlay'
    ]);

    controller.destroy();
  });

  it('falls back to classic overlay on unsupported service, overlay setting, or small container', () => {
    stubNodeWindowAndDocument();
    const controller = new ChromeModeController({ onModeChange: () => {} });
    const { el: container } = createMockContainer(800, 450);
    const video = { isConnected: true } as unknown as HTMLVideoElement;

    const baseInput: ChromeModeEvaluationInput = {
      settings: { ...DEFAULT_SETTINGS, enabled: true, playerUiMode: 'auto' },
      service: createMockService(false),
      player: createMockPlayer(),
      container,
      video,
      hostElement: null,
      isAdShowing: false,
      currentUrl: new URL('https://example.com/watch')
    };

    expect(controller.evaluate(baseInput)).toBe('fallback_overlay');
    expect(controller.getFallbackReason()).toBe('service-unsupported');

    expect(
      controller.evaluate({
        ...baseInput,
        service: createMockService(true),
        settings: { ...DEFAULT_SETTINGS, playerUiMode: 'overlay' }
      })
    ).toBe('fallback_overlay');
    expect(controller.getFallbackReason()).toBe('user-setting-overlay');

    const { el: smallContainer } = createMockContainer(240, 120);
    expect(
      controller.evaluate({
        ...baseInput,
        service: createMockService(true),
        container: smallContainer
      })
    ).toBe('fallback_overlay');
    expect(controller.getFallbackReason()).toBe('container-too-small');

    controller.destroy();
  });

  it('triggers emergency fallback on render error, 0x0 collapse watchdog, and resets on navigation', () => {
    vi.useFakeTimers();
    stubNodeWindowAndDocument();
    const suppressSpy = vi.fn();
    const logs: string[] = [];
    const controller = new ChromeModeController({
      onModeChange: () => {},
      onLog: (_lvl, msg) => logs.push(msg)
    });

    const { el: container, setRect } = createMockContainer(800, 450);
    const host = { isConnected: true } as unknown as HTMLElement;
    const video = {
      isConnected: true,
      getBoundingClientRect: () => ({ width: 640, height: 360 })
    } as unknown as HTMLVideoElement;

    const input: ChromeModeEvaluationInput = {
      settings: { ...DEFAULT_SETTINGS, enabled: true, playerUiMode: 'auto' },
      service: createMockService(true),
      player: createMockPlayer(suppressSpy),
      container,
      video,
      hostElement: host,
      isAdShowing: false,
      currentUrl: new URL('https://example.com/watch')
    };

    expect(controller.evaluate(input)).toBe('integrated');
    controller.reportRenderError(new Error('Boom'));
    expect(controller.getMode()).toBe('fallback_overlay');
    expect(controller.getFallbackReason()).toBe('render-error');
    expect(suppressSpy).toHaveBeenLastCalledWith(container, false);
    expect(logs.some((l) => l.includes('render error'))).toBe(true);

    controller.resetForNavigation();
    expect(controller.getMode()).toBe('integrated');

    // Simulate 0x0 collapse while video remains visible
    setRect(0, 0);
    vi.advanceTimersByTime(450);
    expect(controller.getMode()).toBe('fallback_overlay');
    expect(controller.getFallbackReason()).toBe('container-too-small');

    controller.destroy();
  });

  it('keeps ResizeObserver alive on 0x0 collapse and recovers to integrated when container dimensions return', () => {
    vi.useFakeTimers();
    stubNodeWindowAndDocument();
    const resizeCallbacks: Array<() => void> = [];
    const disconnectSpy = vi.fn();

    class FakeResizeObserver {
      constructor(cb: () => void) {
        resizeCallbacks.push(cb);
      }
      observe(): void {}
      disconnect(): void {
        disconnectSpy();
      }
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);

    const controller = new ChromeModeController({ onModeChange: () => {} });
    const { el: container, setRect } = createMockContainer(800, 450);
    const video = {
      isConnected: true,
      getBoundingClientRect: () => ({ width: 640, height: 360 })
    } as unknown as HTMLVideoElement;

    controller.evaluate({
      settings: { ...DEFAULT_SETTINGS, enabled: true, playerUiMode: 'auto' },
      service: createMockService(true),
      player: createMockPlayer(),
      container,
      video,
      hostElement: { isConnected: true } as unknown as HTMLElement,
      isAdShowing: false,
      currentUrl: new URL('https://example.com/watch')
    });
    expect(controller.getMode()).toBe('integrated');

    setRect(0, 0);
    resizeCallbacks[resizeCallbacks.length - 1]?.();
    expect(controller.getMode()).toBe('fallback_overlay');
    expect(controller.getFallbackReason()).toBe('container-too-small');
    expect(disconnectSpy).not.toHaveBeenCalled();

    setRect(800, 450);
    resizeCallbacks[resizeCallbacks.length - 1]?.();
    expect(controller.getMode()).toBe('integrated');

    controller.destroy();
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
  });

  it('triggers emergency fallback after 2 consecutive command failures on ready video', () => {
    vi.useFakeTimers();
    stubNodeWindowAndDocument();
    const controller = new ChromeModeController({ onModeChange: () => {} });
    const { el: container } = createMockContainer(800, 450);
    const video = {
      isConnected: true,
      readyState: 4,
      paused: true,
      currentTime: 10
    } as unknown as HTMLVideoElement;

    controller.evaluate({
      settings: { ...DEFAULT_SETTINGS, enabled: true, playerUiMode: 'auto' },
      service: createMockService(true),
      player: createMockPlayer(),
      container,
      video,
      hostElement: null,
      isAdShowing: false,
      currentUrl: new URL('https://example.com/watch')
    });
    expect(controller.getMode()).toBe('integrated');

    controller.verifyCommandEffect('play', video, { paused: false }, () => false);
    vi.advanceTimersByTime(420);
    expect(controller.getMode()).toBe('integrated');

    controller.verifyCommandEffect('play', video, { paused: false }, () => false);
    vi.advanceTimersByTime(420);
    expect(controller.getMode()).toBe('fallback_overlay');
    expect(controller.getFallbackReason()).toBe('command-failed');

    controller.destroy();
  });

  it('returns fallback_overlay and never emits integrated when suppressNativeChrome throws', () => {
    stubNodeWindowAndDocument();
    const modes: ActiveChromeMode[] = [];
    const controller = new ChromeModeController({
      onModeChange: (mode) => modes.push(mode)
    });
    const { el: container } = createMockContainer(800, 450);
    const throwingPlayer: PlayerPlugin = {
      ...createMockPlayer(),
      suppressNativeChrome: () => {
        throw new Error('CSS injection blocked');
      }
    };

    const result = controller.evaluate({
      settings: { ...DEFAULT_SETTINGS, enabled: true, playerUiMode: 'auto' },
      service: createMockService(true),
      player: throwingPlayer,
      container,
      video: null,
      hostElement: null,
      isAdShowing: false,
      currentUrl: new URL('https://example.com/watch')
    });

    expect(result).toBe('fallback_overlay');
    expect(controller.getMode()).toBe('fallback_overlay');
    expect(controller.getFallbackReason()).toBe('command-failed');
    expect(modes).toEqual(['fallback_overlay']);
    controller.destroy();
  });

  it('supersedes pending command checks during rapid scrubbing or play->pause', () => {
    vi.useFakeTimers();
    stubNodeWindowAndDocument();
    const controller = new ChromeModeController({ onModeChange: () => {} });
    const { el: container } = createMockContainer(800, 450);
    const video = {
      isConnected: true,
      readyState: 4,
      paused: true,
      currentTime: 10
    } as unknown as HTMLVideoElement;

    controller.evaluate({
      settings: { ...DEFAULT_SETTINGS, enabled: true, playerUiMode: 'auto' },
      service: createMockService(true),
      player: createMockPlayer(),
      container,
      video,
      hostElement: null,
      isAdShowing: false,
      currentUrl: new URL('https://example.com/watch')
    });

    // Rapid drag 10 -> 50 -> 10 within 400ms must not trigger false fallback
    controller.verifyCommandEffect('seek', video, { initialTimeSec: 10, targetTimeSec: 50 }, () => false);
    vi.advanceTimersByTime(50);
    controller.verifyCommandEffect('seek', video, { initialTimeSec: 50, targetTimeSec: 10 }, () => false);
    vi.advanceTimersByTime(500);
    expect(controller.getMode()).toBe('integrated');

    // Quick play followed by pause within 400ms must supersede play check
    controller.verifyCommandEffect('play', video, { paused: false }, () => false);
    vi.advanceTimersByTime(50);
    controller.verifyCommandEffect('pause', video, { paused: true }, () => false);
    vi.advanceTimersByTime(500);
    expect(controller.getMode()).toBe('integrated');

    controller.destroy();
  });
});

describe('VideoController integrated playback & hotkeys', () => {
  function setupVideoController(opts?: {
    integrated?: boolean;
    overlayEnabled?: boolean;
    hovered?: boolean;
    keybindings?: UserSettings['keybindings'];
  }) {
    const { winTarget, docMock } = stubNodeWindowAndDocument();
    const videoTarget = createEventTargetMock();
    let integrated = opts?.integrated ?? true;
    let overlayEnabled = opts?.overlayEnabled ?? true;

    const videoObj = {
      duration: 120,
      currentTime: 20,
      paused: true,
      ended: false,
      volume: 1,
      muted: false,
      playbackRate: 1,
      readyState: 4,
      disablePictureInPicture: false,
      buffered: {
        length: 1,
        start: () => 0,
        end: () => 45
      },
      addEventListener: videoTarget.addEventListener,
      removeEventListener: videoTarget.removeEventListener,
      play: vi.fn(async () => {
        videoObj.paused = false;
        videoTarget.dispatch('play');
      }),
      pause: vi.fn(() => {
        videoObj.paused = true;
        videoTarget.dispatch('pause');
      })
    };

    const controller = new VideoController({
      onTimeUpdate: () => {},
      onSeeked: () => {},
      onRepeatCue: () => false,
      onPreviousCue: () => false,
      onNextCue: () => false,
      onSaveActiveWord: () => false,
      onClosePopup: () => {},
      onAltKeyChange: () => {},
      isPopupOpen: () => false,
      hasCues: () => false,
      isOverlayEnabled: () => overlayEnabled,
      isAdShowing: () => false,
      getKeybindings: () => opts?.keybindings ?? DEFAULT_KEYBINDINGS,
      isIntegratedChromeActive: () => integrated,
      isPlayerHoveredOrFocused: () => opts?.hovered ?? false
    });
    controller.attach(videoObj as unknown as HTMLVideoElement);

    return {
      controller,
      videoObj,
      videoTarget,
      winTarget,
      docMock,
      setIntegrated: (v: boolean) => {
        integrated = v;
      },
      setOverlayEnabled: (v: boolean) => {
        overlayEnabled = v;
      }
    };
  }

  function createKeyEvent(code: string, target?: unknown, repeat = false) {
    let prevented = false;
    let stopped = false;
    return {
      code,
      repeat,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      metaKey: false,
      target: target ?? null,
      composedPath: () => (target ? [target] : []),
      preventDefault: () => {
        prevented = true;
      },
      stopImmediatePropagation: () => {
        stopped = true;
      },
      get defaultPrevented() {
        return prevented;
      },
      get propagationStopped() {
        return stopped;
      }
    };
  }

  it('exposes playback snapshot, volume/mute, buffering state, and buffered ranges', () => {
    const { controller, videoTarget } = setupVideoController();

    controller.setVolume(0.65);
    let snap = controller.getPlaybackSnapshot();
    expect(snap.volume).toBeCloseTo(0.65, 2);
    expect(snap.muted).toBe(false);
    expect(snap.bufferedRanges).toEqual([{ start: 0, end: 45 }]);

    controller.toggleMute();
    snap = controller.getPlaybackSnapshot();
    expect(snap.muted).toBe(true);

    videoTarget.dispatch('waiting');
    expect(controller.getPlaybackSnapshot().buffering).toBe(true);
    videoTarget.dispatch('playing');
    expect(controller.getPlaybackSnapshot().buffering).toBe(false);

    controller.destroy();
  });

  it('intercepts media keys ONLY in integrated mode and ignores editable inputs', () => {
    class MockHTMLElement {
      public tagName: string;
      public isContentEditable = false;
      constructor(tagName: string) {
        this.tagName = tagName;
      }
      closest(): null {
        return null;
      }
    }
    vi.stubGlobal('HTMLElement', MockHTMLElement);

    const { controller, videoObj, winTarget, docMock, setIntegrated } = setupVideoController({
      integrated: true,
      hovered: true
    });

    const spaceEvt = createKeyEvent('Space');
    winTarget.dispatch('keydown', spaceEvt);
    expect(spaceEvt.defaultPrevented).toBe(true);
    expect(videoObj.play).toHaveBeenCalledTimes(1);

    const rightEvt = createKeyEvent('ArrowRight');
    winTarget.dispatch('keydown', rightEvt);
    expect(rightEvt.defaultPrevented).toBe(true);
    expect(videoObj.currentTime).toBe(25);

    const lEvt = createKeyEvent('KeyL');
    winTarget.dispatch('keydown', lEvt);
    expect(videoObj.currentTime).toBe(35);

    const mEvt = createKeyEvent('KeyM');
    winTarget.dispatch('keydown', mEvt);
    expect(videoObj.muted).toBe(true);

    // Editable <input> must NOT be intercepted
    const inputEl = new MockHTMLElement('INPUT');
    docMock.activeElement = inputEl;
    const inputSpace = createKeyEvent('Space', inputEl);
    winTarget.dispatch('keydown', inputSpace);
    expect(inputSpace.defaultPrevented).toBe(false);
    docMock.activeElement = null;

    // Interactive button / slider (including inside Shadow DOM) must NOT have Space intercepted
    const buttonEl = {
      tagName: 'BUTTON',
      getAttribute: () => null,
      closest: () => null
    };
    const btnSpace = createKeyEvent('Space', buttonEl);
    winTarget.dispatch('keydown', btnSpace);
    expect(btnSpace.defaultPrevented).toBe(false);

    const shadowSlider = {
      tagName: 'DIV',
      getAttribute: (name: string) => (name === 'role' ? 'slider' : null),
      closest: () => null
    };
    docMock.activeElement = {
      tagName: 'DIV',
      shadowRoot: { activeElement: shadowSlider }
    };
    const sliderSpace = createKeyEvent('Space');
    winTarget.dispatch('keydown', sliderSpace);
    expect(sliderSpace.defaultPrevented).toBe(false);
    docMock.activeElement = null;

    // Classic overlay mode must NOT intercept Space
    setIntegrated(false);
    const overlaySpace = createKeyEvent('Space');
    winTarget.dispatch('keydown', overlaySpace);
    expect(overlaySpace.defaultPrevented).toBe(false);
    expect(videoObj.play).toHaveBeenCalledTimes(1);

    controller.destroy();
  });

  it('handles key repeats in integrated mode without leaking Space or blocking Arrow scrub/volume', () => {
    const { controller, videoObj, winTarget } = setupVideoController({
      integrated: true,
      hovered: true
    });

    const repeatSpace = createKeyEvent('Space', undefined, true);
    winTarget.dispatch('keydown', repeatSpace);
    expect(repeatSpace.defaultPrevented).toBe(true);
    expect(repeatSpace.propagationStopped).toBe(true);
    expect(videoObj.play).toHaveBeenCalledTimes(0);

    const repeatRight = createKeyEvent('ArrowRight', undefined, true);
    winTarget.dispatch('keydown', repeatRight);
    expect(repeatRight.defaultPrevented).toBe(true);
    expect(videoObj.currentTime).toBe(25);

    videoObj.volume = 0.5;
    const repeatUp = createKeyEvent('ArrowUp', undefined, true);
    winTarget.dispatch('keydown', repeatUp);
    expect(repeatUp.defaultPrevented).toBe(true);
    expect(videoObj.volume).toBeCloseTo(0.55, 2);

    controller.destroy();
  });

  it('ignores benign AbortError and stale play() resolutions during rapid Space spam', async () => {
    const { winTarget } = stubNodeWindowAndDocument();
    const videoTarget = createEventTargetMock();
    const onCommandError = vi.fn();
    const onCommandIssued = vi.fn();

    let resolvePlay!: (val: boolean) => void;
    let rejectAbortPlay!: (err: unknown) => void;
    let playCallCount = 0;

    const videoObj = {
      paused: true,
      ended: false,
      currentTime: 10,
      duration: 120,
      volume: 1,
      muted: false,
      playbackRate: 1,
      readyState: 4,
      isConnected: true,
      buffered: { length: 0, start: () => 0, end: () => 0 },
      play: vi.fn(async () => undefined),
      pause: vi.fn(),
      addEventListener: videoTarget.addEventListener,
      removeEventListener: videoTarget.removeEventListener
    };

    const controller = new VideoController({
      onTimeUpdate: () => {},
      onSeeked: () => {},
      onAltKeyChange: () => {},
      onRepeatCue: () => true,
      onPreviousCue: () => true,
      onNextCue: () => true,
      onSaveActiveWord: () => false,
      hasCues: () => false,
      isAdShowing: () => false,
      isPopupOpen: () => false,
      onClosePopup: () => {},
      shouldPauseOnAltHold: () => false,
      isOverlayEnabled: () => true,
      isIntegratedChromeActive: () => true,
      onIntegratedCommandError: onCommandError,
      onIntegratedCommandIssued: onCommandIssued
    });

    controller.setControlAdapter({
      play: vi.fn(
        () =>
          new Promise<boolean>((resolve, reject) => {
            playCallCount += 1;
            if (playCallCount === 1) {
              resolvePlay = resolve;
            } else {
              rejectAbortPlay = reject;
            }
          })
      ),
      pause: vi.fn(() => {
        videoObj.paused = true;
      }),
      togglePlay: vi.fn(async () => true),
      seekTo: vi.fn(() => true),
      setVolume: vi.fn(),
      setMuted: vi.fn()
    });
    controller.attach(videoObj as unknown as HTMLVideoElement);

    // 1) Rapid play -> pause where play resolves AFTER pause: stale play must not emit onIntegratedCommandIssued
    const playPromise1 = controller.play();
    controller.pause();
    resolvePlay(true);
    await playPromise1;

    expect(onCommandError).not.toHaveBeenCalled();
    expect(onCommandIssued).toHaveBeenCalledTimes(1);
    expect(onCommandIssued).toHaveBeenCalledWith('pause', { paused: true });

    // 2) Interrupted play rejecting with AbortError must NOT trigger emergency command error
    const playPromise2 = controller.play();
    rejectAbortPlay(new DOMException('The play() request was interrupted by a call to pause()', 'AbortError'));
    await playPromise2;

    expect(onCommandError).not.toHaveBeenCalled();

    // Verify window listener stays alive and suppresses Space keyup so native player never double-toggles
    const spaceEvt = createKeyEvent('Space');
    winTarget.dispatch('keydown', spaceEvt);
    expect(spaceEvt.defaultPrevented).toBe(true);

    const spaceKeyUpEvt = createKeyEvent('Space');
    winTarget.dispatch('keyup', spaceKeyUpEvt);
    expect(spaceKeyUpEvt.defaultPrevented).toBe(true);
    expect(spaceKeyUpEvt.propagationStopped).toBe(true);

    controller.destroy();
  });

  it('keeps integrated chrome mode stable across rapid Space pause/play spam with async play() promises', async () => {
    vi.useFakeTimers();
    const { winTarget } = stubNodeWindowAndDocument();
    const videoTarget = createEventTargetMock();
    const chromeController = new ChromeModeController({ onModeChange: () => {} });
    const { el: container } = createMockContainer(1280, 720);

    const pendingPlays: Array<(ok: boolean) => void> = [];
    const videoObj = {
      isConnected: true,
      duration: 300,
      currentTime: 25,
      paused: false,
      ended: false,
      seeking: false,
      volume: 1,
      muted: false,
      playbackRate: 1,
      readyState: 4,
      disablePictureInPicture: false,
      buffered: { length: 1, start: () => 0, end: () => 60 },
      getBoundingClientRect: () => ({ width: 1280, height: 720 }),
      addEventListener: videoTarget.addEventListener,
      removeEventListener: videoTarget.removeEventListener
    };

    chromeController.evaluate({
      settings: { ...DEFAULT_SETTINGS, enabled: true, playerUiMode: 'auto' },
      service: createMockService(true),
      player: createMockPlayer(),
      container,
      video: videoObj as unknown as HTMLVideoElement,
      hostElement: { isConnected: true } as unknown as HTMLElement,
      isAdShowing: false,
      currentUrl: new URL('https://example.com/watch?v=123')
    });
    expect(chromeController.getMode()).toBe('integrated');

    const controller = new VideoController({
      onTimeUpdate: () => {},
      onSeeked: () => {},
      onAltKeyChange: () => {},
      onRepeatCue: () => false,
      onPreviousCue: () => false,
      onNextCue: () => false,
      onSaveActiveWord: () => false,
      hasCues: () => true,
      isAdShowing: () => false,
      isPopupOpen: () => false,
      onClosePopup: () => {},
      shouldPauseOnAltHold: () => false,
      isOverlayEnabled: () => true,
      isIntegratedChromeActive: () => chromeController.getMode() === 'integrated',
      onIntegratedCommandStarted: (cmd) => chromeController.notifyCommandStarted(cmd),
      onIntegratedCommandError: (cmd, err) => chromeController.reportCommandException(cmd, err),
      onIntegratedCommandIssued: (cmd, expected) => {
        chromeController.verifyCommandEffect(
          cmd,
          videoObj as unknown as HTMLVideoElement,
          expected,
          () => controller.isBuffering()
        );
      }
    });

    controller.setControlAdapter({
      play: () => {
        // HTML5 spec: play() flips video.paused to false synchronously while Promise awaits media pipeline
        videoObj.paused = false;
        return new Promise<boolean>((resolve) => {
          pendingPlays.push(resolve);
        });
      },
      pause: () => {
        videoObj.paused = true;
      },
      togglePlay: async () => true,
      seekTo: () => true,
      setVolume: () => {},
      setMuted: () => {}
    });
    controller.attach(videoObj as unknown as HTMLVideoElement);

    // Simulate rapid Space presses where play() resolves >250ms asynchronously (overlapping the 400ms health check)
    for (let i = 0; i < 6; i++) {
      // Press Space -> Pause
      winTarget.dispatch('keydown', createKeyEvent('Space'));
      winTarget.dispatch('keyup', createKeyEvent('Space'));
      vi.advanceTimersByTime(180);

      // Press Space -> Play (flips video.paused = false synchronously, resolves 300ms later, past the 400ms mark!)
      winTarget.dispatch('keydown', createKeyEvent('Space'));
      winTarget.dispatch('keyup', createKeyEvent('Space'));
      vi.advanceTimersByTime(260);
      expect(chromeController.getMode()).toBe('integrated');

      while (pendingPlays.length > 0) {
        pendingPlays.shift()?.(true);
      }
      await Promise.resolve();
      vi.advanceTimersByTime(120);
    }

    vi.advanceTimersByTime(1000);
    expect(chromeController.getMode()).toBe('integrated');
    expect(chromeController.getFallbackReason()).toBeNull();

    controller.destroy();
    chromeController.destroy();
  });

  it('prevents universal Player-First adapter from overriding or registering on static dedicated services', async () => {
    stubNodeWindowAndDocument();
    (window as unknown as Record<string, unknown>).location = {
      href: 'https://www.video-host.test/watch?v=1',
      hostname: 'www.video-host.test'
    };
    const dedicatedDestroySpy = vi.fn();
    const dedicatedService: ServicePlugin = {
      ...createMockService(true),
      id: 'dedicated-video',
      hostMatches: ['*://*.video-host.test/*', '*://video-host.test/*'],
      capabilities: {
        cueSeeking: true,
        nativeTranslatedTrack: false,
        dynamicModule: false,
        integratedPlayerChrome: true
      },
      initIsolatedSession: () => dedicatedDestroySpy
    };
    const universalService: ServicePlugin = {
      ...createMockService(false),
      id: 'universal',
      hostMatches: [],
      capabilities: {
        cueSeeking: true,
        nativeTranslatedTrack: false,
        dynamicModule: true,
        integratedPlayerChrome: false
      }
    };

    const cleanupDedicated = initContentRunner(dedicatedService);
    const cleanupUniversal = initContentRunner(universalService);
    expect(
      (window as unknown as Record<string, unknown>).__LANGAI_PRIMARY_SERVICE_ID__
    ).toBe('dedicated-video');

    cleanupUniversal();
    expect(dedicatedDestroySpy).not.toHaveBeenCalled();

    const mgr = createModuleManager([dedicatedService]);
    const res = await mgr.enableCustomDomain('www.video-host.test');
    expect(res.success).toBe(false);

    cleanupDedicated();
  });
});
