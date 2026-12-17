import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Check, Copy, Cpu, ExternalLink, HardDrive, Network, Play, RotateCw, Save, Server, Settings2, SlidersHorizontal, Square, Trash2 } from 'lucide-react';
import { Spinner, ErrorPanel } from '@/components/PageState';
import { useToast } from '@/components/Toast';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { apiFetch, errorMessage } from '@/lib/api';

interface ServerDetail {
  id: number; identifier: string | null; pteroEggId: number; runtimeMappingId: number | null; serverName: string; runtimeLabel: string; nodeName: string; allocationIp: string; allocationPort: number;
  memoryMb: number; cpuPercent: number; diskMb: number; createdAt: string; notes: string; extraAllocationIp: string | null;
  extraAllocationPort: number | null; hasExtraPort: boolean; paidStatus: string | null; expiresAt: string | null;
  monthlyXoin: number | null; status: string; resources: Record<string, unknown>;
}
interface RuntimeChoice { id: number; label: string; descriptionId: string; descriptionEn: string; }
type Tab = 'overview' | 'resources' | 'network' | 'settings';

export function ServerDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { settings } = useAuth();
  const { lang } = useI18n();
  const toast = useToast();
  const [server, setServer] = useState<ServerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState('');
  const [tab, setTab] = useState<Tab>('overview');
  const [copied, setCopied] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'delete' | 'reinstall' | 'runtime' | null>(null);
  const [runtimes, setRuntimes] = useState<RuntimeChoice[]>([]);
  const [runtimeId, setRuntimeId] = useState('');
  const en = lang === 'en';

  const load = useCallback(async () => {
    try {
      const result = await apiFetch<{ server: ServerDetail }>(`/api/dashboard/servers/${id}/details`);
      setServer(result.server); setName(result.server.serverName); setNotes(result.server.notes || ''); setRuntimeId(result.server.runtimeMappingId ? String(result.server.runtimeMappingId) : ''); setError('');
    } catch (err) { setError(errorMessage(err, lang)); }
    finally { setLoading(false); }
  }, [id, lang]);
  useEffect(() => {
    void load();
    let active = true;
    const refresh = window.setInterval(async () => {
      try {
        const result = await apiFetch<{ server: ServerDetail }>(`/api/dashboard/servers/${id}/details`);
        if (active) setServer((current) => current ? { ...result.server, serverName: current.serverName, notes: current.notes } : result.server);
      } catch { /* Keep the last known status during brief panel/API interruptions. */ }
    }, 5000);
    return () => { active = false; window.clearInterval(refresh); };
  }, [load]);

  useEffect(() => {
    let active = true;
    apiFetch<{ runtimes: RuntimeChoice[] }>('/api/dashboard/eggs').then((result) => { if (active) setRuntimes(result.runtimes); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const action = async (kind: 'start' | 'stop' | 'restart' | 'reinstall' | 'delete' | 'save' | 'port' | 'runtime') => {
    const requiredConfirm = kind === 'runtime' ? 'runtime' : kind === 'delete' || kind === 'reinstall' ? kind : null;
    if (requiredConfirm && confirmAction !== requiredConfirm) { setConfirmAction(requiredConfirm); return; }
    if (requiredConfirm) setConfirmAction(null);
    setBusy(kind);
    try {
      if (kind === 'save') {
        setServer((current) => current ? { ...current, serverName: name, notes } : current);
        await apiFetch(`/api/dashboard/servers/${id}/details`, { method: 'PATCH', body: { serverName: name, notes } });
        toast.success(en ? 'Server details saved.' : 'Detail server tersimpan.'); await load();
      } else if (kind === 'port') {
        const result = await apiFetch<{ ip: string; port: number }>(`/api/dashboard/servers/${id}/extra-port`, { method: 'POST' });
        toast.success(`${en ? 'Extra port added' : 'Port ekstra ditambahkan'}: ${result.ip}:${result.port}`); await load();
      } else if (kind === 'runtime') {
        const result = await apiFetch<{ runtimeLabel: string }>(`/api/dashboard/servers/${id}/runtime`, { method: 'POST', body: { eggMappingId: Number(runtimeId) } });
        setServer((current) => current ? { ...current, runtimeLabel: result.runtimeLabel, status: 'installing' } : current);
        toast.success(en ? `Runtime changed to ${result.runtimeLabel}; reinstall started.` : `Runtime diganti ke ${result.runtimeLabel}; install ulang dimulai.`);
        await load();
      } else {
        await apiFetch(`/api/dashboard/servers/${id}/actions`, { method: 'POST', body: { action: kind, signal: kind } });
        if (kind === 'delete') { toast.success(en ? 'Server deleted.' : 'Server dihapus.'); navigate('/dashboard', { replace: true }); }
        else { toast.success(en ? `Server ${kind} request sent.` : `Permintaan ${kind} server dikirim.`); if (kind === 'reinstall') await load(); }
      }
    } catch (err) { if (kind === 'save') await load(); toast.error(errorMessage(err, lang)); }
    finally { setBusy(''); }
  };

  if (loading) return <div className="flex min-h-48 items-center justify-center"><Spinner /></div>;
  if (error || !server) return <div className="space-y-4"><Link to="/dashboard" className="btn btn-ghost btn-sm w-fit"><ArrowLeft size={14}/>{en ? 'My servers' : 'Server saya'}</Link><ErrorPanel message={error || (en ? 'Server not found.' : 'Server tidak ditemukan.')} /></div>;
  const live = (server.resources.resources && typeof server.resources.resources === 'object' ? server.resources.resources : server.resources) as Record<string, unknown>;
  const num = (key: string) => typeof live[key] === 'number' ? live[key] as number : null;
  const bytes = (n: number | null) => n === null ? '—' : n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : `${Math.round(n / 1024 ** 2)} MB`;
  const usagePercent = (value: number | null, limit: number) => value === null || limit <= 0 ? 0 : Math.min(100, value / limit * 100);
  const panelUrl = settings?.pteroClientUrl || settings?.pteroPanelUrl;
  const statusLabel: Record<string, string> = en
    ? { running: 'Online', offline: 'Stopped', installing: 'Installing', starting: 'Starting', stopping: 'Stopping', restarting: 'Restarting', restoring_backup: 'Restoring backup' }
    : { running: 'Daring', offline: 'Berhenti', installing: 'Menginstal', starting: 'Memulai', stopping: 'Menghentikan', restarting: 'Memulai ulang', restoring_backup: 'Memulihkan backup' };
  const isBusyStatus = ['installing', 'starting', 'stopping', 'restarting', 'restoring_backup'].includes(server.status);
  const address = `${server.allocationIp}:${server.allocationPort}`;
  const tabs: { id: Tab; label: string; icon: typeof Server }[] = [
    { id: 'overview', label: en ? 'Overview' : 'Ringkasan', icon: Server },
    { id: 'resources', label: en ? 'Resources' : 'Sumber daya', icon: SlidersHorizontal },
    { id: 'network', label: en ? 'Network' : 'Jaringan', icon: Network },
    { id: 'settings', label: en ? 'Settings' : 'Pengaturan', icon: Settings2 },
  ];
  const copyAddress = async () => {
    try { await navigator.clipboard.writeText(address); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    catch { toast.error(en ? 'Could not copy address.' : 'Alamat gagal disalin.'); }
  };
  const Metric = ({ label, value, limit, icon: Icon }: { label: string; value: number | null; limit: number; icon: typeof Cpu }) => {
    const pct = usagePercent(value, limit);
    return <div className="surface flex min-w-0 items-center gap-4 p-4 sm:p-5"><div className="relative grid h-[68px] w-[68px] shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(#f97316 ${pct}%, #242126 ${pct}% 100%)` }}><div className="grid h-[52px] w-[52px] place-items-center rounded-full bg-surface text-xs font-bold">{value === null ? '—' : `${Math.round(pct)}%`}</div></div><div className="min-w-0"><p className="flex items-center gap-2 text-xs text-ink-muted"><Icon size={14} className="text-accent"/>{label}</p><p className="mt-1 truncate text-lg font-semibold">{value === null ? '—' : label === 'CPU' ? `${value.toFixed(1)}%` : bytes(value)}<span className="ml-1 text-xs font-normal text-ink-dim">/ {label === 'CPU' ? `${limit}%` : bytes(limit)}</span></p></div></div>;
  };

  return <div className="mx-auto max-w-[1180px] space-y-5 sm:space-y-6">
    <Link to="/dashboard" className="inline-flex items-center gap-2 text-sm text-ink-dim hover:text-ink"><ArrowLeft size={15}/>{en ? 'My servers' : 'Server saya'}</Link>
    <section className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
      <div className="flex min-w-0 items-center gap-3"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-accent/30 bg-accent/10 text-accent"><Server size={20}/></span><div className="min-w-0"><h1 className="truncate text-2xl font-bold sm:text-3xl">{server.serverName}</h1><p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-muted"><span className={`h-2 w-2 rounded-full ${server.status === 'running' ? 'bg-emerald-400' : isBusyStatus ? 'animate-pulse bg-warning' : 'bg-ink-dim'}`}/><span className={server.status === 'running' ? 'text-emerald-400' : isBusyStatus ? 'text-warning' : ''}>{statusLabel[server.status] || server.status}</span><span>· {server.runtimeLabel}</span><span>· {server.identifier?.slice(0, 8) || `#${server.id}`}</span><span className="text-[10px] text-ink-dim">{en ? 'LIVE' : 'LANGSUNG'}</span></p></div></div>
      <div className="flex min-w-0 flex-wrap items-center gap-1 rounded-xl border border-border-hairline bg-surface p-1">
        <button className="btn btn-ghost btn-sm" disabled={!settings?.pteroClientApiKeySet || !!busy} onClick={() => void action('start')}><Play size={14}/>{en ? 'Start' : 'Mulai'}</button>
        <button className="btn btn-ghost btn-sm" disabled={!settings?.pteroClientApiKeySet || !!busy} onClick={() => void action('restart')}><RotateCw size={14}/>{en ? 'Restart' : 'Mulai ulang'}</button>
        <button className="btn btn-ghost btn-sm" disabled={!settings?.pteroClientApiKeySet || !!busy} onClick={() => void action('stop')}><Square size={14}/>{en ? 'Stop' : 'Hentikan'}</button>
        {panelUrl && <a className="btn btn-primary btn-sm ml-auto" href={`${panelUrl.replace(/\/$/, '')}/server/${server.identifier || ''}`} target="_blank" rel="noreferrer">{en ? 'Panel' : 'Panel game'}<ExternalLink size={13}/></a>}
      </div>
      {!settings?.pteroClientApiKeySet && <p className="-mt-3 text-xs text-warning">{en ? 'Owner Client API key is not configured.' : 'Client API key owner belum diatur admin.'}</p>}
    </section>
    <nav className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border-hairline bg-surface p-1" aria-label={en ? 'Server sections' : 'Bagian server'}>{tabs.map(({ id: key, label, icon: Icon }) => <button key={key} onClick={() => setTab(key)} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-sm ${tab === key ? 'bg-surface-raised text-ink' : 'text-ink-muted hover:text-ink'}`}><Icon size={15}/>{label}</button>)}</nav>

    {tab === 'overview' && <div className="space-y-5">
      <div className="grid gap-3 lg:grid-cols-3"><Metric label="CPU" value={num('cpu_absolute')} limit={server.cpuPercent} icon={Cpu}/><Metric label={en ? 'Memory' : 'Memori'} value={num('memory_bytes')} limit={server.memoryMb * 1024 ** 2} icon={SlidersHorizontal}/><Metric label={en ? 'Disk' : 'Disk'} value={num('disk_bytes')} limit={server.diskMb * 1024 ** 2} icon={HardDrive}/></div>
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="surface"><div className="border-b border-border-hairline px-4 py-4 sm:px-5"><h2 className="font-semibold">{en ? 'Connect' : 'Hubungkan'}</h2><p className="mt-1 text-xs text-ink-dim">{en ? 'Use this address to connect to your server' : 'Gunakan alamat ini untuk terhubung ke server'}</p></div><button onClick={() => void copyAddress()} className="m-4 flex w-[calc(100%-2rem)] items-center gap-3 rounded-xl border border-border-hairline bg-obsidian p-4 text-left hover:border-accent/50 sm:m-5 sm:w-[calc(100%-2.5rem)]"><Network size={17} className="shrink-0 text-accent"/><span className="min-w-0 flex-1 break-all font-mono text-sm font-semibold">{address}</span>{copied ? <Check size={16} className="shrink-0 text-emerald-400"/> : <Copy size={16} className="shrink-0 text-ink-dim"/>}</button><dl className="space-y-3 px-4 pb-5 text-sm sm:px-5"><div className="flex justify-between gap-3"><dt className="text-ink-dim">{en ? 'Extra port' : 'Port ekstra'}</dt><dd>{server.hasExtraPort ? '1' : '0'}</dd></div></dl></section>
        <section className="surface"><h2 className="border-b border-border-hairline px-4 py-4 font-semibold sm:px-5">{en ? 'Details' : 'Detail server'}</h2><dl className="space-y-4 p-4 text-sm sm:p-5">{[[en ? 'Software' : 'Perangkat lunak', server.runtimeLabel], ['Node', server.nodeName], [en ? 'Identifier' : 'Pengenal', server.identifier || `#${server.id}`], [en ? 'Created' : 'Dibuat', new Date(server.createdAt).toLocaleDateString(en ? 'en-US' : 'id-ID', { day: 'numeric', month: 'short', year: 'numeric' })], [en ? 'Plan' : 'Paket', `${server.cpuPercent}% · ${bytes(server.memoryMb * 1024 ** 2)} · ${bytes(server.diskMb * 1024 ** 2)}`], ...(server.expiresAt ? [[en ? 'Expires' : 'Berakhir', new Date(server.expiresAt).toLocaleDateString(en ? 'en-US' : 'id-ID')]] : [])].map(([label, value]) => <div key={label} className="flex items-start justify-between gap-4"><dt className="text-ink-dim">{label}</dt><dd className="max-w-[65%] break-all text-right font-medium">{value}</dd></div>)}</dl></section>
      </div>
    </div>}

    {tab === 'resources' && <div className="space-y-4"><div className="grid gap-3 lg:grid-cols-3"><Metric label="CPU" value={num('cpu_absolute')} limit={server.cpuPercent} icon={Cpu}/><Metric label={en ? 'Memory' : 'Memori'} value={num('memory_bytes')} limit={server.memoryMb * 1024 ** 2} icon={SlidersHorizontal}/><Metric label="Disk" value={num('disk_bytes')} limit={server.diskMb * 1024 ** 2} icon={HardDrive}/></div><p className="text-xs text-ink-dim">{en ? 'Live values are provided by Pterodactyl; unavailable values show as —.' : 'Data langsung diambil dari Pterodactyl; nilai yang tidak tersedia ditampilkan sebagai —.'}</p></div>}

    {tab === 'network' && <section className="surface"><h2 className="border-b border-border-hairline px-4 py-4 font-semibold sm:px-5">{en ? 'Allocations' : 'Alamat & port'}</h2><div className="space-y-3 p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-hairline bg-obsidian p-4"><div><p className="text-xs text-ink-dim">{en ? 'Primary allocation' : 'Port utama'}</p><p className="mt-1 break-all font-mono font-semibold">{address}</p></div><button onClick={() => void copyAddress()} className="btn btn-ghost btn-sm">{copied ? <Check size={14}/> : <Copy size={14}/>} {en ? 'Copy' : 'Salin'}</button></div>{server.hasExtraPort ? <div className="rounded-xl border border-border-hairline bg-obsidian p-4"><p className="text-xs text-ink-dim">{en ? 'Extra allocation' : 'Port ekstra'}</p><p className="mt-1 break-all font-mono font-semibold">{server.extraAllocationIp}:{server.extraAllocationPort}</p></div> : <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border-strong p-4"><div><p className="font-medium">{en ? 'No extra port assigned' : 'Belum ada port ekstra'}</p><p className="mt-1 text-xs text-ink-dim">{en ? 'One additional available port can be attached on this node.' : 'Satu port kosong dari node ini dapat ditambahkan.'}</p></div><button className="btn btn-subtle btn-sm" disabled={!!busy} onClick={() => void action('port')}><Network size={14}/>{busy === 'port' ? (en ? 'Adding…' : 'Menambahkan…') : (en ? 'Add port' : 'Tambah port')}</button></div>}</div></section>}

    {tab === 'settings' && <div className="space-y-4">
      <section className="surface p-4 sm:p-5"><h2 className="font-semibold">{en ? 'Server settings' : 'Pengaturan server'}</h2>
        <label className="mt-4 block text-xs text-ink-dim">{en ? 'Server name' : 'Nama server'}<input className="input mt-1 w-full" maxLength={48} value={name} onChange={(e) => setName(e.target.value)}/></label>
        <label className="mt-3 block text-xs text-ink-dim">{en ? 'Notes' : 'Catatan'}<textarea className="input mt-1 min-h-24 w-full resize-y" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={en ? 'Private notes about this server' : 'Catatan pribadi tentang server ini'}/></label>
        <button className="btn btn-primary btn-sm mt-3" disabled={!!busy} onClick={() => void action('save')}><Save size={14}/>{busy === 'save' ? (en ? 'Saving…' : 'Menyimpan…') : (en ? 'Save changes' : 'Simpan perubahan')}</button>
      </section>
      <section className="surface p-4 sm:p-5"><h2 className="font-semibold">{en ? 'Change runtime' : 'Ganti runtime'}</h2><p className="mt-1 text-xs leading-relaxed text-ink-dim">{en ? 'Changing runtime will reinstall this server and may permanently remove its files.' : 'Mengganti runtime akan meng-install ulang server dan dapat menghapus file secara permanen.'}</p>
        <label className="mt-4 block text-xs text-ink-dim">{en ? 'Available runtime' : 'Runtime tersedia'}<select className="input mt-1 w-full" value={runtimeId} onChange={(e) => setRuntimeId(e.target.value)}><option value="" disabled>{en ? 'Choose a runtime' : 'Pilih runtime'}</option>{runtimes.map((runtime) => <option key={runtime.id} value={runtime.id}>{runtime.label}</option>)}</select></label>
        <button className="btn btn-subtle btn-sm mt-3 w-full sm:w-auto" disabled={!runtimeId || !runtimes.length || !!busy || Number(runtimeId) === server.runtimeMappingId} onClick={() => void action('runtime')}><RotateCw size={14}/>{en ? 'Change runtime and reinstall' : 'Ganti runtime dan install ulang'}</button>
      </section>
      <section className="surface flex flex-wrap items-center justify-between gap-3 border border-border-hairline p-4 sm:p-5"><div><h2 className="font-semibold">{en ? 'Reinstall server' : 'Install ulang server'}</h2><p className="mt-1 text-xs text-ink-dim">{en ? 'Server files may be replaced.' : 'File server dapat terganti.'}</p></div><button className="btn btn-subtle btn-sm" disabled={!settings?.pteroClientApiKeySet || !!busy} onClick={() => void action('reinstall')}><RotateCw size={14}/>{en ? 'Reinstall' : 'Install ulang'}</button></section>
      <section className="surface flex flex-wrap items-center justify-between gap-3 border border-danger/30 p-4 sm:p-5"><div><h2 className="font-semibold text-danger">{en ? 'Delete server' : 'Hapus server'}</h2><p className="mt-1 text-xs text-ink-dim">{en ? 'This permanently removes the server and its panel data.' : 'Server dan data panel akan dihapus permanen.'}</p></div><button className="btn btn-danger btn-sm" disabled={!!busy} onClick={() => void action('delete')}><Trash2 size={14}/>{en ? 'Delete' : 'Hapus'}</button></section>
    </div>}

    {confirmAction && <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setConfirmAction(null); }}>
      <section role="alertdialog" aria-modal="true" aria-labelledby="server-confirm-title" aria-describedby="server-confirm-description" className="w-full max-w-md rounded-t-2xl border border-border-strong bg-surface p-5 shadow-2xl sm:rounded-2xl sm:p-6">
        <div className={`mb-4 grid h-12 w-12 place-items-center rounded-full ${confirmAction === 'delete' ? 'bg-danger/10 text-danger' : 'bg-warning/10 text-warning'}`}><AlertTriangle size={22}/></div>
        <h2 id="server-confirm-title" className="text-lg font-bold">{confirmAction === 'delete' ? (en ? 'Delete this server?' : 'Hapus server ini?') : confirmAction === 'runtime' ? (en ? 'Change runtime and reinstall?' : 'Ganti runtime dan install ulang?') : (en ? 'Reinstall this server?' : 'Install ulang server?')}</h2>
        <p id="server-confirm-description" className="mt-2 text-sm leading-relaxed text-ink-muted">{confirmAction === 'delete' ? (en ? 'This permanently deletes the server and its panel data. This cannot be undone.' : 'Server dan data panel akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.') : confirmAction === 'runtime' ? (en ? `The server will switch to ${runtimes.find((item) => String(item.id) === runtimeId)?.label || 'the selected runtime'} and reinstall. Existing files and data may be permanently lost.` : `Server akan beralih ke runtime ${runtimes.find((item) => String(item.id) === runtimeId)?.label || 'pilihan ini'} dan di-install ulang. File dan data lama dapat hilang permanen.`) : (en ? 'The server will be reinstalled. Existing files may be replaced.' : 'Server akan di-install ulang. File yang ada dapat terganti.')}</p>
        <div className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-2 sm:justify-end"><button type="button" className="btn btn-ghost order-2 w-full sm:order-1" onClick={() => setConfirmAction(null)}>{en ? 'Cancel' : 'Batal'}</button><button type="button" className={`btn order-1 w-full sm:order-2 ${confirmAction === 'delete' ? 'btn-danger' : 'btn-primary'}`} disabled={!!busy} onClick={() => void action(confirmAction)}>{busy ? <Spinner/> : confirmAction === 'delete' ? <Trash2 size={15}/> : <RotateCw size={15}/>} {confirmAction === 'delete' ? (en ? 'Yes, delete' : 'Ya, hapus') : confirmAction === 'runtime' ? (en ? 'Yes, change & reinstall' : 'Ya, ganti & install ulang') : (en ? 'Yes, reinstall' : 'Ya, install ulang')}</button></div>
      </section>
    </div>}
  </div>;
}

export default ServerDetailPage;
