import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import type { UserRole } from '@langai/contracts';
import { usePortal } from '../context/PortalContext';
import { t, type PortalTranslationKey } from '../i18n/portalTranslations';

function roleLabelKey(role: UserRole): PortalTranslationKey {
  switch (role) {
    case 'guest':
      return 'roleGuest';
    case 'free':
      return 'roleFree';
    case 'pro':
      return 'rolePro';
    case 'admin':
      return 'roleAdmin';
  }
}

export function SettingsPage() {
  const { theme, setTheme, lang, setLang, user, refreshUser } = usePortal();

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  return (
    <div>
      <section className="pb-6 portal-rule">
        <h1 className="portal-page-heading">{t(lang, 'settingsTitle')}</h1>
      </section>

      <section className="py-6 portal-rule space-y-6">
        <h2 className="portal-section-label">{t(lang, 'sectionAppearance')}</h2>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-[14px] font-medium text-[var(--portal-text)]">
              {t(lang, 'themeLabel')}
            </div>
            <div className="text-[13px] text-[var(--portal-text-secondary)]">
              {t(lang, 'themeDescription')}
            </div>
          </div>
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`portal-btn ${theme === 'light' ? 'portal-btn-primary' : ''}`}
            >
              {t(lang, 'themeLight')}
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`portal-btn border-l-0 ${theme === 'dark' ? 'portal-btn-primary' : ''}`}
            >
              {t(lang, 'themeDark')}
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-[14px] font-medium text-[var(--portal-text)]">
              {t(lang, 'languageLabel')}
            </div>
            <div className="text-[13px] text-[var(--portal-text-secondary)]">
              {t(lang, 'languageDescription')}
            </div>
          </div>
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => setLang('uk')}
              className={`portal-btn ${lang === 'uk' ? 'portal-btn-primary' : ''}`}
            >
              {t(lang, 'langUkrainian')}
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`portal-btn border-l-0 ${lang === 'en' ? 'portal-btn-primary' : ''}`}
            >
              {t(lang, 'langEnglish')}
            </button>
          </div>
        </div>
      </section>

      <section className="pt-6 space-y-4">
        <h2 className="portal-section-label">{t(lang, 'sectionAccount')}</h2>

        {!user ? (
          <div className="space-y-3">
            <p className="text-[14px] text-[var(--portal-text-secondary)]">
              {t(lang, 'accountSignedOut')}
            </p>
            <Link to="/login" className="portal-btn portal-btn-primary no-underline hover:no-underline">
              {t(lang, 'goToSignIn')}
            </Link>
          </div>
        ) : (
          <dl className="divide-y divide-[var(--portal-border)] m-0">
            <div className="py-3 flex justify-between gap-4 text-[14px]">
              <dt className="text-[var(--portal-text-secondary)]">
                {t(lang, 'accountEmailLabel')}
              </dt>
              <dd className="m-0 font-mono text-[13px] text-[var(--portal-text)]">{user.email}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4 text-[14px]">
              <dt className="text-[var(--portal-text-secondary)]">
                {t(lang, 'accountRoleLabel')}
              </dt>
              <dd className="m-0 text-[var(--portal-text)]">{t(lang, roleLabelKey(user.role))}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4 text-[14px]">
              <dt className="text-[var(--portal-text-secondary)]">
                {t(lang, 'accountQuotaLabel')}
              </dt>
              <dd className="m-0 font-mono text-[13px] text-[var(--portal-text)]">
                {user.aiMonthlyUsed} / {user.aiMonthlyQuota}
              </dd>
            </div>
          </dl>
        )}
      </section>
    </div>
  );
}
