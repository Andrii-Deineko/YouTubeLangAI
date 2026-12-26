import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactElement } from 'react';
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
import { getChromeUiGlobal } from '../../utils/chromeGlobal';
import {
  buildEmailSuggestions,
  generateStrongPassword,
  isStrongPasswordAutoApproved
} from '../../utils/passwordStrength';
import { ensureHostPermissionForUrl } from '../../utils/permissions';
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
import { useDebouncedSettingDraft } from './useDebouncedSettingDraft';

export interface CloudAccountTabProps {
  settings: UserSettings;
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
}

function sendRuntimeMessage<T>(request: RuntimeRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const runtime = getChromeUiGlobal()?.runtime;
    if (!runtime || typeof runtime.sendMessage !== 'function') {
      reject(new Error('Extension runtime unavailable'));
      return;
    }
    runtime.sendMessage<T>(request, (response: T | undefined) => {
      const lastError = getChromeUiGlobal()?.runtime?.lastError;
      if (lastError) {
        reject(new Error(lastError.message ?? 'Extension runtime error'));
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

export function CloudAccountTab({
  settings,
  onUpdateSettings
}: CloudAccountTabProps): ReactElement {
  const t = getUiStrings(settings.uiLanguage);
  const session = settings.authSession;
  const user = session?.user ?? null;
  const isLoggedIn = Boolean(user && user.role !== 'guest');

  const displayNameId = useId();
  const emailId = useId();
  const passwordId = useId();
  const serverUrlId = useId();
  const portalUrlId = useId();

  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [confirmSignOut, setConfirmSignOut] = useState(false);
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
    if (!confirmSignOut) return;
    const timer = window.setTimeout(() => setConfirmSignOut(false), 5000);
    return () => window.clearTimeout(timer);
  }, [confirmSignOut]);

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

  const serverUrlState = useDebouncedSettingDraft(
    settings.serverUrl,
    (clean) => {
      if (clean) {
        return onUpdateSettings({ serverUrl: clean });
      }
      return undefined;
    },
    { normalize: normalizeBaseUrl }
  );

  const portalUrlState = useDebouncedSettingDraft(
    settings.portalUrl,
    (clean) => {
      if (clean) {
        return onUpdateSettings({ portalUrl: clean });
      }
      return undefined;
    },
    { normalize: normalizeBaseUrl }
  );

  const [authLoading, setAuthLoading] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const handleAuthSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (authLoading) return;
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) return;

    setAuthLoading(true);
    setStatusMessage(null);
    try {
      const activeServerUrl = (await serverUrlState.flush()) || settings.serverUrl;
      await portalUrlState.flush();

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
        text: err instanceof Error ? err.message : t.authFailed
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
      const activeServerUrl = (await serverUrlState.flush()) || settings.serverUrl;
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
    setConfirmSignOut(false);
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
      <section className="space-y-3 rounded-2xl border p-3.5" style={sectionCardStyle}>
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
          <div className="space-y-3">
            {/* Flat divided account details (no nested card border) */}
            <div className="divide-y border-y" style={{ borderColor: 'var(--ytai-border)' }}>
              <div
                className="flex items-center justify-between gap-2 py-2"
                style={{ borderColor: 'var(--ytai-border)' }}
              >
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

              <div
                className="flex items-center justify-between gap-2 py-2"
                style={{ borderColor: 'var(--ytai-border)' }}
              >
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

              <div
                className="flex items-center justify-between gap-2 py-2"
                style={{ borderColor: 'var(--ytai-border)' }}
              >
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
                className="flex h-8 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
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
                className="ytai-control-btn flex h-8 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="truncate">{t.openWebPortal}</span>
              </a>
            </div>

            {confirmSignOut ? (
              <div
                className="space-y-2 rounded-xl border p-2.5"
                style={{
                  borderColor: 'rgba(var(--ytai-trainer-error-rgb), 0.35)',
                  backgroundColor: 'rgba(var(--ytai-trainer-error-rgb), 0.08)'
                }}
              >
                <p className="text-[0.6875rem]" style={primaryTextStyle}>
                  {t.signOutLocalNote}
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={logoutLoading}
                    onClick={() => void handleSignOut()}
                    style={statusErrorStyle}
                    className="flex h-7 flex-1 items-center justify-center gap-1 rounded-lg border px-2 text-[0.6875rem] font-semibold transition cursor-pointer"
                  >
                    {logoutLoading ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <LogOut className="h-3 w-3" />
                    )}
                    <span>{t.signOut}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmSignOut(false)}
                    style={{ borderColor: 'var(--ytai-border)' }}
                    className="ytai-control-btn flex h-7 items-center justify-center rounded-lg border px-2.5 text-[0.6875rem] transition cursor-pointer"
                  >
                    {t.cancelBtn}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={logoutLoading}
                onClick={() => setConfirmSignOut(true)}
                style={{ borderColor: 'var(--ytai-border)' }}
                className="ytai-control-btn ytai-danger-hover flex h-8 w-full items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[0.6875rem] font-medium transition disabled:opacity-50 cursor-pointer"
              >
                <LogOut className="h-3 w-3" />
                <span>{t.signOut}</span>
              </button>
            )}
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
                aria-pressed={authMode === 'login'}
                onClick={() => {
                  setAuthMode('login');
                  setStatusMessage(null);
                }}
                style={authMode === 'login' ? activePillStyle : mutedTextStyle}
                className={`flex h-7 items-center justify-center gap-1 rounded-lg text-[0.6875rem] transition cursor-pointer ${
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
                aria-pressed={authMode === 'register'}
                onClick={() => {
                  setAuthMode('register');
                  setStatusMessage(null);
                }}
                style={authMode === 'register' ? activePillStyle : mutedTextStyle}
                className={`flex h-7 items-center justify-center gap-1 rounded-lg text-[0.6875rem] transition cursor-pointer ${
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
                <label
                  htmlFor={displayNameId}
                  className="mb-1 block text-[0.6875rem]"
                  style={mutedTextStyle}
                >
                  {t.displayNameLabel}
                </label>
                <input
                  id={displayNameId}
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
              <label
                htmlFor={emailId}
                className="mb-1 block text-[0.6875rem]"
                style={mutedTextStyle}
              >
                {authMode === 'login' ? t.loginIdentifierLabel : t.emailLabel}
              </label>
              <input
                id={emailId}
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
                <label
                  htmlFor={passwordId}
                  className="block text-[0.6875rem]"
                  style={mutedTextStyle}
                >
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
                id={passwordId}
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
                  role="status"
                  aria-live="polite"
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
              className="flex h-8 w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {authLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{authMode === 'login' ? t.signIn : t.register}</span>
            </button>
          </form>
        )}

        {statusMessage && (
          <div
            role={statusMessage.type === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            style={statusMessage.type === 'success' ? statusSuccessStyle : statusErrorStyle}
            className="rounded-xl border px-2.5 py-1.5 text-[0.6875rem]"
          >
            {statusMessage.text}
          </div>
        )}
      </section>

      {/* Self-Hosted Server & Web Portal Endpoints (collapsed by default) */}
      <details
        className="group rounded-2xl border px-3.5 py-2.5"
        style={sectionCardStyle}
      >
        <summary
          className="flex list-none items-center justify-between gap-2 text-[0.6875rem] font-semibold cursor-pointer select-none"
          style={mutedTextStyle}
        >
          <span>{t.selfHostedServerTitle}</span>
          <span className="font-mono text-[0.625rem] opacity-75">▾</span>
        </summary>
        <div
          className="mt-2.5 space-y-2 border-t pt-2.5"
          style={{ borderColor: 'var(--ytai-border)' }}
        >
          <div>
            <label
              htmlFor={serverUrlId}
              className="mb-1 block text-[0.6875rem]"
              style={mutedTextStyle}
            >
              {t.serverUrlLabel}
            </label>
            <input
              id={serverUrlId}
              type="url"
              value={serverUrlState.draft}
              onChange={(e) => serverUrlState.setDraft(e.target.value)}
              onBlur={() => void serverUrlState.flush()}
              placeholder="http://localhost:4000"
              className="ytai-input w-full rounded-xl border px-3 py-1.5 font-mono text-xs transition"
            />
          </div>

          <div>
            <label
              htmlFor={portalUrlId}
              className="mb-1 block text-[0.6875rem]"
              style={mutedTextStyle}
            >
              {t.portalUrlLabel}
            </label>
            <input
              id={portalUrlId}
              type="url"
              value={portalUrlState.draft}
              onChange={(e) => portalUrlState.setDraft(e.target.value)}
              onBlur={() => void portalUrlState.flush()}
              placeholder="http://localhost:4173"
              className="ytai-input w-full rounded-xl border px-3 py-1.5 font-mono text-xs transition"
            />
          </div>
        </div>
      </details>
    </>
  );
}
