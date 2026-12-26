import type { ReactElement } from 'react';

export interface BrandMarkProps {
  className?: string;
}

/**
 * Minimalist geometric emblem (Linear/Raycast style): rounded dark frame,
 * crisp video viewport contour, and two horizontal subtitle bars below.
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
        fill="rgb(var(--ytai-bg-rgb, 15, 17, 23))"
        stroke="var(--ytai-border, rgba(255, 255, 255, 0.14))"
        strokeWidth="3.5"
      />
      <rect
        x="22"
        y="24"
        width="84"
        height="54"
        rx="10"
        fill="none"
        stroke="var(--ytai-text-primary, #f8fafc)"
        strokeOpacity="0.36"
        strokeWidth="4.5"
      />
      <rect
        x="26"
        y="88"
        width="76"
        height="7"
        rx="3.5"
        fill="var(--ytai-text-primary, #f8fafc)"
      />
      <rect
        x="40"
        y="101"
        width="48"
        height="6.5"
        rx="3.25"
        fill="var(--ytai-accent, #818cf8)"
      />
    </svg>
  );
}
