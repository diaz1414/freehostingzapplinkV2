import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  Check,
  Cpu,
  Gift,
  LayoutDashboard,
  Megaphone,
  PlusSquare,
  Server,
  Settings2,
  ShieldCheck,
  Ticket as TicketIcon,
  TriangleAlert,
  Users,
  Wifi,
} from 'lucide-react';
import { PageHeader } from '@/components/DashboardLayout';
import { ErrorPanel, Skeleton, Spinner } from '@/components/PageState';
import { XoinIcon } from '@/components/XoinIcon';
import { useToast } from '@/components/Toast';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { apiFetch, errorMessage } from '@/lib/api';
import { AdminAnnouncements } from './AdminAnnouncements';
import { AdminEggs } from './AdminEggs';
import { AdminSystem } from './AdminSystem';
import { AdminUsers } from './AdminUsers';
import { AdminTickets } from './AdminTickets';
import type { AdminUserRow, Deployment, EggMapping } from '@shared/types';

type TabKey = 'overview' | 'announcements' | 'eggs' | 'system' | 'users' | 'tickets' | 'bebas';

const TABS: { key: TabKey; label: TranslationKey; icon: typeof LayoutDashboard }[] = [
  { key: 'overview', label: 'dash.admin.tab.overview', icon: LayoutDashboard },
  { key: 'announcements', label: 'dash.admin.tab.announcements', icon: Megaphone },
  { key: 'eggs', label: 'dash.admin.tab.eggs', icon: Cpu },
  { key: 'system', label: 'dash.admin.tab.system', icon: Settings2 },
  { key: 'users', label: 'dash.admin.tab.users', icon: Users },
  { key: 'tickets', label: 'dash.admin.tab.tickets', icon: TicketIcon },
  { key: 'bebas', label: 'dash.admin.tab.bebas', icon: PlusSquare },
];

interface AdminOverviewData {
  settings: { pteroConfigured: boolean };
  pteroTest: { ok: boolean; message: string; nodes?: number };
  stats: {
    users: number;
    admins: number;
    banned: number;
    deployments: number;
    ticketsOpen: number;
    ticketsClosed: number;
    referralsValid: number;
    referralsFlagged: number;
    totalXoin: number;
  };
}

