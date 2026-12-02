import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { PortalApiError, portalApi } from '../api/portalApi';
import { usePortal } from '../context/PortalContext';
import { t } from '../i18n/portalTranslations';

export function LoginPage() {
  const { lang, setSession } = usePortal();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [googleIdToken, setGoogleIdToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const session =
        mode === 'login'
          ? await portalApi.login(email.trim(), password)
          : await portalApi.register(email.trim(), password, displayName);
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

      <form onSubmit={(e) => void handleSubmit(e)} className="py-6 space-y-4 portal-rule">
        <div>
          <label htmlFor="portal-email" className="block portal-section-label mb-1.5">
            {t(lang, 'emailLabel')}
          </label>
          <input
            id="portal-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="portal-input w-full"
          />
        </div>

        <div>
          <label htmlFor="portal-password" className="block portal-section-label mb-1.5">
            {t(lang, 'passwordLabel')}
          </label>
          <input
            id="portal-password"
            type="password"
            required
            minLength={6}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="portal-input w-full"
          />
        </div>

        {mode === 'register' && (
          <div>
            <label htmlFor="portal-display-name" className="block portal-section-label mb-1.5">
              {t(lang, 'displayNameLabel')}
            </label>
            <input
              id="portal-display-name"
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

      <form onSubmit={(e) => void handleGoogleSubmit(e)} className="pt-6 space-y-3">
        <div className="portal-section-label">{t(lang, 'googleSectionLabel')}</div>
        <div className="flex flex-col sm:flex-row gap-2">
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
        </div>
      </form>
    </div>
  );
}
