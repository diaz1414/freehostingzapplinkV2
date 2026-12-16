import type { Lang } from '@shared/constants';
import type { ApiError, SessionUser } from '@shared/types';

export class HttpError extends Error {
  status: number;
  code: string;
  messageId?: string;
  messageEn?: string;
  extra?: Record<string, unknown>;

  constructor(status: number, code: string, messageId: string, messageEn?: string, extra?: Record<string, unknown>) {
    super(messageId);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.messageId = messageId;
    this.messageEn = messageEn || messageId;
    this.extra = extra;
  }
}

export const Errors = {
  badRequest: (id: string, en?: string, extra?: Record<string, unknown>) => new HttpError(400, 'BAD_REQUEST', id, en, extra),
  unauthorized: (id = 'Silakan masuk terlebih dahulu.', en = 'Please sign in first.') => new HttpError(401, 'UNAUTHORIZED', id, en),
  forbidden: (id = 'Akses ditolak.', en = 'Access denied.') => new HttpError(403, 'FORBIDDEN', id, en),
  notFound: (id = 'Data tidak ditemukan.', en = 'Not found.') => new HttpError(404, 'NOT_FOUND', id, en),
  conflict: (id: string, en?: string, extra?: Record<string, unknown>) => new HttpError(409, 'CONFLICT', id, en, extra),
  tooMany: (id: string, en?: string) => new HttpError(429, 'RATE_LIMITED', id, en),
  server: (id: string, en?: string, extra?: Record<string, unknown>) => new HttpError(500, 'INTERNAL', id, en, extra),
};

export function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  // Avoid caching sensitive API responses
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function errorResponse(err: unknown, lang: Lang = 'id'): Response {
  if (err instanceof HttpError) {
    const body: ApiError & Record<string, unknown> = {
      error: err.messageId || err.message,
      code: err.code,
      messageId: err.messageId,
      messageEn: err.messageEn,
      ...(err.extra || {}),
    };
    return json(body, { status: err.status });
  }
  console.error('[http] Unhandled error:', err);
  const id = 'Terjadi kesalahan pada server. Coba lagi nanti.';
  const en = 'Something went wrong on the server. Please try again later.';
  return json({ error: lang === 'en' ? en : id, code: 'INTERNAL', messageId: id, messageEn: en } satisfies ApiError, { status: 500 });
}

export async function readJson<T = Record<string, unknown>>(req: Request, maxBytes = 256 * 1024): Promise<T> {
  const contentType = req.headers.get('content-type') || '';
  if (contentType && !contentType.toLowerCase().includes('application/json')) {
    // Tolerate missing content-type for curl/test clients with empty body.
    if (!contentType.includes('text/plain')) throw Errors.badRequest('Format request harus JSON.', 'Request body must be JSON.');
  }
  const text = await req.text();
  if (text.length > maxBytes) throw Errors.badRequest('Payload terlalu besar.', 'Payload too large.');
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw Errors.badRequest('JSON tidak valid.', 'Invalid JSON body.');
  }
}

/** Extract the real client IP, honoring common proxy headers. */
export function getClientIp(req: Request, server?: { requestIP?: (r: Request) => { address: string } | null }): string {
  const h = req.headers;
  const cf = h.get('cf-connecting-ip');
  if (cf) return cf.trim();
  const xff = h.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  const real = h.get('x-real-ip');
  if (real) return real.trim();
  try {
    const ip = server?.requestIP?.(req);
    if (ip?.address) return normalizeIp(ip.address);
  } catch {
    // ignore
  }
  return '0.0.0.0';
}

function normalizeIp(ip: string): string {
  if (ip === '::1') return '127.0.0.1';
  if (ip.startsWith('::ffff:')) return ip.slice(7);
  return ip;
}

export function getUserAgent(req: Request): string {
  return (req.headers.get('user-agent') || '').slice(0, 300);
}

export function parseBodySize(req: Request): number {
  const len = req.headers.get('content-length');
  return len ? Number(len) || 0 : 0;
}

export function sanitizeText(input: string, maxLen = 4000): string {
  // Strip control chars except newline/tab; trim.
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLen);
}

export function htmlEscape(input: string): string {
  return input.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] || ch);
}

export function boolParam(v: string | null): boolean | undefined {
  if (v === null) return undefined;
  if (v === '1' || v === 'true') return true;
  if (v === '0' || v === 'false') return false;
  return undefined;
}

export function intParam(v: string | null, fallback: number): number {
  if (v === null || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function paginationParams(url: URL, defaultLimit = 20, maxLimit = 100): { limit: number; offset: number } {
  const limit = Math.min(maxLimit, Math.max(1, intParam(url.searchParams.get('limit'), defaultLimit)));
  const offset = Math.max(0, intParam(url.searchParams.get('offset'), 0));
  return { limit, offset };
}

export function isAdmin(user: SessionUser | null): boolean {
  return Boolean(user && user.role === 'admin');
}
