import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarCheck,
  ChevronDown,
  CircleAlert,
  Cpu,
  Gift,
  ShieldCheck,
  Terminal,
  Users,
  Zap,
} from 'lucide-react';
import { PublicLayout, HERO_REPLAY_EVENT } from '@/components/PublicLayout';
import { XoinIcon } from '@/components/XoinIcon';
import { BrandMark } from '@/components/BrandMark';
import { HeroOcean } from '@/components/HeroOcean';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import { dailyRewardForCycle } from '@shared/constants';
import type { LandingStats } from '@shared/types';

/** Reveal wrapper: adds fade-up once the element scrolls into view. */
function Reveal({ children, delay = 0, className = '' }: { children: React.ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.98) return;
    setVisible(false);
    // Trigger the reveal on first scroll (any amount) or intersection, whichever
    // comes first — a reveal-on-scroll should never leave content invisible.
    let done = false;
    const reveal = () => {
      if (done) return;
      done = true;
      setVisible(true);
      window.removeEventListener('scroll', onScroll);
      obs.disconnect();
    };
    const onScroll = () => {
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.98) reveal();
    };
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) reveal();
      },
      { threshold: 0.05, rootMargin: '0px 0px 4% 0px' },
    );
    obs.observe(el);
    window.addEventListener('scroll', onScroll, { passive: true });
    const fallback = window.setTimeout(() => {
      if (!done && el.getBoundingClientRect().top < window.innerHeight) reveal();
    }, 1500);
    return () => {
      done = true;
      obs.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.clearTimeout(fallback);
    };
  }, []);
  return (
    <div
      ref={ref}
      className={`${className} ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'} transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]`}
      style={{ transitionDelay: `${visible ? 0 : delay}ms` }}
    >
      {children}
    </div>
  );
}



