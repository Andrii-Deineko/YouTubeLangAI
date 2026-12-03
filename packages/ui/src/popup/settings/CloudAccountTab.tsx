import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactElement } from 'react';
import {
  Cloud,
  ExternalLink,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  UserPlus
} from 'lucide-react';
import type {
  AuthLogoutResponse,
  AuthSessionResponse,
  RuntimeRequest,
  SyncNowResponse,
  UserSettings
} from '@langai/contracts';
import { getUiStrings } from '../../i18n/translations';
import { ensureHostPermissionForUrl } from '../../utils/permissions';
import {
  accentBtnStyle,
  activePillStyle,
  innerCardStyle,
  mutedTextStyle,
  primaryTextStyle,
  sectionCardStyle,
  segmentedTrackStyle
} from './styles';

export interface CloudAccountTabProps {
  settings: UserSettings;
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
}

function sendRuntimeMessage<T>(request: RuntimeRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      reject(new Error('Extension runtime unavailable'));
      return;
    }
    chrome.runtime.sendMessage(request, (response: T | undefined) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!response) {
        reject(new Error('Empty response from background service worker'));
        return;
      }
      resolve(response);
    });
  });
}

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

const EMAIL_SUGGESTION_DOMAINS = [
  'gmail.com',
  'outlook.com',
  'icloud.com',
  'proton.me',
  'ukr.net'
] as const;

function buildEmailSuggestions(rawInput: string): string[] {
  const trimmed = rawInput.trim();
  if (!trimmed || /\s/.test(trimmed)) return [];
  const atIdx = trimmed.indexOf('@');
  if (atIdx === -1) {
    return EMAIL_SUGGESTION_DOMAINS.map((domain) => `${trimmed}@${domain}`);
  }
  const localPart = trimmed.slice(0, atIdx);
  const domainPrefix = trimmed.slice(atIdx + 1).toLowerCase();
  if (!localPart) return [];
  return EMAIL_SUGGESTION_DOMAINS.filter(
    (domain) => domain.startsWith(domainPrefix) && domain !== domainPrefix
  ).map((domain) => `${localPart}@${domain}`);
}

function generateStrongPassword(length = 20): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*()-_=+';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string): string => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return pool[(buf[0] ?? 0) % pool.length] ?? pool[0] ?? 'A';
  };
  const chars = [
    pick(upper),
    pick(upper),
    pick(lower),
    pick(lower),
    pick(digits),
    pick(digits),
    pick(symbols),
    pick(symbols)
  ];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const j = (buf[0] ?? 0) % (i + 1);
    const tmp = chars[i] ?? '';
    chars[i] = chars[j] ?? '';
    chars[j] = tmp;
  }
  return chars.join('');
}

