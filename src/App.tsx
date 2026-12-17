import { useEffect, lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { I18nProvider, useI18n } from '@/lib/i18n';
import { AuthProvider } from '@/lib/auth';
import { ToastProvider } from '@/components/Toast';
import { RequireAdmin, RequireAuth } from '@/components/AuthGate';
import { DashboardLayout } from '@/components/DashboardLayout';
import { PageLoader } from '@/components/PageState';
import { LandingPage } from '@/pages/Landing';
import { TosPage, PrivacyPage } from '@/pages/Legal';
import { AuthPage } from '@/pages/Auth';
import { OverviewPage } from '@/pages/dashboard/Overview';
import { CreateServerPage } from '@/pages/dashboard/CreateServer';
import { CatalogPage } from '@/pages/dashboard/Catalog';
import { ReferralPage } from '@/pages/dashboard/Referral';
import { SettingsPage } from '@/pages/dashboard/Settings';
import { SupportPage } from '@/pages/dashboard/Support';
import { AdminPage } from '@/pages/dashboard/admin/AdminPage';
import { ServerDetailPage } from '@/pages/dashboard/ServerDetail';

const NotFoundPage = lazy(() => import('@/pages/NotFound'));

/** Capture ?ref=CODE anywhere on the site and persist it for later registration. */
function ReferralCatcher() {
  const location = useLocation();
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const ref = params.get('ref');
    if (!ref) return;
    const clean = ref.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,16}$/.test(clean)) return;
    try {
      localStorage.setItem('zpl_ref_pending', clean);
    } catch {
      // ignore
    }
    // Record click server-side (also sets the zpl_ref cookie).
    fetch(`/api/auth/ref/${encodeURIComponent(clean)}`, { credentials: 'include' }).catch(() => undefined);
  }, [location.search]);
  return null;
}

function RouteFallback({ children }: { children?: ReactNode }) {
  const { t } = useI18n();
  return children ?? <PageLoader label={t('meta.loading')} />;
}

export function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/tos" element={<TosPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/auth" element={<AuthPage />} />

        <Route
          path="/dashboard"
          element={
            <RequireAuth>
              <DashboardLayout />
            </RequireAuth>
          }
        >
          <Route index element={<OverviewPage />} />
          <Route path="create" element={<CreateServerPage />} />
          <Route path="servers/:id" element={<ServerDetailPage />} />
          <Route path="catalog" element={<CatalogPage />} />
          <Route path="referral" element={<ReferralPage />} />
          <Route path="support" element={<SupportPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route
            path="admin"
            element={
              <RequireAdmin>
                <AdminPage />
              </RequireAdmin>
            }
          />
        </Route>

        <Route path="/dashboard/*" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <I18nProvider>
        <ToastProvider>
          <AuthProvider>
            <ReferralCatcher />
            <AppRoutes />
          </AuthProvider>
        </ToastProvider>
      </I18nProvider>
    </BrowserRouter>
  );
}

export default App;
