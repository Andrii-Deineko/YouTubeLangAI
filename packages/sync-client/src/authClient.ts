import type { AuthSession, AuthUser } from '@langai/contracts';
import { ApiError, assertOkJson, normalizeServerUrl, resolveFetch } from './http';

const REFRESH_BUFFER_MS = 60_000;

export interface AuthClientOptions {
  serverUrl: string;
  fetchFn?: typeof fetch;
  getSession: () => Promise<AuthSession | null>;
  setSession: (session: AuthSession | null) => Promise<void>;
}

export class AuthClient {
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly getSession: () => Promise<AuthSession | null>;
  private readonly setSession: (session: AuthSession | null) => Promise<void>;
  private inFlightRefresh: Promise<AuthSession | null> | null = null;

  constructor(options: AuthClientOptions) {
    this.baseUrl = normalizeServerUrl(options.serverUrl);
    this.fetchFn = resolveFetch(options.fetchFn);
    this.getSession = options.getSession;
    this.setSession = options.setSession;
  }

  async register(email: string, password: string, displayName?: string): Promise<AuthSession> {
    const payload: Record<string, string> = { email, password };
    if (displayName !== undefined) {
      payload.displayName = displayName;
    }

    const response = await this.fetchFn(`${this.baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const session = await assertOkJson<AuthSession>(response, 'Registration failed');
    await this.setSession(session);
    return session;
  }

  async login(email: string, password: string): Promise<AuthSession> {
    const response = await this.fetchFn(`${this.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });

    const session = await assertOkJson<AuthSession>(response, 'Login failed');
    await this.setSession(session);
    return session;
  }

  async loginWithGoogle(idToken: string): Promise<AuthSession> {
    const response = await this.fetchFn(`${this.baseUrl}/api/v1/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken })
    });

    const session = await assertOkJson<AuthSession>(response, 'Google login failed');
    await this.setSession(session);
    return session;
  }

  async refresh(): Promise<AuthSession | null> {
    if (this.inFlightRefresh) {
      return this.inFlightRefresh;
    }

    const promise = this.performRefresh();
    this.inFlightRefresh = promise;
    try {
      return await promise;
    } finally {
      if (this.inFlightRefresh === promise) {
        this.inFlightRefresh = null;
      }
    }
  }

  async logout(): Promise<void> {
    const session = await this.getSession();
    try {
      if (session) {
        await this.fetchFn(`${this.baseUrl}/api/v1/auth/logout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.accessToken}`
          },
          body: JSON.stringify({ refreshToken: session.refreshToken })
        });
      }
    } catch {
      // Best-effort remote revocation; always clear local session.
    } finally {
      await this.setSession(null);
    }
  }

  async getMe(): Promise<AuthUser | null> {
    let token = await this.getValidAccessToken();
    if (!token) {
      return null;
    }

    let response = await this.fetchFn(`${this.baseUrl}/api/v1/auth/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    if (response.status === 401) {
      const refreshed = await this.refresh();
      if (!refreshed) {
        return null;
      }
      token = refreshed.accessToken;
      response = await this.fetchFn(`${this.baseUrl}/api/v1/auth/me`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      if (response.status === 401) {
        await this.setSession(null);
        return null;
      }
    }

    const data = await assertOkJson<AuthUser | { user: AuthUser }>(
      response,
      'Failed to load user profile'
    );
    const user = isWrappedUser(data) ? data.user : data;

    const currentSession = await this.getSession();
    if (currentSession) {
      await this.setSession({
        ...currentSession,
        user
      });
    }

    return user;
  }

  async getValidAccessToken(): Promise<string | null> {
    const session = await this.getSession();
    if (!session || !session.accessToken) {
      return null;
    }

    const expiresAtMs = Date.parse(session.expiresAt);
    const isExpiringSoon =
      Number.isNaN(expiresAtMs) || expiresAtMs - Date.now() <= REFRESH_BUFFER_MS;

    if (!isExpiringSoon) {
      return session.accessToken;
    }

    const refreshed = await this.refresh();
    return refreshed ? refreshed.accessToken : null;
  }

  private async performRefresh(): Promise<AuthSession | null> {
    const session = await this.getSession();
    if (!session || !session.refreshToken) {
      return null;
    }

    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken })
      });
    } catch {
      return null;
    }

    if (response.status === 401 || response.status === 403) {
      await this.setSession(null);
      return null;
    }

    if (!response.ok) {
      return null;
    }

    try {
      const nextSession = await assertOkJson<AuthSession>(response, 'Token refresh failed');
      await this.setSession(nextSession);
      return nextSession;
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        await this.setSession(null);
      }
      return null;
    }
  }
}

function isWrappedUser(data: AuthUser | { user: AuthUser }): data is { user: AuthUser } {
  return typeof data === 'object' && data !== null && 'user' in data && Boolean(data.user);
}
