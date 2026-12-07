import { hashString } from './distractors';

export interface PartialMaskSlot {
  index: number;
  char: string;
  /** True for revealed letters and non-letter punctuation/spaces/hyphens/apostrophes. */
  revealed: boolean;
  /** True for non-letter separators (spaces, hyphens, apostrophes, punctuation). */
  isSeparator: boolean;
}

export interface PartialWordMask {
  word: string;
  slots: PartialMaskSlot[];
  hiddenIndices: number[];
  revealedRatio: number;
}

const LETTER_OR_DIGIT_RE = /[\p{L}\p{N}]/u;

/**
 * Generates a deterministic partial-letter mask for Level 2 Trainer:
 * - Reveals ~45-50% of letters when `stability < 4`, or ~30% when `stability >= 4`.
 * - Always reveals the first letter of the word (and first letter of each sub-word),
 *   plus spaces, hyphens, apostrophes, and punctuation.
 * - Guarantees at least 1 hidden letter for words with >= 2 letter characters.
 */
export function generatePartialWordMask(
  word: string,
  stability: number,
  roundSeed = ''
): PartialWordMask {
  const chars = Array.from(word.trim());
  const slots: PartialMaskSlot[] = [];
  const letterIndices: number[] = [];
  const alwaysRevealed = new Set<number>();

  let prevWasSeparator = true;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const isLetter = LETTER_OR_DIGIT_RE.test(ch);
    if (!isLetter) {
      slots.push({ index: i, char: ch, revealed: true, isSeparator: true });
      prevWasSeparator = true;
    } else {
      letterIndices.push(i);
      if (prevWasSeparator) {
        alwaysRevealed.add(i);
      }
      slots.push({ index: i, char: ch, revealed: false, isSeparator: false });
      prevWasSeparator = false;
    }
  }

  const totalLetters = letterIndices.length;
  if (totalLetters <= 1) {
    // Single-char word: hide it so user can still practice typing it
    const hiddenIndices = totalLetters === 1 ? [letterIndices[0]] : [];
    return {
      word: word.trim(),
      slots,
      hiddenIndices,
      revealedRatio: 0
    };
  }

  const targetRatio = stability < 4 ? 0.48 : 0.3;
  const targetRevealedCount = Math.max(
    1,
    Math.min(totalLetters - 1, Math.round(totalLetters * targetRatio))
  );

  const revealedSet = new Set<number>();
  // Always reveal index 0 (first letter) first
  if (letterIndices.length > 0) {
    revealedSet.add(letterIndices[0]);
  }
  // Reveal first letter of subsequent words if within budget (still keeping >= 1 hidden)
  for (const idx of alwaysRevealed) {
    if (revealedSet.size < totalLetters - 1) {
      revealedSet.add(idx);
    }
  }

  // Deterministically pick remaining letters to reveal up to targetRevealedCount
  const remainingCandidates = letterIndices
    .filter((idx) => !revealedSet.has(idx))
    .sort((a, b) => {
      const ha = hashString(`${word}:${roundSeed}:${a}`);
      const hb = hashString(`${word}:${roundSeed}:${b}`);
      return ha - hb;
    });

  for (const idx of remainingCandidates) {
    if (revealedSet.size >= targetRevealedCount) break;
    revealedSet.add(idx);
  }

  const hiddenIndices: number[] = [];
  for (const slot of slots) {
    if (!slot.isSeparator) {
      if (revealedSet.has(slot.index)) {
        slot.revealed = true;
      } else {
        slot.revealed = false;
        hiddenIndices.push(slot.index);
      }
    }
  }

  return {
    word: word.trim(),
    slots,
    hiddenIndices,
    revealedRatio: totalLetters > 0 ? revealedSet.size / totalLetters : 0
  };
}