function isStrongPasswordAutoApproved(password: string): boolean {
  return (
    password.length >= 12 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
}

export function CloudAccountTab({
  settings,
  onUpdateSettings
}: CloudAccountTabProps): ReactElement {
  const t = getUiStrings(settings.uiLanguage);
  const session = settings.authSession;
  const user = session?.user ?? null;
  const isLoggedIn = Boolean(user && user.role !== 'guest');

  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const passwordInputRef = useRef<HTMLInputElement | null>(null);
  const emailSuggestions = useMemo(
    () => (authMode === 'register' ? buildEmailSuggestions(email) : []),
    [authMode, email]
  );
  const strongPasswordApproved = useMemo(
    () => authMode === 'register' && isStrongPasswordAutoApproved(password),
    [authMode, password]
  );

  useEffect(() => {
    const input = passwordInputRef.current;
    if (!input) return;
    if (authMode === 'register') {
      input.setAttribute(
        'passwordrules',
        'minlength: 12; required: lower; required: upper; required: digit; required: special;'
      );
    } else {
      input.removeAttribute('passwordrules');
    }
  }, [authMode]);
  const [serverUrlDraft, setServerUrlDraft] = useState(settings.serverUrl);
  const [portalUrlDraft, setPortalUrlDraft] = useState(settings.portalUrl);

  const [authLoading, setAuthLoading] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setServerUrlDraft(settings.serverUrl);
  }, [settings.serverUrl]);

  useEffect(() => {
    setPortalUrlDraft(settings.portalUrl);
  }, [settings.portalUrl]);

  const commitServerUrl = async (): Promise<string> => {
    const cleaned = normalizeBaseUrl(serverUrlDraft) || settings.serverUrl;
    if (cleaned !== settings.serverUrl) {
      await onUpdateSettings({ serverUrl: cleaned });
    }
    return cleaned;
  };

  const commitPortalUrl = async (): Promise<void> => {
    const cleaned = normalizeBaseUrl(portalUrlDraft) || settings.portalUrl;
    if (cleaned !== settings.portalUrl) {
      await onUpdateSettings({ portalUrl: cleaned });
    }
  };

  const handleAuthSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (authLoading) return;
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) return;

    setAuthLoading(true);
    setStatusMessage(null);
    try {
      const activeServerUrl = await commitServerUrl();
      await commitPortalUrl();

      const perm = await ensureHostPermissionForUrl(activeServerUrl);
      if (!perm.granted) {
        setStatusMessage({
          type: 'error',
          text: t.llmPermissionDenied(perm.originPattern ?? activeServerUrl)
        });
        return;
      }

      const request: RuntimeRequest =
        authMode === 'login'
          ? {
              type: 'AUTH_LOGIN',
              payload: { email: trimmedEmail, password }
            }
          : {
              type: 'AUTH_REGISTER',
              payload: {
                email: trimmedEmail,
                password,
                ...(displayName.trim() ? { displayName: displayName.trim() } : {})
              }
            };

      const res = await sendRuntimeMessage<AuthSessionResponse>(request);
      if (!res.ok) {
        setStatusMessage({ type: 'error', text: res.error });
        return;
      }

      await onUpdateSettings({ authSession: res.data });
      setPassword('');
      setStatusMessage(null);
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Authentication failed'
      });
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSyncNow = async (): Promise<void> => {
    if (syncLoading) return;
    setSyncLoading(true);
    setStatusMessage(null);
    try {
      const activeServerUrl = await commitServerUrl();
      const perm = await ensureHostPermissionForUrl(activeServerUrl);
      if (!perm.granted) {
        setStatusMessage({
          type: 'error',
          text: t.llmPermissionDenied(perm.originPattern ?? activeServerUrl)
        });
        return;
      }

      const res = await sendRuntimeMessage<SyncNowResponse>({
        type: 'SYNC_NOW',
        payload: {}
      });
      if (!res.ok) {
        setStatusMessage({ type: 'error', text: res.error || t.syncFailed });
        return;
      }

      setStatusMessage({
        type: 'success',
        text: `${t.syncSuccess} (+${res.data.pulledCards})`
      });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t.syncFailed
      });
    } finally {
      setSyncLoading(false);
    }
  };

  const handleSignOut = async (): Promise<void> => {
    if (logoutLoading) return;
    setLogoutLoading(true);
    setStatusMessage(null);
    try {
      await sendRuntimeMessage<AuthLogoutResponse>({ type: 'AUTH_LOGOUT' });
    } catch {
      // Clear local session even if server logout call fails offline
    } finally {
      await onUpdateSettings({ authSession: null });
      setLogoutLoading(false);
    }
  };

  const portalWordsUrl = `${normalizeBaseUrl(settings.portalUrl || 'http://localhost:4173')}/words`;

  return (
    <>
      <section className="space-y-2.5 rounded-2xl border p-3" style={sectionCardStyle}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Cloud className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ytai-accent)' }} />
              <span
                className="text-[0.6875rem] font-semibold uppercase tracking-wider"
                style={mutedTextStyle}
              >
                {t.cloudAccountTitle}
              </span>
            </div>
            <p className="mt-0.5 text-[0.625rem] leading-tight" style={mutedTextStyle}>
              {isLoggedIn ? t.cloudAccountDesc : t.guestModeDesc}
            </p>
          </div>
          {isLoggedIn && user && (
            <span
              className="shrink-0 rounded-md border px-2 py-0.5 font-mono text-[0.625rem] font-bold uppercase tracking-wider"
              style={{
                backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.16)',
                borderColor: 'rgba(var(--ytai-accent-rgb), 0.35)',
                color: 'var(--ytai-accent)'
              }}
            >
              {user.role}
            </span>
          )}
        </div>

        {isLoggedIn && user ? (
          <div className="space-y-2.5">
            {/* Account info card */}
            <div className="space-y-1.5 rounded-xl border p-2.5" style={innerCardStyle}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[0.625rem]" style={mutedTextStyle}>
                  {t.emailLabel}
                </span>
                <span
                  className="truncate font-mono text-[0.6875rem] font-medium"
                  style={primaryTextStyle}
                >
                  {user.email}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[0.625rem]" style={mutedTextStyle}>
                  {t.accountRole}
                </span>
                <span
                  className="font-mono text-[0.6875rem] font-semibold uppercase"
                  style={{ color: 'var(--ytai-accent)' }}
                >
                  {user.role}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[0.625rem]" style={mutedTextStyle}>
                  {t.aiQuotaLabel}
                </span>
                <span className="font-mono text-[0.6875rem] font-medium" style={primaryTextStyle}>
                  {user.aiMonthlyUsed} / {user.aiMonthlyQuota}
                </span>
              </div>
            </div>

            {/* Action buttons */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={syncLoading}
                onClick={() => void handleSyncNow()}
                style={accentBtnStyle}
                className="flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {syncLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>{syncLoading ? t.syncing : t.syncNow}</span>
              </button>

              <a
                href={portalWordsUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ borderColor: 'var(--ytai-border)' }}
                className="ytai-control-btn flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="truncate">{t.openWebPortal}</span>
              </a>
            </div>

            <button
              type="button"
              disabled={logoutLoading}
              onClick={() => void handleSignOut()}
              style={{ borderColor: 'var(--ytai-border)' }}
              className="ytai-control-btn flex w-full items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[0.6875rem] font-medium transition hover:border-rose-500/40 hover:text-rose-300 disabled:opacity-50 cursor-pointer"
            >
              {logoutLoading ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <LogOut className="h-3 w-3" />
              )}
              <span>{t.signOut}</span>
            </button>
          </div>
        ) : (
          <form method="post" autoComplete="on" onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-2">
            {/* Sign In / Register mode toggle */}
            <div
              className="grid grid-cols-2 gap-1 rounded-xl border p-0.5"
              style={segmentedTrackStyle}
            >
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setStatusMessage(null);
                }}
                style={authMode === 'login' ? activePillStyle : mutedTextStyle}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[0.6875rem] transition cursor-pointer ${
                  authMode === 'login'
                    ? 'font-semibold shadow-sm'
                    : 'hover:bg-[rgba(var(--ytai-accent-rgb),0.14)]'
                }`}
              >
                <LogIn className="h-3 w-3" />
                <span>{t.signIn}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setStatusMessage(null);
                }}
                style={authMode === 'register' ? activePillStyle : mutedTextStyle}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[0.6875rem] transition cursor-pointer ${
                  authMode === 'register'
                    ? 'font-semibold shadow-sm'
                    : 'hover:bg-[rgba(var(--ytai-accent-rgb),0.14)]'
                }`}
              >
                <UserPlus className="h-3 w-3" />
                <span>{t.register}</span>
              </button>
            </div>

            {authMode === 'register' && (
              <div>
                <label className="mb-1 block text-[0.6875rem]" style={mutedTextStyle}>
                  {t.displayNameLabel}
                </label>
                <input
                  name="name"
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="ytai-input w-full rounded-xl border px-3 py-1.5 text-xs transition"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-[0.6875rem]" style={mutedTextStyle}>
                {authMode === 'login' ? t.loginIdentifierLabel : t.emailLabel}
              </label>
              <input
                name={authMode === 'login' ? 'username' : 'email'}
                type={authMode === 'login' ? 'text' : 'email'}
                inputMode="email"
                required
                spellCheck={false}
                autoCapitalize="none"
                autoComplete={authMode === 'login' ? 'username' : 'email'}
                list={authMode === 'register' ? 'popup-email-suggestions' : undefined}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="ytai-input w-full rounded-xl border px-3 py-1.5 text-xs transition"
              />
              {authMode === 'register' && (
                <datalist id="popup-email-suggestions">
                  {emailSuggestions.map((suggestion) => (
                    <option key={suggestion} value={suggestion} />
                  ))}
                </datalist>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="block text-[0.6875rem]" style={mutedTextStyle}>
                  {t.passwordLabel}
                </label>
                <div className="flex items-center gap-2">
                  {authMode === 'register' && (
                    <button
                      type="button"
                      onClick={() => {
                        setPassword(generateStrongPassword(20));
                        setShowPassword(true);
                      }}
                      className="text-[0.625rem] font-medium hover:underline cursor-pointer"
                      style={{ color: 'var(--ytai-accent)' }}
                    >
                      {t.generateStrongPassword}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="text-[0.625rem] hover:underline cursor-pointer"
                    style={mutedTextStyle}
                  >
                    {showPassword ? t.hidePassword : t.showPassword}
                  </button>
                </div>
              </div>
              <input
                ref={passwordInputRef}
                name={authMode === 'login' ? 'password' : 'new-password'}
                type={showPassword ? 'text' : 'password'}
                required
                minLength={authMode === 'login' ? 1 : 8}
                spellCheck={false}
                autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="ytai-input w-full rounded-xl border px-3 py-1.5 text-xs transition"
              />
              {strongPasswordApproved && (
                <div
                  className="mt-1 text-[0.625rem] font-medium"
                  style={{ color: 'var(--ytai-accent)' }}
                >
                  {t.strongPasswordAutoApproved}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={authLoading || !email.trim() || !password}
              style={accentBtnStyle}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {authLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{authMode === 'login' ? t.signIn : t.register}</span>
            </button>
          </form>
        )}

        {statusMessage && (
          <div
            className={`rounded-xl border px-2.5 py-1.5 text-[0.6875rem] ${
              statusMessage.type === 'success'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
            }`}
          >
            {statusMessage.text}
          </div>
        )}
      </section>

      {/* Server & Web Portal Endpoints */}
      <section className="space-y-2 rounded-2xl border p-3" style={sectionCardStyle}>
        <div>
          <label className="mb-1 block text-[0.6875rem]" style={mutedTextStyle}>
            {t.serverUrlLabel}
          </label>
          <input
            type="url"
            value={serverUrlDraft}
            onChange={(e) => setServerUrlDraft(e.target.value)}
            onBlur={() => void commitServerUrl()}
            placeholder="http://localhost:4000"
            className="ytai-input w-full rounded-xl border px-3 py-1.5 font-mono text-xs transition"
          />
        </div>

        <div>
          <label className="mb-1 block text-[0.6875rem]" style={mutedTextStyle}>
            {t.portalUrlLabel}
          </label>
          <input
            type="url"
            value={portalUrlDraft}
            onChange={(e) => setPortalUrlDraft(e.target.value)}
            onBlur={() => void commitPortalUrl()}
            placeholder="http://localhost:4173"
            className="ytai-input w-full rounded-xl border px-3 py-1.5 font-mono text-xs transition"
          />
        </div>
      </section>
    </>
  );
}
