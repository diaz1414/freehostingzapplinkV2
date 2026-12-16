import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  CircleAlert,
  Copy,
  Gift,
  Link2,
  MousePointerClick,
  ShieldAlert,
  UserPlus,
  Users,
} from 'lucide-react';
import { PageHeader } from '@/components/DashboardLayout';
import { EmptyState, ErrorPanel, Skeleton } from '@/components/PageState';
import { XoinIcon } from '@/components/XoinIcon';
import { useToast } from '@/components/Toast';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { apiFetch, ApiRequestError, errorMessage } from '@/lib/api';
import type { ReferralStats } from '@shared/types';

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = 'default',
}: {
  icon: typeof Users;
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'success' | 'danger' | 'accent';
}) {
  const toneCls =
    tone === 'success'
      ? 'text-success border-success/30 bg-success-soft'
      : tone === 'danger'
        ? 'text-danger border-danger/30 bg-danger-soft'
        : tone === 'accent'
          ? 'text-accent border-accent/30 bg-accent-soft'
          : 'text-ink-muted border-border-strong bg-surface-raised';
  return (
    <div className="surface flex flex-col p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-dim leading-snug">{label}</p>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center border ${toneCls}`}>
          <Icon size={17} />
        </span>
      </div>
      <p className="tabular mt-4 text-3xl font-semibold leading-none tracking-[-0.04em] text-ink">{value}</p>
      {hint && <p className="mt-2 text-[11px] leading-relaxed text-ink-dim">{hint}</p>}
    </div>
  );
}

export function ReferralPage() {
  const { user, setUser } = useAuth();
  const { t, formatNumber, formatDate, formatTime, lang } = useI18n();
  const toast = useToast();
  const [stats, setStats] = useState<(ReferralStats & { referralCode: string; slotCostXoin: number; referralBonusXoin: number }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<ReferralStats & { referralCode: string; slotCostXoin: number; referralBonusXoin: number }>('/api/dashboard/referral');
      setStats(res);
      setError(null);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        setUser(null);
        return;
      }
      setError(errorMessage(err, lang));
    } finally {
      setLoading(false);
    }
  }, [lang, setUser]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!user) return null;

  const code = stats?.referralCode || user.referralCode;
  const link = `${window.location.origin}/auth?mode=register&ref=${encodeURIComponent(code)}`;
  const slotCost = stats?.slotCostXoin ?? 15;

  const copy = async (kind: 'code' | 'link', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      toast.success(t('common.copied_to_clipboard'));
      window.setTimeout(() => setCopied((c) => (c === kind ? null : c)), 1800);
    } catch {
      toast.error(t('common.copy_failed'));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t('dash.nav.referral')} title={t('dash.referral.title')} subtitle={t('dash.referral.subtitle')} />

      {/* Invite card */}
      <section className="surface relative overflow-hidden p-5 sm:p-7">
        <div className="dot-grid pointer-events-none absolute inset-0 opacity-50" aria-hidden="true" />
        <div className="relative grid min-w-0 gap-6 lg:grid-cols-[1fr_1fr]">
          <div className="min-w-0">
            <p className="field-label">{t('dash.referral.code_label')}</p>
            <div className="flex items-stretch gap-2">
              <div className="flex min-h-[52px] min-w-0 flex-1 items-center border border-accent/40 bg-accent-soft px-4">
                <span className="tabular truncate font-mono text-xl font-semibold tracking-[0.08em] text-accent sm:text-2xl">{code}</span>
              </div>
              <button type="button" className="btn btn-primary" onClick={() => copy('code', code)} aria-label={t('dash.referral.copy_code')}>
                {copied === 'code' ? <Check size={16} /> : <Copy size={16} />}
                <span className="hidden sm:inline">{copied === 'code' ? t('common.copied') : t('dash.referral.copy_code')}</span>
              </button>
            </div>

            <div className="mt-5">
              <p className="field-label">{t('dash.referral.link_label')}</p>
              <div className="flex items-stretch gap-2">
                <div className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 border border-border-strong bg-obsidian px-3">
                  <Link2 size={15} className="shrink-0 text-ink-dim" />
                  <span className="truncate font-mono text-xs text-ink-muted">{link}</span>
                </div>
                <button type="button" className="btn btn-ghost" onClick={() => copy('link', link)} aria-label={t('dash.referral.copy_link')}>
                  {copied === 'link' ? <Check size={16} className="text-success" /> : <Copy size={16} />}
                  <span className="hidden sm:inline">{copied === 'link' ? t('common.copied') : t('dash.referral.copy_link')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Reward visual */}
          <div className="min-w-0 flex flex-col justify-center gap-3 border-t border-border-hairline pt-6 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center border border-accent/40 bg-accent-soft text-accent">
                  <Gift size={20} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">{t('dash.referral.how_title')}</p>
                  <p className="text-[11px] text-ink-dim">Referrer + referee</p>
                </div>
              </div>
              <p className="tabular inline-flex shrink-0 items-center gap-1.5 text-xl font-semibold text-ink sm:text-2xl">
                <XoinIcon size={20} accent />
                +{stats?.referralBonusXoin ?? 5}
                <span className="text-xs font-medium text-ink-muted">Xoin</span>
              </p>
            </div>
            <ol className="min-w-0 space-y-2.5 text-sm leading-relaxed text-ink-muted">
              {[t('dash.referral.how1'), t('dash.referral.how2'), t('dash.referral.how3', { cost: slotCost })].map((line, i) => (
                <li key={i} className="flex min-w-0 gap-2.5">
                  <span className="tabular flex h-5 w-5 shrink-0 items-center justify-center border border-border-strong text-[10px] font-semibold text-accent">{i + 1}</span>
                  <span className="min-w-0 flex-1 break-words">{line}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {error && <ErrorPanel message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />}

      {loading && !stats ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : stats ? (
        <>
          {/* Complete statistics */}
          <section aria-label={t('dash.referral.stats_title')}>
            <p className="card-eyebrow mb-3">{t('dash.referral.stats_title')}</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <StatCard icon={MousePointerClick} label={t('dash.referral.stats_clicks')} value={formatNumber(stats.totalClicks)} />
              <StatCard icon={UserPlus} label={t('dash.referral.stats_signups')} value={formatNumber(stats.totalReferrals)} />
              <StatCard icon={Check} label={t('dash.referral.stats_valid')} value={formatNumber(stats.validReferrals)} tone="success" />
              <StatCard icon={ShieldAlert} label={t('dash.referral.stats_flagged')} value={formatNumber(stats.flaggedReferrals)} tone={stats.flaggedReferrals > 0 ? 'danger' : 'default'} />
              <StatCard icon={XoinIcon as unknown as typeof Users} label={t('dash.referral.stats_xoin')} value={formatNumber(stats.totalXoinEarned)} tone="accent" />
            </div>
            <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-ink-dim">
              <CircleAlert size={14} className="mt-0.5 shrink-0 text-warning" />
              {t('dash.referral.anti_farming_note')}
            </p>
          </section>

          {/* Ledger + recent clicks */}
          <div className="grid gap-5 lg:grid-cols-[1.5fr_0.85fr]">
            <section className="surface">
              <div className="flex items-center justify-between border-b border-border-hairline p-5">
                <h2 className="display-title text-lg text-ink">{t('dash.referral.ledger_title')}</h2>
                <span className="tabular badge">{stats.totalReferrals}</span>
              </div>
              {stats.referrals.length === 0 ? (
                <div className="p-5">
                  <EmptyState title={t('dash.referral.ledger_empty')} icon={<Users size={20} />} />
                </div>
              ) : (
                <>
                  {/* mobile list */}
                  <ul className="divide-y divide-border-hairline lg:hidden">
                    {stats.referrals.map((r) => (
                      <li key={r.id} className="p-4">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-ink">{r.referredUsername}</p>
                          <span className={`badge ${r.status === 'valid' ? 'badge-success' : r.status === 'flagged' ? 'badge-danger' : 'badge-warning'}`}>
                            {r.status === 'valid' ? t('dash.referral.status_valid') : r.status === 'flagged' ? t('dash.referral.status_flagged') : t('dash.referral.status_pending')}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-ink-dim">{r.referredEmailMasked}</p>
                        <div className="mt-2 flex items-center justify-between text-xs">
                          <span className="tabular inline-flex items-center gap-1 text-ink-muted">
                            <XoinIcon size={13} accent /> {r.xoinAwarded > 0 ? `+${r.xoinAwarded} Xoin` : '0 Xoin'}
                          </span>
                          <span className="tabular text-ink-dim">{formatDate(r.createdAt)}</span>
                        </div>
                        {r.reason && <p className="mt-1.5 text-[11px] text-danger">{r.reason}</p>}
                      </li>
                    ))}
                  </ul>
                  {/* desktop table */}
                  <div className="hidden overflow-x-auto lg:block scroll-thin">
                    <table className="w-full min-w-[560px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-border-hairline text-[10px] uppercase tracking-[0.16em] text-ink-dim">
                          <th className="px-5 py-3 font-semibold">{t('dash.referral.col.user')}</th>
                          <th className="px-4 py-3 font-semibold">{t('dash.referral.col.status')}</th>
                          <th className="px-4 py-3 font-semibold">{t('dash.referral.col.xoin')}</th>
                          <th className="px-4 py-3 font-semibold">{t('dash.referral.col.date')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-hairline">
                        {stats.referrals.map((r) => (
                          <tr key={r.id} className="hover:bg-surface-raised/50">
                            <td className="px-5 py-3">
                              <p className="font-semibold text-ink">{r.referredUsername}</p>
                              <p className="text-[11px] text-ink-dim">{r.referredEmailMasked}</p>
                              {r.reason && <p className="mt-0.5 text-[11px] text-danger">{t('dash.referral.col.reason')}: {r.reason}</p>}
                            </td>
                            <td className="px-4 py-3">
                              <span className={`badge ${r.status === 'valid' ? 'badge-success' : r.status === 'flagged' ? 'badge-danger' : 'badge-warning'}`}>
                                {r.status === 'valid' ? t('dash.referral.status_valid') : r.status === 'flagged' ? t('dash.referral.status_flagged') : t('dash.referral.status_pending')}
                              </span>
                            </td>
                            <td className="tabular px-4 py-3 text-xs text-ink">
                              {r.xoinAwarded > 0 ? (
                                <span className="inline-flex items-center gap-1.5 font-semibold text-success"><XoinIcon size={13} accent /> +{r.xoinAwarded}</span>
                              ) : (
                                <span className="text-ink-dim">0</span>
                              )}
                            </td>
                            <td className="tabular px-4 py-3 text-xs text-ink-muted">
                              {formatDate(r.createdAt)} · {formatTime(r.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>

            <section className="surface">
              <div className="border-b border-border-hairline p-5">
                <h2 className="display-title text-lg text-ink">{t('dash.referral.recent_clicks')}</h2>
              </div>
              {stats.recentClicks.length === 0 ? (
                <div className="p-5">
                  <EmptyState title={t('dash.referral.recent_clicks_empty')} icon={<MousePointerClick size={20} />} />
                </div>
              ) : (
                <ul className="max-h-[420px] divide-y divide-border-hairline overflow-y-auto scroll-thin">
                  {stats.recentClicks.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                      <span className="tabular truncate font-mono text-ink-muted">{c.visitorIp}</span>
                      <span className="tabular shrink-0 text-ink-dim">{formatDate(c.createdAt)} · {formatTime(c.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="border-t border-border-hairline p-4">
                <button type="button" className="btn btn-subtle btn-sm w-full" onClick={() => copy('link', link)}>
                  <Link2 size={14} />
                  {t('dash.referral.copy_link')}
                  <ArrowRight size={14} />
                </button>
              </div>
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default ReferralPage;
