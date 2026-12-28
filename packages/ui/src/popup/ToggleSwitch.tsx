import type { ReactElement } from 'react';

export interface ToggleSwitchProps {
  checked: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  id?: string;
  onChange: (next: boolean) => void;
  activeBg?: string;
  activeKnob?: string;
}

export function ToggleSwitch({
  checked,
  disabled = false,
  ariaLabel,
  id,
  onChange,
  activeBg = 'var(--ytai-accent)',
  activeKnob = 'var(--ytai-accent-fg, #0e1118)'
}: ToggleSwitchProps): ReactElement {
  return (
    <label
      className={`relative inline-flex items-center ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <input
        id={id}
        type="checkbox"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        className="relative inline-flex shrink-0 items-center rounded-full border transition-colors peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--ytai-accent)] peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-[rgb(var(--ytai-bg-rgb))]"
        style={{
          width: '36px',
          height: '20px',
          padding: '2px',
          boxSizing: 'border-box',
          backgroundColor: checked ? activeBg : 'var(--ytai-control-track)',
          borderColor: 'var(--ytai-border)'
        }}
      >
        <span
          className="inline-block rounded-full shadow-sm transition-transform duration-150"
          style={{
            width: '14px',
            height: '14px',
            transform: checked ? 'translateX(16px)' : 'translateX(0px)',
            backgroundColor: checked ? activeKnob : 'var(--ytai-text-primary)'
          }}
        />
      </span>
    </label>
  );
}
