import type { ApiError } from '@shared/types';

/**
 * Tiny typed fetch wrapper.
 *  - Sends cookies (session) on every request.
 *  - Adds same-origin-friendly headers.
 *  - Parses `{ error, code, messageId, messageEn }` error payloads into ApiRequestError.
 *  - Supports uploading FormData directly.
 */

export const API_BASE: string = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') || '';

export class ApiRequestError extends Error {
  status: number;
  code: string;
  messageId?: string;
  messageEn?: string;
  data?: Record<string, unknown>;

  constructor(status: number, data: ApiError & Record<string, unknown>) {
    super(data.error || `HTTP ${status}`);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = data.code || 'ERROR';
    this.messageId = data.messageId || data.error;
    this.messageEn = data.messageEn || data.error;
    this.data = data;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  formData?: FormData;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

export async function apiFetch<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, formData, signal, headers: extraHeaders } = opts;
  const url = `${API_BASE}${path}`;
  const headers: Record<string, string> = { Accept: 'application/json', ...(extraHeaders || {}) };
  let payload: BodyInit | undefined;
  if (formData) {
    payload = formData; // browser sets multipart boundary
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'include',
      headers,
      body: payload,
      signal,
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new ApiRequestError(0, {
      error: 'network',
      code: 'NETWORK',
      messageId: 'Tidak dapat terhubung ke server. Periksa koneksi internetmu.',
      messageEn: 'Cannot reach the server. Check your internet connection.',
    });
  }

  const contentType = res.headers.get('content-type') || '';
  let data: unknown = null;
  if (contentType.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else {
    const text = await res.text().catch(() => '');
    data = text ? { error: text } : null;
  }

  if (!res.ok) {
    const errData = (data && typeof data === 'object' ? data : { error: `HTTP ${res.status}` }) as ApiError & Record<string, unknown>;
    throw new ApiRequestError(res.status, errData);
  }
  return data as T;
}

export function uploadUrl(path: string): string {
  return `${API_BASE}${path}`;
}

/** Resolve the localized message from an ApiRequestError or generic error. */
export function errorMessage(err: unknown, lang: 'id' | 'en'): string {
  if (err instanceof ApiRequestError) {
    if (err.status === 0) {
      return lang === 'en' ? 'Cannot reach the server. Check your internet connection.' : 'Tidak dapat terhubung ke server. Periksa koneksi internetmu.';
    }
    return lang === 'en' ? err.messageEn || err.message : err.messageId || err.message;
  }
  if (err instanceof Error) return err.message;
  return lang === 'en' ? 'Something went wrong.' : 'Terjadi kesalahan.';
}
