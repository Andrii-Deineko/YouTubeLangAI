import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  AlertCircle,
  BookOpen,
  ExternalLink,
  GraduationCap,
  Maximize2,
  RotateCcw,
  Settings as SettingsIcon,
  X
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  type ServiceDescriptor,
  type UserSettings,
  type VocabularyCard
} from '@langai/contracts';
import {
  deleteVocabularyCard,
  getDueCards,
  getSettings,
  getVocabulary,
  onSettingsChanged,
  onVocabularyChanged,
  saveSettings,
  updateVocabularyCard
} from '@langai/storage';
import { getUiStrings } from '../i18n/translations';
import { getChromeUiGlobal } from '../utils/chromeGlobal';
import { BrandMark } from './BrandMark';
import { CurrentSiteBanner } from './CurrentSiteBanner';
import { FlashcardTrainer } from './FlashcardTrainer';
import { SegmentedTabs, type SegmentedTabItem } from './SegmentedTabs';
import { SettingsPanel } from './SettingsPanel';
import { statusErrorStyle } from './settings/styles';
import { VocabularyList } from './VocabularyList';

export type AppTab = 'trainer' | 'vocabulary' | 'settings';

export interface PopupAppProps {
  services?: readonly ServiceDescriptor[];
  fullscreenUrl?: string;
}

const UNDO_DELETE_TIMEOUT_MS = 6000;

function getInitialTabFromUrl(): AppTab {
  if (typeof window === 'undefined') return 'trainer';
  const tab = new URLSearchParams(window.location.search).get('tab');
  if (tab === 'settings' || tab === 'vocabulary' || tab === 'trainer') {
    return tab;
  }
  return 'trainer';
}

