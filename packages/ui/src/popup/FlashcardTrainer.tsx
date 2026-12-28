import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  HelpCircle,
  RotateCcw,
  SlidersHorizontal,
  Subtitles,
  Undo2
} from 'lucide-react';
import {
  getPrimaryContext,
  type UiLanguage,
  type UserSettings,
  type VocabularyCard
} from '@langai/contracts';
import {
  Rating,
  getDueCards,
  getMasteryLevel,
  previewCardGrades,
  recommendTrainerGrade,
  reviewCard,
  updateVocabularyCard,
  type Grade
} from '@langai/storage';
import { formatShortLangCode, type McqOption } from '@langai/subtitle-kit';
import { getLocalizedCardStateLabel, getUiStrings } from '../i18n/translations';
import { formatTimestamp, resolveCardSourceUrl } from '../utils/export';
import { useCardMediaUrl } from './CardThumbnail';
import { SegmentedTabs } from './SegmentedTabs';
import {
  AnswerRevealPanel,
  type TrainerOutcomeBanner
} from './trainer/AnswerRevealPanel';
import { ClozeSentence } from './trainer/ClozeSentence';
import { Level1McqStage } from './trainer/Level1McqStage';
import {
  Level2PartialStage,
  type TypedStageCompletion
} from './trainer/Level2PartialStage';
import { Level3RecallStage } from './trainer/Level3RecallStage';
import {
  buildDynamicLanguageOptions,
  filterCardsByLanguage
} from './trainer/languageFilter';

export type TrainerMode = 'auto' | 'level1' | 'level2' | 'level3' | 'classic';
type ActiveStage = 1 | 2 | 3 | 'classic';

interface RetryQueueItem {
  cardId: string;
  forcedStage: 1 | 2 | 3;
}

interface LastGradedSnapshot {
  previousCard: VocabularyCard;
  practiceAllMode: boolean;
  practiceQueueIds: string[];
  retryQueue: RetryQueueItem[];
}

export interface FlashcardTrainerProps {
  cards: VocabularyCard[];
  settings?: UserSettings;
  uiLanguage?: UiLanguage;
  onUpdateCard?: (updated: VocabularyCard) => Promise<void>;
  onUpdateSettings?: (partial: Partial<UserSettings>) => Promise<void>;
  onOpenSettings?: () => void;
}

function resolveStageForCard(card: VocabularyCard, mode: TrainerMode, forcedStage?: 1 | 2 | 3): ActiveStage {
  if (forcedStage && mode === 'auto') {
    return forcedStage;
  }
  switch (mode) {
    case 'level1':
      return 1;
    case 'level2':
      return 2;
    case 'level3':
      return 3;
    case 'classic':
      return 'classic';
    case 'auto':
    default: {
      const mastery = getMasteryLevel(card.fsrsState);
      if (mastery === 1) return 1;
      if (mastery === 2) return 2;
      return 3;
    }
  }
}

