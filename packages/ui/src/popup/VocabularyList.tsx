import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Search,
  Send,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import type {
  AnkiExportResponse,
  RuntimeRequest,
  UserSettings,
  VocabularyCard
} from '@langai/contracts';
import { State, getCardStateLabel } from '@langai/storage';
import { getUiStrings } from '../i18n/translations';
import {
  buildTelegramShareUrl,
  downloadVocabularyCsv,
  formatCardsForTelegram,
  resolveCardSourceUrl
} from '../utils/export';
import { ensureHostPermissionForUrl } from '../utils/permissions';
import { CardThumbnail } from './CardThumbnail';
import { MarqueeText } from './MarqueeText';

type VocabFilter = 'all' | 'due' | 'new' | 'learning' | 'review';
type OpenToolbarMenu = 'filter' | 'export' | null;

const VOCAB_FILTERS: readonly VocabFilter[] = ['all', 'due', 'new', 'learning', 'review'];

function matchesStatusFilter(card: VocabularyCard, status: VocabFilter, nowMs: number): boolean {
  switch (status) {
    case 'all':
      return true;
    case 'due':
      return new Date(card.fsrsState.due).getTime() <= nowMs;
    case 'new':
      return card.fsrsState.state === State.New;
    case 'learning':
      return (
        card.fsrsState.state === State.Learning ||
        card.fsrsState.state === State.Relearning
      );
    case 'review':
      return card.fsrsState.state === State.Review;
  }
}

export interface VocabularyListProps {
  cards: VocabularyCard[];
  settings: UserSettings;
  onDeleteCard: (cardId: string) => Promise<void>;
}

function sendAnkiExport(
  url: string,
  deckName: string,
  cards: VocabularyCard[]
): Promise<AnkiExportResponse> {
  return new Promise((resolve, reject) => {
    const request: RuntimeRequest = {
      type: 'ANKI_EXPORT_CARDS',
      payload: { url, deckName, cards }
    };
    chrome.runtime.sendMessage(request, (response: AnkiExportResponse | undefined) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!response) {
        reject(new Error('No response from service worker'));
        return;
      }
      resolve(response);
    });
  });
}

