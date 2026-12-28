import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactElement
} from 'react';
import { Check, Eye, Lightbulb } from 'lucide-react';
import type { UiLanguage, VocabularyCard } from '@langai/contracts';
import {
  evaluateTrainerSubmission,
  generatePartialWordMask,
  getDiacriticsForLanguage,
  type TrainerEvaluationResult
} from '@langai/subtitle-kit';
import { getUiStrings } from '../../i18n/translations';

export interface TypedStageCompletion {
  result: TrainerEvaluationResult;
  submittedText: string;
  usedHint: boolean;
  responseTimeMs: number;
  acceptedAlternative?: string;
}

export interface Level2PartialStageProps {
  card: VocabularyCard;
  sameLangCards: readonly VocabularyCard[];
  roundSeed: string;
  uiLanguage?: UiLanguage;
  onComplete: (completion: TypedStageCompletion) => void;
  onReveal?: () => void;
}

export function Level2PartialStage({
  card,
  sameLangCards,
  roundSeed,
  uiLanguage,
  onComplete,
  onReveal
}: Level2PartialStageProps): ReactElement {
  const t = getUiStrings(uiLanguage);
  const mask = useMemo(
    () => generatePartialWordMask(card.word, card.fsrsState.stability, roundSeed),
    [card.word, card.fsrsState.stability, roundSeed]
  );
  const diacritics = useMemo(() => getDiacriticsForLanguage(card.sourceLang), [card.sourceLang]);

  const [extraRevealedIndices, setExtraRevealedIndices] = useState<number[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [synonymNotice, setSynonymNotice] = useState<{
    synonym: string;
    firstLetter: string;
  } | null>(null);

  const startedAtRef = useRef<number>(performance.now());
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setExtraRevealedIndices([]);
    setInputValue('');
    setSynonymNotice(null);
    startedAtRef.current = performance.now();
    inputRef.current?.focus();
  }, [card.id, roundSeed]);

  const revealedSet = useMemo(() => {
    const set = new Set<number>(extraRevealedIndices);
    for (const slot of mask.slots) {
      if (slot.revealed) set.add(slot.index);
    }
    return set;
  }, [mask.slots, extraRevealedIndices]);

  const remainingHidden = useMemo(
    () => mask.hiddenIndices.filter((idx) => !extraRevealedIndices.includes(idx)),
    [mask.hiddenIndices, extraRevealedIndices]
  );

  const handleHintLetter = (): void => {
    if (remainingHidden.length === 0) return;
    setExtraRevealedIndices((prev) => [...prev, remainingHidden[0]]);
    inputRef.current?.focus();
  };

  const handleInsertDiacritic = (ch: string): void => {
    setInputValue((prev) => `${prev}${ch}`);
    inputRef.current?.focus();
  };

  const handleInputKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (!onReveal) return;
    if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
      e.preventDefault();
      onReveal();
    }
  };

  const handleSubmit = (e: FormEvent): void => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed) return;

    const evalResult = evaluateTrainerSubmission(trimmed, card, sameLangCards);
    if (evalResult.verdict === 'synonym') {
      setSynonymNotice({
        synonym: evalResult.matchedText || trimmed,
        firstLetter: evalResult.firstLetterHint || card.word[0] || ''
      });
      setInputValue('');
      inputRef.current?.focus();
      return;
    }

    onComplete({
      result: evalResult,
      submittedText: trimmed,
      usedHint: extraRevealedIndices.length > 0,
      responseTimeMs: Math.max(0, Math.round(performance.now() - startedAtRef.current))
    });
  };

  const handleAcceptAlternative = (): void => {
    if (!synonymNotice) return;
    onComplete({
      result: { verdict: 'exact', matchedText: synonymNotice.synonym },
      submittedText: synonymNotice.synonym,
      usedHint: extraRevealedIndices.length > 0,
      responseTimeMs: Math.max(0, Math.round(performance.now() - startedAtRef.current)),
      acceptedAlternative: synonymNotice.synonym
    });
  };

  return (
    <div className="mt-3 space-y-2.5">
      {/* Interactive Partial Letter Mask */}
      <div
        className="flex flex-wrap items-center justify-center gap-1 rounded-xl border px-3 py-2.5"
        style={{
          backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.52)',
          borderColor: 'var(--ytai-border)'
        }}
      >
        {mask.slots.map((slot) => {
          if (slot.isSeparator) {
            return (
              <span
                key={slot.index}
                className="px-0.5 font-mono text-sm font-bold"
                style={{ color: 'var(--ytai-text-secondary)' }}
              >
                {slot.char === ' ' ? '\u00A0\u00A0' : slot.char}
              </span>
            );
          }
          const isRevealed = revealedSet.has(slot.index);
          return (
            <span
              key={slot.index}
              className="inline-flex h-7 min-w-[1.4rem] items-center justify-center rounded-md border px-1 font-mono text-sm font-bold"
              style={
                isRevealed
                  ? {
                      backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.16)',
                      borderColor: 'rgba(var(--ytai-accent-rgb), 0.45)',
                      color: 'var(--ytai-text-primary)'
                    }
                  : {
                      backgroundColor: 'var(--ytai-control-bg)',
                      borderColor: 'var(--ytai-border)',
                      color: 'var(--ytai-accent)'
                    }
              }
            >
              {isRevealed ? slot.char : '_'}
            </span>
          );
        })}
      </div>

      {/* Synonym Free-Retry Notice */}
      {synonymNotice && (
        <div
          role="status"
          aria-live="polite"
          className="space-y-1.5 rounded-xl border p-2.5 text-xs"
          style={{
            backgroundColor: 'rgba(var(--ytai-trainer-synonym-rgb), 0.14)',
            borderColor: 'var(--ytai-trainer-synonym)',
            color: 'var(--ytai-text-primary)'
          }}
        >
          <div>{t.trainerSynonymFeedback(synonymNotice.synonym, synonymNotice.firstLetter)}</div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px]" style={{ color: 'var(--ytai-trainer-synonym)' }}>
              {t.trainerTryAgainHint}
            </span>
            <button
              type="button"
              onClick={handleAcceptAlternative}
              style={{
                backgroundColor: 'var(--ytai-control-bg)',
                borderColor: 'var(--ytai-trainer-synonym)',
                color: 'var(--ytai-text-primary)'
              }}
              className="rounded-lg border px-2 py-1 text-[11px] font-semibold transition hover:opacity-90 cursor-pointer"
            >
              {t.trainerAcceptAlternativeBtn}
            </button>
          </div>
        </div>
      )}

      {/* Input + Check + +1 Letter Hint + Reveal */}
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <input
          ref={inputRef}
          type="text"
          aria-label={t.trainerFillMissingPlaceholder}
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleInputKeyDown}
          placeholder={t.trainerFillMissingPlaceholder}
          autoComplete="off"
          spellCheck={false}
          className="ytai-input min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs font-medium"
        />
        <button
          type="button"
          disabled={remainingHidden.length === 0}
          onClick={handleHintLetter}
          title={t.trainerHintLetterBtn}
          aria-label={t.trainerHintLetterBtn}
          style={{
            backgroundColor: 'var(--ytai-control-bg)',
            borderColor: 'var(--ytai-border)',
            color: 'var(--ytai-text-primary)'
          }}
          className="flex h-8 shrink-0 items-center gap-1 rounded-xl border px-2 text-xs font-semibold transition hover:bg-[rgba(var(--ytai-accent-rgb),0.16)] disabled:opacity-40 cursor-pointer"
        >
          <Lightbulb className="h-3.5 w-3.5" style={{ color: 'var(--ytai-trainer-warn)' }} />
          <span>{t.trainerHintLetterBtn}</span>
        </button>
        {onReveal && (
          <button
            type="button"
            onClick={onReveal}
            title={`${t.trainerRevealBtn} (Esc / Ctrl+Enter)`}
            aria-label={t.trainerRevealBtn}
            style={{
              backgroundColor: 'var(--ytai-control-bg)',
              borderColor: 'var(--ytai-border)',
              color: 'var(--ytai-text-secondary)'
            }}
            className="flex h-8 shrink-0 items-center gap-1 rounded-xl border px-2 text-xs font-medium transition hover:text-[var(--ytai-text-primary)] cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t.trainerRevealBtn}</span>
          </button>
        )}
        <button
          type="submit"
          disabled={!inputValue.trim()}
          style={{
            backgroundColor: 'var(--ytai-accent)',
            color: 'var(--ytai-accent-fg, #0e1118)'
          }}
          className="flex h-8 shrink-0 items-center gap-1 rounded-xl px-3 text-xs font-semibold shadow-sm transition hover:opacity-90 disabled:opacity-40 cursor-pointer"
        >
          <Check className="h-3.5 w-3.5" />
          <span>{t.trainerCheckBtn}</span>
        </button>
      </form>

      {/* Clickable Diacritic Bar */}
      {diacritics.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {diacritics.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => handleInsertDiacritic(ch)}
              style={{
                backgroundColor: 'var(--ytai-control-bg)',
                borderColor: 'var(--ytai-border)',
                color: 'var(--ytai-text-primary)'
              }}
              className="h-7 min-w-7 rounded-lg border px-2 font-mono text-xs font-semibold transition hover:border-[var(--ytai-accent)] hover:bg-[rgba(var(--ytai-accent-rgb),0.16)] cursor-pointer"
            >
              {ch}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
