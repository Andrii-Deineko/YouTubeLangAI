import {
  appendDeepLinkTimestamp,
  createWordContext,
  extractDeepLinkTimestamp,
  isValidTranslationText,
  stripUrlHash,
  type AIExplanation,
  type ActiveTabPlayerStatus,
  type QuickTranslationResult,
  type RuntimeRequest,
  type RuntimeResponse,
  type ServicePlugin,
  type VocabularyCard
} from '@langai/contracts';
import {
  buildAIExplanationCacheKey,
  buildTranslationCacheKey,
  deleteVocabularyCard,
  deleteVocabularyCardFromDB,
  enqueueSyncOutboxInDB,
  exportCardsToAnki,
  getAllVocabularyCardsFromDB,
  getAllWatchHistoryFromDB,
  getCachedAIExplanation,
  getCachedTranslation,
  getSettings,
  getSubtitleVocabIndex,
  getSyncCursor,
  getSyncOutboxFromDB,
  getVocabulary,
  markSyncOutboxAttemptInDB,
  putVocabularyCardInDB,
  putWatchHistoryInDB,
  removeSyncOutboxItemsInDB,
  saveSettings,
  saveVocabularyCardAndGetCard,
  setCachedAIExplanation,
  setCachedTranslation,
  setSyncCursor,
  testAnkiConnection,
  updateVocabularyCard
} from '@langai/storage';
import {
  AuthClient,
  LexiconApiClient,
  SyncEngine,
  WatchSessionTracker,
  type SyncStorageAdapter
} from '@langai/sync-client';
import {
  cancelTranslationJob,
  fetchAvailableModels,
  quickTranslateWord,
  requestAiExplanation,
  testLlmConnection,
  translateCuesWindow
} from '@langai/translators';
import {
  UNIVERSAL_INTERCEPTOR_SCRIPT_PATH,
  createModuleManager,
  getBundlePathsForService,
  normalizeCustomDomainHostname,
  toCustomDomainOriginPattern,
  type ModuleManager
} from './moduleManager';

const MAX_SUBTITLE_BYTES = 5 * 1024 * 1024;
const SUBTITLE_FETCH_TIMEOUT_MS = 10_000;

class ConcurrencyQueue {
  private activeCount = 0;
  private readonly maxConcurrent: number;
  private readonly waitQueue: Array<() => void> = [];

  constructor(maxConcurrent: number) {
    this.maxConcurrent = maxConcurrent;
  }

  public async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.activeCount >= this.maxConcurrent) {
      await new Promise<void>((resolve) => this.waitQueue.push(resolve));
    }
    this.activeCount++;
    try {
      return await task();
    } finally {
      this.activeCount--;
      const next = this.waitQueue.shift();
      if (next) next();
    }
  }
}

function isPrivateIpv4Octets(a: number, b: number, c: number, d: number): boolean {
  if (
    [a, b, c, d].some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  ) {
    return true;
  }
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  return false;
}

