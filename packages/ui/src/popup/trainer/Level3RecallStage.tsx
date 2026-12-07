import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactElement } from 'react';
import { Check } from 'lucide-react';
import type { UiLanguage, VocabularyCard } from '@langai/contracts';
import {
  evaluateTrainerSubmission,
  getDiacriticsForLanguage
} from '@langai/subtitle-kit';
import { getUiStrings } from '../../i18n/translations';
import type { TypedStageCompletion } from './Level2PartialStage';

export interface Level3RecallStageProps {
  card: VocabularyCard;
  sameLangCards: readonly VocabularyCard[];
  roundSeed: string;
  uiLanguage?: UiLanguage;
  onComplete: (completion: TypedStageCompletion) => void;
}

export function Level3RecallStage({
  card,
  sameLangCards,
  roundSeed,
  uiLanguage,
  onComplete
}: Level3RecallStageProps): ReactElement {
  const t = getUiStrings(uiLanguage);
  const diacritics = useMemo(() => getDiacriticsForLanguage(card.sourceLang), [card.sourceLang]);

  const [inputValue, setInputValue] = useState('');
  const [synonymNotice, setSynonymNotice] = useState<{
    synonym: string;
    firstLetter: string;
  } | null>(null);

  const startedAtRef = useRef<number>(performance.now());
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setInputValue('');
    setSynonymNotice(null);
    startedAtRef.current = performance.now();
    inputRef.current?.focus();
  }, [card.id, roundSeed]);

  const handleInsertDiacritic = (ch: string): void => {
    setInputValue((prev) => `${prev}${ch}`);
    inputRef.current?.focus();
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
      usedHint: false,
      responseTimeMs: Math.max(0, Math.round(performance.now() - startedAtRef.current))
    });
  };

  const handleAcceptAlternative = (): void => {
    if (!synonymNotice) return;
    onComplete({
      result: { verdict: 'exact', matchedText: synonymNotice.synonym },
      submittedText: synonymNotice.synonym,
      usedHint: false,
      responseTimeMs: Math.max(0, Math.round(performance.now() - startedAtRef.current)),
      acceptedAlternative: synonymNotice.synonym
    });
  };

  return (
    <div className="mt-3 space-y-2.5">
      {synonymNotice && (
        <div
          className="rounded-xl border p-2.5 text-xs space-y-1.5"
          style={{
            backgroundColor: 'rgba(56, 189, 248, 0.12)',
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
              className="rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition hover:opacity-90 cursor-pointer"
            >
              {t.trainerAcceptAlternativeBtn}
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder={t.trainerTypeAnswerPlaceholder}
          autoComplete="off"
          spellCheck={false}
          className="ytai-input min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs font-medium"
        />
        <button
          type="submit"
          disabled={!inputValue.trim()}
          style={{
            backgroundColor: 'var(--ytai-accent)',
            color: 'var(--ytai-accent-fg, #ffffff)'
          }}
          className="flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold shadow transition hover:opacity-90 disabled:opacity-40 cursor-pointer"
        >
          <Check className="h-3.5 w-3.5" />
          <span>{t.trainerCheckBtn}</span>
        </button>
      </form>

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
              className="rounded-lg border px-2 py-0.5 font-mono text-xs font-semibold transition hover:border-[var(--ytai-accent)] hover:bg-[rgba(var(--ytai-accent-rgb),0.16)] cursor-pointer"
            >
              {ch}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
