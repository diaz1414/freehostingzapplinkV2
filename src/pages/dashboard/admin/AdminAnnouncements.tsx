import { useCallback, useEffect, useState } from 'react';
import { Check, Edit3, Megaphone, Plus, Trash2, X } from 'lucide-react';
import { EmptyState, ErrorPanel, Skeleton, Spinner } from '@/components/PageState';
import { useToast } from '@/components/Toast';
import { useI18n } from '@/lib/i18n';
import { apiFetch, ApiRequestError, errorMessage } from '@/lib/api';
import type { Announcement } from '@shared/types';

interface Draft {
  id: number | null;
  titleId: string;
  titleEn: string;
  contentId: string;
  contentEn: string;
  isActive: boolean;
}

const EMPTY_DRAFT: Draft = { id: null, titleId: '', titleEn: '', contentId: '', contentEn: '', isActive: true };

export function AdminAnnouncements({ onChanged }: { onChanged?: () => void }) {
  const { t, formatDate, lang } = useI18n();
  const toast = useToast();
  const [items, setItems] = useState<Announcement[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ announcements: Announcement[] }>('/api/admin/announcements');
      setItems(res.announcements);
      setError(null);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) return;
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
    if (draft.titleId.trim().length < 2 || draft.contentId.trim().length < 2) {
      setFormError(lang === 'en' ? 'Indonesian title and content are required (min 2 chars).' : 'Judul dan isi (ID) wajib diisi (min 2 karakter).');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        titleId: draft.titleId.trim(),
        titleEn: draft.titleEn.trim() || draft.titleId.trim(),
        contentId: draft.contentId.trim(),
        contentEn: draft.contentEn.trim() || draft.contentId.trim(),
        isActive: draft.isActive,
      };
      if (draft.id) {
        await apiFetch(`/api/admin/announcements/${draft.id}`, { method: 'PUT', body: payload });
      } else {
        await apiFetch('/api/admin/announcements', { method: 'POST', body: payload });
      }
      toast.success(t('dash.admin.ann.saved'));
      setDraft(null);
      await load();
      onChanged?.();
    } catch (err) {
      setFormError(errorMessage(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (a: Announcement) => {
    try {
      await apiFetch(`/api/admin/announcements/${a.id}`, { method: 'PUT', body: { isActive: !a.isActive } });
      setItems((list) => (list ? list.map((x) => (x.id === a.id ? { ...x, isActive: !x.isActive } : x)) : list));
      onChanged?.();
    } catch (err) {
      toast.error(errorMessage(err, lang));
    }
  };

  const remove = async (a: Announcement) => {
    if (!window.confirm(t('dash.admin.ann.confirm_delete'))) return;
    try {
      await apiFetch(`/api/admin/announcements/${a.id}`, { method: 'DELETE' });
      setItems((list) => (list ? list.filter((x) => x.id !== a.id) : list));
      toast.success(t('dash.admin.ann.deleted'));
      onChanged?.();
    } catch (err) {
      toast.error(errorMessage(err, lang));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="display-title text-lg text-ink">{t('dash.admin.ann.title')}</h2>
          <p className="mt-1 text-sm text-ink-muted">{t('dash.admin.ann.desc')}</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm w-fit" onClick={() => { setDraft({ ...EMPTY_DRAFT }); setFormError(null); }}>
          <Plus size={14} /> {t('dash.admin.ann.new')}
        </button>
      </div>

      {draft && (
        <form onSubmit={save} className="surface space-y-4 border-accent/40 p-5" noValidate>
          <div className="flex items-center gap-2">
            <Megaphone size={16} className="text-accent" />
            <p className="text-sm font-semibold text-ink">{draft.id ? `${t('common.edit')} #${draft.id}` : t('dash.admin.ann.new')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="field-label" htmlFor="ann-title-id">{t('dash.admin.ann.title_id')}</label>
              <input id="ann-title-id" className="input" value={draft.titleId} onChange={(e) => setDraft({ ...draft, titleId: e.target.value })} maxLength={140} />
            </div>
            <div>
              <label className="field-label" htmlFor="ann-title-en">{t('dash.admin.ann.title_en')}</label>
              <input id="ann-title-en" className="input" value={draft.titleEn} onChange={(e) => setDraft({ ...draft, titleEn: e.target.value })} maxLength={140} />
            </div>
            <div>
              <label className="field-label" htmlFor="ann-content-id">{t('dash.admin.ann.content_id')}</label>
              <textarea id="ann-content-id" className="input" value={draft.contentId} onChange={(e) => setDraft({ ...draft, contentId: e.target.value })} maxLength={2000} />
            </div>
            <div>
              <label className="field-label" htmlFor="ann-content-en">{t('dash.admin.ann.content_en')}</label>
              <textarea id="ann-content-en" className="input" value={draft.contentEn} onChange={(e) => setDraft({ ...draft, contentEn: e.target.value })} maxLength={2000} />
            </div>
          </div>
          <label className="inline-flex min-h-[40px] items-center gap-2 text-sm text-ink">
            <input type="checkbox" className="h-4 w-4 accent-[#F97316]" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
            {t('dash.admin.ann.active')}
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
        <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : items.length === 0 ? (
        <EmptyState title={t('dash.admin.ann.empty')} icon={<Megaphone size={20} />} />
      ) : (
        <ul className="space-y-2">
          {items.map((a) => (
            <li key={a.id} className={`surface p-4 sm:p-5 ${a.isActive ? '' : 'opacity-60'}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-ink">{a.titleId}</p>
                    <span className="text-xs text-ink-dim">/ {a.titleEn}</span>
                    <span className={`badge ${a.isActive ? 'badge-success' : ''}`}>{a.isActive ? t('common.active') : t('common.inactive')}</span>
                  </div>
                  <p className="mt-1.5 whitespace-pre-line text-sm text-ink-muted">{a.contentId}</p>
                  {a.contentEn !== a.contentId && <p className="mt-1 whitespace-pre-line text-xs text-ink-dim">{a.contentEn}</p>}
                  <p className="tabular mt-2 text-[11px] uppercase tracking-[0.14em] text-ink-dim">{formatDate(a.createdAt)} · #{a.id}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button type="button" className="btn btn-ghost btn-xs" onClick={() => void toggleActive(a)}>
                    {a.isActive ? t('common.inactive') : t('common.active')}
                  </button>
                  <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDraft({ id: a.id, titleId: a.titleId, titleEn: a.titleEn, contentId: a.contentId, contentEn: a.contentEn, isActive: a.isActive }); setFormError(null); }} aria-label={t('common.edit')}>
                    <Edit3 size={13} />
                  </button>
                  <button type="button" className="btn btn-danger btn-xs" onClick={() => void remove(a)} aria-label={t('common.delete')}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default AdminAnnouncements;
