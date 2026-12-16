import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ShieldAlert, RefreshCw, Check } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { Spinner } from './PageState';

/**
 * Adsterra banner container + strict anti-adblock gate.
 *
 * Detection is a combined check:
 *   1. DOM bait element: an element with class `adsterra-bait` (also has ids/classes
 *      `adsense` / `ad-banner`) that MUST have offsetHeight > 0 and computed display != none.
 *   2. Network/script check: all <script> tags carrying data-adsterra-track load successfully
 *      (onerror flips a global flag) AND (when configured) the Adsterra script URL loads.
 *
 * The gate blocks ONLY non-exempt users:
 *   - admins when settings.disableAdsForAdmin is true
 *   - everyone when settings.adsGloballyDisabled is true
 *   - everyone when no Adsterra code is configured (nothing to detect)
 */

type GateStatus = 'checking' | 'ok' | 'blocked';

declare global {
  interface Window {
    __zplAdScriptFailed?: boolean;
    __zplAdsterraLoaded?: boolean;
  }
}

function injectHtml(container: HTMLElement, html: string): HTMLScriptElement[] {
  const scripts: HTMLScriptElement[] = [];
  container.innerHTML = html;
  // innerHTML never executes scripts; re-create them explicitly.
  const old = Array.from(container.querySelectorAll('script'));
  for (const s of old) {
    const ns = document.createElement('script');
    for (const attr of Array.from(s.attributes)) ns.setAttribute(attr.name, attr.value);
    ns.text = s.text;
    ns.async = true;
    ns.addEventListener('error', () => {
      window.__zplAdScriptFailed = true;
    });
    s.replaceWith(ns);
    scripts.push(ns);
  }
  return scripts;
}

