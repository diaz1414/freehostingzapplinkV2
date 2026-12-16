import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock3, Plus, RotateCcw, Ticket as TicketIcon, XCircle } from 'lucide-react';
import { PageHeader } from '@/components/DashboardLayout';
import { EmptyState, ErrorPanel, Skeleton, Spinner } from '@/components/PageState';
import { TicketComposer } from '@/components/TicketComposer';
import { TicketThread } from '@/components/TicketThread';
import { useToast } from '@/components/Toast';
import { useAuth } from '@/lib/auth';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { apiFetch, ApiRequestError, errorMessage } from '@/lib/api';
import { useTicketSocket, type RealtimeStatus } from '@/lib/useTicketSocket';
import { MAX_ATTACHMENTS, summarizeRejects, validateAttachmentFiles } from '@/lib/attachments';
import { TICKET_CATEGORIES, type TicketCategory } from '@shared/constants';
import type { Ticket, TicketAttachment, TicketDetail, TicketMessage, WsTicketEvent } from '@shared/types';

const CATEGORY_KEY: Record<TicketCategory, TranslationKey> = {
  technical: 'dash.support.cat.technical',
  billing: 'dash.support.cat.billing',
  account: 'dash.support.cat.account',
  abuse: 'dash.support.cat.abuse',
  other: 'dash.support.cat.other',
};

function StatusChip({ status }: { status: 'open' | 'closed' }) {
  const { t } = useI18n();
  return status === 'open' ? (
    <span className="badge badge-success">
      <span className="h-1.5 w-1.5 bg-success" aria-hidden="true" />
      {t('common.open_status')}
    </span>
  ) : (
    <span className="badge">
      <XCircle size={11} />
      {t('common.closed_status')}
    </span>
  );
}

