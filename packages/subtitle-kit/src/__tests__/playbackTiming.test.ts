import { describe, expect, it } from 'vitest';
import type { SubtitleCue, WordToken } from '@langai/contracts';
import {
  DEFAULT_LEAD_IN_SEC,
  DEFAULT_MIN_GAP_SEC,
  DEFAULT_TAIL_SEC,
  MAX_PLAYBACK_RATE,
  MIN_PLAYBACK_RATE,
  PLAYBACK_RATE_STEP,
  calculateAdaptivePauseSeconds,
  formatPlaybackRate,
  quantizePlaybackRate,
  resolveDynamicPlaybackRate,
  stepPlaybackRate
} from '../playbackTiming';

function makeCue(id: string, startTime: number, endTime: number, text = 'Hello world'): SubtitleCue {
  return {
    id,
    startTime,
    endTime,
    text,
    tokens: []
  };
}

function makeWordToken(id: string, text: string, isWord: boolean): WordToken {
  return {
    id,
    text,
    isWord,
    startTime: 0,
    endTime: 1,
    normalized: text.toLowerCase()
  };
}

describe('playbackTiming constants & quantization', () => {
  it('exports expected timing constants', () => {
    expect(MIN_PLAYBACK_RATE).toBe(0.25);
    expect(MAX_PLAYBACK_RATE).toBe(2.5);
    expect(PLAYBACK_RATE_STEP).toBe(0.05);
    expect(DEFAULT_LEAD_IN_SEC).toBe(0.12);
    expect(DEFAULT_TAIL_SEC).toBe(0.08);
    expect(DEFAULT_MIN_GAP_SEC).toBe(0.35);
  });

  it('quantizePlaybackRate clamps non-finite values to 1.0', () => {
    expect(quantizePlaybackRate(Number.NaN)).toBe(1.0);
    expect(quantizePlaybackRate(Number.POSITIVE_INFINITY)).toBe(1.0);
    expect(quantizePlaybackRate(Number.NEGATIVE_INFINITY)).toBe(1.0);
  });

  it('quantizePlaybackRate clamps finite values to [0.25, 2.50] and rounds to 0.05 steps', () => {
    expect(quantizePlaybackRate(0.01)).toBe(0.25);
    expect(quantizePlaybackRate(-3)).toBe(0.25);
    expect(quantizePlaybackRate(5.0)).toBe(2.5);
    expect(quantizePlaybackRate(1.024)).toBe(1.0);
    expect(quantizePlaybackRate(1.026)).toBe(1.05);
    expect(quantizePlaybackRate(0.775)).toBe(0.8);
    expect(quantizePlaybackRate(1.1500000000000001)).toBe(1.15);
  });

  it('stepPlaybackRate steps by +/-0.05 without floating-point drift', () => {
    let rate = 1.0;
    for (let i = 0; i < 30; i += 1) {
      rate = stepPlaybackRate(rate, 1);
    }
    expect(rate).toBe(2.5);

    for (let i = 0; i < 45; i += 1) {
      rate = stepPlaybackRate(rate, -1);
    }
    expect(rate).toBe(0.25);

    expect(stepPlaybackRate(0.7, 1)).toBe(0.75);
    expect(stepPlaybackRate(0.7, -1)).toBe(0.65);
    expect(stepPlaybackRate(1.0, 3)).toBe(1.15);
    expect(stepPlaybackRate(0.25, -2)).toBe(0.25);
    expect(stepPlaybackRate(2.5, 2)).toBe(2.5);
  });

  it('formatPlaybackRate formats quantized rate with two decimals and multiplication sign', () => {
    expect(formatPlaybackRate(1)).toBe('1.00×');
    expect(formatPlaybackRate(0.75)).toBe('0.75×');
    expect(formatPlaybackRate(1.149)).toBe('1.15×');
    expect(formatPlaybackRate(Number.NaN)).toBe('1.00×');
    expect(formatPlaybackRate(10)).toBe('2.50×');
  });
});

