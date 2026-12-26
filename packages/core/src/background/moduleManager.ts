import type {
  CustomDomainEntry,
  ServiceModuleStatus,
  ServicePlugin
} from '@langai/contracts';
import {
  STORAGE_LOCK_NAME,
  getSettings,
  saveSettings,
  withStorageLock
} from '@langai/storage';

export const CUSTOM_DOMAINS_STORAGE_KEY = 'customDomains';
export const UNIVERSAL_CONTENT_SCRIPT_PATH = 'assets/content-universal.js';
export const UNIVERSAL_INTERCEPTOR_SCRIPT_PATH = 'assets/interceptor-universal.js';

const FORBIDDEN_GLOBAL_PATTERNS = new Set([
  '<all_urls>',
  '*://*/*',
  'https://*/*',
  'http://*/*'
]);

export function isForbiddenGlobalPattern(pattern: string): boolean {
  const clean = pattern.trim().toLowerCase();
  if (!clean) return true;
  if (FORBIDDEN_GLOBAL_PATTERNS.has(clean)) return true;
  if (/^(?:\*|https?):\/\/\*(?:\/.*)?$/i.test(clean)) {
    return true;
  }
  return false;
}

export function normalizeMirrorToMatchPatterns(mirror: string): string[] {
  const raw = mirror.trim();
  if (!raw || isForbiddenGlobalPattern(raw)) {
    return [];
  }

  const hasScheme = /^(?:\*|https?):\/\//i.test(raw);
  if (hasScheme) {
    const match = raw.match(/^(\*|https?):\/\/([^/?#]+)(\/.*)?$/i);
    if (!match) return [];
    const scheme = match[1].toLowerCase();
    const host = match[2].toLowerCase();
    if (!host || host === '*' || host === '*.*') return [];
    const path = match[3] && match[3].startsWith('/') ? match[3] : '/*';
    const candidate = `${scheme}://${host}${path}`;
    return isForbiddenGlobalPattern(candidate) ? [] : [candidate];
  }

  const hostOnly = raw
    .replace(/^\/+/, '')
    .split('/')[0]
    ?.split('?')[0]
    ?.split('#')[0]
    ?.toLowerCase();

  if (!hostOnly || hostOnly === '*' || hostOnly === '*.*') {
    return [];
  }

  if (hostOnly.startsWith('*.')) {
    const base = hostOnly.slice(2);
    if (!/^[a-z0-9.-]+$/.test(base) || !base.includes('.')) {
      return [];
    }
    return [`*://${hostOnly}/*`, `*://${base}/*`];
  }

  if (!/^[a-z0-9.-]+$/.test(hostOnly)) {
    return [];
  }

  return [`*://${hostOnly}/*`, `*://*.${hostOnly}/*`];
}

export function normalizeCustomDomainHostname(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || isForbiddenGlobalPattern(trimmed)) {
    return null;
  }

  let hostname = '';
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return null;
      }
      hostname = parsed.hostname.toLowerCase();
    } catch {
      return null;
    }
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    return null;
  } else {
    hostname = trimmed
      .replace(/^\/+/, '')
      .split('/')[0]
      ?.split('?')[0]
      ?.split('#')[0]
      ?.split(':')[0]
      ?.toLowerCase() ?? '';
  }

  if (!hostname || hostname.includes('*') || !/^[a-z0-9.-]+$/.test(hostname)) {
    return null;
  }
  if (hostname.startsWith('.') || hostname.endsWith('.') || hostname.includes('..')) {
    return null;
  }

  return hostname;
}

export function toCustomDomainOriginPattern(
  rawHostOrUrl: string,
  preferredProtocol?: 'https:' | 'http:'
): string | null {
  const trimmed = rawHostOrUrl.trim();
  const hostname = normalizeCustomDomainHostname(trimmed);
  if (!hostname) return null;

  let protocol: 'https:' | 'http:' = preferredProtocol ?? 'https:';
  if (/^http:\/\//i.test(trimmed)) {
    protocol = 'http:';
  } else if (/^https:\/\//i.test(trimmed)) {
    protocol = 'https:';
  }

  const pattern = `${protocol}//${hostname}/*`;
  return isForbiddenGlobalPattern(pattern) ? null : pattern;
}

