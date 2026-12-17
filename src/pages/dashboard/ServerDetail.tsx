import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Cpu, ExternalLink, HardDrive, Network, Play, RotateCw, Save, Server, Square, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/DashboardLayout';
import { ErrorPanel, Spinner } from '@/components/PageState';
import { useToast } from '@/components/Toast';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { apiFetch, errorMessage } from '@/lib/api';

interface ServerDetail {
  id: number; identifier: string | null; serverName: string; runtimeLabel: string; nodeName: string; allocationIp: string; allocationPort: number;
  memoryMb: number; cpuPercent: number; diskMb: number; createdAt: string; notes: string; extraAllocationIp: string | null;
  extraAllocationPort: number | null; hasExtraPort: boolean; paidStatus: string | null; expiresAt: string | null;
  monthlyXoin: number | null; status: string; resources: Record<string, unknown>;
}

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
  const en = lang === 'en';

  const load = useCallback(async () => {
    try {
      const result = await apiFetch<{ server: ServerDetail }>(`/api/dashboard/servers/${id}/details`);
      setServer(result.server); setName(result.server.serverName); setNotes(result.server.notes || ''); setError('');
    } catch (err) { setError(errorMessage(err, lang)); }
    finally { setLoading(false); }
  }, [id, lang]);

  useEffect(() => { void load(); }, [load]);

  const action = async (kind: 'start' | 'stop' | 'reinstall' | 'delete' | 'save' | 'port') => {
    if (kind === 'delete' && !window.confirm(en ? 'Permanently delete this server?' : 'Hapus server ini secara permanen?')) return;
    if (kind === 'reinstall' && !window.confirm(en ? 'Reinstall this server? Existing files may be replaced.' : 'Install ulang server? File yang ada dapat terganti.')) return;
    setBusy(kind);
    try {
      if (kind === 'save') {
        await apiFetch(`/api/dashboard/servers/${id}/details`, { method: 'PATCH', body: { serverName: name, notes } });
        toast.success(en ? 'Server details saved.' : 'Detail server tersimpan.'); await load();
      } else if (kind === 'port') {
        const result = await apiFetch<{ ip: string; port: number }>(`/api/dashboard/servers/${id}/extra-port`, { method: 'POST' });
        toast.success(`${en ? 'Extra port added' : 'Port ekstra ditambahkan'}: ${result.ip}:${result.port}`); await load();
      } else {
        await apiFetch(`/api/dashboard/servers/${id}/actions`, { method: 'POST', body: { action: kind, signal: kind } });
        if (kind === 'delete') { toast.success(en ? 'Server deleted.' : 'Server dihapus.'); navigate('/dashboard', { replace: true }); }
        else toast.success(en ? `Server ${kind} request sent.` : `Permintaan ${kind} server dikirim.`);
      }
    } catch (err) { toast.error(errorMessage(err, lang)); }
    finally { setBusy(''); }
  };

  if (loading) return <div className="flex min-h-48 items-center justify-center"><Spinner /></div>;
  if (error || !server) return <div className="space-y-4"><Link to="/dashboard" className="btn btn-ghost btn-sm w-fit"><ArrowLeft size={14} />{en ? 'My servers' : 'Server saya'}</Link><ErrorPanel message={error || (en ? 'Server not found.' : 'Server tidak ditemukan.')} /></div>;
  const live = (server.resources.resources && typeof server.resources.resources === 'object' ? server.resources.resources : server.resources) as Record<string, unknown>;
  const formatResource = (key: string, unit: string) => {
    const value = live[key];
    return typeof value === 'number' ? `${value}${unit}` : '—';
  };
  const panelUrl = settings?.pteroClientUrl || settings?.pteroPanelUrl;

  return <div className="space-y-5">
    <Link to="/dashboard" className="btn btn-ghost btn-sm w-fit"><ArrowLeft size={14} />{en ? 'My servers' : 'Server saya'}</Link>
    <PageHeader eyebrow={server.runtimeLabel} title={server.serverName} subtitle={`Node · ${server.nodeName}`} actions={panelUrl ? <a href={`${panelUrl.replace(/\/$/, '')}/server/${server.identifier || ''}`} target="_blank" rel="noreferrer" className="btn btn-subtle btn-sm"><ExternalLink size={14} />{en ? 'Open panel' : 'Buka panel'}</a> : undefined} />
    <section className="surface p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${server.status === 'running' ? 'bg-green-400' : 'bg-ink-dim'}`} /><span className="text-sm font-semibold capitalize">{server.status}</span></div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-subtle btn-sm" disabled={!settings?.pteroClientApiKeySet || !!busy} onClick={() => void action('start')}><Play size={14} />Start</button>
          <button className="btn btn-subtle btn-sm" disabled={!settings?.pteroClientApiKeySet || !!busy} onClick={() => void action('stop')}><Square size={14} />Stop</button>
          <button className="btn btn-subtle btn-sm" disabled={!settings?.pteroClientApiKeySet || !!busy} onClick={() => void action('reinstall')}>{busy === 'reinstall' ? <Spinner /> : <RotateCw size={14} />}{en ? 'Reinstall' : 'Install ulang'}</button>
          <button className="btn btn-danger btn-sm" disabled={!!busy} onClick={() => void action('delete')}><Trash2 size={14} />{en ? 'Delete' : 'Hapus'}</button>
        </div>
        {!settings?.pteroClientApiKeySet && <p className="w-full text-xs text-warning">{en ? 'Admin must configure the owner Client API key to enable power controls.' : 'Admin perlu mengatur Client API key owner agar kontrol server aktif.'}</p>}
      </div>
    </section>
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {[[Server, en ? 'Runtime' : 'Runtime', server.runtimeLabel], [Network, en ? 'Node' : 'Node', server.nodeName], [Cpu, 'CPU', `${server.cpuPercent}%`], [HardDrive, en ? 'Memory / Disk' : 'Memori / Disk', `${server.memoryMb} / ${server.diskMb} MB`]].map(([Icon, label, value], i) => { const I = Icon as typeof Server; return <div key={i} className="surface min-w-0 p-4"><I size={16} className="text-accent"/><p className="mt-3 text-[10px] uppercase tracking-widest text-ink-dim">{label as string}</p><p className="mt-1 truncate text-sm font-semibold">{value as string}</p></div>; })}
    </section>
    <section className="surface p-4 sm:p-6"><h2 className="text-base font-semibold">{en ? 'Live usage' : 'Pemakaian saat ini'}</h2><div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">{[[en ? 'Memory' : 'Memori', formatResource('memory_bytes', ' B')], ['CPU', formatResource('cpu_absolute', '%')], ['Disk', formatResource('disk_bytes', ' B')], [en ? 'Network received' : 'Jaringan masuk', formatResource('network_rx_bytes', ' B')]].map(([label, value]) => <div key={label} className="border border-border-hairline bg-obsidian p-3"><p className="text-[10px] uppercase tracking-widest text-ink-dim">{label}</p><p className="mt-1 break-all text-sm font-semibold tabular-nums">{value}</p></div>)}</div></section>
    <section className="surface p-4 sm:p-6">
      <h2 className="text-base font-semibold">{en ? 'Connection' : 'Koneksi'}</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2"><div className="border border-border-hairline bg-obsidian p-3"><p className="text-xs text-ink-dim">{en ? 'Primary address' : 'Alamat utama'}</p><p className="mt-1 break-all font-mono text-sm">{server.allocationIp}:{server.allocationPort}</p></div><div className="border border-border-hairline bg-obsidian p-3"><p className="text-xs text-ink-dim">{en ? 'Extra address' : 'Port ekstra'}</p><p className="mt-1 break-all font-mono text-sm">{server.extraAllocationIp ? `${server.extraAllocationIp}:${server.extraAllocationPort}` : (en ? 'Not added' : 'Belum tersedia')}</p></div></div>
      {!server.hasExtraPort && <button className="btn btn-subtle btn-sm mt-3 w-full sm:w-auto" disabled={!!busy} onClick={() => void action('port')}><Network size={14}/>{busy === 'port' ? (en ? 'Adding…' : 'Menambahkan…') : (en ? 'Add one extra port' : 'Tambah satu port ekstra')}</button>}
    </section>
    <section className="surface p-4 sm:p-6">
      <h2 className="text-base font-semibold">{en ? 'Server settings' : 'Pengaturan server'}</h2>
      <label className="mt-4 block text-xs text-ink-dim">{en ? 'Server name' : 'Nama server'}<input className="input mt-1 w-full" maxLength={48} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="mt-3 block text-xs text-ink-dim">{en ? 'Notes' : 'Catatan'}<textarea className="input mt-1 min-h-24 w-full resize-y" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={en ? 'Private notes about this server' : 'Catatan pribadi tentang server ini'} /></label>
      <button className="btn btn-primary btn-sm mt-3 w-full sm:w-auto" disabled={!!busy} onClick={() => void action('save')}><Save size={14}/>{busy === 'save' ? (en ? 'Saving…' : 'Menyimpan…') : (en ? 'Save changes' : 'Simpan perubahan')}</button>
    </section>
  </div>;
}

export default ServerDetailPage;
