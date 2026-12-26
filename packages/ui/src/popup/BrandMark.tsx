import type { ReactElement } from 'react';

export interface BrandMarkProps {
  className?: string;
}

/**
 * Vector emblem derived from assets/logo.svg (play prism + bilingual subtitle bars).
 * Uses clean SVG geometry without external drop-shadow halos.
 */
export function BrandMark({ className = 'h-8 w-8 shrink-0' }: BrandMarkProps): ReactElement {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="ytaiBrandBg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1e2433" />
          <stop offset="55%" stopColor="#131824" />
          <stop offset="100%" stopColor="#0b0e17" />
        </linearGradient>
        <linearGradient id="ytaiBrandBorder" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#818cf8" stopOpacity="0.48" />
          <stop offset="45%" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#fbbf24" stopOpacity="0.34" />
        </linearGradient>
        <linearGradient id="ytaiBrandPlay" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#a5b4fc" />
          <stop offset="40%" stopColor="#818cf8" />
          <stop offset="100%" stopColor="#4f46e5" />
        </linearGradient>
        <linearGradient id="ytaiBrandAmber" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="50%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
        <linearGradient id="ytaiBrandToken" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#818cf8" />
          <stop offset="100%" stopColor="#6366f1" />
        </linearGradient>
      </defs>

      <rect
        x="4"
        y="4"
        width="120"
        height="120"
        rx="28"
        fill="url(#ytaiBrandBg)"
        stroke="url(#ytaiBrandBorder)"
        strokeWidth="2"
      />

      <path
        d="M 49 33.5 C 46.2 31.9 43 33.9 43 37.2 L 43 66.8 C 43 70.1 46.2 72.1 49 70.5 L 77.5 55.7 C 80.3 54.1 80.3 50.9 77.5 49.3 Z"
        fill="url(#ytaiBrandPlay)"
      />
      <path
        d="M 49 33.5 C 46.2 31.9 43 33.9 43 37.2 L 43 51 C 52 48 66 48 77.5 49.3 Z"
        fill="#ffffff"
        fillOpacity="0.16"
      />

      <rect x="27" y="81" width="31" height="7" rx="3.5" fill="url(#ytaiBrandToken)" />
      <rect x="62" y="81" width="39" height="7" rx="3.5" fill="#f8fafc" fillOpacity="0.92" />
      <rect x="38" y="93" width="52" height="6" rx="3" fill="url(#ytaiBrandAmber)" fillOpacity="0.92" />

      <path
        d="M 96 17 C 96 23.5 101.5 28 107 28 C 101.5 28 96 32.5 96 39 C 96 32.5 90.5 28 85 28 C 90.5 28 96 23.5 96 17 Z"
        fill="url(#ytaiBrandAmber)"
      />
      <path
        d="M 109 37 C 109 39.8 111.2 42 114 42 C 111.2 42 109 44.2 109 47 C 109 44.2 106.8 42 104 42 C 106.8 42 109 39.8 109 37 Z"
        fill="#fde047"
        fillOpacity="0.9"
      />
    </svg>
  );
}
