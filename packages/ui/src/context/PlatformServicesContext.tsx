import {
  createContext,
  useContext,
  useMemo,
  type ReactElement,
  type ReactNode
} from 'react';
import type {
  AIExplainResponse,
  AnkiExportResponse,
  FetchLexiconEntryResponse,
  LexiconEntry,
  QuickTranslateResponse,
  RuntimeRequest,
  VocabularyCard
} from '@langai/contracts';
import { getChromeUiGlobal } from '../utils/chromeGlobal';

export type PlatformRuntimeErrorCode = 'RUNTIME_UNAVAILABLE' | 'EMPTY_RESPONSE';

export class PlatformRuntimeError extends Error {
  readonly code: PlatformRuntimeErrorCode;

  constructor(code: PlatformRuntimeErrorCode, message: string) {
    super(message);
    this.name = 'PlatformRuntimeError';
    this.code = code;
  }
}

export interface TranslateQuickParams {
  text: string;
  sourceLang?: string;
  nativeLang: string;
}

export interface ExplainWithAiParams {
  videoId?: string;
  contextId?: string;
  cueId: string;
  target: string;
  prevSentence: string;
  currentSentence: string;
  nextSentence: string;
  videoTitle?: string;
  contextTitle?: string;
  nativeLang: string;
  fallbackModel?: string;
}

export interface FetchLexiconEntryParams {
  lang: string;
  lemma: string;
  includeKorp?: boolean;
}

export interface ExportAnkiParams {
  url: string;
  deckName: string;
  cards: VocabularyCard[];
}

export interface PlatformServices {
  translateQuick: (params: TranslateQuickParams) => Promise<QuickTranslateResponse>;
  explainWithAi: (params: ExplainWithAiParams) => Promise<AIExplainResponse>;
  fetchLexiconEntry: (params: FetchLexiconEntryParams) => Promise<LexiconEntry | null>;
  openExternalUrl: (url: string) => void | Promise<void>;
  exportAnki?: (params: ExportAnkiParams) => Promise<AnkiExportResponse>;
  openSettings?: (tab?: 'trainer' | 'vocabulary' | 'settings') => void | Promise<void>;
  isAiAvailable?: boolean;
}

function sendChromeRuntimeMessage<TRes>(message: RuntimeRequest): Promise<TRes> {
  return new Promise((resolve, reject) => {
    try {
      const chromeApi = getChromeUiGlobal();
      const sendMessage = chromeApi?.runtime?.sendMessage;
      if (!chromeApi?.runtime?.id || typeof sendMessage !== 'function') {
        reject(
          new PlatformRuntimeError(
            'RUNTIME_UNAVAILABLE',
            'Extension was updated — please reload the page (F5)'
          )
        );
        return;
      }

      sendMessage<TRes>(message, (response: TRes | undefined) => {
        const lastError = getChromeUiGlobal()?.runtime?.lastError;
        if (lastError) {
          reject(new Error(lastError.message ?? 'Extension runtime error'));
          return;
        }
        if (!response) {
          reject(
            new PlatformRuntimeError(
              'EMPTY_RESPONSE',
              'Empty response from background service worker'
            )
          );
          return;
        }
        resolve(response);
      });
    } catch (err) {
      reject(
        err instanceof Error
          ? err
          : new PlatformRuntimeError(
              'RUNTIME_UNAVAILABLE',
              'Extension was updated — please reload the page (F5)'
            )
      );
    }
  });
}