function OverviewTab({ onJump }: { onJump: (tab: TabKey) => void }) {
  const { t, formatNumber, lang } = useI18n();
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [health, setHealth] = useState<{ ws?: { users: number; admins: number; sockets: number } } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [ov, hl] = await Promise.all([
        apiFetch<AdminOverviewData>('/api/admin/overview'),
        apiFetch<{ ws: { users: number; admins: number; sockets: number } }>('/api/health').catch(() => null),
      ]);
      setData(ov);
      if (hl) setHealth(hl);
      setError(null);
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  }, [lang]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <ErrorPanel message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />;
  if (!data) {
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
      </div>
    );
  }
  const s = data.stats;

  const cards: { label: string; value: string; icon: typeof Users; tone?: string; tab?: TabKey }[] = [
    { label: t('dash.admin.overview.users'), value: formatNumber(s.users), icon: Users, tab: 'users' },
    { label: t('dash.admin.overview.banned'), value: formatNumber(s.banned), icon: ShieldCheck, tab: 'users' },
    { label: t('dash.admin.overview.deployments'), value: formatNumber(s.deployments), icon: Server },
    { label: t('dash.admin.overview.tickets_open'), value: formatNumber(s.ticketsOpen), icon: TicketIcon, tab: 'tickets' },
    { label: t('dash.admin.overview.referrals_valid'), value: formatNumber(s.referralsValid), icon: Gift, tab: 'users' },
    { label: t('dash.admin.overview.referrals_flagged'), value: formatNumber(s.referralsFlagged), icon: TriangleAlert, tone: s.referralsFlagged > 0 ? 'text-danger' : undefined, tab: 'users' },
    { label: t('dash.admin.overview.total_xoin'), value: formatNumber(s.totalXoin), icon: XoinIcon as unknown as typeof Users, tone: 'text-accent', tab: 'system' },
    { label: t('common.closed_status'), value: formatNumber(s.ticketsClosed), icon: Check, tab: 'tickets' },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c, i) => (
          <button
            key={i}
            type="button"
            onClick={() => c.tab && onJump(c.tab)}
            className={`surface flex flex-col items-start p-4 text-left ${c.tab ? 'transition-colors hover:border-border-strong' : 'cursor-default'}`}
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-dim leading-snug">{c.label}</span>
              <c.icon size={16} className={c.tone || 'text-ink-dim'} />
            </div>
            <span className="tabular mt-3 text-2xl font-semibold tracking-[-0.03em] text-ink">{c.value}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="surface p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">{t('dash.admin.overview.ptero_status')}</h3>
            <span className={`badge ${data.pteroTest.ok ? 'badge-success' : data.settings.pteroConfigured ? 'badge-danger' : 'badge-warning'}`}>
              {data.pteroTest.ok
                ? t('dash.admin.overview.ptero_ok', { nodes: data.pteroTest.nodes ?? 0 })
                : data.settings.pteroConfigured
                  ? t('dash.admin.overview.ptero_fail')
                  : t('dash.admin.overview.ptero_none')}
            </span>
          </div>
          <p className="mt-2 break-words text-xs text-ink-muted">{data.pteroTest.message}</p>
          <button type="button" className="btn btn-subtle btn-sm mt-4" onClick={() => onJump('system')}>
            <Settings2 size={14} /> {t('dash.admin.tab.system')}
          </button>
        </section>

        <section className="surface p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">{t('dash.admin.overview.ws')}</h3>
            <Wifi size={16} className="text-success" />
          </div>
          <p className="tabular mt-2 text-xs text-ink-muted">
            {t('dash.admin.overview.ws_stats', { sockets: health?.ws?.sockets ?? 0, users: health?.ws?.users ?? 0, admins: health?.ws?.admins ?? 0 })}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="btn btn-subtle btn-sm" onClick={() => onJump('tickets')}>
              <TicketIcon size={14} /> {t('dash.admin.tab.tickets')}
            </button>
            <button type="button" className="btn btn-subtle btn-sm" onClick={() => onJump('bebas')}>
              <PlusSquare size={14} /> {t('dash.admin.tab.bebas')}
            </button>
          </div>
        </section>
      </div>

      <p className="flex items-start gap-2 text-[11px] leading-relaxed text-ink-dim">
        <Activity size={13} className="mt-0.5 shrink-0" />
        Paid server expiry uses the configured lifecycle key to suspend, unsuspend, and delete subscription servers. That key must have those Pterodactyl permissions; free server management remains unchanged.
      </p>
    </div>
  );
}

