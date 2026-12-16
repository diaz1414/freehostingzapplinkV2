/** Small shared utilities for the backend. */

export function prorate(value: number, percent: number): number {
  return Math.floor((value * percent) / 100);
}

export function nowSql(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

export function formatSqlDate(date = new Date()): string {
  return date.toISOString().replace('T', ' ').slice(0, 19);
}

export function safeJsonParse<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
