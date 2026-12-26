import { useEffect, useRef, useState, type MouseEvent, type ReactElement } from 'react';
import {
  FastForward,
  Loader2,
  Pause,
  Play,
  Rewind,
  Volume2,
  VolumeX
} from 'lucide-react';
import type { UiLanguage } from '@langai/contracts';
import { getUiStrings } from '../../i18n/translations';

export interface PlayerOsdEvent {
  id: number;
  kind: 'play' | 'pause' | 'volume' | 'mute' | 'seek';
  label: string;
}

export interface VideoSurfaceProps {
  active: boolean;
  paused: boolean;
  buffering: boolean;
  controlsHidden: boolean;
  hasActivePopup?: boolean;
  osdEvent: PlayerOsdEvent | null;
  uiLanguage: UiLanguage;
  onTogglePlay: () => void;
  onDismissPopup?: () => void;
  onToggleFullscreen: () => void;
  onUserActivity: () => void;
  onHoverChange?: (hovered: boolean) => void;
}

export function VideoSurface({
  active,
  paused,
  buffering,
  controlsHidden,
  hasActivePopup = false,
  osdEvent,
  uiLanguage,
  onTogglePlay,
  onDismissPopup,
  onToggleFullscreen,
  onUserActivity,
  onHoverChange
}: VideoSurfaceProps): ReactElement {
  const t = getUiStrings(uiLanguage);
  const clickTimerRef = useRef<number | null>(null);
  const osdTimerRef = useRef<number | null>(null);
  const [visibleOsd, setVisibleOsd] = useState<PlayerOsdEvent | null>(null);

  useEffect(() => {
    if (!osdEvent) return;
    setVisibleOsd(osdEvent);
    if (osdTimerRef.current !== null) {
      window.clearTimeout(osdTimerRef.current);
    }
    osdTimerRef.current = window.setTimeout(() => {
      osdTimerRef.current = null;
      setVisibleOsd(null);
    }, 700);
    return () => {
      if (osdTimerRef.current !== null) {
        window.clearTimeout(osdTimerRef.current);
        osdTimerRef.current = null;
      }
    };
  }, [osdEvent]);

  useEffect(() => {
    return () => {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
    };
  }, []);

  const handleClick = (e: MouseEvent<HTMLDivElement>): void => {
    if (!active) return;
    e.stopPropagation();
    onUserActivity();
    if (hasActivePopup) {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
      onDismissPopup?.();
      return;
    }
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      return;
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      onTogglePlay();
    }, 210);
  };

  const handleDoubleClick = (e: MouseEvent<HTMLDivElement>): void => {
    if (!active) return;
    e.preventDefault();
    e.stopPropagation();
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    onUserActivity();
    if (hasActivePopup) {
      onDismissPopup?.();
      return;
    }
    onToggleFullscreen();
  };

  const renderOsdIcon = (event: PlayerOsdEvent): ReactElement => {
    if (event.kind === 'play') return <Play size={28} fill="currentColor" />;
    if (event.kind === 'pause') return <Pause size={28} fill="currentColor" />;
    if (event.kind === 'mute') return <VolumeX size={26} />;
    if (event.kind === 'volume') return <Volume2 size={26} />;
    if (event.label.startsWith('-')) return <Rewind size={26} />;
    return <FastForward size={26} />;
  };

  const hideCursor = active && controlsHidden && !paused;

  return (
    <div
      data-testid="langai-video-surface"
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      onMouseDown={(e) => {
        if (active) e.stopPropagation();
      }}
      onMouseUp={(e) => {
        if (active) e.stopPropagation();
      }}
      onPointerDown={(e) => {
        if (active) e.stopPropagation();
      }}
      onPointerUp={(e) => {
        if (active) e.stopPropagation();
      }}
      onPointerMove={onUserActivity}
      onMouseMove={onUserActivity}
      onPointerEnter={() => {
        onHoverChange?.(true);
        onUserActivity();
      }}
      onPointerLeave={() => onHoverChange?.(false)}
      className={`absolute inset-0 z-10 select-none ${
        active ? 'pointer-events-auto' : 'pointer-events-none'
      } ${hideCursor ? 'cursor-none' : 'cursor-pointer'}`}
    >
      {/* Buffering spinner */}
      {buffering && !paused && (
        <div
          aria-label={t.playerBuffering}
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full p-3 shadow-lg"
          style={{
            backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.72)',
            color: 'var(--ytai-text-primary)'
          }}
        >
          <Loader2 size={32} className="animate-spin" />
        </div>
      )}

      {/* Center OSD badge */}
      {visibleOsd && (
        <div
          key={visibleOsd.id}
          className="ytai-osd-badge pointer-events-none absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-1 rounded-2xl border px-4 py-3 shadow-xl"
          style={{
            backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.78)',
            borderColor: 'var(--ytai-border)',
            color: 'var(--ytai-text-primary)',
            backdropFilter: 'blur(var(--ytai-backdrop-blur, 10px))'
          }}
        >
          {renderOsdIcon(visibleOsd)}
          {visibleOsd.label && (
            <span className="font-mono text-xs font-bold">{visibleOsd.label}</span>
          )}
        </div>
      )}
    </div>
  );
}
