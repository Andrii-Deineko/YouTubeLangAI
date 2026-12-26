import type {
  ActiveChromeMode,
  ChromeFallbackReason,
  PlayerPlugin,
  ServicePlugin,
  UserSettings
} from '@langai/contracts';

export interface ChromeModeEvaluationInput {
  settings: UserSettings;
  service: ServicePlugin | null;
  player: PlayerPlugin | null;
  container: HTMLElement | null;
  video: HTMLVideoElement | null;
  hostElement: HTMLElement | null;
  isAdShowing: boolean;
  currentUrl: URL | null;
}

export interface ChromeModeControllerCallbacks {
  onModeChange: (mode: ActiveChromeMode, reason: ChromeFallbackReason | null) => void;
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void;
}

export const MIN_INTEGRATED_WIDTH = 320;
export const MIN_INTEGRATED_HEIGHT = 180;
const MOUNT_WATCHDOG_DELAY_MS = 400;
const COMMAND_HEALTH_DELAY_MS = 400;

export class ChromeModeController {
  private mode: ActiveChromeMode = 'fallback_overlay';
  private fallbackReason: ChromeFallbackReason | null = null;
  private passthroughRequested = false;
  private emergencyFallbackReason: ChromeFallbackReason | null = null;
  private consecutiveCommandFailures = 0;

  private suppressTeardown: (() => void) | null = null;
  private suppressedContainer: HTMLElement | null = null;
  private suppressedPlayer: PlayerPlugin | null = null;
  private isNativeChromeSuppressed = false;

  private resizeObserver: ResizeObserver | null = null;
  private observedContainer: HTMLElement | null = null;
  private mountCheckTimerId: number | null = null;
  private commandCheckTimers = new Map<'playback' | 'seek', number>();
  private commandGenerations: Record<'playback' | 'seek', number> = {
    playback: 0,
    seek: 0
  };
  private lastPlaybackCommandName: 'play' | 'pause' | null = null;
  private lastPlaybackCommandAt = 0;
  private lastInput: ChromeModeEvaluationInput | null = null;
  private disposed = false;

  private readonly callbacks: ChromeModeControllerCallbacks;

  constructor(callbacks: ChromeModeControllerCallbacks) {
    this.callbacks = callbacks;
  }

  public getMode(): ActiveChromeMode {
    return this.mode;
  }

  public getFallbackReason(): ChromeFallbackReason | null {
    return this.fallbackReason;
  }

  public isIntegrated(): boolean {
    return this.mode === 'integrated';
  }

  public isPassthroughActive(): boolean {
    return this.passthroughRequested;
  }

  public evaluate(input: ChromeModeEvaluationInput): ActiveChromeMode {
    if (this.disposed) return 'fallback_overlay';
    this.lastInput = input;

    const { nextMode, reason } = this.computeNextMode(input);
    const modeChanged = nextMode !== this.mode || reason !== this.fallbackReason;

    this.mode = nextMode;
    this.fallbackReason = reason;

    if (nextMode === 'integrated' && input.container && input.player) {
      this.applyNativeChromeSuppression(input.player, input.container, true);
      if (this.mode !== 'integrated') {
        // Emergency fallback occurred synchronously inside applyNativeChromeSuppression
        return this.mode;
      }
      this.startWatchdog(input.container);
    } else {
      this.restoreNativeChrome(input.player, input.container);
      if (nextMode === 'fallback_overlay' && reason === 'container-too-small' && input.container) {
        this.startWatchdog(input.container);
      } else {
        this.stopWatchdog();
      }
    }

    if (modeChanged) {
      this.callbacks.onModeChange(this.mode, this.fallbackReason);
    }

    return this.mode;
  }

  public setPassthrough(enabled: boolean): ActiveChromeMode {
    this.passthroughRequested = enabled;
    if (this.lastInput) {
      return this.evaluate(this.lastInput);
    }
    return this.mode;
  }

  public togglePassthrough(): ActiveChromeMode {
    return this.setPassthrough(!this.passthroughRequested);
  }

  public reportRenderError(error: unknown): void {
    const msg = error instanceof Error ? error.message : String(error);
    this.triggerEmergencyFallback('render-error', `Integrated player render error: ${msg}`);
  }