export function PopupApp({ services = [], fullscreenUrl }: PopupAppProps): ReactElement {
  const [activeTab, setActiveTab] = useState<AppTab>(getInitialTabFromUrl);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [cards, setCards] = useState<VocabularyCard[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    card: VocabularyCard;
    timerId: number;
  } | null>(null);
  const pendingDeleteRef = useRef<{ card: VocabularyCard; timerId: number } | null>(null);
  pendingDeleteRef.current = pendingDelete;

  const viewMode = useMemo<'popup' | 'window' | 'full'>(() => {
    if (typeof window === 'undefined') return 'popup';
    const mode = new URLSearchParams(window.location.search).get('mode');
    if (mode === 'full') return 'full';
    if (mode === 'window') return 'window';
    return 'popup';
  }, []);

  const isFullscreen = viewMode === 'full';
  const isDetachedWindow = viewMode === 'window';

  const popupScale = settings.popupScale ?? 1;
  const effectiveRem = Math.round(16 * popupScale * 10) / 10;
  // Chrome MV3 action popup hard limit is 800x600 CSS px.
  const targetWidth = Math.round(Math.max(420, Math.min(760, effectiveRem * 29)));
  const targetHeight = Math.round(Math.max(540, Math.min(600, effectiveRem * 36.5)));

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const html = document.documentElement;
    const body = document.body;
    const rootEl = document.getElementById('root');
    const themeName = settings.theme || 'midnight-glass';

    html.setAttribute('data-theme', themeName);
    body.setAttribute('data-theme', themeName);
    html.style.fontSize = `${effectiveRem}px`;
    html.style.backgroundColor = 'rgb(var(--ytai-bg-rgb))';
    body.style.backgroundColor = 'rgb(var(--ytai-bg-rgb))';

    if (isFullscreen) {
      html.style.width = '';
      html.style.height = '';
      html.style.minWidth = '';
      html.style.minHeight = '';
      html.style.overflow = '';
      body.style.width = '';
      body.style.height = '';
      body.style.minWidth = '';
      body.style.minHeight = '';
      body.style.overflow = '';
      body.style.display = '';
      body.style.flexDirection = '';
      if (rootEl) {
        rootEl.style.width = '';
        rootEl.style.height = '';
        rootEl.style.maxWidth = '';
        rootEl.style.maxHeight = '';
        rootEl.style.overflow = '';
        rootEl.style.display = '';
        rootEl.style.flexDirection = '';
      }
      return;
    }

    if (isDetachedWindow) {
      html.style.width = '100%';
      html.style.height = '100%';
      html.style.minWidth = '';
      html.style.minHeight = '';
      html.style.overflow = 'hidden';
      body.style.width = '100%';
      body.style.height = '100%';
      body.style.minWidth = '';
      body.style.minHeight = '';
      body.style.overflow = 'hidden';
      body.style.display = 'flex';
      body.style.flexDirection = 'column';
      if (rootEl) {
        rootEl.style.width = '100%';
        rootEl.style.height = '100%';
        rootEl.style.maxWidth = '';
        rootEl.style.maxHeight = '';
        rootEl.style.overflow = 'hidden';
        rootEl.style.display = 'flex';
        rootEl.style.flexDirection = 'column';
      }
      return;
    }

    html.style.width = `${targetWidth}px`;
    html.style.height = `${targetHeight}px`;
    html.style.minWidth = '';
    html.style.minHeight = '';
    html.style.overflow = 'hidden';

    body.style.width = '100%';
    body.style.height = '100%';
    body.style.minWidth = '';
    body.style.minHeight = '';
    body.style.overflow = 'hidden';
    body.style.display = 'flex';
    body.style.flexDirection = 'column';

    if (rootEl) {
      rootEl.style.width = '100%';
      rootEl.style.height = '100%';
      rootEl.style.maxWidth = '';
      rootEl.style.maxHeight = '';
      rootEl.style.overflow = 'hidden';
      rootEl.style.display = 'flex';
      rootEl.style.flexDirection = 'column';
    }
  }, [effectiveRem, isDetachedWindow, isFullscreen, settings.theme, targetHeight, targetWidth]);

  // Sync active tab query param in detached window / fullscreen modes (F25)
  useEffect(() => {
    if (typeof window === 'undefined' || viewMode === 'popup') return;
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('tab') !== activeTab) {
        url.searchParams.set('tab', activeTab);
        window.history.replaceState(null, '', url.toString());
      }
    } catch {
      // Ignore history API failures in restricted contexts
    }
  }, [activeTab, viewMode]);

  const loadWorkspace = useCallback(async (isMounted: () => boolean): Promise<void> => {
    setLoadError(null);
    try {
      const [loadedSettings, loadedCards] = await Promise.all([getSettings(), getVocabulary()]);
      if (!isMounted()) return;
      setSettings(loadedSettings);
      setCards(loadedCards);
      setLoaded(true);
    } catch (err: unknown) {
      if (!isMounted()) return;
      setLoadError(err instanceof Error ? err.message : 'Storage load failed');
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    void loadWorkspace(() => mounted);

    const chromeLocal = getChromeUiGlobal()?.storage?.local;
    if (chromeLocal) {
      void chromeLocal
        .get('cinelingua_pending_popup_tab')
        .then((res: Record<string, unknown>) => {
          if (!mounted) return;
          const pending = res?.cinelingua_pending_popup_tab as
            | { tab?: AppTab; ts?: number }
            | undefined;
          if (pending?.tab) {
            void chromeLocal.remove('cinelingua_pending_popup_tab');
            const isFresh = typeof pending.ts === 'number' && Date.now() - pending.ts < 15000;
            if (
              isFresh &&
              (pending.tab === 'settings' ||
                pending.tab === 'vocabulary' ||
                pending.tab === 'trainer')
            ) {
              setActiveTab(pending.tab);
            }
          }
        })
        .catch(() => undefined);
    }

    const unsubSettings = onSettingsChanged((next) => setSettings(next));
    const unsubVocab = onVocabularyChanged((next) => setCards(next));

    return () => {
      mounted = false;
      unsubSettings();
      unsubVocab();
    };
  }, [loadWorkspace]);

  // Flush any pending soft-deleted card on pagehide / unmount so closing popup commits cleanly
  useEffect(() => {
    const flushPendingDelete = (): void => {
      const pending = pendingDeleteRef.current;
      if (!pending) return;
      window.clearTimeout(pending.timerId);
      pendingDeleteRef.current = null;
      void deleteVocabularyCard(pending.card.id).catch(() => undefined);
    };

    window.addEventListener('pagehide', flushPendingDelete);
    return () => {
      window.removeEventListener('pagehide', flushPendingDelete);
      flushPendingDelete();
    };
  }, []);

  const t = getUiStrings(settings.uiLanguage);

  const visibleCards = useMemo(() => {
    if (!pendingDelete) return cards;
    return cards.filter((c) => c.id !== pendingDelete.card.id);
  }, [cards, pendingDelete]);

  const dueCount = useMemo(() => getDueCards(visibleCards).length, [visibleCards]);

  const handleUpdateSettings = async (partial: Partial<UserSettings>): Promise<void> => {
    setActionError(null);
    try {
      const next = await saveSettings(partial);
      setSettings(next);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : t.saveErrorBanner);
    }
  };

  const handleUpdateCard = async (updated: VocabularyCard): Promise<void> => {
    setActionError(null);
    try {
      await updateVocabularyCard(updated);
      setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : t.saveErrorBanner);
    }
  };

  const commitDeleteById = useCallback(
    async (cardId: string): Promise<void> => {
      try {
        await deleteVocabularyCard(cardId);
        setCards((prev) => prev.filter((c) => c.id !== cardId));
      } catch (err: unknown) {
        setActionError(err instanceof Error ? err.message : t.saveErrorBanner);
      }
    },
    [t.saveErrorBanner]
  );

  const handleDeleteCard = async (cardId: string): Promise<void> => {
    setActionError(null);
    const targetCard = cards.find((c) => c.id === cardId);
    if (!targetCard) return;

    // Commit any previous pending delete immediately before starting the new 6s undo window
    const previous = pendingDeleteRef.current;
    if (previous) {
      window.clearTimeout(previous.timerId);
      pendingDeleteRef.current = null;
      setPendingDelete(null);
      if (previous.card.id !== cardId) {
        void commitDeleteById(previous.card.id);
      }
    }

    const timerId = window.setTimeout(() => {
      pendingDeleteRef.current = null;
      setPendingDelete(null);
      void commitDeleteById(targetCard.id);
    }, UNDO_DELETE_TIMEOUT_MS);

    const nextPending = { card: targetCard, timerId };
    pendingDeleteRef.current = nextPending;
    setPendingDelete(nextPending);
  };

  const handleUndoDelete = (): void => {
    const pending = pendingDeleteRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timerId);
    pendingDeleteRef.current = null;
    setPendingDelete(null);
  };

  const openTallWindow = (): void => {
    if (typeof window === 'undefined') return;
    const current = new URL(fullscreenUrl ?? window.location.href);
    current.searchParams.set('mode', 'window');
    current.searchParams.set('tab', activeTab);
    const targetUrl = current.toString();

    const availH = window.screen?.availHeight || 960;
    const winHeight = Math.min(960, Math.max(740, Math.round(availH * 0.86)));
    const winWidth = Math.min(640, Math.max(460, targetWidth + 24));

    const windowsApi = getChromeUiGlobal()?.windows;
    if (windowsApi && typeof windowsApi.create === 'function') {
      void windowsApi
        .create({
          url: targetUrl,
          type: 'popup',
          width: winWidth,
          height: winHeight
        })
        .then(() => {
          if (viewMode === 'popup') {
            window.close();
          }
        });
    } else {
      window.open(
        targetUrl,
        'langai-tall-popup',
        `popup=yes,width=${winWidth},height=${winHeight},resizable=yes`
      );
    }
  };

  const openFullscreenTrainer = (): void => {
    if (typeof window === 'undefined' && !fullscreenUrl) return;
    let targetUrl: string;
    try {
      const base = new URL(fullscreenUrl ?? window.location.href);
      base.searchParams.set('mode', 'full');
      base.searchParams.set('tab', activeTab);
      targetUrl = base.toString();
    } catch {
      targetUrl = fullscreenUrl ?? '';
    }
    if (!targetUrl) return;

    const tabsApi = getChromeUiGlobal()?.tabs;
    if (tabsApi && typeof tabsApi.create === 'function') {
      void tabsApi.create({ url: targetUrl });
    } else {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const primaryTabs: SegmentedTabItem<AppTab>[] = [
    {
      id: 'trainer',
      label: t.tabTrainer,
      icon: <GraduationCap className="h-3.5 w-3.5 shrink-0" />,
      badge:
        dueCount > 0 ? (
          <span
            className="shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[0.625rem] font-bold leading-none"
            style={{
              backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.24)',
              color: 'var(--ytai-text-primary)'
            }}
          >
            {dueCount}
          </span>
        ) : undefined
    },
    {
      id: 'vocabulary',
      label: t.tabVocabulary,
      icon: <BookOpen className="h-3.5 w-3.5 shrink-0" />
    },
    {
      id: 'settings',
      label: t.tabSettings,
      icon: <SettingsIcon className="h-3.5 w-3.5 shrink-0" />
    }
  ];

  return (
    <div
      data-theme={settings.theme || 'midnight-glass'}
      style={{ color: 'var(--ytai-text-primary)' }}
      className={`ytai-smoked-canvas transition-colors duration-200 ${
        isFullscreen
          ? 'min-h-screen w-full px-6 py-8'
          : 'flex h-full w-full flex-col overflow-hidden p-3'
      }`}
    >
      <div
        className={
          isFullscreen
            ? 'ytai-smoked-panel mx-auto flex w-full max-w-3xl flex-col rounded-2xl border p-5 shadow-2xl'
            : 'relative flex min-h-0 flex-1 flex-col overflow-hidden'
        }
        style={
          isFullscreen
            ? {
                backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.82)',
                borderColor: 'var(--ytai-border)'
              }
            : undefined
        }
      >
        {/* Header */}
        <header className="mb-2.5 flex shrink-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark className="h-8 w-8 shrink-0" />
            <div className="min-w-0">
              <h1
                className="truncate text-sm font-bold leading-tight tracking-tight"
                style={{ color: 'var(--ytai-text-primary)' }}
              >
                {t.appTitle}
              </h1>
              <p
                className="truncate text-[0.6875rem] leading-tight tabular-nums"
                style={{ color: 'var(--ytai-text-secondary)' }}
              >
                {t.wordsDue(visibleCards.length, dueCount)}
              </p>
            </div>
          </div>

          {!isFullscreen && (
            <div className="flex shrink-0 items-center gap-1.5">
              {!isDetachedWindow && (
                <button
                  type="button"
                  title={t.openTallWindow}
                  aria-label={t.openTallWindow}
                  onClick={openTallWindow}
                  style={{
                    backgroundColor: 'var(--ytai-surface)',
                    borderColor: 'var(--ytai-border)',
                    color: 'var(--ytai-text-secondary)'
                  }}
                  className="ytai-smoked-panel ytai-marquee-btn flex h-7 shrink-0 items-center justify-center gap-1 rounded-lg border px-2 text-[0.6875rem] font-medium transition hover:text-[var(--ytai-text-primary)] cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">{t.tallWindow}</span>
                </button>
              )}
              <button
                type="button"
                title={t.openFullscreenTrainer}
                aria-label={t.openFullscreenTrainer}
                onClick={openFullscreenTrainer}
                style={{
                  backgroundColor: 'var(--ytai-surface)',
                  borderColor: 'var(--ytai-border)',
                  color: 'var(--ytai-text-secondary)'
                }}
                className="ytai-smoked-panel ytai-marquee-btn flex h-7 shrink-0 items-center justify-center gap-1 rounded-lg border px-2 text-[0.6875rem] font-medium transition hover:text-[var(--ytai-text-primary)] cursor-pointer"
              >
                <Maximize2 className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">{t.fullscreen}</span>
              </button>
            </div>
          )}
        </header>

        {/* Active Tab 1-Click Player Activation */}
        {!isFullscreen && (
          <CurrentSiteBanner uiLanguage={settings.uiLanguage} services={services} />
        )}

        {/* Primary Accessible Navigation Tabs */}
        <SegmentedTabs
          items={primaryTabs}
          value={activeTab}
          onChange={setActiveTab}
          ariaLabel={t.primaryNavLabel}
          variant="primary"
          className="mb-2.5 grid shrink-0 grid-cols-3 gap-1 rounded-xl border p-1"
          tabClassName="h-8 rounded-lg px-2.5 text-xs"
        />

        {/* Mutation Error Banner */}
        {actionError && (
          <div
            role="alert"
            style={statusErrorStyle}
            className="mb-2 flex shrink-0 items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-[11px]"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{actionError}</span>
            </div>
            <button
              type="button"
              aria-label={t.closeEsc}
              onClick={() => setActionError(null)}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md opacity-80 transition hover:opacity-100 cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        {/* Tab Content */}
        <div className={isFullscreen ? 'w-full' : 'flex min-h-0 flex-1 flex-col overflow-hidden'}>
          {!loaded ? (
            <div
              role="status"
              aria-live="polite"
              className="ytai-smoked-panel rounded-2xl border p-8 text-center text-xs"
              style={{
                backgroundColor: 'var(--ytai-surface)',
                borderColor: 'var(--ytai-border)',
                color: 'var(--ytai-text-muted, var(--ytai-text-secondary))'
              }}
            >
              {t.loadingWorkspace}
            </div>
          ) : loadError ? (
            <div
              role="alert"
              className="ytai-smoked-panel flex flex-col items-center justify-center gap-2 rounded-2xl border p-6 text-center"
              style={{
                backgroundColor: 'var(--ytai-surface)',
                borderColor: 'rgba(var(--ytai-trainer-error-rgb), 0.35)'
              }}
            >
              <AlertCircle
                className="h-7 w-7"
                style={{ color: 'var(--ytai-trainer-error)' }}
              />
              <div className="text-xs font-semibold" style={{ color: 'var(--ytai-text-primary)' }}>
                {t.loadWorkspaceError}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--ytai-text-secondary)' }}>
                {loadError}
              </div>
              <button
                type="button"
                onClick={() => {
                  setLoaded(false);
                  void loadWorkspace(() => true);
                }}
                style={{
                  backgroundColor: 'var(--ytai-accent)',
                  color: 'var(--ytai-accent-fg, #0e1118)'
                }}
                className="mt-1 flex h-8 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition hover:opacity-90 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.retryBtn}</span>
              </button>
            </div>
          ) : activeTab === 'trainer' ? (
            <div className={isFullscreen ? '' : 'min-h-0 flex-1 overflow-y-auto pr-0.5'}>
              <FlashcardTrainer
                cards={visibleCards}
                settings={settings}
                uiLanguage={settings.uiLanguage}
                onUpdateCard={handleUpdateCard}
                onUpdateSettings={handleUpdateSettings}
                onOpenSettings={() => setActiveTab('settings')}
              />
            </div>
          ) : activeTab === 'vocabulary' ? (
            <VocabularyList
              cards={visibleCards}
              settings={settings}
              onDeleteCard={handleDeleteCard}
            />
          ) : (
            <SettingsPanel
              settings={settings}
              services={services}
              syncSubTabInUrl={viewMode !== 'popup'}
              onUpdateSettings={handleUpdateSettings}
            />
          )}
        </div>

        {/* Soft-Delete Undo Toast (6s) */}
        {pendingDelete && (
          <div
            role="status"
            aria-live="polite"
            style={{
              backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.94)',
              borderColor: 'rgba(var(--ytai-accent-rgb), 0.38)',
              color: 'var(--ytai-text-primary)'
            }}
            className="ytai-smoked-panel mt-2 flex shrink-0 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs shadow-lg"
          >
            <span className="truncate">{t.cardDeletedToast(pendingDelete.card.word)}</span>
            <button
              type="button"
              onClick={handleUndoDelete}
              style={{
                backgroundColor: 'var(--ytai-accent)',
                color: 'var(--ytai-accent-fg, #0e1118)'
              }}
              className="flex h-7 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition hover:opacity-90 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{t.undoBtn}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export { PopupApp as App };