describe('calculateAdaptivePauseSeconds', () => {
  it('computes adaptive pause for 5-char cue and clamps to default minSec (0.4)', () => {
    // 5 chars, 1 word: (0.15 + 5 * 0.045 + 1 * 0.08) = 0.455 -> rounded 0.45
    expect(calculateAdaptivePauseSeconds('Hello')).toBe(0.45);
    // 2 chars, 1 word: (0.15 + 2 * 0.045 + 1 * 0.08) = 0.32 -> rounded 0.30 -> clamped to 0.4
    expect(calculateAdaptivePauseSeconds('Hi!')).toBe(0.4);
  });

  it('computes adaptive pause for 10-char cue ignoring punctuation and spaces', () => {
    // "Hello, world!" -> 10 clean chars, 2 words
    // raw = 0.15 + 10 * 0.045 + 2 * 0.08 = 0.15 + 0.45 + 0.16 = 0.76 -> rounded 0.75
    expect(calculateAdaptivePauseSeconds('Hello, world!')).toBe(0.75);
  });

  it('computes adaptive pause for 30-char cue', () => {
    // 6 words of 5 letters = 30 clean chars, 6 words
    // raw = 0.15 + 30 * 0.045 + 6 * 0.08 = 0.15 + 1.35 + 0.48 = 1.98 -> rounded 2.0
    const text30 = 'alpha bravo delta gamma omega sigma';
    expect(calculateAdaptivePauseSeconds(text30)).toBe(2.0);
  });

  it('computes adaptive pause for 50-char cue', () => {
    // 10 words of 5 letters = 50 clean chars, 10 words
    // raw = 0.15 + 50 * 0.045 + 10 * 0.08 = 0.15 + 2.25 + 0.80 = 3.20 -> 3.2
    const text50 = Array.from({ length: 10 }, () => 'abcde').join(' ');
    expect(calculateAdaptivePauseSeconds(text50)).toBe(3.2);
  });

  it('computes adaptive pause for 120-char cue and respects maxSec clamp', () => {
    // 20 words of 6 letters = 120 clean chars, 20 words
    // raw = 0.15 + 120 * 0.045 + 20 * 0.08 = 0.15 + 5.40 + 1.60 = 7.15 -> 7.15
    const text120 = Array.from({ length: 20 }, () => 'abcdef').join(' ');
    expect(calculateAdaptivePauseSeconds(text120)).toBe(7.15);

    // With multiplier 2.0 -> 14.3 -> clamped to default maxSec 8.0
    expect(calculateAdaptivePauseSeconds(text120, { multiplier: 2.0 })).toBe(8.0);
  });

  it('uses pre-tokenized cue.tokens word count when non-empty', () => {
    const cue: Pick<SubtitleCue, 'text' | 'tokens'> = {
      text: 'Jag älskar kaffe!', // 14 Unicode letters
      tokens: [
        makeWordToken('t1', 'Jag', true),
        makeWordToken('t2', ' ', false),
        makeWordToken('t3', 'älskar', true),
        makeWordToken('t4', ' ', false),
        makeWordToken('t5', 'kaffe', true),
        makeWordToken('t6', '!', false)
      ]
    };
    // raw = 0.15 + 14 * 0.045 + 3 * 0.08 = 0.15 + 0.63 + 0.24 = 1.02 -> rounded 1.0
    expect(calculateAdaptivePauseSeconds(cue)).toBe(1.0);
  });

  it('scales with multiplier and clamps multiplier to [0.5, 2.0] and custom min/max bounds', () => {
    const text30 = 'alpha bravo delta gamma omega sigma'; // base raw = 1.98
    // multiplier 0.5 -> 0.99 -> 1.0
    expect(calculateAdaptivePauseSeconds(text30, { multiplier: 0.5 })).toBe(1.0);
    // multiplier 0.1 clamped to 0.5 -> 1.0
    expect(calculateAdaptivePauseSeconds(text30, { multiplier: 0.1 })).toBe(1.0);
    // multiplier 1.5 -> 2.97 -> 2.95
    expect(calculateAdaptivePauseSeconds(text30, { multiplier: 1.5 })).toBe(2.95);
    // multiplier 5.0 clamped to 2.0 -> 3.96 -> 3.95
    expect(calculateAdaptivePauseSeconds(text30, { multiplier: 5.0 })).toBe(3.95);
    // custom minSec / maxSec
    expect(calculateAdaptivePauseSeconds('Hi', { minSec: 0.8 })).toBe(0.8);
    expect(calculateAdaptivePauseSeconds(text30, { maxSec: 1.5 })).toBe(1.5);
  });
});

