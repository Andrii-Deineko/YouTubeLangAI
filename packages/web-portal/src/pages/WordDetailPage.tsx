import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Volume2 } from 'lucide-react';
import {
  getTierCapabilities,
  type CardEncounter,
  type LexiconEntry,
  type LexiconExample,
  type ProAiExampleItem,
  type VocabularyCard,
  type WordPagePayload
} from '@langai/contracts';
import { PortalApiError, portalApi } from '../api/portalApi';
import { usePortal } from '../context/PortalContext';
import { t } from '../i18n/portalTranslations';
import {
  formatFormsLine,
  formatSourceAttribution,
  formatTimestampMMSS,
  splitSentenceWithHighlight
} from '../utils/formatters';

function buildFallbackEncounters(card: VocabularyCard | null): CardEncounter[] {
  if (!card) {
    return [];
  }
  if (card.encounters && card.encounters.length > 0) {
    return card.encounters;
  }
  if (!card.contextSentence) {
    return [];
  }
  return [
    {
      id: `${card.id}-primary`,
      surfaceWord: card.word,
      contextSentence: card.contextSentence,
      contextTranslation: card.contextTranslation,
      videoId: card.videoId,
      videoTitle: card.videoTitle,
      timestampSec: card.timestampSec,
      source: card.source,
      sourceLabel: card.sourceLabel,
      sourceUrl: card.sourceUrl,
      createdAt: card.createdAt
    }
  ];
}

function mergeAcademicExamples(
  lexicon: LexiconEntry | null,
  korpExamples: LexiconExample[]
): LexiconExample[] {
  const combined: LexiconExample[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: LexiconExample): void => {
    const key = item.sourceText.trim().toLocaleLowerCase();
    if (!key || seen.has(key)) {
      return;
    }
    seen.add(key);
    combined.push(item);
  };

  if (lexicon) {
    for (const ex of lexicon.examples) {
      pushUnique(ex);
    }
  }
  for (const ex of korpExamples) {
    pushUnique(ex);
  }
  return combined;
}