export const defaultChromePlatformServices: PlatformServices = {
  translateQuick({ text, sourceLang, nativeLang }: TranslateQuickParams): Promise<QuickTranslateResponse> {
    return sendChromeRuntimeMessage<QuickTranslateResponse>({
      type: 'QUICK_TRANSLATE',
      payload: {
        text,
        ...(sourceLang ? { sourceLang } : {}),
        nativeLang
      }
    });
  },

  explainWithAi(params: ExplainWithAiParams): Promise<AIExplainResponse> {
    return sendChromeRuntimeMessage<AIExplainResponse>({
      type: 'AI_EXPLAIN',
      payload: {
        videoId: params.videoId || params.contextId || 'unknown',
        cueId: params.cueId,
        target: params.target,
        prevSentence: params.prevSentence,
        currentSentence: params.currentSentence,
        nextSentence: params.nextSentence,
        videoTitle: params.videoTitle ?? params.contextTitle ?? '',
        nativeLang: params.nativeLang,
        ...(params.fallbackModel ? { fallbackModel: params.fallbackModel } : {})
      }
    });
  },

  fetchLexiconEntry({ lang, lemma, includeKorp }: FetchLexiconEntryParams): Promise<LexiconEntry | null> {
    return new Promise((resolve) => {
      try {
        const sendMessage = getChromeUiGlobal()?.runtime?.sendMessage;
        if (typeof sendMessage !== 'function') {
          resolve(null);
          return;
        }
        const request: RuntimeRequest = {
          type: 'FETCH_LEXICON_ENTRY',
          payload: {
            lang,
            lemma,
            ...(includeKorp !== undefined ? { includeKorp } : {})
          }
        };
        sendMessage<FetchLexiconEntryResponse>(
          request,
          (response: FetchLexiconEntryResponse | undefined) => {
            const lastError = getChromeUiGlobal()?.runtime?.lastError;
            if (lastError || !response || !response.ok) {
              resolve(null);
              return;
            }
            resolve(response.data);
          }
        );
      } catch {
        resolve(null);
      }
    });
  },

  async openExternalUrl(url: string): Promise<void> {
    if (!url) return;
    try {
      const createTab = getChromeUiGlobal()?.tabs?.create;
      if (typeof createTab === 'function') {
        await createTab({ url });
        return;
      }
    } catch {
      // Fall back to window.open below
    }
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  },

  exportAnki({ url, deckName, cards }: ExportAnkiParams): Promise<AnkiExportResponse> {
    return sendChromeRuntimeMessage<AnkiExportResponse>({
      type: 'ANKI_EXPORT_CARDS',
      payload: { url, deckName, cards }
    });
  },

  async openSettings(tab = 'settings'): Promise<void> {
    try {
      await sendChromeRuntimeMessage({
        type: 'OPEN_EXTENSION_POPUP',
        payload: { tab }
      });
    } catch {
      // Ignore if popup open is unsupported in current context
    }
  }
};

export const PlatformServicesContext = createContext<PlatformServices>(
  defaultChromePlatformServices
);

export interface PlatformServicesProviderProps {
  services?: Partial<PlatformServices>;
  value?: Partial<PlatformServices>;
  children: ReactNode;
}

export function PlatformServicesProvider({
  services,
  value,
  children
}: PlatformServicesProviderProps): ReactElement {
  const overrides = services ?? value;
  const translateQuick = overrides?.translateQuick;
  const explainWithAi = overrides?.explainWithAi;
  const fetchLexiconEntry = overrides?.fetchLexiconEntry;
  const openExternalUrl = overrides?.openExternalUrl;
  const exportAnki = overrides?.exportAnki;
  const openSettings = overrides?.openSettings;
  const isAiAvailable = overrides?.isAiAvailable;
  const hasExportAnkiOverride = overrides !== undefined && 'exportAnki' in overrides;
  const hasOpenSettingsOverride = overrides !== undefined && 'openSettings' in overrides;

  const merged = useMemo<PlatformServices>(
    () => ({
      translateQuick: translateQuick ?? defaultChromePlatformServices.translateQuick,
      explainWithAi: explainWithAi ?? defaultChromePlatformServices.explainWithAi,
      fetchLexiconEntry: fetchLexiconEntry ?? defaultChromePlatformServices.fetchLexiconEntry,
      openExternalUrl: openExternalUrl ?? defaultChromePlatformServices.openExternalUrl,
      exportAnki: hasExportAnkiOverride ? exportAnki : defaultChromePlatformServices.exportAnki,
      openSettings: hasOpenSettingsOverride
        ? openSettings
        : defaultChromePlatformServices.openSettings,
      ...(isAiAvailable !== undefined ? { isAiAvailable } : {})
    }),
    [
      translateQuick,
      explainWithAi,
      fetchLexiconEntry,
      openExternalUrl,
      exportAnki,
      openSettings,
      isAiAvailable,
      hasExportAnkiOverride,
      hasOpenSettingsOverride
    ]
  );

  return (
    <PlatformServicesContext.Provider value={merged}>
      {children}
    </PlatformServicesContext.Provider>
  );
}

export function usePlatformServices(): PlatformServices {
  return useContext(PlatformServicesContext);
}
