import {
  DEFAULT_KEYBINDINGS,
  type BufferedRange,
  type KeybindingsMap,
  type PlayerControlAdapter,
  type PlayerMetadataPayload,
  type PlayerPlaybackSnapshot,
  type SubtitleCue
} from '@langai/contracts';
import {
  quantizePlaybackRate,
  resolveDynamicPlaybackRate,
  type DynamicPlaybackRateOptions
} from '@langai/subtitle-kit';
import {
  isHoldKeybindRelease,
  matchesHoldKeybind,
  matchesTapKeybind
} from '../utils/keybinds';

interface VendorPitchVideoElement extends HTMLVideoElement {
  mozPreservesPitch?: boolean;
  webkitPreservesPitch?: boolean;
}

interface VendorFullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface VendorFullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

export function createDefaultPlaybackSnapshot(): PlayerPlaybackSnapshot {
  return {
    paused: true,
    ended: false,
    buffering: false,
    isLive: false,
    currentTime: 0,
    duration: 0,
    volume: 1,
    muted: false,
    playbackRate: 1,
    isFullscreen: false,
    isPictureInPicture: false,
    isTheaterMode: false,
    supportsTheaterMode: false,
    supportsPictureInPicture: false,
    bufferedRanges: [],
    qualities: [],
    chapters: []
  };
}

function readBufferedRanges(video: HTMLVideoElement): BufferedRange[] {
  const ranges: BufferedRange[] = [];
  try {
    const buffered = video.buffered;
    if (!buffered) return ranges;
    for (let i = 0; i < buffered.length; i++) {
      const start = buffered.start(i);
      const end = buffered.end(i);
      if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
        ranges.push({ start, end });
      }
    }
  } catch {
    // Ignore detached TimeRanges errors
  }
  return ranges;
}

function isDocumentFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as VendorFullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

function isKeyBoundByUser(e: KeyboardEvent, keybindings: KeybindingsMap): boolean {
  for (const binding of Object.values(keybindings)) {
    if (binding && matchesTapKeybind(e, binding)) {
      return true;
    }
  }
  return false;
}

function applyPreservesPitch(video: HTMLVideoElement): void {
  const vendorVideo = video as VendorPitchVideoElement;
  try {
    vendorVideo.preservesPitch = true;
  } catch {
    // Ignore unsupported preservesPitch assignment
  }
  try {
    vendorVideo.mozPreservesPitch = true;
  } catch {
    // Ignore unsupported vendor property
  }
  try {
    vendorVideo.webkitPreservesPitch = true;
  } catch {
    // Ignore unsupported vendor property
  }
}

export interface VideoControllerCallbacks {
  onTimeUpdate: (currentTimeSec: number) => void;
  onSeeked: () => void;
  onRepeatCue: () => boolean | void;
  onPreviousCue: () => boolean | void;
  onNextCue: () => boolean | void;
  onSaveActiveWord: () => boolean | void;
  onClosePopup: () => void;
  onAltKeyChange: (pressed: boolean) => void;
  onAdjustFontSize?: (delta: number) => void;
  shouldPauseOnAltHold?: () => boolean;
  isPopupOpen: () => boolean;
  hasCues: () => boolean;
  isOverlayEnabled: () => boolean;
  isAdShowing: () => boolean;
  getKeybindings?: () => KeybindingsMap;
  onCycleSubtitleMode?: () => void;
  onCycleTrackMode?: () => void;
  onToggleAutoPause?: () => void;
  onPauseTimerTick?: (remainingSec: number | null) => void;
  onDecreaseSpeed?: () => void;
  onIncreaseSpeed?: () => void;
  onResetSpeed?: () => void;
  onPlaybackRateFallback?: () => void;
  onPlaybackRateApplied?: (effectiveRate: number) => void;
  onPlaybackStateChange?: (snapshot: PlayerPlaybackSnapshot) => void;
  isIntegratedChromeActive?: () => boolean;
  isPlayerHoveredOrFocused?: () => boolean;
  onIntegratedCommandStarted?: (commandName: 'play' | 'pause' | 'seek') => void;
  onIntegratedCommandError?: (commandName: string, error: unknown) => void;
  onIntegratedCommandIssued?: (
    commandName: 'play' | 'pause' | 'seek',
    expected: { paused?: boolean; targetTimeSec?: number; initialTimeSec?: number }
  ) => void;
  onOsdEvent?: (kind: 'play' | 'pause' | 'volume' | 'mute' | 'seek', label: string) => void;
}