function BebasCreateTab() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [runtimes, setRuntimes] = useState<EggMapping[]>([]);
  const [serverName, setServerName] = useState('');
  const [eggId, setEggId] = useState<number | null>(null);
  const [targetUserId, setTargetUserId] = useState('');
  const [nodeId, setNodeId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ deployment: Deployment } | null>(null);

  const load = useCallback(async () => {
    try {
      const [u, e] = await Promise.all([
        apiFetch<{ users: AdminUserRow[] }>('/api/admin/users'),
        apiFetch<{ mappings: EggMapping[] }>('/api/admin/eggs'),
      ]);
      setUsers(u.users);
      const active = e.mappings.filter((m) => m.isActive);
      setRuntimes(active);
      setEggId((prev) => prev ?? active[0]?.id ?? null);
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  }, [lang]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    if (serverName.trim().length < 3) {
      setError(lang === 'en' ? 'Server name must be at least 3 characters.' : 'Nama server minimal 3 karakter.');
      return;
    }
    if (!eggId) {
      setError(t('dash.create.runtime_empty'));
      return;
    }
    setBusy(true);
    try {
      const body: Record<string, unknown> = { serverName: serverName.trim(), eggMappingId: eggId };
      if (targetUserId) body.userId = Number(targetUserId);
      if (nodeId.trim()) body.nodeId = Number(nodeId);
      const res = await apiFetch<{ deployment: Deployment }>('/api/admin/servers', { method: 'POST', body });
      setResult(res);
      toast.success(t('dash.admin.bebas.success', { name: res.deployment.serverName, node: res.deployment.nodeName, ip: res.deployment.allocationIp, port: res.deployment.allocationPort }));
      setServerName('');
    } catch (err) {
      setError(errorMessage(err, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="display-title text-lg text-ink">{t('dash.admin.bebas.title')}</h2>
        <p className="mt-1 max-w-2xl text-sm text-ink-muted">{t('dash.admin.bebas.desc')}</p>
      </div>

      {result && (
        <div className="border border-success/40 bg-success-soft p-4 text-sm text-ink">
          {t('dash.admin.bebas.success', { name: result.deployment.serverName, node: result.deployment.nodeName, ip: result.deployment.allocationIp, port: result.deployment.allocationPort })}
        </div>
      )}

      <form onSubmit={submit} className="surface grid gap-4 p-5 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="bebas-name">{t('dash.create.server_name')}</label>
          <input id="bebas-name" className="input font-mono" value={serverName} onChange={(e) => setServerName(e.target.value)} placeholder={t('dash.create.server_name_placeholder')} maxLength={48} />
        </div>
        <div>
          <label className="field-label" htmlFor="bebas-egg">{t('dash.create.runtime')}</label>
          <select id="bebas-egg" className="input" value={eggId ?? ''} onChange={(e) => setEggId(Number(e.target.value) || null)}>
            {runtimes.length === 0 && <option value="">{t('dash.create.runtime_empty')}</option>}
            {runtimes.map((r) => (
              <option key={r.id} value={r.id}>{r.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="bebas-target">{t('dash.admin.bebas.target')}</label>
          <select id="bebas-target" className="input" value={targetUserId} onChange={(e) => setTargetUserId(e.target.value)}>
            <option value="">{t('dash.admin.bebas.target_none')}</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.username} (#{u.id})</option>
            ))}
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="bebas-node">{t('dash.admin.bebas.node_optional')}</label>
          <input id="bebas-node" type="number" min={1} className="input tabular" value={nodeId} onChange={(e) => setNodeId(e.target.value)} placeholder={t('dash.admin.bebas.node_auto')} />
        </div>
        {error && <p role="alert" className="border border-danger/35 bg-danger-soft p-3 text-xs text-ink sm:col-span-2">{error}</p>}
        <div className="sm:col-span-2">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? <Spinner size={15} /> : <PlusSquare size={15} />}
            {busy ? t('dash.create.submitting') : t('dash.admin.bebas.submit')}
          </button>
        </div>
      </form>
    </div>
  );
}

export function AdminPage() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const rawTab = params.get('tab') as TabKey | null;
  const tab: TabKey = rawTab && TABS.some((x) => x.key === rawTab) ? rawTab : 'overview';

  const setTab = (next: TabKey) => {
    const p = new URLSearchParams(params);
    if (next === 'overview') p.delete('tab');
    else p.set('tab', next);
    setParams(p, { replace: true });
  };

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={t('dash.nav.admin')} title={t('dash.admin.title')} subtitle={t('dash.admin.subtitle')} />

      {/* Admin tab strip — horizontally scrollable on mobile */}
      <div className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto border-b border-border-hairline px-1 pb-3">
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 border px-3 text-[12px] font-semibold transition-colors ${active ? 'border-accent bg-accent text-obsidian' : 'border-border-hairline bg-surface text-ink-muted hover:border-border-strong hover:text-ink'
                }`}
            >
              <Icon size={14} />
              {t(item.label)}
            </button>
          );
        })}
      </div>

      {tab === 'overview' && <OverviewTab onJump={setTab} />}
      {tab === 'announcements' && <AdminAnnouncements />}
      {tab === 'eggs' && <AdminEggs />}
      {tab === 'system' && <AdminSystem />}
      {tab === 'users' && <AdminUsers />}
      {tab === 'tickets' && <AdminTickets />}
      {tab === 'bebas' && <BebasCreateTab />}
    </div>
  );
}

export default AdminPage;