export function isPrivateOrLoopbackHostname(rawHostname: string): boolean {
  const host = rawHostname
    .trim()
    .replace(/^\[(.*)\]$/, '$1')
    .replace(/\.+$/, '')
    .toLowerCase();

  if (!host) return true;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1' ||
    host === '0:0:0:0:0:0:0:0' ||
    host === '0:0:0:0:0:0:0:1'
  ) {
    return true;
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    return isPrivateIpv4Octets(
      Number.parseInt(ipv4Match[1], 10),
      Number.parseInt(ipv4Match[2], 10),
      Number.parseInt(ipv4Match[3], 10),
      Number.parseInt(ipv4Match[4], 10)
    );
  }

  if (host.includes(':')) {
    const mappedDottedMatch = host.match(/^(?:::ffff:|0:0:0:0:0:ffff:)(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
    if (mappedDottedMatch?.[1]) {
      return isPrivateOrLoopbackHostname(mappedDottedMatch[1]);
    }

    const mappedHexMatch = host.match(/^(?:::ffff:|0:0:0:0:0:ffff:)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHexMatch) {
      const hi = Number.parseInt(mappedHexMatch[1], 16);
      const lo = Number.parseInt(mappedHexMatch[2], 16);
      return isPrivateIpv4Octets((hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff);
    }

    const firstGroup = host.split(':')[0];
    if (firstGroup) {
      const firstVal = Number.parseInt(firstGroup, 16);
      if (!Number.isNaN(firstVal)) {
        if ((firstVal & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
        if ((firstVal & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
      }
    }
  }

  return false;
}

export function validateSubtitleFetchUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid subtitle URL');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Unsupported subtitle URL protocol: ${parsed.protocol}`);
  }

  if (isPrivateOrLoopbackHostname(parsed.hostname)) {
    throw new Error(`Blocked private or loopback subtitle host: ${parsed.hostname}`);
  }

  return parsed;
}

export async function handleFetchSubtitleText(url: string): Promise<string> {
  const parsed = validateSubtitleFetchUrl(url);
  const resp = await fetch(parsed.toString(), {
    signal: AbortSignal.timeout(SUBTITLE_FETCH_TIMEOUT_MS)
  });

  if (resp.url) {
    validateSubtitleFetchUrl(resp.url);
  }

  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} fetching subtitle text: ${resp.statusText}`);
  }

  const contentLengthHeader = resp.headers?.get?.('content-length');
  if (contentLengthHeader) {
    const declaredSize = Number.parseInt(contentLengthHeader, 10);
    if (!Number.isNaN(declaredSize) && declaredSize > MAX_SUBTITLE_BYTES) {
      try {
        await resp.body?.cancel();
      } catch {
        // Ignore cancel errors
      }
      throw new Error('Subtitle file exceeds 5 MB size limit');
    }
  }

  if (resp.body && typeof resp.body.getReader === 'function') {
    const reader = resp.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_SUBTITLE_BYTES) {
            await reader.cancel();
            throw new Error('Subtitle file exceeds 5 MB size limit');
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder('utf-8').decode(merged);
  }

  const text = await resp.text();
  if (new TextEncoder().encode(text).byteLength > MAX_SUBTITLE_BYTES) {
    throw new Error('Subtitle file exceeds 5 MB size limit');
  }
  return text;
}

export interface ServiceWorkerController {
  moduleManager: ModuleManager;
  processMessage: (
    message: RuntimeRequest,
    sender: chrome.runtime.MessageSender
  ) => Promise<RuntimeResponse<unknown>>;
  destroy: () => void;
}

export function initServiceWorker(
  services: readonly ServicePlugin[]
): ServiceWorkerController {
  const moduleManager = createModuleManager(services);
  const serviceMap = new Map<string, ServicePlugin>(services.map((s) => [s.id, s]));

  const llmQueue = new ConcurrencyQueue(2);
  const inFlightTranslations = new Map<string, Promise<QuickTranslationResult>>();
  const inFlightAI = new Map<string, Promise<AIExplanation>>();
  const consumedDeepLinksMemory = new Set<string>();

  interface TabPlayerTelemetry {
    detectedPlayerId: string | null;
    detectedPlayerName: string | null;
    detectedServiceId: string | null;
    frameHostname: string;
    crossOriginIframeHosts: string[];
    updatedAt: number;
  }

  const activeTabPlayers = new Map<number, TabPlayerTelemetry>();

  const syncStorageAdapter: SyncStorageAdapter = {
    getOutbox: () => getSyncOutboxFromDB(),
    enqueueOutbox: (item) => enqueueSyncOutboxInDB(item),
    removeOutboxItems: (ids) => removeSyncOutboxItemsInDB(ids),
    markOutboxAttempt: (id, error) => markSyncOutboxAttemptInDB(id, error),
    getCursor: () => getSyncCursor(),
    setCursor: (cursor) => setSyncCursor(cursor),
    getAllCards: () => getAllVocabularyCardsFromDB(),
    upsertCard: (card) => putVocabularyCardInDB(card),
    deleteCard: (cardId) => deleteVocabularyCardFromDB(cardId),
    getAllWatchHistory: () => getAllWatchHistoryFromDB(),
    upsertWatchHistory: (item) => putWatchHistoryInDB(item)
  };

  function createAuthClient(serverUrl: string): AuthClient {
    return new AuthClient({
      serverUrl,
      getSession: async () => {
        const settings = await getSettings();
        return settings.authSession;
      },
      setSession: async (session) => {
        await saveSettings({ authSession: session });
      }
    });
  }

  async function enqueueCardSyncIfAuthenticated(
    action: { type: 'upsert'; card: VocabularyCard } | { type: 'delete'; cardId: string }
  ): Promise<void> {
    try {
      const settings = await getSettings();
      if (!settings.authSession) return;
      const authClient = createAuthClient(settings.serverUrl);
      const syncEngine = new SyncEngine({
        serverUrl: settings.serverUrl,
        authClient,
        storage: syncStorageAdapter
      });
      if (action.type === 'upsert') {
        await syncEngine.queueCardUpsert(action.card);
      } else {
        await syncEngine.queueCardDelete(action.cardId);
      }
    } catch {
      // Never fail local vocabulary operations if outbox enqueue throws
    }
  }

  let watchTrackerPromise: Promise<WatchSessionTracker> | null = null;

  function getWatchSessionTracker(): Promise<WatchSessionTracker> {
    if (!watchTrackerPromise) {
      watchTrackerPromise = (async () => {
        const initialHistory = await getAllWatchHistoryFromDB().catch(() => []);
        return new WatchSessionTracker({
          initialHistory,
          onPersist: async (item) => {
            await putWatchHistoryInDB(item);
            try {
              const settings = await getSettings();
              if (settings.authSession) {
                const authClient = createAuthClient(settings.serverUrl);
                const syncEngine = new SyncEngine({
                  serverUrl: settings.serverUrl,
                  authClient,
                  storage: syncStorageAdapter
                });
                void syncEngine.queueWatchHistoryUpsert(item).catch(() => undefined);
              }
            } catch {
              // Ignore sync outbox enqueue errors
            }
          }
        });
      })();
    }
    return watchTrackerPromise;
  }

  function isValidHttpUrl(rawUrl: string | undefined): rawUrl is string {
    if (!rawUrl) return false;
    try {
      const parsed = new URL(rawUrl);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  function isTechnicalTitle(title: string | undefined): boolean {
    if (!title) return true;
    const clean = title.trim().toLowerCase();
    if (!clean) return true;
    if (clean === 'video' || clean === 'player' || clean === 'iframe' || clean === 'embed') {
      return true;
    }
    if (/^https?:\/\//.test(clean) || /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(clean)) {
      return true;
    }
    return false;
  }

  function enrichSubframeCard(
    card: VocabularyCard,
    sender: chrome.runtime.MessageSender
  ): VocabularyCard {
    const isSubframe = typeof sender.frameId === 'number' && sender.frameId !== 0;
    if (!isSubframe) {
      return card;
    }
    const next: VocabularyCard = { ...card };
    const tabUrl = sender.tab?.url;
    let enrichedUrl: string | undefined;
    if (isValidHttpUrl(tabUrl)) {
      enrichedUrl = appendDeepLinkTimestamp(tabUrl, card.timestampSec);
      next.sourceUrl = enrichedUrl;
    }
    const tabTitle = sender.tab?.title?.trim();
    let enrichedTitle: string | undefined;
    if (tabTitle && isTechnicalTitle(card.videoTitle)) {
      enrichedTitle = tabTitle;
      next.videoTitle = tabTitle;
      next.sourceTitle = tabTitle;
    }
    if (enrichedUrl || enrichedTitle) {
      if (Array.isArray(next.contexts) && next.contexts.length > 0) {
        next.contexts = next.contexts.map((ctx, idx) =>
          idx === 0
            ? createWordContext({
                ...ctx,
                sourceUrl: enrichedUrl ?? ctx.sourceUrl,
                sourceTitle: enrichedTitle ?? ctx.sourceTitle
              })
            : ctx
        );
      }
      if (Array.isArray(next.encounters) && next.encounters.length > 0) {
        next.encounters = next.encounters.map((enc, idx) =>
          idx === 0
            ? {
                ...enc,
                ...(enrichedUrl ? { sourceUrl: enrichedUrl } : {}),
                ...(enrichedTitle ? { videoTitle: enrichedTitle } : {})
              }
            : enc
        );
      }
    }
    return next;
  }

  async function consumeDeepLinkForSender(
    sender: chrome.runtime.MessageSender
  ): Promise<{ timestampSec: number | null }> {
    const tabUrl = sender.tab?.url;
    if (!isValidHttpUrl(tabUrl)) {
      return { timestampSec: null };
    }
    const timestampSec = extractDeepLinkTimestamp(tabUrl);
    if (timestampSec === null) {
      return { timestampSec: null };
    }
    const tabId = sender.tab?.id ?? 0;
    const sessionKey = `langai_dl_${tabId}_${stripUrlHash(tabUrl)}_${timestampSec}`;

    if (consumedDeepLinksMemory.has(sessionKey)) {
      return { timestampSec: null };
    }

    try {
      if (typeof chrome !== 'undefined' && chrome.storage?.session) {
        const stored = await chrome.storage.session.get(sessionKey);
        if (stored?.[sessionKey] === true) {
          consumedDeepLinksMemory.add(sessionKey);
          return { timestampSec: null };
        }
        await chrome.storage.session.set({ [sessionKey]: true });
      }
    } catch {
      // Fallback to in-memory set when chrome.storage.session is unavailable
    }

    consumedDeepLinksMemory.add(sessionKey);
    return { timestampSec };
  }

  async function handleQuickTranslate(
    text: string,
    sourceLang: string | undefined,
    nativeLang: string
  ): Promise<QuickTranslationResult> {
    const cleanText = text.trim();
    const sl = sourceLang && sourceLang !== 'unknown' ? sourceLang : 'auto';
    const settings = await getSettings();
    const cacheKey = buildTranslationCacheKey(
      `${settings.translationProvider}:${sl}`,
      nativeLang,
      cleanText
    );

    const cached = await getCachedTranslation(cacheKey);
    if (cached && isValidTranslationText(cached.translation)) {
      return { ...cached, fromCache: true };
    }

    const existingPromise = inFlightTranslations.get(cacheKey);
    if (existingPromise) {
      return existingPromise;
    }

    const promise = (async (): Promise<QuickTranslationResult> => {
      const result = await quickTranslateWord(cleanText, sl, nativeLang, {
        translationProvider: settings.translationProvider,
        myMemoryEmail: settings.myMemoryEmail,
        deeplApiKey: settings.deeplApiKey
      });
      await setCachedTranslation(cacheKey, result);
      return result;
    })();

    inFlightTranslations.set(cacheKey, promise);
    try {
      return await promise;
    } finally {
      inFlightTranslations.delete(cacheKey);
    }
  }

  async function handleAIExplain(
    payload: Extract<RuntimeRequest, { type: 'AI_EXPLAIN' }>['payload']
  ): Promise<AIExplanation> {
    const cacheKey = buildAIExplanationCacheKey(
      payload.videoId,
      payload.cueId,
      payload.target,
      payload.nativeLang
    );

    const cached = await getCachedAIExplanation(cacheKey);
    if (cached) {
      return cached;
    }

    const existingPromise = inFlightAI.get(cacheKey);
    if (existingPromise) {
      return existingPromise;
    }

    const promise = llmQueue.run(async () => {
      const settings = await getSettings();
      const fallbackModel =
        payload.fallbackModel !== undefined ? payload.fallbackModel : settings.fallbackModel;

      const explanation = await requestAiExplanation({
        target: payload.target,
        prevSentence: payload.prevSentence,
        currentSentence: payload.currentSentence,
        nextSentence: payload.nextSentence,
        videoTitle: payload.videoTitle,
        nativeLang: payload.nativeLang,
        llmConfig: settings.llm,
        fallbackModel
      });
      await setCachedAIExplanation(cacheKey, explanation);
      return explanation;
    });

    inFlightAI.set(cacheKey, promise);
    try {
      return await promise;
    } finally {
      inFlightAI.delete(cacheKey);
    }
  }

  function resolveServiceForInjection(
    serviceId: string | undefined,
    sender: chrome.runtime.MessageSender
  ): ServicePlugin | null {
    if (serviceId) {
      return serviceMap.get(serviceId) ?? null;
    }
    const candidateUrl = sender.url ?? sender.tab?.url;
    if (!candidateUrl) return null;
    try {
      const parsed = new URL(candidateUrl);
      const chain: string[] = [parsed.hostname.toLowerCase()];
      if (sender.tab?.url) {
        try {
          const tabHost = new URL(sender.tab.url).hostname.toLowerCase();
          if (tabHost && !chain.includes(tabHost)) {
            chain.push(tabHost);
          }
        } catch {
          // Ignore invalid tab URL
        }
      }
      return services.find((svc) => svc.matchesUrl(parsed, chain)) ?? null;
    } catch {
      return null;
    }
  }

  async function processMessage(
    message: RuntimeRequest,
    sender: chrome.runtime.MessageSender
  ): Promise<RuntimeResponse<unknown>> {
    try {
      switch (message.type) {
        case 'FREE_TRANSLATE_CUES': {
          const settings = await getSettings();
          const result = await translateCuesWindow(message.payload, {
            translationProvider: settings.translationProvider,
            myMemoryEmail: settings.myMemoryEmail,
            deeplApiKey: settings.deeplApiKey
          });
          return { ok: true, data: result };
        }
        case 'CANCEL_FREE_TRANSLATION': {
          cancelTranslationJob(message.payload?.videoId, message.payload?.targetLang);
          return { ok: true, data: true };
        }
        case 'QUICK_TRANSLATE': {
          const result = await handleQuickTranslate(
            message.payload.text,
            message.payload.sourceLang,
            message.payload.nativeLang
          );
          return { ok: true, data: result };
        }
        case 'AI_EXPLAIN': {
          const result = await handleAIExplain(message.payload);
          return { ok: true, data: result };
        }
        case 'ANKI_TEST': {
          const result = await testAnkiConnection(message.payload.url);
          return { ok: true, data: result };
        }
        case 'ANKI_EXPORT_CARDS': {
          const result = await exportCardsToAnki(
            message.payload.url,
            message.payload.deckName,
            message.payload.cards
          );
          return { ok: true, data: result };
        }
        case 'LLM_TEST': {
          const result = await testLlmConnection(message.payload.llmConfig);
          return { ok: true, data: result };
        }
        case 'FETCH_AVAILABLE_MODELS': {
          const models = await fetchAvailableModels(
            message.payload.baseUrl,
            message.payload.apiKey
          );
          return { ok: true, data: models };
        }
        case 'FETCH_SUBTITLE_TEXT': {
          const text = await handleFetchSubtitleText(message.payload.url);
          return { ok: true, data: { text } };
        }
        case 'OPEN_EXTENSION_POPUP': {
          const targetTab = message.payload?.tab ?? 'settings';
          try {
            if (chrome.storage?.local) {
              await chrome.storage.local.set({
                cinelingua_pending_popup_tab: {
                  tab: targetTab,
                  ts: Date.now()
                }
              });
            }
          } catch {
            // Ignore storage write errors
          }

          if (chrome.action?.openPopup) {
            try {
              await chrome.action.openPopup();
              return { ok: true, data: true };
            } catch {
              // Fallback to opening popup UI in a dedicated tab
            }
          }
          try {
            const popupUrl = chrome.runtime.getURL(
              `src/popup/index.html?tab=${targetTab}`
            );
            await chrome.tabs.create({ url: popupUrl });
            return { ok: true, data: true };
          } catch (openErr: unknown) {
            return {
              ok: false,
              error: openErr instanceof Error ? openErr.message : 'Failed to open settings'
            };
          }
        }
        case 'INJECT_MAIN_INTERCEPTOR': {
          const tabId = sender.tab?.id;
          const frameId = typeof sender.frameId === 'number' ? sender.frameId : 0;
          if (typeof tabId !== 'number') {
            return { ok: false, error: 'No tab id in sender' };
          }

          let mainWorldInterceptorPath: string | null = null;
          if (message.payload?.serviceId === 'universal') {
            mainWorldInterceptorPath = UNIVERSAL_INTERCEPTOR_SCRIPT_PATH;
          } else {
            const targetService = resolveServiceForInjection(
              message.payload?.serviceId,
              sender
            );
            if (!targetService || !targetService.needsMainWorldInterceptor) {
              return {
                ok: false,
                error: 'No main-world interceptor configured for this service'
              };
            }
            mainWorldInterceptorPath =
              getBundlePathsForService(targetService).mainWorldInterceptorPath;
          }

          if (!mainWorldInterceptorPath) {
            return { ok: false, error: 'No main-world interceptor bundle path' };
          }

          if (chrome.scripting?.executeScript) {
            try {
              await chrome.scripting.executeScript({
                target: { tabId, frameIds: [frameId] },
                world: 'MAIN',
                files: [mainWorldInterceptorPath]
              });
              return { ok: true, data: true };
            } catch (execErr: unknown) {
              return {
                ok: false,
                error: execErr instanceof Error ? execErr.message : 'executeScript failed'
              };
            }
          }
          return { ok: false, error: 'chrome.scripting.executeScript not available' };
        }
        case 'ENABLE_SERVICE_MODULE': {
          const result = await moduleManager.enableService(message.payload.serviceId);
          return result.success
            ? { ok: true, data: result }
            : { ok: false, error: result.error || 'Failed to enable service module' };
        }
        case 'DISABLE_SERVICE_MODULE': {
          const result = await moduleManager.disableService(message.payload.serviceId);
          return { ok: true, data: result };
        }
        case 'GET_SERVICE_MODULE_STATUS': {
          const status = await moduleManager.getServiceStatus(message.payload.serviceId);
          return { ok: true, data: status };
        }
        case 'GET_ALL_SERVICE_STATUSES': {
          const statuses = await moduleManager.getAllServiceStatuses();
          return { ok: true, data: statuses };
        }
        case 'SYNC_SERVICE_MODULES': {
          const statuses = await moduleManager.syncAllServices();
          return { ok: true, data: statuses };
        }
        case 'ENABLE_CUSTOM_DOMAIN': {
          const res = await moduleManager.enableCustomDomain(message.payload.hostname, {
            originPattern: message.payload.originPattern,
            tabId: message.payload.tabId,
            parentHostname: message.payload.parentHostname
          });
          return res.success
            ? { ok: true, data: { entry: res.entry, domains: res.domains } }
            : { ok: false, error: res.error || 'Failed to enable domain' };
        }
        case 'DISABLE_CUSTOM_DOMAIN': {
          const res = await moduleManager.disableCustomDomain(message.payload.hostname);
          if (typeof sender.tab?.id === 'number') {
            activeTabPlayers.delete(sender.tab.id);
          }
          return {
            ok: true,
            data: {
              domains: res.domains,
              permissionRevoked: res.permissionRevoked
            }
          };
        }
        case 'GET_CUSTOM_DOMAINS': {
          const domains = await moduleManager.getCustomDomains();
          return { ok: true, data: domains };
        }
        case 'REPORT_ACTIVE_PLAYER': {
          const tabId = sender.tab?.id;
          if (typeof tabId === 'number') {
            const prev = activeTabPlayers.get(tabId);
            const hasDetected = Boolean(message.payload.playerId);
            const nextIframeHosts = message.payload.isTopFrame
              ? Array.from(
                  new Set(
                    (message.payload.crossOriginIframeHosts ?? [])
                      .map((h) => normalizeCustomDomainHostname(h))
                      .filter((h): h is string => Boolean(h))
                  )
                )
              : (prev?.crossOriginIframeHosts ?? []);

            // Never let a top-frame "no player yet" report wipe out a detected iframe player
            const keepPrevDetected =
              !hasDetected && message.payload.isTopFrame && Boolean(prev?.detectedPlayerId);

            activeTabPlayers.set(tabId, {
              detectedPlayerId: keepPrevDetected
                ? (prev?.detectedPlayerId ?? null)
                : message.payload.playerId,
              detectedPlayerName: keepPrevDetected
                ? (prev?.detectedPlayerName ?? null)
                : message.payload.playerName,
              detectedServiceId: keepPrevDetected
                ? (prev?.detectedServiceId ?? null)
                : message.payload.serviceId,
              frameHostname: keepPrevDetected
                ? (prev?.frameHostname ?? message.payload.frameHostname)
                : message.payload.frameHostname,
              crossOriginIframeHosts: nextIframeHosts,
              updatedAt: Date.now()
            });
          }
          return { ok: true, data: true };
        }
        case 'GET_ACTIVE_TAB_PLAYER_STATUS': {
          const rawUrl = message.payload.url || '';
          let parsedUrl: URL | null = null;
          try {
            const candidate = new URL(rawUrl);
            if (candidate.protocol === 'https:' || candidate.protocol === 'http:') {
              parsedUrl = candidate;
            }
          } catch {
            parsedUrl = null;
          }

          if (!parsedUrl) {
            const unsupported: ActiveTabPlayerStatus = {
              hostname: '',
              originPattern: null,
              supported: false,
              customDomainEnabled: false,
              hasPermission: false,
              detectedPlayerId: null,
              detectedPlayerName: null,
              detectedServiceId: null,
              crossOriginIframeHosts: []
            };
            return { ok: true, data: unsupported };
          }

          const hostname = parsedUrl.hostname.toLowerCase();
          const originPattern = toCustomDomainOriginPattern(parsedUrl.href);
          const settings = await getSettings();
          const matchedBuiltIn = services.find((svc) => {
            try {
              return svc.matchesUrl(parsedUrl, [hostname]);
            } catch {
              return false;
            }
          });
          const builtInEnabled = matchedBuiltIn
            ? matchedBuiltIn.capabilities.dynamicModule
              ? Boolean(settings.enabledServices?.[matchedBuiltIn.id])
              : settings.enabledServices?.[matchedBuiltIn.id] !== false
            : false;

          const domains = await moduleManager.getCustomDomains();
          const customEntry = domains.find((d) => d.hostname === hostname && d.enabled);

          let hasPermission = Boolean(matchedBuiltIn && !matchedBuiltIn.capabilities.dynamicModule);
          if (!hasPermission && originPattern && chrome.permissions?.contains) {
            try {
              hasPermission = await chrome.permissions.contains({ origins: [originPattern] });
            } catch {
              hasPermission = false;
            }
          }

          const telemetry =
            typeof message.payload.tabId === 'number'
              ? activeTabPlayers.get(message.payload.tabId)
              : undefined;

          const enabledCustomHosts = new Set(
            domains.filter((d) => d.enabled).map((d) => d.hostname)
          );
          const unpermittedIframes = (telemetry?.crossOriginIframeHosts ?? []).filter(
            (iframeHost) => iframeHost !== hostname && !enabledCustomHosts.has(iframeHost)
          );

          const status: ActiveTabPlayerStatus = {
            hostname,
            originPattern,
            supported: true,
            ...(matchedBuiltIn
              ? {
                  builtInServiceId: matchedBuiltIn.id,
                  builtInServiceName: matchedBuiltIn.name,
                  builtInEnabled,
                  builtInIsStatic: !matchedBuiltIn.capabilities.dynamicModule
                }
              : {}),
            customDomainEnabled: Boolean(customEntry && hasPermission),
            hasPermission,
            detectedPlayerId: telemetry?.detectedPlayerId ?? null,
            detectedPlayerName: telemetry?.detectedPlayerName ?? null,
            detectedServiceId: telemetry?.detectedServiceId ?? null,
            crossOriginIframeHosts: unpermittedIframes
          };
          return { ok: true, data: status };
        }
        case 'VOCAB_SAVE_CARD': {
          const enriched = enrichSubframeCard(message.payload.card, sender);
          const { card: savedCard } = await saveVocabularyCardAndGetCard(enriched);
          await enqueueCardSyncIfAuthenticated({ type: 'upsert', card: savedCard });
          return { ok: true, data: savedCard };
        }
        case 'VOCAB_GET_ALL': {
          const cards = await getVocabulary();
          return { ok: true, data: cards };
        }
        case 'VOCAB_GET_SUBTITLE_INDEX': {
          const entries = await getSubtitleVocabIndex(message.payload.lang);
          return { ok: true, data: entries };
        }
        case 'VOCAB_UPDATE_CARD': {
          await updateVocabularyCard(message.payload.card);
          await enqueueCardSyncIfAuthenticated({ type: 'upsert', card: message.payload.card });
          return { ok: true, data: message.payload.card };
        }
        case 'VOCAB_DELETE_CARD': {
          await deleteVocabularyCard(message.payload.cardId);
          await enqueueCardSyncIfAuthenticated({ type: 'delete', cardId: message.payload.cardId });
          return { ok: true, data: true };
        }
        case 'CONSUME_DEEP_LINK_TIMESTAMP': {
          const result = await consumeDeepLinkForSender(sender);
          return { ok: true, data: result };
        }
        case 'AUTH_LOGIN': {
          const settings = await getSettings();
          const authClient = createAuthClient(settings.serverUrl);
          const session = await authClient.login(message.payload.email, message.payload.password);
          return { ok: true, data: session };
        }
        case 'AUTH_REGISTER': {
          const settings = await getSettings();
          const authClient = createAuthClient(settings.serverUrl);
          const session = await authClient.register(
            message.payload.email,
            message.payload.password,
            message.payload.displayName
          );
          return { ok: true, data: session };
        }
        case 'AUTH_GOOGLE': {
          const settings = await getSettings();
          const authClient = createAuthClient(settings.serverUrl);
          const session = await authClient.loginWithGoogle(message.payload.idToken);
          return { ok: true, data: session };
        }
        case 'AUTH_LOGOUT': {
          const settings = await getSettings();
          const authClient = createAuthClient(settings.serverUrl);
          await authClient.logout();
          return { ok: true, data: true };
        }
        case 'AUTH_REFRESH': {
          const settings = await getSettings();
          const authClient = createAuthClient(settings.serverUrl);
          const session = await authClient.refresh();
          if (!session) {
            return { ok: false, error: 'Session refresh failed' };
          }
          return { ok: true, data: session };
        }
        case 'AUTH_ME': {
          const settings = await getSettings();
          const authClient = createAuthClient(settings.serverUrl);
          const user = await authClient.getMe();
          return { ok: true, data: user };
        }
        case 'SYNC_NOW': {
          const settings = await getSettings();
          const authClient = createAuthClient(settings.serverUrl);
          const syncEngine = new SyncEngine({
            serverUrl: settings.serverUrl,
            authClient,
            storage: syncStorageAdapter
          });
          const result = await syncEngine.syncNow(Boolean(message.payload?.forceFull));
          return { ok: true, data: result };
        }
        case 'FETCH_LEXICON_ENTRY': {
          const settings = await getSettings();
          const authClient = createAuthClient(settings.serverUrl);
          const lexiconClient = new LexiconApiClient({
            serverUrl: settings.serverUrl,
            authClient
          });
          const entry = await lexiconClient.fetchLexiconEntry(
            message.payload.lang,
            message.payload.lemma
          );
          return { ok: true, data: entry };
        }
        case 'REQUEST_PRO_AI_EXAMPLES': {
          const settings = await getSettings();
          const authClient = createAuthClient(settings.serverUrl);
          const lexiconClient = new LexiconApiClient({
            serverUrl: settings.serverUrl,
            authClient
          });
          const res = await lexiconClient.requestProAiExamples({
            word: message.payload.lemma,
            lemma: message.payload.lemma,
            sourceLang: message.payload.lang,
            nativeLang: message.payload.nativeLang,
            ...(message.payload.partOfSpeech
              ? { partOfSpeech: message.payload.partOfSpeech }
              : {})
          });
          return {
            ok: true,
            data: {
              examples: res.examples,
              quotaRemaining: res.aiQuotaRemaining ?? 0
            }
          };
        }
        case 'RECORD_WATCH_ACTIVITY': {
          const tracker = await getWatchSessionTracker();
          const input = {
            videoId: message.payload.videoId,
            videoTitle: message.payload.videoTitle,
            source: message.payload.source,
            sourceLabel: message.payload.sourceLabel,
            sourceUrl: message.payload.sourceUrl,
            sourceLang: message.payload.sourceLang,
            nativeLang: message.payload.nativeLang
          };
          if (message.payload.activity === 'save') {
            await tracker.recordCardSaved(input);
          } else {
            await tracker.recordWordTranslated(input);
          }
          return { ok: true, data: true };
        }
        default:
          return { ok: false, error: 'Unsupported message type' };
      }
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unexpected service worker error'
      };
    }
  }

  const onInstalledListener = (): void => {
    void moduleManager.syncAllServices();
    void moduleManager.reinjectStaticServices();
  };

  const onStartupListener = (): void => {
    void moduleManager.syncAllServices();
  };

  const onPermissionsRemovedListener = (): void => {
    void moduleManager.syncAllServices();
  };

  const onTabRemovedListener = (tabId: number): void => {
    activeTabPlayers.delete(tabId);
  };

  const onTabUpdatedListener = (
    tabId: number,
    changeInfo: { url?: string }
  ): void => {
    if (changeInfo.url) {
      activeTabPlayers.delete(tabId);
    }
  };

  const onMessageListener = (
    message: RuntimeRequest,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: RuntimeResponse<unknown>) => void
  ): boolean => {
    void processMessage(message, sender).then(sendResponse);
    return true;
  };

  if (typeof chrome !== 'undefined' && chrome.runtime) {
    chrome.runtime.onInstalled?.addListener(onInstalledListener);
    chrome.runtime.onStartup?.addListener(onStartupListener);
    chrome.permissions?.onRemoved?.addListener(onPermissionsRemovedListener);
    chrome.tabs?.onRemoved?.addListener(onTabRemovedListener);
    chrome.tabs?.onUpdated?.addListener(onTabUpdatedListener);
    chrome.runtime.onMessage?.addListener(onMessageListener);
  }

  const destroy = (): void => {
    if (typeof chrome !== 'undefined' && chrome.runtime) {
      chrome.runtime.onInstalled?.removeListener(onInstalledListener);
      chrome.runtime.onStartup?.removeListener(onStartupListener);
      chrome.permissions?.onRemoved?.removeListener(onPermissionsRemovedListener);
      chrome.tabs?.onRemoved?.removeListener(onTabRemovedListener);
      chrome.tabs?.onUpdated?.removeListener(onTabUpdatedListener);
      chrome.runtime.onMessage?.removeListener(onMessageListener);
    }
    activeTabPlayers.clear();
  };

  return {
    moduleManager,
    processMessage,
    destroy
  };
}
