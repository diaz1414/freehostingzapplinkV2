import { useCallback, useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Megaphone, PlugZap, Save, Server, Unplug } from 'lucide-react';
import { ErrorPanel, Skeleton, Spinner } from '@/components/PageState';
import { useToast } from '@/components/Toast';
import { useI18n } from '@/lib/i18n';
import { apiFetch, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dailyRewardForCycle } from '@shared/constants';

interface AdminSettingsShape {
  pteroPanelUrl: string;
  pteroClientUrl: string;
  pteroConfigured: boolean;
  pteroApiKeySet: boolean;
  pteroApiKeyHint: string;
  pteroClientApiKeySet: boolean;
  defaultMemoryMb: number;
  defaultCpuPercent: number;
  defaultDiskMb: number;
  defaultSwapMb: number;
  defaultIoBlock: number;
  defaultDatabases: number;
  defaultAllocations: number;
  defaultBackups: number;
  slotCostXoin: number;
  streakStepPercent: number;
  streakMaxPercent: number;
  adsterraCode: string;
  adsterraScriptUrl: string;
  adBannerSlotId: string;
  disableAdsForAdmin: boolean;
  adsGloballyDisabled: boolean;
  registrationOpen: boolean;
  commerceEnabled: boolean;
  topupsEnabled: boolean;
  backupsEnabled: boolean;
  topupMinRupiah: number;
  xoinPerTenThousand: number;
  paidPackagesJson: string;
  paidNodeId: number;
  paidLifecycleApiKeySet: boolean;
}

interface NodeInfo {
  nodeId: number;
  nodeName: string;
  free: number;
  total: number;
  maintenance: boolean;
}

function NumberField({ label, id, value, onChange, min, max, suffix }: { label: string; id: string; value: number; onChange: (n: number) => void; min?: number; max?: number; suffix?: string }) {
  return (
    <div>
      <label className="field-label" htmlFor={id}>{label}{suffix ? ` (${suffix})` : ''}</label>
      <input
        id={id}
        type="number"
        className="input tabular"
        min={min}
        max={max}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
      />
    </div>
  );
}

