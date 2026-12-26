import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { AlertCircle, Film, Globe, Layers, Loader2, Play, X } from 'lucide-react';
import {
  POPUP_SCALE_OPTIONS,
  type AllServiceStatusesResponse,
  type CustomDomainActionResponse,
  type CustomDomainEntry,
  type CustomDomainsListResponse,
  type RuntimeRequest,
  type RuntimeResponse,
  type ServiceDescriptor,
  type ServiceModuleStatus,
  type UserSettings
} from '@langai/contracts';
import { getUiStrings } from '../../i18n/translations';
import { getChromeUiGlobal } from '../../utils/chromeGlobal';
import { ToggleSwitch } from '../ToggleSwitch';
import {
  accentBtnStyle,
  activePillStyle,
  mutedTextStyle,
  primaryTextStyle,
  sectionCardStyle,
  segmentedTrackStyle,
  statusErrorStyle,
  statusSuccessStyle
} from './styles';

export interface GeneralTabProps {
  settings: UserSettings;
  services: readonly ServiceDescriptor[];
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
}

const CATCH_ALL_PATTERNS = new Set(['<all_urls>', '*://*/*', 'https://*/*', 'http://*/*']);

function formatServiceHosts(svc: ServiceDescriptor): string {
  const labels: string[] = [];
  for (const pattern of svc.hostMatches) {
    if (CATCH_ALL_PATTERNS.has(pattern.trim())) continue;
    const host = pattern
      .replace(/^(?:\*|https?):\/\//i, '')
      .split('/')[0]
      ?.replace(/^\*\./, '');
    if (host && !labels.includes(host)) {
      labels.push(host);
    }
  }
  return labels.slice(0, 3).join(', ');
}

function hasChromeRuntime(): boolean {
  return typeof getChromeUiGlobal()?.runtime?.sendMessage === 'function';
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

export function GeneralTab({
  settings,
  services,
  onUpdateSettings
}: GeneralTabProps): ReactElement {
  const t = getUiStrings(settings.uiLanguage);

  const [serviceStatuses, setServiceStatuses] = useState<Record<string, ServiceModuleStatus>>({});
  const [busyServiceId, setBusyServiceId] = useState<string | null>(null);
  const [serviceErrors, setServiceErrors] = useState<Record<string, string>>({});
  const [customDomains, setCustomDomains] = useState<CustomDomainEntry[]>([]);
  const [removingDomain, setRemovingDomain] = useState<string | null>(null);
  const [domainError, setDomainError] = useState<string | null>(null);

  const loadCustomDomains = useCallback(async (): Promise<CustomDomainEntry[]> => {
    if (hasChromeRuntime()) {
      try {
        const res = await sendRuntime<CustomDomainsListResponse>({ type: 'GET_CUSTOM_DOMAINS' });
        if (res.ok && Array.isArray(res.data)) {
          return res.data.filter((d) => d.enabled !== false);
        }
      } catch {
        // Fall through to storage fallback
      }
    }

    const chromeLocal = getChromeUiGlobal()?.storage?.local;
    if (chromeLocal && typeof chromeLocal.get === 'function') {
      try {
        const stored = await chromeLocal.get('customDomains');
        const raw = stored.customDomains;
        if (Array.isArray(raw)) {
          return (raw as CustomDomainEntry[]).filter(
            (d) => d && typeof d.hostname === 'string' && d.enabled !== false
          );
        }
      } catch {
        // Ignore storage read failure
      }
    }

    return [];
  }, []);

  useEffect(() => {
    let active = true;

    if (hasChromeRuntime()) {
      void sendRuntime<AllServiceStatusesResponse>({ type: 'GET_ALL_SERVICE_STATUSES' })
        .then((res) => {
          if (active && res.ok) {
            setServiceStatuses(res.data);
          }
        })
        .catch(() => undefined);
    }

    void loadCustomDomains().then((domains) => {
      if (active) {
        setCustomDomains(domains);
      }
    });

    const storageOnChanged = getChromeUiGlobal()?.storage?.onChanged;
    const handleStorageChanged = (
      changes: Record<string, { newValue?: unknown }>,
      areaName: string
    ): void => {
      if (!active || areaName !== 'local' || !changes.customDomains) return;
      void loadCustomDomains().then((domains) => {
        if (active) {
          setCustomDomains(domains);
        }
      });
    };
    if (storageOnChanged && typeof storageOnChanged.addListener === 'function') {
      try {
        storageOnChanged.addListener(handleStorageChanged);
      } catch {
        // Ignore storage listener error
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
  }, [loadCustomDomains]);

  const handleRemoveCustomDomain = async (hostname: string): Promise<void> => {
    if (removingDomain) return;
    setRemovingDomain(hostname);
    setDomainError(null);
    try {
      const res = await sendRuntime<CustomDomainActionResponse>({
        type: 'DISABLE_CUSTOM_DOMAIN',
        payload: { hostname }
      });
      if (!res.ok) {
        setDomainError(res.error || t.removeSiteFailed(hostname));
        return;
      }
      setCustomDomains(res.data.domains.filter((d) => d.enabled !== false));
    } catch (err: unknown) {
      setDomainError(err instanceof Error ? err.message : t.removeSiteFailed(hostname));
    } finally {
      setRemovingDomain(null);
    }
  };

  const handleToggleService = async (
    svc: ServiceDescriptor,
    checked: boolean
  ): Promise<void> => {
    setBusyServiceId(svc.id);
    setServiceErrors((prev) => {
      const next = { ...prev };
      delete next[svc.id];
      return next;
    });

    try {
      if (checked) {
        const serviceOrigins = [
          ...svc.hostMatches,
          ...(svc.playerIframeMatches ?? [])
        ];
        const origins =
          serviceOrigins.length > 0 ? Array.from(new Set(serviceOrigins)) : ['*://*/*'];
        const permissionsApi = getChromeUiGlobal()?.permissions;
        const granted =
          permissionsApi && typeof permissionsApi.request === 'function'
            ? await permissionsApi.request({ origins })
            : true;

        if (!granted) {
          setServiceErrors((prev) => ({
            ...prev,
            [svc.id]: t.servicePermissionDenied(svc.name)
          }));
          return;
        }

        if (hasChromeRuntime()) {
          const res = await sendRuntime<RuntimeResponse<unknown>>({
            type: 'ENABLE_SERVICE_MODULE',
            payload: { serviceId: svc.id }
          });
          if (!res.ok) {
            throw new Error(res.error);
          }
        }

        await onUpdateSettings({
          enabledServices: {
            ...settings.enabledServices,
            [svc.id]: true
          }
        });

        setServiceStatuses((prev) => ({
          ...prev,
          [svc.id]: {
            serviceId: svc.id,
            enabled: true,
            hasPermission: true,
            registered: true
          }
        }));

        if (hasChromeRuntime()) {
          void sendRuntime<RuntimeResponse<unknown>>({
            type: 'INJECT_MAIN_INTERCEPTOR',
            payload: { serviceId: svc.id }
          }).catch(() => undefined);
        }
      } else {
        if (hasChromeRuntime()) {
          const res = await sendRuntime<RuntimeResponse<unknown>>({
            type: 'DISABLE_SERVICE_MODULE',
            payload: { serviceId: svc.id }
          });
          if (!res.ok) {
            throw new Error(res.error);
          }
        }

        await onUpdateSettings({
          enabledServices: {
            ...settings.enabledServices,
            [svc.id]: false
          }
        });

        setServiceStatuses((prev) => ({
          ...prev,
          [svc.id]: {
            serviceId: svc.id,
            enabled: false,
            hasPermission: prev[svc.id]?.hasPermission ?? true,
            registered: false
          }
        }));
      }
    } catch (err: unknown) {
      setServiceErrors((prev) => ({
        ...prev,
        [svc.id]: err instanceof Error ? err.message : t.serviceToggleFailed(svc.name)
      }));
    } finally {
      setBusyServiceId(null);
    }
  };

  return (
    <>
      {/* App Language + Widget Zoom */}
      <section className="space-y-2.5 rounded-2xl border p-3" style={sectionCardStyle}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Globe className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ytai-accent)' }} />
            <span className="truncate font-semibold" style={primaryTextStyle}>
              {t.appLanguageTitle}
            </span>
          </div>
          <div
            className="grid shrink-0 grid-cols-2 gap-1 rounded-xl border p-0.5"
            style={segmentedTrackStyle}
          >
            {(
              [
                { id: 'en' as const, label: 'English' },
                { id: 'uk' as const, label: 'Українська' }
              ] as const
            ).map((opt) => {
              const active = (settings.uiLanguage ?? 'en') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void onUpdateSettings({ uiLanguage: opt.id })}
                  style={active ? accentBtnStyle : mutedTextStyle}
                  className={`rounded-lg px-2.5 py-1 text-[0.6875rem] font-semibold transition cursor-pointer ${
                    active ? 'shadow-sm' : 'hover:bg-[rgba(var(--ytai-accent-rgb),0.14)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          className="flex items-center justify-between gap-2 border-t pt-2.5"
          style={{ borderColor: 'var(--ytai-border)' }}
        >
          <span className="truncate font-semibold" style={primaryTextStyle}>
            {t.popupScaleTitle}
          </span>
          <div
            className="grid shrink-0 grid-cols-4 gap-1 rounded-xl border p-0.5"
            style={segmentedTrackStyle}
          >
            {POPUP_SCALE_OPTIONS.map((scaleVal) => {
              const active = Math.abs((settings.popupScale ?? 1) - scaleVal) < 0.01;
              return (
                <button
                  key={scaleVal}
                  type="button"
                  onClick={() => void onUpdateSettings({ popupScale: scaleVal })}
                  style={active ? activePillStyle : mutedTextStyle}
                  className={`rounded-lg px-2 py-1 font-mono text-[0.625rem] transition cursor-pointer ${
                    active ? 'font-bold shadow-sm' : 'hover:bg-[rgba(var(--ytai-accent-rgb),0.14)]'
                  }`}
                >
                  {Math.round(scaleVal * 100)}%
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Platforms & Sites (flat single-container list with hairline dividers) */}
      <section className="rounded-2xl border px-3 py-2.5" style={sectionCardStyle}>
        <div className="mb-1.5 flex items-center justify-between">
          <span
            className="text-[0.6875rem] font-semibold uppercase tracking-wider"
            style={mutedTextStyle}
          >
            {t.platformsAndSites}
          </span>
        </div>

        <div className="divide-y" style={{ borderColor: 'var(--ytai-border)' }}>
          {services.map((svc) => {
            const status = serviceStatuses[svc.id];
            const isDynamic = svc.capabilities.dynamicModule;
            const isEnabled = isDynamic
              ? Boolean(settings.enabledServices?.[svc.id] ?? status?.enabled ?? false)
              : true;
            const isBusy = busyServiceId === svc.id;
            const svcError = serviceErrors[svc.id];
            const hostSummary = formatServiceHosts(svc);

            return (
              <div
                key={svc.id}
                className="space-y-1.5 py-2 first:pt-1"
                style={{ borderColor: 'var(--ytai-border)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                      style={{
                        backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.14)',
                        color: 'var(--ytai-accent)'
                      }}
                    >
                      {isDynamic ? (
                        <Film className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-semibold" style={primaryTextStyle}>
                          {svc.name}
                        </span>
                        {isEnabled ? (
                          <span
                            title={status?.registered ? `${svc.name} registered` : undefined}
                            style={statusSuccessStyle}
                            className="inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[0.625rem] font-semibold"
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: 'var(--ytai-trainer-correct)' }}
                            />
                            {isDynamic ? t.activeBadge : t.builtInBadge}
                          </span>
                        ) : (
                          <span
                            className="shrink-0 rounded border px-1.5 py-0.5 text-[0.625rem]"
                            style={{
                              backgroundColor: 'var(--ytai-control-bg)',
                              borderColor: 'var(--ytai-border)',
                              color: 'var(--ytai-text-muted, var(--ytai-text-secondary))'
                            }}
                          >
                            {t.disabledBadge}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[0.625rem]" style={mutedTextStyle}>
                        {isDynamic ? t.dynamicServiceDesc(hostSummary) : t.builtInServiceDesc}
                      </p>
                    </div>
                  </div>

                  {isDynamic && (
                    <ToggleSwitch
                      checked={isEnabled}
                      disabled={isBusy}
                      ariaLabel={svc.name}
                      onChange={(checked) => void handleToggleService(svc, checked)}
                    />
                  )}
                </div>

                {svcError && (
                  <div
                    role="alert"
                    style={statusErrorStyle}
                    className="flex items-center gap-1.5 rounded-lg border p-2 text-[0.625rem]"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{svcError}</span>
                  </div>
                )}
              </div>
            );
          })}

          {/* Universal Player Engine */}
          <div className="py-2" style={{ borderColor: 'var(--ytai-border)' }}>
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                style={{
                  backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.14)',
                  color: 'var(--ytai-accent)'
                }}
              >
                <Layers className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-semibold" style={primaryTextStyle}>
                    {t.universalEngineTitle}
                  </span>
                  <span
                    style={statusSuccessStyle}
                    className="inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[0.625rem] font-semibold"
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: 'var(--ytai-trainer-correct)' }}
                    />
                    {t.activeBadge}
                  </span>
                </div>
                <p className="truncate text-[0.625rem]" style={mutedTextStyle}>
                  {t.universalEngineDesc}
                </p>
              </div>
            </div>
          </div>

          {/* Enabled Custom Sites */}
          <div className="pt-2.5" style={{ borderColor: 'var(--ytai-border)' }}>
            <div className="mb-1.5 flex items-center justify-between">
              <span
                className="text-[0.625rem] font-semibold uppercase tracking-wider"
                style={mutedTextStyle}
              >
                {t.enabledSitesTitle}
              </span>
              {customDomains.length > 0 && (
                <span className="font-mono text-[0.625rem]" style={mutedTextStyle}>
                  {customDomains.length}
                </span>
              )}
            </div>

            {customDomains.length === 0 ? (
              <p className="text-[0.6875rem] leading-snug" style={mutedTextStyle}>
                {t.noCustomSitesHint}
              </p>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--ytai-border)' }}>
                {customDomains.map((entry) => {
                  const isRemoving = removingDomain === entry.hostname;
                  return (
                    <div
                      key={entry.hostname}
                      className="flex items-center justify-between gap-2 py-1.5 first:pt-0.5 last:pb-0"
                      style={{ borderColor: 'var(--ytai-border)' }}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <Globe
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: 'var(--ytai-text-muted, var(--ytai-text-secondary))' }}
                        />
                        <span
                          title={entry.originPattern}
                          className="truncate font-mono text-[0.6875rem] font-medium"
                          style={primaryTextStyle}
                        >
                          {entry.hostname}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={removingDomain !== null}
                        aria-label={t.removeSiteAria(entry.hostname)}
                        onClick={() => void handleRemoveCustomDomain(entry.hostname)}
                        style={{
                          borderColor: 'var(--ytai-border)',
                          color: 'var(--ytai-text-secondary)'
                        }}
                        className="ytai-danger-hover flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[0.6875rem] font-medium transition disabled:opacity-50 cursor-pointer"
                      >
                        {isRemoving ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <X className="h-3 w-3" />
                        )}
                        <span>{t.removeSiteBtn}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {domainError && (
              <div
                role="alert"
                style={statusErrorStyle}
                className="mt-1.5 flex items-center gap-1.5 rounded-lg border p-2 text-[0.625rem]"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{domainError}</span>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
