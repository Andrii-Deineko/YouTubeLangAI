import type { ReactElement } from 'react';

export interface ClozeSentenceProps {
  sentence: string;
  targetWord: string;
  revealed: boolean;
  emptySentenceText: string;
}

const NON_SPACE_SCRIPT_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

export function buildClozeRegex(cleanWord: string): RegExp {
  const escaped = cleanWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (NON_SPACE_SCRIPT_RE.test(cleanWord)) {
    return new RegExp(`(${escaped})`, 'giu');
  }
  const startsWithLetter = /^\p{L}/u.test(cleanWord);
  const endsWithLetter = /\p{L}$/u.test(cleanWord);
  const prefix = startsWithLetter ? '(?<!\\p{L})' : '';
  const suffix = endsWithLetter ? '(?!\\p{L})' : '';
  return new RegExp(`${prefix}(${escaped})${suffix}`, 'giu');
}

export function ClozeSentence({
  sentence,
  targetWord,
  revealed,
  emptySentenceText
}: ClozeSentenceProps): ReactElement {
  if (!sentence) {
    return (
      <span
        className="italic"
        style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
      >
        {emptySentenceText}
      </span>
    );
  }

  const cleanWord = targetWord.trim();
  if (!cleanWord) {
    return <span>{sentence}</span>;
  }

  const regex = buildClozeRegex(cleanWord);
  const parts = sentence.split(regex);

  if (parts.length === 1) {
    return (
      <span>
        {sentence}{' '}
        <span
          className="inline-block rounded-md px-2 py-0.5 font-semibold"
          style={{
            backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.2)',
            color: 'var(--ytai-accent)'
          }}
        >
          {revealed ? cleanWord : '[ ... ]'}
        </span>
      </span>
    );
  }

  return (
    <span>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <span
            key={idx}
            className="mx-0.5 inline-block rounded-md border px-2 py-0.5 font-semibold transition"
            style={
              revealed
                ? {
                    backgroundColor: 'rgba(var(--ytai-trainer-correct-rgb), 0.18)',
                    borderColor: 'var(--ytai-trainer-correct)',
                    color: 'var(--ytai-trainer-correct)'
                  }
                : {
                    backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.22)',
                    borderColor: 'rgba(var(--ytai-accent-rgb), 0.45)',
                    color: 'var(--ytai-accent)'
                  }
            }
          >
            {revealed ? part : '[ ... ]'}
          </span>
        ) : (
          <span key={idx}>{part}</span>
        )
      )}
    </span>
  );
}
