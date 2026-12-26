import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { Globe, Loader2, ShieldAlert } from 'lucide-react';
import type {
  ActiveTabPlayerStatus,
  ActiveTabPlayerStatusResponse,
  CustomDomainActionResponse,
  RuntimeRequest,
  ServiceDescriptor,
  UiLanguage
} from '@langai/contracts';
import { getUiStrings } from '../i18n/translations';
import { getChromeUiGlobal, type ChromeTabLike } from '../utils/chromeGlobal';
import { ToggleSwitch } from './ToggleSwitch';

export interface CurrentSiteBannerProps {
  uiLanguage: UiLanguage;
  services?: readonly ServiceDescriptor[];
}

const EMPTY_SERVICES: readonly ServiceDescriptor[] = [];

function normalizeHostname(raw: string): string {
  return raw.trim().toLowerCase().replace(/^www\./, '');
}

function matchesStaticServiceHost(
  hostname: string,
  services: readonly ServiceDescriptor[]
): boolean {
  const cleanHost = normalizeHostname(hostname);
  if (!cleanHost) return false;

  for (const svc of services) {
    if (svc.capabilities.dynamicModule) continue;
    for (const pattern of svc.hostMatches) {
      const hostMatch = pattern
        .replace(/^(?:\*|https?):\/\//i, '')
        .split('/')[0]
        ?.toLowerCase();
      if (!hostMatch || hostMatch === '*') continue;
      if (hostMatch.startsWith('*.')) {
        const base = hostMatch.slice(2);
        if (cleanHost === base || cleanHost.endsWith(`.${base}`)) {
          return true;
        }
      } else {
        const normalizedPattern = normalizeHostname(hostMatch);
        if (cleanHost === normalizedPattern || cleanHost.endsWith(`.${normalizedPattern}`)) {
          return true;
        }
      }
    }
  }
  return false;
}

function parseSupportedTabUrl(
  rawUrl: string | undefined,
  services: readonly ServiceDescriptor[]
): { hostname: string; originPattern: string; isStaticBuiltIn: boolean } | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname) return null;
    return {
      hostname,
      originPattern: `${parsed.protocol}//${hostname}/*`,
      isStaticBuiltIn: matchesStaticServiceHost(hostname, services)
    };
  } catch {
    return null;
  }
}