export class VideoController {
  private video: HTMLVideoElement | null = null;
  private rafId: number | null = null;
  private wasPlayingBeforePopup = false;
  private inspecting = false;
  private resumingProgrammatically = false;
  private pausedByAlt = false;
  private isHoldingKey = false;
  private pauseTimerIntervalId: number | null = null;
  private lastReportedCountdown: number | null = null;
  private callbacks: VideoControllerCallbacks;
  private windowAbortController: AbortController | null = null;
  private videoAbortController: AbortController | null = null;
  private desiredPlaybackRate = 1.0;
  private isSettingRateProgrammatically = false;
  private playbackRateSupported = true;
  private rateRestoreTimestamps: number[] = [];
  private controlAdapter: PlayerControlAdapter | null = null;
  private playerContainer: HTMLElement | null = null;
  private buffering = false;
  private playbackCommandSeq = 0;
  private suppressedMediaKeyCodes = new Set<string>();
  private externalMetadata: PlayerMetadataPayload = {};

  constructor(callbacks: VideoControllerCallbacks) {
    this.callbacks = callbacks;
    this.bindWindowListeners();
  }

  private bindWindowListeners(): void {
    this.windowAbortController?.abort();
    const controller = new AbortController();
    this.windowAbortController = controller;

    window.addEventListener(
      'keydown',
      (e: KeyboardEvent) => this.handleKeyDown(e),
      { capture: true, signal: controller.signal }
    );
    window.addEventListener(
      'keypress',
      (e: KeyboardEvent) => {
        if (e.code && this.suppressedMediaKeyCodes.has(e.code)) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      { capture: true, signal: controller.signal }
    );
    window.addEventListener(
      'keyup',
      (e: KeyboardEvent) => this.handleKeyUp(e),
      { capture: true, signal: controller.signal }
    );
    window.addEventListener(
      'blur',
      () => {
        this.suppressedMediaKeyCodes.clear();
        if (this.isHoldingKey) {
          this.isHoldingKey = false;
          this.callbacks.onAltKeyChange(false);
          this.handleAltRelease();
        }
      },
      { signal: controller.signal }
    );
    if (typeof document !== 'undefined') {
      document.addEventListener(
        'visibilitychange',
        () => {
          if (document.hidden) {
            this.stopLoop();
          } else {
            this.syncLoopState();
          }
        },
        { signal: controller.signal }
      );
      const handleFullscreenChange = (): void => {
        this.emitPlaybackSnapshot();
      };
      document.addEventListener('fullscreenchange', handleFullscreenChange, {
        signal: controller.signal
      });
      document.addEventListener('webkitfullscreenchange', handleFullscreenChange, {
        signal: controller.signal
      });
    }
  }

  public attach(videoElement: HTMLVideoElement | null): void {
    if (this.video === videoElement) {
      this.syncLoopState();
      return;
    }

    this.stopLoop();
    this.clearPauseTimer();
    this.videoAbortController?.abort();
    this.videoAbortController = null;
    this.video = videoElement;
    this.buffering = false;

    if (this.video) {
      const videoCtrl = new AbortController();
      this.videoAbortController = videoCtrl;
      const attachedVideo = this.video;

      // If user manually resumes playback while WordPopup is open, clear wasPlayingBeforePopup
      attachedVideo.addEventListener(
        'play',
        () => {
          this.buffering = false;
          this.clearPauseTimer();
          if (this.inspecting && !this.resumingProgrammatically) {
            this.wasPlayingBeforePopup = false;
          }
          this.syncLoopState();
          this.emitPlaybackSnapshot();
        },
        { signal: videoCtrl.signal }
      );

      attachedVideo.addEventListener(
        'playing',
        () => {
          this.buffering = false;
          this.syncLoopState();
          this.emitPlaybackSnapshot();
        },
        { signal: videoCtrl.signal }
      );

      attachedVideo.addEventListener(
        'pause',
        () => {
          this.buffering = false;
          this.stopLoop();
          this.emitPlaybackSnapshot();
        },
        { signal: videoCtrl.signal }
      );

      attachedVideo.addEventListener(
        'ended',
        () => {
          this.buffering = false;
          this.stopLoop();
          this.emitPlaybackSnapshot();
        },
        { signal: videoCtrl.signal }
      );

      attachedVideo.addEventListener(
        'waiting',
        () => {
          this.buffering = true;
          this.emitPlaybackSnapshot();
        },
        { signal: videoCtrl.signal }
      );

      attachedVideo.addEventListener(
        'canplay',
        () => {
          if (this.buffering) {
            this.buffering = false;
            this.emitPlaybackSnapshot();
          }
        },
        { signal: videoCtrl.signal }
      );

      const snapshotEvents = [
        'volumechange',
        'durationchange',
        'loadedmetadata',
        'progress',
        'enterpictureinpicture',
        'leavepictureinpicture'
      ] as const;
      for (const evtName of snapshotEvents) {
        attachedVideo.addEventListener(
          evtName,
          () => {
            this.emitPlaybackSnapshot();
          },
          { signal: videoCtrl.signal }
        );
      }

      attachedVideo.addEventListener(
        'seeking',
        () => {
          this.clearPauseTimer();
        },
        { signal: videoCtrl.signal }
      );

      attachedVideo.addEventListener(
        'seeked',
        () => {
          this.callbacks.onTimeUpdate(attachedVideo.currentTime);
          this.callbacks.onSeeked();
          this.syncLoopState();
          this.emitPlaybackSnapshot();
        },
        { signal: videoCtrl.signal }
      );

      attachedVideo.addEventListener(
        'timeupdate',
        () => {
          if (
            attachedVideo.paused ||
            attachedVideo.ended ||
            (typeof document !== 'undefined' && document.hidden)
          ) {
            this.callbacks.onTimeUpdate(attachedVideo.currentTime);
          }
        },
        { signal: videoCtrl.signal }
      );

      attachedVideo.addEventListener(
        'ratechange',
        () => {
          if (!this.isSettingRateProgrammatically && this.playbackRateSupported) {
            if (Math.abs(attachedVideo.playbackRate - this.desiredPlaybackRate) > 0.03) {
              const now = Date.now();
              this.rateRestoreTimestamps = this.rateRestoreTimestamps.filter(
                (ts) => now - ts < 500
              );
              if (this.rateRestoreTimestamps.length < 3) {
                this.rateRestoreTimestamps.push(now);
                this.setPlaybackRate(this.desiredPlaybackRate);
              }
            }
          }
          this.emitPlaybackSnapshot();
        },
        { signal: videoCtrl.signal }
      );

      this.callbacks.onTimeUpdate(attachedVideo.currentTime);
      this.syncLoopState();
      this.emitPlaybackSnapshot();
    } else {
      this.emitPlaybackSnapshot();
    }
  }

  public getVideo(): HTMLVideoElement | null {
    return this.video;
  }

  public setControlAdapter(adapter: PlayerControlAdapter | null): void {
    if (this.controlAdapter === adapter) return;
    try {
      this.controlAdapter?.dispose?.();
    } catch {
      // Ignore adapter dispose errors
    }
    this.controlAdapter = adapter;
    this.emitPlaybackSnapshot();
  }

  public setPlayerContainer(container: HTMLElement | null): void {
    this.playerContainer = container;
  }

  public setPlayerMetadata(meta: PlayerMetadataPayload): void {
    this.externalMetadata = {
      ...this.externalMetadata,
      ...meta
    };
    this.emitPlaybackSnapshot();
  }

  public clearPlayerMetadata(): void {
    this.externalMetadata = {};
    this.emitPlaybackSnapshot();
  }

  public isBuffering(): boolean {
    return this.buffering;
  }

  public getPlaybackSnapshot(): PlayerPlaybackSnapshot {
    const video = this.video;
    if (!video) {
      return createDefaultPlaybackSnapshot();
    }
    const rawDuration = video.duration;
    const isLive =
      this.externalMetadata.isLive ??
      (rawDuration === Number.POSITIVE_INFINITY || (video.readyState >= 1 && !Number.isFinite(rawDuration)));
    const duration = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0;
    const currentTime = Number.isFinite(video.currentTime) ? Math.max(0, video.currentTime) : 0;
    const volume = Number.isFinite(video.volume)
      ? Math.max(0, Math.min(1, video.volume))
      : this.externalMetadata.volume ?? 1;
    const muted = Boolean(video.muted || volume === 0);
    const playbackRate = Number.isFinite(video.playbackRate) && video.playbackRate > 0 ? video.playbackRate : 1;
    const isFullscreen = isDocumentFullscreen();
    const isPictureInPicture =
      typeof document !== 'undefined' &&
      'pictureInPictureElement' in document &&
      document.pictureInPictureElement === video;
    const supportsPictureInPicture =
      typeof document !== 'undefined' &&
      Boolean((document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled) &&
      typeof video.requestPictureInPicture === 'function' &&
      !video.disablePictureInPicture;

    return {
      paused: Boolean(video.paused),
      ended: Boolean(video.ended),
      buffering: this.buffering,
      isLive,
      currentTime,
      duration,
      volume,
      muted,
      playbackRate,
      isFullscreen,
      isPictureInPicture,
      isTheaterMode: Boolean(this.externalMetadata.isTheaterMode),
      supportsTheaterMode: Boolean(
        this.externalMetadata.supportsTheaterMode || this.controlAdapter?.toggleTheaterMode
      ),
      supportsPictureInPicture,
      bufferedRanges: readBufferedRanges(video),
      qualities: this.externalMetadata.qualities ?? [],
      chapters: this.externalMetadata.chapters ?? []
    };
  }

  private emitPlaybackSnapshot(): void {
    this.callbacks.onPlaybackStateChange?.(this.getPlaybackSnapshot());
  }

  public async play(): Promise<boolean> {
    if (!this.video) return false;
    this.clearPauseTimer();
    const seq = ++this.playbackCommandSeq;
    this.callbacks.onIntegratedCommandStarted?.('play');
    try {
      if (this.controlAdapter) {
        const result = await this.controlAdapter.play();
        if (seq === this.playbackCommandSeq) {
          this.callbacks.onIntegratedCommandIssued?.('play', { paused: false });
        }
        return result;
      }
      await this.video.play();
      if (seq === this.playbackCommandSeq) {
        this.callbacks.onIntegratedCommandIssued?.('play', { paused: false });
      }
      return true;
    } catch (err) {
      // Rapid Space play/pause toggles abort in-flight video.play() promises; never treat AbortError as a fatal adapter failure
      const isBenignAbort =
        (typeof DOMException !== 'undefined' && err instanceof DOMException && err.name === 'AbortError') ||
        (typeof err === 'object' && err !== null && (err as { name?: unknown }).name === 'AbortError');
      if (
        !isBenignAbort &&
        seq === this.playbackCommandSeq &&
        this.callbacks.isIntegratedChromeActive?.() &&
        this.controlAdapter
      ) {
        this.callbacks.onIntegratedCommandError?.('play', err);
      }
      return false;
    }
  }

  public pause(): void {
    if (!this.video) return;
    this.clearPauseTimer();
    this.playbackCommandSeq += 1;
    this.callbacks.onIntegratedCommandStarted?.('pause');
    try {
      if (this.controlAdapter) {
        this.controlAdapter.pause();
      } else {
        this.video.pause();
      }
      this.callbacks.onIntegratedCommandIssued?.('pause', { paused: true });
    } catch (err) {
      if (this.callbacks.isIntegratedChromeActive?.()) {
        this.callbacks.onIntegratedCommandError?.('pause', err);
      }
    }
  }

  public async togglePlay(): Promise<boolean> {
    if (!this.video) return false;
    const wasPaused = this.video.paused || this.video.ended;
    if (wasPaused) {
      if (this.video.ended) {
        this.seekTo(0);
      }
      this.callbacks.onOsdEvent?.('play', '');
      return this.play();
    }
    this.callbacks.onOsdEvent?.('pause', '');
    this.pause();
    return true;
  }

  public setVolume(volume0to1: number): void {
    if (!this.video || !Number.isFinite(volume0to1)) return;
    const clamped = Math.max(0, Math.min(1, volume0to1));
    try {
      if (this.controlAdapter) {
        this.controlAdapter.setVolume(clamped);
      } else {
        this.video.volume = clamped;
        if (clamped > 0 && this.video.muted) {
          this.video.muted = false;
        }
      }
    } catch {
      // Fallback to direct video volume
      this.video.volume = clamped;
    }
    this.callbacks.onOsdEvent?.('volume', `${Math.round(clamped * 100)}%`);
    this.emitPlaybackSnapshot();
  }

  public setMuted(muted: boolean): void {
    if (!this.video) return;
    try {
      if (this.controlAdapter) {
        this.controlAdapter.setMuted(muted);
      } else {
        this.video.muted = muted;
      }
    } catch {
      this.video.muted = muted;
    }
    this.callbacks.onOsdEvent?.('mute', muted ? '0%' : `${Math.round((this.video.volume ?? 1) * 100)}%`);
    this.emitPlaybackSnapshot();
  }

  public toggleMute(): void {
    if (!this.video) return;
    const nextMuted = !(this.video.muted || this.video.volume === 0);
    if (!nextMuted && this.video.volume === 0) {
      this.setVolume(0.5);
    }
    this.setMuted(nextMuted);
  }

  public stepTime(deltaSec: number): boolean {
    if (!this.video || !Number.isFinite(deltaSec)) return false;
    const duration = Number.isFinite(this.video.duration) && this.video.duration > 0
      ? this.video.duration
      : Number.POSITIVE_INFINITY;
    const target = Math.max(0, Math.min(duration, this.video.currentTime + deltaSec));
    const ok = this.seekTo(target);
    if (ok) {
      const sign = deltaSec >= 0 ? '+' : '';
      this.callbacks.onOsdEvent?.('seek', `${sign}${Math.round(deltaSec)}s`);
    }
    return ok;
  }

  public setQuality(qualityId: string): void {
    if (!qualityId) return;
    try {
      this.controlAdapter?.setQuality?.(qualityId);
    } catch {
      // Ignore quality switch errors
    }
  }

  public toggleTheaterMode(): void {
    try {
      this.controlAdapter?.toggleTheaterMode?.();
    } catch {
      // Ignore theater mode errors
    }
  }

  public async toggleFullscreen(container?: HTMLElement | null): Promise<void> {
    if (this.controlAdapter?.toggleFullscreen) {
      try {
        await this.controlAdapter.toggleFullscreen();
        this.emitPlaybackSnapshot();
        return;
      } catch {
        // Fallback to standard Fullscreen API
      }
    }
    if (typeof document === 'undefined') return;
    const doc = document as VendorFullscreenDocument;
    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        }
      } else {
        const target = (container ?? this.playerContainer ?? this.video) as VendorFullscreenElement | null;
        if (!target) return;
        if (typeof target.requestFullscreen === 'function') {
          await target.requestFullscreen();
        } else if (typeof target.webkitRequestFullscreen === 'function') {
          await target.webkitRequestFullscreen();
        }
      }
    } catch {
      // Ignore fullscreen request errors
    } finally {
      this.emitPlaybackSnapshot();
    }
  }

  public async togglePictureInPicture(): Promise<void> {
    if (this.controlAdapter?.togglePictureInPicture) {
      try {
        await this.controlAdapter.togglePictureInPicture();
        this.emitPlaybackSnapshot();
        return;
      } catch {
        // Fallback to standard PiP API
      }
    }
    if (!this.video || typeof document === 'undefined') return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (typeof this.video.requestPictureInPicture === 'function') {
        await this.video.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP errors
    } finally {
      this.emitPlaybackSnapshot();
    }
  }

  public getCurrentTime(): number {
    return this.video ? this.video.currentTime : 0;
  }

  public isPaused(): boolean {
    return this.video ? this.video.paused : true;
  }

  public isLoopRunning(): boolean {
    return this.rafId !== null;
  }

  public pauseForInspection(): void {
    const hadActivePauseTimer = this.pauseTimerIntervalId !== null;
    this.pausedByAlt = false;
    this.clearPauseTimer();
    if (!this.video) return;
    if (!this.inspecting) {
      this.wasPlayingBeforePopup = !this.video.paused || hadActivePauseTimer;
      this.inspecting = true;
    }
    if (!this.video.paused) {
      this.video.pause();
    }
  }

  public resumeFromInspection(allowAutoResume = true): void {
    const shouldResume =
      allowAutoResume && this.inspecting && this.wasPlayingBeforePopup;
    this.inspecting = false;
    this.wasPlayingBeforePopup = false;
    this.pausedByAlt = false;

    if (shouldResume && this.video && this.video.paused) {
      this.resumingProgrammatically = true;
      void this.video
        .play()
        .catch(() => undefined)
        .finally(() => {
          this.resumingProgrammatically = false;
        });
    }
  }

  public resetInspectionState(): void {
    this.inspecting = false;
    this.wasPlayingBeforePopup = false;
    this.resumingProgrammatically = false;
    this.pausedByAlt = false;
    this.clearPauseTimer();
  }

  public isInspectionPaused(): boolean {
    return this.inspecting;
  }

  public seekTo(timeSec: number, options?: { pause?: boolean }): boolean {
    if (!this.video || !Number.isFinite(timeSec)) return false;
    this.clearPauseTimer();
    const initialTimeSec = this.video.currentTime;
    const clamped = Math.max(0, timeSec);
    this.callbacks.onIntegratedCommandStarted?.('seek');
    try {
      if (this.controlAdapter) {
        this.controlAdapter.seekTo(clamped);
      } else {
        this.video.currentTime = clamped;
      }
      if (options?.pause && !this.video.paused) {
        this.pause();
      }
      this.callbacks.onIntegratedCommandIssued?.('seek', {
        targetTimeSec: clamped,
        initialTimeSec
      });
      this.emitPlaybackSnapshot();
      return true;
    } catch (err) {
      if (this.callbacks.isIntegratedChromeActive?.()) {
        this.callbacks.onIntegratedCommandError?.('seek', err);
      }
      return false;
    }
  }

  public seekToAndPlay(timeSec: number): void {
    if (!this.video) return;
    this.clearPauseTimer();
    this.video.currentTime = Math.max(0, timeSec);
    if (this.video.paused) {
      void this.video.play().catch(() => undefined);
    }
  }

  public pauseVideo(): void {
    if (this.video && !this.video.paused) {
      this.video.pause();
    }
  }

  public setPlaybackRate(rate: number): boolean {
    const quantized = quantizePlaybackRate(rate);
    this.desiredPlaybackRate = quantized;
    if (!this.video || !this.playbackRateSupported) {
      return false;
    }

    let threw = false;
    this.isSettingRateProgrammatically = true;
    try {
      applyPreservesPitch(this.video);
      this.video.playbackRate = quantized;
    } catch {
      threw = true;
    } finally {
      this.isSettingRateProgrammatically = false;
    }

    if (threw || Math.abs(this.video.playbackRate - quantized) > 0.03) {
      this.playbackRateSupported = false;
      this.callbacks.onPlaybackRateFallback?.();
      return false;
    }

    this.callbacks.onPlaybackRateApplied?.(quantized);
    return true;
  }

  public isPlaybackRateSupported(): boolean {
    return this.playbackRateSupported;
  }

  public resetPlaybackRateSupport(): void {
    this.playbackRateSupported = true;
    this.rateRestoreTimestamps = [];
  }

  public applyDynamicPlaybackRate(
    currentTime: number,
    cues: readonly SubtitleCue[],
    opts: DynamicPlaybackRateOptions
  ): number {
    const res = resolveDynamicPlaybackRate(currentTime, cues, opts);
    if (
      Math.abs(this.desiredPlaybackRate - res.targetRate) >= 0.01 ||
      (this.video && Math.abs(this.video.playbackRate - res.targetRate) > 0.03)
    ) {
      this.setPlaybackRate(res.targetRate);
    }
    return res.targetRate;
  }

  public schedulePauseTimer(seconds: number): void {
    this.clearPauseTimer();
    if (seconds <= 0 || !this.video) return;

    const formatRemaining = (ms: number): number => {
      if (ms <= 0) return 0;
      if (ms < 10_000) {
        return Math.max(0.1, Math.ceil(ms / 100) / 10);
      }
      return Math.max(1, Math.ceil(ms / 1000));
    };

    const deadlineMs = Date.now() + Math.round(seconds * 1000);
    const initialSec = formatRemaining(seconds * 1000);
    this.lastReportedCountdown = initialSec;
    this.callbacks.onPauseTimerTick?.(initialSec);

    const checkTick = (): void => {
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs > 0) {
        const nextSec = formatRemaining(remainingMs);
        if (nextSec !== this.lastReportedCountdown) {
          this.lastReportedCountdown = nextSec;
          this.callbacks.onPauseTimerTick?.(nextSec);
        }
        return;
      }

      this.clearPauseTimer();
      if (
        this.video &&
        this.video.paused &&
        !this.inspecting &&
        !this.pausedByAlt &&
        !this.callbacks.isPopupOpen()
      ) {
        this.resumingProgrammatically = true;
        void this.video
          .play()
          .catch(() => undefined)
          .finally(() => {
            this.resumingProgrammatically = false;
          });
      }
    };

    this.pauseTimerIntervalId = window.setInterval(checkTick, 50);
  }

  public resumeAutoPause(): void {
    this.clearPauseTimer();
    if (this.video && this.video.paused) {
      this.resumingProgrammatically = true;
      void this.video
        .play()
        .catch(() => undefined)
        .finally(() => {
          this.resumingProgrammatically = false;
        });
    }
  }

  public clearPauseTimer(): void {
    if (this.pauseTimerIntervalId !== null) {
      window.clearInterval(this.pauseTimerIntervalId);
      this.pauseTimerIntervalId = null;
    }
    if (this.lastReportedCountdown !== null) {
      this.lastReportedCountdown = null;
      this.callbacks.onPauseTimerTick?.(null);
    }
  }

  public jumpToCue(cue: SubtitleCue | null): void {
    if (!cue) return;
    this.seekToAndPlay(cue.startTime);
  }

  public captureFrame(): string | null {
    const video = this.video;
    if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return null;
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 180;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, 320, 180);
      return canvas.toDataURL('image/webp', 0.75);
    } catch {
      // SecurityError when video source is DRM-protected or cross-origin tainted
      return null;
    }
  }

  public destroy(): void {
    this.stopLoop();
    this.videoAbortController?.abort();
    this.videoAbortController = null;
    this.windowAbortController?.abort();
    this.windowAbortController = null;
    try {
      this.controlAdapter?.dispose?.();
    } catch {
      // Ignore adapter dispose errors
    }
    this.controlAdapter = null;
    this.playerContainer = null;
    this.resetInspectionState();
    this.video = null;
  }

  private shouldRunLoop(): boolean {
    if (!this.video) return false;
    if (this.video.paused || this.video.ended) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    return true;
  }

  private syncLoopState(): void {
    if (this.shouldRunLoop()) {
      this.startLoop();
    } else {
      this.stopLoop();
    }
  }

  private startLoop(): void {
    if (this.rafId !== null || !this.shouldRunLoop()) return;
    const tick = (): void => {
      this.rafId = null;
      if (!this.shouldRunLoop() || !this.video) {
        return;
      }
      this.callbacks.onTimeUpdate(this.video.currentTime);
      if (this.shouldRunLoop()) {
        this.rafId = window.requestAnimationFrame(tick);
      }
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private getDeepActiveElement(): Element | null {
    if (typeof document === 'undefined') return null;
    let active: Element | null = document.activeElement;
    const seen = new Set<Element>();
    while (active && !seen.has(active)) {
      seen.add(active);
      const next = active.shadowRoot?.activeElement ?? null;
      if (!next) break;
      active = next;
    }
    return active;
  }

  private isInteractiveElement(node: unknown): boolean {
    if (!node || typeof node !== 'object') return false;
    const el = node as {
      tagName?: unknown;
      getAttribute?: (name: string) => string | null;
      closest?: (selector: string) => Element | null;
    };
    const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
    if (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') {
      return true;
    }
    if (typeof el.getAttribute === 'function') {
      const role = el.getAttribute('role')?.toLowerCase();
      if (role === 'button' || role === 'slider') {
        return true;
      }
    }
    if (typeof el.closest === 'function') {
      if (el.closest('button, a, summary, [role="button"], [role="slider"]')) {
        return true;
      }
    }
    return false;
  }

  private isInteractiveControlEvent(e: KeyboardEvent): boolean {
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    const target = path[0] ?? e.target;
    if (this.isInteractiveElement(target)) {
      return true;
    }
    const active = this.getDeepActiveElement();
    if (active && this.isInteractiveElement(active)) {
      return true;
    }
    return false;
  }

  private isEditableEvent(e: KeyboardEvent): boolean {
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    const target = (path[0] ?? e.target) as HTMLElement | null;
    if (typeof HTMLElement !== 'undefined' && target instanceof HTMLElement) {
      const tagName = target.tagName;
      if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
        return true;
      }
      if (target.isContentEditable) {
        return true;
      }
      if (target.closest('[contenteditable="true"], input, textarea, select')) {
        return true;
      }
    }

    const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
    if (typeof HTMLElement !== 'undefined' && activeEl instanceof HTMLElement) {
      const tagName = activeEl.tagName;
      if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
        return true;
      }
      if (activeEl.isContentEditable) {
        return true;
      }
      if (activeEl.closest('[contenteditable="true"], input, textarea, select')) {
        return true;
      }
    }

    return false;
  }

  private isAdPlaying(): boolean {
    return Boolean(this.callbacks.isAdShowing?.());
  }

  private hasActiveSubtitles(): boolean {
    if (this.callbacks.isOverlayEnabled && !this.callbacks.isOverlayEnabled()) {
      return false;
    }
    if (this.isAdPlaying()) {
      return false;
    }
    if (this.callbacks.hasCues && !this.callbacks.hasCues()) {
      return false;
    }
    return true;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.isEditableEvent(e)) return;

    const keybindings = this.callbacks.getKeybindings
      ? this.callbacks.getKeybindings()
      : DEFAULT_KEYBINDINGS;

    if (!e.repeat) {
      if (e.code === 'Escape' && this.callbacks.isPopupOpen()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.callbacks.onClosePopup();
        return;
      }

      const holdBind = keybindings.holdPeekAndPause;
      if (holdBind && matchesHoldKeybind(e, holdBind)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.isHoldingKey = true;
        this.callbacks.onAltKeyChange(true);

        const isOverlay = this.callbacks.isOverlayEnabled ? this.callbacks.isOverlayEnabled() : true;
        if (!isOverlay || this.isAdPlaying()) {
          return;
        }

        const shouldPause = this.callbacks.shouldPauseOnAltHold
          ? this.callbacks.shouldPauseOnAltHold()
          : true;

        if (shouldPause && this.video && !this.video.paused && !this.video.ended) {
          this.pausedByAlt = true;
          this.video.pause();
        } else {
          this.pausedByAlt = false;
        }
        return;
      }

      if (this.hasActiveSubtitles()) {
        if (keybindings.repeatCue && matchesTapKeybind(e, keybindings.repeatCue)) {
          const handled = this.callbacks.onRepeatCue();
          if (handled !== false) {
            e.preventDefault();
            e.stopImmediatePropagation();
          }
          return;
        }

        if (keybindings.prevCue && matchesTapKeybind(e, keybindings.prevCue)) {
          const handled = this.callbacks.onPreviousCue();
          if (handled !== false) {
            e.preventDefault();
            e.stopImmediatePropagation();
          }
          return;
        }

        if (keybindings.nextCue && matchesTapKeybind(e, keybindings.nextCue)) {
          const handled = this.callbacks.onNextCue();
          if (handled !== false) {
            e.preventDefault();
            e.stopImmediatePropagation();
          }
          return;
        }

        if (keybindings.cycleSubtitleMode && matchesTapKeybind(e, keybindings.cycleSubtitleMode)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.callbacks.onCycleSubtitleMode?.();
          return;
        }

        if (keybindings.cycleTrackMode && matchesTapKeybind(e, keybindings.cycleTrackMode)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.callbacks.onCycleTrackMode?.();
          return;
        }

        if (keybindings.toggleAutoPause && matchesTapKeybind(e, keybindings.toggleAutoPause)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.callbacks.onToggleAutoPause?.();
          return;
        }

        if (keybindings.quickSaveCard && matchesTapKeybind(e, keybindings.quickSaveCard)) {
          const handled = this.callbacks.onSaveActiveWord();
          if (handled !== false) {
            e.preventDefault();
            e.stopImmediatePropagation();
          }
          return;
        }

        if (keybindings.decreaseSpeed && matchesTapKeybind(e, keybindings.decreaseSpeed)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.callbacks.onDecreaseSpeed?.();
          return;
        }

        if (keybindings.increaseSpeed && matchesTapKeybind(e, keybindings.increaseSpeed)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.callbacks.onIncreaseSpeed?.();
          return;
        }

        if (keybindings.resetSpeed && matchesTapKeybind(e, keybindings.resetSpeed)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.callbacks.onResetSpeed?.();
          return;
        }
      }
    }

    // Integrated Player Chrome standard media hotkeys (ONLY when integrated chrome is active)
    const isOverlayEnabled = this.callbacks.isOverlayEnabled
      ? this.callbacks.isOverlayEnabled()
      : true;
    const isIntegrated =
      Boolean(this.callbacks.isIntegratedChromeActive?.()) &&
      isOverlayEnabled &&
      !this.isAdPlaying() &&
      Boolean(this.video);

    if (!isIntegrated || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) {
      return;
    }

    if (e.code === 'Space' || e.code === 'KeyK') {
      if (e.code === 'Space' && this.isInteractiveControlEvent(e)) {
        return;
      }
      this.suppressedMediaKeyCodes.add(e.code);
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) {
        void this.togglePlay();
      }
      return;
    }

    if (isKeyBoundByUser(e, keybindings)) {
      return;
    }

    if (e.code === 'ArrowLeft') {
      this.suppressedMediaKeyCodes.add(e.code);
      e.preventDefault();
      e.stopImmediatePropagation();
      this.stepTime(-5);
      return;
    }

    if (e.code === 'ArrowRight') {
      this.suppressedMediaKeyCodes.add(e.code);
      e.preventDefault();
      e.stopImmediatePropagation();
      this.stepTime(5);
      return;
    }

    if (e.code === 'KeyJ') {
      this.suppressedMediaKeyCodes.add(e.code);
      e.preventDefault();
      e.stopImmediatePropagation();
      this.stepTime(-10);
      return;
    }

    if (e.code === 'KeyL') {
      this.suppressedMediaKeyCodes.add(e.code);
      e.preventDefault();
      e.stopImmediatePropagation();
      this.stepTime(10);
      return;
    }

    if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      const allowVolumeKeys =
        isDocumentFullscreen() || Boolean(this.callbacks.isPlayerHoveredOrFocused?.());
      if (allowVolumeKeys && this.video) {
        this.suppressedMediaKeyCodes.add(e.code);
        e.preventDefault();
        e.stopImmediatePropagation();
        const delta = e.code === 'ArrowUp' ? 0.05 : -0.05;
        const baseVol = this.video.muted ? 0 : this.video.volume;
        this.setVolume(Math.round((baseVol + delta) * 100) / 100);
      }
      return;
    }

    if (e.code === 'KeyM') {
      this.suppressedMediaKeyCodes.add(e.code);
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) {
        this.toggleMute();
      }
      return;
    }

    if (e.code === 'KeyF') {
      this.suppressedMediaKeyCodes.add(e.code);
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) {
        void this.toggleFullscreen();
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (e.code && this.suppressedMediaKeyCodes.has(e.code)) {
      this.suppressedMediaKeyCodes.delete(e.code);
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    const keybindings = this.callbacks.getKeybindings
      ? this.callbacks.getKeybindings()
      : DEFAULT_KEYBINDINGS;
    const holdBind = keybindings.holdPeekAndPause;
    if (this.isHoldingKey && holdBind && isHoldKeybindRelease(e, holdBind)) {
      this.isHoldingKey = false;
      this.callbacks.onAltKeyChange(false);
      this.handleAltRelease();
    }
  }

  private handleAltRelease(): void {
    if (this.pausedByAlt) {
      const isPopupOpen = this.inspecting || this.callbacks.isPopupOpen();
      if (!isPopupOpen && this.video && this.video.paused) {
        this.resumingProgrammatically = true;
        void this.video
          .play()
          .catch(() => undefined)
          .finally(() => {
            this.resumingProgrammatically = false;
          });
      }
      this.pausedByAlt = false;
    }
  }
}
