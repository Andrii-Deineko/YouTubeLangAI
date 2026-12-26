import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { Globe, Loader2, Play, ShieldAlert } from 'lucide-react';
import type {
  ActiveTabPlayerStatus,
  ActiveTabPlayerStatusResponse,
  CustomDomainActionResponse,
  RuntimeRequest,
  UiLanguage
} from '@langai/contracts';
import { getUiStrings } from '../i18n/translations';
import { getChromeUiGlobal } from '../utils/chromeGlobal';
import { ToggleSwitch } from './ToggleSwitch';

export interface CurrentSiteBannerProps {
  uiLanguage: UiLanguage;
}

function sendRuntime<TRes>(request: RuntimeRequest): Promise<TRes> {
  return new Promise((resolve, reject) => {
    const sendMessage = getChromeUiGlobal()?.runtime?.sendMessage;
    if (typeof sendMessage !== 'function') {
      reject(new Error('Extension runtime unavailable'));
      return;
    }
    sendMessage<TRes>(request, (res: TRes | undefined) => {
      const lastError = getChromeUiGlobal()?.runtime?.lastError;
      if (lastError) {
        reject(new Error(lastError.message ?? 'Extension runtime error'));
        return;
      }
      if (!res) {
        reject(new Error('No response from service worker'));
        return;
      }
      resolve(res);
    });
  });
}