  public reportCommandException(commandName: string, error: unknown): void {
    const msg = error instanceof Error ? error.message : String(error);
    this.triggerEmergencyFallback(
      'command-failed',
      `Integrated player command "${commandName}" threw: ${msg}`
    );
  }

  public notifyCommandStarted(commandName: 'play' | 'pause' | 'seek'): void {
    if (this.disposed) return;
    const group: 'playback' | 'seek' = commandName === 'seek' ? 'seek' : 'playback';
    this.commandGenerations[group] += 1;
    const existingTimer = this.commandCheckTimers.get(group);
    if (existingTimer !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(existingTimer);
      this.commandCheckTimers.delete(group);
    }
    if (commandName === 'play' || commandName === 'pause') {
      const now = Date.now();
      if (
        this.lastPlaybackCommandName !== null &&
        this.lastPlaybackCommandName !== commandName &&
        now - this.lastPlaybackCommandAt < 650
      ) {
        // Rapid opposite play/pause toggles (e.g. Space spam) are user bursts, not broken adapters
        this.consecutiveCommandFailures = 0;
      }
      this.lastPlaybackCommandName = commandName;
      this.lastPlaybackCommandAt = now;
    }
  }

  public verifyCommandEffect(
    commandName: 'play' | 'pause' | 'seek',
    video: HTMLVideoElement | null,
    expected: { paused?: boolean; targetTimeSec?: number; initialTimeSec?: number },
    isBuffering: () => boolean
  ): void {
    const group: 'playback' | 'seek' = commandName === 'seek' ? 'seek' : 'playback';
    this.commandGenerations[group] += 1;
    const expectedGen = this.commandGenerations[group];
    const existingTimer = this.commandCheckTimers.get(group);
    if (existingTimer !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(existingTimer);
      this.commandCheckTimers.delete(group);
    }

    if (this.disposed || this.mode !== 'integrated' || !video || typeof window === 'undefined') {
      return;
    }
    if (video.readyState < 2 || isBuffering() || video.seeking || video.ended) {
      return;
    }

    const timerId = window.setTimeout(() => {
      if (this.commandCheckTimers.get(group) === timerId) {
        this.commandCheckTimers.delete(group);
      }
      if (this.commandGenerations[group] !== expectedGen) return;
      if (this.disposed || this.mode !== 'integrated' || !video.isConnected) return;
      if (video.readyState < 2 || isBuffering() || video.seeking || video.ended) return;

      let succeeded = true;
      if (commandName === 'play' && expected.paused === false) {
        succeeded = !video.paused;
      } else if (commandName === 'pause' && expected.paused === true) {
        succeeded = video.paused;
      } else if (
        commandName === 'seek' &&
        typeof expected.targetTimeSec === 'number' &&
        typeof expected.initialTimeSec === 'number'
      ) {
        const deltaRequested = Math.abs(expected.targetTimeSec - expected.initialTimeSec);
        if (deltaRequested >= 1) {
          const distToTarget = Math.abs(video.currentTime - expected.targetTimeSec);
          const movedFromInitial = Math.abs(video.currentTime - expected.initialTimeSec);
          succeeded = distToTarget <= Math.max(2.5, deltaRequested * 0.5) || movedFromInitial >= 0.5;
        }
      }

      if (succeeded) {
        this.consecutiveCommandFailures = 0;
      } else {
        this.consecutiveCommandFailures += 1;
        if (this.consecutiveCommandFailures >= 2) {
          this.triggerEmergencyFallback(
            'command-failed',
            `Integrated player command "${commandName}" failed to change video state twice consecutively`
          );
        }
      }
    }, COMMAND_HEALTH_DELAY_MS);

    this.commandCheckTimers.set(group, timerId);
  }

  public resetForNavigation(): void {
    this.emergencyFallbackReason = null;
    this.passthroughRequested = false;
    this.consecutiveCommandFailures = 0;
    this.lastPlaybackCommandName = null;
    this.lastPlaybackCommandAt = 0;
    this.clearCommandTimers();
    if (this.lastInput) {
      this.evaluate(this.lastInput);
    }
  }

