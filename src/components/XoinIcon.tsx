import type { HTMLAttributes } from 'react';

/**
 * <XoinIcon /> — the Xoin coin emblem.
 *
 * Uses the brand artwork in /public/logocoin.png (exported to /public/xoin.png
 * at 128px, plus 64/32 for small sizes). The coin is a circular bronze/amber
 * medallion with a central angular X and circuit-like engravings — the
 * signature of the Xoin currency. No emojis, no generic clip-art.
 */
export interface XoinIconProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** Pixel/rem size of the icon (square). */
  size?: number | string;
  /**
   * Kept for API compatibility with older call sites. The coin artwork is
   * always full-colour, so this has no visual effect — the icon simply renders
   * the brand coin.
   */
  accent?: boolean;
  /** Optional title for accessibility. */
  title?: string;
}

export function XoinIcon({ size = 20, accent: _accent = false, title, className = '', style, ...rest }: XoinIconProps) {
  const px = typeof size === 'number' ? `${size}px` : size;
  void _accent;
  return (
    <span
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      title={title}
      className={`inline-block shrink-0 select-none align-middle ${className}`}
      style={{ width: px, height: px, ...style }}
      {...rest}
    >
      <img
        src="/xoin.png"
        alt=""
        draggable={false}
        width={128}
        height={128}
        className="h-full w-full object-contain"
        style={{ display: 'block' }}
      />
    </span>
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
