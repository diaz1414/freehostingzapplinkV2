import type { SVGProps } from 'react';

/**
 * <XoinIcon /> — bespoke geometric Xoin coin emblem.
 *
 * Design: a sharp angular 8-sided coin silhouette with an inner cut-out and
 * a central X / link-bolt motif. No emojis, no generic coin clip-art.
 * Inherits `currentColor` for the outer body unless `accent` is provided.
 */
export interface XoinIconProps extends Omit<SVGProps<SVGSVGElement>, 'color'> {
  /** Pixel/rem size of the icon (square). */
  size?: number | string;
  /** When true, uses the warm amber brand accent for the coin face. */
  accent?: boolean;
  /** Optional title for accessibility. */
  title?: string;
}

export function XoinIcon({ size = 20, accent = false, title, className, ...rest }: XoinIconProps) {
  const face = accent ? '#F97316' : 'currentColor';
  const cut = accent ? '#09090B' : 'var(--xoin-cut, #09090B)';
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="none"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={className}
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      {/* Outer angular coin */}
      <path d="M16 1.5 26.85 5.15 30.5 16 26.85 26.85 16 30.5 5.15 26.85 1.5 16 5.15 5.15Z" fill={face} />
      {/* Inner bezel cut */}
      <path d="M16 5.2 24.1 8.0 26.9 16 24.1 24.0 16 26.8 7.9 24.0 5.1 16 7.9 8.0Z" fill={cut} />
      {/* X / link-bolt motif */}
      <path
        d="M11.2 10.6 16 15.6l4.8-5M11.2 21.4 16 16.4l4.8 5"
        stroke={face}
        strokeWidth="2.3"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      {/* Center bolt diamond */}
      <rect x="14.5" y="14.5" width="3" height="3" fill={face} transform="rotate(45 16 16)" />
    </svg>
  );
}

/** Small inline badge: [XoinIcon] 123 Xoin */
export function XoinBadge({
  amount,
  className = '',
  size = 16,
  accent = true,
}: {
  amount: number | string;
  className?: string;
  size?: number;
  accent?: boolean;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 tabular ${className}`}>
      <XoinIcon size={size} accent={accent} />
      <span>{amount}</span>
      <span className="text-ink-muted font-medium">Xoin</span>
    </span>
  );
}

export default XoinIcon;
