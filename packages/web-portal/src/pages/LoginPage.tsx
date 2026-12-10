import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { PortalApiError, portalApi } from '../api/portalApi';
import { usePortal } from '../context/PortalContext';
import { t } from '../i18n/portalTranslations';
import {
  buildEmailSuggestions,
  evaluatePasswordStrength,
  generateStrongPassword
} from '../utils/passwordStrength';

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleAccountsIdApi {
  initialize: (options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    context?: 'signin' | 'signup' | 'use';
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: 'outline' | 'filled_black' | 'filled_blue';
      size?: 'large' | 'medium' | 'small';
      text?: 'signin_with' | 'signup_with' | 'continue_with';
      shape?: 'rectangular' | 'pill';
      width?: number;
      locale?: string;
    }
  ) => void;
  prompt: () => void;
}

interface WindowWithGoogle extends Window {
  google?: {
    accounts?: {
      id?: GoogleAccountsIdApi;
    };
  };
  PasswordCredential?: new (form: HTMLFormElement) => Credential;
}

const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? '';

async function persistBrowserCredential(form: HTMLFormElement): Promise<void> {
  try {
    const win = window as WindowWithGoogle;
    if (win.PasswordCredential && navigator.credentials?.store) {
      const cred = new win.PasswordCredential(form);
      await navigator.credentials.store(cred);
    }
  } catch {
    // Credential Management API is optional and may be blocked in non-HTTPS dev contexts
  }
}

