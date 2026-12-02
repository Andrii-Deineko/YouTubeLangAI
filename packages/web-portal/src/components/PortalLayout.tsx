import type { ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Moon, Sun } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { t } from '../i18n/portalTranslations';

interface PortalLayoutProps {
  children: ReactNode;
}

export function PortalLayout({ children }: PortalLayoutProps) {
  const { theme, toggleTheme, lang, toggleLang, user, signOut } = usePortal();
  const navigate = useNavigate();

  const handleSignOut = async (): Promise<void> => {
    await signOut();
    navigate('/login');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }): string =>
    [
      'inline-flex items-center h-12 px-1 text-[13px] tracking-[0.02em] border-b-2 transition-colors no-underline hover:no-underline',
      isActive
        ? 'border-[var(--portal-accent)] text-[var(--portal-text)] font-semibold'
        : 'border-transparent text-[var(--portal-text-secondary)] hover:text-[var(--portal-text)]'
    ].join(' ');

  return (
    <div className="min-h-screen flex flex-col bg-[var(--portal-bg)] text-[var(--portal-text)]">
      <header className="bg-[var(--portal-sheet)] border-b border-[var(--portal-border)]">
        <div className="max-w-3xl mx-auto px-6 sm:px-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link
              to="/words"
              className="font-serif text-[18px] tracking-[-0.01em] text-[var(--portal-text)] no-underline hover:no-underline py-3"
            >
              {t(lang, 'brandTitle')}
            </Link>

            <nav className="flex items-center gap-5" aria-label="Primary navigation">
              <NavLink to="/words" className={navLinkClass}>
                {t(lang, 'navWords')}
              </NavLink>
              <NavLink to="/history" className={navLinkClass}>
                {t(lang, 'navHistory')}
              </NavLink>
              <NavLink to="/settings" className={navLinkClass}>
                {t(lang, 'navSettings')}
              </NavLink>
              {user?.role === 'admin' && (
                <NavLink to="/admin" className={navLinkClass}>
                  {t(lang, 'navAdmin')}
                </NavLink>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2 py-2">
            <button
              type="button"
              onClick={toggleLang}
              aria-label={t(lang, 'langToggleLabel')}
              className="portal-btn px-2.5 py-1 text-[11px] uppercase tracking-[0.1em] font-semibold"
            >
              {lang === 'uk' ? 'UK' : 'EN'}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={t(lang, 'themeToggleLabel')}
              title={theme === 'light' ? t(lang, 'themeDark') : t(lang, 'themeLight')}
              className="portal-btn px-2 py-1"
            >
              {theme === 'light' ? <Moon size={14} strokeWidth={1.75} /> : <Sun size={14} strokeWidth={1.75} />}
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => {
                  void handleSignOut();
                }}
                className="portal-btn px-3 py-1 text-[12px]"
              >
                {t(lang, 'navSignOut')}
              </button>
            ) : (
              <Link
                to="/login"
                className="portal-btn px-3 py-1 text-[12px] no-underline hover:no-underline"
              >
                {t(lang, 'navSignIn')}
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full">
        <div className="max-w-3xl mx-auto portal-sheet px-6 sm:px-10 py-8 min-h-[calc(100vh-49px)]">
          {children}
        </div>
      </main>
    </div>
  );
}
