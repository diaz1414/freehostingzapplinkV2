import type { CSSProperties, ImgHTMLAttributes } from 'react';

/**
 * Brand assets for Free Hosting by Zapplink.
 *
 * Source artwork lives in /public:
 *  - logo-icon.png      transparent emblem (navbar icon, favicon source)
 *  - logo-mark.png      emblem on the dark square tile
 *  - logo-wordmark.png  full lockup "FREE HOSTING BY ZAPPLINK" on the dark tile (footer, OG)
 *
 * The earlier solar-horizon SVG mark is kept as `BrandGlyph` for tiny inline
 * uses where a raster PNG would blur.
 */

export function LogoIcon({ size = 28, className = '', ...rest }: { size?: number; className?: string } & Omit<ImgHTMLAttributes<HTMLImageElement>, 'width' | 'height' | 'src'>) {
  return (
    <img
      src="/logo-icon.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      draggable={false}
      className={`select-none object-contain ${className}`}
      style={{ width: size, height: size }}
      {...rest}
    />
  );
}

export function BrandMark({
  size = 28,
  className = '',
  ...rest
}: { size?: number; className?: string } & Omit<ImgHTMLAttributes<HTMLImageElement>, 'width' | 'height' | 'src'>) {
  // Emblem on the dark tile — crop/mask edges slightly so the square feels
  // intentional in tight navbars (matches the dark canvas).
  const style: CSSProperties = { width: size, height: size, borderRadius: 0 };
  return (
    <img
      src="/logo-mark.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      draggable={false}
      className={`select-none object-contain ${className}`}
      style={style}
      {...rest}
    />
  );
}

export function BrandWordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-baseline gap-1.5 leading-none">
      <span className="font-semibold tracking-[-0.03em] text-[17px] text-ink">Zapplink</span>
      {!compact && (
        <span className="hidden sm:inline text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-dim">Free Hosting</span>
      )}
    </span>
  );
}

/**
 * Full raster lockup (emblem + FREE HOSTING BY ZAPPLINK). The source image is a
 * dark tile — presented inside a hairline frame so it reads as a deliberate
 * brand plate rather than a stray square.
 */
export function BrandLockup({ height = 72, className = '' }: { height?: number; className?: string }) {
  return (
    <img
      src="/logo-wordmark.png"
      alt="Free Hosting by Zapplink"
      draggable={false}
      className={`block select-none object-contain ${className}`}
      style={{ height }}
    />
  );
}

/** Small inline glyph (legacy solar-horizon mark) for inline uses only. */
export function BrandGlyph({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width={size} height={size} fill="none" aria-hidden="true" className={className}>
      <circle cx="20" cy="20" r="13.5" stroke="currentColor" strokeWidth="2" />
      <rect x="2" y="22.5" width="36" height="2.6" fill="#F97316" />
      <path d="M9 22.5a11 11 0 0 1 22 0" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M20 8.5v9M16.8 13l3.2-4.5 3.2 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
    </svg>
  );
}

export default BrandMark;
