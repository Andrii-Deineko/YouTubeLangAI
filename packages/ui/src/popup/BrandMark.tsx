import type { ReactElement } from 'react';

export interface BrandMarkProps {
  className?: string;
}

/**
 * Swiss-style Dual Monolith emblem:
 * warm bone rounded square (#edeae2), two 180-degree interlocked #111111 brackets,
 * and a floating #d94e34 terracotta crossbar suspended in negative space.
 */
export function BrandMark({ className = 'h-8 w-8 shrink-0' }: BrandMarkProps): ReactElement {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="64" height="64" rx="14" fill="#edeae2" />
      <polygon
        points="24.5,10.5 33.5,10.5 33.5,19.5 29,19.5 19,39.5 29.5,39.5 22.5,53.5 14,53.5 14,31.5"
        fill="#111111"
      />
      <polygon
        points="39.5,53.5 30.5,53.5 30.5,44.5 35,44.5 45,24.5 34.5,24.5 41.5,10.5 50,10.5 50,32.5"
        fill="#111111"
      />
      <polygon points="28,28 40,28 36,36 24,36" fill="#d94e34" />
    </svg>
  );
}
