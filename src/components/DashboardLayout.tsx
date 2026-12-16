import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  PlusSquare,
  Gift,
  LifeBuoy,
  Settings,
  Shield,
  LogOut,
  ExternalLink,
  ArrowRight,
  TriangleAlert,
  ShoppingBag,
  UserRound,
} from 'lucide-react';
import { LogoIcon, BrandWordmark } from './BrandMark';
import { LangSwitcher } from './LangSwitcher';
import { UserAvatar } from './UserAvatar';
import { useAuth } from '@/lib/auth';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { apiFetch } from '@/lib/api';
import type { Ticket } from '@shared/types';
import { AdsterraGate } from './AdsterraGate';
import { XoinIcon } from './XoinIcon';

interface NavDef {
  to: string;
  labelKey: TranslationKey;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
  end?: boolean;
}

const NAV: NavDef[] = [
  { to: '/dashboard', labelKey: 'dash.nav.overview', icon: LayoutDashboard, end: true },
  { to: '/dashboard/create', labelKey: 'dash.nav.create', icon: PlusSquare },
  { to: '/dashboard/catalog', labelKey: 'dash.nav.catalog', icon: ShoppingBag },
  { to: '/dashboard/referral', labelKey: 'dash.nav.referral', icon: Gift },
  { to: '/dashboard/support', labelKey: 'dash.nav.support', icon: LifeBuoy },
  { to: '/dashboard/settings', labelKey: 'dash.nav.settings', icon: Settings },
  { to: '/dashboard/admin', labelKey: 'dash.nav.admin', icon: Shield, adminOnly: true },
];

function useTicketNotice() {
  const { user } = useAuth();
  const [openMy, setOpenMy] = useState(0);
  const [openAdmin, setOpenAdmin] = useState(0);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    const poll = async () => {
      try {
        if (user.role === 'admin') {
          const res = await apiFetch<{ tickets: Ticket[] }>('/api/admin/tickets?status=open');
          if (alive) setOpenAdmin(res.tickets.length);
        } else {
          const res = await apiFetch<{ tickets: Ticket[] }>('/api/tickets');
          if (alive) setOpenMy(res.tickets.filter((tk) => tk.status === 'open').length);
        }
      } catch {
        // silent
      }
    };
    void poll();
    const iv = window.setInterval(poll, 20000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, [user]);

  return { openMy, openAdmin };
}

function SidebarLink({ item, onNavigate }: { item: NavDef; onNavigate?: () => void }) {
  const { t } = useI18n();
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        `flex min-h-[42px] items-center justify-between gap-2 border-l-2 px-3 text-sm font-medium transition-colors ${isActive
          ? 'border-accent bg-surface-interactive text-ink'
          : 'border-transparent text-ink-muted hover:bg-surface-interactive/60 hover:text-ink'
        }`
      }
    >
      <span className="inline-flex items-center gap-2.5">
        <Icon size={17} />
        {t(item.labelKey)}
      </span>
    </NavLink>
  );
}

