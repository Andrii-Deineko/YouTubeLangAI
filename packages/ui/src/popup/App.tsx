import { useEffect, useMemo, useState, type ReactElement } from 'react';
import {
  BookOpen,
  ExternalLink,
  GraduationCap,
  Maximize2,
  Settings as SettingsIcon,
  Sparkles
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
import { CurrentSiteBanner } from './CurrentSiteBanner';
import { FlashcardTrainer } from './FlashcardTrainer';
import { MarqueeText } from './MarqueeText';
import { SettingsPanel } from './SettingsPanel';
import { VocabularyList } from './VocabularyList';

export type AppTab = 'trainer' | 'vocabulary' | 'settings';

export interface PopupAppProps {
  services?: readonly ServiceDescriptor[];
  fullscreenUrl?: string;
}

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
  // Use up to 760x600 smoothly without clamping html/body against stale window.innerWidth/innerHeight.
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

    // Standard browser-action popup: size html to target dimensions and let body & #root
    // fill 100% of the actual viewport without clamping #root to stale 100vh.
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

  useEffect(() => {
    let mounted = true;
    void Promise.all([getSettings(), getVocabulary()]).then(
      ([loadedSettings, loadedCards]) => {
        if (!mounted) return;
        setSettings(loadedSettings);
        setCards(loadedCards);
        setLoaded(true);
      }
    );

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
  }, []);

  const t = getUiStrings(settings.uiLanguage);

  const dueCount = useMemo(() => getDueCards(cards).length, [cards]);

  const handleUpdateSettings = async (partial: Partial<UserSettings>): Promise<void> => {
    const next = await saveSettings(partial);
    setSettings(next);
  };

  const handleUpdateCard = async (updated: VocabularyCard): Promise<void> => {
    await updateVocabularyCard(updated);
    setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const handleDeleteCard = async (cardId: string): Promise<void> => {
    await deleteVocabularyCard(cardId);
    setCards((prev) => prev.filter((c) => c.id !== cardId));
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
    let targetUrl = fullscreenUrl;
    if (!targetUrl && typeof window !== 'undefined') {
      const current = new URL(window.location.href);
      current.searchParams.set('mode', 'full');
      current.searchParams.set('tab', activeTab);
      targetUrl = current.toString();
    }
    if (!targetUrl) return;

    const tabsApi = getChromeUiGlobal()?.tabs;
    if (tabsApi && typeof tabsApi.create === 'function') {
      void tabsApi.create({ url: targetUrl });
    } else {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div
      data-theme={settings.theme || 'midnight-glass'}
      style={{
        backgroundColor: 'rgb(var(--ytai-bg-rgb))',
        color: 'var(--ytai-text-primary)'
      }}
      className={`transition-colors duration-200 ${
        isFullscreen
          ? 'min-h-screen w-full px-6 py-8'
          : 'flex h-full w-full flex-col overflow-hidden p-3'
      }`}
    >
      <div
        className={
          isFullscreen
            ? 'mx-auto flex w-full max-w-3xl flex-col rounded-2xl border p-5 shadow-2xl'
            : 'flex min-h-0 flex-1 flex-col overflow-hidden'
        }
        style={
          isFullscreen
            ? {
                backgroundColor: 'rgb(var(--ytai-bg-rgb))',
                borderColor: 'var(--ytai-border)'
              }
            : undefined
        }
      >
        {/* Header */}
        <header className="mb-2.5 flex shrink-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl shadow-lg transition-colors"
              style={{
                backgroundColor: 'var(--ytai-accent)',
                boxShadow: '0 4px 14px rgba(var(--ytai-accent-rgb), 0.35)'
              }}
            >
              <Sparkles
                className="h-4 w-4"
                style={{ color: 'var(--ytai-accent-fg, #ffffff)' }}
              />
            </div>
            <div className="min-w-0">
              <h1
                className="truncate text-sm font-bold tracking-tight"
                style={{ color: 'var(--ytai-text-primary)' }}
              >
                {t.appTitle}
              </h1>
              <p
                className="truncate text-[0.6875rem]"
                style={{ color: 'var(--ytai-text-secondary)' }}
              >
                {t.wordsDue(cards.length, dueCount)}
              </p>
            </div>
          </div>

          {!isFullscreen && (
            <div className="flex shrink-0 items-center gap-1.5">
              {!isDetachedWindow && (
                <button
                  type="button"
                  title={t.openTallWindow}
                  onClick={openTallWindow}
                  style={{
                    backgroundColor: 'var(--ytai-surface)',
                    borderColor: 'var(--ytai-border)',
                    color: 'var(--ytai-text-secondary)'
                  }}
                  className="ytai-marquee-btn flex max-w-[7rem] shrink-0 items-center gap-1 rounded-xl border px-2 py-1.5 text-[0.6875rem] font-medium transition hover:opacity-85 cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  <MarqueeText>{t.tallWindow}</MarqueeText>
                </button>
              )}
              <button
                type="button"
                title={t.openFullscreenTrainer}
                onClick={openFullscreenTrainer}
                style={{
                  backgroundColor: 'var(--ytai-surface)',
                  borderColor: 'var(--ytai-border)',
                  color: 'var(--ytai-text-secondary)'
                }}
                className="ytai-marquee-btn flex max-w-[9rem] shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[0.6875rem] font-medium transition hover:opacity-85 cursor-pointer"
              >
                <Maximize2 className="h-3.5 w-3.5 shrink-0" />
                <MarqueeText>{t.fullscreen}</MarqueeText>
              </button>
            </div>
          )}
        </header>

        {/* Active Tab 1-Click Player Activation */}
        {!isFullscreen && (
          <CurrentSiteBanner uiLanguage={settings.uiLanguage} services={services} />
        )}

        {/* Navigation Tabs */}
        <nav
          className="mb-2.5 flex shrink-0 items-center gap-1 rounded-xl border p-1"
          style={{
            backgroundColor: 'var(--ytai-surface)',
            borderColor: 'var(--ytai-border)'
          }}
        >
          <button
            type="button"
            title={t.tabTrainer}
            onClick={() => setActiveTab('trainer')}
            style={
              activeTab === 'trainer'
                ? {
                    backgroundColor: 'var(--ytai-accent)',
                    color: 'var(--ytai-accent-fg, #ffffff)'
                  }
                : {
                    color: 'var(--ytai-text-muted, var(--ytai-text-secondary))'
                  }
            }
            className={`ytai-marquee-btn flex min-w-0 flex-auto items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              activeTab === 'trainer'
                ? 'shadow-sm hover:opacity-90'
                : 'hover:bg-[rgba(var(--ytai-accent-rgb),0.14)]'
            }`}
          >
            <GraduationCap className="h-3.5 w-3.5 shrink-0" />
            <MarqueeText>{t.tabTrainer}</MarqueeText>
            {dueCount > 0 && (
              <span
                className="shrink-0 rounded-full px-1.5 py-0.5 text-[0.625rem] leading-none"
                style={{
                  backgroundColor:
                    activeTab === 'trainer'
                      ? 'rgba(0, 0, 0, 0.2)'
                      : 'rgba(var(--ytai-accent-rgb), 0.2)'
                }}
              >
                {dueCount}
              </span>
            )}
          </button>

          <button
            type="button"
            title={t.tabVocabulary}
            onClick={() => setActiveTab('vocabulary')}
            style={
              activeTab === 'vocabulary'
                ? {
                    backgroundColor: 'var(--ytai-accent)',
                    color: 'var(--ytai-accent-fg, #ffffff)'
                  }
                : {
                    color: 'var(--ytai-text-muted, var(--ytai-text-secondary))'
                  }
            }
            className={`ytai-marquee-btn flex min-w-0 flex-auto items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              activeTab === 'vocabulary'
                ? 'shadow-sm hover:opacity-90'
                : 'hover:bg-[rgba(var(--ytai-accent-rgb),0.14)]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0" />
            <MarqueeText>{t.tabVocabulary}</MarqueeText>
          </button>

          <button
            type="button"
            title={t.tabSettings}
            onClick={() => setActiveTab('settings')}
            style={
              activeTab === 'settings'
                ? {
                    backgroundColor: 'var(--ytai-accent)',
                    color: 'var(--ytai-accent-fg, #ffffff)'
                  }
                : {
                    color: 'var(--ytai-text-muted, var(--ytai-text-secondary))'
                  }
            }
            className={`ytai-marquee-btn flex min-w-0 flex-auto items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              activeTab === 'settings'
                ? 'shadow-sm hover:opacity-90'
                : 'hover:bg-[rgba(var(--ytai-accent-rgb),0.14)]'
            }`}
          >
            <SettingsIcon className="h-3.5 w-3.5 shrink-0" />
            <MarqueeText>{t.tabSettings}</MarqueeText>
          </button>
        </nav>

        {/* Tab Content */}
        <div className={isFullscreen ? 'w-full' : 'flex min-h-0 flex-1 flex-col overflow-hidden'}>
          {!loaded ? (
            <div
              className="rounded-2xl border p-8 text-center text-xs"
              style={{
                backgroundColor: 'var(--ytai-surface)',
                borderColor: 'var(--ytai-border)',
                color: 'var(--ytai-text-muted, var(--ytai-text-secondary))'
              }}
            >
              {t.loadingWorkspace}
            </div>
          ) : activeTab === 'trainer' ? (
            <div className={isFullscreen ? '' : 'min-h-0 flex-1 overflow-y-auto pr-0.5'}>
              <FlashcardTrainer
                cards={cards}
                settings={settings}
                uiLanguage={settings.uiLanguage}
                onUpdateCard={handleUpdateCard}
                onUpdateSettings={handleUpdateSettings}
              />
            </div>
          ) : activeTab === 'vocabulary' ? (
            <VocabularyList
              cards={cards}
              settings={settings}
              onDeleteCard={handleDeleteCard}
            />
          ) : (
            <SettingsPanel
              settings={settings}
              services={services}
              onUpdateSettings={handleUpdateSettings}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export { PopupApp as App };
