import { type ReactNode, useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, ArrowUpRight } from 'lucide-react';
import { LogoIcon, BrandWordmark, BrandLockup } from './BrandMark';
import { LangSwitcher } from './LangSwitcher';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';

/**
 * Global event used by the landing nav to replay the hero intro without a full
 * page reload: "Beranda" (or the logo) while already on `/` bumps the counter,
 * scrolls smoothly to the top, and re-runs the sunrise + balloon animation.
 */
export const HERO_REPLAY_EVENT = 'zpl:hero-replay';

export function replayHero() {
  window.dispatchEvent(new CustomEvent(HERO_REPLAY_EVENT));
}

function NavItem({ to, children }: { to: string; children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const onHome = to === '/';
  return (
    <NavLink
      to={to}
      end
      onClick={(e) => {
        // Clicking "Beranda" (or any nav item) while already on the landing page
        // should feel alive: smooth-scroll to the top and replay the hero intro
        // instead of doing nothing (React Router treats it as a no-op).
        if (onHome && location.pathname === '/') {
          e.preventDefault();
          if (location.hash) navigate('/', { replace: true });
          window.scrollTo({ top: 0, behavior: 'smooth' });
          replayHero();
        }
      }}
      className={({ isActive }) =>
        `nav-pill text-[13px] ${isActive ? 'text-ink bg-surface-interactive' : ''}`
      }
    >
      {children}
    </NavLink>
  );
}

export function PublicHeader() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => setOpen(false), [location.pathname]);

  const handleLogoClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (location.pathname === '/') {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      replayHero();
    } else {
      navigate('/');
    }
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-50 border-b transition-colors duration-300 ${scrolled ? 'border-border-hairline bg-obsidian/85 backdrop-blur-xl' : 'border-transparent bg-transparent'
        }`}
    >
      <div className="mx-auto flex h-16 w-full max-w-[1240px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link to="/" onClick={handleLogoClick} className="flex items-center gap-2.5 shrink-0" aria-label={t('brand.name')}>
          <LogoIcon size={34} />
          <BrandWordmark compact />
        </Link>

        <nav className="hidden items-center gap-0.5 md:flex" aria-label="Primary">
          <NavItem to="/">{t('nav.home')}</NavItem>
          <NavItem to="/tos">{t('nav.tos')}</NavItem>
          <NavItem to="/privacy">{t('nav.privacy')}</NavItem>
        </nav>

        <div className="flex items-center gap-2">
          <LangSwitcher className="hidden sm:inline-flex" />
          {user ? (
            <Link to="/dashboard" className="btn btn-primary btn-sm hidden sm:inline-flex">
              {t('nav.dashboard')}
              <ArrowUpRight size={15} />
            </Link>
          ) : (
            <>
              <Link to="/auth" className="btn btn-ghost btn-sm hidden sm:inline-flex">
                {t('nav.auth')}
              </Link>
              <Link to="/auth?mode=register" className="btn btn-primary btn-sm hidden sm:inline-flex">
                {t('nav.register')}
              </Link>
            </>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-icon md:hidden"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-border-hairline bg-obsidian md:hidden animate-fade-in">
          <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-1 px-4 py-3">
            <Link
              to="/"
              className="nav-pill justify-start"
              onClick={(e) => {
                setOpen(false);
                if (location.pathname === '/') {
                  e.preventDefault();
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                  replayHero();
                }
              }}
            >
              {t('nav.home')}
            </Link>
            <Link to="/tos" className="nav-pill justify-start" onClick={() => setOpen(false)}>
              {t('nav.tos')}
            </Link>
            <Link to="/privacy" className="nav-pill justify-start" onClick={() => setOpen(false)}>
              {t('nav.privacy')}
            </Link>
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-border-hairline pt-3">
              <LangSwitcher />
              {user ? (
                <Link to="/dashboard" className="btn btn-primary btn-sm flex-1" onClick={() => setOpen(false)}>
                  {t('nav.dashboard')}
                </Link>
              ) : (
                <div className="flex flex-1 gap-2">
                  <Link to="/auth" className="btn btn-ghost btn-sm flex-1" onClick={() => setOpen(false)}>
                    {t('nav.auth')}
                  </Link>
                  <Link to="/auth?mode=register" className="btn btn-primary btn-sm flex-1" onClick={() => setOpen(false)}>
                    {t('nav.register')}
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

export function PublicFooter() {
  const { t } = useI18n();
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-border-hairline bg-obsidian">
      <div className="mx-auto w-full max-w-[1240px] px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="max-w-sm">
            {/* Full brand lockup (emblem + wordmark) on the dark plate from /public/logo-wordmark.png */}
            <div className="inline-flex border border-border-hairline bg-surface p-2.5">
              <BrandLockup height={56} />
            </div>
            <p className="mt-3 text-sm text-ink-muted leading-relaxed">{t('landing.footer.tagline')}</p>
            <p className="mt-2 text-xs text-ink-dim leading-relaxed">{t('landing.footer.free_note')}</p>
          </div>
          <div className="grid grid-cols-2 gap-x-10 gap-y-6 sm:grid-cols-3">
            <div>
              <p className="card-eyebrow mb-3">Platform</p>
              <ul className="space-y-2 text-sm text-ink-muted">
                <li><Link to="/" className="hover:text-ink transition-colors">{t('nav.home')}</Link></li>
                <li><Link to="/auth?mode=register" className="hover:text-ink transition-colors">{t('nav.register')}</Link></li>
                <li><Link to="/dashboard" className="hover:text-ink transition-colors">{t('nav.dashboard')}</Link></li>
              </ul>
            </div>
            <div>
              <p className="card-eyebrow mb-3">Legal</p>
              <ul className="space-y-2 text-sm text-ink-muted">
                <li><Link to="/tos" className="hover:text-ink transition-colors">{t('nav.tos')}</Link></li>
                <li><Link to="/privacy" className="hover:text-ink transition-colors">{t('nav.privacy')}</Link></li>
              </ul>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <p className="card-eyebrow mb-3">Status</p>
              <p className="inline-flex items-center gap-2 text-sm text-ink-muted">
                <span className="h-2 w-2 bg-success" aria-hidden="true" />
                {t('landing.footer.status')}
              </p>
            </div>
          </div>
        </div>
        <div className="mt-10 flex flex-col gap-2 border-t border-border-hairline pt-6 text-xs text-ink-dim sm:flex-row sm:items-center sm:justify-between">
          <span className="tabular">© {year} Free Hosting by Zapplink. {t('landing.footer.rights')}</span>
          <span className="uppercase tracking-[0.2em]">{t('brand.ceremonial')}</span>
        </div>
      </div>
    </footer>
  );
}

export function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-obsidian">
      <PublicHeader />
      <main className="flex-1">{children}</main>
      <PublicFooter />
    </div>
  );
}

export default PublicLayout;
