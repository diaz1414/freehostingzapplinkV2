import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  CalendarCheck,
  Check,
  Clock3,
  ExternalLink,
  Flame,
  Megaphone,
  PlusSquare,
  Play,
  Square,
  RotateCw,
  Trash2,
  RefreshCw,
  Server,
  TriangleAlert,
  X,
} from 'lucide-react';
import { PageHeader } from '@/components/DashboardLayout';
import { XoinIcon } from '@/components/XoinIcon';
import { EmptyState, ErrorPanel, Skeleton, Spinner } from '@/components/PageState';
import { useToast } from '@/components/Toast';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { apiFetch, ApiRequestError, errorMessage } from '@/lib/api';
import { formatSeconds, timeAwareGreetingKey } from '@/lib/format';
import { getCachedFingerprint } from '@/lib/fingerprint';
import type { DailyClaimResult, DailyClaimState, DashboardOverview, LandingStats } from '@shared/types';

function useCountdown(initialSeconds: number) {
  const [seconds, setSeconds] = useState(initialSeconds);
  useEffect(() => setSeconds(initialSeconds), [initialSeconds]);
  useEffect(() => {
    const iv = window.setInterval(() => setSeconds((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => window.clearInterval(iv);
  }, []);
  return seconds;
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Skeleton className="h-52" />
        <Skeleton className="h-52" />
      </div>
      <Skeleton className="h-64" />
      <Skeleton className="h-56" />
    </div>
  );
}

export function OverviewPage() {
  const { user, setUser, settings } = useAuth();
  const { t, formatNumber, formatDate, formatTime, lang } = useI18n();
  const toast = useToast();

  const [data, setData] = useState<DashboardOverview | null>(null);
  const [stats, setStats] = useState<LandingStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [buying, setBuying] = useState(false);
  const [serverActionId, setServerActionId] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState<number[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('zpl_dismissed_ann') || '[]') as number[];
    } catch {
      return [];
    }
  });
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const mounted = useRef(true);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [res, st] = await Promise.all([
          apiFetch<DashboardOverview>('/api/dashboard/overview'),
          apiFetch<LandingStats>('/api/public/stats').catch(() => null),
        ]);
        if (!mounted.current) return;
        setData(res);
        setUser(res.user);
        if (st) setStats(st);
        setUpdatedAt(new Date());
        setError(null);
      } catch (err) {
        if (!mounted.current) return;
        if (err instanceof ApiRequestError && err.status === 401) {
          setUser(null);
          return;
        }
        setError(errorMessage(err, lang));
      } finally {
        if (mounted.current) setLoading(false);
      }
    },
    [lang, setUser],
  );

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  const secondsLeft = useCountdown(data?.daily.secondsUntilReset ?? 0);

  const runServerAction = async (id: number, action: 'start' | 'stop' | 'reinstall' | 'delete') => {
    const warning = action === 'delete'
      ? (lang === 'en' ? 'Permanently delete this server from Pterodactyl? A free deploy slot is returned for free servers.' : 'Hapus server ini permanen dari Pterodactyl? Jatah deploy dikembalikan jika server ini gratis.')
      : action === 'reinstall'
        ? (lang === 'en' ? 'Reinstall this server? This can replace its files.' : 'Install ulang server ini? Proses ini dapat mengganti file server.')
        : null;
    if (warning && !window.confirm(warning)) return;
    setServerActionId(id);
    try {
      const res = await apiFetch<{ slotReturned?: boolean }>(`/api/dashboard/servers/${id}/actions`, { method: 'POST', body: { action, signal: action } });
      toast.success(action === 'delete' ? (res.slotReturned ? (lang === 'en' ? 'Server deleted and free slot returned.' : 'Server dihapus dan jatah gratis dikembalikan.') : (lang === 'en' ? 'Server deleted.' : 'Server dihapus.')) : (lang === 'en' ? `Server ${action} request sent.` : `Permintaan ${action} server dikirim.`));
      await load(true);
    } catch (err) { toast.error(errorMessage(err, lang)); }
    finally { setServerActionId(null); }
  };

  const visibleAnnouncements = useMemo(
    () => (data?.announcements ?? []).filter((a) => !dismissed.includes(a.id)),
    [data?.announcements, dismissed],
  );

  const dismissAnnouncement = (id: number) => {
    const next = [...dismissed, id].slice(-30);
    setDismissed(next);
    try {
      localStorage.setItem('zpl_dismissed_ann', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const claimDaily = async () => {
    if (!data || data.daily.claimedToday || claiming) return;
    setClaiming(true);
    try {
      const fp = getCachedFingerprint() || undefined;
      const res = await apiFetch<{ claim: DailyClaimResult; daily: DailyClaimState; user: DashboardOverview['user'] }>('/api/dashboard/daily-claim', {
        method: 'POST',
        body: { fingerprint: fp },
      });
      setData((prev) => (prev ? { ...prev, daily: res.daily, user: res.user } : prev));
      setUser(res.user);
      if (res.claim.cycleBroken) {
        toast.info(t('dash.daily.broken_toast', { reward: res.claim.awarded }));
      } else {
        toast.success(t('dash.daily.claimed_toast', { reward: res.claim.awarded, day: res.claim.claimedDay }));
      }
    } catch (err) {
      toast.error(errorMessage(err, lang));
      if (err instanceof ApiRequestError && err.status === 409) void load(true);
    } finally {
      setClaiming(false);
    }
  };

  const buySlot = async () => {
    if (!user || buying) return;
    setBuying(true);
    try {
      const res = await apiFetch<{ user: DashboardOverview['user'] }>('/api/dashboard/slots/buy', { method: 'POST' });
      setData((prev) => (prev ? { ...prev, user: res.user } : prev));
      setUser(res.user);
      toast.success(t('dash.wallet.buy_slot_done', { balance: res.user.xoinBalance }));
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'BAD_REQUEST') {
        const cost = settings?.slotCostXoin ?? 15;
        const missing = Math.max(0, cost - user.xoinBalance);
        toast.error(t('dash.wallet.not_enough', { missing }));
      } else {
        toast.error(errorMessage(err, lang));
      }
    } finally {
      setBuying(false);
    }
  };

  if (loading && !data) return <OverviewSkeleton />;
  if (error && !data) return <ErrorPanel title={t('common.error')} message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />;
  if (!data || !user) return null;

  const greeting = timeAwareGreetingKey();
  const slotCost = settings?.slotCostXoin ?? 15;
  const panelUrl = settings?.pteroClientUrl || settings?.pteroPanelUrl || '';
  const daily = data.daily;
  const isAdmin = user.role === 'admin';
  const canBuySlot = user.xoinBalance >= slotCost;

  return (
    <div className="space-y-6">
      {/* ───────────── Greeting + Metrics + Primary actions ───────────── */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="ceremonial text-accent">{t('brand.name')}</p>
          <h1 className="display-title mt-2 text-[26px] leading-tight text-ink sm:text-[34px]">
            {t(`dash.greeting.${greeting}`)},{' '}
            <span className="text-accent">{user.username}</span>
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">{t('dash.greeting.sub')}</p>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 bg-success" aria-hidden="true" />
              <span className="font-semibold text-success">{t('dash.metrics.online')}</span>
            </span>
            {stats && (
              <>
                <span className="tabular">{t('dash.metrics.users', { count: formatNumber(stats.totalUsers) })}</span>
                <span className="tabular">{t('dash.metrics.deployments', { count: formatNumber(stats.totalDeployments) })}</span>
              </>
            )}
            {updatedAt && (
              <span className="inline-flex items-center gap-1.5 text-ink-dim">
                <RefreshCw size={12} />
                {t('dash.metrics.refresh', { time: updatedAt.toLocaleTimeString(lang === 'en' ? 'en-US' : 'id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) })}
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
          {panelUrl ? (
            <a href={panelUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
              <ExternalLink size={15} />
              {t('dash.topbar.panel')}
            </a>
          ) : (
            <button type="button" className="btn btn-ghost" disabled title="Panel URL belum dikonfigurasi admin">
              <ExternalLink size={15} />
              {t('dash.topbar.panel')}
            </button>
          )}
          <Link to="/dashboard/create" className="btn btn-primary">
            <PlusSquare size={15} />
            {t('dash.topbar.new_server')}
          </Link>
        </div>
      </div>

      {/* ───────────── Announcements ───────────── */}
      {visibleAnnouncements.length > 0 && (
        <section aria-label={t('dash.announcements.title')} className="space-y-2">
          {visibleAnnouncements.map((a) => {
            const title = lang === 'en' ? a.titleEn || a.titleId : a.titleId;
            const content = lang === 'en' ? a.contentEn || a.contentId : a.contentId;
            return (
              <div key={a.id} className="relative flex items-start gap-3 border border-accent/30 bg-accent-soft p-4 pr-10">
                <Megaphone size={18} className="mt-0.5 shrink-0 text-accent" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">{title}</p>
                  <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-muted">{content}</p>
                  <p className="mt-1.5 text-[11px] uppercase tracking-[0.16em] text-ink-dim">{formatDate(a.createdAt)}</p>
                </div>
                <button
                  type="button"
                  aria-label={t('dash.announcements.dismiss')}
                  className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center text-ink-dim hover:text-ink"
                  onClick={() => dismissAnnouncement(a.id)}
                >
                  <X size={15} />
                </button>
              </div>
            );
          })}
        </section>
      )}

      {/* ───────────── Wallet + Daily claim ───────────── */}
      <div className="grid gap-4 lg:grid-cols-[1fr_1.25fr]">
        {/* Wallet & slots */}
        <section className="surface flex flex-col p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <p className="card-eyebrow">{t('dash.wallet.title')}</p>
            <XoinIcon size={22} accent />
          </div>

          <div className="mt-5 flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.16em] text-ink-dim">{t('dash.wallet.xoin_balance')}</p>
              <p className="tabular mt-1 text-4xl font-semibold leading-none tracking-[-0.04em] text-ink">
                {formatNumber(user.xoinBalance)}
                <span className="ml-2 text-sm font-semibold uppercase tracking-[0.16em] text-ink-muted">Xoin</span>
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-[0.16em] text-ink-dim">{t('dash.wallet.slots')}</p>
              {isAdmin || user.availableSlots === 'unlimited' ? (
                <p className="mt-1 text-sm font-semibold text-accent">{t('dash.wallet.slots_unlimited')}</p>
              ) : (
                <p className="tabular mt-1 text-2xl font-semibold text-ink">
                  {user.usedSlots}
                  <span className="text-ink-dim"> / {user.maxSlots}</span>
                </p>
              )}
            </div>
          </div>

          {!isAdmin && typeof user.availableSlots === 'number' && (
            <div className="mt-5">
              <div className="flex h-2 w-full gap-0.5 bg-obsidian" aria-hidden="true">
                {Array.from({ length: Math.min(12, Math.max(user.maxSlots, 1)) }).map((_, i) => (
                  <span key={i} className={`flex-1 ${i < user.usedSlots ? 'bg-ink' : 'bg-border-strong'}`} />
                ))}
              </div>
              <p className="mt-2 text-xs text-ink-muted">
                {t('dash.wallet.slots_used', { used: user.usedSlots, total: user.maxSlots })} ·{' '}
                <span className={user.availableSlots > 0 ? 'text-success font-semibold' : 'text-danger font-semibold'}>
                  {user.availableSlots > 0 ? t('dash.wallet.available', { count: user.availableSlots }) : t('dash.wallet.no_slots')}
                </span>
              </p>
            </div>
          )}

          <div className="mt-auto flex flex-col gap-2 pt-5 sm:flex-row">
            {!isAdmin && (
              <button type="button" className="btn btn-subtle btn-sm flex-1" onClick={buySlot} disabled={buying || !canBuySlot}>
                {buying ? <Spinner size={14} /> : <XoinIcon size={14} accent />}
                {t('dash.wallet.buy_slot', { cost: slotCost })}
              </button>
            )}
            <Link to="/dashboard/create" className="btn btn-ink btn-sm flex-1">
              <PlusSquare size={14} />
              {t('dash.wallet.create_cta')}
            </Link>
          </div>
          {!isAdmin && !canBuySlot && (
            <p className="mt-2 text-[11px] text-ink-dim">
              {t('dash.wallet.not_enough', { missing: slotCost - user.xoinBalance })}
            </p>
          )}
        </section>

        {/* Daily 7-day streak */}
        <section className="surface flex flex-col p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="card-eyebrow">{t('dash.daily.title')}</p>
              <h2 className="display-title mt-1.5 text-lg text-ink sm:text-xl">{t('dash.daily.subtitle')}</h2>
            </div>
            <div className="flex flex-col items-end gap-1">
              <span className="badge badge-accent">
                <Flame size={12} />
                {t('dash.daily.streak_current', { days: daily.streakDays })}
              </span>
              <span className="text-[11px] text-ink-dim">
                {daily.completedCycles >= 1 ? t('dash.daily.cycle_completed', { cycles: daily.completedCycles }) : t('dash.daily.cycle_label', { cycle: 0 })}
              </span>
            </div>
          </div>

          {/* 7-day step indicator */}
          <ol className="mt-5 grid grid-cols-7 gap-1.5" aria-label="7-day streak">
            {Array.from({ length: 7 }).map((_, idx) => {
              const dayNum = idx + 1;
              const isDone = daily.claimedToday ? dayNum <= (daily.claimedDay ?? 0) : dayNum <= daily.streakDays;
              const isTodayTarget = !daily.claimedToday && dayNum === daily.nextDay;
              const isTodayDone = daily.claimedToday && dayNum === daily.claimedDay;
              return (
                <li
                  key={dayNum}
                  className={`flex flex-col items-center justify-between gap-1.5 border px-0.5 py-2.5 text-center transition-colors ${isTodayDone
                      ? 'border-accent bg-accent text-obsidian'
                      : isDone
                        ? 'border-accent/40 bg-accent-soft text-accent'
                        : isTodayTarget
                          ? 'border-ink bg-surface-interactive text-ink'
                          : 'border-border-hairline bg-obsidian text-ink-dim'
                    }`}
                >
                  <span className="text-[9px] font-semibold uppercase tracking-[0.1em]">{t('dash.daily.day', { n: dayNum }).replace('Hari ', '').replace('Day ', 'D')}</span>
                  <span className="flex h-6 w-6 items-center justify-center">
                    {isDone ? <Check size={15} strokeWidth={3} /> : <XoinIcon size={15} accent={isTodayTarget} />}
                  </span>
                  <span className="tabular text-[9px] font-semibold opacity-80">+{daily.cycleRewards[idx]}</span>
                </li>
              );
            })}
          </ol>

          <div className="mt-5 grid grid-cols-2 gap-px bg-border-hairline sm:grid-cols-3">
            <div className="bg-obsidian p-3">
              <p className="text-[10px] uppercase tracking-[0.16em] text-ink-dim">{t('dash.daily.next_reward')}</p>
              <p className="tabular mt-1 inline-flex items-center gap-1.5 text-lg font-semibold text-ink">
                <XoinIcon size={16} accent /> {daily.nextReward} Xoin
              </p>
            </div>
            <div className="bg-obsidian p-3">
              <p className="text-[10px] uppercase tracking-[0.16em] text-ink-dim">{t('dash.daily.cycle_bonus')}</p>
              <p className="tabular mt-1 text-lg font-semibold text-accent">+{daily.cyclePercent - 100}%</p>
            </div>
            <div className="col-span-2 bg-obsidian p-3 sm:col-span-1">
              <p className="text-[10px] uppercase tracking-[0.16em] text-ink-dim">{t('dash.daily.base')}</p>
              <p className="tabular mt-1 text-lg font-semibold text-ink">+{daily.stepPercent}% / {lang === 'en' ? 'cycle' : 'siklus'}</p>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              className="btn btn-primary flex-1"
              onClick={claimDaily}
              disabled={daily.claimedToday || claiming}
            >
              {claiming ? <Spinner size={16} /> : daily.claimedToday ? <Check size={16} /> : <CalendarCheck size={16} />}
              {claiming
                ? t('common.loading')
                : daily.claimedToday
                  ? t('dash.daily.claimed_today')
                  : t('dash.daily.claim', { reward: daily.nextReward })}
            </button>
            {daily.claimedToday && (
              <span className="inline-flex min-h-[44px] items-center justify-center gap-1.5 border border-border-strong bg-obsidian px-3 text-xs text-ink-muted tabular">
                <Clock3 size={14} className="text-accent" />
                {t('dash.daily.reset_in', { time: formatSeconds(secondsLeft) })}
              </span>
            )}
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-ink-dim">{t('dash.daily.miss_rule')}</p>
        </section>
      </div>

      {/* ───────────── My Servers ───────────── */}
      <section className="surface" aria-label={t('dash.history.title')}>
        <div className="flex flex-col gap-2 border-b border-border-hairline p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
          <div>
            <p className="card-eyebrow">{t('dash.history.title')}</p>
            <h2 className="display-title mt-1.5 text-lg text-ink sm:text-xl">{t('dash.history.subtitle')}</h2>
          </div>
          <Link to="/dashboard/create" className="btn btn-primary btn-sm w-fit">
            <PlusSquare size={14} />
            {t('dash.topbar.new_server')}
          </Link>
        </div>

        {data.deployments.length === 0 ? (
          <div className="p-5 sm:p-6">
            <EmptyState
              title={t('dash.history.empty')}
              description={t('dash.history.empty_cta')}
              icon={<Server size={20} />}
              action={
                <Link to="/dashboard/create" className="btn btn-primary btn-sm mt-1">
                  <PlusSquare size={14} />
                  {t('dash.history.empty_cta')}
                </Link>
              }
            />
          </div>
        ) : (
          <>
            {/* Mobile cards */}
            <ul className="divide-y divide-border-hairline sm:hidden">
              {data.deployments.map((d) => (
                <li key={d.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link to={`/dashboard/servers/${d.id}`} className="block truncate text-sm font-semibold text-ink hover:text-accent">{d.serverName}</Link>
                      <Link to={`/dashboard/servers/${d.id}`} className="mt-1 inline-flex text-[11px] font-semibold text-accent">{lang === 'en' ? 'View details' : 'Lihat detail'} →</Link>
                      <p className="mt-0.5 text-xs text-ink-dim">{formatDate(d.createdAt)} · {formatTime(d.createdAt)}</p>
                    </div>
                    <span className="badge badge-accent shrink-0">{d.runtimeLabel}</span>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="border border-border-hairline bg-obsidian p-2">
                      <dt className="text-[10px] uppercase tracking-[0.14em] text-ink-dim">{t('dash.history.col.node')}</dt>
                      <dd className="mt-0.5 truncate font-medium text-ink">{d.nodeName}</dd>
                    </div>
                    <div className="border border-border-hairline bg-obsidian p-2">
                      <dt className="text-[10px] uppercase tracking-[0.14em] text-ink-dim">{t('dash.history.col.allocation')}</dt>
                      <dd className="tabular mt-0.5 truncate font-mono text-[11px] text-ink">{d.allocationIp}:{d.allocationPort}</dd>
                    </div>
                  </dl>
                  {panelUrl && (
                    <a href={panelUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm mt-3 w-full">
                      <ExternalLink size={14} />
                      {t('dash.history.open_panel')}
                    </a>
                  )}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button type="button" className="btn btn-subtle btn-sm" disabled={!settings?.pteroClientApiKeySet || serverActionId === d.id} onClick={() => void runServerAction(d.id, 'start')}><Play size={13} />Start</button>
                    <button type="button" className="btn btn-subtle btn-sm" disabled={!settings?.pteroClientApiKeySet || serverActionId === d.id} onClick={() => void runServerAction(d.id, 'stop')}><Square size={13} />Stop</button>
                    <button type="button" className="btn btn-subtle btn-sm" disabled={!settings?.pteroClientApiKeySet || serverActionId === d.id} onClick={() => void runServerAction(d.id, 'reinstall')}><RotateCw size={13} />{lang === 'en' ? 'Reinstall' : 'Install ulang'}</button>
                    <button type="button" className="btn btn-danger btn-sm" disabled={serverActionId === d.id} onClick={() => void runServerAction(d.id, 'delete')}><Trash2 size={13} />{lang === 'en' ? 'Delete' : 'Hapus'}</button>
                  </div>
                  {!settings?.pteroClientApiKeySet && <p className="mt-2 text-center text-[11px] text-warning">{lang === 'en' ? 'Admin needs to configure the owner API key.' : 'Admin perlu mengatur key owner di Pengaturan Sistem.'}</p>}
                </li>
              ))}
            </ul>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto sm:block scroll-thin">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-border-hairline text-[10px] uppercase tracking-[0.16em] text-ink-dim">
                    <th className="px-5 py-3 font-semibold">{t('dash.history.col.server')}</th>
                    <th className="px-4 py-3 font-semibold">{t('dash.history.col.runtime')}</th>
                    <th className="px-4 py-3 font-semibold">{t('dash.history.col.node')}</th>
                    <th className="px-4 py-3 font-semibold">{t('dash.history.col.allocation')}</th>
                    <th className="px-4 py-3 font-semibold">{t('dash.history.col.created')}</th>
                    <th className="px-5 py-3 text-right font-semibold">{t('dash.history.col.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {data.deployments.map((d) => (
                    <tr key={d.id} className="transition-colors hover:bg-surface-raised/60">
                      <td className="px-5 py-3.5">
                        <Link to={`/dashboard/servers/${d.id}`} className="font-semibold text-ink hover:text-accent">{d.serverName}</Link>
                        <p className="tabular mt-0.5 text-[11px] text-ink-dim">
                          {t('dash.history.res_memory')} {d.memoryMb}MB · {t('dash.history.res_cpu')} {d.cpuPercent}% · {t('dash.history.res_disk')} {d.diskMb}MB
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="badge badge-accent">{d.runtimeLabel}</span>
                      </td>
                      <td className="px-4 py-3.5 text-ink-muted">{d.nodeName}</td>
                      <td className="tabular px-4 py-3.5 font-mono text-xs text-ink">
                        {d.allocationIp}:{d.allocationPort}
                      </td>
                      <td className="tabular px-4 py-3.5 text-xs text-ink-muted">
                        {formatDate(d.createdAt)} · {formatTime(d.createdAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button type="button" className="btn btn-subtle btn-xs" disabled={!settings?.pteroClientApiKeySet || serverActionId === d.id} onClick={() => void runServerAction(d.id, 'start')}><Play size={12} />Start</button>
                          <button type="button" className="btn btn-subtle btn-xs" disabled={!settings?.pteroClientApiKeySet || serverActionId === d.id} onClick={() => void runServerAction(d.id, 'stop')}><Square size={12} />Stop</button>
                          <button type="button" className="btn btn-subtle btn-xs" disabled={!settings?.pteroClientApiKeySet || serverActionId === d.id} onClick={() => void runServerAction(d.id, 'reinstall')}><RotateCw size={12} />{lang === 'en' ? 'Reinstall' : 'Install ulang'}</button>
                          <button type="button" className="btn btn-danger btn-xs" disabled={serverActionId === d.id} onClick={() => void runServerAction(d.id, 'delete')}><Trash2 size={12} />{lang === 'en' ? 'Delete' : 'Hapus'}</button>
                          {panelUrl && <a href={panelUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-xs">{t('dash.history.open_panel')}<ArrowUpRight size={12} /></a>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div className="flex items-start gap-2 border-t border-border-hairline px-5 py-3 text-[11px] leading-relaxed text-ink-dim sm:px-6">
          <TriangleAlert size={13} className="mt-0.5 shrink-0 text-warning" />
          <span>{t('dash.history.note')}{!settings?.pteroClientApiKeySet && <> · <span className="text-warning">{lang === 'en' ? 'Owner API key is not configured by admin; start/stop/reinstall are disabled.' : 'Key API owner belum diatur admin; start/stop/install ulang dinonaktifkan.'}</span></>}</span>
        </div>
      </section>
    </div>
  );
}

export default OverviewPage;
