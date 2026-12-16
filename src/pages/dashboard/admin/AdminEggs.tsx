import { useCallback, useEffect, useState } from 'react';
import { Check, Cpu, Edit3, Plus, Sparkles, Trash2, TriangleAlert, X } from 'lucide-react';
import { EmptyState, ErrorPanel, Skeleton, Spinner } from '@/components/PageState';
import { useToast } from '@/components/Toast';
import { useI18n } from '@/lib/i18n';
import { apiFetch, errorMessage } from '@/lib/api';
import type { EggMapping } from '@shared/types';

interface Draft {
  id: number | null;
  label: string;
  pteroEggId: string;
  pteroNestId: string;
  dockerImage: string;
  startupCmd: string;
  /** JSON object of env overrides, edited as text in the form. */
  envJsonText: string;
  descriptionId: string;
  descriptionEn: string;
  isActive: boolean;
  sortOrder: string;
}

const EMPTY: Draft = {
  id: null,
  label: '',
  pteroEggId: '',
  pteroNestId: '',
  dockerImage: '',
  startupCmd: '',
  envJsonText: '',
  descriptionId: '',
  descriptionEn: '',
  isActive: true,
  sortOrder: '0',
};

export function AdminEggs() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [items, setItems] = useState<EggMapping[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [detectNote, setDetectNote] = useState<string | null>(null);

  /**
   * Ask the backend to resolve the Egg ID against the Pterodactyl panel:
   * finds the real nest, a docker image from the egg's docker_images map and
   * the startup command — the exact fields Pterodactyl requires when creating
   * a server. The admin only needs to type the Egg ID.
   */
  const autoDetect = async () => {
    if (!draft) return;
    const egg = Number(draft.pteroEggId);
    if (!Number.isInteger(egg) || egg <= 0) {
      setFormError(lang === 'en' ? 'Enter a positive Egg ID first.' : 'Masukkan Egg ID (bilangan bulat positif) dulu.');
      return;
    }
    setFormError(null);
    setDetectNote(null);
    setDetecting(true);
    try {
      const nestParam = Number(draft.pteroNestId) > 0 ? `?nest=${Number(draft.pteroNestId)}` : '';
      const res = await apiFetch<{
        ok: boolean;
        eggId: number;
        name: string;
        nestId: number;
        nestWasAutoDiscovered: boolean;
        dockerImage: string;
        dockerImages: Record<string, string>;
        startup: string;
        description: string;
        environment: Record<string, string>;
      }>(`/api/admin/ptero/egg/${egg}${nestParam}`);
      const imageKeys = Object.values(res.dockerImages || {}).filter(Boolean) as string[];
      const image = res.dockerImage || imageKeys[0] || '';
      // Pre-fill the env override box with the egg's variable defaults so the
      // admin sees every variable (e.g. CMD_RUN / "Command Run") and can tweak it.
      const envDefaults = res.environment || {};
      setDraft((d) =>
        d
          ? {
              ...d,
              pteroNestId: String(res.nestId),
              dockerImage: image,
              startupCmd: res.startup || d.startupCmd,
              envJsonText: Object.keys(envDefaults).length > 0 && !d.envJsonText.trim() ? JSON.stringify(envDefaults, null, 2) : d.envJsonText,
              // Suggest the clean label / description from the egg name when empty
              label: d.label.trim() ? d.label : res.name,
              descriptionId: d.descriptionId.trim() ? d.descriptionId : res.description ? res.description.slice(0, 300) : '',
              descriptionEn: d.descriptionEn.trim() ? d.descriptionEn : res.description ? res.description.slice(0, 300) : '',
            }
          : d,
      );
      const auto = res.nestWasAutoDiscovered;
      setDetectNote(
        lang === 'en'
          ? `Detected "${res.name}" → nest ${res.nestId}${auto ? ' (auto)' : ''}${image ? ` · image ${image}` : ''}${res.startup ? ` · startup set` : ''}`
          : `Terdeteksi "${res.name}" → nest ${res.nestId}${auto ? ' (otomatis)' : ''}${image ? ` · image ${image}` : ''}${res.startup ? ' · startup terisi' : ''}`,
      );
      toast.success(
        lang === 'en'
          ? `Egg ${res.eggId} resolved (nest ${res.nestId}, image & startup filled).`
          : `Egg ${res.eggId} berhasil dideteksi (nest ${res.nestId}, image & startup terisi).`,
      );
    } catch (err) {
      setFormError(errorMessage(err, lang));
    } finally {
      setDetecting(false);
    }
  };

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ mappings: EggMapping[] }>('/api/admin/eggs');
      setItems(res.mappings);
      setError(null);
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  }, [lang]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setFormError(null);
    const egg = Number(draft.pteroEggId);
    const nestRaw = draft.pteroNestId.trim();
    const nest = nestRaw === '' ? 0 : Number(nestRaw);
    if (draft.label.trim().length < 2) {
      setFormError(lang === 'en' ? 'Clean label must be at least 2 characters.' : 'Label bersih minimal 2 karakter.');
      return;
    }
    if (!Number.isInteger(egg) || egg <= 0) {
      setFormError(lang === 'en' ? 'Egg ID must be a positive integer.' : 'Egg ID harus bilangan bulat positif.');
      return;
    }
    if (!Number.isInteger(nest) || nest < 0) {
      setFormError(lang === 'en' ? 'Nest ID must be 0 (auto) or a positive integer.' : 'Nest ID harus 0 (auto) atau bilangan bulat positif.');
      return;
    }
    setBusy(true);
    try {
      // Parse the optional env override JSON; empty = no override.
      let envJson: Record<string, string> | null = null;
      const envRaw = draft.envJsonText.trim();
      if (envRaw) {
        try {
          const parsed = JSON.parse(envRaw);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not-object');
          envJson = {};
          for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
            if (/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k)) envJson[k] = String(v ?? '');
          }
          if (Object.keys(envJson).length === 0) envJson = null;
        } catch {
          setFormError(lang === 'en' ? 'Env override must be a valid JSON object, e.g. {"CMD_RUN":"node index.js"}.' : 'Env override harus objek JSON yang valid, mis. {"CMD_RUN":"node index.js"}.');
          setBusy(false);
          return;
        }
      }
      const payload = {
        label: draft.label.trim(),
        pteroEggId: egg,
        pteroNestId: nest,
        dockerImage: draft.dockerImage.trim() || null,
        startupCmd: draft.startupCmd.trim() || null,
        envJson,
        descriptionId: draft.descriptionId.trim(),
        descriptionEn: draft.descriptionEn.trim() || draft.descriptionId.trim(),
        isActive: draft.isActive,
        sortOrder: Number.isFinite(Number(draft.sortOrder)) ? Math.trunc(Number(draft.sortOrder)) : 0,
      };
      if (draft.id) await apiFetch(`/api/admin/eggs/${draft.id}`, { method: 'PUT', body: payload });
      else await apiFetch('/api/admin/eggs', { method: 'POST', body: payload });
      toast.success(t('dash.admin.eggs.saved'));
      setDraft(null);
      await load();
    } catch (err) {
      setFormError(errorMessage(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (m: EggMapping) => {
    try {
      await apiFetch(`/api/admin/eggs/${m.id}`, { method: 'PUT', body: { isActive: !m.isActive } });
      setItems((list) => (list ? list.map((x) => (x.id === m.id ? { ...x, isActive: !x.isActive } : x)) : list));
    } catch (err) {
      toast.error(errorMessage(err, lang));
    }
  };

  const remove = async (m: EggMapping) => {
    if (!window.confirm(t('dash.admin.eggs.confirm_delete'))) return;
    try {
      await apiFetch(`/api/admin/eggs/${m.id}`, { method: 'DELETE' });
      setItems((list) => (list ? list.filter((x) => x.id !== m.id) : list));
      toast.success(t('dash.admin.eggs.deleted'));
    } catch (err) {
      toast.error(errorMessage(err, lang));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="display-title text-lg text-ink">{t('dash.admin.eggs.title')}</h2>
          <p className="mt-1 text-sm text-ink-muted">{t('dash.admin.eggs.desc')}</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm w-fit" onClick={() => { setDraft({ ...EMPTY }); setFormError(null); }}>
          <Plus size={14} /> {t('dash.admin.eggs.new')}
        </button>
      </div>

      <div className="flex items-start gap-2.5 border border-warning/35 bg-warning-soft p-3.5 text-xs leading-relaxed text-ink">
        <TriangleAlert size={15} className="mt-0.5 shrink-0 text-warning" />
        {t('dash.admin.eggs.seed_hint')}
      </div>

      {draft && (
        <form onSubmit={save} className="surface space-y-4 border-accent/40 p-5" noValidate>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu size={16} className="text-accent" />
              <p className="text-sm font-semibold text-ink">{draft.id ? `${t('common.edit')} #${draft.id}` : t('dash.admin.eggs.new')}</p>
            </div>
            <button
              type="button"
              className="btn btn-subtle btn-sm"
              onClick={autoDetect}
              disabled={detecting || busy || !draft.pteroEggId.trim()}
              title={t('dash.admin.eggs.auto_hint')}
            >
              {detecting ? <Spinner size={14} /> : <Sparkles size={14} />}
              {detecting ? t('dash.admin.eggs.detecting') : t('dash.admin.eggs.auto_detect')}
            </button>
          </div>
          {detectNote && (
            <p className="border border-success/35 bg-success-soft p-3 text-xs leading-relaxed text-ink">{detectNote}</p>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="field-label" htmlFor="egg-label">{t('dash.admin.eggs.label')} ({t('dash.admin.eggs.label_visible')})</label>
              <input id="egg-label" className="input font-mono" placeholder={t('dash.admin.eggs.label_placeholder')} value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} maxLength={60} />
            </div>
            <div>
              <label className="field-label" htmlFor="egg-eggid">{t('dash.admin.eggs.egg_id')}</label>
              <input id="egg-eggid" type="number" min={1} className="input tabular" value={draft.pteroEggId} onChange={(e) => setDraft({ ...draft, pteroEggId: e.target.value })} />
            </div>
            <div>
              <label className="field-label" htmlFor="egg-nestid">{t('dash.admin.eggs.nest_id')} <span className="normal-case tracking-normal text-ink-dim">(0 = auto)</span></label>
              <input id="egg-nestid" type="number" min={0} className="input tabular" placeholder="0" value={draft.pteroNestId} onChange={(e) => setDraft({ ...draft, pteroNestId: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="field-label" htmlFor="egg-docker">{t('dash.admin.eggs.docker')}</label>
              <input id="egg-docker" className="input font-mono text-xs" value={draft.dockerImage} onChange={(e) => setDraft({ ...draft, dockerImage: e.target.value })} maxLength={200} />
            </div>
            <div>
              <label className="field-label" htmlFor="egg-order">{t('dash.admin.eggs.order')}</label>
              <input id="egg-order" type="number" className="input tabular" value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })} />
            </div>
            <div className="sm:col-span-3">
              <label className="field-label" htmlFor="egg-startup">{t('dash.admin.eggs.startup')}</label>
              <input id="egg-startup" className="input font-mono text-xs" value={draft.startupCmd} onChange={(e) => setDraft({ ...draft, startupCmd: e.target.value })} maxLength={400} />
            </div>
            <div className="sm:col-span-3">
              <label className="field-label" htmlFor="egg-env">{t('dash.admin.eggs.env_override')} <span className="normal-case tracking-normal text-ink-dim">({t('common.optional')})</span></label>
              <textarea
                id="egg-env"
                className="input min-h-[110px] font-mono text-xs"
                placeholder='{
  "CMD_RUN": "node index.js"
}'
                value={draft.envJsonText}
                onChange={(e) => setDraft({ ...draft, envJsonText: e.target.value })}
                spellCheck={false}
              />
              <p className="mt-1.5 text-[11px] leading-relaxed text-ink-dim">{t('dash.admin.eggs.env_override_hint')}</p>
            </div>
            <div>
              <label className="field-label" htmlFor="egg-descid">{t('dash.admin.eggs.desc_id')}</label>
              <input id="egg-descid" className="input" value={draft.descriptionId} onChange={(e) => setDraft({ ...draft, descriptionId: e.target.value })} maxLength={300} />
            </div>
            <div className="sm:col-span-2">
              <label className="field-label" htmlFor="egg-descen">{t('dash.admin.eggs.desc_en')}</label>
              <input id="egg-descen" className="input" value={draft.descriptionEn} onChange={(e) => setDraft({ ...draft, descriptionEn: e.target.value })} maxLength={300} />
            </div>
          </div>
          <label className="inline-flex min-h-[40px] items-center gap-2 text-sm text-ink">
            <input type="checkbox" className="h-4 w-4 accent-[#F97316]" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
            {t('dash.admin.eggs.active')}
          </label>
          {formError && <p role="alert" className="border border-danger/35 bg-danger-soft p-3 text-xs text-ink">{formError}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
              {busy ? <Spinner size={14} /> : <Check size={14} />} {busy ? t('common.saving') : t('common.save')}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft(null)} disabled={busy}>
              <X size={14} /> {t('common.cancel')}
            </button>
          </div>
        </form>
      )}

      {error ? (
        <ErrorPanel message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />
      ) : items === null ? (
        <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : items.length === 0 ? (
        <EmptyState title={t('dash.admin.eggs.empty')} icon={<Cpu size={20} />} />
      ) : (
        <div className="surface overflow-x-auto scroll-thin">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-border-hairline text-[10px] uppercase tracking-[0.16em] text-ink-dim">
                <th className="px-4 py-3 font-semibold">{t('dash.admin.eggs.label')}</th>
                <th className="px-4 py-3 font-semibold">Egg / Nest ID</th>
                <th className="px-4 py-3 font-semibold">Docker / Startup</th>
                <th className="px-4 py-3 font-semibold">{t('dash.admin.eggs.order')}</th>
                <th className="px-4 py-3 font-semibold">{t('common.active')}</th>
                <th className="px-4 py-3 text-right font-semibold">{t('dash.history.col.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {items.map((m) => (
                <tr key={m.id} className={m.isActive ? '' : 'opacity-55'}>
                  <td className="px-4 py-3">
                    <p className="font-mono font-semibold text-ink">{m.label}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-ink-dim">{lang === 'en' ? m.descriptionEn || m.descriptionId : m.descriptionId || m.descriptionEn}</p>
                  </td>
                  <td className="tabular px-4 py-3 font-mono text-xs text-ink-muted">
                    egg {m.pteroEggId} · nest {m.pteroNestId > 0 ? m.pteroNestId : 'auto'}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-ink-dim">
                    <p className="max-w-[200px] truncate">{m.dockerImage || '—'}</p>
                    <p className="max-w-[200px] truncate">{m.startupCmd || '—'}</p>
                    {m.envJson && (
                      <p className="mt-0.5 max-w-[200px] truncate text-[10px] text-accent" title={JSON.stringify(m.envJson)}>
                        env: {Object.keys(m.envJson).join(', ')}
                      </p>
                    )}
                  </td>
                  <td className="tabular px-4 py-3 text-ink-muted">{m.sortOrder}</td>
                  <td className="px-4 py-3">
                    <button type="button" className={`badge ${m.isActive ? 'badge-success' : ''}`} onClick={() => void toggleActive(m)}>
                      {m.isActive ? t('common.active') : t('common.inactive')}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDraft({ id: m.id, label: m.label, pteroEggId: String(m.pteroEggId), pteroNestId: String(m.pteroNestId), dockerImage: m.dockerImage || '', startupCmd: m.startupCmd || '', envJsonText: m.envJson ? JSON.stringify(m.envJson, null, 2) : '', descriptionId: m.descriptionId, descriptionEn: m.descriptionEn, isActive: m.isActive, sortOrder: String(m.sortOrder) }); setFormError(null); setDetectNote(null); }} aria-label={t('common.edit')}>
                        <Edit3 size={13} />
                      </button>
                      <button type="button" className="btn btn-danger btn-xs" onClick={() => void remove(m)} aria-label={t('common.delete')}>
                        <Trash2 size={13} />
                      </button>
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

export default AdminEggs;