export function DashboardLayout() {
  const { user, logout, settings } = useAuth();
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [profileOpen, setProfileOpen] = useState(false);
  const [dueSubscriptions, setDueSubscriptions] = useState<{ id: number; serverName: string; expiresAt: string; monthlyXoin: number; status: string; suspendedAt: string | null }[]>([]);
  const { openMy, openAdmin } = useTicketNotice();

  useEffect(() => {
    setProfileOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname]);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    const load = async () => {
      try {
        const res = await apiFetch<{ subscriptions: typeof dueSubscriptions }>('/api/dashboard/subscriptions');
        if (alive) setDueSubscriptions(res.subscriptions.filter((s) => s.status !== 'deleted' && new Date(s.expiresAt).getTime() - Date.now() <= 3 * 86400000));
      } catch { /* Retry on the next poll. */ }
    };
    void load();
    const timer = window.setInterval(load, 5 * 60 * 1000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [user?.id]);

  const navItems = useMemo(() => NAV.filter((n) => !n.adminOnly || user?.role === 'admin'), [user?.role]);

  if (!user) return null;

  const panelUrl = settings?.pteroClientUrl || settings?.pteroPanelUrl || '';
  const handleLogout = async () => {
    await logout();
    navigate('/auth', { replace: true });
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-4 pt-4 pb-4">
        <LogoIcon size={30} />
        <BrandWordmark compact />
      </div>

      <div className="mx-4 flex items-center gap-3 border border-border-hairline bg-surface p-3">
        <UserAvatar username={user.username} avatarUrl={user.avatarUrl} discordLinked={Boolean(user.discordId)} showDiscordRing size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">{user.username}</p>
          <p className="truncate text-[11px] text-ink-dim">{user.role === 'admin' ? t('common.admin') : t('common.user')}</p>
        </div>
      </div>

      <nav className="mt-5 flex-1 overflow-y-auto px-2 scroll-thin" aria-label="Dashboard">
        <p className="card-eyebrow px-3 pb-2">{t('nav.dashboard')}</p>
        <div className="flex flex-col gap-0.5">
          {navItems.map((item) => (
            <div key={item.to} className="relative">
              <SidebarLink item={item} />
              {item.to === '/dashboard/support' && openMy > 0 && (
                <span className="tabular pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 bg-accent px-1.5 py-0.5 text-[10px] font-bold text-obsidian">{openMy}</span>
              )}
              {item.to === '/dashboard/admin' && openAdmin > 0 && (
                <span className="tabular pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 bg-accent px-1.5 py-0.5 text-[10px] font-bold text-obsidian">{openAdmin}</span>
              )}
            </div>
          ))}
        </div>

        <div className="mt-6 border-t border-border-hairline px-3 pt-4">
          <p className="text-[11px] leading-relaxed text-ink-dim">{t('landing.footer.free_note')}</p>
        </div>
      </nav>

      <div className="border-t border-border-hairline p-3">
        <div className="flex items-center justify-between gap-2 px-1 pb-3">
          <span className="text-[11px] uppercase tracking-[0.16em] text-ink-dim">{t('nav.language')}</span>
          <LangSwitcher />
        </div>
        <button type="button" className="btn btn-ghost btn-sm w-full" onClick={handleLogout}>
          <LogOut size={15} />
          {t('nav.signout')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh w-full overflow-x-clip bg-obsidian text-ink">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[252px] border-r border-border-hairline bg-surface lg:block">{sidebar}</aside>

      <div className="lg:pl-[252px]">
        {/* Top bar */}
        <header className="sticky top-0 z-30 border-b border-border-hairline bg-obsidian/88 backdrop-blur-xl">
          <div className="flex h-16 items-center justify-between gap-2 px-3 sm:px-5 lg:px-7">
            <div className="flex min-w-0 items-center gap-2">
              <Link to="/dashboard/settings" className="flex items-center gap-2 lg:hidden" aria-label={t('dash.topbar.signed_in_as', { username: user.username })}>
                <UserAvatar username={user.username} avatarUrl={user.avatarUrl} discordLinked={Boolean(user.discordId)} showDiscordRing size={32} />
              </Link>
              <Link to="/dashboard/settings" className="flex min-w-0 items-center gap-2" aria-label={t('dash.topbar.signed_in_as', { username: user.username })}>
                <UserAvatar username={user.username} avatarUrl={user.avatarUrl} discordLinked={Boolean(user.discordId)} showDiscordRing size={32} className="hidden sm:inline-flex" />
                <div className="hidden min-w-0 flex-col sm:flex">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-dim">{t('brand.name')}</span>
                  <span className="truncate text-sm font-semibold text-ink">{user.username}</span>
                </div>
                <span className="truncate text-sm font-semibold text-ink sm:hidden">{user.username}</span>
              </Link>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 border border-border-hairline bg-surface px-2.5 py-1.5 text-xs font-semibold tabular"><XoinIcon size={15} />{user.xoinBalance}<span className="hidden sm:inline">Xoin</span></span>
              <LangSwitcher className="sm:hidden" />
              {panelUrl ? (
                <a href={panelUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm hidden sm:inline-flex">
                  <ExternalLink size={14} />
                  <span className="hidden xs:inline sm:inline">{t('dash.topbar.panel')}</span>
                </a>
              ) : (
                <span className="badge hidden" title="Pterodactyl panel URL not configured">
                  <TriangleAlert size={12} className="text-warning" />
                  {t('dash.topbar.panel')}
                </span>
              )}
              <Link to="/dashboard/create" className="btn btn-primary btn-sm hidden sm:inline-flex">
                <PlusSquare size={14} />
                <span className="hidden sm:inline">{t('dash.topbar.new_server')}</span>
                <span className="sm:hidden">{t('dash.nav.create')}</span>
              </Link>
            </div>
          </div>

        </header>

        {/* Keep fixed mobile controls outside the blurred sticky header so mobile browsers anchor them to the viewport. */}
        <nav aria-label={lang === 'en' ? 'Dashboard navigation' : 'Navigasi dashboard'} className="fixed inset-x-0 bottom-0 z-40 grid min-w-0 grid-cols-5 border-t border-border-hairline bg-obsidian/98 px-1 pb-[env(safe-area-inset-bottom)] pt-1.5 shadow-[0_-8px_24px_rgba(0,0,0,0.28)] backdrop-blur-xl lg:hidden">
            {navItems.filter((item) => ['/dashboard', '/dashboard/create', '/dashboard/catalog', '/dashboard/referral'].includes(item.to)).map((item) => {
              const Icon = item.icon;
              const shortLabel = item.to === '/dashboard' ? (lang === 'en' ? 'Home' : 'Utama')
                : item.to === '/dashboard/create' ? (lang === 'en' ? 'Create' : 'Buat')
                  : item.to === '/dashboard/catalog' ? (lang === 'en' ? 'Buy' : 'Beli')
                    : (lang === 'en' ? 'Invite' : 'Ajak');
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex min-w-0 min-h-[50px] flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${isActive
                      ? 'text-accent'
                      : 'text-ink-muted hover:text-ink'
                    }`
                  }
                >
                  <Icon size={17} />
                  <span className="max-w-full truncate px-0.5 leading-none">{shortLabel}</span>
                </NavLink>
              );
            })}
            <button type="button" aria-label={lang === 'en' ? 'Profile menu' : 'Menu profil'} aria-expanded={profileOpen} onClick={() => setProfileOpen((v) => !v)} className={`flex min-w-0 min-h-[50px] flex-col items-center justify-center gap-1 text-[10px] font-semibold ${profileOpen ? 'text-accent' : 'text-ink-muted'}`}><UserRound size={17} /><span className="leading-none">{lang === 'en' ? 'Profile' : 'Profil'}</span></button>
        </nav>
        {profileOpen && <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-3 z-50 min-w-48 border border-border-strong bg-surface p-2 shadow-xl lg:hidden">
            <Link to="/dashboard/settings" className="block px-3 py-2 text-sm hover:bg-surface-interactive">{t('dash.nav.settings')}</Link>
            {user.role === 'admin' && <Link to="/dashboard/admin" className="block px-3 py-2 text-sm hover:bg-surface-interactive">{t('dash.nav.admin')}</Link>}
            <button type="button" className="w-full px-3 py-2 text-left text-sm text-danger hover:bg-surface-interactive" onClick={handleLogout}>{t('nav.signout')}</button>
        </div>}

        {dueSubscriptions.length > 0 && <div className="mx-auto mt-3 w-full max-w-[1180px] space-y-2 px-3 sm:px-5 lg:px-7">{dueSubscriptions.map((s) => {
          const leftDays = Math.ceil((new Date(s.expiresAt).getTime() - Date.now()) / 86400000);
          const grace = s.suspendedAt ? Math.max(0, 7 - Math.floor((Date.now() - new Date(s.suspendedAt).getTime()) / 86400000)) : null;
          const message = s.suspendedAt
            ? (lang === 'en' ? `${s.serverName} is suspended. ${grace} grace days remain before deletion.` : `${s.serverName} disuspend. Sisa ${grace} hari sebelum dihapus.`)
            : (lang === 'en' ? `${s.serverName} expires ${leftDays < 0 ? 'today' : `in ${leftDays} day${leftDays === 1 ? '' : 's'}`}. Renew for ${s.monthlyXoin} Xoin.` : `${s.serverName} jatuh tempo ${leftDays < 0 ? 'hari ini' : `${leftDays} hari lagi`}. Perpanjang ${s.monthlyXoin} Xoin.`);
          return <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 border border-warning/40 bg-warning/10 px-3 py-2 text-xs"><span>{message}</span><Link to="/dashboard/catalog" className="font-semibold text-accent">{lang === 'en' ? 'Renew' : 'Perpanjang'} →</Link></div>;
        })}</div>}

        {/* Page content — Adsterra gate wraps all dashboard content (non-exempt users) */}
        <main className="mx-auto min-w-0 w-full max-w-[1180px] overflow-x-clip px-3 py-5 pb-24 sm:px-5 sm:py-7 lg:px-7 lg:pb-7">
          <AdsterraGate>
            <Outlet />
          </AdsterraGate>

          {/* Mobile quick links (desktop has sidebar) */}
          <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border-hairline pt-4 text-xs text-ink-dim lg:hidden">
            <Link to="/tos" className="hover:text-ink transition-colors">{t('nav.tos')}</Link>
            <Link to="/privacy" className="hover:text-ink transition-colors">{t('nav.privacy')}</Link>
            <Link to="/" className="ml-auto inline-flex items-center gap-1 hover:text-ink transition-colors">
              {t('nav.home')} <ArrowRight size={12} />
            </Link>
          </div>
        </main>
      </div>
    </div>
  );
}

export default DashboardLayout;

/** Helper used by pages to render an in-page header consistent across dashboard views. */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 border-b border-border-hairline pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="ceremonial text-accent">{eyebrow}</p>}
        <h1 className="display-title mt-1.5 text-2xl text-ink sm:text-[30px]">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
