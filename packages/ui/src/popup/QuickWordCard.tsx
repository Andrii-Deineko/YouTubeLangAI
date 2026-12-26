import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { ArrowRight, Loader2, Volume2, X } from 'lucide-react';
import {
  getMasteryLevel,
  getMasteryStage,
  type LexiconEntry,
  type MasteryStage,
  type UiLanguage,
  type VocabularyCard
} from '@langai/contracts';
import { formatShortLangCode } from '@langai/subtitle-kit';
import { usePlatformServices } from '../context/PlatformServicesContext';
import { getUiStrings } from '../i18n/translations';
import { speakText } from '../utils/tts';

export interface QuickWordCardProps {
  card: VocabularyCard;
  uiLanguage: UiLanguage;
  portalUrl?: string;
  isSignedIn?: boolean;
  onClose: () => void;
}

function isLocalPortalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  } catch {
    return true;
  }
}

function formatNextReview(dueIso: string, uiLanguage: UiLanguage): string {
  const dueMs = new Date(dueIso).getTime();
  if (!Number.isFinite(dueMs)) return '—';
  const diffMs = dueMs - Date.now();
  if (diffMs <= 0) {
    return uiLanguage === 'uk' ? 'зараз' : 'now';
  }
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  if (diffHours < 24) {
    return uiLanguage === 'uk' ? `${Math.max(1, diffHours)}год` : `${Math.max(1, diffHours)}h`;
  }
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
  return uiLanguage === 'uk' ? `${diffDays}д` : `${diffDays}d`;
}

function getLocalizedMasteryStage(stage: MasteryStage, uiLanguage: UiLanguage): string {
  const t = getUiStrings(uiLanguage);
  switch (stage) {
    case 'new':
      return t.masteryNew;
    case 'learning':
      return t.masteryLearning;
    case 'familiar':
      return t.masteryFamiliar;
    case 'mastered':
      return t.masteryMastered;
  }
}