export function CurrentSiteBanner({ uiLanguage }: CurrentSiteBannerProps): ReactElement | null {
  const t = getUiStrings(uiLanguage);
  const [tabInfo, setTabInfo] = useState<{ id?: number; url: string } | null>(null);
  const [status, setStatus] = useState<ActiveTabPlayerStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyIframeHost, setBusyIframeHost] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refreshStatus = useCallback(async (tab: { id?: number; url: string }): Promise<void> => {
    try {
      const res = await sendRuntime<ActiveTabPlayerStatusResponse>({
        type: 'GET_ACTIVE_TAB_PLAYER_STATUS',
        payload: { tabId: tab.id, url: tab.url }
      });
      if (res.ok) {
        setStatus(res.data);
      }
    } catch {
      // Ignore if background worker is unavailable
    }
  }, []);

  useEffect(() => {
    let active = true;
    const queryTabs = getChromeUiGlobal()?.tabs?.query;
    if (typeof queryTabs !== 'function') return;

    queryTabs({ active: true, currentWindow: true }, (tabs) => {
      if (!active) return;
      const first = tabs[0];
      if (!first?.url) return;
      const info = { id: first.id, url: first.url };
      setTabInfo(info);
      void refreshStatus(info);
    });

    return () => {
      active = false;
    };
  }, [refreshStatus]);

  if (!status || !status.supported || !status.hostname) {
    return null;
  }

  // If a built-in proprietary service is already enabled for this site, show a minimal status pill
  if (status.builtInServiceId && status.builtInEnabled) {
    const activeLabel = status.detectedPlayerName
      ? t.playerDetectedLabel(status.detectedPlayerName)
      : t.builtInPlatformActive(status.builtInServiceName ?? status.builtInServiceId);

    return (
      <div
        className="mb-2.5 flex shrink-0 items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5"
        style={{
          backgroundColor: 'var(--ytai-surface)',
          borderColor: 'var(--ytai-border)'
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
          <span
            className="truncate font-mono text-[0.6875rem] font-semibold"
            style={{ color: 'var(--ytai-text-primary)' }}
          >
            {status.hostname}
          </span>
        </div>
        <span
          className="shrink-0 rounded-md border px-1.5 py-0.5 text-[0.625rem] font-medium"
          style={{
            backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.14)',
            borderColor: 'rgba(var(--ytai-accent-rgb), 0.3)',
            color: 'var(--ytai-accent)'
          }}
        >
          {activeLabel}
        </span>
      </div>
    );
  }

  const handleEnableDomain = async (): Promise<void> => {
    if (!status.originPattern || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      // Request explicit host permission inside user gesture
      const requestPerm = getChromeUiGlobal()?.permissions?.request;
      if (typeof requestPerm === 'function') {
        const granted = await requestPerm({ origins: [status.originPattern] });
        if (!granted) {
          setErrorMsg(t.sitePermissionDenied(status.hostname));
          return;
        }
      }

      const res = await sendRuntime<CustomDomainActionResponse>({
        type: 'ENABLE_CUSTOM_DOMAIN',
        payload: {
          hostname: status.hostname,
          originPattern: status.originPattern,
          tabId: tabInfo?.id
        }
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      if (tabInfo) {
        await refreshStatus(tabInfo);
        window.setTimeout(() => {
          void refreshStatus(tabInfo);
        }, 650);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.sitePermissionDenied(status.hostname));
    } finally {
      setBusy(false);
    }
  };

  const handleDisableDomain = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await sendRuntime<CustomDomainActionResponse>({
        type: 'DISABLE_CUSTOM_DOMAIN',
        payload: { hostname: status.hostname }
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      if (tabInfo) {
        await refreshStatus(tabInfo);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to disable domain');
    } finally {
      setBusy(false);
    }
  };

  const handleAllowIframeOrigin = async (iframeHost: string): Promise<void> => {
    if (busyIframeHost) return;
    setBusyIframeHost(iframeHost);
    setErrorMsg(null);
    const iframeOriginPattern = `https://${iframeHost}/*`;
    try {
      const requestPerm = getChromeUiGlobal()?.permissions?.request;
      if (typeof requestPerm === 'function') {
        const granted = await requestPerm({ origins: [iframeOriginPattern] });
        if (!granted) {
          setErrorMsg(t.sitePermissionDenied(iframeHost));
          return;
        }
      }

      const res = await sendRuntime<CustomDomainActionResponse>({
        type: 'ENABLE_CUSTOM_DOMAIN',
        payload: {
          hostname: iframeHost,
          originPattern: iframeOriginPattern,
          parentHostname: status.hostname,
          tabId: tabInfo?.id
        }
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      if (tabInfo) {
        await refreshStatus(tabInfo);
        window.setTimeout(() => {
          void refreshStatus(tabInfo);
        }, 650);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.sitePermissionDenied(iframeHost));
    } finally {
      setBusyIframeHost(null);
    }
  };

  return (
    <section
      className="mb-2.5 shrink-0 space-y-1.5 rounded-xl border px-2.5 py-2"
      style={{
        backgroundColor: 'var(--ytai-surface)',
        borderColor: status.customDomainEnabled
          ? 'rgba(var(--ytai-accent-rgb), 0.35)'
          : 'var(--ytai-border)'
      }}
    >
      {status.customDomainEnabled ? (
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
              <span
                className="truncate font-mono text-[0.6875rem] font-semibold"
                style={{ color: 'var(--ytai-text-primary)' }}
              >
                {status.hostname}
              </span>
            </div>
            <div
              className="mt-0.5 truncate text-[0.625rem]"
              style={{
                color: status.detectedPlayerName
                  ? 'var(--ytai-accent)'
                  : 'var(--ytai-text-muted, var(--ytai-text-secondary))'
              }}
            >
              {status.detectedPlayerName
                ? t.playerDetectedLabel(status.detectedPlayerName)
                : t.playerWaitingLabel}
            </div>
          </div>

          <ToggleSwitch
            checked={true}
            disabled={busy}
            ariaLabel={t.toggleSiteDomainLabel(status.hostname)}
            onChange={(nextChecked) => {
              if (!nextChecked) {
                void handleDisableDomain();
              }
            }}
          />
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <Globe
              className="h-3.5 w-3.5 shrink-0"
              style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
            />
            <span
              className="truncate font-mono text-[0.6875rem] font-medium"
              style={{ color: 'var(--ytai-text-secondary)' }}
            >
              {status.hostname}
            </span>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleEnableDomain()}
            style={{
              backgroundColor: 'var(--ytai-accent)',
              color: 'var(--ytai-accent-fg, #ffffff)'
            }}
            className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-[0.6875rem] font-semibold shadow-sm transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {busy ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Play className="h-3 w-3 fill-current" />
            )}
            <span className="max-w-[13rem] truncate">{t.enablePlayerOnSite(status.hostname)}</span>
          </button>
        </div>
      )}

      {/* Cross-origin player iframe origin grant prompt */}
      {status.customDomainEnabled &&
        !status.detectedPlayerName &&
        status.crossOriginIframeHosts.length > 0 && (
          <div
            className="flex flex-wrap items-center justify-between gap-1.5 border-t pt-1.5"
            style={{ borderColor: 'var(--ytai-border)' }}
          >
            <div
              className="flex min-w-0 items-center gap-1 text-[0.625rem]"
              style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
            >
              <ShieldAlert className="h-3 w-3 shrink-0 text-amber-400" />
              <span className="truncate">
                {t.iframeDetectedHint(status.crossOriginIframeHosts[0] ?? '')}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {status.crossOriginIframeHosts.slice(0, 2).map((iframeHost) => (
                <button
                  key={iframeHost}
                  type="button"
                  disabled={busyIframeHost !== null}
                  onClick={() => void handleAllowIframeOrigin(iframeHost)}
                  style={{
                    backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.16)',
                    borderColor: 'rgba(var(--ytai-accent-rgb), 0.35)',
                    color: 'var(--ytai-accent)'
                  }}
                  className="rounded-md border px-2 py-0.5 text-[0.625rem] font-semibold transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {busyIframeHost === iframeHost ? '...' : t.allowIframeBtn(iframeHost)}
                </button>
              ))}
            </div>
          </div>
        )}

      {errorMsg && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[0.625rem] text-rose-300">
          {errorMsg}
        </div>
      )}
    </section>
  );
}
