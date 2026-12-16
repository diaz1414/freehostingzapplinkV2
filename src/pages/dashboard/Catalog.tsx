import { useEffect, useState } from 'react';
import { Clock3, HardDrive, ShoppingBag, Wallet, RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/DashboardLayout';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { XoinIcon } from '@/components/XoinIcon';
import { apiFetch, errorMessage } from '@/lib/api';
import { useToast } from '@/components/Toast';

type Plan = { name: string; price: number; memoryMb: number; cpuPercent: number; diskMb: number };
type Runtime = { id: number; label: string };
type Subscription = { id: number; planName: string; monthlyXoin: number; expiresAt: string; status: 'active' | 'suspended' | 'deleted'; warningDue: boolean; serverName: string; allocationIp: string; allocationPort: number };

export function CatalogPage() {
  const { user, settings, refreshUser } = useAuth();
  const { lang } = useI18n();
  const toast = useToast();
  const en = lang === 'en';
  const [runtimes, setRuntimes] = useState<Runtime[]>([]);
  const [runtimeId, setRuntimeId] = useState(0);
  const [serverName, setServerName] = useState('');
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [busy, setBusy] = useState(false);
  const plans = (() => { try { return JSON.parse(settings?.paidPackagesJson || '[]') as { name: string; price: number; memoryMb: number; cpuPercent: number; diskMb: number }[]; } catch { return []; } })();
  const loadSubscriptions = async () => {
    try { const res = await apiFetch<{ subscriptions: Subscription[] }>('/api/dashboard/subscriptions'); setSubscriptions(res.subscriptions); }
    catch (err) { toast.error(errorMessage(err, lang)); }
  };
  useEffect(() => {
    void apiFetch<{ runtimes: Runtime[] }>('/api/dashboard/eggs').then((r) => { setRuntimes(r.runtimes); setRuntimeId(r.runtimes[0]?.id ?? 0); }).catch(() => undefined);
    void loadSubscriptions();
  }, []);
  const buy = async (planIndex: number) => {
    if (!runtimeId || !serverName.trim()) { toast.error(en ? 'Enter a server name and choose a runtime.' : 'Isi nama server dan pilih runtime.'); return; }
    const plan = plans[planIndex];
    if (!plan || !window.confirm(en
      ? `Create ${serverName.trim()} on ${plan.name} for ${priceInXoin(Number(plan.price))} Xoin? It renews monthly. Unpaid expired servers are suspended, then deleted after seven days.`
      : `Buat ${serverName.trim()} pada paket ${plan.name} seharga ${priceInXoin(Number(plan.price))} Xoin? Tagihan diperpanjang bulanan. Server kedaluwarsa yang belum dibayar akan disuspend, lalu dihapus setelah tujuh hari.`)) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ subscription: { monthlyXoin: number; expiresAt: string } }>('/api/dashboard/paid-servers', { method: 'POST', body: { serverName: serverName.trim(), eggMappingId: runtimeId, planIndex } });
      toast.success(en ? `Server created. ${res.subscription.monthlyXoin} Xoin charged.` : `Server berhasil dibuat. ${res.subscription.monthlyXoin} Xoin terpakai.`);
      await Promise.all([loadSubscriptions(), refreshUser()]);
    } catch (err) { toast.error(errorMessage(err, lang)); }
    finally { setBusy(false); }
  };
  const renew = async (id: number) => {
    setBusy(true);
    try { const res = await apiFetch<{ renewal: { price: number; expiresAt: string } }>(`/api/dashboard/subscriptions/${id}/renew`, { method: 'POST' }); toast.success(en ? `Renewed for ${res.renewal.price} Xoin.` : `Diperpanjang dengan ${res.renewal.price} Xoin.`); await Promise.all([loadSubscriptions(), refreshUser()]); }
    catch (err) { toast.error(errorMessage(err, lang)); }
    finally { setBusy(false); }
  };
  const priceInXoin = (rupiah: number) => Math.ceil(rupiah / 10000 * (settings?.xoinPerTenThousand ?? 100));
  return <div className="space-y-5">
    <PageHeader eyebrow={en ? 'PAID HOSTING' : 'HOSTING BERBAYAR'} title={en ? 'Server catalog' : 'Katalog server'} subtitle={en ? 'Monthly plans will use a dedicated paid node pool and Xoin wallet.' : 'Paket bulanan akan memakai node khusus berbayar dan saldo Xoin.'} />
    <div className="surface flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="flex items-center gap-2 text-sm font-semibold"><Wallet size={17} className="text-accent" />{en ? 'Your Xoin balance' : 'Saldo Xoin kamu'}: <XoinIcon size={16} />{user?.xoinBalance ?? 0}</div>
      <span className="badge badge-warning"><Clock3 size={13} />{en ? 'Coming soon' : 'Segera hadir'}</span>
    </div>
    <section className="surface flex flex-wrap items-center justify-between gap-3 p-4"><div><h2 className="font-semibold">{en ? 'Top up Xoin' : 'Top up Xoin'}</h2><p className="mt-1 text-xs text-ink-dim">Minimum Rp{(settings?.topupMinRupiah ?? 10000).toLocaleString('id-ID')} · Rp10.000 = {settings?.xoinPerTenThousand ?? 100} Xoin</p></div><button type="button" disabled className="btn btn-subtle">{en ? 'Coming soon' : 'Segera hadir'}</button></section>
    <div className="surface grid gap-3 p-4 sm:grid-cols-2"><div><label className="field-label" htmlFor="paid-name">{en ? 'Server name' : 'Nama server'}</label><input id="paid-name" className="input" maxLength={32} value={serverName} onChange={(e) => setServerName(e.target.value)} placeholder="my-server" /></div><div><label className="field-label" htmlFor="paid-runtime">{en ? 'Runtime' : 'Runtime'}</label><select id="paid-runtime" className="input" value={runtimeId} onChange={(e) => setRuntimeId(Number(e.target.value))}>{runtimes.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></div></div>
    {subscriptions.length > 0 && <section className="surface p-4"><h2 className="font-semibold">{en ? 'Your paid servers' : 'Server berbayar kamu'}</h2><div className="mt-3 space-y-3">{subscriptions.map((s) => { const left = new Date(s.expiresAt).getTime() - Date.now(); const days = Math.ceil(left / 86400000); return <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 border border-border-hairline p-3"><div><p className="font-semibold">{s.serverName} <span className="badge ml-1">{s.planName}</span></p><p className="mt-1 text-xs text-ink-dim">{s.allocationIp}:{s.allocationPort} · {s.status === 'deleted' ? (en ? 'Deleted' : 'Dihapus') : s.status === 'suspended' ? (en ? 'Suspended' : 'Disuspend') : days < 0 ? (en ? `Expired · ${Math.abs(days)} days grace remaining` : `Lewat tempo · sisa ${7 + days} hari masa tenggang`) : en ? `${days} days left` : `Sisa ${days} hari`} · {en ? 'Renewal' : 'Perpanjang'} {s.monthlyXoin} Xoin</p>{s.warningDue && s.status === 'active' && <p className="mt-1 text-xs font-semibold text-warning">{en ? 'Reminder: renew before expiry to keep your server active.' : 'Pengingat: perpanjang sebelum jatuh tempo agar server tetap aktif.'}</p>}</div>{s.status !== 'deleted' && <button type="button" disabled={busy} onClick={() => void renew(s.id)} className="btn btn-primary btn-sm"><RefreshCw size={13} />{en ? 'Renew now' : 'Perpanjang'}</button>}</div>; })}</div></section>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {plans.map((plan, index) => <article key={plan.name} className="surface p-5">
        <div className="flex items-center justify-between"><h2 className="font-semibold">{plan.name}</h2><ShoppingBag size={17} className="text-accent" /></div>
        <p className="mt-4 text-2xl font-bold tabular">Rp{Number(plan.price).toLocaleString('id-ID')}<span className="text-xs font-normal text-ink-dim"> / {en ? 'month' : 'bulan'}</span></p>
        <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-accent"><XoinIcon size={14} />{priceInXoin(Number(plan.price))} Xoin / {en ? 'month' : 'bulan'}</p>
        <div className="mt-4 space-y-2 text-sm text-ink-muted"><p>{(Number(plan.memoryMb) / 1024).toLocaleString('id-ID')} GB RAM</p><p>{plan.cpuPercent}% CPU</p><p>{(Number(plan.diskMb) / 1024).toLocaleString('id-ID')} GB disk</p><p className="flex items-center gap-2"><HardDrive size={14} />{en ? 'Paid node allocation' : 'Alokasi node berbayar'}</p></div>
        <button type="button" disabled={busy || !settings?.commerceEnabled || !settings.paidNodeId || !runtimeId} onClick={() => void buy(index)} className="btn btn-primary mt-5 w-full">{!settings?.commerceEnabled || !settings.paidNodeId ? (en ? 'Coming soon' : 'Segera hadir') : busy ? (en ? 'Processing…' : 'Memproses…') : en ? 'Buy for Xoin' : 'Beli dengan Xoin'}</button>
      </article>)}
    </div>
    <section className="surface p-5"><h2 className="font-semibold">{en ? 'Backups' : 'Backup server'}</h2><p className="mt-2 text-sm text-ink-muted">{en ? 'Backup controls will appear here after backup storage is configured by an administrator.' : 'Kontrol backup akan tersedia di sini setelah storage backup dikonfigurasi admin.'}</p><span className="badge mt-3"><HardDrive size={13} />{en ? 'Coming soon' : 'Segera hadir'}</span></section>
  </div>;
}

export default CatalogPage;