export function FlashcardTrainer({
  cards,
  settings,
  uiLanguage,
  onUpdateCard,
  onUpdateSettings,
  onOpenSettings
}: FlashcardTrainerProps): ReactElement {
  const effectiveUiLang = uiLanguage ?? settings?.uiLanguage ?? 'en';
  const t = getUiStrings(effectiveUiLang);

  const learningLangs = useMemo(
    () => (settings?.learningLangs?.length ? settings.learningLangs : ['en', 'sv']),
    [settings?.learningLangs]
  );

  const langOptions = useMemo(
    () => buildDynamicLanguageOptions(cards, learningLangs, t.langFilterMix),
    [cards, learningLangs, t.langFilterMix]
  );

  const [langFilter, setLangFilter] = useState<string>(
    settings?.activeTrainerLang || 'mix'
  );
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [trainerMode, setTrainerMode] = useState<TrainerMode>('auto');
  const [practiceAllMode, setPracticeAllMode] = useState(false);
  const [practiceQueueIds, setPracticeQueueIds] = useState<string[]>([]);
  const [retryQueue, setRetryQueue] = useState<RetryQueueItem[]>([]);

  const [revealed, setRevealed] = useState(false);
  const [recommendedGrade, setRecommendedGrade] = useState<Grade | null>(null);
  const [outcome, setOutcome] = useState<TrainerOutcomeBanner | null>(null);
  const [pendingExtraSynonym, setPendingExtraSynonym] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [lastGraded, setLastGraded] = useState<LastGradedSnapshot | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const filtersRef = useRef<HTMLDivElement | null>(null);
  const helpRef = useRef<HTMLDivElement | null>(null);
  const langSelectId = useId();
  const modeSelectId = useId();

  useEffect(() => {
    if (!filtersOpen && !helpOpen) return;
    const handlePointerDown = (event: MouseEvent): void => {
      const target = event.target as Node;
      if (filtersOpen && filtersRef.current && !filtersRef.current.contains(target)) {
        setFiltersOpen(false);
      }
      if (helpOpen && helpRef.current && !helpRef.current.contains(target)) {
        setHelpOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setFiltersOpen(false);
        setHelpOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [filtersOpen, helpOpen]);
  const [roundNonce, setRoundNonce] = useState(0);

  // Sync activeTrainerLang from settings when loaded
  useEffect(() => {
    if (settings?.activeTrainerLang) {
      setLangFilter(settings.activeTrainerLang);
    }
  }, [settings?.activeTrainerLang]);

  // If current langFilter has 0 cards but another option has cards, keep user choice;
  // only fall back if the selected language isn't in langOptions at all.
  const effectiveLangFilter = useMemo(() => {
    if (langOptions.some((opt) => opt.code === langFilter)) {
      return langFilter;
    }
    return 'mix';
  }, [langOptions, langFilter]);

  const handleLangChange = (nextLang: string): void => {
    setLangFilter(nextLang);
    setSourceFilter('all');
    setPracticeAllMode(false);
    setPracticeQueueIds([]);
    setRetryQueue([]);
    setRevealed(false);
    setRecommendedGrade(null);
    setOutcome(null);
    setPendingExtraSynonym(null);
    if (onUpdateSettings) {
      void onUpdateSettings({ activeTrainerLang: nextLang });
    }
  };

  const langFilteredCards = useMemo(
    () => filterCardsByLanguage(cards, effectiveLangFilter),
    [cards, effectiveLangFilter]
  );

  const sourceTabs = useMemo(() => {
    const map = new Map<string, string>();
    for (const card of langFilteredCards) {
      const id = card.source || 'other';
      if (!map.has(id)) {
        map.set(id, card.sourceLabel || id);
      }
    }
    return [
      { id: 'all', label: t.allSources },
      ...Array.from(map.entries()).map(([id, label]) => ({ id, label }))
    ];
  }, [langFilteredCards, t.allSources]);

  const effectiveSourceFilter = useMemo(() => {
    if (sourceTabs.some((tab) => tab.id === sourceFilter)) {
      return sourceFilter;
    }
    return 'all';
  }, [sourceTabs, sourceFilter]);

  const filteredCards = useMemo(() => {
    if (effectiveSourceFilter === 'all') return langFilteredCards;
    return langFilteredCards.filter((c) => (c.source || 'other') === effectiveSourceFilter);
  }, [langFilteredCards, effectiveSourceFilter]);

  const dueCards = useMemo(() => getDueCards(filteredCards), [filteredCards]);

  const activeEntry = useMemo<{ card: VocabularyCard; forcedStage?: 1 | 2 | 3; isRetry: boolean } | null>(() => {
    if (practiceAllMode) {
      const nextId = practiceQueueIds[0];
      const found = filteredCards.find((c) => c.id === nextId);
      if (found) return { card: found, isRetry: false };
    } else if (dueCards.length > 0) {
      return { card: dueCards[0], isRetry: false };
    }

    // Drain session retry queue (cards missed earlier in this session at 1 level easier)
    for (const item of retryQueue) {
      const found = filteredCards.find((c) => c.id === item.cardId);
      if (found) {
        return { card: found, forcedStage: item.forcedStage, isRetry: true };
      }
    }
    return null;
  }, [filteredCards, dueCards, practiceAllMode, practiceQueueIds, retryQueue]);

  const activeCard = activeEntry?.card ?? null;
  const activeStage: ActiveStage = activeCard
    ? resolveStageForCard(activeCard, trainerMode, activeEntry?.forcedStage)
    : 1;

  const activeCardMediaUrl = useCardMediaUrl(activeCard);

  const gradePreviews = useMemo(() => {
    if (!activeCard) return [];
    return previewCardGrades(activeCard);
  }, [activeCard]);

  const roundSeed = `${activeCard?.id ?? 'none'}:${roundNonce}`;

  const resetCardInteraction = useCallback(() => {
    setRevealed(false);
    setRecommendedGrade(null);
    setOutcome(null);
    setPendingExtraSynonym(null);
    setRoundNonce((n) => n + 1);
  }, []);

  const handleGrade = useCallback(
    async (grade: Grade): Promise<void> => {
      if (!activeCard || submitting) return;
      setSubmitting(true);
      try {
        const snapshot: LastGradedSnapshot = {
          previousCard: activeCard,
          practiceAllMode,
          practiceQueueIds: [...practiceQueueIds],
          retryQueue: [...retryQueue]
        };

        let cardToReview = activeCard;
        if (pendingExtraSynonym) {
          const existingSyns = activeCard.synonyms ?? [];
          const hasSyn = existingSyns.some(
            (s) => s.toLowerCase() === pendingExtraSynonym.toLowerCase()
          );
          if (!hasSyn) {
            cardToReview = {
              ...activeCard,
              synonyms: [...existingSyns, pendingExtraSynonym]
            };
          }
        }

        const updated = reviewCard(cardToReview, grade);
        if (onUpdateCard) {
          await onUpdateCard(updated);
        } else {
          await updateVocabularyCard(updated);
        }

        if (activeEntry?.isRetry) {
          setRetryQueue((prev) => prev.slice(1));
        } else if (practiceAllMode) {
          setPracticeQueueIds((prev) => prev.slice(1));
        }

        // If graded Again, re-queue at end of session 1 difficulty level easier
        if (grade === Rating.Again) {
          const currentNum: 1 | 2 | 3 =
            activeStage === 'classic' ? 1 : activeStage;
          const demotedStage: 1 | 2 | 3 =
            currentNum === 3 ? 2 : 1;
          setRetryQueue((prev) => [
            ...prev.filter((item) => item.cardId !== activeCard.id),
            { cardId: activeCard.id, forcedStage: demotedStage }
          ]);
        }

        setLastGraded(snapshot);
        setReviewedCount((n) => n + 1);
        resetCardInteraction();
      } finally {
        setSubmitting(false);
      }
    },
    [
      activeCard,
      activeEntry?.isRetry,
      activeStage,
      onUpdateCard,
      pendingExtraSynonym,
      practiceAllMode,
      practiceQueueIds,
      resetCardInteraction,
      retryQueue,
      submitting
    ]
  );

  const handleUndoLastGrade = useCallback(async (): Promise<void> => {
    if (!lastGraded || submitting) return;
    setSubmitting(true);
    try {
      const snapshot = lastGraded;
      if (onUpdateCard) {
        await onUpdateCard(snapshot.previousCard);
      } else {
        await updateVocabularyCard(snapshot.previousCard);
      }
      setPracticeAllMode(snapshot.practiceAllMode);
      setPracticeQueueIds(snapshot.practiceQueueIds);
      setRetryQueue(snapshot.retryQueue);
      setReviewedCount((n) => Math.max(0, n - 1));
      setLastGraded(null);
      resetCardInteraction();
    } finally {
      setSubmitting(false);
    }
  }, [lastGraded, onUpdateCard, resetCardInteraction, submitting]);

  const handleRevealDirect = useCallback((): void => {
    setOutcome({ kind: 'wrong' });
    setRecommendedGrade(Rating.Again);
    setRevealed(true);
  }, []);

  const handleMcqSelect = useCallback((option: McqOption): void => {
    if (option.isCorrect) {
      setOutcome({ kind: 'exact', submittedText: option.text });
      setRecommendedGrade(recommendTrainerGrade({ level: 1 }));
    } else {
      setOutcome({ kind: 'wrong', submittedText: option.text });
      setRecommendedGrade(Rating.Again);
    }
    setRevealed(true);
  }, []);

  const handleTypedComplete = useCallback(
    (level: 2 | 3, completion: TypedStageCompletion): void => {
      if (completion.acceptedAlternative) {
        setPendingExtraSynonym(completion.acceptedAlternative);
      }
      if (completion.result.verdict === 'exact') {
        setOutcome({ kind: 'exact', submittedText: completion.submittedText });
        setRecommendedGrade(
          recommendTrainerGrade({
            level,
            usedHint: completion.usedHint,
            responseTimeMs: completion.responseTimeMs
          })
        );
      } else if (completion.result.verdict === 'typo') {
        setOutcome({
          kind: 'typo',
          submittedText: completion.submittedText,
          typoDiff: completion.result.typoDiff
        });
        setRecommendedGrade(
          recommendTrainerGrade({
            level,
            hadTypo: true,
            usedHint: completion.usedHint,
            responseTimeMs: completion.responseTimeMs
          })
        );
      } else {
        setOutcome({ kind: 'wrong', submittedText: completion.submittedText });
        setRecommendedGrade(Rating.Again);
      }
      setRevealed(true);
    },
    []
  );

  useEffect(() => {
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

      if (
        (e.key === 'z' || e.key === 'Z') &&
        !e.altKey &&
        lastGraded &&
        !submitting
      ) {
        e.preventDefault();
        void handleUndoLastGrade();
        return;
      }

      if (!activeCard) return;

      if (!revealed && activeStage === 'classic' && e.code === 'Space') {
        e.preventDefault();
        setRevealed(true);
        return;
      }

      if (revealed) {
        if ((e.key === 'Enter' || e.code === 'Space') && recommendedGrade !== null) {
          e.preventDefault();
          void handleGrade(recommendedGrade);
          return;
        }
        if (e.key === '1') {
          e.preventDefault();
          void handleGrade(Rating.Again);
        } else if (e.key === '2') {
          e.preventDefault();
          void handleGrade(Rating.Hard);
        } else if (e.key === '3') {
          e.preventDefault();
          void handleGrade(Rating.Good);
        } else if (e.key === '4') {
          e.preventDefault();
          void handleGrade(Rating.Easy);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeCard, activeStage, handleGrade, handleUndoLastGrade, lastGraded, recommendedGrade, revealed, submitting]);

  const startPracticeAll = (): void => {
    setPracticeAllMode(true);
    setPracticeQueueIds(filteredCards.map((c) => c.id));
    setRetryQueue([]);
    resetCardInteraction();
  };

  if (cards.length === 0) {
    const steps = [t.quickStartStep1, t.quickStartStep2, t.quickStartStep3];
    return (
      <div
        className="rounded-2xl border p-5"
        style={{
          backgroundColor: 'var(--ytai-surface)',
          borderColor: 'var(--ytai-border)'
        }}
      >
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
            style={{
              backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.16)',
              color: 'var(--ytai-accent)'
            }}
          >
            <Subtitles className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2
              className="text-sm font-bold leading-snug"
              style={{ color: 'var(--ytai-text-primary)' }}
            >
              {t.emptyVocabTitle}
            </h2>
            <p
              className="text-[11px] leading-snug"
              style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
            >
              {t.emptyVocabDescPrefix} «{t.emptyVocabSaveBtn}» ({t.emptyVocabOrPress}{' '}
              <kbd className="font-mono font-semibold" style={{ color: 'var(--ytai-text-primary)' }}>
                S
              </kbd>
              ).
            </p>
          </div>
        </div>

        <ol
          className="mt-4 divide-y text-xs"
          style={{ borderColor: 'var(--ytai-border)' }}
        >
          {steps.map((stepText, idx) => (
            <li
              key={stepText}
              className="flex items-center gap-2.5 py-2 first:pt-1 last:pb-0"
              style={{ borderColor: 'var(--ytai-border)' }}
            >
              <span
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold"
                style={{
                  backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.18)',
                  color: 'var(--ytai-accent)'
                }}
              >
                {idx + 1}
              </span>
              <span style={{ color: 'var(--ytai-text-primary)' }}>{stepText}</span>
            </li>
          ))}
        </ol>

        {onOpenSettings && (
          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenSettings}
              style={{
                backgroundColor: 'var(--ytai-accent)',
                color: 'var(--ytai-accent-fg, #0f1117)'
              }}
              className="flex h-8 items-center justify-center rounded-xl px-3.5 text-xs font-semibold transition hover:opacity-90 cursor-pointer"
            >
              {t.quickStartSettingsBtn}
            </button>
          </div>
        )}
      </div>
    );
  }

  const activeLangSummary =
    effectiveLangFilter === 'mix' ? t.langFilterMix : formatShortLangCode(effectiveLangFilter);
  const modeShortLabel =
    trainerMode === 'auto'
      ? 'Auto'
      : trainerMode === 'level1'
        ? 'L1'
        : trainerMode === 'level2'
          ? 'L2'
          : trainerMode === 'level3'
            ? 'L3'
            : t.trainerClassicBadge;
  const activeFilterCount =
    (effectiveLangFilter !== 'mix' ? 1 : 0) +
    (trainerMode !== 'auto' ? 1 : 0) +
    (effectiveSourceFilter !== 'all' ? 1 : 0);

  const undoControl = lastGraded ? (
    <button
      type="button"
      disabled={submitting}
      onClick={() => void handleUndoLastGrade()}
      title={`${t.trainerUndoBtn} (Z)`}
      aria-label={t.trainerUndoBtn}
      style={{
        backgroundColor: 'var(--ytai-surface)',
        borderColor: 'var(--ytai-border)',
        color: 'var(--ytai-text-secondary)'
      }}
      className="ytai-smoked-panel flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition hover:text-[var(--ytai-text-primary)] disabled:opacity-45 cursor-pointer"
    >
      <Undo2 className="h-3 w-3 shrink-0" />
      <span>{t.trainerUndoBtn}</span>
    </button>
  ) : null;

  const filterPopoverControl = (
    <div ref={filtersRef} className="relative shrink-0">
      <button
        type="button"
        aria-expanded={filtersOpen}
        aria-haspopup="dialog"
        title={t.trainerFiltersBtn}
        onClick={() => {
          setHelpOpen(false);
          setFiltersOpen((prev) => !prev);
        }}
        style={
          filtersOpen || activeFilterCount > 0
            ? {
                backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.18)',
                borderColor: 'rgba(var(--ytai-accent-rgb), 0.42)',
                color: 'var(--ytai-accent)'
              }
            : {
                backgroundColor: 'var(--ytai-surface)',
                borderColor: 'var(--ytai-border)',
                color: 'var(--ytai-text-secondary)'
              }
        }
        className="flex h-7 items-center gap-1.5 rounded-lg border px-2 text-[11px] font-medium transition hover:opacity-90 cursor-pointer"
      >
        <SlidersHorizontal className="h-3 w-3 shrink-0" />
        <span className="max-w-[8.5rem] truncate">
          {activeLangSummary} · {modeShortLabel}
        </span>
        {activeFilterCount > 0 && (
          <span
            className="rounded-full px-1 font-mono text-[10px] font-bold leading-tight"
            style={{
              backgroundColor: 'var(--ytai-accent)',
              color: 'var(--ytai-accent-fg, #0f1117)'
            }}
          >
            {activeFilterCount}
          </span>
        )}
      </button>

      {filtersOpen && (
        <div
          className="absolute right-0 top-full z-20 mt-1.5 w-64 space-y-2.5 rounded-xl border p-3 shadow-2xl"
          style={{
            backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.96)',
            borderColor: 'var(--ytai-border)',
            backdropFilter: 'blur(var(--ytai-backdrop-blur, 12px))'
          }}
        >
          <div className="space-y-1">
            <label
              htmlFor={langSelectId}
              className="block text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
            >
              {t.trainerFiltersLangLabel}
            </label>
            <select
              id={langSelectId}
              aria-label={t.trainerFiltersLangLabel}
              value={effectiveLangFilter}
              onChange={(e) => handleLangChange(e.target.value)}
              style={{
                backgroundColor: 'var(--ytai-surface)',
                borderColor: 'var(--ytai-border)',
                color: 'var(--ytai-text-primary)'
              }}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer"
            >
              {langOptions.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label} ({opt.totalCount} · {opt.dueCount} {t.filterDue.toLowerCase()})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor={modeSelectId}
              className="block text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
            >
              {t.trainerFiltersModeLabel}
            </label>
            <select
              id={modeSelectId}
              aria-label={t.trainerFiltersModeLabel}
              value={trainerMode}
              onChange={(e) => {
                setTrainerMode(e.target.value as TrainerMode);
                resetCardInteraction();
              }}
              style={{
                backgroundColor: 'var(--ytai-surface)',
                borderColor: 'var(--ytai-border)',
                color: 'var(--ytai-text-primary)'
              }}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer"
            >
              <option value="auto">{t.trainerModeAuto}</option>
              <option value="level1">{t.trainerModeLevel1}</option>
              <option value="level2">{t.trainerModeLevel2}</option>
              <option value="level3">{t.trainerModeLevel3}</option>
              <option value="classic">{t.trainerModeClassic}</option>
            </select>
          </div>

          {sourceTabs.length > 2 && (
            <div className="space-y-1">
              <div
                className="text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
              >
                {t.trainerFiltersSourceLabel}
              </div>
              <SegmentedTabs
                items={sourceTabs}
                value={effectiveSourceFilter}
                ariaLabel={t.sourceFilterNavLabel}
                variant="compact"
                onChange={(nextSource) => {
                  setSourceFilter(nextSource);
                  setPracticeAllMode(false);
                  setPracticeQueueIds([]);
                  setRetryQueue([]);
                  resetCardInteraction();
                }}
                className="flex flex-wrap items-center gap-1 rounded-lg border p-1 text-[11px]"
                tabClassName="flex-1 rounded-md px-2 py-1 text-center"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );

  const helpPopoverControl = (
    <div ref={helpRef} className="relative shrink-0">
      <button
        type="button"
        aria-expanded={helpOpen}
        aria-haspopup="dialog"
        aria-label={t.trainerHelpTitle}
        title={t.trainerHelpTitle}
        onClick={() => {
          setFiltersOpen(false);
          setHelpOpen((prev) => !prev);
        }}
        style={
          helpOpen
            ? {
                backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.18)',
                borderColor: 'rgba(var(--ytai-accent-rgb), 0.42)',
                color: 'var(--ytai-accent)'
              }
            : {
                backgroundColor: 'var(--ytai-surface)',
                borderColor: 'var(--ytai-border)',
                color: 'var(--ytai-text-secondary)'
              }
        }
        className="flex h-7 w-7 items-center justify-center rounded-lg border transition hover:opacity-90 cursor-pointer"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {helpOpen && (
        <div
          role="dialog"
          aria-label={t.trainerHelpTitle}
          className="absolute right-0 top-full z-20 mt-1.5 w-64 space-y-2.5 rounded-xl border p-3 text-left shadow-2xl"
          style={{
            backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.96)',
            borderColor: 'var(--ytai-border)',
            backdropFilter: 'blur(var(--ytai-backdrop-blur, 12px))'
          }}
        >
          <div className="space-y-1.5">
            <div
              className="text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
            >
              {t.trainerHelpShortcutsHeading}
            </div>
            <div className="space-y-1 text-[11px]" style={{ color: 'var(--ytai-text-primary)' }}>
              <div className="flex items-center justify-between gap-2">
                <span>{t.trainerHelpShortcutReveal}</span>
                <kbd
                  className="rounded border px-1.5 py-0.5 font-mono text-[10px]"
                  style={{
                    backgroundColor: 'var(--ytai-control-bg)',
                    borderColor: 'var(--ytai-border)'
                  }}
                >
                  Space
                </kbd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>{t.trainerHelpShortcutRecommend}</span>
                <kbd
                  className="rounded border px-1.5 py-0.5 font-mono text-[10px]"
                  style={{
                    backgroundColor: 'var(--ytai-control-bg)',
                    borderColor: 'var(--ytai-border)'
                  }}
                >
                  Enter
                </kbd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>{t.trainerHelpShortcutRate}</span>
                <kbd
                  className="rounded border px-1.5 py-0.5 font-mono text-[10px]"
                  style={{
                    backgroundColor: 'var(--ytai-control-bg)',
                    borderColor: 'var(--ytai-border)'
                  }}
                >
                  1–4
                </kbd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>{t.trainerHelpShortcutUndo}</span>
                <kbd
                  className="rounded border px-1.5 py-0.5 font-mono text-[10px]"
                  style={{
                    backgroundColor: 'var(--ytai-control-bg)',
                    borderColor: 'var(--ytai-border)'
                  }}
                >
                  Z
                </kbd>
              </div>
            </div>
          </div>

          <div
            className="space-y-1 border-t pt-2"
            style={{ borderColor: 'var(--ytai-border)' }}
          >
            <div
              className="text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
            >
              {t.trainerHelpLevelsHeading}
            </div>
            <ul
              className="space-y-0.5 text-[11px] leading-snug"
              style={{ color: 'var(--ytai-text-secondary)' }}
            >
              <li>{t.trainerHelpLevel1Desc}</li>
              <li>{t.trainerHelpLevel2Desc}</li>
              <li>{t.trainerHelpLevel3Desc}</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );

  const activeLangOptionLabel =
    langOptions.find((opt) => opt.code === effectiveLangFilter)?.label ?? activeLangSummary;

  if (!activeCard) {
    if (filteredCards.length === 0) {
      return (
        <div className="space-y-2">
          <div className="flex items-center justify-end gap-1.5">
            {helpPopoverControl}
            {filterPopoverControl}
          </div>
          <div
            className="flex flex-col items-center justify-center rounded-2xl border p-7 text-center"
            style={{
              backgroundColor: 'var(--ytai-surface)',
              borderColor: 'var(--ytai-border)'
            }}
          >
            <Subtitles className="h-9 w-9" style={{ color: 'var(--ytai-text-secondary)' }} />
            <h2
              className="mt-3 text-base font-semibold"
              style={{ color: 'var(--ytai-text-primary)' }}
            >
              {t.emptyLangDeckTitle(activeLangOptionLabel)}
            </h2>
            <p
              className="mt-1 max-w-xs text-xs"
              style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
            >
              {t.emptyLangDeckDesc}
            </p>
            <button
              type="button"
              onClick={() => {
                setSourceFilter('all');
                handleLangChange('mix');
              }}
              style={{
                backgroundColor: 'var(--ytai-accent)',
                color: 'var(--ytai-accent-fg, #0f1117)'
              }}
              className="mt-4 flex h-8 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition hover:opacity-90 cursor-pointer"
            >
              <span>{t.switchToMixBtn}</span>
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-2.5">
        <div className="flex items-center justify-end gap-1.5">
          {undoControl}
          {helpPopoverControl}
          {filterPopoverControl}
        </div>
        <div
          className="ytai-smoked-panel flex flex-col items-center justify-center rounded-2xl border p-8 text-center"
          style={{
            backgroundColor: 'var(--ytai-surface)',
            borderColor: 'var(--ytai-border)'
          }}
        >
          <CheckCircle2 className="h-11 w-11" style={{ color: 'var(--ytai-trainer-correct)' }} />
          <h2 className="mt-3 text-lg font-semibold" style={{ color: 'var(--ytai-text-primary)' }}>
            {t.allCaughtUp}
          </h2>
          <p
            className="mt-1 text-xs"
            style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
          >
            {reviewedCount > 0 ? t.completedReviews(reviewedCount) : ''}
            {t.savedCardsCount(filteredCards.length)}
          </p>
          <button
            type="button"
            onClick={startPracticeAll}
            style={{
              backgroundColor: 'var(--ytai-accent)',
              color: 'var(--ytai-accent-fg, #0f1117)'
            }}
            className="mt-4 flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold shadow transition hover:opacity-90 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t.practiceAllAnyway}</span>
          </button>
        </div>
      </div>
    );
  }

  const remainingCount = new Set<string>([
    ...(practiceAllMode ? practiceQueueIds : dueCards.map((c) => c.id)),
    ...retryQueue.map((r) => r.cardId)
  ]).size;
  const sourceBadgeLabel = activeCard.sourceLabel || activeCard.source;
  const externalUrl = resolveCardSourceUrl(activeCard);
  const stageBadgeLabel =
    activeStage === 1
      ? t.trainerLevel1Badge
      : activeStage === 2
        ? t.trainerLevel2Badge
        : activeStage === 3
          ? t.trainerLevel3Badge
          : t.trainerClassicBadge;
  const isMixMode = effectiveLangFilter === 'mix';
  const cardLangBadge = formatShortLangCode(activeCard.sourceLang);
  const promptTranslation =
    activeCard.aiExplanation?.contextualTranslation || activeCard.translation;

  const stageAccentVar =
    activeStage === 1
      ? 'var(--ytai-vocab-lvl-1)'
      : activeStage === 2
        ? 'var(--ytai-vocab-lvl-2)'
        : activeStage === 3
          ? 'var(--ytai-vocab-lvl-3)'
          : 'var(--ytai-accent)';

  return (
    <div className="space-y-2.5">
      {/* Unified Compact Study Header + Undo + Help + Filters Popover */}
      <div
        className="flex items-center justify-between gap-2 text-xs"
        style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span
            className="rounded-full px-2 py-0.5 font-medium tabular-nums"
            style={{
              backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.18)',
              color: 'var(--ytai-accent)'
            }}
          >
            {practiceAllMode ? t.freePractice : t.dueQueue}: {remainingCount}
          </span>
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold"
            style={{
              backgroundColor: 'var(--ytai-control-bg)',
              borderColor: 'var(--ytai-border)',
              color: 'var(--ytai-text-primary)'
            }}
          >
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: stageAccentVar }}
            />
            {stageBadgeLabel}
          </span>
          <span
            className="rounded-full border px-2 py-0.5 text-[11px]"
            style={{
              backgroundColor: 'var(--ytai-control-bg)',
              borderColor: 'var(--ytai-border)',
              color: 'var(--ytai-text-secondary)'
            }}
          >
            {getLocalizedCardStateLabel(activeCard.fsrsState.state, effectiveUiLang)}
          </span>
          {practiceAllMode && (
            <button
              type="button"
              onClick={() => {
                setPracticeAllMode(false);
                setRetryQueue([]);
                resetCardInteraction();
              }}
              className="text-[11px] font-medium transition hover:opacity-80 cursor-pointer"
              style={{ color: 'var(--ytai-accent)' }}
            >
              {t.exitFreePractice}
            </button>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {undoControl}
          {helpPopoverControl}
          {filterPopoverControl}
        </div>
      </div>

      {/* Card Surface */}
      <div
        className="ytai-smoked-panel overflow-hidden rounded-2xl border transition-colors"
        style={{
          backgroundColor: 'var(--ytai-surface)',
          borderColor: 'var(--ytai-border)'
        }}
      >
        {activeCardMediaUrl && (
          <div className="relative h-32 w-full overflow-hidden bg-black">
            <img
              src={activeCardMediaUrl}
              alt={activeCard.videoTitle}
              className="h-full w-full object-cover opacity-90"
            />
            {isMixMode && (
              <span
                className="absolute left-2.5 top-2.5 rounded-lg border px-2 py-0.5 font-mono text-xs font-extrabold tracking-wider shadow"
                style={{
                  backgroundColor: 'var(--ytai-accent)',
                  borderColor: 'rgba(255,255,255,0.25)',
                  color: 'var(--ytai-accent-fg, #0f1117)'
                }}
              >
                {cardLangBadge}
              </span>
            )}
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/90 via-black/50 to-transparent px-3 py-2 text-[11px] text-white/90">
              <div className="flex items-center gap-1.5 truncate pr-2">
                <span
                  className="inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                  style={{
                    backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.24)',
                    borderColor: 'rgba(var(--ytai-accent-rgb), 0.45)',
                    color: 'var(--ytai-accent)'
                  }}
                >
                  {sourceBadgeLabel}
                </span>
                <span className="truncate">
                  {getPrimaryContext(activeCard)?.sourceTitle ||
                    activeCard.sourceTitle ||
                    activeCard.videoTitle}
                </span>
              </div>
              {externalUrl && (
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex shrink-0 items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 font-mono font-medium text-white hover:bg-white/25"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>
                    {formatTimestamp(
                      getPrimaryContext(activeCard)?.timestampSec ?? activeCard.timestampSec
                    )}
                  </span>
                </a>
              )}
            </div>
          </div>
        )}

        <div className="p-4">
          {!activeCardMediaUrl && (
            <div
              className="mb-2 flex items-center justify-between text-[11px]"
              style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
            >
              <div className="flex items-center gap-1.5 truncate pr-2">
                {isMixMode && (
                  <span
                    className="inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 font-mono text-[11px] font-extrabold tracking-wider"
                    style={{
                      backgroundColor: 'var(--ytai-accent)',
                      color: 'var(--ytai-accent-fg, #0f1117)'
                    }}
                  >
                    {cardLangBadge}
                  </span>
                )}
                <span
                  className="inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                  style={{
                    backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.18)',
                    borderColor: 'rgba(var(--ytai-accent-rgb), 0.4)',
                    color: 'var(--ytai-accent)'
                  }}
                >
                  {sourceBadgeLabel}
                </span>
                <span className="truncate">
                  {getPrimaryContext(activeCard)?.sourceTitle ||
                    activeCard.sourceTitle ||
                    activeCard.videoTitle}
                </span>
              </div>
              {externalUrl && (
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex shrink-0 items-center gap-1 font-mono transition hover:opacity-80"
                  style={{ color: 'var(--ytai-accent)' }}
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>
                    {formatTimestamp(
                      getPrimaryContext(activeCard)?.timestampSec ?? activeCard.timestampSec
                    )}
                  </span>
                </a>
              )}
            </div>
          )}

          {/* Target Translation Prompt (shown before reveal on Levels 1-3) */}
          {!revealed && activeStage !== 'classic' && promptTranslation && (
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div
                className="text-base font-bold"
                style={{ color: 'var(--ytai-accent)' }}
              >
                {promptTranslation}
              </div>
              {!isMixMode && (
                <span
                  className="shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold"
                  style={{
                    backgroundColor: 'var(--ytai-control-bg)',
                    borderColor: 'var(--ytai-border)',
                    color: 'var(--ytai-text-secondary)'
                  }}
                >
                  {cardLangBadge}
                </span>
              )}
            </div>
          )}

          {/* Cloze Sentence */}
          <div
            className="rounded-xl border p-3 text-sm leading-relaxed"
            style={{
              backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.65)',
              borderColor: 'var(--ytai-border)',
              color: 'var(--ytai-text-primary)'
            }}
          >
            <ClozeSentence
              sentence={getPrimaryContext(activeCard)?.sentence ?? activeCard.contextSentence}
              targetWord={activeCard.word}
              revealed={revealed}
              emptySentenceText={t.noContextSentence}
            />
          </div>

          {/* Active Stage Controls */}
          {!revealed ? (
            activeStage === 1 ? (
              <Level1McqStage
                card={activeCard}
                allCards={cards}
                roundSeed={roundSeed}
                disabled={submitting}
                onSelect={handleMcqSelect}
              />
            ) : activeStage === 2 ? (
              <Level2PartialStage
                card={activeCard}
                sameLangCards={cards}
                roundSeed={roundSeed}
                uiLanguage={effectiveUiLang}
                onComplete={(c) => handleTypedComplete(2, c)}
                onReveal={handleRevealDirect}
              />
            ) : activeStage === 3 ? (
              <Level3RecallStage
                card={activeCard}
                sameLangCards={cards}
                roundSeed={roundSeed}
                uiLanguage={effectiveUiLang}
                onComplete={(c) => handleTypedComplete(3, c)}
                onReveal={handleRevealDirect}
              />
            ) : (
              <button
                type="button"
                onClick={() => setRevealed(true)}
                style={{
                  backgroundColor: 'var(--ytai-accent)',
                  color: 'var(--ytai-accent-fg, #0f1117)'
                }}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow transition hover:opacity-90 cursor-pointer"
              >
                <Eye className="h-4 w-4" />
                <span>{t.showAnswerSpace}</span>
              </button>
            )
          ) : (
            <AnswerRevealPanel
              card={activeCard}
              gradePreviews={gradePreviews}
              recommendedGrade={recommendedGrade}
              outcome={outcome}
              submitting={submitting}
              uiLanguage={effectiveUiLang}
              onGrade={(grade) => void handleGrade(grade)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
