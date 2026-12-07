import type { SubtitleCue } from '@langai/contracts';

export const MIN_PLAYBACK_RATE = 0.25;
export const MAX_PLAYBACK_RATE = 2.5;
export const PLAYBACK_RATE_STEP = 0.05;
export const DEFAULT_LEAD_IN_SEC = 0.12;
export const DEFAULT_TAIL_SEC = 0.08;
export const DEFAULT_MIN_GAP_SEC = 0.35;

const UNICODE_ALNUM_CHAR_RE = /[\p{L}\p{N}]/gu;
const UNICODE_WORD_RE = /[\p{L}\p{N}]+/gu;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function quantizePlaybackRate(rate: number): number {
  if (!Number.isFinite(rate)) {
    return 1.0;
  }
  const clamped = clamp(rate, MIN_PLAYBACK_RATE, MAX_PLAYBACK_RATE);
  return Math.round(clamped * 20) / 20;
}

export function stepPlaybackRate(current: number, deltaSteps: number): number {
  return quantizePlaybackRate(current + deltaSteps * PLAYBACK_RATE_STEP);
}

export function formatPlaybackRate(rate: number): string {
  return `${quantizePlaybackRate(rate).toFixed(2)}×`;
}

export interface AdaptivePauseOptions {
  multiplier?: number;
  minSec?: number;
  maxSec?: number;
}

export function calculateAdaptivePauseSeconds(
  cue: Pick<SubtitleCue, 'text' | 'tokens'> | string,
  opts?: AdaptivePauseOptions
): number {
  const text = typeof cue === 'string' ? cue : cue.text;
  const cleanChars = (text.match(UNICODE_ALNUM_CHAR_RE) ?? []).length;

  const wordTokens =
    typeof cue !== 'string' && cue.tokens.length > 0
      ? cue.tokens.filter((t) => t.isWord).length
      : (text.match(UNICODE_WORD_RE) ?? []).length;

  const rawMultiplier = opts?.multiplier;
  const multiplier = clamp(
    typeof rawMultiplier === 'number' && Number.isFinite(rawMultiplier) ? rawMultiplier : 1.0,
    0.5,
    2.0
  );

  const rawMin = opts?.minSec;
  const minSec = typeof rawMin === 'number' && Number.isFinite(rawMin) ? rawMin : 0.4;

  const rawMax = opts?.maxSec;
  const maxSec = typeof rawMax === 'number' && Number.isFinite(rawMax) ? rawMax : 8.0;
  const effectiveMax = Math.max(minSec, maxSec);

  const raw = (0.15 + cleanChars * 0.045 + wordTokens * 0.08) * multiplier;
  const rounded = Math.round(raw * 20) / 20;
  return clamp(rounded, minSec, effectiveMax);
}

export interface DynamicPlaybackRateOptions {
  cueSlowdownEnabled: boolean;
  basePlaybackRate: number;
  cuePlaybackRate: number;
  leadInSec?: number;
  tailSec?: number;
  minGapSec?: number;
}

export interface DynamicPlaybackRateResult {
  inSlowdownWindow: boolean;
  activeCueId: string | null;
  targetRate: number;
}

export function resolveDynamicPlaybackRate(
  currentTime: number,
  cues: readonly SubtitleCue[],
  opts: DynamicPlaybackRateOptions
): DynamicPlaybackRateResult {
  const baseRate = quantizePlaybackRate(opts.basePlaybackRate);

  if (!opts.cueSlowdownEnabled || cues.length === 0 || !Number.isFinite(currentTime)) {
    return {
      inSlowdownWindow: false,
      activeCueId: null,
      targetRate: baseRate
    };
  }

  const cueRate = quantizePlaybackRate(opts.cuePlaybackRate);
  const leadInSec =
    typeof opts.leadInSec === 'number' && Number.isFinite(opts.leadInSec)
      ? Math.max(0, opts.leadInSec)
      : DEFAULT_LEAD_IN_SEC;
  const tailSec =
    typeof opts.tailSec === 'number' && Number.isFinite(opts.tailSec)
      ? Math.max(0, opts.tailSec)
      : DEFAULT_TAIL_SEC;
  const minGapSec =
    typeof opts.minGapSec === 'number' && Number.isFinite(opts.minGapSec)
      ? Math.max(0, opts.minGapSec)
      : DEFAULT_MIN_GAP_SEC;

  // Prefer exact active cue containment first so adjacent windows attribute the playing cue.
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    if (currentTime >= cue.startTime && currentTime <= cue.endTime) {
      return {
        inSlowdownWindow: true,
        activeCueId: cue.id,
        targetRate: cueRate
      };
    }
  }

  // Check lead-in / tail slowdown windows.
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    if (currentTime >= cue.startTime - leadInSec && currentTime <= cue.endTime + tailSec) {
      return {
        inSlowdownWindow: true,
        activeCueId: cue.id,
        targetRate: cueRate
      };
    }
  }

  // Anti-flutter hysteresis across short inter-cue gaps.
  for (let i = 0; i < cues.length - 1; i += 1) {
    const currentCue = cues[i];
    const nextCue = cues[i + 1];
    if (
      currentTime >= currentCue.endTime &&
      currentTime <= nextCue.startTime &&
      nextCue.startTime - currentCue.endTime < minGapSec
    ) {
      return {
        inSlowdownWindow: true,
        activeCueId: nextCue.id,
        targetRate: cueRate
      };
    }
  }

  return {
    inSlowdownWindow: false,
    activeCueId: null,
    targetRate: baseRate
  };
}