export function WordDetailPage() {
  const { cardId, lang: routeLang, lemma: routeLemma } = useParams<{
    cardId?: string;
    lang?: string;
    lemma?: string;
  }>();
  const { lang: uiLang, user } = usePortal();

  const [payload, setPayload] = useState<WordPagePayload | null>(null);
  const [aiExamples, setAiExamples] = useState<ProAiExampleItem[]>([]);
  const [aiQuotaRemaining, setAiQuotaRemaining] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const loadWordData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAiError(null);

    try {
      if (cardId) {
        const data = await portalApi.getWordPage(cardId);
        setPayload(data);
        setAiExamples(data.aiExamples ?? []);
        setAiQuotaRemaining(data.aiQuotaRemaining);
      } else if (routeLang && routeLemma) {
        const entry = await portalApi.getLexiconEntry(routeLang, routeLemma);
        const canGen = user ? getTierCapabilities(user.role).proAiExamples : false;
        const remaining = user
          ? Math.max(0, user.aiMonthlyQuota - user.aiMonthlyUsed)
          : undefined;
        setPayload({
          card: null,
          lexicon: entry,
          korpExamples: [],
          aiExamples: [],
          canGenerateAiExamples: canGen,
          aiQuotaRemaining: remaining
        });
        setAiExamples([]);
        setAiQuotaRemaining(remaining);
      } else {
        setPayload(null);
      }
    } catch (err) {
      if (err instanceof PortalApiError && err.status === 404) {
        setPayload(null);
        setError(t(uiLang, 'wordNotFound'));
      } else {
        setError(err instanceof Error ? err.message : t(uiLang, 'errorGeneric'));
      }
    } finally {
      setLoading(false);
    }
  }, [cardId, routeLang, routeLemma, uiLang, user]);

  useEffect(() => {
    void loadWordData();
  }, [loadWordData]);

  const card = payload?.card ?? null;
  const lexicon = payload?.lexicon ?? null;

  const headword = lexicon?.lemma || card?.lemma || card?.word || routeLemma || '';
  const partOfSpeech = lexicon?.partOfSpeech || card?.partOfSpeech || card?.aiExplanation?.partOfSpeech;
  const sourceLang = lexicon?.lang || card?.sourceLang || routeLang || 'en';
  const formsLine = useMemo(() => (lexicon ? formatFormsLine(lexicon) : ''), [lexicon]);

  const synonyms = useMemo(() => {
    const merged = new Set<string>();
    if (lexicon?.synonyms) {
      for (const s of lexicon.synonyms) {
        if (s.trim()) merged.add(s.trim());
      }
    }
    if (card?.synonyms) {
      for (const s of card.synonyms) {
        if (s.trim()) merged.add(s.trim());
      }
    }
    if (card?.aiExplanation?.synonyms) {
      for (const s of card.aiExplanation.synonyms) {
        if (s.trim()) merged.add(s.trim());
      }
    }
    return Array.from(merged);
  }, [lexicon, card]);

  const academicExamples = useMemo(
    () => mergeAcademicExamples(lexicon, payload?.korpExamples ?? []),
    [lexicon, payload?.korpExamples]
  );

  const encounters = useMemo(() => buildFallbackEncounters(card), [card]);

  const handlePlayAudio = (): void => {
    if (lexicon?.audioUrl) {
      const audio = new Audio(lexicon.audioUrl);
      audio.play().catch(() => {
        speakFallback(headword, sourceLang);
      });
      return;
    }
    speakFallback(headword, sourceLang);
  };

  const handleGenerateAiExamples = async (): Promise<void> => {
    if (!headword) {
      return;
    }
    setGeneratingAi(true);
    setAiError(null);
    try {
      const result = await portalApi.requestProAiExamples({
        cardId: card?.id,
        lang: sourceLang,
        lemma: headword,
        nativeLang: card?.nativeLang || uiLang,
        partOfSpeech
      });
      setAiExamples(result.examples);
      if (result.aiQuotaRemaining !== undefined) {
        setAiQuotaRemaining(result.aiQuotaRemaining);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : t(uiLang, 'errorGeneric'));
    } finally {
      setGeneratingAi(false);
    }
  };

  if (loading) {
    return (
      <div className="py-10 text-[14px] text-[var(--portal-text-secondary)]">
        {t(uiLang, 'loading')}
      </div>
    );
  }

  if (error || !payload || (!card && !lexicon)) {
    return (
      <div className="space-y-4">
        <Link
          to="/words"
          className="inline-flex items-center gap-1.5 text-[13px] text-[var(--portal-text-secondary)] hover:text-[var(--portal-accent)]"
        >
          <ArrowLeft size={14} strokeWidth={1.75} />
          <span>{t(uiLang, 'backToWords')}</span>
        </Link>
        <p className="text-[14px] text-[var(--portal-danger)]">
          {error || t(uiLang, 'wordNotFound')}
        </p>
      </div>
    );
  }

  return (
    <article>
      <div className="mb-5">
        <Link
          to="/words"
          className="inline-flex items-center gap-1.5 text-[12px] uppercase tracking-[0.08em] text-[var(--portal-text-secondary)] hover:text-[var(--portal-accent)]"
        >
          <ArrowLeft size={13} strokeWidth={1.75} />
          <span>{t(uiLang, 'backToWords')}</span>
        </Link>
      </div>

      {/* 1. Headword, part of speech, audio, IPA, grammatical forms */}
      <header className="pb-6 portal-rule">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
          <h1 className="portal-lemma-heading">{headword}</h1>
          {partOfSpeech && (
            <span className="italic font-serif text-[17px] text-[var(--portal-text-secondary)]">
              {partOfSpeech}
            </span>
          )}
          <button
            type="button"
            onClick={handlePlayAudio}
            aria-label={t(uiLang, 'playAudio')}
            title={t(uiLang, 'playAudio')}
            className="portal-btn px-2 py-1 ml-1"
          >
            <Volume2 size={15} strokeWidth={1.75} />
          </button>
          {lexicon?.ipa && (
            <span className="font-mono text-[14px] text-[var(--portal-text-secondary)]">
              [{lexicon.ipa.replace(/^\[|\]$/g, '')}]
            </span>
          )}
        </div>

        {formsLine && (
          <p className="mt-3 text-[14px] text-[var(--portal-text-secondary)]">{formsLine}</p>
        )}
      </header>

      {/* 2. User translation + numbered academic senses + synonyms */}
      <section className="py-6 portal-rule space-y-4">
        <h2 className="portal-section-label">{t(uiLang, 'sectionTranslationAndSenses')}</h2>

        {card?.translation && (
          <div>
            <div className="text-[11px] uppercase tracking-[0.08em] text-[var(--portal-text-secondary)]">
              {t(uiLang, 'userTranslationLabel')}
            </div>
            <p className="mt-1 text-[17px] font-medium text-[var(--portal-text)]">
              {card.translation}
              {card.acceptedTranslations && card.acceptedTranslations.length > 0 && (
                <span className="text-[14px] font-normal text-[var(--portal-text-secondary)]">
                  {' '}
                  · {card.acceptedTranslations.join(' · ')}
                </span>
              )}
            </p>
          </div>
        )}

        {lexicon && lexicon.senses.length > 0 && (
          <ol className="list-none p-0 m-0 space-y-3">
            {lexicon.senses.map((sense, index) => (
              <li key={`${sense.definition}-${index}`} className="flex gap-3 text-[15px]">
                <span className="font-mono text-[13px] text-[var(--portal-text-secondary)] pt-0.5 shrink-0">
                  {index + 1}.
                </span>
                <div className="space-y-1">
                  <div className="text-[var(--portal-text)]">{sense.definition}</div>
                  {sense.translations.length > 0 && (
                    <div className="text-[13px] text-[var(--portal-text-secondary)]">
                      {sense.translations.join(' · ')}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}

        {synonyms.length > 0 && (
          <div className="pt-2 text-[14px]">
            <span className="portal-section-label mr-2">{t(uiLang, 'synonymsLabel')}:</span>
            <span className="text-[var(--portal-text)]">{synonyms.join(' · ')}</span>
          </div>
        )}
      </section>

      {/* 3. Academic examples & idioms (no AI) */}
      <section className="py-6 portal-rule space-y-5">
        <h2 className="portal-section-label">{t(uiLang, 'sectionAcademicExamples')}</h2>

        {academicExamples.length === 0 && (!lexicon || lexicon.idioms.length === 0) ? (
          <p className="text-[14px] text-[var(--portal-text-secondary)]">
            {t(uiLang, 'noAcademicExamples')}
          </p>
        ) : (
          <div className="space-y-5">
            {academicExamples.length > 0 && (
              <div className="space-y-4">
                {academicExamples.map((example, idx) => (
                  <blockquote
                    key={example.id ?? `${example.source}-${idx}`}
                    className="m-0 portal-example-bar space-y-1"
                  >
                    <p className="m-0 text-[15px] text-[var(--portal-text)]">
                      {example.sourceText}
                    </p>
                    {example.translationText && (
                      <p className="m-0 text-[14px] text-[var(--portal-text-secondary)]">
                        {example.translationText}
                      </p>
                    )}
                    <footer className="text-[11px] uppercase tracking-[0.08em] text-[var(--portal-text-secondary)]">
                      {formatSourceAttribution(example.source, example.corpus)}
                    </footer>
                  </blockquote>
                ))}
              </div>
            )}

            {lexicon && lexicon.idioms.length > 0 && (
              <div className="pt-2 space-y-3">
                <div className="portal-section-label">{t(uiLang, 'idiomsLabel')}</div>
                {lexicon.idioms.map((idiom, idx) => (
                  <div
                    key={`${idiom.expression}-${idx}`}
                    className="portal-example-bar space-y-0.5"
                  >
                    <div className="font-serif text-[16px] text-[var(--portal-text)]">
                      {idiom.expression}
                    </div>
                    {idiom.translation && (
                      <div className="text-[14px] text-[var(--portal-text-secondary)]">
                        {idiom.translation}
                      </div>
                    )}
                    {idiom.explanation && (
                      <div className="text-[13px] text-[var(--portal-text-secondary)]">
                        {idiom.explanation}
                      </div>
                    )}
                    <div className="text-[11px] uppercase tracking-[0.08em] text-[var(--portal-text-secondary)]">
                      {formatSourceAttribution(idiom.source)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 4. Recorded video encounters */}
      <section className="py-6 portal-rule space-y-4">
        <h2 className="portal-section-label">{t(uiLang, 'sectionEncounters')}</h2>

        {encounters.length === 0 ? (
          <p className="text-[14px] text-[var(--portal-text-secondary)]">
            {t(uiLang, 'noEncounters')}
          </p>
        ) : (
          <div className="divide-y divide-[var(--portal-border)]">
            {encounters.map((enc) => {
              const segments = splitSentenceWithHighlight(enc.contextSentence, enc.surfaceWord);
              const ts = formatTimestampMMSS(enc.timestampSec);

              return (
                <div key={enc.id} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-[12px]">
                    <span className="uppercase tracking-[0.08em] font-semibold text-[var(--portal-text-secondary)]">
                      {enc.sourceLabel || enc.source}
                    </span>
                    <span className="text-[var(--portal-text-secondary)]">·</span>
                    <span className="text-[var(--portal-text)] font-medium">{enc.videoTitle}</span>
                    {enc.sourceUrl ? (
                      <a
                        href={enc.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[12px] text-[var(--portal-accent)]"
                      >
                        {ts}
                      </a>
                    ) : (
                      <span className="font-mono text-[12px] text-[var(--portal-text-secondary)]">
                        {ts}
                      </span>
                    )}
                  </div>

                  <p className="m-0 text-[15px] text-[var(--portal-text)]">
                    {segments.map((seg, idx) =>
                      seg.highlight ? (
                        <span key={idx} className="portal-surface-highlight">
                          {seg.text}
                        </span>
                      ) : (
                        <span key={idx}>{seg.text}</span>
                      )
                    )}
                  </p>

                  {enc.contextTranslation && (
                    <p className="m-0 text-[14px] text-[var(--portal-text-secondary)]">
                      {enc.contextTranslation}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. Alternative AI sentences */}
      <section className="pt-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="portal-section-label m-0">{t(uiLang, 'sectionAiExamples')}</h2>

          {payload.canGenerateAiExamples && (
            <div className="flex items-center gap-3">
              {aiQuotaRemaining !== undefined && (
                <span className="font-mono text-[11px] text-[var(--portal-text-secondary)]">
                  {t(uiLang, 'aiQuotaRemainingLabel')}: {aiQuotaRemaining}
                </span>
              )}
              <button
                type="button"
                disabled={generatingAi}
                onClick={() => void handleGenerateAiExamples()}
                className="portal-btn"
              >
                {generatingAi
                  ? t(uiLang, 'generatingAiExamples')
                  : t(uiLang, 'generateAiExamples')}
              </button>
            </div>
          )}
        </div>

        {!payload.canGenerateAiExamples ? (
          <p className="m-0 text-[13px] text-[var(--portal-text-secondary)]">
            {t(uiLang, 'aiExamplesProHint')}
          </p>
        ) : (
          <div className="space-y-4">
            {aiError && (
              <p className="m-0 text-[13px] text-[var(--portal-danger)]">{aiError}</p>
            )}

            {aiExamples.length === 0 ? (
              <p className="m-0 text-[14px] text-[var(--portal-text-secondary)]">
                {t(uiLang, 'noAiExamplesYet')}
              </p>
            ) : (
              <div className="space-y-4">
                {aiExamples.map((item, idx) => (
                  <div
                    key={`${item.level}-${idx}`}
                    className="portal-example-bar space-y-1"
                  >
                    <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--portal-text-secondary)]">
                      {item.level}
                    </div>
                    <p className="m-0 text-[15px] text-[var(--portal-text)]">{item.source}</p>
                    <p className="m-0 text-[14px] text-[var(--portal-text-secondary)]">
                      {item.translation}
                    </p>
                    {item.note && (
                      <p className="m-0 text-[12px] italic text-[var(--portal-text-secondary)]">
                        {item.note}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </article>
  );
}

function speakFallback(text: string, langCode: string): void {
  if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = langCode;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis errors in unsupported environments
  }
}
