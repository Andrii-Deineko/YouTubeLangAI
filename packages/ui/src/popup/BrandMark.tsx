import type { ReactElement } from 'react';

export interface BrandMarkProps {
  className?: string;
}

/**
 * Minimalist geometric LA monogram emblem ("The Smoked-Glass Field Notebook"):
 * crisp rounded dark square with hairline outline and clean L + A strokes.
 */
export function BrandMark({ className = 'h-8 w-8 shrink-0' }: BrandMarkProps): ReactElement {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="4"
        y="4"
        width="120"
        height="120"
        rx="28"
        fill="rgb(var(--ytai-bg-rgb, 13, 16, 22))"
        stroke="var(--ytai-border, rgba(255, 255, 255, 0.18))"
        strokeWidth="4"
      />
      <path
        d="M31 36 V92 H58"
        fill="none"
        stroke="var(--ytai-text-primary, #f7f5f0)"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M68 92 L82 36 L97 92 M73 74 H92"
        fill="none"
        stroke="var(--ytai-accent, #a5b4fc)"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