describe('resolveDynamicPlaybackRate', () => {
  it('returns basePlaybackRate when cueSlowdownEnabled is false', () => {
    const cues = [makeCue('c1', 1.0, 3.0)];
    const result = resolveDynamicPlaybackRate(2.0, cues, {
      cueSlowdownEnabled: false,
      basePlaybackRate: 1.25,
      cuePlaybackRate: 0.75
    });
    expect(result).toEqual({
      inSlowdownWindow: false,
      activeCueId: null,
      targetRate: 1.25
    });
  });

  it('returns basePlaybackRate when cues array is empty', () => {
    const result = resolveDynamicPlaybackRate(2.0, [], {
      cueSlowdownEnabled: true,
      basePlaybackRate: 1.5,
      cuePlaybackRate: 0.8
    });
    expect(result).toEqual({
      inSlowdownWindow: false,
      activeCueId: null,
      targetRate: 1.5
    });
  });

  it('activates slowdown within default 0.12s lead-in window and stays at base rate before it', () => {
    const cues = [makeCue('c1', 5.0, 7.0)];
    const opts = {
      cueSlowdownEnabled: true,
      basePlaybackRate: 1.2,
      cuePlaybackRate: 0.8
    };

    expect(resolveDynamicPlaybackRate(4.87, cues, opts)).toEqual({
      inSlowdownWindow: false,
      activeCueId: null,
      targetRate: 1.2
    });

    expect(resolveDynamicPlaybackRate(4.88, cues, opts)).toEqual({
      inSlowdownWindow: true,
      activeCueId: 'c1',
      targetRate: 0.8
    });
  });

  it('maintains slowdown within default 0.08s tail window and returns to base rate after it', () => {
    const cues = [makeCue('c1', 5.0, 7.0)];
    const opts = {
      cueSlowdownEnabled: true,
      basePlaybackRate: 1.2,
      cuePlaybackRate: 0.8
    };

    expect(resolveDynamicPlaybackRate(7.08, cues, opts)).toEqual({
      inSlowdownWindow: true,
      activeCueId: 'c1',
      targetRate: 0.8
    });

    expect(resolveDynamicPlaybackRate(7.09, cues, opts)).toEqual({
      inSlowdownWindow: false,
      activeCueId: null,
      targetRate: 1.2
    });
  });

  it('applies anti-flutter hysteresis when gap between consecutive cues is < 0.35s', () => {
    // Gap is 0.30s (< 0.35s). c1 tail ends at 3.08, c2 lead-in starts at 3.18.
    // Midpoint 3.13 is outside both lead-in and tail, so hysteresis must keep slowdown active.
    const cues = [makeCue('c1', 1.0, 3.0), makeCue('c2', 3.3, 5.0)];
    const result = resolveDynamicPlaybackRate(3.13, cues, {
      cueSlowdownEnabled: true,
      basePlaybackRate: 1.3,
      cuePlaybackRate: 0.75
    });

    expect(result).toEqual({
      inSlowdownWindow: true,
      activeCueId: 'c2',
      targetRate: 0.75
    });
  });

  it('returns to basePlaybackRate in gap when gap between consecutive cues is >= 0.35s', () => {
    // Gap is exactly 0.35s (>= 0.35s). c1 tail ends at 3.08, c2 lead-in starts at 3.23.
    // Midpoint 3.15 should not trigger hysteresis.
    const cues = [makeCue('c1', 1.0, 3.0), makeCue('c2', 3.35, 5.0)];
    const result = resolveDynamicPlaybackRate(3.15, cues, {
      cueSlowdownEnabled: true,
      basePlaybackRate: 1.3,
      cuePlaybackRate: 0.75
    });

    expect(result).toEqual({
      inSlowdownWindow: false,
      activeCueId: null,
      targetRate: 1.3
    });
  });

  it('respects custom leadInSec, tailSec, and minGapSec overrides and quantizes rates', () => {
    const cues = [makeCue('c1', 2.0, 4.0), makeCue('c2', 4.5, 6.0)];
    const result = resolveDynamicPlaybackRate(4.25, cues, {
      cueSlowdownEnabled: true,
      basePlaybackRate: 1.23,
      cuePlaybackRate: 0.77,
      leadInSec: 0.05,
      tailSec: 0.05,
      minGapSec: 0.6
    });

    expect(result).toEqual({
      inSlowdownWindow: true,
      activeCueId: 'c2',
      targetRate: 0.75
    });
  });
});
