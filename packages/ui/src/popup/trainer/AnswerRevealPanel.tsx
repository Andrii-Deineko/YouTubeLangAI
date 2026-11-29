import type { ReactElement } from 'react';
import { ArrowRight, Volume2 } from 'lucide-react';
import type { UiLanguage, VocabularyCard } from '@langai/contracts';
import type { Grade, GradePreview } from '@langai/storage';
import type { TypoDiffChar } from '@langai/subtitle-kit';
import { getUiStrings } from '../../i18n/translations';
import { speakText } from '../../utils/tts';

export interface TrainerOutcomeBanner {
  kind: 'exact' | 'typo' | 'wrong';
  submittedText?: string;
  typoDiff?: TypoDiffChar[];
}

export interface AnswerRevealPanelProps {
  card: VocabularyCard;
  gradePreviews: readonly GradePreview[];
  recommendedGrade: Grade | null;
  outcome: TrainerOutcomeBanner | null;
  submitting: boolean;
  uiLanguage?: UiLanguage;
  onGrade: (grade: Grade) => void;
}

export function AnswerRevealPanel({
  card,
  gradePreviews,
  recommendedGrade,
  outcome,
  submitting,
  uiLanguage,
  onGrade
}: AnswerRevealPanelProps): ReactElement {
  const t = getUiStrings(uiLanguage);

  const ratingLabelMap: Record<'Again' | 'Hard' | 'Good' | 'Easy', string> = {
    Again: t.ratingAgain,
    Hard: t.ratingHard,
    Good: t.ratingGood,
    Easy: t.ratingEasy
  };

  const buttonStyleByLabel: Record<'Again' | 'Hard' | 'Good' | 'Easy', string> = {
    Again: 'border-rose-500/30 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25',
    Hard: 'border-amber-500/30 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25',
    Good: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25',
    Easy: 'border-sky-500/30 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
  };

  return (
    <div className="mt-3 space-y-2.5">
      {/* Outcome Feedback Banner */}
      {outcome && (
        <div
          className="rounded-xl border px-3 py-2 text-xs font-medium"
          style={
            outcome.kind === 'exact'
              ? {
                  backgroundColor: 'rgba(16, 185, 129, 0.14)',
                  borderColor: 'var(--ytai-trainer-correct)',
                  color: 'var(--ytai-trainer-correct)'
                }
              : outcome.kind === 'typo'
                ? {
                    backgroundColor: 'rgba(251, 191, 36, 0.14)',
                    borderColor: 'var(--ytai-trainer-warn)',
                    color: 'var(--ytai-trainer-warn)'
                  }
                : {
                    backgroundColor: 'rgba(244, 63, 94, 0.14)',
                    borderColor: 'var(--ytai-trainer-error)',
                    color: 'var(--ytai-trainer-error)'
                  }
          }
        >
          <div>
            {outcome.kind === 'exact'
              ? t.trainerExactFeedback
              : outcome.kind === 'typo'
                ? t.trainerTypoFeedback
                : t.trainerWrongFeedback}
          </div>
          {outcome.kind === 'typo' && outcome.typoDiff && outcome.typoDiff.length > 0 && (
            <div className="mt-1 font-mono text-sm tracking-wide">
              {outcome.typoDiff.map((item, idx) => (
                <span
                  key={idx}
                  style={
                    item.status === 'mismatch'
                      ? {
                          color: 'var(--ytai-trainer-error)',
                          textDecoration: 'underline',
                          fontWeight: 700
                        }
                      : { color: 'var(--ytai-text-primary)' }
                  }
                >
                  {item.char}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Answer Card Details */}
      <div
        className="rounded-xl border p-3"
        style={{
          backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.6)',
          borderColor: 'var(--ytai-border)'
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span
                className="text-lg font-bold"
                style={{ color: 'var(--ytai-text-primary)' }}
              >
                {card.word}
              </span>
              <button
                type="button"
                title={t.pronounce}
                onClick={() => speakText(card.word, card.sourceLang)}
                style={{ color: 'var(--ytai-accent)' }}
                className="rounded-lg p-1 transition hover:bg-[rgba(var(--ytai-accent-rgb),0.18)] cursor-pointer"
              >
                <Volume2 className="h-4 w-4" />
              </button>
            </div>
            {card.lemma && card.lemma.toLowerCase() !== card.word.toLowerCase() && (
              <div
                className="text-xs"
                style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
              >
                {t.lemmaLabel}{' '}
                <span style={{ color: 'var(--ytai-text-primary)' }}>{card.lemma}</span>
              </div>
            )}
          </div>
          {(card.partOfSpeech || card.aiExplanation?.partOfSpeech) && (
            <span
              className="rounded-md border px-2 py-0.5 text-[11px]"
              style={{
                backgroundColor: 'var(--ytai-control-bg)',
                borderColor: 'var(--ytai-border)',
                color: 'var(--ytai-text-secondary)'
              }}
            >
              {card.partOfSpeech || card.aiExplanation?.partOfSpeech}
            </span>
          )}
        </div>

        <div
          className="mt-2 text-base font-semibold"
          style={{ color: 'var(--ytai-accent)' }}
        >
          {card.aiExplanation?.contextualTranslation || card.translation}
        </div>

        {card.contextTranslation && (
          <div
            className="mt-1 text-xs italic"
            style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
          >
            {card.contextTranslation}
          </div>
        )}

        {card.synonyms && card.synonyms.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px]">
            <span style={{ color: 'var(--ytai-text-secondary)' }}>{t.trainerSynonymsLabel}</span>
            {card.synonyms.slice(0, 4).map((syn) => (
              <span
                key={syn}
                className="rounded-md border px-1.5 py-0.5"
                style={{
                  backgroundColor: 'var(--ytai-control-bg)',
                  borderColor: 'var(--ytai-border)',
                  color: 'var(--ytai-text-primary)'
                }}
              >
                {syn}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* AI Notes */}
      {card.aiExplanation &&
        (card.aiExplanation.grammarNote || card.aiExplanation.nuanceExplanation) && (
          <div
            className="space-y-1.5 rounded-xl border p-3 text-xs"
            style={{
              backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.1)',
              borderColor: 'rgba(var(--ytai-accent-rgb), 0.25)',
              color: 'var(--ytai-text-primary)'
            }}
          >
            {card.aiExplanation.grammarNote && (
              <div>
                <span className="font-semibold" style={{ color: 'var(--ytai-accent)' }}>
                  {t.grammarLabel}{' '}
                </span>
                {card.aiExplanation.grammarNote}
              </div>
            )}
            {card.aiExplanation.nuanceExplanation && (
              <div>
                <span className="font-semibold" style={{ color: 'var(--ytai-accent)' }}>
                  {t.nuanceLabel}{' '}
                </span>
                {card.aiExplanation.nuanceExplanation}
              </div>
            )}
          </div>
        )}

      {/* Quick Continue Button for Recommended Grade */}
      {recommendedGrade !== null && (
        <button
          type="button"
          disabled={submitting}
          onClick={() => onGrade(recommendedGrade)}
          style={{
            backgroundColor: 'var(--ytai-accent)',
            color: 'var(--ytai-accent-fg, #ffffff)'
          }}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
        >
          <span>{t.trainerNextCardBtn}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      )}

      {/* 4 Manual FSRS Rating Buttons */}
      <div className="grid grid-cols-4 gap-2 pt-0.5">
        {gradePreviews.map((item: GradePreview, idx: number) => {
          const isRecommended = recommendedGrade === item.grade;
          return (
            <button
              key={item.label}
              type="button"
              disabled={submitting}
              onClick={() => onGrade(item.grade)}
              className={`relative flex flex-col items-center rounded-xl border px-2 py-2 transition disabled:opacity-50 cursor-pointer ${
                buttonStyleByLabel[item.label]
              } ${isRecommended ? 'ring-2 ring-[var(--ytai-accent)]' : ''}`}
            >
              <span className="text-xs font-semibold">{ratingLabelMap[item.label]}</span>
              <span className="mt-0.5 text-[10px] opacity-80">
                {item.interval} · [{idx + 1}]
              </span>
              {isRecommended && (
                <span
                  className="mt-0.5 rounded px-1 text-[9px] font-bold uppercase"
                  style={{
                    backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.28)',
                    color: 'var(--ytai-text-primary)'
                  }}
                >
                  {t.trainerRecommendedTag}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