export function VocabularyList({
  cards,
  settings,
  onDeleteCard
}: VocabularyListProps): ReactElement {
  const t = getUiStrings(settings.uiLanguage);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<VocabFilter>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [openMenu, setOpenMenu] = useState<OpenToolbarMenu>(null);
  const [ankiLoading, setAnkiLoading] = useState(false);
  const [exportStatus, setExportStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [copiedTelegram, setCopiedTelegram] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const filterMenuRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;

    const handlePointerDown = (event: MouseEvent): void => {
      const target = event.target as Node;
      const insideFilter = filterMenuRef.current?.contains(target) ?? false;
      const insideExport = exportMenuRef.current?.contains(target) ?? false;
      if (!insideFilter && !insideExport) {
        setOpenMenu(null);
      }
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpenMenu(null);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  const sourceTabs = useMemo(() => {
    const map = new Map<string, string>();
    for (const card of cards) {
      const id = card.source || 'other';
      if (!map.has(id)) {
        map.set(id, card.sourceLabel || id);
      }
    }
    return [
      { id: 'all', label: t.allSources },
      ...Array.from(map.entries()).map(([id, label]) => ({ id, label }))
    ];
  }, [cards, t.allSources]);

  const scopedCards = useMemo(() => {
    const q = query.trim().toLowerCase();

    return cards.filter((card) => {
      if (sourceFilter !== 'all' && (card.source || 'other') !== sourceFilter) {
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
  }, [cards, sourceFilter, query]);

  const { filteredCards, filterCounts } = useMemo(() => {
    const nowMs = Date.now();
    const counts: Record<VocabFilter, number> = {
      all: scopedCards.length,
      due: 0,
      new: 0,
      learning: 0,
      review: 0
    };
    const matched: VocabularyCard[] = [];

    for (const card of scopedCards) {
      if (matchesStatusFilter(card, 'due', nowMs)) counts.due += 1;
      if (matchesStatusFilter(card, 'new', nowMs)) counts.new += 1;
      if (matchesStatusFilter(card, 'learning', nowMs)) counts.learning += 1;
      if (matchesStatusFilter(card, 'review', nowMs)) counts.review += 1;
      if (matchesStatusFilter(card, filter, nowMs)) {
        matched.push(card);
      }
    }

    return { filteredCards: matched, filterCounts: counts };
  }, [scopedCards, filter]);

  const handleAnkiExport = async (): Promise<void> => {
    if (filteredCards.length === 0 || ankiLoading) return;
    setAnkiLoading(true);
    setExportStatus(null);
    try {
      const perm = await ensureHostPermissionForUrl(
        settings.ankiConnectUrl,
        'http://127.0.0.1/*'
      );
      if (!perm.granted) {
        setExportStatus({
          type: 'error',
          text: t.ankiPermissionDenied
        });
        return;
      }

      const res = await sendAnkiExport(
        settings.ankiConnectUrl,
        settings.ankiDeckName,
        filteredCards
      );
      if (!res.ok) {
        setExportStatus({ type: 'error', text: res.error });
        return;
      }

      const { added, skipped, errors } = res.data;
      if (errors.length > 0) {
        setExportStatus({
          type: 'error',
          text: t.ankiExportPartial(added, skipped ?? 0, errors[0] ?? '')
        });
      } else {
        setExportStatus({
          type: 'success',
          text: t.ankiExportSuccess(added, skipped ?? 0)
        });
      }
    } catch (err: unknown) {
      setExportStatus({
        type: 'error',
        text: err instanceof Error ? err.message : t.ankiExportFailed
      });
    } finally {
      setAnkiLoading(false);
    }
  };

  const handleCopyTelegram = async (): Promise<void> => {
    if (filteredCards.length === 0) return;
    const text = formatCardsForTelegram(filteredCards);
    await navigator.clipboard.writeText(text);
    setCopiedTelegram(true);
    window.setTimeout(() => setCopiedTelegram(false), 2000);
  };

  const handleShareTelegram = (): void => {
    if (filteredCards.length === 0) return;
    const shareUrl = buildTelegramShareUrl(filteredCards);
    window.open(shareUrl, '_blank', 'noopener,noreferrer');
  };

  const filterLabels: Record<VocabFilter, string> = {
    all: t.filterAll,
    due: t.filterDue,
    new: t.filterNew,
    learning: t.filterLearning,
    review: t.filterReview
  };

  const dropdownSurfaceStyle = {
    backgroundColor: 'rgb(var(--ytai-bg-rgb))',
    borderColor: 'var(--ytai-border)',
    boxShadow: '0 12px 32px -4px rgba(0, 0, 0, 0.75), 0 4px 12px rgba(0, 0, 0, 0.4)'
  };

  const filterOpen = openMenu === 'filter';
  const exportOpen = openMenu === 'export';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      {/* Compact Single-Row Toolbar & Optional Source Tabs */}
      <div className="shrink-0 space-y-2">
        <div className="flex items-center gap-1.5">
          {/* Search Input */}
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
              style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
            />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              style={{
                backgroundColor: 'var(--ytai-surface)',
                borderColor: 'var(--ytai-border)'
              }}
              className={`ytai-input h-8 w-full rounded-xl border pl-8 text-xs ${
                query ? 'pr-7' : 'pr-2.5'
              }`}
            />
            {query.length > 0 && (
              <button
                type="button"
                aria-label={t.clearSearch}
                title={t.clearSearch}
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
                className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-md transition hover:bg-[rgba(var(--ytai-accent-rgb),0.15)] hover:text-[var(--ytai-text-primary)]"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Filter Dropdown */}
          <div ref={filterMenuRef} className="relative shrink-0">
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={filterOpen}
              aria-label={t.filterByStatus}
              onClick={() => setOpenMenu((prev) => (prev === 'filter' ? null : 'filter'))}
              style={{
                backgroundColor: 'var(--ytai-surface)',
                borderColor: filterOpen ? 'var(--ytai-accent)' : 'var(--ytai-border)',
                color:
                  filterOpen || filter !== 'all'
                    ? 'var(--ytai-text-primary)'
                    : 'var(--ytai-text-secondary)',
                boxShadow: filterOpen ? '0 0 0 1px var(--ytai-accent)' : undefined
              }}
              className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 text-[11px] font-medium transition hover:bg-[rgba(var(--ytai-accent-rgb),0.12)] focus:outline-none"
            >
              <span>
                {filterLabels[filter]} · {filteredCards.length}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                  filterOpen ? 'rotate-180' : ''
                }`}
                style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
              />
            </button>

            {filterOpen && (
              <div
                role="listbox"
                aria-label={t.filterByStatus}
                style={dropdownSurfaceStyle}
                className="absolute right-0 top-full z-50 mt-1.5 min-w-[164px] rounded-xl border p-1 backdrop-blur-md"
              >
                {VOCAB_FILTERS.map((status) => {
                  const isSelected = filter === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        setFilter(status);
                        setOpenMenu(null);
                      }}
                      style={{
                        backgroundColor: isSelected
                          ? 'rgba(var(--ytai-accent-rgb), 0.16)'
                          : 'transparent',
                        color: isSelected
                          ? 'var(--ytai-accent)'
                          : 'var(--ytai-text-primary)'
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium transition hover:bg-[rgba(var(--ytai-accent-rgb),0.12)]"
                    >
                      <span className="truncate">{filterLabels[status]}</span>
                      <span
                        className="shrink-0 tabular-nums text-[10px]"
                        style={{
                          color: isSelected
                            ? 'var(--ytai-accent)'
                            : 'var(--ytai-text-muted, var(--ytai-text-secondary))'
                        }}
                      >
                        {filterCounts[status]}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Export Dropdown */}
          <div ref={exportMenuRef} className="relative shrink-0">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={exportOpen}
              onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
              style={{
                backgroundColor: 'var(--ytai-surface)',
                borderColor: exportOpen ? 'var(--ytai-accent)' : 'var(--ytai-border)',
                color: 'var(--ytai-text-primary)',
                boxShadow: exportOpen ? '0 0 0 1px var(--ytai-accent)' : undefined
              }}
              className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 text-[11px] font-medium transition hover:bg-[rgba(var(--ytai-accent-rgb),0.12)] focus:outline-none"
            >
              {ankiLoading ? (
                <Loader2
                  className="h-3.5 w-3.5 shrink-0 animate-spin"
                  style={{ color: 'var(--ytai-accent)' }}
                />
              ) : copiedTelegram ? (
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              ) : null}
              <span>{copiedTelegram ? t.copied : t.exportBtn}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                  exportOpen ? 'rotate-180' : ''
                }`}
                style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
              />
            </button>

            {exportOpen && (
              <div
                role="menu"
                aria-label={t.exportBtn}
                style={dropdownSurfaceStyle}
                className="absolute right-0 top-full z-50 mt-1.5 min-w-[172px] rounded-xl border p-1 backdrop-blur-md"
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={filteredCards.length === 0 || ankiLoading}
                  onClick={() => {
                    setOpenMenu(null);
                    void handleAnkiExport();
                  }}
                  style={{ color: 'var(--ytai-text-primary)' }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium transition hover:bg-[rgba(var(--ytai-accent-rgb),0.14)] disabled:pointer-events-none disabled:opacity-40"
                >
                  {ankiLoading ? (
                    <Loader2
                      className="h-3.5 w-3.5 shrink-0 animate-spin"
                      style={{ color: 'var(--ytai-accent)' }}
                    />
                  ) : (
                    <Upload
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: 'var(--ytai-accent)' }}
                    />
                  )}
                  <span className="truncate">{t.ankiConnectBtn}</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={filteredCards.length === 0}
                  onClick={() => {
                    setOpenMenu(null);
                    downloadVocabularyCsv(filteredCards);
                  }}
                  style={{ color: 'var(--ytai-text-primary)' }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium transition hover:bg-[rgba(var(--ytai-accent-rgb),0.14)] disabled:pointer-events-none disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span className="truncate">{t.csvBtn}</span>
                </button>

                <div
                  role="separator"
                  className="my-1 border-t"
                  style={{ borderColor: 'var(--ytai-border)' }}
                />

                <button
                  type="button"
                  role="menuitem"
                  disabled={filteredCards.length === 0}
                  onClick={() => {
                    setOpenMenu(null);
                    void handleCopyTelegram();
                  }}
                  style={{ color: 'var(--ytai-text-primary)' }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium transition hover:bg-[rgba(var(--ytai-accent-rgb),0.14)] disabled:pointer-events-none disabled:opacity-40"
                >
                  {copiedTelegram ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                  )}
                  <span className="truncate">{copiedTelegram ? t.copied : t.tgCopy}</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={filteredCards.length === 0}
                  onClick={() => {
                    setOpenMenu(null);
                    handleShareTelegram();
                  }}
                  style={{ color: 'var(--ytai-text-primary)' }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium transition hover:bg-[rgba(var(--ytai-accent-rgb),0.14)] disabled:pointer-events-none disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                  <span className="truncate">{t.telegramBtn}</span>
                </button>
              </div>
            )}
          </div>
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
                        color: 'var(--ytai-accent-fg, #ffffff)'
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

      {exportStatus && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs ${
            exportStatus.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          {exportStatus.text}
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
                        <span
                          className="truncate text-sm font-bold"
                          style={{ color: 'var(--ytai-text-primary)' }}
                        >
                          {card.word}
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
                        onClick={() => void onDeleteCard(card.id)}
                        style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
                        className="rounded-lg p-1 hover:bg-rose-500/15 hover:text-rose-400"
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
