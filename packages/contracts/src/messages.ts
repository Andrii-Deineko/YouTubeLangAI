import type { AuthSession, AuthUser } from './auth';
import type { LexiconEntry } from './lexicon';
import type { LLMConfig } from './settings';
import type { InterceptedSubtitlePayload, Json3Response } from './subtitles';
import type { ProAiExampleItem, SyncPushResponse } from './sync';
import type {
  AIExplanation,
  QuickTranslationResult,
  SubtitleVocabIndexEntry,
  VocabularyCard
} from './vocabulary';
import {
  POST_MESSAGE_SOURCE_ISOLATED,
  POST_MESSAGE_SOURCE_MAIN,
  type PlayerChapterItem,
  type PlayerQualityOption
} from './plugins';

export type PlayerCommandAction =
  | 'play'
  | 'pause'
  | 'seek'
  | 'setVolume'
  | 'setMuted'
  | 'setQuality'
  | 'toggleTheater'
  | 'requestMetadata';

export interface PlayerCommandPayload {
  command: PlayerCommandAction;
  value?: number | boolean | string;
}

export interface PlayerMetadataPayload {
  qualities?: readonly PlayerQualityOption[];
  chapters?: readonly PlayerChapterItem[];
  isLive?: boolean;
  isTheaterMode?: boolean;
  supportsTheaterMode?: boolean;
  volume?: number;
  muted?: boolean;
}

export interface TrackCapturedPayload {
  videoId: string;
  lang: string;
  tlang?: string;
  kind?: string;
  url: string;
  data: Json3Response;
  title?: string;
}

export type MainToIsolatedMessage =
  | {
      source: typeof POST_MESSAGE_SOURCE_MAIN;
      type: 'TRACK_CAPTURED';
      payload: TrackCapturedPayload;
    }
  | {
      source: typeof POST_MESSAGE_SOURCE_MAIN;
      type: 'TRANSLATED_TRACK_CAPTURED';
      payload: TrackCapturedPayload;
    }
  | {
      source: typeof POST_MESSAGE_SOURCE_MAIN;
      type: 'CAPTION_RATE_LIMITED';
      payload: { blockedUntil: number; remainingMs?: number };
    }
  | {
      source: typeof POST_MESSAGE_SOURCE_MAIN;
      type: 'TRACK_ERROR';
      payload: { error: string; url?: string };
    }
  | {
      source: typeof POST_MESSAGE_SOURCE_MAIN;
      type: 'SUBTITLES_INTERCEPTED';
      payload: InterceptedSubtitlePayload;
    }
  | {
      source: typeof POST_MESSAGE_SOURCE_MAIN;
      type: 'MEDIA_INFO';
      payload: { title: string; url: string };
    }
  | {
      source: typeof POST_MESSAGE_SOURCE_MAIN;
      type: 'PLAYER_METADATA';
      payload: PlayerMetadataPayload;
    };

export type IsolatedToMainMessage =
  | {
      source: typeof POST_MESSAGE_SOURCE_ISOLATED;
      type: 'NAVIGATED';
      payload: { videoId: string };
    }
  | {
      source: typeof POST_MESSAGE_SOURCE_ISOLATED;
      type: 'REQUEST_TRANSLATED_TRACK';
      payload: { nativeLang?: string; targetLang?: string; videoId?: string };
    }
  | {
      source: typeof POST_MESSAGE_SOURCE_ISOLATED;
      type: 'LANGAI_SET_DISABLED';
      disabled: boolean;
    }
  | {
      source: typeof POST_MESSAGE_SOURCE_ISOLATED;
      type: 'PLAYER_COMMAND';
      payload: PlayerCommandPayload;
    };

