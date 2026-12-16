import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { id, type TranslationKey } from './id';
import { en } from './en';
import type { Lang } from '@shared/constants';

const DICTIONARIES: Record<Lang, Record<TranslationKey, string>> = { id, en };
const STORAGE_KEY = 'zpl_lang';

interface I18nContextValue {
  lang: Lang;
  setLang: (lang: Lang, opts?: { persistRemote?: boolean }) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  formatNumber: (n: number) => string;
  formatDate: (iso: string | null | undefined) => string;
  formatTime: (iso: string | null | undefined) => string;
  formatRelative: (iso: string | null | undefined) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function detectInitialLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'id' || stored === 'en') return stored;
  } catch {
    // ignore
  }
  try {
    const nav = navigator.language.toLowerCase();
    if (nav.startsWith('en')) return 'en';
  } catch {
    // ignore
  }
  return 'id';
}

function setLangCookie(lang: Lang) {
  try {
    document.cookie = `zpl_lang=${lang}; Path=/; SameSite=Lax; Max-Age=${60 * 60 * 24 * 365}`;
  } catch {
    // ignore
  }
}

/** Backend stores `datetime('now')` in UTC as "YYYY-MM-DD HH:MM:SS" without timezone. */
function parseServerDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  let s = value.trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) s = `${s.replace(' ', 'T')}Z`;
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(s)) s = `${s}Z`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectInitialLang);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore
    }
    setLangCookie(lang);
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
  }, []);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => {
      const dict = DICTIONARIES[lang];
      let str = dict[key] ?? id[key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          str = str.replaceAll(`{${k}}`, String(v));
        }
      }
      return str;
    },
    [lang],
  );

  const formatNumber = useCallback(
    (n: number) => {
      try {
        return new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'id-ID').format(n);
      } catch {
        return String(n);
      }
    },
    [lang],
  );

  const formatDate = useCallback(
    (iso: string | null | undefined) => {
      const d = parseServerDate(iso);
      if (!d) return '—';
      try {
        return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'id-ID', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }).format(d);
      } catch {
        return d.toLocaleDateString();
      }
    },
    [lang],
  );

  const formatTime = useCallback(
    (iso: string | null | undefined) => {
      const d = parseServerDate(iso);
      if (!d) return '—';
      try {
        return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }).format(d);
      } catch {
        return d.toLocaleTimeString();
      }
    },
    [lang],
  );

  const formatRelative = useCallback(
    (iso: string | null | undefined) => {
      const d = parseServerDate(iso);
      if (!d) return '—';
      const diff = Math.round((Date.now() - d.getTime()) / 1000);
      try {
        const rtf = new Intl.RelativeTimeFormat(lang === 'en' ? 'en' : 'id', { numeric: 'auto' });
        if (Math.abs(diff) < 60) return rtf.format(-diff, 'second');
        if (Math.abs(diff) < 3600) return rtf.format(-Math.round(diff / 60), 'minute');
        if (Math.abs(diff) < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
        if (Math.abs(diff) < 86400 * 30) return rtf.format(-Math.round(diff / 86400), 'day');
        return formatDate(iso);
      } catch {
        return formatDate(iso);
      }
    },
    [lang, formatDate],
  );

  const value = useMemo<I18nContextValue>(
    () => ({ lang, setLang, t, formatNumber, formatDate, formatTime, formatRelative }),
    [lang, setLang, t, formatNumber, formatDate, formatTime, formatRelative],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}

export type { TranslationKey };
