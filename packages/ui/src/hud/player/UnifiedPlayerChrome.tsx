import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement
} from 'react';
import {
  Check,
  ExternalLink,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RectangleHorizontal,
  RotateCcw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles
} from 'lucide-react';
import type {
  AvailableTrackOption,
  ControlsScale,
  PlayerPlaybackSnapshot,
  SystemLogEntry,
  TrackMetadata,
  TranslationRuntimeStatus,
  UiLanguage,
  UserSettings
} from '@langai/contracts';
import { getUiStrings } from '../../i18n/translations';
import { PlayerControls } from '../PlayerControls';
import { ToolbarPopover } from '../ToolbarPopover';
import { TimelineBar, formatPlayerTime } from './TimelineBar';
import { VideoSurface, type PlayerOsdEvent } from './VideoSurface';
import { VolumeControl } from './VolumeControl';

export interface UnifiedPlayerChromeProps {
  settings: UserSettings;
  playerContainer: HTMLElement | null;
  playback: PlayerPlaybackSnapshot;
  osdEvent: PlayerOsdEvent | null;
  adapterName?: string;
  trackMeta: TrackMetadata | null;
  availableTracks?: AvailableTrackOption[];
  systemLogs?: SystemLogEntry[];
  cueCount: number;
  cueStartTimes?: readonly number[];
  captionRateLimitedUntil?: number;
  translationStatus?: TranslationRuntimeStatus;
  supportsCueSeeking?: boolean;
  effectivePlaybackRate?: number;
  playbackRateFallbackActive?: boolean;
  altPressed?: boolean;
  hasActivePopup?: boolean;
  onDismissPopup?: () => void;
  onControlsHiddenChange?: (hidden: boolean) => void;
  onBarHeightChange?: (heightPx: number) => void;
  onPlayerHoverChange?: (hovered: boolean) => void;
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
  onVolumeChange: (volume0to1: number) => void;
  onToggleMute: () => void;
  onSelectQuality: (qualityId: string) => void;
  onToggleTheater: () => void;
  onTogglePiP: () => void;
  onToggleFullscreen: () => void;
  onToggleNativePassthrough: () => void;
  onPreviousCue: () => void;
  onRepeatCue: () => void;
  onNextCue: () => void;
  onUpdateSettings: (partial: Partial<UserSettings>) => void;
  onResetPosition?: () => void;
  onRetryTranslation?: () => void;
  onOpenSettings?: () => void;
  onSelectAvailableTrack?: (trackUrl: string) => void;
  onClearSystemLogs?: () => void;
}

interface ChromeScaleSpec {
  iconSize: number;
  iconBtnPadClass: string;
  timeTextClass: string;
  barPadClass: string;
}

const CHROME_SCALES: Record<ControlsScale, ChromeScaleSpec> = {
  sm: {
    iconSize: 15,
    iconBtnPadClass: 'p-1',
    timeTextClass: 'text-[11px]',
    barPadClass: 'px-2.5 pb-2 pt-5'
  },
  md: {
    iconSize: 17,
    iconBtnPadClass: 'p-1.5',
    timeTextClass: 'text-xs',
    barPadClass: 'px-3 pb-2.5 pt-6'
  },
  lg: {
    iconSize: 20,
    iconBtnPadClass: 'p-2',
    timeTextClass: 'text-xs',
    barPadClass: 'px-4 pb-3 pt-7'
  },
  xl: {
    iconSize: 23,
    iconBtnPadClass: 'p-2.5',
    timeTextClass: 'text-sm',
    barPadClass: 'px-5 pb-3.5 pt-8'
  }
};

const IDLE_HIDE_MS = 2800;

