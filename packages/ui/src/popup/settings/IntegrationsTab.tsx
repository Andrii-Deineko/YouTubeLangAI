import { useCallback, useEffect, useId, useRef, useState, type ReactElement } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Loader2,
  PlugZap,
  RefreshCw,
  Sparkles
} from 'lucide-react';
import type {
  AnkiTestResponse,
  FetchModelsResponse,
  LLMConfig,
  LLMTestResponse,
  RuntimeRequest,
  UserSettings
} from '@langai/contracts';
import { clearAllCaches, getCachedModels, saveCachedModels } from '@langai/storage';
import { getUiStrings } from '../../i18n/translations';
import { getChromeUiGlobal } from '../../utils/chromeGlobal';
import { isLocalBaseUrl, resolveChatCompletionsUrl } from '../../utils/llm';
import { ensureHostPermissionForUrl, hasHostPermissionForUrl } from '../../utils/permissions';
import {
  accentBtnStyle,
  mutedTextStyle,
  primaryTextStyle,
  sectionCardStyle,
  statusErrorStyle,
  statusSuccessStyle,
  statusWarnStyle
} from './styles';
import { useDebouncedSettingDraft } from './useDebouncedSettingDraft';

export interface IntegrationsTabProps {
  settings: UserSettings;
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
}

const LLM_PRESETS = [
  {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    fallbackModel: 'gpt-4o'
  },
  {
    label: 'Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-3.8-flash',
    fallbackModel: 'gemini-3.8-flash-lite'
  },
  {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
    fallbackModel: 'google/gemini-2.5-flash'
  },
  {
    label: 'Ollama',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'llama3.1',
    fallbackModel: ''
  }
];

