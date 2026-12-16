import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Ticket as TicketIcon, XCircle } from 'lucide-react';
import { EmptyState, ErrorPanel, Skeleton, Spinner } from '@/components/PageState';
import { TicketComposer } from '@/components/TicketComposer';
import { TicketThread } from '@/components/TicketThread';
import { useToast } from '@/components/Toast';
import { useAuth } from '@/lib/auth';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { apiFetch, errorMessage } from '@/lib/api';
import { useTicketSocket, type RealtimeStatus } from '@/lib/useTicketSocket';
import { TICKET_CATEGORIES, type TicketCategory } from '@shared/constants';
import type { Ticket, TicketAttachment, TicketDetail, TicketMessage, WsTicketEvent } from '@shared/types';

const CATEGORY_KEY: Record<TicketCategory, TranslationKey> = {
  technical: 'dash.support.cat.technical',
  billing: 'dash.support.cat.billing',
  account: 'dash.support.cat.account',
  abuse: 'dash.support.cat.abuse',
  other: 'dash.support.cat.other',
};

type StatusFilter = 'all' | 'open' | 'closed';

export function AdminTickets() {
  const { user } = useAuth();
  const { t, lang, formatRelative } = useI18n();
  const toast = useToast();

  const [filter, setFilter] = useState<StatusFilter>('open');
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [changingStatus, setChangingStatus] = useState(false);
  const selectedRef = useRef<number | null>(null);
  selectedRef.current = selectedId;

  const loadList = useCallback(async () => {
    try {
      const q = filter === 'all' ? '' : `?status=${filter}`;
      const res = await apiFetch<{ tickets: Ticket[] }>(`/api/admin/tickets${q}`);
      setTickets(res.tickets);
      setListError(null);
    } catch (err) {
      setListError(errorMessage(err, lang));
    }
  }, [filter, lang]);

  const loadDetail = useCallback(
    async (id: number, silent = false) => {
      if (!silent) setDetailLoading(true);
      try {
        const res = await apiFetch<{ ticket: TicketDetail }>(`/api/admin/tickets/${id}`);
        setDetail(res.ticket);
        setDetailError(null);
      } catch (err) {
        if (!silent) setDetailError(errorMessage(err, lang));
      } finally {
        if (!silent) setDetailLoading(false);
      }
    },
    [lang],
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (selectedId === null) {
      setDetail(null);
      return;
    }
    void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const handleWsEvent = useCallback(
    (ev: WsTicketEvent) => {
      if (ev.type === 'message' && ev.ticketId && ev.message) {
        setTickets((list) => {
          if (!list) return list;
          const tk = ev.ticket as Ticket | undefined;
          if (tk && !list.some((x) => x.id === ev.ticketId)) return [tk, ...list];
          return list.map((x) =>
            x.id === ev.ticketId
              ? { ...x, updatedAt: ev.message!.createdAt, lastMessagePreview: ev.message!.body, status: tk?.status || x.status }
              : x,
          );
        });
        if (ev.ticketId === selectedRef.current) {
          setDetail((d) => {
            if (!d || d.id !== ev.ticketId) return d;
            if (d.messages.some((m) => m.id === ev.message!.id)) return d;
            return { ...d, messages: [...d.messages, ev.message!], status: (ev.ticket?.status as Ticket['status']) || d.status };
          });
        }
      } else if (ev.type === 'ticket_update' && ev.ticketId && ev.ticket) {
        setTickets((list) => (list ? list.map((x) => (x.id === ev.ticketId ? { ...x, ...(ev.ticket as Ticket) } : x)) : list));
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

  useEffect(() => {
    if (wsStatus !== 'fallback') return;
    const iv = window.setInterval(() => {
      void loadList();
      if (selectedRef.current !== null) void loadDetail(selectedRef.current, true);
    }, 5000);
    return () => window.clearInterval(iv);
  }, [wsStatus, loadList, loadDetail]);

  if (!user) return null;

  const setStatus = async (status: 'open' | 'closed') => {
    if (selectedId === null || changingStatus) return;
    setChangingStatus(true);
    try {
      const res = await apiFetch<{ ticket: Ticket }>(`/api/admin/tickets/${selectedId}/status`, { method: 'POST', body: { status } });
      setDetail((d) => (d ? { ...d, status: res.ticket.status } : d));
      setTickets((list) => (list ? list.map((x) => (x.id === selectedId ? { ...x, status: res.ticket.status } : x)) : list));
      void loadList();
    } catch (err) {
      toast.error(errorMessage(err, lang));
    } finally {
      setChangingStatus(false);
    }
  };

  const sendReply = async (body: string, attachments: TicketAttachment[]) => {
    if (selectedId === null) return;
    const res = await apiFetch<{ message: TicketMessage; ticket: TicketDetail }>(`/api/admin/tickets/${selectedId}/messages`, {
      method: 'POST',
      body: { body, attachments },
    });
    setDetail((d) => {
      if (!d || d.id !== selectedId) return res.ticket;
      if (d.messages.some((m) => m.id === res.message.id)) return { ...d, status: res.ticket.status };
      return { ...d, status: res.ticket.status, messages: [...d.messages, res.message] };
    });
  };

  const wsLabel =
    wsStatus === 'open' ? t('dash.support.realtime_connected') : wsStatus === 'fallback' ? t('dash.support.realtime_fallback') : wsStatus === 'reconnecting' ? t('dash.support.realtime_reconnecting') : t('common.loading');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="display-title text-lg text-ink">{t('dash.admin.tickets.title')}</h2>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-dim">
          <span className={`h-1.5 w-1.5 ${wsStatus === 'open' ? 'bg-success' : 'bg-accent animate-pulse-soft'}`} aria-hidden="true" />
          {wsLabel}
        </span>
      </div>

      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
        {(['all', 'open', 'closed'] as StatusFilter[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`shrink-0 border px-3 py-1.5 text-xs font-semibold transition-colors ${
              filter === f ? 'border-accent bg-accent text-obsidian' : 'border-border-hairline bg-surface text-ink-muted hover:text-ink'
            }`}
          >
            {f === 'all' ? t('dash.admin.tickets.filter.all') : f === 'open' ? t('dash.admin.tickets.filter.open') : t('dash.admin.tickets.filter.closed')}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[330px_1fr]">
        <section className={`surface flex flex-col ${selectedId !== null ? 'hidden lg:flex' : 'flex'}`}>
          <div className="flex items-center justify-between border-b border-border-hairline px-4 py-3">
            <span className="text-sm font-semibold text-ink">{t('dash.admin.tab.tickets')}</span>
            <span className="tabular badge">{tickets?.length ?? 0}</span>
          </div>
          {listError ? (
            <div className="p-4"><ErrorPanel message={listError} onRetry={() => void loadList()} retryLabel={t('common.retry')} /></div>
          ) : tickets === null ? (
            <div className="space-y-2 p-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
          ) : tickets.length === 0 ? (
            <div className="p-4"><EmptyState title={t('dash.admin.tickets.empty')} icon={<TicketIcon size={20} />} /></div>
          ) : (
            <ul className="max-h-[600px] divide-y divide-border-hairline overflow-y-auto scroll-thin">
              {tickets.map((tk) => (
                <li key={tk.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(tk.id)}
                    className={`flex w-full flex-col gap-1.5 px-4 py-3 text-left transition-colors ${selectedId === tk.id ? 'bg-surface-interactive' : 'hover:bg-surface-raised/60'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{tk.subject}</span>
                      <span className={`badge ${tk.status === 'open' ? 'badge-success' : ''}`}>
                        {tk.status === 'open' ? t('common.open_status') : t('common.closed_status')}
                      </span>
                    </div>
                    <p className="line-clamp-1 text-xs text-ink-muted">{tk.lastMessagePreview || '—'}</p>
                    <p className="tabular text-[10px] uppercase tracking-[0.14em] text-ink-dim">
                      #{tk.id} · {tk.username} · {formatRelative(tk.updatedAt)}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="surface flex min-h-[540px] flex-col">
          {selectedId === null ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState title={t('dash.admin.tickets.select')} icon={<TicketIcon size={20} />} />
            </div>
          ) : detailLoading && !detail ? (
            <div className="flex flex-1 items-center justify-center p-6"><Spinner size={20} className="text-accent" /></div>
          ) : detailError ? (
            <div className="p-4"><ErrorPanel message={detailError} onRetry={() => void loadDetail(selectedId)} retryLabel={t('common.retry')} /></div>
          ) : detail ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-hairline p-4">
                <div className="min-w-0">
                  <h3 className="truncate text-base font-semibold text-ink">{detail.subject}</h3>
                  <p className="mt-1 text-[11px] text-ink-dim">
                    #{detail.id} · {t('dash.admin.tickets.customer')}: <span className="text-ink-muted">{detail.username}</span> ·{' '}
                    {detail.category ? t(CATEGORY_KEY[detail.category as TicketCategory]) : ''}
                  </p>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm shrink-0 ${detail.status === 'open' ? 'btn-ghost' : 'btn-primary'}`}
                  onClick={() => void setStatus(detail.status === 'open' ? 'closed' : 'open')}
                  disabled={changingStatus}
                >
                  {changingStatus ? <Spinner size={13} /> : detail.status === 'open' ? <XCircle size={14} /> : <RotateCcw size={14} />}
                  {detail.status === 'open' ? t('dash.admin.tickets.close') : t('dash.admin.tickets.reopen')}
                </button>
              </div>
              <div className="max-h-[440px] flex-1 overflow-y-auto">
                <TicketThread messages={detail.messages} viewerId={user.id} viewerRole="admin" userId={detail.userId} />
              </div>
              <div className="border-t border-border-hairline p-4">
                <TicketComposer key={selectedId} placeholder={t('dash.admin.tickets.reply_placeholder')} onSend={sendReply} />
              </div>
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
}

export { TICKET_CATEGORIES };
export default AdminTickets;
