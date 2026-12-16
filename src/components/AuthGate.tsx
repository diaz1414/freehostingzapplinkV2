import { useEffect, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { PageLoader } from './PageState';

/** Requires an authenticated session; admins pass through. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const { t } = useI18n();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-obsidian">
        <PageLoader label={t('meta.loading')} />
      </div>
    );
  }
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/auth?next=${next}`} replace />;
  }
  return <>{children}</>;
}

/** Requires role === 'admin'; renders 403 panel otherwise. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const { t } = useI18n();

  if (loading) {
    return (
      <div className="flex min-h-[50dvh] items-center justify-center">
        <PageLoader label={t('meta.loading')} />
      </div>
    );
  }
  if (!user || user.role !== 'admin') {
    return (
      <div className="surface mx-auto max-w-lg p-8 text-center">
        <p className="ceremonial text-danger">403 FORBIDDEN</p>
        <h1 className="display-title mt-3 text-2xl text-ink">{t('common.error')}</h1>
        <p className="mt-2 text-sm text-ink-muted">{t('common.admin')} role required.</p>
      </div>
    );
  }
  return <>{children}</>;
}

/** Scrolls to top on route change (small UX polish). */
export function useScrollTopOnMount() {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);
}
