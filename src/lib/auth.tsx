import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apiFetch, ApiRequestError } from './api';
import { useI18n } from './i18n';
import { getDeviceFingerprint } from './fingerprint';
import type { SessionUser } from '@shared/types';
import type { Lang } from '@shared/constants';

export interface PublicSettings {
  pteroPanelUrl: string;
  pteroClientUrl: string;
  pteroConfigured: boolean;
  pteroClientApiKeySet: boolean;
  defaultMemoryMb: number;
  defaultCpuPercent: number;
  defaultDiskMb: number;
  slotCostXoin: number;
  streakStepPercent: number;
  streakMaxPercent: number;
  adsterraCode: string;
  adsterraScriptUrl: string;
  adBannerSlotId: string;
  disableAdsForAdmin: boolean;
  adsGloballyDisabled: boolean;
  registrationOpen: boolean;
  discordConfigured: boolean;
  commerceEnabled: boolean;
  topupsEnabled: boolean;
  backupsEnabled: boolean;
  topupMinRupiah: number;
  xoinPerTenThousand: number;
  paidPackagesJson: string;
  paidNodeId: number;
}

interface AuthContextValue {
  user: SessionUser | null;
  loading: boolean;
  settings: PublicSettings | null;
  settingsLoaded: boolean;
  refreshUser: () => Promise<SessionUser | null>;
  setUser: (u: SessionUser | null) => void;
  refreshSettings: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<SessionUser>;
  register: (input: { username: string; email: string; password: string; referralCode?: string }) => Promise<SessionUser>;
  logout: () => Promise<void>;
  updateLanguage: (lang: Lang) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setLang } = useI18n();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const bootedRef = useRef(false);

  const refreshSettings = useCallback(async () => {
    try {
      const res = await apiFetch<{ settings: PublicSettings }>('/api/public/settings');
      setSettings(res.settings);
    } catch {
      // keep previous settings
    } finally {
      setSettingsLoaded(true);
    }
  }, []);

  const syncLangFromUser = useCallback(
    (u: SessionUser | null) => {
      if (u?.language === 'id' || u?.language === 'en') {
        if (u.language !== localStorage.getItem('zpl_lang')) setLang(u.language);
      }
    },
    [setLang],
  );

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: SessionUser | null }>('/api/auth/me');
      setUser(res.user);
      syncLangFromUser(res.user);
      return res.user;
    } catch {
      setUser(null);
      return null;
    }
  }, [syncLangFromUser]);

  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    (async () => {
      await Promise.all([refreshUser(), refreshSettings()]);
      setLoading(false);
    })();
  }, [refreshUser, refreshSettings]);

  const afterAuth = useCallback(
    (u: SessionUser) => {
      setUser(u);
      syncLangFromUser(u);
    },
    [syncLangFromUser],
  );

  const login = useCallback(
    async (identifier: string, password: string) => {
      const fingerprint = await getDeviceFingerprint();
      const res = await apiFetch<{ user: SessionUser }>('/api/auth/login', {
        method: 'POST',
        body: { identifier, password, fingerprint },
      });
      afterAuth(res.user);
      return res.user;
    },
    [afterAuth],
  );

  const register = useCallback(
    async (input: { username: string; email: string; password: string; referralCode?: string }) => {
      const fingerprint = await getDeviceFingerprint();
      const storedRef = safeGetRefCode();
      const referralCode = (input.referralCode || storedRef || '').trim().toUpperCase();
      const res = await apiFetch<{ user: SessionUser }>('/api/auth/register', {
        method: 'POST',
        body: { ...input, referralCode: referralCode || undefined, fingerprint },
      });
      clearStoredRef();
      afterAuth(res.user);
      return res.user;
    },
    [afterAuth],
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // even if network fails, clear local state
    }
    setUser(null);
  }, []);

  const updateLanguage = useCallback(
    async (lang: Lang) => {
      setLang(lang);
      if (!user) return;
      try {
        const res = await apiFetch<{ user: SessionUser }>('/api/dashboard/profile', { method: 'PATCH', body: { language: lang } });
        setUser(res.user);
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 401) setUser(null);
      }
    },
    [setLang, user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      settings,
      settingsLoaded,
      refreshUser,
      setUser,
      refreshSettings,
      login,
      register,
      logout,
      updateLanguage,
    }),
    [user, loading, settings, settingsLoaded, refreshUser, refreshSettings, login, register, logout, updateLanguage],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/* ───────────── Pending referral helpers (localStorage + cookie fallback) ───────────── */

const REF_KEY = 'zpl_ref_pending';

export function safeGetRefCode(): string | null {
  try {
    const stored = localStorage.getItem(REF_KEY);
    if (stored && /^[A-Z0-9]{4,16}$/.test(stored)) return stored;
  } catch {
    // ignore
  }
  return null;
}

export function storeRefCode(code: string) {
  const clean = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,16}$/.test(clean)) return;
  try {
    localStorage.setItem(REF_KEY, clean);
  } catch {
    // ignore
  }
}

export function clearStoredRef() {
  try {
    localStorage.removeItem(REF_KEY);
  } catch {
    // ignore
  }
}