export function LandingPage() {
  const { t, formatNumber } = useI18n();
  const { user, settings } = useAuth();
  const [stats, setStats] = useState<LandingStats | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  // Bumped by the "Beranda" nav / logo click while already on `/` — replays the
  // hero intro (sunrise animation + balloons) and re-triggers the scroll reveals.
  const [heroKey, setHeroKey] = useState(0);

  useEffect(() => {
    const onReplay = () => {
      setHeroKey((k) => k + 1);
      // Scroll to the very top (not just scrollIntoView) so the sticky header
      // never leaves a 64px offset, then replay the hero intro (sunrise + balloons).
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener(HERO_REPLAY_EVENT, onReplay);
    return () => window.removeEventListener(HERO_REPLAY_EVENT, onReplay);
  }, []);

  // Scroll to absolute top on initial mount? No — preserve back-nav scroll only.
  // Fix smooth-scroll completion: some browsers end a smooth scroll a few px
  // short when CSS `scroll-behavior: smooth` is also set on <html>.
  useEffect(() => {
    let settle: number | null = null;
    const onScroll = () => {
      if (window.scrollY === 0) return;
      if (settle) window.clearTimeout(settle);
      settle = window.setTimeout(() => {
        if (window.scrollY > 0 && window.scrollY < 90) window.scrollTo(0, 0);
      }, 700);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (settle) window.clearTimeout(settle);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    apiFetch<LandingStats>('/api/public/stats')
      .then((res) => {
        if (alive) setStats(res);
      })
      .catch(() => {
        // counters degrade gracefully with "—"
      });
    return () => {
      alive = false;
    };
  }, []);

  const stepReward = settings?.streakStepPercent ?? 20;
  const maxReward = settings?.streakMaxPercent ?? 200;
  const week1 = dailyRewardForCycle(0, stepReward, maxReward);
  const week2 = dailyRewardForCycle(1, stepReward, maxReward);
  const week3 = dailyRewardForCycle(2, stepReward, maxReward);
  const slotCost = settings?.slotCostXoin ?? 15;

  const runtimes = useMemo(
    () => [
      { name: 'Node.js', desc: t('landing.runtimes.r1.desc'), icon: Terminal },
      { name: 'Python', desc: t('landing.runtimes.r2.desc'), icon: Cpu },
      { name: 'Bun', desc: t('landing.runtimes.r3.desc'), icon: Zap },
    ],
    [t],
  );

  const faqs = [
    { q: t('landing.faq.q1'), a: t('landing.faq.a1') },
    { q: t('landing.faq.q2'), a: t('landing.faq.a2') },
    { q: t('landing.faq.q3'), a: t('landing.faq.a3') },
    { q: t('landing.faq.q4'), a: t('landing.faq.a4') },
  ];

  return (
    <PublicLayout>
      {/* ───────────── HERO ───────────── */}
      <section id="hero" className="relative isolate flex min-h-[calc(100svh-64px)] flex-col overflow-hidden border-b border-border-hairline sm:min-h-[calc(100svh-64px)]">
        {/* Animated WebGL sunrise-ocean background (solare.cc technique):
            sky atmosphere, moving clouds, noisy ocean with sun glitter and
            click ripples, plus drifting hot-air balloon silhouettes. */}
        <HeroOcean restartKey={heroKey} />
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-px bg-gradient-to-r from-transparent via-border-strong to-transparent" aria-hidden="true" />

        <div className="relative z-10 mx-auto flex w-full max-w-[1240px] flex-1 flex-col items-center px-4 pt-12 pb-16 text-center sm:px-6 sm:pt-16 lg:px-8 lg:pt-20 lg:pb-20">
          <Reveal>
            <div className="inline-flex items-center gap-2.5 border border-border-strong bg-obsidian/70 px-3 py-1.5 backdrop-blur">
              <span className="h-1.5 w-1.5 bg-accent animate-pulse-soft" aria-hidden="true" />
              <span className="text-[10px] font-semibold uppercase tracking-[0.26em] text-ink-muted">{t('landing.eyebrow')}</span>
            </div>
          </Reveal>

          <Reveal delay={80}>
            <div className="mt-8 flex flex-col items-center">
              <BrandMark size={56} className="text-ink" />
            </div>
          </Reveal>

          <Reveal delay={140}>
            <h1 className="display-hero mt-6 max-w-[15ch] text-ink-pure [text-shadow:0_2px_32px_rgba(13,10,18,0.55)] sm:max-w-none">
              <span className="block">{t('landing.hero.line1')}</span>
              <span className="block">
                {t('landing.hero.line2')}{" "}
                <span className="text-accent drop-shadow-[0_2px_24px_rgba(249,115,22,0.35)]">{t('landing.hero.line3')}</span>
              </span>
            </h1>
          </Reveal>

          {/* Narrow measured column — Solare spatial philosophy */}
          <Reveal delay={220}>
            <p className="mx-auto mt-7 max-w-[560px] text-[15px] leading-relaxed text-white/85 [text-shadow:0_1px_18px_rgba(13,10,18,0.85)] sm:text-base">{t('landing.hero.sub')}</p>
          </Reveal>

          <Reveal delay={300}>
            <div className="mt-9 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
              {user ? (
                <Link to="/dashboard" className="btn btn-primary w-full sm:w-auto">
                  {t('nav.dashboard')}
                  <ArrowUpRight size={16} />
                </Link>
              ) : (
                <Link to="/auth?mode=register" className="btn btn-primary w-full sm:w-auto">
                  {t('landing.hero.cta_primary')}
                  <ArrowRight size={16} />
                </Link>
              )}
              {!user && (
                <Link to="/auth" className="btn btn-ghost w-full sm:w-auto">
                  {t('landing.hero.cta_secondary')}
                </Link>
              )}
            </div>
          </Reveal>

          <Reveal delay={360}>
            <p className="mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-white/70 [text-shadow:0_1px_12px_rgba(13,10,18,0.9)]">
              <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-[0.18em] text-success">
                <ShieldCheck size={13} />
                {t('landing.hero.free_lifetime')}
              </span>
              <span className="hidden h-3 w-px bg-white/25 sm:inline-block" />
              <span>{t('landing.hero.free_lifetime_note')}</span>
            </p>
          </Reveal>

          {/* Live horizon: node ticker strip */}
          <Reveal delay={440} className="mt-14 w-full max-w-3xl">
            <div className="grid grid-cols-2 divide-x divide-y divide-border-hairline border border-border-hairline bg-obsidian/70 text-left backdrop-blur-md sm:grid-cols-4 sm:divide-y-0">
              <div className="px-4 py-4">
                <p className="tabular text-2xl font-semibold tracking-[-0.03em] text-ink">{stats ? formatNumber(stats.totalUsers) : '—'}</p>
                <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-ink-dim">{t('landing.stats.users')}</p>
              </div>
              <div className="px-4 py-4">
                <p className="tabular text-2xl font-semibold tracking-[-0.03em] text-ink">{stats ? formatNumber(stats.totalDeployments) : '—'}</p>
                <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-ink-dim">{t('landing.stats.deployments')}</p>
              </div>
              <div className="px-4 py-4">
                <p className="tabular text-2xl font-semibold tracking-[-0.03em] text-ink">{stats ? formatNumber(stats.totalReferrals) : '—'}</p>
                <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-ink-dim">{t('landing.stats.referrals')}</p>
              </div>
              <div className="px-4 py-4">
                <p className="inline-flex items-center gap-2 text-2xl font-semibold tracking-[-0.03em] text-ink">
                  <span className={`h-2 w-2 ${stats?.online === false ? 'bg-danger' : 'bg-success'}`} aria-hidden="true" />
                  <span className="text-lg">{stats?.online === false ? t('landing.stats.offline') : t('landing.stats.online')}</span>
                </p>
                <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-ink-dim">{t('landing.stats.status')}</p>
              </div>
            </div>
          </Reveal>

          <Reveal delay={520} className="mt-10">
            <p className="text-[10px] font-semibold uppercase tracking-[0.34em] text-white/70">{t('landing.hero.scroll')}</p>
          </Reveal>
        </div>
      </section>

      {/* ───────────── HOW IT WORKS ───────────── */}
      <section className="border-b border-border-hairline">
        <div className="mx-auto w-full max-w-[1240px] px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <Reveal>
            <p className="ceremonial text-accent">{t('landing.how.eyebrow')}</p>
            <h2 className="display-section mt-4 max-w-2xl text-ink">{t('landing.how.title')}</h2>
          </Reveal>

          <div className="mt-12 grid gap-px bg-border-hairline sm:grid-cols-3">
            {[
              { n: '01', title: t('landing.how.step1.title'), desc: t('landing.how.step1.desc'), icon: Users },
              { n: '02', title: t('landing.how.step2.title'), desc: t('landing.how.step2.desc'), icon: CalendarCheck },
              { n: '03', title: t('landing.how.step3.title'), desc: t('landing.how.step3.desc'), icon: Terminal },
            ].map((step, i) => (
              <Reveal key={step.n} delay={i * 90}>
                <article className="group flex h-full flex-col bg-obsidian p-6 transition-colors hover:bg-surface sm:p-8">
                  <div className="flex items-center justify-between">
                    <span className="tabular text-xs font-semibold tracking-[0.2em] text-ink-dim">{step.n}</span>
                    <span className="flex h-10 w-10 items-center justify-center border border-border-strong bg-surface-raised text-ink transition-colors group-hover:border-accent group-hover:text-accent">
                      <step.icon size={18} />
                    </span>
                  </div>
                  <h3 className="display-title mt-8 text-xl text-ink">{step.title}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-ink-muted">{step.desc}</p>
                </article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ───────────── XOIN ECONOMY ───────────── */}
      <section className="border-b border-border-hairline bg-surface">
        <div className="mx-auto grid w-full max-w-[1240px] gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 lg:px-8 lg:py-28">
          <div>
            <Reveal>
              <p className="ceremonial text-accent">{t('landing.xoin.eyebrow')}</p>
              <h2 className="display-section mt-4 max-w-xl text-ink">{t('landing.xoin.title')}</h2>
              <p className="mt-5 max-w-[560px] text-[15px] leading-relaxed text-ink-muted">{t('landing.xoin.desc')}</p>
            </Reveal>

            <div className="mt-10 space-y-px bg-border-hairline">
              {[t('landing.xoin.bullet1'), t('landing.xoin.bullet2'), t('landing.xoin.bullet3'), t('landing.xoin.bullet4')].map((line, i) => (
                <Reveal key={i} delay={i * 70}>
                  <div className="flex items-start gap-3 bg-surface p-4">
                    <XoinIcon size={18} accent className="mt-0.5 shrink-0" />
                    <p className="text-sm leading-relaxed text-ink">{line}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>

          {/* 7-day reward ladder preview */}
          <Reveal delay={140}>
            <div className="surface relative overflow-hidden p-6 sm:p-7">
              <div className="dot-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
              <div className="relative">
                <div className="flex items-center justify-between">
                  <p className="card-eyebrow">{t('landing.xoin.reward_label')}</p>
                  <XoinIcon size={26} accent />
                </div>

                <div className="mt-6 flex items-end gap-2">
                  <span className="tabular text-6xl font-semibold leading-none tracking-[-0.05em] text-ink">{week1}</span>
                  <span className="pb-1.5 text-sm font-semibold uppercase tracking-[0.18em] text-ink-muted">Xoin</span>
                </div>
                <p className="mt-2 text-xs text-ink-dim">{t('landing.xoin.base')} · {t('landing.xoin.per_week')}</p>

                {/* 7-day step visual */}
                <div className="mt-7 flex items-end gap-1.5" aria-hidden="true">
                  {Array.from({ length: 7 }).map((_, i) => {
                    const h = 18 + i * 7;
                    return (
                      <div key={i} className="flex flex-1 flex-col items-center gap-2">
                        <div
                          className={`w-full border ${i === 6 ? 'border-accent bg-accent/80' : 'border-border-strong bg-surface-interactive'}`}
                          style={{ height: `${h}px` }}
                        />
                        <span className="tabular text-[10px] text-ink-dim">{i + 1}</span>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-7 grid grid-cols-3 gap-px bg-border-hairline">
                  {[
                    { label: 'Week 1', value: week1 },
                    { label: 'Week 2', value: week2 },
                    { label: 'Week 3', value: week3 },
                  ].map((w) => (
                    <div key={w.label} className="bg-obsidian p-3 text-center">
                      <p className="tabular text-xl font-semibold text-ink">{w.value}</p>
                      <p className="mt-0.5 text-[10px] uppercase tracking-[0.16em] text-ink-dim">{w.label} · Xoin</p>
                    </div>
                  ))}
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-border-hairline pt-4 text-xs">
                  <span className="text-ink-muted">+1 deploy slot</span>
                  <span className="inline-flex items-center gap-1.5 tabular font-semibold text-ink">
                    <XoinIcon size={14} accent /> {slotCost} Xoin
                  </span>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ───────────── RUNTIMES ───────────── */}
      <section className="border-b border-border-hairline">
        <div className="mx-auto w-full max-w-[1240px] px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <Reveal>
            <p className="ceremonial text-accent">{t('landing.runtimes.eyebrow')}</p>
            <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <h2 className="display-section max-w-xl text-ink">{t('landing.runtimes.title')}</h2>
              <p className="max-w-[420px] text-sm leading-relaxed text-ink-muted">{t('landing.runtimes.desc')}</p>
            </div>
          </Reveal>

          <div className="mt-12 grid gap-px bg-border-hairline md:grid-cols-3">
            {runtimes.map((rt, i) => (
              <Reveal key={rt.name} delay={i * 90}>
                <article className="group flex h-full flex-col bg-obsidian p-6 transition-colors hover:bg-surface sm:p-8">
                  <div className="flex items-center justify-between">
                    <span className="flex h-11 w-11 items-center justify-center border border-border-strong bg-surface-raised text-accent">
                      <rt.icon size={20} />
                    </span>
                    <span className="badge">{t('landing.runtimes.managed')}</span>
                  </div>
                  <h3 className="display-title mt-8 font-mono text-2xl tracking-[-0.02em] text-ink">{rt.name}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-ink-muted">{rt.desc}</p>
                  <p className="mt-8 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-dim">
                    <Gift size={13} /> {t('landing.runtimes.no_card')}
                  </p>
                </article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ───────────── FREE LIFETIME TRANSPARENCY ───────────── */}
      <section className="border-b border-border-hairline bg-surface">
        <div className="mx-auto flex w-full max-w-[760px] flex-col items-center px-4 py-20 text-center sm:px-6 lg:py-28">
          <Reveal>
            <p className="ceremonial text-warning">{t('landing.free.eyebrow')}</p>
            <h2 className="display-section mt-4 text-ink">{t('landing.free.title')}</h2>
          </Reveal>
          <Reveal delay={100}>
            <div className="mt-7 w-full border border-warning/30 bg-warning-soft p-5 text-left sm:p-6">
              <CircleAlert size={20} className="text-warning" />
              <p className="mt-3 text-sm leading-relaxed text-ink">{t('landing.free.desc1')}</p>
              <p className="mt-3 text-sm leading-relaxed text-ink-muted">{t('landing.free.desc2')}</p>
            </div>
          </Reveal>
          <Reveal delay={180}>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link to="/tos" className="btn btn-ghost btn-sm">
                {t('landing.free.cta')}
                <ArrowUpRight size={14} />
              </Link>
              <Link to="/privacy" className="btn btn-ghost btn-sm">
                {t('landing.free.cta2')}
                <ArrowUpRight size={14} />
              </Link>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ───────────── FAQ ───────────── */}
      <section className="border-b border-border-hairline">
        <div className="mx-auto w-full max-w-[760px] px-4 py-20 sm:px-6 lg:py-28">
          <Reveal>
            <h2 className="display-section text-center text-ink">{t('landing.faq.eyebrow')}</h2>
          </Reveal>
          <div className="mt-10 divide-y divide-border-hairline border-y border-border-hairline">
            {faqs.map((item, i) => {
              const open = openFaq === i;
              return (
                <Reveal key={i} delay={i * 60}>
                  <div>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-4 py-5 text-left"
                      aria-expanded={open}
                      onClick={() => setOpenFaq(open ? null : i)}
                    >
                      <span className="text-[15px] font-semibold text-ink">{item.q}</span>
                      <ChevronDown size={18} className={`shrink-0 text-ink-dim transition-transform duration-300 ${open ? 'rotate-180 text-accent' : ''}`} />
                    </button>
                    <div className={`grid transition-all duration-300 ease-out ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                      <div className="overflow-hidden">
                        <p className="pb-5 text-sm leading-relaxed text-ink-muted">{item.a}</p>
                      </div>
                    </div>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* ───────────── FINAL CTA ───────────── */}
      <section className="relative overflow-hidden">
        <div className="horizon pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="relative mx-auto flex w-full max-w-[760px] flex-col items-center px-4 py-24 text-center sm:px-6 lg:py-32">
          <Reveal>
            <XoinIcon size={44} accent />
            <h2 className="display-section mt-6 text-ink-pure">{t('landing.cta.title')}</h2>
            <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-ink-muted sm:text-base">{t('landing.cta.desc')}</p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link to={user ? '/dashboard' : '/auth?mode=register'} className="btn btn-primary w-full sm:w-auto">
                {user ? t('nav.dashboard') : t('landing.hero.cta_primary')}
                <ArrowRight size={16} />
              </Link>
              <Link to="/tos" className="btn btn-ghost w-full sm:w-auto">
                {t('nav.tos')}
              </Link>
            </div>
          </Reveal>
        </div>
      </section>
    </PublicLayout>
  );
}

export default LandingPage;