export function getScriptIdsForCustomDomain(hostname: string): {
  contentScriptId: string;
  interceptorScriptId: string;
  allIds: string[];
} {
  const clean = normalizeCustomDomainHostname(hostname) ?? hostname.toLowerCase().replace(/[^a-z0-9.-]/g, '');
  const contentScriptId = `content-universal-${clean}`;
  const interceptorScriptId = `interceptor-universal-${clean}`;
  return {
    contentScriptId,
    interceptorScriptId,
    allIds: [interceptorScriptId, contentScriptId]
  };
}

export function getBundlePathsForService(service: ServicePlugin): {
  contentScriptPath: string;
  mainWorldInterceptorPath: string | null;
} {
  return {
    contentScriptPath: `assets/content-${service.id}.js`,
    mainWorldInterceptorPath: service.needsMainWorldInterceptor
      ? `assets/interceptor-${service.id}.js`
      : null
  };
}

function getScriptIdsForService(service: ServicePlugin): {
  contentScriptId: string;
  interceptorScriptId: string | null;
  allIds: string[];
} {
  const contentScriptId = `content-${service.id}`;
  const interceptorScriptId = service.needsMainWorldInterceptor
    ? `interceptor-${service.id}`
    : null;
  const allIds = interceptorScriptId
    ? [interceptorScriptId, contentScriptId]
    : [contentScriptId];
  return { contentScriptId, interceptorScriptId, allIds };
}

export function collectServiceMatchPatterns(
  service: ServicePlugin,
  customMirrors: readonly string[] = []
): string[] {
  const patterns: string[] = [];
  const seen = new Set<string>();

  const addPattern = (p: string): void => {
    const trimmed = p.trim();
    if (!trimmed || isForbiddenGlobalPattern(trimmed) || seen.has(trimmed)) return;
    seen.add(trimmed);
    patterns.push(trimmed);
  };

  for (const hostMatch of service.hostMatches) {
    addPattern(hostMatch);
  }
  if (service.playerIframeMatches) {
    for (const iframeMatch of service.playerIframeMatches) {
      addPattern(iframeMatch);
    }
  }
  if (service.capabilities.dynamicModule) {
    for (const mirror of customMirrors) {
      for (const normalized of normalizeMirrorToMatchPatterns(mirror)) {
        addPattern(normalized);
      }
    }
  }

  return patterns;
}

interface EnableCustomDomainOptions {
  originPattern?: string;
  requestPermission?: boolean;
  parentHostname?: string;
  tabId?: number;
}

interface EnableCustomDomainResult {
  success: boolean;
  entry?: CustomDomainEntry;
  domains: CustomDomainEntry[];
  error?: string;
}

interface DisableCustomDomainResult {
  success: boolean;
  domains: CustomDomainEntry[];
  permissionRevoked: boolean;
}

export interface ModuleManager {
  getServices(): readonly ServicePlugin[];
  getServiceMatchPatterns(serviceId: string, customMirrors?: readonly string[]): string[];
  requestServicePermissions(serviceId: string): Promise<boolean>;
  hasServicePermissions(serviceId: string): Promise<boolean>;
  isServiceScriptRegistered(serviceId: string): Promise<boolean>;
  enableService(serviceId: string): Promise<{ success: boolean; error?: string }>;
  disableService(serviceId: string): Promise<{ success: boolean }>;
  getServiceStatus(serviceId: string): Promise<ServiceModuleStatus>;
  getAllServiceStatuses(): Promise<Record<string, ServiceModuleStatus>>;
  syncAllServices(): Promise<Record<string, ServiceModuleStatus>>;
  reinjectStaticServices(): Promise<void>;
  getCustomDomains(): Promise<CustomDomainEntry[]>;
  enableCustomDomain(
    hostnameOrUrl: string,
    options?: EnableCustomDomainOptions
  ): Promise<EnableCustomDomainResult>;
  disableCustomDomain(hostnameOrUrl: string): Promise<DisableCustomDomainResult>;
  syncCustomDomains(): Promise<CustomDomainEntry[]>;
}