export function UnifiedPlayerChrome({
  settings,
  playerContainer,
  playback,
  osdEvent,
  adapterName,
  trackMeta,
  availableTracks,
  systemLogs,
  cueCount,
  cueStartTimes,
  captionRateLimitedUntil,
  translationStatus,
  supportsCueSeeking = true,
  effectivePlaybackRate,
  playbackRateFallbackActive = false,
  altPressed,
  hasActivePopup,
  onDismissPopup,
  onControlsHiddenChange,
  onBarHeightChange,
  onPlayerHoverChange,
  onTogglePlay,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onSelectQuality,
  onToggleTheater,
  onTogglePiP,
  onToggleFullscreen,
  onToggleNativePassthrough,
  onPreviousCue,
  onRepeatCue,
  onNextCue,
  onUpdateSettings,
  onResetPosition,
  onRetryTranslation,
  onOpenSettings,
  onSelectAvailableTrack,
  onClearSystemLogs
}: UnifiedPlayerChromeProps): ReactElement {
  const t = getUiStrings(settings.uiLanguage);
  const scale = CHROME_SCALES[settings.controlsScale || 'md'] || CHROME_SCALES.md;

  const barRef = useRef<HTMLDivElement | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const [idleHidden, setIdleHidden] = useState(false);
  const [barHovered, setBarHovered] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [showRemainingTime, setShowRemainingTime] = useState(false);
  const [isCompact, setIsCompact] = useState(false);

  const shouldAutoHide = settings.autoHideControls ?? true;
  const keepBarVisible =
    !shouldAutoHide ||
    playback.paused ||
    playback.ended ||
    barHovered ||
    isScrubbing ||
    langMenuOpen ||
    qualityMenuOpen ||
    Boolean(altPressed) ||
    Boolean(hasActivePopup);

  const controlsHidden = !keepBarVisible && idleHidden;

  const scheduleIdleHide = useCallback((): void => {
    setIdleHidden(false);
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (!shouldAutoHide || playback.paused || playback.ended) return;
    idleTimerRef.current = window.setTimeout(() => {
      idleTimerRef.current = null;
      setIdleHidden(true);
    }, IDLE_HIDE_MS);
  }, [playback.ended, playback.paused, shouldAutoHide]);

  useEffect(() => {
    if (keepBarVisible) {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      setIdleHidden(false);
    } else {
      scheduleIdleHide();
    }
  }, [keepBarVisible, scheduleIdleHide]);

  useEffect(() => {
    if (osdEvent) {
      scheduleIdleHide();
    }
  }, [osdEvent, scheduleIdleHide]);

  // Wake the control bar on any mouse/pointer movement inside the player container
  // (or anywhere on screen while fullscreen), even if pointer passes over subtitles or
  // enters directly into the hidden bottom strip.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let lastWakeMs = 0;
    const handleMove = (e: MouseEvent | PointerEvent): void => {
      const now = Date.now();
      if (now - lastWakeMs < 80) return;
      if (playerContainer && !playback.isFullscreen) {
        const rect = playerContainer.getBoundingClientRect();
        if (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        ) {
          return;
        }
      }
      lastWakeMs = now;
      scheduleIdleHide();
    };

    const handleWindowLeave = (): void => {
      setBarHovered(false);
      onPlayerHoverChange?.(false);
    };

    const target: EventTarget = playback.isFullscreen
      ? window
      : (playerContainer ?? window);
    target.addEventListener('pointermove', handleMove as EventListener, { passive: true });
    target.addEventListener('mousemove', handleMove as EventListener, { passive: true });
    window.addEventListener('blur', handleWindowLeave);
    document.documentElement?.addEventListener('mouseleave', handleWindowLeave);
    return () => {
      target.removeEventListener('pointermove', handleMove as EventListener);
      target.removeEventListener('mousemove', handleMove as EventListener);
      window.removeEventListener('blur', handleWindowLeave);
      document.documentElement?.removeEventListener('mouseleave', handleWindowLeave);
    };
  }, [onPlayerHoverChange, playback.isFullscreen, playerContainer, scheduleIdleHide]);

  useEffect(() => {
    return () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    onControlsHiddenChange?.(controlsHidden);
  }, [controlsHidden, onControlsHiddenChange]);

  useEffect(() => {
    const barEl = barRef.current;
    if (!barEl) return;

    const updateMetrics = (): void => {
      const rect = barEl.getBoundingClientRect();
      if (rect.height > 0) {
        onBarHeightChange?.(Math.round(rect.height));
      }
      const containerWidth = playerContainer?.getBoundingClientRect().width ?? rect.width;
      if (containerWidth > 0) {
        setIsCompact(containerWidth < 760);
      }
    };

    updateMetrics();
    const rafId = window.requestAnimationFrame(updateMetrics);
    const timerId = window.setTimeout(updateMetrics, 160);
    if (typeof ResizeObserver === 'undefined') {
      return () => {
        window.cancelAnimationFrame(rafId);
        window.clearTimeout(timerId);
      };
    }
    const ro = new ResizeObserver(updateMetrics);
    ro.observe(barEl);
    if (playerContainer) {
      ro.observe(playerContainer);
    }
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      ro.disconnect();
    };
  }, [onBarHeightChange, playback.isFullscreen, playerContainer]);

  const activeQuality =
    playback.qualities.find((q) => q.active) ?? playback.qualities[0] ?? null;

  const remainingSec = Math.max(0, playback.duration - playback.currentTime);
  const timeDisplay = playback.isLive
    ? t.playerLive
    : showRemainingTime && playback.duration > 0
      ? `-${formatPlayerTime(remainingSec)} / ${formatPlayerTime(playback.duration)}`
      : `${formatPlayerTime(playback.currentTime)} / ${formatPlayerTime(playback.duration)}`;

  return (
    <>
      <VideoSurface
        active={true}
        paused={playback.paused}
        buffering={playback.buffering}
        controlsHidden={controlsHidden}
        hasActivePopup={hasActivePopup}
        osdEvent={osdEvent}
        uiLanguage={settings.uiLanguage}
        onTogglePlay={onTogglePlay}
        onDismissPopup={onDismissPopup}
        onToggleFullscreen={onToggleFullscreen}
        onUserActivity={scheduleIdleHide}
        onHoverChange={onPlayerHoverChange}
      />

      {/* Bottom hover-wake sensor when controls are hidden */}
      {controlsHidden && (
        <div
          data-testid="langai-bottom-wake-zone"
          onMouseEnter={() => {
            setBarHovered(true);
            onPlayerHoverChange?.(true);
            scheduleIdleHide();
          }}
          onPointerMove={scheduleIdleHide}
          onMouseMove={scheduleIdleHide}
          className="pointer-events-auto absolute inset-x-0 bottom-0 z-30 h-16"
        />
      )}

      {/* Bottom Integrated Control Bar */}
      <div
        ref={barRef}
        data-testid="langai-integrated-chrome"
        onMouseEnter={() => {
          setBarHovered(true);
          onPlayerHoverChange?.(true);
          scheduleIdleHide();
        }}
        onMouseLeave={() => {
          setBarHovered(false);
          onPlayerHoverChange?.(false);
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (e.detail > 0) {
            const clickedBtn = (e.target as HTMLElement | null)?.closest?.('button');
            if (clickedBtn instanceof HTMLElement) {
              clickedBtn.blur();
            }
          }
        }}
        onMouseDown={(e) => e.stopPropagation()}
        onMouseUp={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        className={`absolute inset-x-0 bottom-0 z-40 flex flex-col gap-1 select-none transition-opacity duration-200 ${scale.barPadClass} ${
          controlsHidden ? 'pointer-events-none opacity-0' : 'pointer-events-auto opacity-100'
        }`}
        style={{
          background:
            'linear-gradient(to top, rgba(var(--ytai-bg-rgb), 0.92) 0%, rgba(var(--ytai-bg-rgb), 0.62) 65%, rgba(var(--ytai-bg-rgb), 0) 100%)',
          color: 'var(--ytai-text-primary)'
        }}
      >
        <TimelineBar
          currentTime={playback.currentTime}
          duration={playback.duration}
          isLive={playback.isLive}
          bufferedRanges={playback.bufferedRanges}
          chapters={playback.chapters}
          cueStartTimes={cueStartTimes}
          uiLanguage={settings.uiLanguage}
          onSeek={onSeek}
          onScrubStateChange={setIsScrubbing}
        />

        <div className="flex w-full min-w-0 items-center justify-between gap-1.5">
          {/* Left Controls */}
          <div className="flex min-w-0 shrink-0 items-center gap-0.5">
            <button
              type="button"
              title={
                playback.ended
                  ? t.playerReplay
                  : playback.paused
                    ? t.playerPlay
                    : t.playerPause
              }
              aria-label={
                playback.ended
                  ? t.playerReplay
                  : playback.paused
                    ? t.playerPlay
                    : t.playerPause
              }
              onClick={onTogglePlay}
              className={`rounded-full ${scale.iconBtnPadClass} transition hover:bg-white/15 cursor-pointer`}
            >
              {playback.ended ? (
                <RotateCcw size={scale.iconSize} />
              ) : playback.paused ? (
                <Play size={scale.iconSize} fill="currentColor" />
              ) : (
                <Pause size={scale.iconSize} fill="currentColor" />
              )}
            </button>

            {supportsCueSeeking && cueCount > 0 && !isCompact && (
              <div className="flex items-center">
                <button
                  type="button"
                  title={t.playerPrevCue}
                  aria-label={t.playerPrevCue}
                  onClick={onPreviousCue}
                  className={`rounded-full ${scale.iconBtnPadClass} transition hover:bg-white/15 cursor-pointer`}
                >
                  <SkipBack size={Math.max(13, scale.iconSize - 2)} />
                </button>
                <button
                  type="button"
                  title={t.playerRepeatCue}
                  aria-label={t.playerRepeatCue}
                  onClick={onRepeatCue}
                  className={`rounded-full ${scale.iconBtnPadClass} transition hover:bg-white/15 cursor-pointer`}
                >
                  <RotateCcw size={Math.max(13, scale.iconSize - 2)} />
                </button>
                <button
                  type="button"
                  title={t.playerNextCue}
                  aria-label={t.playerNextCue}
                  onClick={onNextCue}
                  className={`rounded-full ${scale.iconBtnPadClass} transition hover:bg-white/15 cursor-pointer`}
                >
                  <SkipForward size={Math.max(13, scale.iconSize - 2)} />
                </button>
              </div>
            )}

            <VolumeControl
              volume={playback.volume}
              muted={playback.muted}
              iconSize={scale.iconSize}
              iconBtnPadClass={scale.iconBtnPadClass}
              uiLanguage={settings.uiLanguage}
              onVolumeChange={onVolumeChange}
              onToggleMute={onToggleMute}
            />

            {!isCompact && (
              <button
                type="button"
                title={playback.isLive ? t.playerLive : t.playerRemainingTimeHint}
                onClick={() => {
                  if (!playback.isLive) {
                    setShowRemainingTime((v) => !v);
                  }
                }}
                className={`ml-1 whitespace-nowrap rounded px-1.5 py-0.5 font-mono ${scale.timeTextClass} transition hover:bg-white/10 cursor-pointer`}
                style={{ color: 'var(--ytai-text-primary)' }}
              >
                {timeDisplay}
              </button>
            )}
          </div>

          {/* Right Controls: LangAI + Media */}
          <div className="flex min-w-0 shrink items-center justify-end gap-0.5">
            <PlayerControls
              embedded={true}
              compact={isCompact}
              popoverPlacement="top"
              hideRepeatButton={true}
              onOpenMenuChange={setLangMenuOpen}
              settings={settings}
              playerContainer={playerContainer}
              isControlsHidden={false}
              adapterName={adapterName}
              trackMeta={trackMeta}
              availableTracks={availableTracks}
              systemLogs={systemLogs}
              cueCount={cueCount}
              captionRateLimitedUntil={captionRateLimitedUntil}
              translationStatus={translationStatus}
              supportsCueSeeking={supportsCueSeeking}
              effectivePlaybackRate={effectivePlaybackRate}
              playbackRateFallbackActive={playbackRateFallbackActive}
              altPressed={altPressed}
              hasActivePopup={hasActivePopup}
              onUpdateSettings={onUpdateSettings}
              onRepeatCue={onRepeatCue}
              onResetPosition={onResetPosition}
              onRetryTranslation={onRetryTranslation}
              onOpenSettings={onOpenSettings}
              onSelectAvailableTrack={onSelectAvailableTrack}
              onClearSystemLogs={onClearSystemLogs}
            />

            {/* Video Quality Menu */}
            {playback.qualities.length > 0 && (
              <ToolbarPopover
                placement="top"
                isOpen={qualityMenuOpen}
                onOpen={() => setQualityMenuOpen(true)}
                onClose={() => setQualityMenuOpen(false)}
                popoverWidth={148}
                toolbarRef={barRef}
                playerContainer={playerContainer}
                trigger={
                  <button
                    type="button"
                    title={t.playerQuality}
                    aria-label={t.playerQuality}
                    onClick={() => setQualityMenuOpen((v) => !v)}
                    className={`flex items-center gap-1 rounded-full ${scale.iconBtnPadClass} transition hover:bg-white/15 cursor-pointer`}
                  >
                    <SlidersHorizontal size={Math.max(14, scale.iconSize - 1)} />
                    {!isCompact && activeQuality && (
                      <span className="font-mono text-[10px] font-bold">
                        {activeQuality.label}
                      </span>
                    )}
                  </button>
                }
              >
                {(layout) => (
                  <div
                    className="w-[148px] overflow-y-auto rounded-2xl border p-1.5 shadow-xl"
                    style={{
                      maxHeight: layout.maxHeight !== null ? `${layout.maxHeight}px` : '220px',
                      backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.96)',
                      borderColor: 'var(--ytai-border)',
                      color: 'var(--ytai-text-primary)',
                      backdropFilter: 'blur(var(--ytai-backdrop-blur, 12px))'
                    }}
                  >
                    <div
                      className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider"
                      style={{ color: 'var(--ytai-text-secondary)' }}
                    >
                      {t.playerQuality}
                    </div>
                    {playback.qualities.map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => {
                          onSelectQuality(q.id);
                          setQualityMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs transition hover:bg-white/10 cursor-pointer"
                        style={
                          q.active
                            ? {
                                backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.2)',
                                color: 'var(--ytai-accent)'
                              }
                            : undefined
                        }
                      >
                        <span>{q.label}</span>
                        {q.active && <Check size={13} />}
                      </button>
                    ))}
                  </div>
                )}
              </ToolbarPopover>
            )}

            {/* Picture-in-Picture */}
            {playback.supportsPictureInPicture && (
              <button
                type="button"
                title={playback.isPictureInPicture ? t.playerExitPip : t.playerPip}
                aria-label={playback.isPictureInPicture ? t.playerExitPip : t.playerPip}
                onClick={onTogglePiP}
                className={`rounded-full ${scale.iconBtnPadClass} transition hover:bg-white/15 cursor-pointer`}
              >
                <PictureInPicture2 size={scale.iconSize} />
              </button>
            )}

            {/* Theater Mode */}
            {playback.supportsTheaterMode && (
              <button
                type="button"
                title={playback.isTheaterMode ? t.playerExitTheater : t.playerTheater}
                aria-label={playback.isTheaterMode ? t.playerExitTheater : t.playerTheater}
                onClick={onToggleTheater}
                className={`rounded-full ${scale.iconBtnPadClass} transition hover:bg-white/15 cursor-pointer`}
                style={playback.isTheaterMode ? { color: 'var(--ytai-accent)' } : undefined}
              >
                <RectangleHorizontal size={scale.iconSize} />
              </button>
            )}

            {/* Native UI Passthrough toggle */}
            <button
              type="button"
              title={t.playerNativeUi}
              aria-label={t.playerNativeUi}
              onClick={onToggleNativePassthrough}
              className={`rounded-full ${scale.iconBtnPadClass} transition hover:bg-white/15 cursor-pointer`}
            >
              <ExternalLink size={Math.max(14, scale.iconSize - 1)} />
            </button>

            {/* Fullscreen */}
            <button
              type="button"
              title={playback.isFullscreen ? t.playerExitFullscreen : t.playerFullscreen}
              aria-label={playback.isFullscreen ? t.playerExitFullscreen : t.playerFullscreen}
              onClick={onToggleFullscreen}
              className={`rounded-full ${scale.iconBtnPadClass} transition hover:bg-white/15 cursor-pointer`}
            >
              {playback.isFullscreen ? (
                <Minimize size={scale.iconSize} />
              ) : (
                <Maximize size={scale.iconSize} />
              )}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

export interface PassthroughReturnPillProps {
  uiLanguage: UiLanguage;
  onReturn: () => void;
}

export function PassthroughReturnPill({
  uiLanguage,
  onReturn
}: PassthroughReturnPillProps): ReactElement {
  const t = getUiStrings(uiLanguage);
  return (
    <div
      className="pointer-events-auto absolute left-3 top-3 z-50 select-none"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={onReturn}
        className="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-lg transition hover:opacity-90 cursor-pointer"
        style={{
          backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.9)',
          borderColor: 'var(--ytai-accent)',
          color: 'var(--ytai-text-primary)',
          backdropFilter: 'blur(var(--ytai-backdrop-blur, 12px))'
        }}
      >
        <Sparkles size={13} style={{ color: 'var(--ytai-accent)' }} />
        <span>{t.playerReturnIntegrated}</span>
      </button>
    </div>
  );
}
