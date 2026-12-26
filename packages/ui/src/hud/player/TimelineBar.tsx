import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactElement
} from 'react';
import type { BufferedRange, PlayerChapterItem, UiLanguage } from '@langai/contracts';
import { getUiStrings } from '../../i18n/translations';

export interface TimelineBarProps {
  currentTime: number;
  duration: number;
  isLive: boolean;
  bufferedRanges: readonly BufferedRange[];
  chapters: readonly PlayerChapterItem[];
  cueStartTimes?: readonly number[];
  uiLanguage: UiLanguage;
  onSeek: (timeSec: number) => void;
  onScrubStateChange?: (scrubbing: boolean) => void;
}

export function formatPlayerTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number): string => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(mins)}:${pad(secs)}`;
  }
  return `${mins}:${pad(secs)}`;
}

export function TimelineBar({
  currentTime,
  duration,
  isLive,
  bufferedRanges,
  chapters,
  cueStartTimes,
  uiLanguage,
  onSeek,
  onScrubStateChange
}: TimelineBarProps): ReactElement {
  const t = getUiStrings(uiLanguage);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragTime, setDragTime] = useState<number | null>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [tooltipLeftPx, setTooltipLeftPx] = useState<number | null>(null);

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const effectiveTime = isDragging && dragTime !== null ? dragTime : currentTime;
  const progressPct =
    isLive ? 100 : safeDuration > 0 ? Math.max(0, Math.min(100, (effectiveTime / safeDuration) * 100)) : 0;

  const hoverTime = hoverRatio !== null && safeDuration > 0 ? hoverRatio * safeDuration : null;

  const hoveredChapter = useMemo(() => {
    if (hoverTime === null || chapters.length === 0) return null;
    for (const ch of chapters) {
      if (hoverTime >= ch.startTimeSec && hoverTime < ch.endTimeSec) {
        return ch;
      }
    }
    return chapters[chapters.length - 1] ?? null;
  }, [chapters, hoverTime]);

  const visibleCueMarkers = useMemo(() => {
    if (!cueStartTimes || cueStartTimes.length === 0 || cueStartTimes.length > 400 || safeDuration <= 0 || isLive) {
      return [];
    }
    return cueStartTimes
      .filter((sec) => Number.isFinite(sec) && sec >= 0 && sec <= safeDuration)
      .map((sec) => (sec / safeDuration) * 100);
  }, [cueStartTimes, isLive, safeDuration]);

  const computeRatioFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>): void => {
    if (isLive || safeDuration <= 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = trackRef.current;
    if (el && typeof el.setPointerCapture === 'function') {
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures
      }
    }
    const ratio = computeRatioFromClientX(e.clientX);
    const targetSec = ratio * safeDuration;
    setIsDragging(true);
    setDragTime(targetSec);
    setHoverRatio(ratio);
    onScrubStateChange?.(true);
    onSeek(targetSec);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>): void => {
    if (isLive || safeDuration <= 0) return;
    const ratio = computeRatioFromClientX(e.clientX);
    setHoverRatio(ratio);
    if (isDragging) {
      e.preventDefault();
      e.stopPropagation();
      const targetSec = ratio * safeDuration;
      setDragTime(targetSec);
      onSeek(targetSec);
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>): void => {
    if (!isDragging) return;
    e.preventDefault();
    e.stopPropagation();
    const el = trackRef.current;
    if (el && typeof el.releasePointerCapture === 'function') {
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore capture release errors
      }
    }
    const ratio = computeRatioFromClientX(e.clientX);
    if (safeDuration > 0) {
      onSeek(ratio * safeDuration);
    }
    setIsDragging(false);
    setDragTime(null);
    onScrubStateChange?.(false);
  };

  const handlePointerLeave = (): void => {
    if (!isDragging) {
      setHoverRatio(null);
    }
  };

  useLayoutEffect(() => {
    if (hoverRatio === null || hoverTime === null || isLive) {
      setTooltipLeftPx(null);
      return;
    }

    const updateTooltipPosition = (): void => {
      const trackEl = trackRef.current;
      const tooltipEl = tooltipRef.current;
      if (!trackEl) return;

      const trackRect = trackEl.getBoundingClientRect();
      if (trackRect.width <= 0) {
        setTooltipLeftPx(null);
        return;
      }

      const tooltipWidth = tooltipEl ? tooltipEl.getBoundingClientRect().width : 0;
      const edgePadding = 4;
      const halfWidth = tooltipWidth / 2;
      const rawLeft = hoverRatio * trackRect.width;
      const minLeft = Math.min(trackRect.width / 2, halfWidth + edgePadding);
      const maxLeft = Math.max(minLeft, trackRect.width - halfWidth - edgePadding);
      setTooltipLeftPx(Math.round(Math.max(minLeft, Math.min(maxLeft, rawLeft))));
    };

    updateTooltipPosition();

    if (typeof ResizeObserver === 'undefined' || !trackRef.current) {
      return;
    }
    const ro = new ResizeObserver(updateTooltipPosition);
    ro.observe(trackRef.current);
    return () => {
      ro.disconnect();
    };
  }, [hoverRatio, hoverTime, hoveredChapter?.title, isLive]);

  return (
    <div
      ref={trackRef}
      role="slider"
      aria-label={t.playerTimeline}
      aria-valuemin={0}
      aria-valuemax={Math.round(safeDuration)}
      aria-valuenow={Math.round(effectiveTime)}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onClick={(e) => e.stopPropagation()}
      className="ytai-timeline-wrap group relative flex h-4 w-full cursor-pointer items-center select-none touch-none"
    >
      {/* Hover timestamp + chapter tooltip */}
      {hoverTime !== null && !isLive && (
        <div
          ref={tooltipRef}
          className="pointer-events-none absolute bottom-full mb-2 w-max -translate-x-1/2 rounded-lg border px-2 py-1 text-center shadow-lg"
          style={{
            left: tooltipLeftPx !== null ? `${tooltipLeftPx}px` : `${(hoverRatio ?? 0) * 100}%`,
            backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.94)',
            borderColor: 'var(--ytai-border)',
            color: 'var(--ytai-text-primary)',
            backdropFilter: 'blur(var(--ytai-backdrop-blur, 12px))',
            maxWidth: 'min(240px, calc(100% - 8px))'
          }}
        >
          {hoveredChapter && (
            <div className="truncate text-[11px] font-medium leading-tight">
              {hoveredChapter.title}
            </div>
          )}
          <div className="font-mono text-[11px] font-semibold leading-tight">
            {formatPlayerTime(hoverTime)}
          </div>
        </div>
      )}

      {/* Track rail */}
      <div
        className={`relative w-full overflow-hidden rounded-full transition-all duration-150 ${
          isDragging ? 'h-[6px]' : 'h-[4px] group-hover:h-[6px]'
        }`}
        style={{ backgroundColor: 'rgba(255, 255, 255, 0.24)' }}
      >
        {/* Buffered ranges */}
        {!isLive &&
          safeDuration > 0 &&
          bufferedRanges.map((range, idx) => {
            const leftPct = Math.max(0, Math.min(100, (range.start / safeDuration) * 100));
            const widthPct = Math.max(
              0,
              Math.min(100 - leftPct, ((range.end - range.start) / safeDuration) * 100)
            );
            return (
              <div
                key={`${idx}-${range.start}`}
                className="absolute inset-y-0"
                style={{
                  left: `${leftPct}%`,
                  width: `${widthPct}%`,
                  backgroundColor: 'rgba(255, 255, 255, 0.38)'
                }}
              />
            );
          })}

        {/* Hover preview fill */}
        {hoverRatio !== null && !isLive && (
          <div
            className="absolute inset-y-0 left-0"
            style={{
              width: `${hoverRatio * 100}%`,
              backgroundColor: 'rgba(255, 255, 255, 0.25)'
            }}
          />
        )}

        {/* Played progress fill */}
        <div
          className="absolute inset-y-0 left-0"
          style={{
            width: `${progressPct}%`,
            backgroundColor: isLive ? '#ef4444' : 'var(--ytai-accent)'
          }}
        />

        {/* Subtitle cue markers (only when <= 400 cues) */}
        {visibleCueMarkers.map((pct, idx) => (
          <div
            key={idx}
            className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] opacity-45"
            style={{
              left: `${pct}%`,
              backgroundColor: 'var(--ytai-text-primary)'
            }}
          />
        ))}

        {/* Chapter dividers */}
        {!isLive &&
          safeDuration > 0 &&
          chapters.length > 1 &&
          chapters.slice(1).map((ch, idx) => {
            const pct = (ch.startTimeSec / safeDuration) * 100;
            if (pct <= 0 || pct >= 100) return null;
            return (
              <div
                key={`${idx}-${ch.startTimeSec}`}
                className="pointer-events-none absolute inset-y-0 w-[2px]"
                style={{
                  left: `${pct}%`,
                  backgroundColor: 'rgba(0, 0, 0, 0.75)'
                }}
              />
            );
          })}
      </div>

      {/* Scrubber thumb */}
      {!isLive && (
        <div
          className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-md transition-transform duration-150 ${
            isDragging ? 'scale-100' : 'scale-0 group-hover:scale-100'
          }`}
          style={{
            left: `${progressPct}%`,
            width: '13px',
            height: '13px',
            backgroundColor: 'var(--ytai-accent)',
            border: '2px solid #ffffff'
          }}
        />
      )}

      {isLive && (
        <span className="ml-2 shrink-0 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white">
          {t.playerLive}
        </span>
      )}
    </div>
  );
}