export type RuntimeRequest =
  | {
      type: 'QUICK_TRANSLATE';
      payload: {
        text: string;
        sourceLang?: string;
        nativeLang: string;
      };
    }
  | {
      type: 'AI_EXPLAIN';
      payload: {
        videoId: string;
        cueId: string;
        target: string;
        prevSentence: string;
        currentSentence: string;
        nextSentence: string;
        videoTitle: string;
        nativeLang: string;
        fallbackModel?: string;
      };
    }
  | {
      type: 'ANKI_TEST';
      payload: { url: string };
    }
  | {
      type: 'ANKI_EXPORT_CARDS';
      payload: { url: string; deckName: string; cards: VocabularyCard[] };
    }
  | {
      type: 'LLM_TEST';
      payload: { llmConfig: LLMConfig };
    }
  | {
      type: 'FETCH_AVAILABLE_MODELS';
      payload: { baseUrl: string; apiKey: string };
    }
  | {
      type: 'OPEN_EXTENSION_POPUP';
      payload?: { tab?: 'trainer' | 'vocabulary' | 'settings' };
    }
  | {
      type: 'FETCH_SUBTITLE_TEXT';
      payload: { url: string };
    }
  | {
      type: 'FREE_TRANSLATE_CUES';
      payload: {
        videoId: string;
        cues: Array<{ id: string; text: string; startTime?: number; endTime?: number }>;
        sourceLang?: string;
        targetLang: string;
        priorityTime?: number;
        forceRetry?: boolean;
      };
    }
  | {
      type: 'CANCEL_FREE_TRANSLATION';
      payload?: {
        videoId?: string;
        targetLang?: string;
      };
    }
  | {
      type: 'INJECT_MAIN_INTERCEPTOR';
      payload?: { serviceId?: string };
    }
  | {
      type: 'ENABLE_SERVICE_MODULE';
      payload: { serviceId: string };
    }
  | {
      type: 'DISABLE_SERVICE_MODULE';
      payload: { serviceId: string };
    }
  | {
      type: 'GET_SERVICE_MODULE_STATUS';
      payload: { serviceId: string };
    }
  | {
      type: 'GET_ALL_SERVICE_STATUSES';
    }
  | {
      type: 'SYNC_SERVICE_MODULES';
    }
  | {
      type: 'ENABLE_CUSTOM_DOMAIN';
      payload: {
        hostname: string;
        originPattern?: string;
        tabId?: number;
        parentHostname?: string;
      };
    }
  | {
      type: 'DISABLE_CUSTOM_DOMAIN';
      payload: {
        hostname: string;
      };
    }
  | {
      type: 'GET_CUSTOM_DOMAINS';
    }
  | {
      type: 'REPORT_ACTIVE_PLAYER';
      payload: {
        playerId: string | null;
        playerName: string | null;
        serviceId: string;
        frameHostname: string;
        isTopFrame: boolean;
        crossOriginIframeHosts?: string[];
      };
    }
  | {
      type: 'GET_ACTIVE_TAB_PLAYER_STATUS';
      payload: {
        tabId?: number;
        url: string;
      };
    }
  | {
      type: 'VOCAB_SAVE_CARD';
      payload: {
        card: VocabularyCard;
      };
    }
  | {
      type: 'VOCAB_GET_ALL';
    }
  | {
      type: 'VOCAB_GET_SUBTITLE_INDEX';
      payload: {
        lang: string;
      };
    }
  | {
      type: 'VOCAB_UPDATE_CARD';
      payload: {
        card: VocabularyCard;
      };
    }
  | {
      type: 'VOCAB_DELETE_CARD';
      payload: {
        cardId: string;
      };
    }
  | {
      type: 'CONSUME_DEEP_LINK_TIMESTAMP';
    }
  | {
      type: 'AUTH_LOGIN';
      payload: { email: string; password: string };
    }
  | {
      type: 'AUTH_REGISTER';
      payload: { email: string; password: string; displayName?: string };
    }
  | {
      type: 'AUTH_GOOGLE';
      payload: { idToken: string };
    }
  | {
      type: 'AUTH_LOGOUT';
    }
  | {
      type: 'AUTH_REFRESH';
    }
  | {
      type: 'AUTH_ME';
    }
  | {
      type: 'SYNC_NOW';
      payload?: { forceFull?: boolean };
    }
  | {
      type: 'FETCH_LEXICON_ENTRY';
      payload: { lang: string; lemma: string; includeKorp?: boolean };
    }
  | {
      type: 'REQUEST_PRO_AI_EXAMPLES';
      payload: {
        lang: string;
        lemma: string;
        nativeLang: string;
        partOfSpeech?: string;
        count?: number;
      };
    }
  | {
      type: 'RECORD_WATCH_ACTIVITY';
      payload: {
        videoId: string;
        videoTitle: string;
        source: string;
        sourceLabel?: string;
        sourceUrl?: string;
        sourceLang?: string;
        nativeLang?: string;
        activity: 'translate' | 'save';
      };
    };

