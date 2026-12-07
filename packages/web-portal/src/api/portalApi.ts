import type {
  AuthSession,
  AuthUser,
  LexiconEntry,
  ProAiExampleItem,
  UserRole,
  VocabularyCard,
  WatchHistoryItem,
  WordPagePayload
} from '@langai/contracts';

export const PORTAL_SESSION_STORAGE_KEY = 'langai_portal_session';

export class PortalApiError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'PortalApiError';
    this.status = status;
  }
}

export interface RequestProAiExamplesParams {
  cardId?: string;
  lang: string;
  lemma: string;
  nativeLang?: string;
  partOfSpeech?: string;
}

export interface RequestProAiExamplesResponse {
  examples: ProAiExampleItem[];
  aiQuotaRemaining?: number;
}

export interface AdminUserPatch {
  role?: UserRole;
  aiMonthlyQuota?: number;
}

function getApiBaseUrl(): string {
  const configured = import.meta.env?.VITE_API_URL;
  if (typeof configured === 'string') {
    const trimmed = configured.trim();
    if (trimmed === '' || trimmed === '/') {
      return '';
    }
    return trimmed.replace(/\/+$/, '');
  }
  if (import.meta.env?.PROD) {
    return '';
  }
  return 'http://localhost:4000';
}

export function getStoredSession(): AuthSession | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(PORTAL_SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'accessToken' in parsed &&
      'user' in parsed &&
      typeof (parsed as { accessToken: unknown }).accessToken === 'string'
    ) {
      return parsed as AuthSession;
    }
    return null;
  } catch {
    return null;
  }
}

export function setStoredSession(session: AuthSession): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(PORTAL_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredSession(): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.removeItem(PORTAL_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const baseUrl = getApiBaseUrl();
  const session = getStoredSession();
  const headers = new Headers(init.headers);

  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (session?.accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${session.accessToken}`);
  }

  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers
  });

  if (!response.ok) {
    let errorMessage = `Request failed (${response.status})`;
    try {
      const errorBody: unknown = await response.json();
      if (
        typeof errorBody === 'object' &&
        errorBody !== null &&
        'error' in errorBody &&
        typeof (errorBody as { error: unknown }).error === 'string'
      ) {
        errorMessage = (errorBody as { error: string }).error;
      } else if (
        typeof errorBody === 'object' &&
        errorBody !== null &&
        'message' in errorBody &&
        typeof (errorBody as { message: unknown }).message === 'string'
      ) {
        errorMessage = (errorBody as { message: string }).message;
      }
    } catch {
      // Keep default status message
    }
    throw new PortalApiError(errorMessage, response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

function unwrapArray<T>(data: unknown, keys: string[]): T[] {
  if (Array.isArray(data)) {
    return data as T[];
  }
  if (typeof data === 'object' && data !== null) {
    const record = data as Record<string, unknown>;
    for (const key of keys) {
      if (Array.isArray(record[key])) {
        return record[key] as T[];
      }
    }
  }
  return [];
}

export const portalApi = {
  async login(email: string, password: string): Promise<AuthSession> {
    const session = await apiRequest<AuthSession>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    setStoredSession(session);
    return session;
  },

  async register(email: string, password: string, displayName?: string): Promise<AuthSession> {
    const payload: { email: string; password: string; displayName?: string } = {
      email,
      password
    };
    if (displayName && displayName.trim()) {
      payload.displayName = displayName.trim();
    }
    const session = await apiRequest<AuthSession>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    setStoredSession(session);
    return session;
  },

  async loginWithGoogle(idToken: string): Promise<AuthSession> {
    const session = await apiRequest<AuthSession>('/api/v1/auth/google', {
      method: 'POST',
      body: JSON.stringify({ idToken })
    });
    setStoredSession(session);
    return session;
  },

  async logout(): Promise<void> {
    const session = getStoredSession();
    try {
      if (session?.refreshToken) {
        await apiRequest<void>('/api/v1/auth/logout', {
          method: 'POST',
          body: JSON.stringify({ refreshToken: session.refreshToken })
        });
      }
    } catch {
      // Clear local session even if server logout fails
    } finally {
      clearStoredSession();
    }
  },

  async getMe(): Promise<AuthUser> {
    const data = await apiRequest<AuthUser | { user: AuthUser }>('/api/v1/auth/me');
    const user = 'user' in data ? data.user : data;
    const existing = getStoredSession();
    if (existing) {
      setStoredSession({ ...existing, user });
    }
    return user;
  },

  async getCards(filters?: {
    search?: string;
    lang?: string;
    mastery?: number;
  }): Promise<VocabularyCard[]> {
    const params = new URLSearchParams();
    if (filters?.search?.trim()) {
      params.set('search', filters.search.trim());
    }
    if (filters?.lang && filters.lang !== 'all') {
      params.set('lang', filters.lang);
    }
    if (filters?.mastery !== undefined) {
      params.set('mastery', String(filters.mastery));
    }
    const qs = params.toString();
    const data = await apiRequest<unknown>(`/api/v1/cards${qs ? `?${qs}` : ''}`);
    return unwrapArray<VocabularyCard>(data, ['cards', 'items']);
  },

  async getHistory(): Promise<WatchHistoryItem[]> {
    const data = await apiRequest<unknown>('/api/v1/history');
    return unwrapArray<WatchHistoryItem>(data, ['items', 'history', 'watchHistory']);
  },

  async getWordPage(cardId: string): Promise<WordPagePayload> {
    return apiRequest<WordPagePayload>(`/api/v1/words/${encodeURIComponent(cardId)}`);
  },

  async getLexiconEntry(lang: string, lemma: string): Promise<LexiconEntry> {
    const data = await apiRequest<LexiconEntry | { entry: LexiconEntry }>(
      `/api/v1/lexicon/${encodeURIComponent(lang)}/${encodeURIComponent(lemma)}`
    );
    return 'entry' in data ? data.entry : data;
  },

  async requestProAiExamples(
    params: RequestProAiExamplesParams
  ): Promise<RequestProAiExamplesResponse> {
    const data = await apiRequest<
      RequestProAiExamplesResponse | { aiExamples: ProAiExampleItem[]; aiQuotaRemaining?: number }
    >('/api/v1/ai/examples', {
      method: 'POST',
      body: JSON.stringify(params)
    });
    if ('examples' in data) {
      return data;
    }
    return {
      examples: data.aiExamples,
      aiQuotaRemaining: data.aiQuotaRemaining
    };
  },

  async getAdminUsers(): Promise<AuthUser[]> {
    const data = await apiRequest<unknown>('/api/v1/admin/users');
    return unwrapArray<AuthUser>(data, ['users', 'items']);
  },

  async updateAdminUser(userId: string, patch: AdminUserPatch): Promise<AuthUser> {
    const data = await apiRequest<AuthUser | { user: AuthUser }>(
      `/api/v1/admin/users/${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch)
      }
    );
    return 'user' in data ? data.user : data;
  }
};