function RealtimeIndicator({ status }: { status: RealtimeStatus }) {
  const { t } = useI18n();
  const label =
    status === 'open'
      ? t('dash.support.realtime_connected')
      : status === 'fallback'
        ? t('dash.support.realtime_fallback')
        : status === 'reconnecting'
          ? t('dash.support.realtime_reconnecting')
          : t('common.loading');
  const dot = status === 'open' ? 'bg-success' : status === 'fallback' ? 'bg-warning' : 'bg-accent animate-pulse-soft';
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-dim">
      <span className={`h-1.5 w-1.5 ${dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}

export function SupportPage() {
  const { user, setUser } = useAuth();
  const { t, lang, formatRelative } = useI18n();
  const toast = useToast();

  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const selectedRef = useRef<number | null>(null);
  selectedRef.current = selectedId;

  // New ticket form state
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<TicketCategory>('technical');
  const [initialBody, setInitialBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [newError, setNewError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handle401 = useCallback(() => setUser(null), [setUser]);

  const loadTickets = useCallback(async () => {
    try {
      const res = await apiFetch<{ tickets: Ticket[] }>('/api/tickets');
      setTickets(res.tickets);
      setListError(null);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) return handle401();
      setListError(errorMessage(err, lang));
    }
  }, [handle401, lang]);

  const loadDetail = useCallback(
    async (id: number, silent = false) => {
      if (!silent) setDetailLoading(true);
      try {
        const res = await apiFetch<{ ticket: TicketDetail }>(`/api/tickets/${id}`);
        setDetail(res.ticket);
        setDetailError(null);
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 401) return handle401();
        if (!silent) setDetailError(errorMessage(err, lang));
      } finally {
        if (!silent) setDetailLoading(false);
      }
    },
    [handle401, lang],
  );

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    if (selectedId === null) {
      setDetail(null);
      return;
    }
    void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  /* ───────────── Realtime ───────────── */

  const handleWsEvent = useCallback(
    (ev: WsTicketEvent) => {
      if (ev.type === 'message' && ev.ticketId && ev.message) {
        setTickets((list) => {
          if (!list) return list;
          const exists = list.some((tk) => tk.id === ev.ticketId);
          const updated = list.map((tk) =>
            tk.id === ev.ticketId
              ? {
                  ...tk,
                  updatedAt: ev.message!.createdAt,
                  lastMessagePreview: ev.message!.body,
                  status: (ev.ticket?.status as Ticket['status']) || tk.status,
                }
              : tk,
          );
          return exists ? updated.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)) : [ev.ticket as Ticket, ...updated].filter(Boolean);
        });
        if (ev.ticketId === selectedRef.current) {
          setDetail((d) => {
            if (!d || d.id !== ev.ticketId) return d;
            if (d.messages.some((m) => m.id === ev.message!.id)) return d;
            return { ...d, messages: [...d.messages, ev.message!], status: (ev.ticket?.status as Ticket['status']) || d.status };
          });
        }
      } else if (ev.type === 'ticket_update' && ev.ticketId && ev.ticket) {
        setTickets((list) => (list ? list.map((tk) => (tk.id === ev.ticketId ? { ...tk, ...(ev.ticket as Ticket) } : tk)) : list));
        if (ev.ticketId === selectedRef.current) {
          setDetail((d) => (d && d.id === ev.ticketId ? { ...d, status: (ev.ticket as Ticket).status } : d));
        }
      }
    },
    [],
  );

  const { status: wsStatus, subscribe, unsubscribe } = useTicketSocket(handleWsEvent);

  useEffect(() => {
    if (selectedId === null) return;
    subscribe(selectedId);
    return () => unsubscribe(selectedId);
  }, [selectedId, subscribe, unsubscribe]);

  // HTTP polling fallback when the WS is in fallback mode.
  useEffect(() => {
    if (wsStatus !== 'fallback') return;
    const iv = window.setInterval(() => {
      void loadTickets();
      if (selectedRef.current !== null) void loadDetail(selectedRef.current, true);
    }, 5000);
    return () => window.clearInterval(iv);
  }, [wsStatus, loadTickets, loadDetail]);

  /* ───────────── Actions ───────────── */

  const createTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewError(null);
    if (subject.trim().length < 4) {
      setNewError(lang === 'en' ? 'Subject must be at least 4 characters.' : 'Subjek minimal 4 karakter.');
      return;
    }
    if (initialBody.trim().length < 2) {
      setNewError(lang === 'en' ? 'Message must be at least 2 characters.' : 'Pesan minimal 2 karakter.');
      return;
    }
    setCreating(true);
    try {
      const fd = new FormData();
      fd.append('subject', subject.trim());
      fd.append('category', category);
      fd.append('body', initialBody.trim());
      for (const f of files) fd.append('files', f, f.name);
      const res = await apiFetch<{ ticket: TicketDetail }>('/api/tickets', { method: 'POST', formData: fd });
      setTickets((list) => [res.ticket, ...(list ?? [])]);
      setSelectedId(res.ticket.id);
      setDetail(res.ticket);
      setShowNew(false);
      setSubject('');
      setCategory('technical');
      setInitialBody('');
      setFiles([]);
      toast.success(t('dash.support.created_toast'));
      void loadTickets();
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) return handle401();
      setNewError(errorMessage(err, lang));
    } finally {
      setCreating(false);
    }
  };

  const sendReply = async (body: string, attachments: TicketAttachment[]) => {
    if (selectedId === null) return;
    const res = await apiFetch<{ message: TicketMessage; ticket: TicketDetail }>(`/api/tickets/${selectedId}/messages`, {
      method: 'POST',
      body: { body, attachments },
    });
    setDetail((d) => {
      if (!d || d.id !== selectedId) return res.ticket;
      if (d.messages.some((m) => m.id === res.message.id)) return { ...d, status: res.ticket.status };
      return { ...d, status: res.ticket.status, messages: [...d.messages, res.message] };
    });
    setTickets((list) =>
      list
        ? list.map((tk) => (tk.id === selectedId ? { ...tk, updatedAt: res.message.createdAt, lastMessagePreview: res.message.body, status: res.ticket.status } : tk))
        : list,
    );
  };

  const closeTicket = async () => {
    if (selectedId === null || closing) return;
    setClosing(true);
    try {
      const res = await apiFetch<{ ticket: Ticket }>(`/api/tickets/${selectedId}/close`, { method: 'POST' });
      setDetail((d) => (d ? { ...d, status: res.ticket.status } : d));
      setTickets((list) => (list ? list.map((tk) => (tk.id === selectedId ? { ...tk, status: res.ticket.status } : tk)) : list));
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) return handle401();
      toast.error(errorMessage(err, lang));
    } finally {
      setClosing(false);
    }
  };

  const pickFiles = (list: FileList | null) => {
    if (!list) return;
    setNewError(null);
    const { accepted, rejected } = validateAttachmentFiles(files.length, Array.from(list));
    if (rejected.length > 0) setNewError(summarizeRejects(rejected, lang));
    if (accepted.length > 0) setFiles((prev) => [...prev, ...accepted].slice(0, MAX_ATTACHMENTS));
  };

  if (!user) return null;

  const sortedTickets = useMemo(() => {
    if (!tickets) return null;
    return [...tickets].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }, [tickets]);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t('dash.nav.support')}
        title={t('dash.support.title')}
        subtitle={t('dash.support.subtitle')}
        actions={
          <>
            <RealtimeIndicator status={wsStatus} />
            <button type="button" className="btn btn-primary btn-sm" onClick={() => { setShowNew(true); setSelectedId(null); }}>
              <Plus size={15} />
              {t('dash.support.new_ticket')}
            </button>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
        {/* Ticket list */}
        <section className={`surface flex flex-col ${selectedId !== null ? 'hidden lg:flex' : 'flex'} ${showNew ? 'hidden lg:flex' : ''}`}>
          <div className="flex items-center justify-between border-b border-border-hairline px-4 py-3">
            <h2 className="text-sm font-semibold text-ink">{t('dash.topbar.my_tickets')}</h2>
            <span className="tabular badge">{tickets?.length ?? 0}</span>
          </div>
          {listError ? (
            <div className="p-4"><ErrorPanel message={listError} onRetry={() => void loadTickets()} retryLabel={t('common.retry')} /></div>
          ) : tickets === null ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16" />)}
            </div>
          ) : sortedTickets && sortedTickets.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={t('dash.support.no_tickets')}
                icon={<TicketIcon size={20} />}
                action={
                  <button type="button" className="btn btn-primary btn-sm mt-1" onClick={() => { setShowNew(true); setSelectedId(null); }}>
                    <Plus size={14} /> {t('dash.support.new_ticket')}
                  </button>
                }
              />
            </div>
          ) : (
            <ul className="max-h-[560px] divide-y divide-border-hairline overflow-y-auto scroll-thin">
              {sortedTickets!.map((tk) => (
                <li key={tk.id}>
                  <button
                    type="button"
                    onClick={() => { setSelectedId(tk.id); setShowNew(false); }}
                    className={`flex w-full flex-col gap-1.5 px-4 py-3 text-left transition-colors ${selectedId === tk.id ? 'bg-surface-interactive' : 'hover:bg-surface-raised/60'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{tk.subject}</span>
                      <StatusChip status={tk.status} />
                    </div>
                    <p className="line-clamp-1 text-xs text-ink-muted">{tk.lastMessagePreview || '—'}</p>
                    <p className="tabular text-[10px] uppercase tracking-[0.14em] text-ink-dim">
                      #{tk.id} · {formatRelative(tk.updatedAt)}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Conversation / new ticket */}
        <section className="surface flex min-h-[520px] flex-col">
          {showNew ? (
            <>
              <div className="flex items-center justify-between border-b border-border-hairline px-4 py-3">
                <div className="flex items-center gap-2">
                  <button type="button" className="btn btn-ghost btn-xs lg:hidden" onClick={() => { setShowNew(false); setSelectedId(null); }}>
                    <ArrowLeft size={13} />
                  </button>
                  <h2 className="text-sm font-semibold text-ink">{t('dash.support.new_ticket')}</h2>
                </div>
              </div>
              <form onSubmit={createTicket} className="flex flex-1 flex-col gap-4 p-4 sm:p-5" noValidate>
                <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
                  <div>
                    <label className="field-label" htmlFor="ticket-subject">{t('dash.support.subject')}</label>
                    <input
                      id="ticket-subject"
                      className="input"
                      placeholder={t('dash.support.subject_placeholder')}
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      maxLength={120}
                      disabled={creating}
                      required
                    />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="ticket-category">{t('dash.support.category')}</label>
                    <select id="ticket-category" className="input" value={category} onChange={(e) => setCategory(e.target.value as TicketCategory)} disabled={creating}>
                      {TICKET_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{t(CATEGORY_KEY[c])}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="field-label" htmlFor="ticket-body">{t('dash.support.message')}</label>
                  <textarea
                    id="ticket-body"
                    className="input"
                    placeholder={t('dash.support.message_placeholder')}
                    value={initialBody}
                    onChange={(e) => setInitialBody(e.target.value)}
                    maxLength={4000}
                    disabled={creating}
                    required
                  />
                </div>

                <div>
                  <p className="field-label">{t('dash.support.attachments')}</p>
                  <p className="text-xs text-ink-dim">{t('dash.support.attachments_hint', { max: MAX_ATTACHMENTS })}</p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    multiple
                    className="hidden"
                    onChange={(e) => { pickFiles(e.target.files); e.target.value = ''; }}
                  />
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileInputRef.current?.click()} disabled={creating || files.length >= MAX_ATTACHMENTS}>
                      <Plus size={14} /> {t('dash.support.add_images')} <span className="tabular text-ink-dim">{files.length}/{MAX_ATTACHMENTS}</span>
                    </button>
                    {files.map((f, i) => (
                      <span key={i} className="inline-flex items-center gap-1.5 border border-border-strong bg-obsidian px-2.5 py-1.5 text-xs text-ink-muted">
                        <span className="max-w-[140px] truncate">{f.name}</span>
                        <button type="button" aria-label={t('dash.support.remove')} className="text-ink-dim hover:text-danger" onClick={() => setFiles((prev) => prev.filter((_, idx) => idx !== i))}>
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                {newError && (
                  <p role="alert" className="border border-danger/35 bg-danger-soft p-3 text-xs leading-relaxed text-ink">{newError}</p>
                )}

                <div className="mt-auto flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                  <button type="button" className="btn btn-ghost" onClick={() => setShowNew(false)} disabled={creating}>
                    {t('common.cancel')}
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={creating}>
                    {creating ? <Spinner size={15} /> : <CheckCircle2 size={15} />}
                    {creating ? t('common.sending') : t('dash.support.submit_ticket')}
                  </button>
                </div>
              </form>
            </>
          ) : selectedId === null ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState title={t('dash.support.select_ticket')} icon={<TicketIcon size={20} />} />
            </div>
          ) : detailLoading && !detail ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <Spinner size={20} className="text-accent" />
            </div>
          ) : detailError ? (
            <div className="p-4"><ErrorPanel message={detailError} onRetry={() => void loadDetail(selectedId)} retryLabel={t('common.retry')} /></div>
          ) : detail ? (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-border-hairline p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <button type="button" className="btn btn-ghost btn-xs lg:hidden" onClick={() => setSelectedId(null)} aria-label={t('common.back')}>
                      <ArrowLeft size={13} />
                    </button>
                    <h2 className="truncate text-base font-semibold text-ink">{detail.subject}</h2>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <StatusChip status={detail.status} />
                    <span className="text-[11px] text-ink-dim">#{detail.id} · {detail.category ? t(CATEGORY_KEY[detail.category as TicketCategory]) : ''}</span>
                  </div>
                </div>
                {detail.status === 'open' ? (
                  <button type="button" className="btn btn-ghost btn-xs shrink-0" onClick={closeTicket} disabled={closing}>
                    {closing ? <Spinner size={12} /> : <XCircle size={13} />}
                    {t('dash.support.close_ticket')}
                  </button>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-ink-dim">
                    <Clock3 size={12} /> {t('common.closed_status')}
                  </span>
                )}
              </div>

              <div className="max-h-[440px] flex-1 overflow-y-auto">
                <TicketThread messages={detail.messages} viewerId={user.id} viewerRole={user.role} userId={detail.userId} />
              </div>

              <div className="border-t border-border-hairline p-4">
                {detail.status === 'closed' ? (
                  <div className="flex flex-col gap-2 border border-border-strong bg-obsidian p-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-ink-muted">{t('dash.support.ticket_closed_banner')}</p>
                    <button type="button" className="btn btn-subtle btn-xs w-fit" onClick={() => { setShowNew(true); setSelectedId(null); }}>
                      <RotateCcw size={12} /> {t('dash.support.new_ticket')}
                    </button>
                  </div>
                ) : (
                  <TicketComposer
                    key={selectedId}
                    placeholder={t('dash.support.reply_placeholder')}
                    onSend={sendReply}
                  />
                )}
              </div>
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
}

export default SupportPage;
