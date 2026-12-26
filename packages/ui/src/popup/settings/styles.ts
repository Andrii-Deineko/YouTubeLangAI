import type { CSSProperties } from 'react';

export const sectionCardStyle: CSSProperties = {
  backgroundColor: 'var(--ytai-surface)',
  borderColor: 'var(--ytai-border)',
  backdropFilter: 'blur(var(--ytai-backdrop-blur, 16px))',
  WebkitBackdropFilter: 'blur(var(--ytai-backdrop-blur, 16px))'
};

export const innerCardStyle: CSSProperties = {
  backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.52)',
  borderColor: 'var(--ytai-border)'
};

export const segmentedTrackStyle: CSSProperties = {
  backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.52)',
  borderColor: 'var(--ytai-border)'
};

export const mutedTextStyle: CSSProperties = {
  color: 'var(--ytai-text-muted, var(--ytai-text-secondary))'
};

export const primaryTextStyle: CSSProperties = {
  color: 'var(--ytai-text-primary)'
};

export const accentBtnStyle: CSSProperties = {
  backgroundColor: 'var(--ytai-accent)',
  color: 'var(--ytai-accent-fg, #0e1118)'
};

export const activePillStyle: CSSProperties = {
  backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.2)',
  color: 'var(--ytai-accent)'
};

export const statusSuccessStyle: CSSProperties = {
  backgroundColor: 'rgba(var(--ytai-trainer-correct-rgb), 0.14)',
  borderColor: 'rgba(var(--ytai-trainer-correct-rgb), 0.34)',
  color: 'var(--ytai-trainer-correct)'
};

export const statusWarnStyle: CSSProperties = {
  backgroundColor: 'rgba(var(--ytai-trainer-warn-rgb), 0.14)',
  borderColor: 'rgba(var(--ytai-trainer-warn-rgb), 0.34)',
  color: 'var(--ytai-trainer-warn)'
};

export const statusErrorStyle: CSSProperties = {
  backgroundColor: 'rgba(var(--ytai-trainer-error-rgb), 0.14)',
  borderColor: 'rgba(var(--ytai-trainer-error-rgb), 0.34)',
  color: 'var(--ytai-trainer-error)'
};
