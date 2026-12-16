import { getDb } from '../db';
import * as Ptero from '../pterodactyl';
import { encryptSecret } from '../security';
import {
  clearRefCookie,
  clearSessionCookie,
} from '../security';
import {
  clientFingerprintHash,
  logFingerprint,
} from '../services/antiFarming';
import { registerUser } from '../services/registration';
import {
  Errors,
  json,
  readJson,
  getClientIp,
  sanitizeText,
} from '../http';
import {
  COOKIE_REF,
} from '../config';
import {
  findUserByEmail,
  findUserByDiscordId,
  findUserByUsername,
  refCodeFromRequest,
  sessionUserFromRequest,
  toSessionUser,
  type UserRow,
} from '../auth';
import { hashPassword, verifyPassword, makeSessionToken, sessionCookie } from '../security';
import { validateEmail, validatePassword, validateUsername } from '@shared/validation';
import { createLogger } from '../logger';

const log = createLogger('auth-routes');

export function setSessionResponse(user: UserRow, extraHeaders: HeadersInit = {}): Response {
  const token = makeSessionToken(user.id, user.session_version);
  const headers = new Headers(extraHeaders);
  headers.append('Set-Cookie', sessionCookie(token));
  headers.append('Set-Cookie', clearRefCookie());
  return json({ user: toSessionUser(user) }, { headers });
}

interface RegisterBody {
  username?: string;
  email?: string;
  password?: string;
  fingerprint?: string;
  referralCode?: string;
  language?: 'id' | 'en';
}

interface LoginBody {
  identifier?: string; // username or email
  email?: string;
  username?: string;
  password?: string;
  fingerprint?: string;
  referralCode?: string;
}

interface AppServer {
  requestIP?: (r: Request) => { address: string } | null;
}

export async function handleRegister(req: Request, server?: AppServer): Promise<Response> {
  const body = await readJson<RegisterBody>(req);
  const username = sanitizeText(body.username || '', 32);
  const email = sanitizeText(body.email || '', 190).toLowerCase();
  const password = body.password || '';

  const issues = [validateUsername(username), validateEmail(email), validatePassword(password)].filter(Boolean);
  if (issues.length > 0) {
    const first = issues[0]!;
    throw Errors.badRequest(first.messageId, first.messageEn, { field: first.field });
  }

  const passwordHash = await hashPassword(password);
  const ip = getClientIp(req, server);
  const referralCode = (body.referralCode || refCodeFromRequest(req) || '').trim().toUpperCase() || null;

  const result = await registerUser({
    username,
    email,
    passwordHash,
    ip,
    rawFingerprint: body.fingerprint || null,
    referralCode,
    language: body.language === 'en' ? 'en' : 'id',
  });

  log.info(`Register OK: ${username} (#${result.user.id})`);
  const headers = new Headers();
  headers.append('Set-Cookie', clearRefCookie());
  return setSessionResponse(result.user, headers);
}

export async function handleLogin(req: Request, server?: AppServer): Promise<Response> {
  const body = await readJson<LoginBody>(req);
  const identifier = sanitizeText(body.identifier || body.email || body.username || '', 190);
  const password = body.password || '';
  if (!identifier || !password) {
    throw Errors.badRequest('Email/username dan password wajib diisi.', 'Email/username and password are required.');
  }

  const user = identifier.includes('@') ? findUserByEmail(identifier) : findUserByUsername(identifier);
  const genericFail = Errors.unauthorized('Kredensial salah. Periksa kembali email/username dan password.', 'Invalid credentials. Check your email/username and password.');
  if (!user || !user.password_hash) throw genericFail;
  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) throw genericFail;

  if (user.is_banned) {
    throw Errors.forbidden(
      `Akun kamu diblokir${user.flag_reason ? `: ${user.flag_reason}` : ''}. Hubungi admin lewat tiket bila ini keliru.`,
      `Your account is banned${user.flag_reason ? `: ${user.flag_reason}` : ''}. Contact an admin via a ticket if this was a mistake.`,
    );
  }

  const ip = getClientIp(req, server);
  const fp = clientFingerprintHash(body.fingerprint || null);
  getDb().query('UPDATE users SET last_ip = ?, device_fingerprint = COALESCE(?, device_fingerprint) WHERE id = ?').run(ip, fp, user.id);
  logFingerprint({ userId: user.id, eventType: 'login', ip, fingerprint: fp, riskScore: 0, notes: 'login ok' });

  // Optional: a pending referral clicked on this browser after login is not
  // applied retroactively for existing accounts (anti-abuse). New users only.
  const fresh = getDb().query<UserRow, [number]>('SELECT * FROM users WHERE id = ?').get(user.id);
  if (!fresh) throw Errors.server('User hilang.', 'User disappeared.');
  return setSessionResponse(fresh);
}

