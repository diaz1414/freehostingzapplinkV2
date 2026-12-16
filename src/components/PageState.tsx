import type { ReactNode } from 'react';
import { Loader2, TriangleAlert, Inbox } from 'lucide-react';

export function Spinner({ size = 16, className = '' }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={`animate-spin ${className}`} aria-hidden="true" />;
}

export function PageLoader({ label }: { label?: string }) {
  return (
    <div className="flex min-h-[50dvh] flex-col items-center justify-center gap-3 text-ink-muted" role="status" aria-live="polite">
      <Spinner size={22} className="text-accent" />
      {label && <span className="text-xs uppercase tracking-[0.2em]">{label}</span>}
    </div>
  );
}

export function ErrorPanel({
  title,
  message,
  onRetry,
  retryLabel,
  icon,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="surface flex flex-col items-start gap-4 p-6 sm:p-8" role="alert">
      <div className="flex h-11 w-11 items-center justify-center border border-danger/40 bg-danger-soft text-danger">
        {icon ?? <TriangleAlert size={20} />}
      </div>
      {title && <h2 className="display-title text-xl text-ink">{title}</h2>}
      <p className="text-sm text-ink-muted leading-relaxed max-w-prose">{message}</p>
      {onRetry && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>
          {retryLabel ?? 'Try again'}
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 border border-dashed border-border-strong px-5 py-10 text-center">
      <div className="flex h-11 w-11 items-center justify-center border border-border-strong bg-surface-raised text-ink-dim">
        {icon ?? <Inbox size={20} />}
      </div>
      <p className="text-sm font-semibold text-ink">{title}</p>
      {description && <p className="max-w-sm text-sm text-ink-muted leading-relaxed">{description}</p>}
      {action}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse bg-surface-raised ${className}`} aria-hidden="true" />;
}