export function createModuleManager(services: readonly ServicePlugin[]): ModuleManager {
  const serviceMap = new Map<string, ServicePlugin>(services.map((s) => [s.id, s]));

  async function getGrantedPatternsForService(
    service: ServicePlugin,
    customMirrors: readonly string[]
  ): Promise<string[]> {
    const desired = collectServiceMatchPatterns(service, customMirrors);
    if (desired.length === 0) return [];
    if (typeof chrome === 'undefined' || !chrome.permissions?.contains) {
      return [];
    }

    try {
      const hasAll = await chrome.permissions.contains({ origins: desired });
      if (hasAll) {
        return desired;
      }
    } catch {
      // Fall through to per-origin checks
    }

    const granted: string[] = [];
    for (const origin of desired) {
      if (isForbiddenGlobalPattern(origin)) continue;
      try {
        const ok = await chrome.permissions.contains({ origins: [origin] });
        if (ok) {
          granted.push(origin);
        }
      } catch {
        // Ignore invalid origin checks
      }
    }
    return granted;
  }

  async function unregisterServiceScripts(service: ServicePlugin): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.scripting?.unregisterContentScripts) {
      return;
    }
    const { allIds } = getScriptIdsForService(service);
    try {
      await chrome.scripting.unregisterContentScripts({ ids: allIds });
    } catch {
      // Ignore if scripts were not registered
    }
  }

  async function registerServiceScripts(
    service: ServicePlugin,
    matches: readonly string[]
  ): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.scripting?.registerContentScripts) {
      throw new Error('chrome.scripting not supported');
    }

    const safeMatches = matches.filter((m) => !isForbiddenGlobalPattern(m));
    if (safeMatches.length === 0) {
      throw new Error(`No valid non-global host patterns for service "${service.id}"`);
    }

    await unregisterServiceScripts(service);

    const { contentScriptId, interceptorScriptId } = getScriptIdsForService(service);
    const { contentScriptPath, mainWorldInterceptorPath } = getBundlePathsForService(service);
    const allFrames = Boolean(service.allFrames);

    const scripts: chrome.scripting.RegisteredContentScript[] = [];
    if (interceptorScriptId && mainWorldInterceptorPath) {
      scripts.push({
        id: interceptorScriptId,
        js: [mainWorldInterceptorPath],
        matches: safeMatches,
        world: 'MAIN',
        runAt: 'document_start',
        allFrames,
        persistAcrossSessions: true
      });
    }

    scripts.push({
      id: contentScriptId,
      js: [contentScriptPath],
      matches: safeMatches,
      world: 'ISOLATED',
      runAt: 'document_idle',
      allFrames,
      persistAcrossSessions: true
    });

    await chrome.scripting.registerContentScripts(scripts);
  }

  async function hasServicePermissions(serviceId: string): Promise<boolean> {
    const service = serviceMap.get(serviceId);
    if (!service) return false;
    if (!service.capabilities.dynamicModule) return true;

    const settings = await getSettings();
    const granted = await getGrantedPatternsForService(service, settings.customMirrors);
    return granted.length > 0;
  }

  async function isServiceScriptRegistered(serviceId: string): Promise<boolean> {
    const service = serviceMap.get(serviceId);
    if (!service) return false;
    if (!service.capabilities.dynamicModule) return true;
    if (typeof chrome === 'undefined' || !chrome.scripting?.getRegisteredContentScripts) {
      return false;
    }

    const { allIds } = getScriptIdsForService(service);
    try {
      const scripts = await chrome.scripting.getRegisteredContentScripts({ ids: allIds });
      return scripts.length > 0;
    } catch {
      return false;
    }
  }

  async function requestServicePermissions(serviceId: string): Promise<boolean> {
    const service = serviceMap.get(serviceId);
    if (!service) return false;
    if (!service.capabilities.dynamicModule) return true;
    if (typeof chrome === 'undefined' || !chrome.permissions?.request) {
      return false;
    }

    const settings = await getSettings();
    const targets = collectServiceMatchPatterns(service, settings.customMirrors);
    if (targets.length === 0) return false;

    try {
      return await chrome.permissions.request({ origins: targets });
    } catch {
      return false;
    }
  }

  async function enableService(
    serviceId: string
  ): Promise<{ success: boolean; error?: string }> {
    const service = serviceMap.get(serviceId);
    if (!service) {
      return { success: false, error: `Unknown service: ${serviceId}` };
    }

    const settings = await getSettings();

    if (!service.capabilities.dynamicModule) {
      await saveSettings({
        enabledServices: {
          ...settings.enabledServices,
          [service.id]: true
        }
      });
      return { success: true };
    }

    const grantedMatches = await getGrantedPatternsForService(
      service,
      settings.customMirrors
    );
    if (grantedMatches.length === 0) {
      return {
        success: false,
        error: `Host permissions not granted for service "${service.id}"`
      };
    }

    try {
      await registerServiceScripts(service, grantedMatches);
      await saveSettings({
        enabledServices: {
          ...settings.enabledServices,
          [service.id]: true
        }
      });
      return { success: true };
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : `Failed to register scripts for ${service.id}`;
      return { success: false, error: message };
    }
  }

  async function disableService(serviceId: string): Promise<{ success: boolean }> {
    const service = serviceMap.get(serviceId);
    if (service?.capabilities.dynamicModule) {
      await unregisterServiceScripts(service);
    }

    const settings = await getSettings();
    await saveSettings({
      enabledServices: {
        ...settings.enabledServices,
        [serviceId]: false
      }
    });
    return { success: true };
  }

  async function getServiceStatus(serviceId: string): Promise<ServiceModuleStatus> {
    const service = serviceMap.get(serviceId);
    const settings = await getSettings();
    if (!service) {
      return {
        serviceId,
        enabled: false,
        hasPermission: false,
        registered: false
      };
    }

    if (!service.capabilities.dynamicModule) {
      return {
        serviceId: service.id,
        enabled: settings.enabledServices?.[service.id] !== false,
        hasPermission: true,
        registered: true
      };
    }

    const hasPermission = await hasServicePermissions(service.id);
    const registered = await isServiceScriptRegistered(service.id);
    return {
      serviceId: service.id,
      enabled: Boolean(settings.enabledServices?.[service.id]),
      hasPermission,
      registered
    };
  }

  async function syncAllServices(): Promise<Record<string, ServiceModuleStatus>> {
    const settings = await getSettings();
    const enabledMap = { ...settings.enabledServices };
    let settingsDirty = false;
    const statuses: Record<string, ServiceModuleStatus> = {};

    for (const service of services) {
      if (!service.capabilities.dynamicModule) {
        statuses[service.id] = {
          serviceId: service.id,
          enabled: enabledMap[service.id] !== false,
          hasPermission: true,
          registered: true
        };
        continue;
      }

      const wantEnabled = Boolean(enabledMap[service.id]);
      const grantedMatches = await getGrantedPatternsForService(
        service,
        settings.customMirrors
      );
      const hasPermission = grantedMatches.length > 0;
      let registered = await isServiceScriptRegistered(service.id);

      if (wantEnabled) {
        if (hasPermission) {
          try {
            await registerServiceScripts(service, grantedMatches);
            registered = true;
          } catch {
            registered = false;
          }
          statuses[service.id] = {
            serviceId: service.id,
            enabled: true,
            hasPermission: true,
            registered
          };
        } else {
          await unregisterServiceScripts(service);
          enabledMap[service.id] = false;
          settingsDirty = true;
          statuses[service.id] = {
            serviceId: service.id,
            enabled: false,
            hasPermission: false,
            registered: false
          };
        }
      } else {
        if (registered) {
          await unregisterServiceScripts(service);
          registered = false;
        }
        statuses[service.id] = {
          serviceId: service.id,
          enabled: false,
          hasPermission,
          registered
        };
      }
    }

    if (settingsDirty) {
      await saveSettings({ enabledServices: enabledMap });
    }

    await syncCustomDomains();

    // Unregister any orphaned scripts left behind by removed legacy service modules
    if (
      typeof chrome !== 'undefined' &&
      chrome.scripting?.getRegisteredContentScripts &&
      chrome.scripting?.unregisterContentScripts
    ) {
      try {
        const knownServiceScriptIds = new Set<string>();
        for (const service of services) {
          for (const id of getScriptIdsForService(service).allIds) {
            knownServiceScriptIds.add(id);
          }
        }
        const registeredScripts = await chrome.scripting.getRegisteredContentScripts();
        const orphanedIds = registeredScripts
          .map((s) => s.id)
          .filter(
            (id) =>
              !knownServiceScriptIds.has(id) &&
              !id.startsWith('content-universal-') &&
              !id.startsWith('interceptor-universal-')
          );
        if (orphanedIds.length > 0) {
          await chrome.scripting.unregisterContentScripts({ ids: orphanedIds });
        }
      } catch {
        // Ignore cleanup errors if scripting API is unavailable
      }
    }

    return statuses;
  }

  async function readCustomDomains(): Promise<CustomDomainEntry[]> {
    if (typeof chrome === 'undefined' || !chrome.storage?.local?.get) {
      return [];
    }
    try {
      const result = await chrome.storage.local.get(CUSTOM_DOMAINS_STORAGE_KEY);
      const raw = result[CUSTOM_DOMAINS_STORAGE_KEY];
      if (!Array.isArray(raw)) return [];
      const out: CustomDomainEntry[] = [];
      for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Partial<CustomDomainEntry>;
        const hostname =
          typeof rec.hostname === 'string'
            ? normalizeCustomDomainHostname(rec.hostname)
            : null;
        if (!hostname) continue;
        const originPattern =
          typeof rec.originPattern === 'string' && !isForbiddenGlobalPattern(rec.originPattern)
            ? rec.originPattern
            : toCustomDomainOriginPattern(hostname);
        if (!originPattern) continue;
        out.push({
          hostname,
          originPattern,
          enabled: rec.enabled !== false,
          addedAt: typeof rec.addedAt === 'string' ? rec.addedAt : new Date().toISOString(),
          ...(typeof rec.parentHostname === 'string' && rec.parentHostname.trim()
            ? { parentHostname: rec.parentHostname.trim().toLowerCase() }
            : {})
        });
      }
      return out;
    } catch {
      return [];
    }
  }

  async function writeCustomDomains(entries: CustomDomainEntry[]): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.storage?.local?.set) {
      return;
    }
    await chrome.storage.local.set({ [CUSTOM_DOMAINS_STORAGE_KEY]: entries });
  }

  async function unregisterUniversalScriptsForDomain(hostname: string): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.scripting?.unregisterContentScripts) {
      return;
    }
    const { allIds } = getScriptIdsForCustomDomain(hostname);
    try {
      await chrome.scripting.unregisterContentScripts({ ids: allIds });
    } catch {
      // Ignore if scripts were not registered
    }
  }

  async function registerUniversalScriptsForDomain(
    hostname: string,
    originPattern: string
  ): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.scripting?.registerContentScripts) {
      throw new Error('chrome.scripting not supported');
    }
    if (isForbiddenGlobalPattern(originPattern)) {
      throw new Error(`Forbidden global origin pattern: ${originPattern}`);
    }

    await unregisterUniversalScriptsForDomain(hostname);

    const { contentScriptId, interceptorScriptId } = getScriptIdsForCustomDomain(hostname);
    const scripts: chrome.scripting.RegisteredContentScript[] = [
      {
        id: interceptorScriptId,
        js: [UNIVERSAL_INTERCEPTOR_SCRIPT_PATH],
        matches: [originPattern],
        world: 'MAIN',
        runAt: 'document_start',
        allFrames: true,
        persistAcrossSessions: true
      },
      {
        id: contentScriptId,
        js: [UNIVERSAL_CONTENT_SCRIPT_PATH],
        matches: [originPattern],
        world: 'ISOLATED',
        runAt: 'document_idle',
        allFrames: true,
        persistAcrossSessions: true
      }
    ];

    await chrome.scripting.registerContentScripts(scripts);
  }

  async function injectUniversalIntoTab(tabId: number): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.scripting?.executeScript) {
      return;
    }
    try {
      await chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        world: 'MAIN',
        files: [UNIVERSAL_INTERCEPTOR_SCRIPT_PATH]
      });
    } catch {
      // Ignore restricted frames
    }
    try {
      await chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        world: 'ISOLATED',
        files: [UNIVERSAL_CONTENT_SCRIPT_PATH]
      });
    } catch {
      // Ignore restricted frames
    }
  }

  function isHostnameCoveredByStaticService(hostname: string): boolean {
    const cleanHost = hostname.trim().toLowerCase().replace(/^www\./, '');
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
          const base = hostMatch.slice(2).replace(/^www\./, '');
          if (cleanHost === base || cleanHost.endsWith(`.${base}`)) {
            return true;
          }
        } else {
          const normalizedPattern = hostMatch.replace(/^www\./, '');
          if (cleanHost === normalizedPattern || cleanHost.endsWith(`.${normalizedPattern}`)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  async function enableCustomDomain(
    hostnameOrUrl: string,
    options: EnableCustomDomainOptions = {}
  ): Promise<EnableCustomDomainResult> {
    const hostname = normalizeCustomDomainHostname(hostnameOrUrl);
    if (!hostname) {
      return {
        success: false,
        domains: await readCustomDomains(),
        error: `Invalid domain: ${hostnameOrUrl}`
      };
    }

    if (isHostnameCoveredByStaticService(hostname)) {
      return {
        success: false,
        domains: await readCustomDomains(),
        error: `Built-in dedicated service already handles ${hostname}`
      };
    }

    const originPattern =
      options.originPattern && !isForbiddenGlobalPattern(options.originPattern)
        ? options.originPattern.trim()
        : toCustomDomainOriginPattern(hostnameOrUrl);
    if (!originPattern) {
      return {
        success: false,
        domains: await readCustomDomains(),
        error: `Invalid origin pattern for domain: ${hostname}`
      };
    }

    let hasPermission = false;
    if (typeof chrome !== 'undefined' && chrome.permissions?.contains) {
      try {
        hasPermission = await chrome.permissions.contains({ origins: [originPattern] });
      } catch {
        hasPermission = false;
      }
    }

    if (!hasPermission && options.requestPermission !== false) {
      if (typeof chrome !== 'undefined' && chrome.permissions?.request) {
        try {
          hasPermission = await chrome.permissions.request({ origins: [originPattern] });
        } catch {
          hasPermission = false;
        }
      }
    }

    if (!hasPermission) {
      return {
        success: false,
        domains: await readCustomDomains(),
        error: `Host permission denied for ${originPattern}`
      };
    }

    try {
      await registerUniversalScriptsForDomain(hostname, originPattern);
    } catch (err: unknown) {
      return {
        success: false,
        domains: await readCustomDomains(),
        error: err instanceof Error ? err.message : `Failed to register universal scripts for ${hostname}`
      };
    }

    const parentHost = options.parentHostname
      ? normalizeCustomDomainHostname(options.parentHostname) ?? undefined
      : undefined;

    const { entry, domains } = await withStorageLock(STORAGE_LOCK_NAME, async () => {
      const existing = await readCustomDomains();
      const prev = existing.find((d) => d.hostname === hostname);
      const nextEntry: CustomDomainEntry = {
        hostname,
        originPattern,
        enabled: true,
        addedAt: prev?.addedAt ?? new Date().toISOString(),
        ...(parentHost ? { parentHostname: parentHost } : prev?.parentHostname ? { parentHostname: prev.parentHostname } : {})
      };
      const updated = [
        ...existing.filter((d) => d.hostname !== hostname),
        nextEntry
      ];
      await writeCustomDomains(updated);
      return { entry: nextEntry, domains: updated };
    });

    if (typeof options.tabId === 'number') {
      await injectUniversalIntoTab(options.tabId);
    }

    return {
      success: true,
      entry,
      domains
    };
  }

  async function isOriginRequiredByActiveBuiltInService(originPattern: string): Promise<boolean> {
    const settings = await getSettings();
    for (const svc of services) {
      const enabled = svc.capabilities.dynamicModule
        ? Boolean(settings.enabledServices?.[svc.id])
        : settings.enabledServices?.[svc.id] !== false;
      if (!enabled) continue;
      const patterns = collectServiceMatchPatterns(svc, settings.customMirrors);
      if (patterns.includes(originPattern)) {
        return true;
      }
    }
    return false;
  }

  async function disableCustomDomain(hostnameOrUrl: string): Promise<DisableCustomDomainResult> {
    const hostname = normalizeCustomDomainHostname(hostnameOrUrl);
    if (!hostname) {
      return {
        success: false,
        domains: await readCustomDomains(),
        permissionRevoked: false
      };
    }

    const { removedEntries, remainingDomains } = await withStorageLock(
      STORAGE_LOCK_NAME,
      async () => {
        const existing = await readCustomDomains();
        const toRemove = existing.filter(
          (d) => d.hostname === hostname || d.parentHostname === hostname
        );
        const remaining = existing.filter(
          (d) => d.hostname !== hostname && d.parentHostname !== hostname
        );
        await writeCustomDomains(remaining);
        return { removedEntries: toRemove, remainingDomains: remaining };
      }
    );

    const targetsToClean =
      removedEntries.length > 0
        ? removedEntries
        : [
            {
              hostname,
              originPattern: toCustomDomainOriginPattern(hostnameOrUrl) ?? `https://${hostname}/*`,
              enabled: false,
              addedAt: ''
            }
          ];

    let permissionRevoked = false;
    for (const target of targetsToClean) {
      await unregisterUniversalScriptsForDomain(target.hostname);

      const stillNeededByOtherCustom = remainingDomains.some(
        (d) => d.originPattern === target.originPattern
      );
      if (stillNeededByOtherCustom) continue;

      const stillNeededByService = await isOriginRequiredByActiveBuiltInService(
        target.originPattern
      );
      if (stillNeededByService) continue;

      if (typeof chrome !== 'undefined' && chrome.permissions?.remove) {
        try {
          const removed = await chrome.permissions.remove({ origins: [target.originPattern] });
          if (removed) permissionRevoked = true;
        } catch {
          // Ignore permission removal errors (e.g. manifest-required origins)
        }
      }
    }

    return {
      success: true,
      domains: remainingDomains,
      permissionRevoked
    };
  }

  async function syncCustomDomains(): Promise<CustomDomainEntry[]> {
    const existing = await readCustomDomains();
    if (existing.length === 0) return [];

    const validEntries: CustomDomainEntry[] = [];
    let dirty = false;

    for (const entry of existing) {
      if (isHostnameCoveredByStaticService(entry.hostname)) {
        await unregisterUniversalScriptsForDomain(entry.hostname);
        dirty = true;
        continue;
      }

      let hasPerm = false;
      if (typeof chrome !== 'undefined' && chrome.permissions?.contains) {
        try {
          hasPerm = await chrome.permissions.contains({ origins: [entry.originPattern] });
        } catch {
          hasPerm = false;
        }
      }

      if (entry.enabled && hasPerm) {
        try {
          await registerUniversalScriptsForDomain(entry.hostname, entry.originPattern);
          validEntries.push(entry);
        } catch {
          dirty = true;
        }
      } else {
        await unregisterUniversalScriptsForDomain(entry.hostname);
        dirty = true;
      }
    }

    if (dirty) {
      await withStorageLock(STORAGE_LOCK_NAME, async () => {
        await writeCustomDomains(validEntries);
      });
    }

    return validEntries;
  }

  async function getAllServiceStatuses(): Promise<Record<string, ServiceModuleStatus>> {
    const result: Record<string, ServiceModuleStatus> = {};
    for (const service of services) {
      result[service.id] = await getServiceStatus(service.id);
    }
    return result;
  }

  async function reinjectStaticServices(): Promise<void> {
    if (
      typeof chrome === 'undefined' ||
      !chrome.tabs?.query ||
      !chrome.scripting?.executeScript
    ) {
      return;
    }

    for (const service of services) {
      if (service.capabilities.dynamicModule) continue;
      const urlPatterns = service.hostMatches.filter((m) => !isForbiddenGlobalPattern(m));
      if (urlPatterns.length === 0) continue;

      const { contentScriptPath, mainWorldInterceptorPath } =
        getBundlePathsForService(service);

      try {
        const tabs = await chrome.tabs.query({ url: urlPatterns });
        for (const tab of tabs) {
          if (typeof tab.id !== 'number') continue;
          if (mainWorldInterceptorPath) {
            try {
              await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                world: 'MAIN',
                files: [mainWorldInterceptorPath]
              });
            } catch {
              // Ignore restricted or unloaded tabs
            }
          }
          try {
            await chrome.scripting.executeScript({
              target: { tabId: tab.id },
              world: 'ISOLATED',
              files: [contentScriptPath]
            });
          } catch {
            // Ignore restricted or unloaded tabs
          }
        }
      } catch {
        // Ignore tab query errors
      }
    }
  }

  return {
    getServices: () => services,
    getServiceMatchPatterns: (serviceId: string, customMirrors?: readonly string[]) => {
      const svc = serviceMap.get(serviceId);
      return svc ? collectServiceMatchPatterns(svc, customMirrors) : [];
    },
    requestServicePermissions,
    hasServicePermissions,
    isServiceScriptRegistered,
    enableService,
    disableService,
    getServiceStatus,
    getAllServiceStatuses,
    syncAllServices,
    reinjectStaticServices,
    getCustomDomains: readCustomDomains,
    enableCustomDomain,
    disableCustomDomain,
    syncCustomDomains
  };
}
