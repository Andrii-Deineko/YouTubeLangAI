import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react';
import type { AuthSession, AuthUser, UiLanguage } from '@langai/contracts';
import {
  clearStoredSession,
  getStoredSession,
  portalApi,
  setStoredSession
} from '../api/portalApi';

export type PortalTheme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'langai_portal_theme';
const LANG_STORAGE_KEY = 'langai_portal_lang';

interface PortalContextValue {
  theme: PortalTheme;
  setTheme: (theme: PortalTheme) => void;
  toggleTheme: () => void;
  lang: UiLanguage;
  setLang: (lang: UiLanguage) => void;
  toggleLang: () => void;
  session: AuthSession | null;
  user: AuthUser | null;
  setSession: (session: AuthSession | null) => void;
  refreshUser: () => Promise<void>;
  signOut: () => Promise<void>;
}

const PortalContext = createContext<PortalContextValue | null>(null);

function loadInitialTheme(): PortalTheme {
  if (typeof window === 'undefined' || !window.localStorage) {
    return 'light';
  }
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  return saved === 'dark' ? 'dark' : 'light';
}

function loadInitialLang(): UiLanguage {
  if (typeof window === 'undefined' || !window.localStorage) {
    return 'en';
  }
  const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
  return saved === 'uk' ? 'uk' : 'en';
}

export function PortalProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<PortalTheme>(loadInitialTheme);
  const [lang, setLangState] = useState<UiLanguage>(loadInitialLang);
  const [session, setSessionState] = useState<AuthSession | null>(getStoredSession);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage errors
    }
  }, [lang]);

  const setTheme = useCallback((next: PortalTheme) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const setLang = useCallback((next: UiLanguage) => {
    setLangState(next);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => (prev === 'en' ? 'uk' : 'en'));
  }, []);

  const setSession = useCallback((next: AuthSession | null) => {
    if (next) {
      setStoredSession(next);
    } else {
      clearStoredSession();
    }
    setSessionState(next);
  }, []);

  const refreshUser = useCallback(async () => {
    const current = getStoredSession();
    if (!current) {
      return;
    }
    try {
      const updatedUser = await portalApi.getMe();
      setSessionState((prev) => (prev ? { ...prev, user: updatedUser } : null));
    } catch {
      // Keep current session state on transient network failure
    }
  }, []);

  const signOut = useCallback(async () => {
    await portalApi.logout();
    setSessionState(null);
  }, []);

  const value = useMemo<PortalContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      lang,
      setLang,
      toggleLang,
      session,
      user: session?.user ?? null,
      setSession,
      refreshUser,
      signOut
    }),
    [theme, setTheme, toggleTheme, lang, setLang, toggleLang, session, setSession, refreshUser, signOut]
  );

  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortal(): PortalContextValue {
  const ctx = useContext(PortalContext);
  if (!ctx) {
    throw new Error('usePortal must be used within a PortalProvider');
  }
  return ctx;
}
