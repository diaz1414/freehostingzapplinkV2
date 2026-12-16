import { useEffect, useMemo, useState } from 'react';
import { initials } from '@/lib/format';

/**
 * <UserAvatar /> — profile picture for a Zapplink user.
 *
 * Priority:
 *  1. Custom avatar URL (user.avatarUrl) — a Discord CDN URL when the account is
 *     linked with Discord, or a URL the user entered in Settings.
 *  2. Generated character avatar: a deterministic geometric "bot/hero" emblem
 *     built from the username (hue from a hash, initials, a subtle geometric
 *     pattern + small status dot for Discord linkage). This avoids broken
 *     images / generic gray letters and works for manual (non-Discord) users.
 *  3. Initials fallback (only if canvas isn't available).
 *
 * Never uses emoji — pure SVG geometry.
 */

const HUES = [18, 32, 188, 210, 265, 330, 96, 150];

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function palette(seed: string) {
  const h = HUES[hashString(seed) % HUES.length];
  const h2 = (h + 34) % 360;
  return {
    main: `hsl(${h} 88% 58%)`,
    dark: `hsl(${h} 70% 32%)`,
    light: `hsl(${h2} 92% 68%)`,
    ink: `hsl(${h} 60% 10%)`,
  };
}

/** Deterministic geometric character avatar as an inline SVG data URL. */
function generatedAvatarSvg(name: string, discord: boolean): string {
  const seed = name || 'zapplink';
  const p = palette(seed);
  const n = hashString(seed);
  const ini = initials(seed).slice(0, 2).toUpperCase();
  // Pick one of a few geometric "characters" (face-like emblem) from the hash.
  const variant = n % 4;
  // Symmetric 4x4 cell pattern (bilateral symmetry looks like a crest/robot face).
  const cells: boolean[] = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 2; c++) {
      const bit = (n >> ((r * 2 + c) % 30)) & 1;
      cells[r * 4 + c] = Boolean(bit);
      cells[r * 4 + (3 - c)] = Boolean(bit);
    }
  }
  const cell = 5.2;
  const ox = 9; // (64 - 4*cell)/2 ≈ 9.6
  const oy = 14;
  let pattern = '';
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (!cells[r * 4 + c]) continue;
      const x = (ox + c * cell).toFixed(1);
      const y = (oy + r * cell).toFixed(1);
      pattern += `<rect x="${x}" y="${y}" width="${(cell - 0.9).toFixed(1)}" height="${(cell - 0.9).toFixed(1)}" fill="${p.ink}" opacity="0.86"/>`;
    }
  }
  // Eyes (two small squares) — variant-dependent size
  const eye = variant === 0 ? 3.2 : variant === 1 ? 2.4 : variant === 2 ? 3.8 : 2.8;
  const mouth =
    variant === 3
      ? `<rect x="26" y="42" width="12" height="2.6" fill="${p.ink}"/>`
      : variant === 1
        ? `<rect x="24" y="42" width="3" height="3" fill="${p.ink}"/><rect x="30" y="42" width="3" height="3" fill="${p.ink}"/><rect x="36" y="42" width="3" height="3" fill="${p.ink}"/>`
        : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${p.light}"/>
      <stop offset="0.55" stop-color="${p.main}"/>
      <stop offset="1" stop-color="${p.dark}"/>
    </linearGradient>
    <clipPath id="c"><rect width="64" height="64"/></clipPath>
  </defs>
  <g clip-path="url(#c)">
    <rect width="64" height="64" fill="url(#g)"/>
    <circle cx="54" cy="8" r="26" fill="#ffffff" opacity="0.1"/>
    <circle cx="6" cy="60" r="22" fill="#000000" opacity="0.16"/>
    ${pattern}
    <rect x="${(32 - eye).toFixed(1)}" y="31" width="${(eye * 2).toFixed(1)}" height="${(eye * 1.5).toFixed(1)}" fill="${p.ink}"/>
    <rect x="30.5" y="33" width="3" height="2" fill="${p.light}" opacity="0.9"/>
    ${mouth}
    <text x="32" y="56" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="9" font-weight="700" letter-spacing="0.5" fill="#ffffff" opacity="0.92">${ini}</text>
  </g>
  ${discord ? `<rect x="0" y="0" width="64" height="5" fill="#5865F2"/>` : ''}
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export interface UserAvatarProps {
  username: string;
  avatarUrl?: string | null;
  /** True when the account has a Discord ID linked. */
  discordLinked?: boolean;
  size?: number;
  className?: string;
  rounded?: boolean;
  /** Optional label for screen readers. */
  alt?: string;
  showDiscordRing?: boolean;
}

export function UserAvatar({
  username,
  avatarUrl,
  discordLinked = false,
  size = 40,
  className = '',
  rounded = false,
  alt,
  showDiscordRing = false,
}: UserAvatarProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [avatarUrl]);

  const generated = useMemo(() => generatedAvatarSvg(username, discordLinked), [username, discordLinked]);
  const src = !failed && avatarUrl ? avatarUrl : generated;
  const isGenerated = !avatarUrl || failed;

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-border-strong bg-surface-raised ${rounded ? 'rounded-full' : ''} ${className}`}
      style={{ width: size, height: size }}
      title={alt || username}
    >
      <img
        src={src}
        alt={alt || `${username} avatar`}
        width={size}
        height={size}
        className={`h-full w-full object-cover ${isGenerated ? 'select-none' : ''}`}
        draggable={false}
        onError={() => setFailed(true)}
      />
      {showDiscordRing && discordLinked && (
        <span
          className="pointer-events-none absolute bottom-0 right-0 flex items-center justify-center border border-obsidian bg-[#5865F2]"
          style={{ width: Math.max(12, Math.round(size * 0.34)), height: Math.max(12, Math.round(size * 0.34)) }}
          title="Discord"
        >
          {/* tiny Discord glyph */}
          <svg viewBox="0 0 24 24" width="70%" height="70%" fill="#fff" aria-hidden="true">
            <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.06.06 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.418 2.156-2.418 1.21 0 2.176 1.096 2.157 2.418 0 1.334-.956 2.419-2.156 2.419zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.418 2.156-2.418 1.21 0 2.176 1.096 2.157 2.418 0 1.334-.946 2.419-2.156 2.419z" />
          </svg>
        </span>
      )}
    </span>
  );
}

export { generatedAvatarSvg };
export default UserAvatar;