export function QuickWordCard({
  card,
  uiLanguage,
  portalUrl,
  isSignedIn = false,
  onClose
}: QuickWordCardProps): ReactElement {
  const platformServices = usePlatformServices();
  const t = getUiStrings(uiLanguage);
  const [lexicon, setLexicon] = useState<LexiconEntry | null>(null);
  const [loadingLexicon, setLoadingLexicon] = useState(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const displayLemma = card.lemma || card.word;

  useEffect(() => {
    let cancelled = false;
    setLoadingLexicon(true);
    setLexicon(null);

    void platformServices
      .fetchLexiconEntry({ lang: card.sourceLang, lemma: displayLemma })
      .then((entry) => {
        if (!cancelled) {
          setLexicon(entry);
          setLoadingLexicon(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLexicon(null);
          setLoadingLexicon(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [card.sourceLang, displayLemma, platformServices]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [onClose]);

  const handlePlayAudio = (): void => {
    const audioUrl = lexicon?.audioUrl?.trim();
    if (audioUrl) {
      try {
        if (audioRef.current) {
          audioRef.current.pause();
        }
        const audio = new Audio(audioUrl);
        audioRef.current = audio;
        void audio.play().catch(() => {
          speakText(displayLemma, card.sourceLang);
        });
        return;
      } catch {
        // Fallback to Web Speech API
      }
    }
    speakText(displayLemma, card.sourceLang);
  };

  const masteryLevel = getMasteryLevel(card.fsrsState);
  const masteryStage = getMasteryStage(card.fsrsState);
  const masteryStageLabel = getLocalizedMasteryStage(masteryStage, uiLanguage);
  const nextReviewLabel = formatNextReview(card.fsrsState.due, uiLanguage);

  const partOfSpeech =
    lexicon?.partOfSpeech || card.partOfSpeech || card.aiExplanation?.partOfSpeech || '';

  const primaryTranslation = card.aiExplanation?.contextualTranslation || card.translation;

  const extraTranslations = useMemo(() => {
    const seen = new Set<string>([primaryTranslation.trim().toLowerCase()]);
    const result: string[] = [];
    for (const item of card.acceptedTranslations ?? []) {
      const cleaned = item.trim();
      const key = cleaned.toLowerCase();
      if (cleaned && !seen.has(key)) {
        seen.add(key);
        result.push(cleaned);
      }
    }
    return result;
  }, [primaryTranslation, card.acceptedTranslations]);

  const combinedSynonyms = useMemo(() => {
    const seen = new Set<string>();
    const result: string[] = [];
    const merged = [...(card.synonyms ?? []), ...(lexicon?.synonyms ?? [])];
    for (const syn of merged) {
      const cleaned = syn.trim();
      const key = cleaned.toLowerCase();
      if (cleaned && !seen.has(key)) {
        seen.add(key);
        result.push(cleaned);
      }
    }
    return result.slice(0, 8);
  }, [card.synonyms, lexicon?.synonyms]);

  const formsLine = useMemo(() => {
    if (!lexicon?.forms || lexicon.forms.length === 0) return '';
    const uniqueForms: string[] = [];
    const seen = new Set<string>();
    for (const f of lexicon.forms) {
      const text = f.form.trim();
      const key = text.toLowerCase();
      if (text && !seen.has(key)) {
        seen.add(key);
        uniqueForms.push(text);
      }
    }
    const joined = uniqueForms.slice(0, 5).join(', ');
    if (lexicon.gender && joined) {
      return `${lexicon.gender} · ${joined}`;
    }
    return joined;
  }, [lexicon?.forms, lexicon?.gender]);

  const cleanPortalUrl = (portalUrl ?? '').trim().replace(/\/+$/, '');
  const showPortalLink = Boolean(
    cleanPortalUrl && (isSignedIn || !isLocalPortalUrl(cleanPortalUrl))
  );
  const fullLexiconHref = showPortalLink
    ? `${cleanPortalUrl}/words/${encodeURIComponent(card.id)}`
    : '';

  const stabilityDisplay = Number.isFinite(card.fsrsState.stability)
    ? `${card.fsrsState.stability.toFixed(1)}${t.daysShort}`
    : `0.0${t.daysShort}`;
  const difficultyDisplay = Number.isFinite(card.fsrsState.difficulty)
    ? card.fsrsState.difficulty.toFixed(1)
    : '0.0';

  return (
    <div
      role="region"
      aria-label={t.quickCardTitle}
      style={{
        backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.56)',
        borderColor: 'var(--ytai-border)',
        color: 'var(--ytai-text-primary)'
      }}
      className="flex flex-col overflow-hidden rounded-xl border"
    >
      {/* Top Bar: LANG · POS | LVL 1..4 · STAGE · NEXT REVIEW + Close */}
      <div
        className="flex items-center justify-between gap-2 border-b px-3 py-1.5"
        style={{
          backgroundColor: 'var(--ytai-surface)',
          borderColor: 'var(--ytai-border)'
        }}
      >
        <div
          className="flex min-w-0 items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
        >
          <span style={{ color: 'var(--ytai-accent)' }}>
            {formatShortLangCode(card.sourceLang)}
          </span>
          {partOfSpeech && (
            <>
              <span>·</span>
              <span className="truncate">{partOfSpeech}</span>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div
            className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-wide"
            style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
          >
            <span style={{ color: 'var(--ytai-accent)' }} className="font-bold">
              {t.masteryLevel} {masteryLevel}
            </span>
            <span>·</span>
            <span>{masteryStageLabel}</span>
            <span>·</span>
            <span title={t.nextReview}>{nextReviewLabel}</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            title={t.closeEsc}
            aria-label={t.closeEsc}
            style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
            className="ytai-ghost-btn flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="space-y-2.5 px-3 py-3">
        {/* Lemma + Audio Button */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3
              className="break-words text-base font-bold leading-tight tracking-tight"
              style={{ color: 'var(--ytai-text-primary)' }}
            >
              {displayLemma}
            </h3>
            {card.word && card.word.toLowerCase() !== displayLemma.toLowerCase() && (
              <div
                className="mt-0.5 text-[11px]"
                style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
              >
                {card.word}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handlePlayAudio}
            title={t.pronunciation}
            aria-label={t.pronunciation}
            style={{
              backgroundColor: 'var(--ytai-surface)',
              borderColor: 'var(--ytai-border)',
              color: 'var(--ytai-accent)'
            }}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition hover:opacity-85 cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* [IPA] + Compact Forms Line */}
        {loadingLexicon ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-1.5 text-[11px]"
            style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
          >
            <Loader2 className="h-3 w-3 animate-spin" />
            <span>{t.loadingLexicon}</span>
          </div>
        ) : lexicon?.ipa || formsLine ? (
          <div
            className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-mono text-[11px]"
            style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
          >
            {lexicon?.ipa && (
              <span style={{ color: 'var(--ytai-text-primary)' }}>
                [{lexicon.ipa.replace(/^\[|\]$/g, '')}]
              </span>
            )}
            {formsLine && (
              <span>
                <span className="sr-only">{t.wordForms}: </span>
                {formsLine}
              </span>
            )}
          </div>
        ) : (
          <div
            className="text-[10px]"
            style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
          >
            {t.noAcademicEntry}
          </div>
        )}

        {/* Primary Translation + Accepted Translations */}
        <div
          className="border-l-2 pl-2.5"
          style={{ borderColor: 'var(--ytai-accent)' }}
        >
          <div
            className="text-sm font-semibold leading-snug"
            style={{ color: 'var(--ytai-accent)' }}
          >
            {primaryTranslation}
          </div>
          {extraTranslations.length > 0 && (
            <div
              className="mt-0.5 text-[11px] leading-snug"
              style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
            >
              {extraTranslations.join(' · ')}
            </div>
          )}
        </div>

        {/* Synonyms separated by · */}
        {combinedSynonyms.length > 0 && (
          <div className="text-[11px] leading-relaxed">
            <span
              className="mr-1.5 font-mono text-[10px] uppercase tracking-wider"
              style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
            >
              {t.synonymsLabel}:
            </span>
            <span style={{ color: 'var(--ytai-text-primary)' }}>
              {combinedSynonyms.join(' · ')}
            </span>
          </div>
        )}

        {/* Compact Memory Metrics Line */}
        <div
          className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t pt-2 font-mono text-[10px]"
          style={{
            borderColor: 'var(--ytai-border)',
            color: 'var(--ytai-text-muted, var(--ytai-text-secondary))'
          }}
        >
          <span className="font-semibold uppercase">{t.fsrsMetrics}</span>
          <span>·</span>
          <span>
            {t.reviewsMetricLabel} {card.fsrsState.reps}
          </span>
          <span>·</span>
          <span>
            {t.retentionMetricLabel} {stabilityDisplay}
          </span>
          <span>·</span>
          <span>
            {t.difficultyMetricLabel} {difficultyDisplay}
          </span>
        </div>
      </div>

      {/* Footer Link to Full Lexicon Entry (hidden for guest localhost defaults) */}
      {showPortalLink && (
        <div
          className="border-t px-3 py-2"
          style={{
            backgroundColor: 'var(--ytai-surface)',
            borderColor: 'var(--ytai-border)'
          }}
        >
          <a
            href={fullLexiconHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              if (
                e.button === 0 &&
                !e.metaKey &&
                !e.ctrlKey &&
                !e.shiftKey &&
                !e.altKey
              ) {
                e.preventDefault();
                void platformServices.openExternalUrl(fullLexiconHref);
              }
            }}
            style={{ color: 'var(--ytai-accent)' }}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold transition hover:opacity-85"
          >
            <span>{t.openFullLexicon}</span>
            <ArrowRight className="h-3 w-3" />
          </a>
        </div>
      )}
    </div>
  );
}
