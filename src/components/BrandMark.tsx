import type { SVGProps } from 'react';

/**
 * Brand mark for Free Hosting by Zapplink.
 * A sharp solar-horizon disc with a split horizon line and warp-bolt nod to "Zapplink",
 * echoing the Solare celestial mark while remaining distinct.
 */
export function BrandMark({ size = 28, className, ...rest }: { size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 40 40"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={className}
      {...rest}
    >
      {/* Sun disc */}
      <circle cx="20" cy="20" r="13.5" stroke="currentColor" strokeWidth="2" />
      {/* Horizon line cutting the disc */}
      <rect x="2" y="22.5" width="36" height="2.6" fill="#F97316" />
      {/* Rising inner arc */}
      <path d="M9 22.5a11 11 0 0 1 22 0" fill="none" stroke="currentColor" strokeWidth="2" />
      {/* Center spark */}
      <path d="M20 8.5v9M16.8 13l3.2-4.5 3.2 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
    </svg>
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

export default BrandMark;