export function handleLogout(): Response {
  const headers = new Headers();
  headers.append('Set-Cookie', clearSessionCookie());
  headers.append('Set-Cookie', clearRefCookie());
  return json({ ok: true }, { headers });
}

/** Track referral link click, set the ref cookie if the visitor is not the referrer. */
export function handleReferralClick(code: string, req: Request, server?: AppServer): Response {
  const db = getDb();
  const referrer = db
    .query<{ id: number; device_fingerprint: string | null; last_ip: string | null }, [string]>(
      'SELECT id, device_fingerprint, last_ip FROM users WHERE referral_code = ? COLLATE NOCASE',
    )
    .get(code);
  if (!referrer) {
    return json({ ok: false, code: 'INVALID_CODE' }, { status: 404 });
  }
  const ip = getClientIp(req, server);
  const fpRaw = new URL(req.url).searchParams.get('fp') || null;
  const fp = clientFingerprintHash(fpRaw);
  const ua = (req.headers.get('user-agent') || '').slice(0, 300);

  // Avoid inflating click counts from the referrer's own browser hitting the link.
  const selfClick = Boolean((fp && referrer.device_fingerprint === fp) || referrer.last_ip === ip);
  if (referrer && !selfClick) {
    db.query('INSERT INTO referral_clicks (referrer_user_id, visitor_ip, device_fingerprint, user_agent) VALUES (?, ?, ?, ?)').run(
      referrer.id,
      ip,
      fp,
      ua,
    );
  }
  const headers = new Headers();
  headers.append('Set-Cookie', `zpl_ref=${encodeURIComponent(code.toUpperCase())}; Path=/; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`);
  return json({ ok: true, code: code.toUpperCase(), recorded: Boolean(referrer && !selfClick) }, { headers });
}

/** GET /api/auth/discord — redirect to Discord authorize URL. */
export function handleDiscordStart(req: Request): Response {
  const url = new URL(req.url);
  const clientId = (process.env.DISCORD_CLIENT_ID || '').trim();
  const secret = (process.env.DISCORD_CLIENT_SECRET || '').trim();
  const redirectUri = (process.env.DISCORD_REDIRECT_URI || `${url.origin}/api/auth/discord/callback`).trim();
  if (!clientId || !secret) {
    const target = new URL('/auth', url.origin);
    target.searchParams.set('discord', 'unconfigured');
    return Response.redirect(target.toString(), 302);
  }
  const state = crypto.randomUUID().replace(/-/g, '');
  // If the visitor is signed in, the connect flow will LINK the Discord account
  // to the current user and return to /dashboard/settings instead of signing
  // them in as a different account.
  const signedIn = Boolean(sessionUserFromRequest(req));
  const link = url.searchParams.get('link') === '1';
  const stateCookie = `zpl_discord_state=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`;
  const linkCookie = link || signedIn ? `; zpl_discord_link=${link ? '1' : '0'}; Path=/; SameSite=Lax; Max-Age=600` : '';
  const returnTo = url.searchParams.get('return') === 'settings' ? '/dashboard/settings' : '/dashboard';
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'identify email',
    state,
    prompt: 'consent',
  });
  const headers = new Headers();
  headers.append('Set-Cookie', stateCookie);
  if (linkCookie) headers.append('Set-Cookie', `zpl_discord_return=${encodeURIComponent(returnTo)}; Path=/; SameSite=Lax; Max-Age=600`);
  headers.set('Location', `https://discord.com/oauth2/authorize?${params.toString()}`);
  return new Response(null, { status: 302, headers });
}

