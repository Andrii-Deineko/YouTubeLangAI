import { useMemo, useState, type ReactElement } from 'react';
import {
  BookOpen,
  ExternalLink,
  Search,
  Trash2
} from 'lucide-react';
import type {
  UserSettings,
  VocabularyCard
} from '@langai/contracts';
import { State, getCardStateLabel } from '@langai/storage';
import { formatShortLangCode } from '@langai/subtitle-kit';
import { getUiStrings } from '../i18n/translations';
import { resolveCardSourceUrl } from '../utils/export';
import { CardThumbnail } from './CardThumbnail';
import { MarqueeText } from './MarqueeText';
import { QuickWordCard } from './QuickWordCard';
import {
  buildDynamicLanguageOptions,
  filterCardsByLanguage
} from './trainer/languageFilter';

type VocabFilter = 'all' | 'due' | 'new' | 'learning' | 'review';

export interface VocabularyListProps {
  cards: VocabularyCard[];
  settings: UserSettings;
  onDeleteCard: (cardId: string) => Promise<void>;
}

export function VocabularyList({
  cards,
  settings,
  onDeleteCard
}: VocabularyListProps): ReactElement {
  const t = getUiStrings(settings.uiLanguage);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<VocabFilter>('all');
  const [langFilter, setLangFilter] = useState<string>('mix');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

  const selectedCard = useMemo(
    () => (selectedCardId ? (cards.find((c) => c.id === selectedCardId) ?? null) : null),
    [cards, selectedCardId]
  );

  const langOptions = useMemo(
    () =>
      buildDynamicLanguageOptions(
        cards,
        settings.learningLangs?.length ? settings.learningLangs : ['en', 'sv'],
        t.langFilterAll
      ),
    [cards, settings.learningLangs, t.langFilterAll]
  );

  const langFilteredCards = useMemo(
    () => filterCardsByLanguage(cards, langFilter),
    [cards, langFilter]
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

  const filteredCards = useMemo(() => {
    const nowMs = Date.now();
    const q = query.trim().toLowerCase();

    return langFilteredCards.filter((card) => {
      if (sourceFilter !== 'all' && (card.source || 'other') !== sourceFilter) {
        return false;
      }

      if (filter === 'due' && new Date(card.fsrsState.due).getTime() > nowMs) {
        return false;
      }
      if (filter === 'new' && card.fsrsState.state !== State.New) {
        return false;
      }
      if (
        filter === 'learning' &&
        card.fsrsState.state !== State.Learning &&
        card.fsrsState.state !== State.Relearning
      ) {
        return false;
      }
      if (filter === 'review' && card.fsrsState.state !== State.Review) {
        return false;
      }

      if (!q) return true;
      return (
        card.word.toLowerCase().includes(q) ||
        card.lemma.toLowerCase().includes(q) ||
        card.translation.toLowerCase().includes(q) ||
        card.contextSentence.toLowerCase().includes(q) ||
        card.videoTitle.toLowerCase().includes(q) ||
        (card.sourceTitle?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [langFilteredCards, filter, sourceFilter, query]);

  const filterLabels: Record<VocabFilter, string> = {
    all: t.filterAll,
    due: t.filterDue,
    new: t.filterNew,
    learning: t.filterLearning,
    review: t.filterReview
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
      {/* Compact Single-Row Search & Filters Toolbar */}
      <div className="shrink-0 space-y-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="relative min-w-[110px] flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
              style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              style={{
                backgroundColor: 'var(--ytai-surface)',
                borderColor: 'var(--ytai-border)'
              }}
              className="ytai-input w-full rounded-lg border py-1.5 pl-7 pr-2 text-xs"
            />
          </div>

          <select
            value={langFilter}
            onChange={(e) => setLangFilter(e.target.value)}
            aria-label={t.langFilterAll}
            style={{
              backgroundColor: 'var(--ytai-surface)',
              borderColor: 'var(--ytai-border)',
              color: 'var(--ytai-text-primary)'
            }}
            className="shrink-0 rounded-lg border px-2 py-1.5 text-[11px] font-medium focus:outline-none cursor-pointer"
          >
            {langOptions.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label} ({opt.totalCount})
              </option>
            ))}
          </select>

          {/* Compact status select for narrow popup (< 640px) */}
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as VocabFilter)}
            aria-label={t.tabVocabulary}
            style={{
              backgroundColor: 'var(--ytai-surface)',
              borderColor: 'var(--ytai-border)',
              color: 'var(--ytai-text-primary)'
            }}
            className="shrink-0 rounded-lg border px-2 py-1.5 text-[11px] font-medium focus:outline-none sm:hidden cursor-pointer"
          >
            {(['all', 'due', 'new', 'learning', 'review'] as const).map((tab) => (
              <option key={tab} value={tab}>
                {filterLabels[tab]}
              </option>
            ))}
          </select>

          {/* Inline status buttons for wide / Fullscreen view (>= 640px) */}
          <div
            role="tablist"
            aria-label={t.tabVocabulary}
            style={{
              backgroundColor: 'var(--ytai-surface)',
              borderColor: 'var(--ytai-border)'
            }}
            className="hidden shrink-0 items-center gap-0.5 rounded-lg border p-0.5 sm:flex"
          >
            {(['all', 'due', 'new', 'learning', 'review'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={filter === tab}
                onClick={() => setFilter(tab)}
                style={
                  filter === tab
                    ? {
                        backgroundColor: 'var(--ytai-accent)',
                        color: 'var(--ytai-accent-fg, #0f1117)'
                      }
                    : {
                        color: 'var(--ytai-text-muted, var(--ytai-text-secondary))'
                      }
                }
                className={`shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                  filter === tab
                    ? 'shadow-sm'
                    : 'hover:bg-[rgba(var(--ytai-accent-rgb),0.14)]'
                }`}
              >
                {filterLabels[tab]}
              </button>
            ))}
          </div>

          <span
            className="shrink-0 whitespace-nowrap rounded-md border px-1.5 py-1 font-mono text-[10px] font-semibold tabular-nums"
            style={{
              backgroundColor: 'var(--ytai-control-bg)',
              borderColor: 'var(--ytai-border)',
              color: 'var(--ytai-text-secondary)'
            }}
          >
            {filteredCards.length}/{cards.length}
          </span>
        </div>

        {/* Dynamic Platform Source Tabs */}
        {sourceTabs.length > 2 && (
          <div
            className="flex items-center gap-1 overflow-x-auto rounded-xl border p-1 text-xs"
            style={{
              backgroundColor: 'var(--ytai-surface)',
              borderColor: 'var(--ytai-border)'
            }}
          >
            {sourceTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                title={tab.label}
                onClick={() => setSourceFilter(tab.id)}
                style={
                  sourceFilter === tab.id
                    ? {
                        backgroundColor: 'var(--ytai-accent)',
                        color: 'var(--ytai-accent-fg, #0f1117)'
                      }
                    : { color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }
                }
                className={`ytai-marquee-btn flex min-w-0 flex-1 items-center justify-center rounded-lg px-2 py-1 text-center font-medium transition ${
                  sourceFilter === tab.id
                    ? 'shadow'
                    : 'hover:bg-[rgba(var(--ytai-accent-rgb),0.14)]'
                }`}
              >
                <MarqueeText>{tab.label}</MarqueeText>
              </button>
            ))}
          </div>
        )}
      </div>

      {selectedCard && (
        <div className="shrink-0">
          <QuickWordCard
            card={selectedCard}
            uiLanguage={settings.uiLanguage}
            portalUrl={settings.portalUrl}
            onClose={() => setSelectedCardId(null)}
          />
        </div>
      )}

      {/* Card Items */}
      {filteredCards.length === 0 ? (
        <div
          className="rounded-2xl border p-6 text-center text-xs"
          style={{
            backgroundColor: 'var(--ytai-surface)',
            borderColor: 'var(--ytai-border)',
            color: 'var(--ytai-text-muted, var(--ytai-text-secondary))'
          }}
        >
          {t.noCardsMatch}
        </div>
      ) : (
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {filteredCards.map((card) => {
            const externalUrl = resolveCardSourceUrl(card);
            const badgeLabel = card.sourceLabel || card.source;

            return (
              <div
                key={card.id}
                style={{
                  backgroundColor: 'var(--ytai-surface)',
                  borderColor: 'var(--ytai-border)'
                }}
                className="flex gap-3 rounded-xl border p-3 transition hover:opacity-95"
              >
                <CardThumbnail
                  card={card}
                  alt={card.word}
                  className="h-16 w-28 shrink-0 rounded-lg object-cover"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedCardId((prev) => (prev === card.id ? null : card.id))
                          }
                          title={t.quickCardTitle}
                          className="truncate text-left text-sm font-bold transition hover:underline cursor-pointer"
                          style={{ color: 'var(--ytai-text-primary)' }}
                        >
                          {card.word}
                        </button>
                        <span
                          className="inline-flex shrink-0 items-center rounded border px-1 py-0.5 font-mono text-[9px] font-bold uppercase"
                          style={{
                            backgroundColor: 'var(--ytai-control-bg)',
                            borderColor: 'var(--ytai-border)',
                            color: 'var(--ytai-text-primary)'
                          }}
                        >
                          {formatShortLangCode(card.sourceLang)}
                        </span>
                        <span
                          className="inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider"
                          style={{
                            backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.16)',
                            borderColor: 'rgba(var(--ytai-accent-rgb), 0.35)',
                            color: 'var(--ytai-accent)'
                          }}
                        >
                          {badgeLabel}
                        </span>
                        <span
                          className="rounded border px-1.5 py-0.5 text-[10px]"
                          style={{
                            backgroundColor: 'var(--ytai-control-bg)',
                            borderColor: 'var(--ytai-border)',
                            color: 'var(--ytai-text-secondary)'
                          }}
                        >
                          {getCardStateLabel(card.fsrsState.state)}
                        </span>
                      </div>
                      <div className="text-xs font-medium" style={{ color: 'var(--ytai-accent)' }}>
                        {card.aiExplanation?.contextualTranslation || card.translation}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        title={t.quickCardTitle}
                        onClick={() =>
                          setSelectedCardId((prev) => (prev === card.id ? null : card.id))
                        }
                        style={{
                          color:
                            selectedCardId === card.id
                              ? 'var(--ytai-accent)'
                              : 'var(--ytai-text-muted, var(--ytai-text-secondary))'
                        }}
                        className="rounded-lg p-1 transition hover:bg-[rgba(var(--ytai-accent-rgb),0.15)] cursor-pointer"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                      </button>
                      {externalUrl && (
                        <a
                          href={externalUrl}
                          target="_blank"
                          rel="noreferrer"
                          title={t.openSourcePage}
                          style={{ color: 'var(--ytai-accent)' }}
                          className="rounded-lg p-1 transition hover:bg-[rgba(var(--ytai-accent-rgb),0.15)]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        title={t.deleteCard}
                        onClick={() => {
                          if (selectedCardId === card.id) {
                            setSelectedCardId(null);
                          }
                          void onDeleteCard(card.id);
                        }}
                        style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
                        className="ytai-danger-hover rounded-lg p-1 transition cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {card.contextSentence && (
                    <p
                      className="mt-1 line-clamp-2 text-[11px]"
                      style={{ color: 'var(--ytai-text-primary)', opacity: 0.85 }}
                    >
                      {card.contextSentence}
                    </p>
                  )}

                  <div
                    className="mt-1 flex items-center justify-between text-[10px]"
                    style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
                  >
                    <span className="truncate pr-2">{card.sourceTitle || card.videoTitle}</span>
                    <span className="shrink-0">{Math.floor(card.timestampSec)}s</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