export function LoginPage() {
  const { lang, theme, setSession } = usePortal();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [googleIdToken, setGoogleIdToken] = useState('');
  const [showManualGoogleToken, setShowManualGoogleToken] = useState(!GOOGLE_CLIENT_ID);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const formRef = useRef<HTMLFormElement | null>(null);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);
  const googleButtonRef = useRef<HTMLDivElement | null>(null);

  const emailSuggestions = useMemo(
    () => (mode === 'register' ? buildEmailSuggestions(email) : []),
    [mode, email]
  );

  const passwordStrength = useMemo(() => evaluatePasswordStrength(password), [password]);

  // Attach standard `passwordrules` attribute for browser / Google Password Manager strong password generation
  useEffect(() => {
    const input = passwordInputRef.current;
    if (!input) return;
    if (mode === 'register') {
      input.setAttribute(
        'passwordrules',
        'minlength: 12; required: lower; required: upper; required: digit; required: special;'
      );
    } else {
      input.removeAttribute('passwordrules');
    }
  }, [mode]);

  // Auto-approve strong password (e.g. when browser/Google Password Manager autofills a strong password)
  useEffect(() => {
    if (mode === 'register' && passwordStrength.autoApproved) {
      setConfirmPassword(password);
    }
  }, [mode, password, passwordStrength.autoApproved]);

  // Initialize Google Identity Services One-Tap & Sign-In button when VITE_GOOGLE_CLIENT_ID is set
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) {
      return;
    }

    let cancelled = false;
    const handleGoogleCredential = async (response: GoogleCredentialResponse): Promise<void> => {
      if (cancelled || !response.credential) return;
      setError(null);
      setSubmitting(true);
      try {
        const session = await portalApi.loginWithGoogle(response.credential);
        setSession(session);
        navigate('/words');
      } catch (err) {
        if (err instanceof PortalApiError) {
          setError(err.message);
        } else {
          setError(t(lang, 'authErrorInvalid'));
        }
      } finally {
        if (!cancelled) {
          setSubmitting(false);
        }
      }
    };

    const initGsi = (): boolean => {
      const gsi = (window as WindowWithGoogle).google?.accounts?.id;
      if (!gsi || !googleButtonRef.current) {
        return false;
      }

      gsi.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (res) => {
          void handleGoogleCredential(res);
        },
        auto_select: false,
        cancel_on_tap_outside: true,
        context: mode === 'register' ? 'signup' : 'signin'
      });

      googleButtonRef.current.replaceChildren();
      gsi.renderButton(googleButtonRef.current, {
        theme: theme === 'dark' ? 'filled_black' : 'outline',
        size: 'large',
        text: mode === 'register' ? 'signup_with' : 'continue_with',
        shape: 'rectangular',
        width: 360,
        locale: lang
      });

      try {
        gsi.prompt();
      } catch {
        // One-Tap prompt may be suppressed by browser cooldown
      }
      return true;
    };

    if (!initGsi()) {
      const timer = window.setInterval(() => {
        if (initGsi()) {
          window.clearInterval(timer);
        }
      }, 250);
      const stopTimer = window.setTimeout(() => window.clearInterval(timer), 6000);
      return () => {
        cancelled = true;
        window.clearInterval(timer);
        window.clearTimeout(stopTimer);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [lang, mode, navigate, setSession, theme]);

  const handleGenerateStrongPassword = (): void => {
    const generated = generateStrongPassword(20);
    setPassword(generated);
    setConfirmPassword(generated);
    setShowPassword(true);
    setCopiedPassword(false);
    setError(null);
  };

  const handleCopyPassword = async (): Promise<void> => {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      setCopiedPassword(true);
      window.setTimeout(() => setCopiedPassword(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError(null);

    if (mode === 'register' && !passwordStrength.autoApproved && password !== confirmPassword) {
      setError(t(lang, 'passwordMismatch'));
      return;
    }

    setSubmitting(true);

    try {
      const session =
        mode === 'login'
          ? await portalApi.login(email.trim(), password)
          : await portalApi.register(email.trim(), password, displayName);

      if (formRef.current) {
        await persistBrowserCredential(formRef.current);
      }

      setSession(session);
      navigate('/words');
    } catch (err) {
      if (err instanceof PortalApiError) {
        setError(err.message);
      } else {
        setError(t(lang, 'authErrorInvalid'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!googleIdToken.trim()) {
      return;
    }
    setError(null);
    setSubmitting(true);

    try {
      const session = await portalApi.loginWithGoogle(googleIdToken.trim());
      setSession(session);
      navigate('/words');
    } catch (err) {
      if (err instanceof PortalApiError) {
        setError(err.message);
      } else {
        setError(t(lang, 'authErrorInvalid'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const strengthLabelKey =
    passwordStrength.label === 'strong'
      ? 'passwordStrengthStrong'
      : passwordStrength.label === 'good'
        ? 'passwordStrengthGood'
        : passwordStrength.label === 'fair'
          ? 'passwordStrengthFair'
          : 'passwordStrengthWeak';

  return (
    <div className="max-w-md mx-auto">
      <section className="pb-6 portal-rule">
        <h1 className="portal-page-heading">
          {mode === 'login' ? t(lang, 'loginTitle') : t(lang, 'registerTitle')}
        </h1>
        <p className="mt-2 text-[14px] text-[var(--portal-text-secondary)]">
          {mode === 'login' ? t(lang, 'loginSubtitle') : t(lang, 'registerSubtitle')}
        </p>
      </section>

      {error && (
        <div
          role="alert"
          className="py-3 px-4 mt-6 border border-[var(--portal-danger)] text-[13px] text-[var(--portal-danger)]"
        >
          {error}
        </div>
      )}

      <form
        ref={formRef}
        method="post"
        autoComplete="on"
        onSubmit={(e) => void handleSubmit(e)}
        className="py-6 space-y-4 portal-rule"
      >
        <div>
          <label htmlFor="portal-email" className="block portal-section-label mb-1.5">
            {mode === 'login' ? t(lang, 'loginIdentifierLabel') : t(lang, 'emailLabel')}
          </label>
          <input
            id="portal-email"
            name={mode === 'login' ? 'username' : 'email'}
            type={mode === 'login' ? 'text' : 'email'}
            inputMode="email"
            required
            spellCheck={false}
            autoCapitalize="none"
            autoComplete={mode === 'login' ? 'username' : 'email'}
            list={mode === 'register' ? 'portal-email-suggestions' : undefined}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="portal-input w-full"
          />
          {mode === 'register' && (
            <datalist id="portal-email-suggestions">
              {emailSuggestions.map((suggestion) => (
                <option key={suggestion} value={suggestion} />
              ))}
            </datalist>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label htmlFor="portal-password" className="block portal-section-label">
              {t(lang, 'passwordLabel')}
            </label>
            <div className="flex items-center gap-3">
              {mode === 'register' && (
                <button
                  type="button"
                  onClick={handleGenerateStrongPassword}
                  className="text-[12px] text-[var(--portal-accent)] bg-transparent border-0 p-0 cursor-pointer hover:underline"
                >
                  {t(lang, 'generateStrongPassword')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="text-[12px] text-[var(--portal-text-secondary)] bg-transparent border-0 p-0 cursor-pointer hover:underline"
              >
                {showPassword ? t(lang, 'hidePassword') : t(lang, 'showPassword')}
              </button>
              {mode === 'register' && password.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleCopyPassword()}
                  className="text-[12px] text-[var(--portal-text-secondary)] bg-transparent border-0 p-0 cursor-pointer hover:underline"
                >
                  {copiedPassword ? t(lang, 'copiedPassword') : t(lang, 'copyPassword')}
                </button>
              )}
            </div>
          </div>

          <input
            ref={passwordInputRef}
            id="portal-password"
            name={mode === 'login' ? 'password' : 'new-password'}
            type={showPassword ? 'text' : 'password'}
            required
            minLength={mode === 'login' ? 1 : 8}
            spellCheck={false}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="portal-input w-full"
          />

          {mode === 'register' && password.length > 0 && (
            <div className="mt-2 space-y-1.5">
              <div className="grid grid-cols-4 gap-1" aria-hidden="true">
                {[1, 2, 3, 4].map((step) => (
                  <div
                    key={step}
                    className="h-1"
                    style={{
                      backgroundColor:
                        passwordStrength.score >= step
                          ? 'var(--portal-accent)'
                          : 'var(--portal-border)'
                    }}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-[var(--portal-text-secondary)]">
                  {t(lang, strengthLabelKey)}
                </span>
                {passwordStrength.autoApproved && (
                  <span className="text-[var(--portal-accent)] font-medium">
                    {t(lang, 'strongPasswordAutoApproved')}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {mode === 'register' && !passwordStrength.autoApproved && (
          <div>
            <label htmlFor="portal-confirm-password" className="block portal-section-label mb-1.5">
              {t(lang, 'confirmPasswordLabel')}
            </label>
            <input
              id="portal-confirm-password"
              name="confirm-password"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              spellCheck={false}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="portal-input w-full"
            />
          </div>
        )}

        {mode === 'register' && (
          <div>
            <label htmlFor="portal-display-name" className="block portal-section-label mb-1.5">
              {t(lang, 'displayNameLabel')}
            </label>
            <input
              id="portal-display-name"
              name="name"
              type="text"
              autoComplete="name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="portal-input w-full"
            />
          </div>
        )}

        <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
          <button type="submit" disabled={submitting} className="portal-btn portal-btn-primary">
            {mode === 'login' ? t(lang, 'signInAction') : t(lang, 'registerAction')}
          </button>

          <button
            type="button"
            onClick={() => {
              setMode((prev) => (prev === 'login' ? 'register' : 'login'));
              setError(null);
            }}
            className="text-[13px] text-[var(--portal-accent)] bg-transparent border-0 p-0 cursor-pointer hover:underline"
          >
            {mode === 'login' ? t(lang, 'switchToRegister') : t(lang, 'switchToLogin')}
          </button>
        </div>
      </form>

      <section className="pt-6 space-y-3">
        <div className="portal-section-label">{t(lang, 'googleSectionLabel')}</div>
        <p className="text-[13px] text-[var(--portal-text-secondary)]">
          {t(lang, 'googleAutofillHint')}
        </p>

        {GOOGLE_CLIENT_ID && (
          <div ref={googleButtonRef} className="min-h-[44px] flex items-center" />
        )}

        {GOOGLE_CLIENT_ID && (
          <button
            type="button"
            onClick={() => setShowManualGoogleToken((prev) => !prev)}
            className="text-[12px] text-[var(--portal-text-secondary)] bg-transparent border-0 p-0 cursor-pointer hover:underline"
          >
            {t(lang, 'googleManualTokenToggle')}
          </button>
        )}

        {showManualGoogleToken && (
          <form onSubmit={(e) => void handleGoogleSubmit(e)} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={googleIdToken}
              onChange={(e) => setGoogleIdToken(e.target.value)}
              placeholder={t(lang, 'googleTokenPlaceholder')}
              aria-label={t(lang, 'googleTokenPlaceholder')}
              className="portal-input flex-1"
            />
            <button
              type="submit"
              disabled={submitting || !googleIdToken.trim()}
              className="portal-btn whitespace-nowrap"
            >
              {t(lang, 'googleSignInAction')}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
