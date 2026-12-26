import { useEffect, useMemo, type ReactElement } from 'react';
import type { VocabularyCard } from '@langai/contracts';
import { generateMcqOptions, type McqOption } from '@langai/subtitle-kit';

export interface Level1McqStageProps {
  card: VocabularyCard;
  allCards: readonly VocabularyCard[];
  roundSeed: string;
  disabled?: boolean;
  onSelect: (option: McqOption) => void;
}

export function Level1McqStage({
  card,
  allCards,
  roundSeed,
  disabled = false,
  onSelect
}: Level1McqStageProps): ReactElement {
  const options = useMemo(
    () => generateMcqOptions(card, allCards, roundSeed),
    [card, allCards, roundSeed]
  );

  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (idx !== -1 && options[idx]) {
        e.preventDefault();
        onSelect(options[idx]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, options, onSelect]);

  return (
    <div className="mt-3 grid grid-cols-2 gap-2">
      {options.map((opt, idx) => (
        <button
          key={`${opt.text}-${idx}`}
          type="button"
          title={opt.text}
          disabled={disabled}
          onClick={() => onSelect(opt)}
          style={{
            backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.72)',
            borderColor: 'var(--ytai-border)',
            color: 'var(--ytai-text-primary)'
          }}
          className="group flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition hover:border-[var(--ytai-accent)] hover:bg-[rgba(var(--ytai-accent-rgb),0.14)] disabled:opacity-50 cursor-pointer"
        >
          <span className="line-clamp-2 break-words leading-snug">{opt.text}</span>
          <span
            className="shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px]"
            style={{
              backgroundColor: 'var(--ytai-control-bg)',
              borderColor: 'var(--ytai-border)',
              color: 'var(--ytai-text-secondary)'
            }}
          >
            {idx + 1}
          </span>
        </button>
      ))}
    </div>
  );
}
