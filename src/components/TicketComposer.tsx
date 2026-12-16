import { useRef, useState } from 'react';
import { ImagePlus, Paperclip, Send, X } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { MAX_ATTACHMENTS, formatBytes, summarizeRejects, validateAttachmentFiles } from '@/lib/attachments';
import { apiFetch, errorMessage, uploadUrl } from '@/lib/api';
import type { TicketAttachment } from '@shared/types';
import { Spinner } from './PageState';

interface PendingFile {
  localId: string;
  file: File;
  previewUrl: string;
}

export interface TicketComposerProps {
  /** Called with message body + already-uploaded attachments. Should throw on failure. */
  onSend: (body: string, attachments: TicketAttachment[]) => Promise<void>;
  placeholder: string;
  disabled?: boolean;
  disabledHint?: string;
  /** Secondary action button (e.g. close ticket). */
  extraAction?: React.ReactNode;
  /** Compact mode for the create-ticket form (no upload-on-send; returns files runter). */
  autoFocus?: boolean;
  minRows?: number;
  showAttach?: boolean;
}

/**
 * Shared message composer with image attachment support.
 * Enforces client-side: max 3 images, max 2MB each, JPG/PNG/WEBP only.
 * Files upload via POST /api/uploads on send, then the message is posted with
 * attachment metadata. On failure, the pending files stay so the user can retry.
 */
export function TicketComposer({ onSend, placeholder, disabled, disabledHint, extraAction, autoFocus, minRows = 3, showAttach = true }: TicketComposerProps) {
  const { t, lang } = useI18n();
  const [body, setBody] = useState('');
  const [pending, setPending] = useState<PendingFile[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const addFiles = (files: FileList | File[]) => {
    setFileError(null);
    const { accepted, rejected } = validateAttachmentFiles(pending.length, Array.from(files));
    if (rejected.length > 0) setFileError(summarizeRejects(rejected, lang));
    if (accepted.length === 0) return;
    const next = accepted.map((file) => ({
      localId: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setPending((list) => [...list, ...next].slice(0, MAX_ATTACHMENTS));
  };

  const removePending = (localId: string) => {
    setPending((list) => {
      const target = list.find((p) => p.localId === localId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return list.filter((p) => p.localId !== localId);
    });
  };

  const uploadPending = async (): Promise<TicketAttachment[]> => {
    if (pending.length === 0) return [];
    const fd = new FormData();
    for (const p of pending) fd.append('files', p.file, p.file.name);
    const res = await apiFetch<{ attachments: TicketAttachment[] }>('/api/uploads', { method: 'POST', formData: fd });
    return res.attachments;
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    if (body.trim().length < 2) {
      setFileError(lang === 'en' ? 'Message must be at least 2 characters.' : 'Pesan minimal 2 karakter.');
      return;
    }
    setBusy(true);
    setFileError(null);
    try {
      let attachments: TicketAttachment[] = [];
      if (pending.length > 0) {
        setUploading(true);
        try {
          attachments = await uploadPending();
        } finally {
          setUploading(false);
        }
      }
      await onSend(body.trim(), attachments);
      for (const p of pending) URL.revokeObjectURL(p.previewUrl);
      setPending([]);
      setBody('');
    } catch (err) {
      setFileError(errorMessage(err, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-2" noValidate>
      {pending.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {pending.map((p) => (
            <li key={p.localId} className="relative">
              <div className="h-20 w-20 overflow-hidden border border-border-strong bg-obsidian">
                <img src={p.previewUrl} alt={p.file.name} className="h-full w-full object-cover" />
              </div>
              <button
                type="button"
                aria-label={t('dash.support.remove')}
                onClick={() => removePending(p.localId)}
                className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center border border-border-strong bg-obsidian text-ink hover:border-danger hover:text-danger"
              >
                <X size={11} />
              </button>
              <span className="mt-1 block max-w-[80px] truncate text-[10px] text-ink-dim" title={`${p.file.name} · ${formatBytes(p.file.size)}`}>
                {formatBytes(p.file.size)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-stretch border border-border-strong bg-obsidian focus-within:border-accent">
        <textarea
          className="min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-sm text-ink placeholder:text-ink-dim focus:outline-none disabled:opacity-50"
          rows={minRows}
          placeholder={placeholder}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          disabled={disabled || busy}
          autoFocus={autoFocus}
          maxLength={4000}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void submit();
            }
          }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {showAttach && (
          <>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => inputRef.current?.click()}
              disabled={disabled || busy || pending.length >= MAX_ATTACHMENTS}
              title={t('dash.support.attachments_hint', { max: MAX_ATTACHMENTS })}
            >
              <ImagePlus size={14} />
              {t('dash.support.add_images')}
              <span className="tabular text-ink-dim">{pending.length}/{MAX_ATTACHMENTS}</span>
            </button>
          </>
        )}
        <span className="hidden text-[11px] text-ink-dim sm:inline">
          <Paperclip size={11} className="mr-1 inline" />
          {t('dash.support.attachments_hint', { max: MAX_ATTACHMENTS })}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {extraAction}
          <button type="submit" className="btn btn-primary btn-sm" disabled={disabled || busy || body.trim().length < 2}>
            {busy ? <Spinner size={14} /> : <Send size={14} />}
            {uploading ? t('dash.support.uploading', { n: pending.length }) : busy ? t('common.sending') : t('dash.support.send_reply')}
          </button>
        </div>
      </div>

      {fileError && (
        <p role="alert" className="border border-danger/35 bg-danger-soft p-2.5 text-xs leading-relaxed text-ink">
          {fileError}
        </p>
      )}
      {disabled && disabledHint && !fileError && <p className="text-xs text-ink-dim">{disabledHint}</p>}
    </form>
  );
}

export { uploadUrl };
export default TicketComposer;
