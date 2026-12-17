import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  ExternalLink,
  HardDrive,
  KeyRound,
  MemoryStick,
  PlusSquare,
  Search,
  Server,
  TriangleAlert,
} from 'lucide-react';
import { PageHeader } from '@/components/DashboardLayout';
import { ErrorPanel, Spinner } from '@/components/PageState';
import { XoinIcon } from '@/components/XoinIcon';
import { useToast } from '@/components/Toast';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { apiFetch, ApiRequestError, errorMessage } from '@/lib/api';
import { validateServerName } from '@shared/validation';
import type { Deployment, SessionUser } from '@shared/types';

/** Clean runtime descriptor exposed by GET /api/dashboard/eggs (no raw egg/nest IDs). */
export interface RuntimeOption {
  id: number;
  label: string;
  descriptionId: string;
  descriptionEn: string;
  isActive: boolean;
  sortOrder: number;
}

function CopyField({ label, value, mono = true, secret = false, onCopied }: { label: string; value: string; mono?: boolean; secret?: boolean; onCopied: (ok: boolean) => void }) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(!secret);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      onCopied(true);
    } catch {
      onCopied(false);
    }
  };

  return (
    <div>
      <p className="field-label">{label}</p>
      <div className="flex items-center gap-2 border border-border-strong bg-obsidian px-3">
        <span className={`min-w-0 flex-1 truncate py-2.5 text-sm text-ink ${mono ? 'font-mono' : ''}`}>{secret && !visible ? '•'.repeat(Math.min(16, value.length)) : value}</span>
        {secret && (
          <button type="button" className="flex h-9 w-9 shrink-0 items-center justify-center text-ink-dim hover:text-ink" onClick={() => setVisible((v) => !v)} aria-label={visible ? t('common.hide') : t('common.show')}>
            {visible ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
        <button type="button" className="flex h-9 w-9 shrink-0 items-center justify-center text-ink-dim hover:text-accent" onClick={copy} aria-label={t('common.copy')} title={t('common.copy')}>
          <Copy size={15} />
        </button>
      </div>
    </div>
  );
}

export function CreateServerPage() {
  const { user, setUser, settings, refreshUser } = useAuth();
  const { t, lang } = useI18n();
  const toast = useToast();

  const [runtimes, setRuntimes] = useState<RuntimeOption[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [serverName, setServerName] = useState('');
  const [eggId, setEggId] = useState<number | null>(null);
  const [runtimeQuery, setRuntimeQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [result, setResult] = useState<{ deployment: Deployment; user?: SessionUser } | null>(null);

  const loadRuntimes = async () => {
    setLoadError(null);
    try {
      const res = await apiFetch<{ runtimes: RuntimeOption[] }>('/api/dashboard/eggs');
      setRuntimes(res.runtimes);
      setEggId((prev) => {
        if (prev && res.runtimes.some((r) => r.id === prev)) return prev;
        return res.runtimes[0]?.id ?? null;
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        setUser(null);
        return;
      }
      setLoadError(errorMessage(err, lang));
    }
  };

  useEffect(() => {
    void loadRuntimes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!user) return null;
  const isAdmin = user.role === 'admin';
  const available = isAdmin ? 'unlimited' : typeof user.availableSlots === 'number' ? user.availableSlots : 0;
  const slotCost = settings?.slotCostXoin ?? 15;
  const noSlot = !isAdmin && (available as number) < 1;
  const visibleRuntimes = (runtimes || []).filter((runtime) => {
    const description = lang === 'en' ? runtime.descriptionEn || runtime.descriptionId : runtime.descriptionId || runtime.descriptionEn;
    const query = runtimeQuery.trim().toLocaleLowerCase();
    return !query || `${runtime.label} ${description}`.toLocaleLowerCase().includes(query);
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFieldError(null);
    const name = serverName.trim();
    const issue = validateServerName(name);
    if (issue) {
      setFieldError(lang === 'en' ? issue.messageEn : issue.messageId);
      return;
    }
    if (!eggId) {
      setFormError(t('dash.create.runtime_empty'));
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ deployment: Deployment; user?: SessionUser }>('/api/dashboard/servers', {
        method: 'POST',
        body: { serverName: name, eggMappingId: eggId },
      });
      setResult(res);
      if (res.user) setUser(res.user);
      toast.success(t('dash.create.success_title'));
      void refreshUser();
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        setUser(null);
        return;
      }
      // Refresh slot count if the failure was due to a stale slot state
      void refreshUser();
      setFormError(errorMessage(err, lang));
    } finally {
      setBusy(false);
    }
  };

  /* ───────────── Confirmation card after a successful deploy ───────────── */
  if (result) {
    const d = result.deployment;
    const u = result.user || user;
    const panelUrl = settings?.pteroClientUrl || settings?.pteroPanelUrl || '';
    return (
      <div className="space-y-6">
        <PageHeader eyebrow={t('dash.nav.create')} title={t('dash.create.success_title')} subtitle={t('dash.create.success_desc', { name: d.serverName })} />

        <div className="surface relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-[3px] bg-accent" aria-hidden="true" />
          <div className="p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center border border-success/40 bg-success-soft text-success">
                  <Check size={22} strokeWidth={2.6} />
                </span>
                <div>
                  <p className="text-lg font-semibold text-ink">{d.serverName}</p>
                  <p className="mt-0.5 text-xs text-ink-dim">#{d.id} · {d.runtimeLabel}</p>
                </div>
              </div>
              <span className="badge badge-success">{t('common.active')}</span>
            </div>

            <dl className="mt-6 grid grid-cols-2 gap-px bg-border-hairline sm:grid-cols-4">
              <div className="bg-obsidian p-3.5">
                <dt className="text-[10px] uppercase tracking-[0.16em] text-ink-dim">{t('dash.history.col.node')}</dt>
                <dd className="mt-1 truncate text-sm font-semibold text-ink">{d.nodeName}</dd>
              </div>
              <div className="bg-obsidian p-3.5">
                <dt className="text-[10px] uppercase tracking-[0.16em] text-ink-dim">{t('dash.history.col.allocation')}</dt>
                <dd className="tabular mt-1 truncate font-mono text-xs text-ink">{d.allocationIp}:{d.allocationPort}</dd>
              </div>
              <div className="bg-obsidian p-3.5">
                <dt className="text-[10px] uppercase tracking-[0.16em] text-ink-dim">{t('dash.history.res_memory')} / {t('dash.history.res_cpu')}</dt>
                <dd className="tabular mt-1 text-sm font-semibold text-ink">{d.memoryMb} MB · {d.cpuPercent}%</dd>
              </div>
              <div className="bg-obsidian p-3.5">
                <dt className="text-[10px] uppercase tracking-[0.16em] text-ink-dim">{t('dash.history.res_disk')}</dt>
                <dd className="tabular mt-1 text-sm font-semibold text-ink">{d.diskMb} MB</dd>
              </div>
            </dl>

            <div className="mt-7 border border-border-strong bg-surface-raised p-4 sm:p-5">
              <div className="flex items-center gap-2">
                <KeyRound size={16} className="text-accent" />
                <h2 className="text-sm font-semibold text-ink">{t('dash.create.ptero_credentials')}</h2>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <CopyField label={t('dash.create.ptero_username')} value={u.pteroUsername || '—'} onCopied={(ok) => toast[ok ? 'success' : 'error'](ok ? t('common.copied_to_clipboard') : t('common.copy_failed'))} />
                <CopyField label={t('dash.create.ptero_email')} value={u.pteroEmail || '—'} onCopied={(ok) => toast[ok ? 'success' : 'error'](ok ? t('common.copied_to_clipboard') : t('common.copy_failed'))} />
                <div className="sm:col-span-2">
                  <CopyField label={t('dash.create.ptero_password')} value={u.pteroPassword || '—'} secret onCopied={(ok) => toast[ok ? 'success' : 'error'](ok ? t('common.copied_to_clipboard') : t('common.copy_failed'))} />
                </div>
              </div>
              <p className="mt-4 text-xs leading-relaxed text-ink-muted">{t('dash.create.creds_note')}</p>
            </div>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              {panelUrl ? (
                <a href={panelUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary flex-1">
                  <ExternalLink size={15} />
                  {t('dash.create.open_panel')}
                </a>
              ) : (
                <span className="badge w-fit"><TriangleAlert size={12} className="text-warning" /> {t('dash.topbar.panel')}: URL belum diatur admin</span>
              )}
              <button type="button" className="btn btn-ghost" onClick={() => { setResult(null); setServerName(''); setFormError(null); }}>
                <PlusSquare size={15} />
                {t('dash.create.another')}
              </button>
              <Link to="/dashboard" className="btn btn-ghost">
                {t('dash.create.goto_overview')}
                <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ───────────── Form ───────────── */
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('dash.nav.create')}
        title={t('dash.create.title')}
        subtitle={t('dash.create.subtitle')}
        actions={
          <Link to="/dashboard" className="btn btn-ghost btn-sm">
            <ArrowLeft size={14} />
            {t('dash.nav.overview')}
          </Link>
        }
      />

      {/* Slot info banner */}
      <div className={`flex flex-col gap-2 border p-4 sm:flex-row sm:items-center sm:justify-between ${noSlot ? 'border-danger/35 bg-danger-soft' : 'border-border-hairline bg-surface'}`}>
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center border border-border-strong bg-obsidian text-accent">
            <Server size={18} />
          </span>
          <div>
            <p className="text-sm font-semibold text-ink">{t('dash.create.slot_cost')}: {isAdmin ? t('dash.create.slot_admin') : t('dash.create.slot_one')}</p>
            <p className="tabular mt-0.5 text-xs text-ink-muted">
              {isAdmin
                ? t('dash.wallet.slots_unlimited')
                : typeof available === 'number' && available > 0
                  ? `${t('dash.create.slot_available', { count: available })} · ${t('dash.wallet.xoin_balance')}: ${user.xoinBalance} Xoin`
                  : t('dash.create.slot_none')}
            </p>
          </div>
        </div>
        {noSlot ? (
          <Link to="/dashboard" className="btn btn-primary btn-sm w-fit">
            <XoinIcon size={14} accent />
            {t('dash.wallet.buy_slot_short')} ({slotCost} Xoin)
          </Link>
        ) : (
          <span className="badge badge-success w-fit">{isAdmin ? t('common.admin') : t('common.active')}</span>
        )}
      </div>

      {loadError ? (
        <ErrorPanel message={loadError} onRetry={() => void loadRuntimes()} retryLabel={t('common.retry')} />
      ) : (
        <form onSubmit={submit} className="grid gap-5 lg:grid-cols-[1.35fr_0.65fr]" noValidate>
          <div className="space-y-5">
            {/* Server name */}
            <section className="surface p-5 sm:p-6">
              <label htmlFor="server-name" className="field-label">{t('dash.create.server_name')}</label>
              <input
                id="server-name"
                name="serverName"
                type="text"
                className={`input font-mono text-[15px] ${fieldError ? 'input-error' : ''}`}
                placeholder={t('dash.create.server_name_placeholder')}
                value={serverName}
                onChange={(e) => { setServerName(e.target.value); if (fieldError) setFieldError(null); }}
                disabled={busy}
                maxLength={48}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                required
              />
              {fieldError ? <p className="mt-2 text-xs text-danger">{fieldError}</p> : <p className="mt-2 text-xs text-ink-dim">{t('dash.create.server_name_hint')}</p>}
            </section>

            {/* Runtime selection */}
            <section className="surface p-5 sm:p-6">
              <p className="card-eyebrow">{t('dash.create.runtime')}</p>
              <p className="mt-1.5 text-xs text-ink-dim">{t('dash.create.runtime_hint')}</p>

              {runtimes && runtimes.length > 4 && <label className="relative mt-4 block">
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-dim" />
                <input type="search" className="input w-full pl-9" value={runtimeQuery} onChange={(e) => setRuntimeQuery(e.target.value)} placeholder={lang === 'en' ? 'Search runtimes…' : 'Cari runtime…'} aria-label={lang === 'en' ? 'Search runtimes' : 'Cari runtime'} />
              </label>}

              {runtimes === null ? (
                <div className="mt-4 flex items-center gap-2 text-sm text-ink-muted">
                  <Spinner size={15} /> {t('common.loading')}
                </div>
              ) : runtimes.length === 0 ? (
                <div className="mt-4 border border-dashed border-border-strong p-5 text-center text-sm text-ink-muted">
                  {t('dash.create.runtime_empty')}
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {visibleRuntimes.map((rt) => {
                    const active = eggId === rt.id;
                    const desc = lang === 'en' ? rt.descriptionEn || rt.descriptionId : rt.descriptionId || rt.descriptionEn;
                    return (
                      <button
                        key={rt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setEggId(rt.id)}
                        disabled={busy}
                        className={`flex min-h-36 min-w-0 flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors sm:p-5 ${active ? 'border-accent bg-accent-soft shadow-[0_0_0_1px_var(--color-accent)]' : 'border-border-hairline bg-obsidian hover:border-border-strong hover:bg-surface-raised'
                          }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2">
                            <Cpu size={16} className={active ? 'text-accent' : 'text-ink-dim'} />
                            <span className="break-words text-sm font-semibold text-ink sm:text-base">{rt.label}</span>
                          </span>
                          <span className={`flex h-4 w-4 items-center justify-center border ${active ? 'border-accent bg-accent' : 'border-border-strong'}`}>
                            {active && <Check size={12} className="text-obsidian" strokeWidth={3} />}
                          </span>
                        </div>
                        <p className="w-full break-words text-xs leading-relaxed text-ink-muted sm:text-sm">{desc}</p>
                        <span className="mt-auto pt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-dim">{t('dash.create.runtime_managed')}</span>
                      </button>
                    );
                  })}
                  {visibleRuntimes.length === 0 && <p className="rounded-xl border border-dashed border-border-strong p-4 text-sm text-ink-muted sm:col-span-2">{lang === 'en' ? 'No runtimes match your search.' : 'Runtime tidak ditemukan.'}</p>}
                </div>
              )}
            </section>

            {formError && (
              <div role="alert" className="flex items-start gap-2.5 border border-danger/35 bg-danger-soft p-4 text-sm text-ink">
                <TriangleAlert size={17} className="mt-0.5 shrink-0 text-danger" />
                <span className="leading-relaxed">{formError}</span>
              </div>
            )}

            <button type="submit" className="btn btn-primary w-full sm:w-auto sm:min-w-[220px]" disabled={busy || noSlot || runtimes === null || runtimes.length === 0}>
              {busy ? <Spinner size={16} /> : <Server size={16} />}
              {busy ? t('dash.create.submitting') : t('dash.create.submit')}
            </button>
          </div>

          {/* Specs sidebar */}
          <aside className="surface h-fit p-5 sm:p-6">
            <p className="card-eyebrow">{t('dash.create.specs')}</p>
            <ul className="mt-4 space-y-px bg-border-hairline">
              {[
                { icon: MemoryStick, label: t('dash.history.res_memory'), value: `${settings?.defaultMemoryMb ?? 512} MB` },
                { icon: Cpu, label: t('dash.history.res_cpu'), value: `${settings?.defaultCpuPercent ?? 50}%` },
                { icon: HardDrive, label: t('dash.history.res_disk'), value: `${settings?.defaultDiskMb ?? 3072} MB` },
              ].map((row) => (
                <li key={row.label} className="flex items-center justify-between bg-obsidian px-3 py-3">
                  <span className="inline-flex items-center gap-2 text-xs text-ink-muted">
                    <row.icon size={15} className="text-ink-dim" />
                    {row.label}
                  </span>
                  <span className="tabular text-sm font-semibold text-ink">{row.value}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[11px] leading-relaxed text-ink-dim">{t('dash.history.note')}</p>
          </aside>
        </form>
      )}
    </div>
  );
}

export default CreateServerPage;
