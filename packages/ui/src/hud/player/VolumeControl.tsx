import { useState, type ReactElement, type WheelEvent } from 'react';
import { Volume1, Volume2, VolumeX } from 'lucide-react';
import type { UiLanguage } from '@langai/contracts';
import { getUiStrings } from '../../i18n/translations';

export interface VolumeControlProps {
  volume: number; // 0..1
  muted: boolean;
  iconSize: number;
  iconBtnPadClass: string;
  uiLanguage: UiLanguage;
  onVolumeChange: (volume0to1: number) => void;
  onToggleMute: () => void;
}

export function VolumeControl({
  volume,
  muted,
  iconSize,
  iconBtnPadClass,
  uiLanguage,
  onVolumeChange,
  onToggleMute
}: VolumeControlProps): ReactElement {
  const t = getUiStrings(uiLanguage);
  const [expanded, setExpanded] = useState(false);

  const effectiveVolume = muted ? 0 : Math.max(0, Math.min(1, volume));
  const VolumeIcon = effectiveVolume === 0 ? VolumeX : effectiveVolume < 0.5 ? Volume1 : Volume2;

  const handleWheel = (e: WheelEvent<HTMLDivElement>): void => {
    e.preventDefault();
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 0.05 : -0.05;
    const next = Math.max(0, Math.min(1, Math.round((effectiveVolume + delta) * 100) / 100));
    onVolumeChange(next);
  };

  return (
    <div
      className="flex items-center"
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
      onFocus={() => setExpanded(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setExpanded(false);
        }
      }}
      onWheel={handleWheel}
    >
      <button
        type="button"
        title={muted || effectiveVolume === 0 ? t.playerUnmute : t.playerMute}
        aria-label={muted || effectiveVolume === 0 ? t.playerUnmute : t.playerMute}
        onClick={(e) => {
          e.stopPropagation();
          onToggleMute();
        }}
        className={`rounded-full ${iconBtnPadClass} transition hover:bg-white/15 cursor-pointer`}
        style={{ color: 'var(--ytai-text-primary)' }}
      >
        <VolumeIcon size={iconSize} />
      </button>

      <div
        className={`flex items-center overflow-hidden transition-all duration-150 ${
          expanded ? 'ml-1 w-16 opacity-100' : 'w-0 opacity-0'
        }`}
      >
        <input
          type="range"
          aria-label={t.playerVolume}
          min={0}
          max={100}
          step={1}
          value={Math.round(effectiveVolume * 100)}
          onChange={(e) => {
            e.stopPropagation();
            const val = Number.parseInt(e.target.value, 10);
            if (Number.isFinite(val)) {
              onVolumeChange(Math.max(0, Math.min(1, val / 100)));
            }
          }}
          onClick={(e) => e.stopPropagation()}
          className="ytai-volume-slider w-16 cursor-pointer"
          style={{ accentColor: 'var(--ytai-accent)' }}
        />
      </div>
    </div>
  );
}