  public resetForUserModeChange(): void {
    this.emergencyFallbackReason = null;
    this.passthroughRequested = false;
    this.consecutiveCommandFailures = 0;
    this.lastPlaybackCommandName = null;
    this.lastPlaybackCommandAt = 0;
    this.clearCommandTimers();
  }

  public destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopWatchdog();
    this.clearCommandTimers();
    this.restoreNativeChrome(this.lastInput?.player ?? null, this.lastInput?.container ?? null);
    this.lastInput = null;
  }

  private triggerEmergencyFallback(reason: ChromeFallbackReason, logMessage: string): void {
    if (this.disposed) return;
    const alreadyFailed = this.emergencyFallbackReason === reason && this.mode === 'fallback_overlay';
    this.emergencyFallbackReason = reason;
    this.restoreNativeChrome(this.lastInput?.player ?? null, this.lastInput?.container ?? null);
    this.stopWatchdog();

    const prevMode = this.mode;
    const prevReason = this.fallbackReason;
    this.mode = 'fallback_overlay';
    this.fallbackReason = reason;

    if (!alreadyFailed) {
      this.callbacks.onLog?.('warn', `${logMessage}; falling back to classic overlay`);
    }

    if (prevMode !== 'fallback_overlay' || prevReason !== reason) {
      this.callbacks.onModeChange('fallback_overlay', reason);
    }
  }

  private computeNextMode(input: ChromeModeEvaluationInput): {
    nextMode: ActiveChromeMode;
    reason: ChromeFallbackReason | null;
  } {
    const { settings, service, player, container, isAdShowing, currentUrl } = input;

    if (this.emergencyFallbackReason) {
      return { nextMode: 'fallback_overlay', reason: this.emergencyFallbackReason };
    }

    if (!settings.enabled) {
      return { nextMode: 'fallback_overlay', reason: 'user-setting-overlay' };
    }

    if (settings.playerUiMode === 'overlay') {
      return { nextMode: 'fallback_overlay', reason: 'user-setting-overlay' };
    }

    if (!service) {
      return { nextMode: 'fallback_overlay', reason: 'service-unsupported' };
    }

    if (settings.playerUiMode === 'auto' && service.capabilities.integratedPlayerChrome !== true) {
      return { nextMode: 'fallback_overlay', reason: 'service-unsupported' };
    }

    if (!player || player.supportsChromeReplacement !== true || !player.suppressNativeChrome) {
      return { nextMode: 'fallback_overlay', reason: 'player-unsupported' };
    }

    if (!container || !container.isConnected) {
      return { nextMode: 'fallback_overlay', reason: 'container-excluded' };
    }

    if (player.canReplaceChrome && currentUrl) {
      try {
        if (!player.canReplaceChrome(container, currentUrl)) {
          return { nextMode: 'fallback_overlay', reason: 'container-excluded' };
        }
      } catch {
        return { nextMode: 'fallback_overlay', reason: 'container-excluded' };
      }
    }

    const rect = container.getBoundingClientRect();
    if (rect.width < MIN_INTEGRATED_WIDTH || rect.height < MIN_INTEGRATED_HEIGHT) {
      return { nextMode: 'fallback_overlay', reason: 'container-too-small' };
    }

    if (isAdShowing) {
      return { nextMode: 'yielded_ad', reason: null };
    }

    if (this.passthroughRequested) {
      return { nextMode: 'yielded_passthrough', reason: null };
    }

    return { nextMode: 'integrated', reason: null };
  }

  private applyNativeChromeSuppression(
    player: PlayerPlugin,
    container: HTMLElement,
    suppress: boolean
  ): void {
    if (
      this.isNativeChromeSuppressed === suppress &&
      this.suppressedContainer === container &&
      this.suppressedPlayer === player
    ) {
      return;
    }

    this.restoreNativeChrome(this.suppressedPlayer, this.suppressedContainer);

    if (suppress && player.suppressNativeChrome) {
      try {
        this.suppressTeardown = player.suppressNativeChrome(container, true) ?? null;
        this.suppressedContainer = container;
        this.suppressedPlayer = player;
        this.isNativeChromeSuppressed = true;
      } catch (err) {
        this.reportCommandException('suppressNativeChrome', err);
      }
    }
  }

  private restoreNativeChrome(
    fallbackPlayer: PlayerPlugin | null,
    fallbackContainer: HTMLElement | null
  ): void {
    if (this.suppressTeardown) {
      try {
        this.suppressTeardown();
      } catch {
        // Ignore teardown errors
      }
      this.suppressTeardown = null;
    }

    const targetPlayer = this.suppressedPlayer ?? fallbackPlayer;
    const targetContainer = this.suppressedContainer ?? fallbackContainer;
    if (this.isNativeChromeSuppressed && targetPlayer?.suppressNativeChrome && targetContainer) {
      try {
        targetPlayer.suppressNativeChrome(targetContainer, false);
      } catch {
        // Ignore restore errors
      }
    }

    this.isNativeChromeSuppressed = false;
    this.suppressedContainer = null;
    this.suppressedPlayer = null;
  }

  private startWatchdog(container: HTMLElement): void {
    if (this.observedContainer === container && this.resizeObserver) {
      return;
    }
    this.stopWatchdog();
    this.observedContainer = container;

    const checkGeometry = (): void => {
      if (this.disposed || !this.lastInput) return;

      if (this.mode !== 'integrated') {
        if (this.mode === 'fallback_overlay' && this.fallbackReason === 'container-too-small') {
          const hostReady = !this.lastInput.hostElement || this.lastInput.hostElement.isConnected;
          const rect = container.getBoundingClientRect();
          if (
            hostReady &&
            rect.width >= MIN_INTEGRATED_WIDTH &&
            rect.height >= MIN_INTEGRATED_HEIGHT
          ) {
            this.evaluate(this.lastInput);
          }
        }
        return;
      }

      const { hostElement, video } = this.lastInput;

      if (hostElement && !hostElement.isConnected) {
        this.restoreNativeChrome(this.lastInput.player, this.lastInput.container);
        this.mode = 'fallback_overlay';
        this.fallbackReason = 'container-too-small';
        this.callbacks.onLog?.(
          'warn',
          'Integrated player HUD host was detached from DOM; temporarily yielding to classic overlay'
        );
        this.callbacks.onModeChange('fallback_overlay', 'container-too-small');
        return;
      }

      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        const videoRect = video?.getBoundingClientRect();
        const videoVisible = Boolean(
          video &&
            video.isConnected &&
            (!videoRect || (videoRect.width > 0 && videoRect.height > 0))
        );
        if (videoVisible || !video) {
          // Keep ResizeObserver active so integrated mode recovers when container dimensions return
          this.restoreNativeChrome(this.lastInput.player, this.lastInput.container);
          this.mode = 'fallback_overlay';
          this.fallbackReason = 'container-too-small';
          this.callbacks.onLog?.(
            'warn',
            'Player container collapsed to 0x0; temporarily yielding to classic overlay'
          );
          this.callbacks.onModeChange('fallback_overlay', 'container-too-small');
          return;
        }
        // Container and video both temporarily collapsed to 0x0 — skip measurement until dimensions recover
        return;
      }

      if (rect.width < MIN_INTEGRATED_WIDTH || rect.height < MIN_INTEGRATED_HEIGHT) {
        if (this.lastInput) {
          this.evaluate(this.lastInput);
        }
      }
    };

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        checkGeometry();
      });
      this.resizeObserver.observe(container);
    }

    if (typeof window !== 'undefined') {
      this.mountCheckTimerId = window.setTimeout(() => {
        this.mountCheckTimerId = null;
        checkGeometry();
      }, MOUNT_WATCHDOG_DELAY_MS);
    }
  }

  private stopWatchdog(): void {
    if (this.mountCheckTimerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.mountCheckTimerId);
      this.mountCheckTimerId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.observedContainer = null;
  }

  private clearCommandTimers(): void {
    if (typeof window !== 'undefined') {
      this.commandCheckTimers.forEach((id) => window.clearTimeout(id));
    }
    this.commandCheckTimers.clear();
  }
}
