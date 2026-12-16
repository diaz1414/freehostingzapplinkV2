import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Search,
  ShieldCheck,
  TriangleAlert,
  UserCog,
} from 'lucide-react';
import { EmptyState, ErrorPanel, Skeleton, Spinner } from '@/components/PageState';
import { XoinIcon } from '@/components/XoinIcon';
import { useToast } from '@/components/Toast';
import { useI18n } from '@/lib/i18n';
import { apiFetch, errorMessage } from '@/lib/api';
import type { AdminUserDetail, AdminUserRow } from '@shared/types';

type Filter = 'all' | 'admin' | 'banned' | 'flagged' | 'unprovisioned';

export function AdminUsers() {
  const { t, formatDate, formatNumber, lang } = useI18n();
  const toast = useToast();
  const [users, setUsers] = useState<AdminUserRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ users: AdminUserRow[] }>('/api/admin/users');
      setUsers(res.users);
      setError(null);
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  }, [lang]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    if (!users) return [];
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (filter === 'admin' && u.role !== 'admin') return false;
      if (filter === 'banned' && !u.isBanned) return false;
      if (filter === 'flagged' && !u.flagReason) return false;
      if (filter === 'unprovisioned' && (u.pteroUserId || u.role === 'admin')) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.pteroUsername || '').toLowerCase().includes(q) ||
        (u.lastIp || '').includes(q)
      );
    });
  }, [users, query, filter]);

  if (selectedId !== null) {
    return <UserDetailPanel userId={selectedId} onBack={() => { setSelectedId(null); void load(); }} />;
  }

  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: t('dash.admin.users.filter.all') },
    { key: 'admin', label: t('dash.admin.users.filter.admin') },
    { key: 'banned', label: t('dash.admin.users.filter.banned') },
    { key: 'flagged', label: t('dash.admin.users.filter.flagged') },
    { key: 'unprovisioned', label: t('dash.admin.users.filter.unprovisioned') },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="display-title text-lg text-ink">{t('dash.admin.users.title')}</h2>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-dim" />
          <input
            className="input pl-9"
            placeholder={t('dash.admin.users.search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button type="button" className="btn btn-ghost btn-sm w-fit" onClick={() => void load()}>
          <RefreshCw size={14} /> {t('common.refresh')}
        </button>
      </div>

      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={`shrink-0 border px-3 py-1.5 text-xs font-semibold transition-colors ${
              filter === f.key ? 'border-accent bg-accent text-obsidian' : 'border-border-hairline bg-surface text-ink-muted hover:text-ink'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error ? (
        <ErrorPanel message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />
      ) : users === null ? (
        <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : filtered.length === 0 ? (
        <EmptyState title={t('dash.admin.users.empty')} icon={<UserCog size={20} />} />
      ) : (
        <div className="surface overflow-x-auto scroll-thin">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead>
              <tr className="border-b border-border-hairline text-[10px] uppercase tracking-[0.16em] text-ink-dim">
                <th className="px-4 py-3 font-semibold">{t('dash.admin.users.col.user')}</th>
                <th className="px-4 py-3 font-semibold">{t('dash.admin.users.col.role')}</th>
                <th className="px-4 py-3 font-semibold">{t('dash.admin.users.col.xoin')}</th>
                <th className="px-4 py-3 font-semibold">{t('dash.admin.users.col.slots')}</th>
                <th className="px-4 py-3 font-semibold">{t('dash.admin.users.col.ptero')}</th>
                <th className="px-4 py-3 font-semibold">{t('dash.admin.users.col.network')}</th>
                <th className="px-4 py-3 font-semibold">{t('dash.admin.users.col.status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {filtered.map((u) => (
                <tr key={u.id} className="cursor-pointer transition-colors hover:bg-surface-raised/60" onClick={() => setSelectedId(u.id)}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-ink">{u.username}</p>
                    <p className="text-[11px] text-ink-dim">{u.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`badge ${u.role === 'admin' ? 'badge-accent' : ''}`}>{u.role === 'admin' ? t('common.admin') : t('common.user')}</span>
                  </td>
                  <td className="tabular px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-ink"><XoinIcon size={13} accent />{formatNumber(u.xoinBalance)}</span>
                  </td>
                  <td className="tabular px-4 py-3 text-ink-muted">{u.role === 'admin' ? '∞' : `${u.usedSlots}/${u.maxSlots}`}</td>
                  <td className="px-4 py-3">
                    <p className="font-mono text-[11px] text-ink">{u.pteroUsername || '—'}</p>
                    <p className="font-mono text-[10px] text-ink-dim">{u.pteroEmail || '—'}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="tabular font-mono text-[11px] text-ink-muted">{u.lastIp || '—'}</p>
                    <p className="tabular font-mono text-[10px] text-ink-dim">{u.deviceFingerprint ? `${u.deviceFingerprint.slice(0, 12)}…` : '—'}</p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {u.isBanned && <span className="badge badge-danger">{t('dash.admin.users.ban')}</span>}
                      {u.flagReason && <span className="badge badge-warning">{t('dash.admin.users.filter.flagged')}</span>}
                      {!u.pteroUserId && u.role !== 'admin' && <span className="badge badge-warning">{t('dash.admin.users.filter.unprovisioned')}</span>}
                      {!u.isBanned && !u.flagReason && (u.pteroUserId || u.role === 'admin') && <span className="badge badge-success">{t('common.active')}</span>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ───────────── Detail / edit panel ───────────── */

function UserDetailPanel({ userId, onBack }: { userId: number; onBack: () => void }) {
  const { t, formatDate, formatTime, lang } = useI18n();
  const toast = useToast();
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reprovisioning, setReprovisioning] = useState(false);
  const [showPteroPass, setShowPteroPass] = useState(false);

  const [xoin, setXoin] = useState('');
  const [slots, setSlots] = useState('');
  const [role, setRole] = useState<'user' | 'admin'>('user');
  const [flagReason, setFlagReason] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<AdminUserDetail>(`/api/admin/users/${userId}`);
      setDetail(res);
      setXoin(String(res.user.xoinBalance));
      setSlots(String(res.user.maxSlots));
      setRole(res.user.role);
      setFlagReason(res.user.flagReason || '');
      setError(null);
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  }, [userId, lang]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveUser = async (patch: Record<string, unknown>, successMsg?: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/admin/users/${userId}`, { method: 'PATCH', body: patch });
      toast.success(successMsg || t('dash.admin.users.saved'));
      await load();
      return true;
    } catch (err) {
      toast.error(errorMessage(err, lang));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const reprovision = async () => {
    setReprovisioning(true);
    try {
      const res = await apiFetch<{ provisioning: { provisioned: boolean; note: string | null } }>(`/api/admin/users/${userId}/reprovision`, { method: 'POST' });
      toast.success(res.provisioning.provisioned ? t('dash.admin.users.reprovisioned') : `${t('dash.admin.users.reprovisioned')} (${res.provisioning.note || 'pending'})`);
      await load();
    } catch (err) {
      toast.error(errorMessage(err, lang));
    } finally {
      setReprovisioning(false);
    }
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t('common.copied_to_clipboard'));
    } catch {
      toast.error(t('common.copy_failed'));
    }
  };

  if (error) return <ErrorPanel message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />;
  if (!detail) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-40" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  const u = detail.user;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          <ArrowLeft size={14} /> {t('common.back')}
        </button>
        <h2 className="display-title text-lg text-ink">{t('dash.admin.users.detail')}: <span className="text-accent">{u.username}</span></h2>
        {u.isBanned ? <span className="badge badge-danger">{t('dash.admin.users.ban')}</span> : <span className="badge badge-success">{t('common.active')}</span>}
        {u.flagReason && <span className="badge badge-warning"><TriangleAlert size={11} /> {u.flagReason}</span>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Profile + network */}
        <section className="surface p-5">
          <p className="card-eyebrow">PROFILE</p>
          <dl className="mt-3 space-y-px bg-border-hairline text-sm">
            {[
              ['ID', `#${u.id}`],
              [t('dash.settings.email'), u.email],
              [t('dash.settings.joined'), formatDate(u.createdAt)],
              ['IP', u.lastIp || '—'],
              ['Device fingerprint', u.deviceFingerprint || '—'],
              ['Deployments', String(u.deploymentsCount)],
              ['Tickets', String(detail.ticketsCount)],
            ].map(([k, v]) => (
              <div key={String(k)} className="flex items-start justify-between gap-4 bg-obsidian px-3 py-2.5">
                <dt className="shrink-0 text-[11px] uppercase tracking-[0.14em] text-ink-dim">{k}</dt>
                <dd className="tabular break-all text-right font-mono text-[11px] text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Pterodactyl creds */}
        <section className="surface p-5">
          <div className="flex items-center justify-between">
            <p className="card-eyebrow">PTERODACTYL</p>
            {u.pteroUserId ? (
              <span className="badge badge-success"><ShieldCheck size={11} /> id {u.pteroUserId}</span>
            ) : (
              <button type="button" className="btn btn-subtle btn-xs" onClick={reprovision} disabled={reprovisioning}>
                {reprovisioning ? <Spinner size={12} /> : <RefreshCw size={12} />} {t('dash.admin.users.reprovision')}
              </button>
            )}
          </div>
          <div className="mt-3 space-y-2.5">
            {[
              [t('dash.create.ptero_username'), u.pteroUsername || '—', false],
              [t('dash.create.ptero_email'), u.pteroEmail || '—', false],
              [t('dash.create.ptero_password'), u.pteroPassword || '—', true],
            ].map(([label, value, secret]) => (
              <div key={String(label)}>
                <p className="text-[10px] uppercase tracking-[0.14em] text-ink-dim">{label}</p>
                <div className="mt-1 flex items-center gap-1.5 border border-border-strong bg-obsidian px-2.5 py-2">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-ink">
                    {secret && !showPteroPass ? '•'.repeat(12) : String(value)}
                  </span>
                  {secret === true && (
                    <button type="button" className="p-1 text-ink-dim hover:text-ink" onClick={() => setShowPteroPass((v) => !v)} aria-label={t('dash.admin.users.show_password')}>
                      {showPteroPass ? <EyeOff size={13} /> : <Eye size={13} />}
                    </button>
                  )}
                  <button type="button" className="p-1 text-ink-dim hover:text-accent" onClick={() => copy(String(value))} aria-label={t('common.copy')}>
                    <Copy size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Edit controls */}
      <section className="surface p-5">
        <p className="card-eyebrow">{t('common.edit')}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="field-label" htmlFor="adm-xoin">{t('dash.admin.users.edit_xoin')}</label>
            <div className="flex gap-2">
              <input id="adm-xoin" type="number" min={0} className="input tabular" value={xoin} onChange={(e) => setXoin(e.target.value)} />
              <button type="button" className="btn btn-subtle btn-icon" onClick={() => void saveUser({ xoinBalance: Number(xoin) })} disabled={busy} aria-label={t('common.save')}>
                <Check size={15} />
              </button>
            </div>
          </div>
          <div>
            <label className="field-label" htmlFor="adm-slots">{t('dash.admin.users.edit_slots')}</label>
            <div className="flex gap-2">
              <input id="adm-slots" type="number" min={1} className="input tabular" value={slots} onChange={(e) => setSlots(e.target.value)} />
              <button type="button" className="btn btn-subtle btn-icon" onClick={() => void saveUser({ maxSlots: Number(slots) })} disabled={busy} aria-label={t('common.save')}>
                <Check size={15} />
              </button>
            </div>
          </div>
          <div>
            <label className="field-label" htmlFor="adm-role">{t('dash.admin.users.edit_role')}</label>
            <div className="flex gap-2">
              <select id="adm-role" className="input" value={role} onChange={(e) => setRole(e.target.value as 'user' | 'admin')}>
                <option value="user">{t('common.user')}</option>
                <option value="admin">{t('common.admin')}</option>
              </select>
              <button type="button" className="btn btn-subtle btn-icon" onClick={() => void saveUser({ role })} disabled={busy} aria-label={t('common.save')}>
                <Check size={15} />
              </button>
            </div>
          </div>
          <div>
            <label className="field-label" htmlFor="adm-flag">{t('dash.admin.users.flag_reason')}</label>
            <div className="flex gap-2">
              <input id="adm-flag" className="input" value={flagReason} onChange={(e) => setFlagReason(e.target.value)} maxLength={300} />
              <button type="button" className="btn btn-subtle btn-icon" onClick={() => void saveUser({ flagReason: flagReason.trim() || null })} disabled={busy} aria-label={t('common.save')}>
                <Check size={15} />
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <button
            type="button"
            className={`btn btn-sm ${u.isBanned ? 'btn-subtle' : 'btn-danger'}`}
            onClick={() => void saveUser({ isBanned: !u.isBanned })}
            disabled={busy}
          >
            <Ban size={14} /> {u.isBanned ? t('dash.admin.users.unban') : t('dash.admin.users.ban')}
          </button>

          <div className="flex min-w-[220px] flex-1 items-end gap-2">
            <div className="flex-1">
              <label className="field-label" htmlFor="adm-pass">{t('dash.admin.users.password_reset')}</label>
              <input id="adm-pass" type="text" className="input" placeholder={t('dash.admin.users.password_new')} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy || newPassword.length < 8}
              onClick={async () => {
                const ok = await saveUser({ password: newPassword });
                if (ok) setNewPassword('');
              }}
            >
              <KeyRound size={14} /> {t('common.save')}
            </button>
          </div>
        </div>
      </section>

      {/* Deployments / referrals / logs */}
      <section className="grid gap-4 lg:grid-cols-3">
        <div className="surface p-4">
          <p className="card-eyebrow mb-3">{t('dash.admin.users.deployments')} ({detail.deployments.length})</p>
          {detail.deployments.length === 0 ? (
            <p className="text-xs text-ink-dim">{t('common.none')}</p>
          ) : (
            <ul className="max-h-56 space-y-2 overflow-y-auto scroll-thin text-xs">
              {detail.deployments.map((d) => (
                <li key={d.id} className="border border-border-hairline bg-obsidian p-2.5">
                  <p className="font-semibold text-ink">{d.serverName} <span className="text-accent">· {d.runtimeLabel}</span></p>
                  <p className="tabular mt-0.5 font-mono text-[10px] text-ink-dim">{d.nodeName} · {d.allocationIp}:{d.allocationPort}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="surface p-4">
          <p className="card-eyebrow mb-3">{t('dash.admin.users.referrals')} ({detail.referrals.length})</p>
          {detail.referrals.length === 0 ? (
            <p className="text-xs text-ink-dim">{t('common.none')}</p>
          ) : (
            <ul className="max-h-56 space-y-2 overflow-y-auto scroll-thin text-xs">
              {detail.referrals.map((r) => (
                <li key={r.id} className="border border-border-hairline bg-obsidian p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{r.referredUsername}</span>
                    <span className={`badge ${r.status === 'valid' ? 'badge-success' : 'badge-danger'}`}>{r.status}</span>
                  </div>
                  <p className="tabular mt-0.5 text-[10px] text-ink-dim">+{r.xoinAwarded} Xoin · {formatDate(r.createdAt)}{r.reason ? ` · ${r.reason}` : ''}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="surface p-4">
          <p className="card-eyebrow mb-3">{t('dash.admin.users.logs')} ({detail.fingerprintLogs.length})</p>
          {detail.fingerprintLogs.length === 0 ? (
            <p className="text-xs text-ink-dim">{t('common.none')}</p>
          ) : (
            <ul className="max-h-56 space-y-2 overflow-y-auto scroll-thin text-xs">
              {detail.fingerprintLogs.map((l) => (
                <li key={l.id} className="border border-border-hairline bg-obsidian p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{l.eventType}</span>
                    <span className={`tabular badge ${l.riskScore >= 60 ? 'badge-danger' : l.riskScore > 0 ? 'badge-warning' : ''}`}>risk {l.riskScore}</span>
                  </div>
                  <p className="tabular mt-0.5 font-mono text-[10px] text-ink-dim">{l.ipAddress} · {formatDate(l.createdAt)} {formatTime(l.createdAt)}</p>
                  {l.notes && <p className="mt-0.5 text-[10px] text-ink-muted">{l.notes}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

export default AdminUsers;
