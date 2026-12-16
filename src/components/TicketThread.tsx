import { useEffect, useRef } from 'react';
import { Paperclip } from 'lucide-react';
import type { TicketMessage } from '@shared/types';
import { useI18n } from '@/lib/i18n';
import { uploadUrl } from '@/lib/api';
import { formatBytes } from '@/lib/format';

/** Shared chat thread used by both the user Support page and the Admin ticket desk. */
export function TicketThread({
  messages,
  viewerId,
  viewerRole,
  userId,
}: {
  messages: TicketMessage[];
  viewerId: number;
  viewerRole: 'user' | 'admin';
  /** Owner of the ticket (for deciding alignment on the admin side). */
  userId: number;
}) {
  const { formatDate, formatTime } = useI18n();
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const count = messages.length;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [count]);

  return (
    <div className="flex flex-col gap-3 overflow-y-auto p-4 scroll-thin">
      {messages.map((m) => {
        const fromViewer =
          viewerRole === 'admin'
            ? m.senderRole === 'admin'
            : m.senderUserId === viewerId && m.senderRole !== 'admin' || (m.senderRole === 'admin' && m.senderUserId === viewerId);
        const fromAdmin = m.senderRole === 'admin';
        const fromOwner = m.senderRole !== 'admin' && m.senderUserId === userId;
        void fromOwner;
        const mine = fromViewer;
        return (
          <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
            <div className="mb-1 flex items-center gap-2 px-1 text-[10px] uppercase tracking-[0.14em] text-ink-dim">
              <span className={fromAdmin ? 'text-accent' : 'text-ink-muted'}>
                {fromAdmin ? 'ADMIN' : m.senderUsername}
              </span>
              <span className="tabular normal-case tracking-normal">{formatDate(m.createdAt)} · {formatTime(m.createdAt)}</span>
            </div>
            <div
              className={`max-w-[88%] border px-3.5 py-2.5 text-sm leading-relaxed ${
                fromAdmin
                  ? 'border-accent/35 bg-accent-soft text-ink'
                  : mine
                    ? 'border-border-strong bg-surface-raised text-ink'
                    : 'border-border-hairline bg-surface text-ink'
              }`}
            >
              <p className="whitespace-pre-wrap break-words">{m.body}</p>
              {m.attachments.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {m.attachments.map((a) => (
                    <a
                      key={a.id}
                      href={uploadUrl(a.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group relative block h-24 w-24 overflow-hidden border border-border-strong bg-obsidian"
                      title={`${a.name} · ${formatBytes(a.size)}`}
                    >
                      <img src={uploadUrl(a.url)} alt={a.name} loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-105" />
                    </a>
                  ))}
                </div>
              )}
              {m.attachments.length > 0 && (
                <p className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-ink-dim">
                  <Paperclip size={10} /> {m.attachments.length} {m.attachments.length === 1 ? 'image' : 'images'}
                </p>
              )}
            </div>
          </div>
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
}

export default TicketThread;