export function AdminSystem() {
  const { t, lang } = useI18n();
  const { refreshSettings } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<AdminSettingsShape | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [clientApiKey, setClientApiKey] = useState('');
  const [paidLifecycleApiKey, setPaidLifecycleApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; nodes?: number } | null>(null);
  const [nodes, setNodes] = useState<NodeInfo[] | null>(null);
  const [loadingNodes, setLoadingNodes] = useState(false);
  const [nodesError, setNodesError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ settings: AdminSettingsShape }>('/api/admin/settings');
      setData(res.settings);
      setError(null);
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  }, [lang]);

  useEffect(() => {
    void load();
  }, [load]);

  const patch = (p: Partial<AdminSettingsShape>) => setData((d) => (d ? { ...d, ...p } : d));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    try {
      const packages = JSON.parse(data.paidPackagesJson);
      if (!Array.isArray(packages) || packages.length !== 4 || packages.some((p) => !p?.name || Number(p.price) < 20000 || !Number(p.memoryMb) || !Number(p.cpuPercent) || !Number(p.diskMb))) throw new Error();
    } catch {
      toast.error(lang === 'en' ? 'Enter valid JSON containing four packages (minimum Rp20,000).' : 'Isi JSON valid berisi empat paket (minimum Rp20.000).');
      return;
    }
    setSaving(true);
    setSaved(false);
    try {
      const body: Record<string, unknown> = {
        pteroPanelUrl: data.pteroPanelUrl,
        pteroClientUrl: data.pteroClientUrl,
        defaultMemoryMb: data.defaultMemoryMb,
        defaultCpuPercent: data.defaultCpuPercent,
        defaultDiskMb: data.defaultDiskMb,
        defaultSwapMb: data.defaultSwapMb,
        defaultIoBlock: data.defaultIoBlock,
        defaultDatabases: data.defaultDatabases,
        defaultAllocations: data.defaultAllocations,
        defaultBackups: data.defaultBackups,
        slotCostXoin: data.slotCostXoin,
        streakStepPercent: data.streakStepPercent,
        streakMaxPercent: data.streakMaxPercent,
        adsterraCode: data.adsterraCode,
        adsterraScriptUrl: data.adsterraScriptUrl,
        adBannerSlotId: data.adBannerSlotId,
        disableAdsForAdmin: data.disableAdsForAdmin,
        adsGloballyDisabled: data.adsGloballyDisabled,
        registrationOpen: data.registrationOpen,
        commerceEnabled: data.commerceEnabled,
        topupsEnabled: data.topupsEnabled,
        backupsEnabled: data.backupsEnabled,
        topupMinRupiah: data.topupMinRupiah,
        xoinPerTenThousand: data.xoinPerTenThousand,
        paidPackagesJson: data.paidPackagesJson,
        paidNodeId: data.paidNodeId,
      };
      if (apiKey.trim()) body.pteroApiKey = apiKey.trim();
      if (clientApiKey.trim()) body.pteroClientApiKey = clientApiKey.trim();
      if (paidLifecycleApiKey.trim()) body.paidLifecycleApiKey = paidLifecycleApiKey.trim();
      await apiFetch('/api/admin/settings', { method: 'PUT', body });
      setApiKey('');
      setClientApiKey('');
      setPaidLifecycleApiKey('');
      setSaved(true);
      toast.success(t('dash.admin.system.saved'));
      await Promise.all([load(), refreshSettings()]);
      window.setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      toast.error(errorMessage(err, lang));
    } finally {
      setSaving(false);
    }
  };

  const testConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string; nodes?: number }>('/api/admin/ptero/test', { method: 'POST' });
      setTestResult(res);
    } catch (err) {
      setTestResult({ ok: false, message: errorMessage(err, lang) });
    } finally {
      setTesting(false);
    }
  };

  const loadNodes = async () => {
    setLoadingNodes(true);
    setNodesError(null);
    try {
      const res = await apiFetch<{ nodes: NodeInfo[] }>('/api/admin/ptero/nodes');
      setNodes(res.nodes);
    } catch (err) {
      setNodesError(errorMessage(err, lang));
      setNodes([]);
    } finally {
      setLoadingNodes(false);
    }
  };

  if (error) return <ErrorPanel message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />;
  if (!data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-56" />
        <Skeleton className="h-56" />
      </div>
    );
  }

  const c0 = dailyRewardForCycle(0, data.streakStepPercent, data.streakMaxPercent);
  const c1 = dailyRewardForCycle(1, data.streakStepPercent, data.streakMaxPercent);
  const c2 = dailyRewardForCycle(2, data.streakStepPercent, data.streakMaxPercent);

  return (
    <form onSubmit={save} className="space-y-5" noValidate>
      <div>
        <h2 className="display-title text-lg text-ink">{t('dash.admin.system.title')}</h2>
      </div>

      {/* Pterodactyl */}
      <section className="surface p-5 sm:p-6">
        <div className="flex items-center gap-2"><Server size={16} className="text-accent" /><h3 className="text-sm font-semibold text-ink">{lang === 'en' ? 'Paid plans, Xoin top ups & backups' : 'Paket berbayar, top up Xoin & backup'}</h3></div>
        <p className="mt-2 text-xs text-ink-dim">{lang === 'en' ? 'These settings prepare the launch catalog. Checkout and backup actions remain unavailable until WijayaPay, paid nodes, and backup storage are connected.' : 'Pengaturan ini menyiapkan katalog. Checkout dan aksi backup tetap belum tersedia sampai WijayaPay, node berbayar, dan storage backup terhubung.'}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="flex items-center justify-between gap-3 text-sm"><span>{lang === 'en' ? 'Enable paid server catalog' : 'Aktifkan katalog server berbayar'}</span><input type="checkbox" checked={data.commerceEnabled} onChange={(e) => patch({ commerceEnabled: e.target.checked })} /></label>
          <label className="flex items-center justify-between gap-3 text-sm"><span>{lang === 'en' ? 'Enable Xoin top ups' : 'Aktifkan top up Xoin'}</span><input type="checkbox" checked={data.topupsEnabled} onChange={(e) => patch({ topupsEnabled: e.target.checked })} /></label>
          <label className="flex items-center justify-between gap-3 text-sm"><span>{lang === 'en' ? 'Enable server backups' : 'Aktifkan backup server'}</span><input type="checkbox" checked={data.backupsEnabled} onChange={(e) => patch({ backupsEnabled: e.target.checked })} /></label>
          <NumberField label={lang === 'en' ? 'Minimum top up' : 'Minimum top up'} id="topup-min" value={data.topupMinRupiah} onChange={(n) => patch({ topupMinRupiah: n })} min={1000} suffix="IDR" />
          <NumberField label={lang === 'en' ? 'Xoin per Rp10,000' : 'Xoin per Rp10.000'} id="topup-rate" value={data.xoinPerTenThousand} onChange={(n) => patch({ xoinPerTenThousand: n })} min={1} suffix="Xoin" />
          <NumberField label={lang === 'en' ? 'Paid Pterodactyl node ID' : 'ID node Pterodactyl berbayar'} id="paid-node" value={data.paidNodeId} onChange={(n) => patch({ paidNodeId: n })} min={0} />
          <div className="sm:col-span-2"><label className="field-label" htmlFor="paid-packages">{lang === 'en' ? 'Four monthly server packages (JSON)' : 'Empat paket server bulanan (JSON)'}</label><textarea id="paid-packages" className="input min-h-40 font-mono text-xs" value={data.paidPackagesJson} onChange={(e) => patch({ paidPackagesJson: e.target.value })} spellCheck={false} /></div>
        </div>
        <p className="mt-3 text-xs text-ink-dim">{lang === 'en' ? 'Suggested launch rate: Rp10,000 = 100 Xoin; paid plans start at Rp20,000/month. Configure plan limits and separate paid Pterodactyl nodes before enabling sales.' : 'Usulan awal: Rp10.000 = 100 Xoin; paket mulai Rp20.000/bulan. Atur spek paket dan node Pterodactyl berbayar sebelum mengaktifkan penjualan.'}</p>
        <p className="mt-2 text-xs text-warning">{lang === 'en' ? 'The Pterodactyl application key must also have server suspend, unsuspend, and delete permissions for the expiry policy to complete.' : 'API key aplikasi Pterodactyl juga harus punya izin suspend, unsuspend, dan hapus server agar kebijakan kedaluwarsa berjalan tuntas.'}</p>
        <div className="mt-4"><label className="field-label" htmlFor="paid-lifecycle-key">{lang === 'en' ? 'Paid server lifecycle API key' : 'API key untuk siklus server berbayar'}</label><input id="paid-lifecycle-key" type="password" className="input" autoComplete="new-password" value={paidLifecycleApiKey} onChange={(e) => setPaidLifecycleApiKey(e.target.value)} placeholder={data.paidLifecycleApiKeySet ? (lang === 'en' ? 'Key saved; leave blank to keep it' : 'Key tersimpan; kosongkan untuk tetap memakai') : (lang === 'en' ? 'Optional key with suspend/delete permissions' : 'Opsional, key dengan izin suspend/hapus')} /><p className="mt-1 text-[11px] text-ink-dim">{lang === 'en' ? 'Uses the current Pterodactyl panel URL. A separate key can grant lifecycle permissions without changing the free hosting key.' : 'Memakai URL panel Pterodactyl yang sama. Key terpisah bisa memberi izin siklus server tanpa mengubah key hosting gratis.'}</p></div>
      </section>

      {/* Pterodactyl */}
      <section className="surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Server size={16} className="text-accent" />
            <h3 className="text-sm font-semibold text-ink">{t('dash.admin.system.ptero_section')}</h3>
          </div>
          <span className={`badge ${data.pteroConfigured ? 'badge-success' : 'badge-warning'}`}>
            {data.pteroConfigured ? <Check size={12} /> : <Unplug size={12} />}
            {data.pteroConfigured ? (lang === 'en' ? 'Configured' : 'Terkonfigurasi') : (lang === 'en' ? 'Not configured' : 'Belum dikonfigurasi')}
          </span>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="field-label" htmlFor="ptero-panel">{t('dash.admin.system.panel_url')}</label>
            <input id="ptero-panel" className="input font-mono text-xs" placeholder="https://panel.example.com" value={data.pteroPanelUrl} onChange={(e) => patch({ pteroPanelUrl: e.target.value })} />
          </div>
          <div>
            <label className="field-label" htmlFor="ptero-client">{t('dash.admin.system.client_url')}</label>
            <input id="ptero-client" className="input font-mono text-xs" placeholder="https://panel.example.com" value={data.pteroClientUrl} onChange={(e) => patch({ pteroClientUrl: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <label className="field-label" htmlFor="ptero-key">{t('dash.admin.system.api_key')}</label>
            <div className="flex items-stretch gap-2">
              <input
                id="ptero-key"
                type={showKey ? 'text' : 'password'}
                className="input min-w-0 flex-1 font-mono text-xs"
                placeholder={t('dash.admin.system.api_key_placeholder')}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setShowKey((v) => !v)} aria-label={showKey ? t('common.hide') : t('common.show')}>
                {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-ink-dim">
              {data.pteroApiKeySet ? t('dash.admin.system.api_key_set', { hint: data.pteroApiKeyHint }) : t('dash.admin.system.api_key_empty')}
            </p>
          </div>
          <div className="sm:col-span-2">
            <label className="field-label" htmlFor="ptero-client-key">{lang === 'en' ? 'Owner / root admin Client API key (PTLC)' : 'Client API key akun owner / root admin (PTLC)'}</label>
            <input id="ptero-client-key" type="password" className="input font-mono text-xs" autoComplete="new-password" spellCheck={false} value={clientApiKey} onChange={(e) => setClientApiKey(e.target.value)} placeholder={data.pteroClientApiKeySet ? (lang === 'en' ? 'Key saved — leave blank to keep it' : 'Key tersimpan — kosongkan untuk tetap memakai') : 'ptlc_…'} />
            <p className="mt-1.5 text-[11px] leading-relaxed text-ink-dim">{lang === 'en' ? 'Used for start, stop, and reinstall controls on every Zapplink server. The key is checked as a root admin and encrypted at rest.' : 'Dipakai untuk start, stop, dan reinstall semua server Zapplink. Key diverifikasi sebagai root admin dan dienkripsi saat disimpan.'} {data.pteroClientUrl && <a className="text-accent underline" href={`${data.pteroClientUrl.replace(/\/+$/, '')}/account/api`} target="_blank" rel="noopener noreferrer">{lang === 'en' ? 'Open Pterodactyl API credentials' : 'Buka API Credentials Pterodactyl'}</a>}</p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-subtle btn-sm" onClick={testConnection} disabled={testing}>
            {testing ? <Spinner size={14} /> : <PlugZap size={14} />}
            {t('dash.admin.system.test')}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={loadNodes} disabled={loadingNodes}>
            {loadingNodes ? <Spinner size={14} /> : <Server size={14} />}
            {t('dash.admin.system.load_nodes')}
          </button>
        </div>
        {testResult && (
          <p role="status" className={`mt-3 border p-3 text-xs ${testResult.ok ? 'border-success/35 bg-success-soft text-ink' : 'border-danger/35 bg-danger-soft text-ink'}`}>
            {testResult.ok ? t('dash.admin.system.test_ok', { nodes: testResult.nodes ?? 0 }) : t('dash.admin.system.test_fail', { message: testResult.message })}
          </p>
        )}
        {nodesError && <p className="mt-3 border border-danger/35 bg-danger-soft p-3 text-xs text-ink">{nodesError}</p>}
        {nodes && nodes.length > 0 && (
          <div className="mt-4">
            <p className="card-eyebrow mb-2">{t('dash.admin.system.nodes_title')}</p>
            <ul className="grid gap-px bg-border-hairline sm:grid-cols-2 lg:grid-cols-3">
              {nodes.map((n) => (
                <li key={n.nodeId} className="bg-obsidian p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-ink">{n.nodeName}</span>
                    <span className="badge">#{n.nodeId}</span>
                  </div>
                  <p className="tabular mt-1.5 text-xs text-ink-muted">{t('dash.admin.system.node_free', { free: n.free, total: n.total })}</p>
                  {n.maintenance && <p className="mt-1 text-[11px] text-warning">{t('dash.admin.system.node_maint')}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Limits */}
      <section className="surface p-5 sm:p-6">
        <h3 className="text-sm font-semibold text-ink">{t('dash.admin.system.limits_section')}</h3>
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <NumberField label={t('dash.admin.system.memory')} id="lim-memory" value={data.defaultMemoryMb} onChange={(n) => patch({ defaultMemoryMb: n })} min={64} />
          <NumberField label={t('dash.admin.system.cpu')} id="lim-cpu" value={data.defaultCpuPercent} onChange={(n) => patch({ defaultCpuPercent: n })} min={10} max={1600} />
          <NumberField label={t('dash.admin.system.disk')} id="lim-disk" value={data.defaultDiskMb} onChange={(n) => patch({ defaultDiskMb: n })} min={64} />
          <NumberField label={t('dash.admin.system.swap')} id="lim-swap" value={data.defaultSwapMb} onChange={(n) => patch({ defaultSwapMb: n })} min={0} />
          <NumberField label={t('dash.admin.system.io')} id="lim-io" value={data.defaultIoBlock} onChange={(n) => patch({ defaultIoBlock: n })} min={10} max={1000} />
          <NumberField label={t('dash.admin.system.databases')} id="lim-db" value={data.defaultDatabases} onChange={(n) => patch({ defaultDatabases: n })} min={0} />
          <NumberField label={t('dash.admin.system.allocations')} id="lim-alloc" value={data.defaultAllocations} onChange={(n) => patch({ defaultAllocations: n })} min={0} />
          <NumberField label={t('dash.admin.system.backups')} id="lim-backups" value={data.defaultBackups} onChange={(n) => patch({ defaultBackups: n })} min={0} />
        </div>
      </section>

      {/* Xoin + streak */}
      <section className="surface p-5 sm:p-6">
        <h3 className="text-sm font-semibold text-ink">{t('dash.admin.system.xoin_section')}</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <NumberField label={t('dash.admin.system.slot_cost')} id="eco-slot" value={data.slotCostXoin} onChange={(n) => patch({ slotCostXoin: n })} min={1} />
          <NumberField label={t('dash.admin.system.streak_step')} id="eco-step" value={data.streakStepPercent} onChange={(n) => patch({ streakStepPercent: n })} min={0} max={200} />
          <NumberField label={t('dash.admin.system.streak_max')} id="eco-max" value={data.streakMaxPercent} onChange={(n) => patch({ streakMaxPercent: n })} min={100} max={10000} />
        </div>
        <p className="mt-3 border border-border-hairline bg-obsidian p-3 text-xs leading-relaxed text-ink-muted">
          {t('dash.admin.system.streak_preview', { c0, c1, c2 })}
        </p>
      </section>

      {/* Ads */}
      <section className="surface p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Megaphone size={16} className="text-accent" />
          <h3 className="text-sm font-semibold text-ink">{t('dash.admin.system.ads_section')}</h3>
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="lg:col-span-2">
            <label className="field-label" htmlFor="ads-code">{t('dash.admin.system.ad_code')}</label>
            <textarea
              id="ads-code"
              className="input min-h-[140px] font-mono text-xs"
              placeholder={t('dash.admin.system.ad_code_placeholder')}
              value={data.adsterraCode}
              onChange={(e) => patch({ adsterraCode: e.target.value })}
              spellCheck={false}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="ads-script">{t('dash.admin.system.ad_script')}</label>
            <input id="ads-script" className="input font-mono text-xs" placeholder="https://..." value={data.adsterraScriptUrl} onChange={(e) => patch({ adsterraScriptUrl: e.target.value })} />
          </div>
          <div>
            <label className="field-label" htmlFor="ads-slot">{t('dash.admin.system.ad_slot')}</label>
            <input id="ads-slot" className="input font-mono text-xs" value={data.adBannerSlotId} onChange={(e) => patch({ adBannerSlotId: e.target.value })} maxLength={40} />
          </div>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 border border-border-strong bg-obsidian px-3.5 text-sm text-ink">
            <span>{t('dash.admin.system.ad_disable_admin')}</span>
            <input type="checkbox" className="h-4 w-4 accent-[#F97316]" checked={data.disableAdsForAdmin} onChange={(e) => patch({ disableAdsForAdmin: e.target.checked })} />
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 border border-border-strong bg-obsidian px-3.5 text-sm text-ink">
            <span>{t('dash.admin.system.ad_global_disable')}</span>
            <input type="checkbox" className="h-4 w-4 accent-[#F97316]" checked={data.adsGloballyDisabled} onChange={(e) => patch({ adsGloballyDisabled: e.target.checked })} />
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 border border-border-strong bg-obsidian px-3.5 text-sm text-ink sm:col-span-2">
            <span>{t('dash.admin.system.reg_open')}</span>
            <input type="checkbox" className="h-4 w-4 accent-[#F97316]" checked={data.registrationOpen} onChange={(e) => patch({ registrationOpen: e.target.checked })} />
          </label>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-ink-dim">{t('dash.admin.system.ad_hint')}</p>
      </section>

      <div className="sticky bottom-3 z-10 flex items-center justify-end gap-2">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? <Spinner size={15} /> : saved ? <Check size={15} /> : <Save size={15} />}
          {saving ? t('common.saving') : t('dash.admin.system.save')}
        </button>
      </div>
    </form>
  );
}

export default AdminSystem;