export function AdsterraGate({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { settings, user, settingsLoaded } = useAuth();
  const [status, setStatus] = useState<GateStatus>('checking');
  const [rechecking, setRechecking] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const baitRef = useRef<HTMLDivElement | null>(null);
  const bannerRef = useRef<HTMLDivElement | null>(null);

  const maybeExempt = !settingsLoaded
    ? false
    : !settings
      ? true
      : settings.adsGloballyDisabled ||
      !settings.adsterraCode.trim() ||
      (user?.role === 'admin' && settings.disableAdsForAdmin);
  const exempt = maybeExempt;

  const runCheck = useCallback(() => {
    if (exempt) {
      setStatus('ok');
      return true;
    }
    const bait = baitRef.current;
    if (!bait) {
      setStatus('blocked');
      return false;
    }
    const style = window.getComputedStyle(bait);
    let visible = bait.offsetHeight > 0 && style.display !== 'none' && style.visibility !== 'hidden';
    // Fallback: the bait may be inside a container whose height collapsed due to CSS filters
    const rect = bait.getBoundingClientRect();
    if (!visible && rect.height > 0 && rect.width > 0 && style.display !== 'none') visible = true;

    // Bait may be hidden by an element inside being display:none — check computed pseudo class
    const scriptFailed = Boolean(window.__zplAdScriptFailed);

    const blocked = !visible || scriptFailed;
    setStatus(blocked ? 'blocked' : 'ok');
    return !blocked;
  }, [exempt]);

  // Inject banner code + bait when settings are available and not exempt.
  useEffect(() => {
    if (!settingsLoaded || !settings) return;
    if (exempt) {
      setStatus('ok');
      return;
    }
    window.__zplAdScriptFailed = false;
    const banner = bannerRef.current;
    if (banner) {
      banner.innerHTML = '';
      try {
        injectHtml(banner, settings.adsterraCode);
      } catch {
        // plain text / invalid markup is fine — banner is best-effort
      }
    }
    // Optional network preload probe (e.g. Adsterra invoke script)
    if (settings.adsterraScriptUrl) {
      const probe = document.createElement('script');
      probe.src = settings.adsterraScriptUrl;
      probe.async = true;
      probe.dataset.adsterraTrack = '1';
      probe.addEventListener('error', () => {
        window.__zplAdScriptFailed = true;
      });
      document.head.appendChild(probe);
    }
    setStatus('checking');
    const timers = [
      window.setTimeout(() => runCheck(), 350),
      window.setTimeout(() => runCheck(), 1500),
      window.setTimeout(() => runCheck(), 3200),
    ];
    return () => timers.forEach((tm) => window.clearTimeout(tm));
  }, [settings, settingsLoaded, exempt, runCheck]);

  // Re-check on resize (filter CSS can collapse elements at certain widths)
  useEffect(() => {
    if (exempt) return;
    const onResize = () => {
      if (status === 'blocked') runCheck();
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [exempt, status, runCheck]);

  const handleReload = () => window.location.reload();

  const handleRecheck = () => {
    setRechecking(true);
    setHint(null);
    window.setTimeout(() => {
      window.__zplAdScriptFailed = false;
      const banner = bannerRef.current;
      if (banner && settings) {
        banner.innerHTML = '';
        try {
          injectHtml(banner, settings.adsterraCode);
        } catch {
          // ignore
        }
      }
      const ok = runCheck();
      setRechecking(false);
      if (ok) {
        setHint(t('dash.adblock.looks_good'));
        window.setTimeout(() => window.location.reload(), 600);
      } else {
        setHint(t('dash.adblock.still'));
      }
    }, 450);
  };

  // Hidden bait is ALWAYS rendered for non-exempt users so detection works,
  // even while the gate overlay is visible.
  const bait = !exempt ? (
    <div
      ref={baitRef}
      id="ad-banner"
      className="adsense adsterra-bait"
      aria-hidden="true"
      style={{
        position: 'fixed',
        left: '0',
        top: '0',
        width: '300px',
        height: '50px',
        marginLeft: '-10000px',
        pointerEvents: 'none',
        opacity: 0,
      }}
    />
  ) : null;

  if (exempt) {
    return (
      <>
        {children}
        <div className="surface mt-6 flex flex-col gap-3 p-4 sm:p-5" aria-label={t('dash.ads.label')}>
          <div className="flex items-center justify-between">
            <span className="card-eyebrow">{t('dash.ads.label')}</span>
            <span className="badge">{user?.role === 'admin' ? t('dash.ads.hidden_admin') : t('dash.ads.not_configured')}</span>
          </div>
          <div className="flex min-h-[72px] items-center justify-center border border-dashed border-border-strong bg-obsidian px-3 py-4 text-center text-xs text-ink-dim">
            Free Hosting by Zapplink · {t('landing.hero.free_lifetime')}
          </div>
        </div>
      </>
    );
  }

  if (status === 'checking') {
    return (
      <div className="flex min-h-[70dvh] flex-col items-center justify-center gap-3 text-ink-muted">
        <Spinner size={22} className="text-accent" />
        <span className="text-xs uppercase tracking-[0.2em]">{t('dash.adblock.checking')}</span>
        {bait}
      </div>
    );
  }

  if (status === 'blocked') {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-obsidian/98 p-4 backdrop-blur-md" role="alertdialog" aria-modal="true" aria-labelledby="adblock-title">
        <div className="relative w-full max-w-lg border border-border-strong bg-surface p-6 sm:p-8 animate-fade-up" onClick={(e) => e.stopPropagation()}>
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-accent" aria-hidden="true" />
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center border border-accent/40 bg-accent-soft text-accent">
              <ShieldAlert size={24} />
            </span>
            <div>
              <p className="card-eyebrow text-accent">ADSTERRA · ANTI-ADBLOCK</p>
              <h2 id="adblock-title" className="display-title mt-1 text-xl text-ink sm:text-2xl">{t('dash.adblock.title')}</h2>
            </div>
          </div>

          <p className="mt-5 text-sm leading-relaxed text-ink-muted">{t('dash.adblock.desc')}</p>

          <div className="mt-6 border border-border-hairline bg-obsidian p-4 sm:p-5">
            <p className="card-eyebrow mb-3">{t('dash.adblock.steps')}</p>
            <ol className="space-y-3 text-sm text-ink">
              {[t('dash.adblock.step1'), t('dash.adblock.step2'), t('dash.adblock.step3')].map((step, i) => (
                <li key={i} className="flex gap-3">
                  <span className="tabular flex h-6 w-6 shrink-0 items-center justify-center border border-border-strong text-xs font-semibold text-accent">{i + 1}</span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </div>

          {hint && (
            <p role="status" className="mt-4 border border-warning/35 bg-warning-soft p-3 text-xs leading-relaxed text-ink">
              {hint}
            </p>
          )}

          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <button type="button" className="btn btn-primary flex-1" onClick={handleReload}>
              <RefreshCw size={16} />
              {t('dash.adblock.reload')}
            </button>
            <button type="button" className="btn btn-ghost sm:w-auto" onClick={handleRecheck} disabled={rechecking}>
              {rechecking ? <Spinner size={15} /> : <Check size={16} />}
              {rechecking ? t('dash.adblock.checking') : t('dash.adblock.recheck')}
            </button>
          </div>

          {/* Hidden detection bait lives inside the overlay too */}
          {bait}
        </div>
      </div>
    );
  }

  return (
    <>
      {children}
      {/* Visible Adsterra banner slot */}
      <div className="surface mt-6 flex flex-col gap-3 p-4 sm:p-5" aria-label={t('dash.ads.label')}>
        <div className="flex items-center justify-between">
          <span className="card-eyebrow">{t('dash.ads.label')}</span>
          <span className="badge badge-success">Adsterra</span>
        </div>
        <div
          ref={bannerRef}
          data-ad-slot="adsterra-banner"
          className="flex min-h-[96px] w-full items-center justify-center overflow-hidden border border-dashed border-border-strong bg-obsidian"
        />
      </div>
    </>
  );
}

export default AdsterraGate;