/** GET /api/auth/discord/callback — exchange code, create/link user, set session. */
export async function handleDiscordCallback(req: Request, server?: AppServer): Promise<Response> {
  const url = new URL(req.url);
  const appBase = process.env.APP_URL || url.origin;
  const cookieHeader = req.headers.get('cookie') || '';
  // When the flow was started from the dashboard (signed in / link=1), the
  // callback links Discord to the CURRENT user and lands back on Settings.
  const isLinkFlow = /(?:^|;\s*)zpl_discord_link=(?:1|0)(?:;|$)/.test(cookieHeader) && Boolean(sessionUserFromRequest(req));
  const returnCookie = /(?:^|;\s*)zpl_discord_return=([^;]+)/.exec(cookieHeader);
  const returnTo = returnCookie ? decodeURIComponent(returnCookie[1]) : '/dashboard';
  const back = (params: Record<string, string>) => {
    const target = new URL(isLinkFlow ? '/dashboard/settings' : '/auth', appBase);
    for (const [k, v] of Object.entries(params)) target.searchParams.set(k, v);
    return Response.redirect(target.toString(), 302);
  };
  const clearStateCookies = (headers: Headers) => {
    headers.append('Set-Cookie', `zpl_discord_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    headers.append('Set-Cookie', `zpl_discord_link=; Path=/; SameSite=Lax; Max-Age=0`);
    headers.append('Set-Cookie', `zpl_discord_return=; Path=/; SameSite=Lax; Max-Age=0`);
  };

  const err = url.searchParams.get('error');
  if (err) return back({ discord: 'error', reason: err });

  const clientId = (process.env.DISCORD_CLIENT_ID || '').trim();
  const secret = (process.env.DISCORD_CLIENT_SECRET || '').trim();
  if (!clientId || !secret) return back({ discord: 'unconfigured' });

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code) return back({ discord: 'error', reason: 'missing_code' });

  // Validate state (cookie set by handleDiscordStart)
  const stateMatch = /zpl_discord_state=([^;]+)/.exec(cookieHeader);
  if (!state || !stateMatch || stateMatch[1] !== state) {
    return back({ discord: 'error', reason: 'state_mismatch' });
  }

  const redirectUri = (process.env.DISCORD_REDIRECT_URI || `${url.origin}/api/auth/discord/callback`).trim();

  let tokenJson: { access_token?: string; token_type?: string; scope?: string; error?: string };
  try {
    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: secret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
      }).toString(),
    });
    tokenJson = (await tokenRes.json()) as typeof tokenJson;
    if (!tokenRes.ok || !tokenJson.access_token) return back({ discord: 'error', reason: 'token_exchange' });
  } catch {
    return back({ discord: 'error', reason: 'token_exchange_failed' });
  }

  let profile: { id?: string; username?: string; email?: string | null; avatar?: string | null; verified?: boolean };
  try {
    const meRes = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    profile = (await meRes.json()) as typeof profile;
    if (!meRes.ok || !profile.id) return back({ discord: 'error', reason: 'profile_fetch' });
  } catch {
    return back({ discord: 'error', reason: 'profile_fetch_failed' });
  }

  const discordId = profile.id;
  const avatarUrl = profile.avatar ? `https://cdn.discordapp.com/avatars/${discordId}/${profile.avatar}.png?size=128` : null;
  const ip = getClientIp(req, server);
  const fp = clientFingerprintHash(url.searchParams.get('fp') || null);
  const db = getDb();

  // ── Link flow: a signed-in user is connecting Discord from Settings ──
  if (isLinkFlow) {
    const current = sessionUserFromRequest(req);
    if (!current) return back({ discord: 'error', reason: 'session_lost' });
    const taken = findUserByDiscordId(discordId);
    if (taken && taken.id !== current.id) {
      return back({ discord: 'error', reason: 'discord_already_linked' });
    }
    db.query('UPDATE users SET discord_id = ?, avatar_url = COALESCE(?, avatar_url) WHERE id = ?').run(discordId, avatarUrl, current.id);
    logFingerprint({ userId: current.id, eventType: 'discord_login', ip, fingerprint: fp, riskScore: 0, notes: 'discord connected from settings' });
    const headers = new Headers();
    clearStateCookies(headers);
    headers.set('Location', `${new URL(returnTo.startsWith('/') ? returnTo : '/dashboard/settings', appBase).toString()}?discord=linked`);
    return new Response(null, { status: 302, headers });
  }

  let user = findUserByDiscordId(discordId);
  if (!user) {
    // Try linking by email if Discord gave a verified email and an account exists.
    if (profile.email) {
      const byEmail = findUserByEmail(profile.email.toLowerCase());
      if (byEmail && !byEmail.discord_id) {
        db.query('UPDATE users SET discord_id = ?, avatar_url = COALESCE(?, avatar_url) WHERE id = ?').run(discordId, avatarUrl, byEmail.id);
        user = findUserByDiscordId(discordId);
      } else if (byEmail && byEmail.discord_id !== discordId) {
        return back({ discord: 'error', reason: 'email_conflict' });
      }
    }
  }

  if (!user) {
    // New account through Discord. Username may collide → append suffix.
    const base = (profile.username || `discord${discordId.slice(-4)}`).replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 16) || 'discord';
    let username = base.length >= 3 ? base : `${base}_user`;
    for (let i = 0; i < 8 && findUserByUsername(username); i++) username = `${base.slice(0, 14)}${Math.floor(1000 + Math.random() * 9000)}`;
    const email = (profile.email || `${discordId}@discord.zapplink.cv`).toLowerCase();
    const referralCode = refCodeFromRequest(req);

    const existing = findUserByEmail(email);
    if (existing && existing.discord_id !== discordId) return back({ discord: 'error', reason: 'email_conflict' });

    try {
      const passwordHash = await hashPassword(crypto.randomUUID() + crypto.randomUUID());
      const result = await registerUser({
        username,
        email,
        passwordHash,
        discordId,
        avatarUrl,
        ip,
        rawFingerprint: url.searchParams.get('fp') || null,
        referralCode,
      });
      user = result.user;
    } catch (e) {
      const reason = e instanceof Error ? e.message : 'register_failed';
      log.warn(`Discord register gagal: ${reason}`);
      return back({ discord: 'error', reason: 'register_failed' });
    }
  } else {
    if (user.is_banned) return back({ discord: 'banned' });
    db.query('UPDATE users SET last_ip = ?, device_fingerprint = COALESCE(?, device_fingerprint), avatar_url = COALESCE(?, avatar_url) WHERE id = ?').run(ip, fp, avatarUrl, user.id);
    logFingerprint({ userId: user.id, eventType: 'discord_login', ip, fingerprint: fp, riskScore: 0, notes: 'discord login ok' });
  }

  const fresh = user ? (db.query<UserRow, [number]>('SELECT * FROM users WHERE id = ?').get(user.id) ?? user) : null;
  if (!fresh) return back({ discord: 'error', reason: 'user_missing' });
  const token = makeSessionToken(fresh.id, fresh.session_version);
  const headers = new Headers();
  headers.append('Set-Cookie', sessionCookie(token));
  headers.append('Set-Cookie', clearRefCookie());
  clearStateCookies(headers);
  const target = new URL(returnTo.startsWith('/') ? returnTo : '/dashboard', appBase).toString();
  headers.set('Location', target);
  return new Response(null, { status: 302, headers });
}

export async function handleMe(req: Request): Promise<Response> {
  const row = sessionUserFromRequest(req);
  if (!row) return json({ user: null }, { status: 200 });
  return json({ user: toSessionUser(row) });
}

/** POST /api/auth/discord/disconnect — unlink the Discord account from the current user. */
export async function handleDiscordDisconnect(req: Request): Promise<Response> {
  const user = sessionUserFromRequest(req);
  if (!user) throw Errors.unauthorized();
  getDb().query('UPDATE users SET discord_id = NULL WHERE id = ?').run(user.id);
  const fresh = getDb().query<UserRow, [number]>('SELECT * FROM users WHERE id = ?').get(user.id);
  return json({ user: fresh ? toSessionUser(fresh) : null });
}

/** PATCH /api/dashboard/profile — language, password, avatar URL (validated). */
export async function handleUpdateProfile(req: Request, user: UserRow): Promise<Response> {
  const body = await readJson<{ language?: 'id' | 'en'; password?: string; currentPassword?: string; avatarUrl?: string | null; useDiscordAvatar?: boolean; pteroClientApiKey?: string }>(req);
  const db = getDb();
  if (typeof body.pteroClientApiKey === 'string' && body.pteroClientApiKey.trim()) {
    const key = body.pteroClientApiKey.trim();
    if (key.length > 300) throw Errors.badRequest('Client API key tidak valid.', 'Invalid Client API key.');
    if (!user.ptero_email) throw Errors.conflict('Akun Pterodactyl belum tersedia.', 'Your Pterodactyl account is not ready.');
    try { await Ptero.validateClientApiKey(key, user.ptero_email); }
    catch (err) { throw Errors.badRequest(`Client API key gagal diverifikasi: ${err instanceof Error ? err.message : err}`, 'Client API key verification failed.'); }
    db.query('UPDATE users SET ptero_client_api_key = ? WHERE id = ?').run(encryptSecret(key), user.id);
  }
  if (body.language === 'id' || body.language === 'en') {
    db.query('UPDATE users SET language = ? WHERE id = ?').run(body.language, user.id);
  }
  if (body.avatarUrl !== undefined) {
    const raw = typeof body.avatarUrl === 'string' ? body.avatarUrl.trim() : '';
    if (raw === '' || body.useDiscordAvatar) {
      db.query('UPDATE users SET avatar_url = ? WHERE id = ?').run(null, user.id);
    } else {
      // Only http(s) URLs are stored; data: URLs are never persisted (XSS / size).
      let ok = false;
      try {
        const u = new URL(raw);
        ok = u.protocol === 'https:' || u.protocol === 'http:';
      } catch {
        ok = false;
      }
      if (!ok || raw.length > 500) throw Errors.badRequest('URL avatar tidak valid (harus http/https).', 'Invalid avatar URL (must be http/https).', { field: 'avatarUrl' });
      db.query('UPDATE users SET avatar_url = ? WHERE id = ?').run(raw, user.id);
    }
  }
  let tokenBump: number | null = null;
  if (body.password) {
    if (!user.password_hash) {
      // Discord-only accounts may set a password without a current one.
      const issue = validatePassword(body.password);
      if (issue) throw Errors.badRequest(issue.messageId, issue.messageEn, { field: 'password' });
      const hash = await hashPassword(body.password);
      db.query('UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?').run(hash, user.id);
    } else {
      if (!body.currentPassword) throw Errors.badRequest('Password saat ini wajib diisi.', 'Current password is required.', { field: 'currentPassword' });
      const ok = await verifyPassword(body.currentPassword, user.password_hash);
      if (!ok) throw Errors.badRequest('Password saat ini salah.', 'Current password is incorrect.', { field: 'currentPassword' });
      const issue = validatePassword(body.password);
      if (issue) throw Errors.badRequest(issue.messageId, issue.messageEn, { field: 'password' });
      const hash = await hashPassword(body.password);
      db.query('UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?').run(hash, user.id);
      tokenBump = 1;
    }
  }
  const fresh = db.query<UserRow, [number]>('SELECT * FROM users WHERE id = ?').get(user.id);
  if (!fresh) throw Errors.notFound();
  const headers = new Headers();
  if (tokenBump) headers.append('Set-Cookie', sessionCookie(makeSessionToken(fresh.id, fresh.session_version)));
  return json({ user: toSessionUser(fresh) }, { headers });
}

export { COOKIE_REF };
