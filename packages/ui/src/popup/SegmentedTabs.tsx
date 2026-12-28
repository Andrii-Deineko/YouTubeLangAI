import { useRef, type CSSProperties, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { MarqueeText } from './MarqueeText';

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  title?: string;
  icon?: ReactNode;
  badge?: ReactNode;
  controlsId?: string;
}

export interface SegmentedTabsProps<T extends string> {
  items: readonly SegmentedTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  variant?: 'primary' | 'subtle' | 'compact';
  className?: string;
  tabClassName?: string;
  style?: CSSProperties;
}

/**
 * Accessible WAI-ARIA tablist with roving tabindex and ArrowLeft / ArrowRight / Home / End navigation.
 */
export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  variant = 'subtle',
  className = '',
  tabClassName = '',
  style
}: SegmentedTabsProps<T>): ReactElement {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIdx: number): void => {
    if (items.length <= 1) return;
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIdx = (currentIdx + 1) % items.length;
    } else if (event.key === 'ArrowLeft') {
      nextIdx = (currentIdx - 1 + items.length) % items.length;
    } else if (event.key === 'Home') {
      nextIdx = 0;
    } else if (event.key === 'End') {
      nextIdx = items.length - 1;
    }
    if (nextIdx === null) return;

    event.preventDefault();
    const targetItem = items[nextIdx];
    if (!targetItem) return;
    onChange(targetItem.id);
    buttonRefs.current[nextIdx]?.focus();
  };

  const containerStyle: CSSProperties = {
    backgroundColor: 'var(--ytai-surface)',
    borderColor: 'var(--ytai-border)',
    backdropFilter: 'blur(var(--ytai-backdrop-blur, 16px))',
    WebkitBackdropFilter: 'blur(var(--ytai-backdrop-blur, 16px))',
    ...style
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      style={containerStyle}
      className={className}
    >
      {items.map((item, idx) => {
        const isSelected = item.id === value;
        const activeStyle: CSSProperties =
          variant === 'primary'
            ? {
                backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.22)',
                color: 'var(--ytai-text-primary)',
                borderColor: 'rgba(var(--ytai-accent-rgb), 0.36)'
              }
            : variant === 'compact'
              ? {
                  backgroundColor: 'var(--ytai-accent)',
                  color: 'var(--ytai-accent-fg, #0e1118)',
                  borderColor: 'transparent'
                }
              : {
                  backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.18)',
                  color: 'var(--ytai-accent)',
                  borderColor: 'rgba(var(--ytai-accent-rgb), 0.3)'
                };

        const inactiveStyle: CSSProperties = {
          color: 'var(--ytai-text-muted, var(--ytai-text-secondary))',
          borderColor: 'transparent'
        };

        return (
          <button
            key={item.id}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-controls={item.controlsId}
            tabIndex={isSelected ? 0 : -1}
            title={item.title ?? item.label}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            style={isSelected ? activeStyle : inactiveStyle}
            className={`ytai-marquee-btn flex min-w-0 items-center justify-center gap-1.5 border transition cursor-pointer ${
              isSelected
                ? 'font-semibold shadow-sm'
                : 'hover:bg-[rgba(var(--ytai-accent-rgb),0.12)] hover:text-[var(--ytai-text-primary)]'
            } ${tabClassName}`}
          >
            {item.icon}
            <MarqueeText>{item.label}</MarqueeText>
            {item.badge}
          </button>
        );
      })}
    </div>
  );
}