function sendIntegrationsMessage<TRes>(request: RuntimeRequest): Promise<TRes> {
  return new Promise((resolve, reject) => {
    const runtime = getChromeUiGlobal()?.runtime;
    if (!runtime || typeof runtime.sendMessage !== 'function') {
      reject(new Error('Extension runtime unavailable'));
      return;
    }
    runtime.sendMessage<TRes>(request, (response: TRes | undefined) => {
      const lastError = getChromeUiGlobal()?.runtime?.lastError;
      if (lastError) {
        reject(new Error(lastError.message ?? 'Extension runtime error'));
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

function sendAnkiTest(url: string): Promise<AnkiTestResponse> {
  return sendIntegrationsMessage<AnkiTestResponse>({
    type: 'ANKI_TEST',
    payload: { url }
  });
}

function sendLLMTest(llmConfig: LLMConfig): Promise<LLMTestResponse> {
  return sendIntegrationsMessage<LLMTestResponse>({
    type: 'LLM_TEST',
    payload: { llmConfig }
  });
}

function sendFetchAvailableModels(
  baseUrl: string,
  apiKey: string
): Promise<FetchModelsResponse> {
  return sendIntegrationsMessage<FetchModelsResponse>({
    type: 'FETCH_AVAILABLE_MODELS',
    payload: { baseUrl, apiKey }
  });
}

export function IntegrationsTab({
  settings,
  onUpdateSettings
}: IntegrationsTabProps): ReactElement {
  const t = getUiStrings(settings.uiLanguage);

  const baseUrlId = useId();
  const apiKeyId = useId();
  const modelId = useId();
  const fallbackModelId = useId();
  const ankiUrlId = useId();
  const ankiDeckId = useId();

  const [showKey, setShowKey] = useState(false);
  const [testingAnki, setTestingAnki] = useState(false);
  const [ankiStatus, setAnkiStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [testingLLM, setTestingLLM] = useState(false);
  const [llmStatus, setLlmStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [manualModelMode, setManualModelMode] = useState(false);
  const [cacheHydrated, setCacheHydrated] = useState(false);
  const [cacheCleared, setCacheCleared] = useState(false);
  const [confirmClearCache, setConfirmClearCache] = useState(false);

  const lastFetchedSignatureRef = useRef<string>('');
  const latestFetchRequestIdRef = useRef(0);
  const latestLlmRef = useRef(settings.llm);
  latestLlmRef.current = settings.llm;

  useEffect(() => {
    if (!confirmClearCache) return;
    const timer = window.setTimeout(() => setConfirmClearCache(false), 4500);
    return () => window.clearTimeout(timer);
  }, [confirmClearCache]);

  const baseUrlState = useDebouncedSettingDraft(
    settings.llm.baseUrl,
    (clean) => onUpdateSettings({ llm: { ...latestLlmRef.current, baseUrl: clean } })
  );
  const apiKeyState = useDebouncedSettingDraft(
    settings.llm.apiKey,
    (clean) => onUpdateSettings({ llm: { ...latestLlmRef.current, apiKey: clean } })
  );
  const modelState = useDebouncedSettingDraft(
    settings.llm.model,
    (clean) => onUpdateSettings({ llm: { ...latestLlmRef.current, model: clean } })
  );
  const fallbackModelState = useDebouncedSettingDraft(
    settings.fallbackModel || '',
    (clean) => onUpdateSettings({ fallbackModel: clean })
  );
  const ankiUrlState = useDebouncedSettingDraft(
    settings.ankiConnectUrl,
    (clean) => onUpdateSettings({ ankiConnectUrl: clean })
  );
  const ankiDeckState = useDebouncedSettingDraft(
    settings.ankiDeckName,
    (clean) => onUpdateSettings({ ankiDeckName: clean })
  );

  const loadAvailableModels = useCallback(
    async (baseUrl: string, apiKey: string, requestPerm = false): Promise<void> => {
      const cleanBaseUrl = baseUrl.trim();
      const cleanKey = apiKey.trim();
      if (!cleanBaseUrl || (!cleanKey && !isLocalBaseUrl(cleanBaseUrl))) {
        return;
      }

      if (requestPerm) {
        const perm = await ensureHostPermissionForUrl(cleanBaseUrl);
        if (!perm.granted && perm.originPattern) {
          setModelsError(t.llmPermissionDenied(perm.originPattern));
          return;
        }
      } else {
        const permitted = await hasHostPermissionForUrl(cleanBaseUrl);
        if (!permitted) return;
      }

      const requestId = ++latestFetchRequestIdRef.current;
      setModelsLoading(true);
      setModelsError(null);

      try {
        const res = await sendFetchAvailableModels(cleanBaseUrl, cleanKey);
        if (latestFetchRequestIdRef.current !== requestId) return;

        if (res.ok) {
          setAvailableModels(res.data);
          lastFetchedSignatureRef.current = `${cleanBaseUrl}::${cleanKey}`;
          await saveCachedModels({
            baseUrl: cleanBaseUrl,
            models: res.data,
            updatedAt: new Date().toISOString()
          });
        } else {
          setModelsError(res.error);
        }
      } catch (err: unknown) {
        if (latestFetchRequestIdRef.current !== requestId) return;
        setModelsError(err instanceof Error ? err.message : t.modelsFetchFailed);
      } finally {
        if (latestFetchRequestIdRef.current === requestId) {
          setModelsLoading(false);
        }
      }
    },
    [t]
  );

  const initialLlmRef = useRef(settings.llm);

  useEffect(() => {
    let active = true;
    void getCachedModels().then((cached) => {
      if (!active) return;
      const currentBase = initialLlmRef.current.baseUrl.trim();
      const currentKey = initialLlmRef.current.apiKey.trim();
      if (cached && cached.baseUrl === currentBase && cached.models.length > 0) {
        setAvailableModels(cached.models);
        lastFetchedSignatureRef.current = `${currentBase}::${currentKey}`;
      }
      setCacheHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!cacheHydrated) return;

    const cleanBaseUrl = settings.llm.baseUrl.trim();
    const cleanKey = settings.llm.apiKey.trim();
    if (!cleanBaseUrl || (!cleanKey && !isLocalBaseUrl(cleanBaseUrl))) {
      return;
    }

    const signature = `${cleanBaseUrl}::${cleanKey}`;
    if (signature === lastFetchedSignatureRef.current) {
      return;
    }

    const timerId = window.setTimeout(() => {
      void loadAvailableModels(cleanBaseUrl, cleanKey, false);
    }, 600);

    return () => window.clearTimeout(timerId);
  }, [cacheHydrated, loadAvailableModels, settings.llm.apiKey, settings.llm.baseUrl]);

  const handleSaveBaseUrlAndPermission = async (): Promise<void> => {
    const cleanBaseUrl = await baseUrlState.flush();
    if (!cleanBaseUrl) return;
    await ensureHostPermissionForUrl(cleanBaseUrl);
    const cleanKey = apiKeyState.draft.trim();
    const sig = `${cleanBaseUrl}::${cleanKey}`;
    if ((cleanKey || isLocalBaseUrl(cleanBaseUrl)) && sig !== lastFetchedSignatureRef.current) {
      void loadAvailableModels(cleanBaseUrl, cleanKey, false);
    }
  };

  const handleSelectPreset = async (preset: (typeof LLM_PRESETS)[number]): Promise<void> => {
    await ensureHostPermissionForUrl(preset.baseUrl);
    await onUpdateSettings({
      llm: {
        ...settings.llm,
        baseUrl: preset.baseUrl,
        model: preset.model
      },
      fallbackModel: preset.fallbackModel ?? settings.fallbackModel
    });
  };

  const handleTestLLM = async (): Promise<void> => {
    if (testingLLM) return;
    setTestingLLM(true);
    setLlmStatus(null);
    try {
      const cleanBaseUrl = await baseUrlState.flush();
      const cleanKey = await apiKeyState.flush();
      const cleanModel = await modelState.flush();
      const effectiveLlm: LLMConfig = {
        ...settings.llm,
        baseUrl: cleanBaseUrl || settings.llm.baseUrl,
        apiKey: cleanKey,
        model: cleanModel || settings.llm.model
      };

      const perm = await ensureHostPermissionForUrl(effectiveLlm.baseUrl);
      if (!perm.granted && perm.originPattern) {
        setLlmStatus({
          ok: false,
          message: t.llmPermissionDenied(perm.originPattern)
        });
        return;
      }

      const res = await sendLLMTest(effectiveLlm);
      if (res.ok) {
        setLlmStatus({
          ok: true,
          message: `HTTP ${res.data.status} (${res.data.resolvedUrl}, model=${res.data.model}): ${res.data.replyPreview}`
        });
      } else {
        setLlmStatus({ ok: false, message: res.error });
      }
    } catch (err: unknown) {
      setLlmStatus({
        ok: false,
        message: err instanceof Error ? err.message : t.llmConnectFailed
      });
    } finally {
      setTestingLLM(false);
    }
  };

  const handleTestAnki = async (): Promise<void> => {
    if (testingAnki) return;
    setTestingAnki(true);
    setAnkiStatus(null);
    try {
      const cleanUrl = (await ankiUrlState.flush()) || settings.ankiConnectUrl;
      await ankiDeckState.flush();

      const perm = await ensureHostPermissionForUrl(cleanUrl, 'http://127.0.0.1/*');
      if (!perm.granted) {
        setAnkiStatus({
          ok: false,
          message: t.ankiPermissionDenied
        });
        return;
      }

      const res = await sendAnkiTest(cleanUrl);
      if (res.ok) {
        setAnkiStatus({
          ok: true,
          message: t.ankiConnected(res.data.version)
        });
      } else {
        setAnkiStatus({ ok: false, message: res.error });
      }
    } catch (err: unknown) {
      setAnkiStatus({
        ok: false,
        message: err instanceof Error ? err.message : t.connectionFailed
      });
    } finally {
      setTestingAnki(false);
    }
  };

  const handleClearCache = async (): Promise<void> => {
    setConfirmClearCache(false);
    await clearAllCaches();
    setCacheCleared(true);
    window.setTimeout(() => setCacheCleared(false), 2000);
  };

  return (
    <>
      {/* AI Provider (BYOK) */}
      <section className="space-y-2.5 rounded-2xl border p-3.5" style={sectionCardStyle}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--ytai-accent)' }} />
            <span className="font-semibold" style={primaryTextStyle}>
              {t.aiProviderTitle}
            </span>
          </div>
          <div className="flex gap-1">
            {LLM_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => void handleSelectPreset(preset)}
                style={{ borderColor: 'var(--ytai-border)' }}
                className="ytai-control-btn h-7 rounded-md border px-2 text-[0.625rem] font-medium transition cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor={baseUrlId}
            className="mb-1 block text-[0.6875rem]"
            style={mutedTextStyle}
          >
            {t.baseUrlLabel}
          </label>
          <input
            id={baseUrlId}
            type="url"
            value={baseUrlState.draft}
            onChange={(e) => baseUrlState.setDraft(e.target.value)}
            onBlur={() => void handleSaveBaseUrlAndPermission()}
            placeholder="https://api.openai.com/v1"
            className="ytai-input w-full rounded-xl border px-3 py-1.5 text-xs"
          />
        </div>

        <div>
          <label
            htmlFor={apiKeyId}
            className="mb-1 block text-[0.6875rem]"
            style={mutedTextStyle}
          >
            {t.apiKeyLabel}
          </label>
          <div className="relative">
            <input
              id={apiKeyId}
              type={showKey ? 'text' : 'password'}
              value={apiKeyState.draft}
              onChange={(e) => apiKeyState.setDraft(e.target.value)}
              onBlur={() => {
                void apiKeyState.flush().then((cleanKey) => {
                  const cleanBase = baseUrlState.draft.trim();
                  const sig = `${cleanBase}::${cleanKey}`;
                  if (
                    cleanBase &&
                    (cleanKey || isLocalBaseUrl(cleanBase)) &&
                    sig !== lastFetchedSignatureRef.current &&
                    !modelsLoading
                  ) {
                    void loadAvailableModels(cleanBase, cleanKey, true);
                  }
                });
              }}
              placeholder="sk-... or AIza..."
              className="ytai-input w-full rounded-xl border py-1.5 pl-3 pr-9 text-xs"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              title={showKey ? t.hideKey : t.showKey}
              aria-label={showKey ? t.hideKey : t.showKey}
              className="ytai-ghost-btn absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded cursor-pointer"
            >
              {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label htmlFor={modelId} className="text-[0.6875rem]" style={mutedTextStyle}>
              {t.modelLabel}{' '}
              {availableModels.length > 0 ? `(${availableModels.length} ${t.loadedSuffix})` : ''}
            </label>
            {availableModels.length > 0 && (
              <button
                type="button"
                onClick={() => setManualModelMode((v) => !v)}
                className="text-[0.625rem] font-medium transition hover:opacity-80 cursor-pointer"
                style={{ color: 'var(--ytai-accent)' }}
              >
                {manualModelMode ? t.pickFromList : t.enterManually}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {!manualModelMode && availableModels.length > 0 ? (
              <select
                id={modelId}
                value={settings.llm.model}
                onChange={(e) =>
                  void onUpdateSettings({
                    llm: { ...settings.llm, model: e.target.value }
                  })
                }
                className="ytai-input min-w-0 flex-1 rounded-xl border px-3 py-1.5 text-xs"
              >
                {!availableModels.includes(settings.llm.model.trim()) &&
                  settings.llm.model.trim() !== '' && (
                    <option value={settings.llm.model}>
                      {settings.llm.model} ({t.notInList})
                    </option>
                  )}
                {availableModels.map((itemId) => (
                  <option key={itemId} value={itemId}>
                    {itemId}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <input
                  id={modelId}
                  type="text"
                  list="yt-lang-ai-available-models"
                  value={modelState.draft}
                  onChange={(e) => modelState.setDraft(e.target.value)}
                  onBlur={() => void modelState.flush()}
                  placeholder="gpt-4o-mini / gemini-3.8-flash"
                  className="ytai-input min-w-0 flex-1 rounded-xl border px-3 py-1.5 text-xs"
                />
                <datalist id="yt-lang-ai-available-models">
                  {availableModels.map((itemId) => (
                    <option key={itemId} value={itemId} />
                  ))}
                </datalist>
              </>
            )}

            <button
              type="button"
              title={t.refreshModels}
              aria-label={t.refreshModels}
              disabled={modelsLoading}
              onClick={() =>
                void loadAvailableModels(baseUrlState.draft, apiKeyState.draft, true)
              }
              style={{ borderColor: 'var(--ytai-border)' }}
              className="ytai-control-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${modelsLoading ? 'animate-spin' : ''}`}
                style={modelsLoading ? { color: 'var(--ytai-accent)' } : undefined}
              />
            </button>
          </div>

          {availableModels.length > 0 &&
            settings.llm.model.trim() !== '' &&
            !availableModels.includes(settings.llm.model.trim()) && (
              <div
                role="status"
                aria-live="polite"
                style={statusWarnStyle}
                className="mt-2 flex items-start justify-between gap-2 rounded-xl border px-2.5 py-2 text-[0.6875rem]"
              >
                <div className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    <code className="font-mono">{settings.llm.model}</code> ({t.notInList})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const suggested =
                      availableModels.find((m) => /flash|mini|4o/i.test(m)) ?? availableModels[0];
                    if (suggested) {
                      void onUpdateSettings({
                        llm: { ...settings.llm, model: suggested }
                      });
                    }
                  }}
                  style={{
                    backgroundColor: 'rgba(var(--ytai-trainer-warn-rgb), 0.22)',
                    color: 'var(--ytai-trainer-warn)'
                  }}
                  className="shrink-0 rounded-lg px-2 py-1 text-[0.625rem] font-semibold transition hover:opacity-90 cursor-pointer"
                >
                  {t.chooseBtn}
                </button>
              </div>
            )}

          {modelsError && (
            <div
              role="alert"
              className="mt-1.5 break-all text-[0.6875rem]"
              style={{ color: 'var(--ytai-trainer-error)' }}
            >
              {modelsError}
            </div>
          )}
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label htmlFor={fallbackModelId} className="text-[0.6875rem]" style={mutedTextStyle}>
              {t.fallbackModelLabel}
            </label>
            {settings.fallbackModel && (
              <button
                type="button"
                onClick={() => void onUpdateSettings({ fallbackModel: '' })}
                className="ytai-ghost-btn rounded px-1 text-[0.625rem] cursor-pointer"
              >
                {t.doNotUse}
              </button>
            )}
          </div>

          {!manualModelMode && availableModels.length > 0 ? (
            <select
              id={fallbackModelId}
              value={settings.fallbackModel || ''}
              onChange={(e) => void onUpdateSettings({ fallbackModel: e.target.value })}
              className="ytai-input w-full rounded-xl border px-3 py-1.5 text-xs"
            >
              <option value="">({t.doNotUse})</option>
              {settings.fallbackModel &&
                !availableModels.includes(settings.fallbackModel.trim()) &&
                settings.fallbackModel.trim() !== '' && (
                  <option value={settings.fallbackModel}>
                    {settings.fallbackModel} ({t.currentTag})
                  </option>
                )}
              {availableModels.map((itemId) => (
                <option key={`fallback-${itemId}`} value={itemId}>
                  {itemId}
                </option>
              ))}
            </select>
          ) : (
            <>
              <input
                id={fallbackModelId}
                type="text"
                list="yt-lang-ai-fallback-models"
                value={fallbackModelState.draft}
                onChange={(e) => fallbackModelState.setDraft(e.target.value)}
                onBlur={() => void fallbackModelState.flush()}
                placeholder={t.fallbackPlaceholder}
                className="ytai-input w-full rounded-xl border px-3 py-1.5 text-xs"
              />
              <datalist id="yt-lang-ai-fallback-models">
                {availableModels.map((itemId) => (
                  <option key={`dl-fallback-${itemId}`} value={itemId} />
                ))}
              </datalist>
            </>
          )}
          <p className="mt-1 text-[0.625rem]" style={mutedTextStyle}>
            {t.fallbackHint}
          </p>
        </div>

        <div className="break-all text-[0.625rem]" style={mutedTextStyle}>
          {t.resolvedEndpoint}{' '}
          <span className="font-mono" style={primaryTextStyle}>
            {resolveChatCompletionsUrl(baseUrlState.draft)}
          </span>
        </div>

        <button
          type="button"
          disabled={testingLLM}
          onClick={() => void handleTestLLM()}
          style={accentBtnStyle}
          className="flex h-8 items-center gap-1.5 rounded-xl px-3 font-semibold shadow-sm transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
        >
          {testingLLM ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <PlugZap className="h-3.5 w-3.5" />
          )}
          <span>{t.testLlmBtn}</span>
        </button>

        {llmStatus && (
          <div
            role={llmStatus.ok ? 'status' : 'alert'}
            aria-live="polite"
            style={llmStatus.ok ? statusSuccessStyle : statusErrorStyle}
            className="flex items-start gap-2 break-all rounded-xl border px-3 py-2 text-xs"
          >
            {llmStatus.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{llmStatus.message}</span>
          </div>
        )}
      </section>

      {/* AnkiConnect & Cache */}
      <section className="space-y-2.5 rounded-2xl border p-3.5" style={sectionCardStyle}>
        <div className="flex items-center gap-1.5">
          <Database className="h-3.5 w-3.5" style={{ color: 'var(--ytai-accent)' }} />
          <span className="font-semibold" style={primaryTextStyle}>
            {t.ankiAndCache}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label
              htmlFor={ankiUrlId}
              className="mb-1 block text-[0.6875rem]"
              style={mutedTextStyle}
            >
              {t.ankiUrlLabel}
            </label>
            <input
              id={ankiUrlId}
              type="url"
              value={ankiUrlState.draft}
              onChange={(e) => ankiUrlState.setDraft(e.target.value)}
              onBlur={() => void ankiUrlState.flush()}
              className="ytai-input w-full rounded-xl border px-2.5 py-1.5 text-xs"
            />
          </div>
          <div>
            <label
              htmlFor={ankiDeckId}
              className="mb-1 block text-[0.6875rem]"
              style={mutedTextStyle}
            >
              {t.ankiDeckLabel}
            </label>
            <input
              id={ankiDeckId}
              type="text"
              value={ankiDeckState.draft}
              onChange={(e) => ankiDeckState.setDraft(e.target.value)}
              onBlur={() => void ankiDeckState.flush()}
              className="ytai-input w-full rounded-xl border px-2.5 py-1.5 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={testingAnki}
            onClick={() => void handleTestAnki()}
            style={accentBtnStyle}
            className="flex h-8 items-center gap-1.5 rounded-xl px-3 font-semibold shadow-sm transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {testingAnki ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <PlugZap className="h-3.5 w-3.5" />
            )}
            <span>{t.testAnkiBtn}</span>
          </button>

          {confirmClearCache ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleClearCache()}
                style={statusErrorStyle}
                className="flex h-8 items-center gap-1 rounded-xl border px-3 text-xs font-semibold transition cursor-pointer"
              >
                <span>{t.confirmActionBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearCache(false)}
                style={{ borderColor: 'var(--ytai-border)' }}
                className="ytai-control-btn flex h-8 items-center rounded-xl border px-2.5 text-xs transition cursor-pointer"
              >
                {t.cancelBtn}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClearCache(true)}
              style={{ borderColor: 'var(--ytai-border)' }}
              className="ytai-control-btn flex h-8 items-center gap-1.5 rounded-xl border px-3 font-medium transition cursor-pointer"
            >
              <Database className="h-3.5 w-3.5" />
              <span>{cacheCleared ? t.cacheCleared : t.clearCacheBtn}</span>
            </button>
          )}
        </div>

        {ankiStatus && (
          <div
            role={ankiStatus.ok ? 'status' : 'alert'}
            aria-live="polite"
            style={ankiStatus.ok ? statusSuccessStyle : statusErrorStyle}
            className="flex items-center gap-2 rounded-xl border px-3 py-2 text-xs"
          >
            {ankiStatus.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{ankiStatus.message}</span>
          </div>
        )}
      </section>
    </>
  );
}
