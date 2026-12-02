import type {
  AppVersionMeta,
  LexiconEntry,
  ProAiExampleItem,
  WordPagePayload
} from '@langai/contracts';
import type { AuthClient } from './authClient';
import { ApiError, assertOkJson, normalizeServerUrl, resolveFetch } from './http';

export interface LexiconApiClientOptions {
  serverUrl: string;
  authClient?: Pick<AuthClient, 'getValidAccessToken'>;
  fetchFn?: typeof fetch;
}

export interface ProAiExamplesRequest {
  word: string;
  lemma?: string;
  sourceLang: string;
  nativeLang: string;
  contextSentence?: string;
  partOfSpeech?: string;
  cardId?: string;
}

export interface ProAiExamplesResponse {
  examples: ProAiExampleItem[];
  aiQuotaRemaining?: number;
}

export class LexiconApiClient {
  private readonly baseUrl: string;
  private readonly authClient?: Pick<AuthClient, 'getValidAccessToken'>;
  private readonly fetchFn: typeof fetch;

  constructor(options: LexiconApiClientOptions) {
    this.baseUrl = normalizeServerUrl(options.serverUrl);
    this.authClient = options.authClient;
    this.fetchFn = resolveFetch(options.fetchFn);
  }

  async fetchLexiconEntry(lang: string, lemma: string): Promise<LexiconEntry | null> {
    const headers = await this.buildAuthHeaders(false);
    const url = `${this.baseUrl}/api/v1/lexicon/${encodeURIComponent(lang)}/${encodeURIComponent(lemma)}`;
    const response = await this.fetchFn(url, {
      method: 'GET',
      headers
    });

    if (response.status === 404) {
      return null;
    }

    return assertOkJson<LexiconEntry>(response, 'Failed to fetch lexicon entry');
  }

  async fetchWordPage(cardId: string): Promise<WordPagePayload> {
    const headers = await this.buildAuthHeaders(false);
    const url = `${this.baseUrl}/api/v1/words/${encodeURIComponent(cardId)}`;
    const response = await this.fetchFn(url, {
      method: 'GET',
      headers
    });

    return assertOkJson<WordPagePayload>(response, 'Failed to fetch word page');
  }

  async requestProAiExamples(payload: ProAiExamplesRequest): Promise<ProAiExamplesResponse> {
    const headers = await this.buildAuthHeaders(true);
    headers['Content-Type'] = 'application/json';

    const response = await this.fetchFn(`${this.baseUrl}/api/v1/ai/examples`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });

    const data = await assertOkJson<ProAiExamplesResponse | ProAiExampleItem[]>(
      response,
      'Failed to generate AI examples'
    );

    if (Array.isArray(data)) {
      return { examples: data };
    }
    return data;
  }

  async fetchVersionMeta(): Promise<AppVersionMeta> {
    const response = await this.fetchFn(`${this.baseUrl}/api/v1/meta/version`, {
      method: 'GET'
    });

    return assertOkJson<AppVersionMeta>(response, 'Failed to fetch version metadata');
  }

  private async buildAuthHeaders(required: boolean): Promise<Record<string, string>> {
    const headers: Record<string, string> = {};
    if (!this.authClient) {
      return headers;
    }

    const token = await this.authClient.getValidAccessToken();
    if (!token) {
      if (required) {
        throw new ApiError('Not authenticated', 401, 'UNAUTHENTICATED');
      }
      return headers;
    }

    headers.Authorization = `Bearer ${token}`;
    return headers;
  }
}
