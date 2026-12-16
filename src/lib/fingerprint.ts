/**
 * Client-side device fingerprint.
 * Combines stable-ish browser/GPU/screen/timezone/UA signals and hashes them with
 * SHA-256 via Web Crypto. The backend additionally peppers and re-hashes any raw
 * value it receives, so storing the client hash is safe.
 */

let cached: string | null = null;
let pending: Promise<string> | null = null;

function safe(fn: () => string): string {
  try {
    return fn();
  } catch {
    return '';
  }
}

function canvasSignal(): string {
  return safe(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 40;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.textBaseline = 'top';
    ctx.font = '14px "Arial"';
    ctx.fillStyle = '#f60';
    ctx.fillRect(100, 1, 62, 20);
    ctx.fillStyle = '#069';
    ctx.fillText('Zapplink FP 1.0', 2, 15);
    ctx.fillStyle = 'rgba(102, 204, 0, 0.7)';
    ctx.fillText('Zapplink FP 1.0', 4, 17);
    return canvas.toDataURL();
  });
}

function webglSignal(): string {
  return safe(() => {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (!gl) return '';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const vendor = dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
    const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return `${vendor}~${renderer}`;
  });
}

function timezoneSignal(): string {
  return safe(() => `${Intl.DateTimeFormat().resolvedOptions().timeZone || ''}~${new Date().getTimezoneOffset()}`);
}

function screenSignal(): string {
  return safe(() => `${window.screen.width}x${window.screen.height}x${window.screen.colorDepth}~${window.devicePixelRatio || 1}`);
}

function hardwareSignal(): string {
  return safe(() => `${navigator.hardwareConcurrency || 0}~${(navigator as Navigator & { deviceMemory?: number }).deviceMemory || 0}~${navigator.maxTouchPoints || 0}`);
}

function languageSignal(): string {
  return safe(() => `${(navigator.languages || [navigator.language]).join(',')}`);
}

function pluginSignal(): string {
  return safe(() => `${navigator.platform || ''}~${navigator.vendor || ''}`);
}

async function sha256Hex(input: string): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback (non-secure contexts): FNV-1a 64-bit-ish repeated hash, 64 hex chars.
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return [h1, h2, h1 ^ h2, (h1 + h2) >>> 0, Math.imul(h1, h2) >>> 0, h1 ^ (h2 << 1), (h1 >>> 3) ^ h2, (h2 >>> 5) ^ h1]
    .map((n) => (n >>> 0).toString(16).padStart(8, '0'))
    .join('');
}

export async function getDeviceFingerprint(): Promise<string> {
  if (cached) return cached;
  if (pending) return pending;
  pending = (async () => {
    const parts = [
      navigator.userAgent,
      navigator.language,
      languageSignal(),
      screenSignal(),
      timezoneSignal(),
      hardwareSignal(),
      canvasSignal(),
      webglSignal(),
      pluginSignal(),
      'zpl-fp-v1',
    ];
    const hash = await sha256Hex(parts.join('|'));
    cached = hash;
    return hash;
  })();
  return pending;
}

export function getCachedFingerprint(): string | null {
  return cached;
}
