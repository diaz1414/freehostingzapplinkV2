import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(scryptCb) as (password: string | Buffer, salt: string | Buffer, keylen: number, options: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>;
import { env, SESSION_TTL_SECONDS } from './config';

/* ───────────── Password hashing (scrypt, fixed-parameter) ───────────── */

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LEN = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, KEY_LEN, SCRYPT_PARAMS);
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const [scheme, salt, hashHex] = stored.split('$');
    if (scheme !== 'scrypt' || !salt || !hashHex) return false;
    const expected = Buffer.from(hashHex, 'hex');
    const derived = await scrypt(password, salt, expected.length, SCRYPT_PARAMS);
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/** Encrypt external credentials before persisting them in SQLite. */
export function encryptSecret(value: string): string {
  const key = createHash('sha256').update(env.appSecret).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `enc:v1:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSecret(value: string): string {
  const [prefix, version, ivText, tagText, dataText] = value.split(':');
  if (prefix !== 'enc' || version !== 'v1' || !ivText || !tagText || !dataText) return value;
  const key = createHash('sha256').update(env.appSecret).digest();
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivText, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(dataText, 'base64url')), decipher.final()]).toString('utf8');
}

/* ───────────── Signed session token (HMAC-SHA256, cookie) ───────────── */

export interface SessionPayload {
  uid: number;
  iat: number;
  exp: number;
  v: number; // session version, bumped when password changes (simple revocation)
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

export function signSession(payload: SessionPayload): string {
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac('sha256', env.appSecret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySession(token: string | undefined | null): SessionPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = createHmac('sha256', env.appSecret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload || typeof payload.uid !== 'number' || typeof payload.exp !== 'number') return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function makeSessionToken(uid: number, v = 0): string {
  const now = Math.floor(Date.now() / 1000);
  return signSession({ uid, iat: now, exp: now + SESSION_TTL_SECONDS, v });
}

/* ───────────── Cookie helpers ───────────── */

export function parseCookies(header: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function sessionCookie(token: string, maxAge = SESSION_TTL_SECONDS): string {
  const secure = env.isProd ? '; Secure' : '';
  return `zpl_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function clearSessionCookie(): string {
  const secure = env.isProd ? '; Secure' : '';
  return `zpl_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function refCookie(code: string, maxAge = 60 * 60 * 24 * 30): string {
  const secure = env.isProd ? '; Secure' : '';
  return `zpl_ref=${encodeURIComponent(code)}; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function clearRefCookie(): string {
  const secure = env.isProd ? '; Secure' : '';
  return `zpl_ref=; Path=/; SameSite=Lax; Max-Age=0${secure}`;
}

/* ───────────── Random generators ───────────── */

const ALPHA_NUM = 'abcdefghijklmnopqrstuvwxyz0123456789';
const ALPHA_NUM_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomString(len: number, alphabet = ALPHA_NUM): string {
  let out = '';
  const bytes = randomBytes(len * 2);
  for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

export function randomIntSecure(min: number, max: number): number {
  return randomInt(min, max + 1);
}

/** Strong 16-char password with mixed letters, digits, and symbols (no ambiguous chars). */
export function generateStrongPassword(len = 16): string {
  const lower = 'abcdefghjkmnpqrstuvwxyz';
  const upper = 'ABCDEFGHJKMNPQRSTUVWXYZ';
  const digits = '23456789';
  const symbols = '!@#$%&*?-_';
  const all = lower + upper + digits + symbols;
  const base = [lower[randomIntSecure(0, lower.length - 1)], upper[randomIntSecure(0, upper.length - 1)], digits[randomIntSecure(0, digits.length - 1)], symbols[randomIntSecure(0, symbols.length - 1)]];
  while (base.length < len) base.push(all[randomIntSecure(0, all.length - 1)]);
  // Fisher–Yates shuffle
  for (let i = base.length - 1; i > 0; i--) {
    const j = randomIntSecure(0, i);
    [base[i], base[j]] = [base[j], base[i]];
  }
  return base.join('');
}

/** Per-user Pterodactyl identities: `<user>_<4chars>` and `<user>@zapplink.cv`. */
export function sanitizePteroLocalPart(username: string): string {
  const clean = username.toLowerCase().replace(/[^a-z0-9]/g, '');
  return clean.length >= 3 ? clean.slice(0, 20) : `user${clean || randomString(3)}`.slice(0, 20);
}

export function generateReferralCode(username: string): string {
  const prefix = username.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 5).padEnd(3, 'Z');
  return `${prefix}${randomString(5, ALPHA_NUM_UPPER)}`;
}

/** Validated helper exposed for index.ts imports (kept trivial to avoid api drift). */
export function clientFingerprintHashSafe(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const t = raw.trim().toLowerCase();
  return /^[a-f0-9]{64}$/.test(t) ? t : null;
}

export function fingerprintHash(input: string): string {
  return createHash('sha256').update(`zpl-fp:${input}`).digest('hex');
}

export function shortHash(input: string, len = 16): string {
  return createHash('sha256').update(input).digest('hex').slice(0, len);
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  const shown = local.slice(0, 2);
  return `${shown}${'*'.repeat(Math.max(2, local.length - 2))}@${domain}`;
}

export function maskIp(ip: string | null | undefined): string {
  if (!ip) return '—';
  if (ip.includes('.')) {
    const parts = ip.split('.');
    return `${parts[0]}.${parts[1]}.${parts[2]}.x`;
  }
  return ip.slice(0, 10) + '…';
}