function sendRuntime<TRes>(request: RuntimeRequest): Promise<TRes> {
  return new Promise((resolve, reject) => {
    const runtime = getChromeUiGlobal()?.runtime;
    if (!runtime || typeof runtime.sendMessage !== 'function') {
      reject(new Error('Extension runtime unavailable'));
      return;
    }
    runtime.sendMessage<TRes>(request, (res: TRes | undefined) => {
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

function queryActiveBrowserTab(
  callback: (tab: { id?: number; url: string } | null) => void
): void {
  const tabsApi = getChromeUiGlobal()?.tabs;
  if (!tabsApi || typeof tabsApi.query !== 'function') {
    callback(null);
    return;
  }

  const pickTab = (tabs: ChromeTabLike[]): { id?: number; url: string } | null => {
    const first = tabs[0];
    const url = first?.url || first?.pendingUrl || '';
    if (!url) return null;
    return { id: first?.id, url };
  };

  tabsApi.query({ active: true, currentWindow: true }, (tabs) => {
    const current = pickTab(tabs);
    if (current && /^https?:\/\//i.test(current.url)) {
      callback(current);
      return;
    }
    // Detached tall-window popup has chrome-extension:// in currentWindow; fall back to normal browser window
    const tabsApiAgain = getChromeUiGlobal()?.tabs;
    if (!tabsApiAgain || typeof tabsApiAgain.query !== 'function') {
      callback(current);
      return;
    }
    tabsApiAgain.query({ active: true, lastFocusedWindow: true, windowType: 'normal' }, (normalTabs) => {
      callback(pickTab(normalTabs) ?? current);
    });
  });
}

export function CurrentSiteBanner({
  uiLanguage,
  services = EMPTY_SERVICES
}: CurrentSiteBannerProps): ReactElement | null {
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
      // Keep optimistic initial status if background worker is transiently unavailable
    }
  }, []);

  useEffect(() => {
    let active = true;

    queryActiveBrowserTab((tab) => {
      if (!active || !tab) return;
      const parsed = parseSupportedTabUrl(tab.url, services);
      if (!parsed || parsed.isStaticBuiltIn) {
        setStatus(null);
        return;
      }

      setTabInfo(tab);
      // Show banner immediately on any supported http(s) site while Service Worker status hydrates
      setStatus((prev) =>
        prev && prev.hostname === parsed.hostname
          ? prev
          : {
              hostname: parsed.hostname,
              originPattern: parsed.originPattern,
              supported: true,
              builtInIsStatic: false,
              customDomainEnabled: false,
              hasPermission: false,
              detectedPlayerId: null,
              detectedPlayerName: null,
              detectedServiceId: null,
              crossOriginIframeHosts: []
            }
      );
      void refreshStatus(tab);
    });

    const storageOnChanged = getChromeUiGlobal()?.storage?.onChanged;
    const handleStorageChanged = (
      changes: Record<string, { newValue?: unknown }>,
      areaName: string
    ): void => {
      if (!active || areaName !== 'local' || !changes.customDomains) return;
      queryActiveBrowserTab((tab) => {
        if (active && tab) {
          void refreshStatus(tab);
        }
      });
    };
    if (storageOnChanged && typeof storageOnChanged.addListener === 'function') {
      try {
        storageOnChanged.addListener(handleStorageChanged);
      } catch {
        // Ignore storage change listener error
      }
    }

    return () => {
      active = false;
      if (storageOnChanged && typeof storageOnChanged.removeListener === 'function') {
        try {
          storageOnChanged.removeListener(handleStorageChanged);
        } catch {
          // Ignore storage listener removal error
        }
      }
    };
  }, [refreshStatus, services]);

  if (!status || !status.supported || !status.hostname || status.builtInIsStatic) {
    return null;
  }

  const handleEnableDomain = async (): Promise<void> => {
    if (!status.originPattern || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const permissionsApi = getChromeUiGlobal()?.permissions;
      if (permissionsApi && typeof permissionsApi.request === 'function') {
        const granted = await permissionsApi.request({ origins: [status.originPattern] });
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

      setStatus((prev) =>
        prev ? { ...prev, customDomainEnabled: true, hasPermission: true } : prev
      );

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

      setStatus((prev) =>
        prev
          ? {
              ...prev,
              customDomainEnabled: false,
              hasPermission: false,
              detectedPlayerId: null,
              detectedPlayerName: null,
              crossOriginIframeHosts: []
            }
          : prev
      );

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
      const permissionsApi = getChromeUiGlobal()?.permissions;
      if (permissionsApi && typeof permissionsApi.request === 'function') {
        const granted = await permissionsApi.request({ origins: [iframeOriginPattern] });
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

  const isLegacyModuleActive =
    Boolean(status.builtInServiceId) && Boolean(status.builtInEnabled) && !status.customDomainEnabled;

  return (
    <section
      className="mb-2 shrink-0 space-y-1 rounded-xl border px-2.5 py-1.5"
      style={{
        backgroundColor: 'rgba(var(--ytai-bg-rgb), 0.35)',
        borderColor:
          status.customDomainEnabled || isLegacyModuleActive
            ? 'rgba(var(--ytai-accent-rgb), 0.3)'
            : 'var(--ytai-border)'
      }}
    >
      {status.customDomainEnabled ? (
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: 'var(--ytai-trainer-correct)' }}
            />
            <span
              className="truncate font-mono text-[0.6875rem] font-medium"
              style={{ color: 'var(--ytai-text-primary)' }}
            >
              {status.hostname}
            </span>
            <span
              className="truncate text-[0.625rem]"
              style={{
                color: status.detectedPlayerName
                  ? 'var(--ytai-accent)'
                  : 'var(--ytai-text-muted, var(--ytai-text-secondary))'
              }}
            >
              ·{' '}
              {status.detectedPlayerName
                ? t.playerDetectedLabel(status.detectedPlayerName)
                : t.playerWaitingLabel}
            </span>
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
      ) : isLegacyModuleActive ? (
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: 'var(--ytai-trainer-correct)' }}
            />
            <span
              className="truncate font-mono text-[0.6875rem] font-medium"
              style={{ color: 'var(--ytai-text-primary)' }}
            >
              {status.hostname}
            </span>
          </div>
          <span
            className="shrink-0 text-[0.625rem] font-medium"
            style={{ color: 'var(--ytai-accent)' }}
          >
            {status.detectedPlayerName
              ? t.playerDetectedLabel(status.detectedPlayerName)
              : t.builtInPlatformActive(status.builtInServiceName ?? status.builtInServiceId ?? '')}
          </span>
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
            title={t.enablePlayerOnSite(status.hostname)}
            aria-label={t.enablePlayerOnSite(status.hostname)}
            onClick={() => void handleEnableDomain()}
            style={{
              backgroundColor: 'var(--ytai-control-bg)',
              borderColor: 'var(--ytai-border)',
              color: 'var(--ytai-text-primary)'
            }}
            className="flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[0.6875rem] font-medium transition hover:border-[rgba(var(--ytai-accent-rgb),0.45)] hover:text-[var(--ytai-accent)] disabled:opacity-50 cursor-pointer"
          >
            {busy && <Loader2 className="h-3 w-3 animate-spin" />}
            <span>{t.enableSiteBtn}</span>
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
              <ShieldAlert
                className="h-3 w-3 shrink-0"
                style={{ color: 'var(--ytai-trainer-warn)' }}
              />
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
        <div
          style={{
            backgroundColor: 'rgba(var(--ytai-trainer-error-rgb), 0.14)',
            borderColor: 'rgba(var(--ytai-trainer-error-rgb), 0.34)',
            color: 'var(--ytai-trainer-error)'
          }}
          className="rounded-lg border px-2 py-1 text-[0.625rem]"
        >
          {errorMsg}
        </div>
      )}
    </section>
  );
}