export interface ServiceModuleStatus {
  serviceId: string;
  enabled: boolean;
  hasPermission: boolean;
  registered: boolean;
}

export interface CustomDomainEntry {
  hostname: string;
  originPattern: string;
  enabled: boolean;
  addedAt: string;
  parentHostname?: string;
}

export interface ActiveTabPlayerStatus {
  hostname: string;
  originPattern: string | null;
  supported: boolean;
  builtInServiceId?: string;
  builtInServiceName?: string;
  builtInEnabled?: boolean;
  builtInIsStatic?: boolean;
  customDomainEnabled: boolean;
  hasPermission: boolean;
  detectedPlayerId: string | null;
  detectedPlayerName: string | null;
  detectedServiceId: string | null;
  crossOriginIframeHosts: string[];
}

export type RuntimeResponse<T> = { ok: true; data: T } | { ok: false; error: string };

export type QuickTranslateResponse = RuntimeResponse<QuickTranslationResult>;
export type AIExplainResponse = RuntimeResponse<AIExplanation>;
export type AnkiTestResponse = RuntimeResponse<{ version: number }>;
export type AnkiExportResult = { added: number; skipped?: number; errors: string[] };
export type AnkiExportResponse = RuntimeResponse<AnkiExportResult>;

export interface LLMTestResult {
  resolvedUrl?: string;
  status?: number;
  model?: string;
  replyPreview?: string;
  models?: string[];
}

export type LLMTestResponse = RuntimeResponse<LLMTestResult>;
export type FetchModelsResponse = RuntimeResponse<string[]>;

export interface TranslationRuntimeStatus {
  state: 'idle' | 'translating' | 'cooldown';
  retryAt?: number;
}

export type FreeTranslateCuesResponse = RuntimeResponse<{
  translations: Array<{ id: string; text: string }>;
  status: TranslationRuntimeStatus;
}>;

export type ServiceModuleStatusResponse = RuntimeResponse<ServiceModuleStatus>;
export type AllServiceStatusesResponse = RuntimeResponse<Record<string, ServiceModuleStatus>>;
export type CustomDomainActionResponse = RuntimeResponse<{
  entry?: CustomDomainEntry;
  domains: CustomDomainEntry[];
  permissionRevoked?: boolean;
}>;
export type CustomDomainsListResponse = RuntimeResponse<CustomDomainEntry[]>;
export type ActiveTabPlayerStatusResponse = RuntimeResponse<ActiveTabPlayerStatus>;
export type VocabSaveCardResponse = RuntimeResponse<VocabularyCard>;
export type VocabGetAllResponse = RuntimeResponse<VocabularyCard[]>;
export type VocabGetSubtitleIndexResponse = RuntimeResponse<SubtitleVocabIndexEntry[]>;
export type VocabUpdateCardResponse = RuntimeResponse<VocabularyCard>;
export type VocabDeleteCardResponse = RuntimeResponse<boolean>;
export type ConsumeDeepLinkTimestampResponse = RuntimeResponse<{ timestampSec: number | null }>;
export type AuthSessionResponse = RuntimeResponse<AuthSession>;
export type AuthUserResponse = RuntimeResponse<AuthUser | null>;
export type AuthLogoutResponse = RuntimeResponse<boolean>;
export type SyncNowResponse = RuntimeResponse<SyncPushResponse & { pulledCards: number; pulledHistory: number }>;
export type FetchLexiconEntryResponse = RuntimeResponse<LexiconEntry | null>;
export type RequestProAiExamplesResponse = RuntimeResponse<{
  examples: ProAiExampleItem[];
  quotaRemaining: number;
}>;
export type RecordWatchActivityResponse = RuntimeResponse<boolean>;
