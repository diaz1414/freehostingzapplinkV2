import { getDb, withTransaction } from '../db';
import { Errors, json, readJson, sanitizeText } from '../http';
import { readPublicSettings, writeSettings, type AdminSettingsInput } from '../settings';
import {
  listAllEggMappings,
  mapAdminUser,
  mapAnnouncement,
  mapDeployment,
  mapEggMapping,
  mapFingerprintLog,
  mapReferralRow,
  mapTicket,
  toSessionUser,
  findUserById,
  type UserRow,
} from '../auth';
import { retryProvisionPterodactylUser } from '../services/pteroProvisioning';
import * as Ptero from '../pterodactyl';
import { deployServer } from '../services/deploy';
import { listAllTickets } from '../services/tickets';
import { maskEmail } from '../security';
import { validateServerName } from '@shared/validation';
import type { AdminUserDetail, AdminUserRow, FingerprintLogRow } from '@shared/types';
import { createLogger } from '../logger';

const log = createLogger('admin-routes');

/* ───────────── Overview / diagnostics ───────────── */

export async function handleAdminOverview(): Promise<Response> {
  const db = getDb();
  const count = (sql: string) => db.query<{ c: number }, []>(sql).get()?.c ?? 0;
  const settings = readPublicSettings();
  let pteroTest: { ok: boolean; message: string; nodes?: number } = { ok: false, message: 'Belum dikonfigurasi.' };
  if (settings.pteroConfigured) pteroTest = await Ptero.testConnection();
  return json({
    settings,
    pteroTest,
    stats: {
      users: count('SELECT COUNT(*) AS c FROM users'),
      admins: count("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'"),
      banned: count('SELECT COUNT(*) AS c FROM users WHERE is_banned = 1'),
      deployments: count('SELECT COUNT(*) AS c FROM deployments'),
      ticketsOpen: count("SELECT COUNT(*) AS c FROM tickets WHERE status = 'open'"),
      ticketsClosed: count("SELECT COUNT(*) AS c FROM tickets WHERE status = 'closed'"),
      referralsValid: count("SELECT COUNT(*) AS c FROM referrals WHERE status = 'valid'"),
      referralsFlagged: count("SELECT COUNT(*) AS c FROM referrals WHERE status = 'flagged'"),
      totalXoin: (db.query<{ s: number }, []>('SELECT COALESCE(SUM(xoin_balance),0) AS s FROM users').get()?.s ?? 0),
    },
  });
}

export async function handlePteroTest(): Promise<Response> {
  const s = readPublicSettings();
  if (!s.pteroConfigured) return json({ ok: false, message: 'Pterodactyl belum dikonfigurasi (Panel URL + API Key).' }, { status: 400 });
  Ptero.invalidateEggCache();
  const result = await Ptero.testConnection();
  return json(result, { status: result.ok ? 200 : 502 });
}

export async function handlePteroNodes(): Promise<Response> {
  try {
    const nodes = await Ptero.listFreeAllocationCounts();
    return json({ nodes });
  } catch (err) {
    return json({ nodes: [], error: err instanceof Error ? err.message : 'Gagal membaca node' }, { status: 502 });
  }
}

/**
 * GET /api/admin/ptero/egg/:eggId       → auto-detect nest + docker_image + startup + env
 * GET /api/admin/ptero/egg/:eggId?nest=N → prefer nest N, still falls back to scanning
 *
 * Powers the "Auto-detect" button in Admin → Runtime / Egg: the admin types only
 * the Egg ID and the panel resolves everything Pterodactyl requires at deploy
 * time (real nest id, a docker image from the egg's docker_images map, the
 * startup command and default environment variables).
 */
export async function handlePteroEggLookup(eggId: number, nestId?: number): Promise<Response> {
  const s = readPublicSettings();
  if (!s.pteroConfigured) return json({ ok: false, error: 'Pterodactyl belum dikonfigurasi (Panel URL + API Key).' }, { status: 400 });
  if (!Number.isInteger(eggId) || eggId <= 0) return json({ ok: false, error: 'Egg ID harus bilangan bulat positif.' }, { status: 400 });
  try {
    const lookup = await Ptero.findEggAuto(eggId, nestId && Number.isInteger(nestId) && nestId > 0 ? nestId : undefined);
    if (!lookup) {
      return json({ ok: false, error: `Egg ${eggId} tidak ditemukan di nest mana pun.` }, { status: 404 });
    }
    const { egg, nestId: realNestId, nestWasAutoDiscovered } = lookup;
    return json({
      ok: true,
      eggId: egg.id,
      name: egg.name,
      nestId: realNestId,
      nestWasAutoDiscovered,
      dockerImage: Ptero.eggDockerImage(egg),
      dockerImages: egg.docker_images || (egg.docker_image ? { [egg.docker_image]: egg.docker_image } : {}),
      startup: egg.startup || '',
      description: egg.description || '',
      environment: Ptero.eggDefaultEnvironment(egg),
    });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : 'Gagal membaca egg' }, { status: 502 });
  }
}

/** GET /api/admin/ptero/nests → list nests (for the admin UI helper). */
export async function handlePteroNests(): Promise<Response> {
  const s = readPublicSettings();
  if (!s.pteroConfigured) return json({ nests: [], error: 'Pterodactyl belum dikonfigurasi.' }, { status: 400 });
  try {
    const nests = await Ptero.listNests();
    return json({ nests });
  } catch (err) {
    return json({ nests: [], error: err instanceof Error ? err.message : 'Gagal membaca nest' }, { status: 502 });
  }
}

/* ───────────── Settings ───────────── */

export function handleGetSettings(): Response {
  // Never leak the API key; only whether it is set.
  const s = readPublicSettings();
  const db = getDb();
  const apiKey = db.query<{ value: string }, []>("SELECT value FROM settings WHERE key = 'ptero_api_key'").get()?.value || '';
  return json({
    settings: {
      ...s,
      pteroApiKeySet: Boolean(apiKey),
      pteroApiKeyHint: apiKey ? `${apiKey.slice(0, 6)}…${apiKey.slice(-4)}` : '',
      paidLifecycleApiKeySet: Boolean(db.query<{ value: string }, []>("SELECT value FROM settings WHERE key = 'paid_lifecycle_api_key'").get()?.value),
      pteroClientApiKeySet: Boolean(db.query<{ value: string }, []>("SELECT value FROM settings WHERE key = 'ptero_client_api_key'").get()?.value),
    },
  });
}

export async function handlePutSettings(req: Request): Promise<Response> {
  const patch = await readJson<AdminSettingsInput>(req, 128 * 1024);
  const safe: AdminSettingsInput = { ...patch };
  // Accept strings for ad code etc. without trimming newlines away
  if (typeof safe.adsterraCode === 'string') safe.adsterraCode = safe.adsterraCode.slice(0, 6000);
  if (typeof safe.adsterraScriptUrl === 'string') safe.adsterraScriptUrl = safe.adsterraScriptUrl.slice(0, 500);
  if (typeof safe.adBannerSlotId === 'string') safe.adBannerSlotId = safe.adBannerSlotId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  if (typeof safe.pteroApiKey === 'string' && safe.pteroApiKey.trim()) {
    safe.pteroApiKey = safe.pteroApiKey.trim();
  } else {
    delete safe.pteroApiKey;
  }
  if (typeof safe.pteroClientApiKey === 'string' && safe.pteroClientApiKey.trim()) {
    safe.pteroClientApiKey = safe.pteroClientApiKey.trim().slice(0, 300);
    // Validate against the panel URL that is about to be saved (or the current one).
    // This lets an admin fill Panel URL + keys in one save on a fresh install.
    const panelForValidation = (typeof safe.pteroPanelUrl === 'string' && safe.pteroPanelUrl.trim() ? safe.pteroPanelUrl.trim() : readPublicSettings().pteroPanelUrl).replace(/\/+$/, '');
    try { await Ptero.validateRootClientApiKey(safe.pteroClientApiKey, panelForValidation); }
    catch (err) { throw Errors.badRequest(`Client API key owner/admin tidak valid: ${err instanceof Error ? err.message : err}`, 'The owner/admin Client API key could not be verified.'); }
  } else {
    delete safe.pteroClientApiKey;
  }
  if (typeof safe.paidLifecycleApiKey === 'string') safe.paidLifecycleApiKey = safe.paidLifecycleApiKey.trim().slice(0, 300);
  const next = writeSettings(safe);
  Ptero.invalidateEggCache();
  log.info('Admin memperbarui system settings.');
  return json({ settings: next });
}

/* ───────────── Announcements ───────────── */

interface AnnouncementBody {
  titleId?: string;
  titleEn?: string;
  contentId?: string;
  contentEn?: string;
  isActive?: boolean;
}

export function handleListAnnouncements(all: boolean): Response {
  const rows = getDb()
    .query<Record<string, unknown>, []>(`SELECT * FROM announcements ${all ? '' : 'WHERE is_active = 1'} ORDER BY created_at DESC, id DESC`)
    .all()
    .map(mapAnnouncement);
  return json({ announcements: rows });
}

export async function handleCreateAnnouncement(req: Request): Promise<Response> {
  const b = await readJson<AnnouncementBody>(req);
  const titleId = sanitizeText(b.titleId || '', 140);
  const titleEn = sanitizeText(b.titleEn || b.titleId || '', 140);
  const contentId = sanitizeText(b.contentId || '', 2000);
  const contentEn = sanitizeText(b.contentEn || b.contentId || '', 2000);
  if (!titleId || !contentId) throw Errors.badRequest('Judul dan isi pengumuman wajib diisi.', 'Announcement title and content are required.');
  const res = getDb()
    .query('INSERT INTO announcements (title_id, title_en, content_id, content_en, is_active) VALUES (?, ?, ?, ?, ?)')
    .run(titleId, titleEn, contentId, contentEn, b.isActive === false ? 0 : 1);
  const row = getDb().query<Record<string, unknown>, [number]>('SELECT * FROM announcements WHERE id = ?').get(Number(res.lastInsertRowid))!;
  return json({ announcement: mapAnnouncement(row) }, { status: 201 });
}

export async function handleUpdateAnnouncement(req: Request, id: number): Promise<Response> {
  const existing = getDb().query<Record<string, unknown>, [number]>('SELECT * FROM announcements WHERE id = ?').get(id);
  if (!existing) throw Errors.notFound('Pengumuman tidak ditemukan.', 'Announcement not found.');
  const b = await readJson<AnnouncementBody>(req);
  const titleId = b.titleId !== undefined ? sanitizeText(b.titleId, 140) : (existing.title_id as string);
  const titleEn = b.titleEn !== undefined ? sanitizeText(b.titleEn, 140) : (existing.title_en as string);
  const contentId = b.contentId !== undefined ? sanitizeText(b.contentId, 2000) : (existing.content_id as string);
  const contentEn = b.contentEn !== undefined ? sanitizeText(b.contentEn, 2000) : (existing.content_en as string);
  const isActive = b.isActive !== undefined ? (b.isActive ? 1 : 0) : (existing.is_active as number);
  getDb()
    .query('UPDATE announcements SET title_id = ?, title_en = ?, content_id = ?, content_en = ?, is_active = ? WHERE id = ?')
    .run(titleId, titleEn, contentId, contentEn, isActive, id);
  const row = getDb().query<Record<string, unknown>, [number]>('SELECT * FROM announcements WHERE id = ?').get(id)!;
  return json({ announcement: mapAnnouncement(row) });
}

export function handleDeleteAnnouncement(id: number): Response {
  const res = getDb().query('DELETE FROM announcements WHERE id = ?').run(id);
  if (res.changes === 0) throw Errors.notFound('Pengumuman tidak ditemukan.', 'Announcement not found.');
  return json({ ok: true });
}

/* ───────────── Egg mappings ───────────── */

interface EggBody {
  label?: string;
  pteroEggId?: number;
  pteroNestId?: number;
  dockerImage?: string | null;
  startupCmd?: string | null;
  /** Optional env overrides for the egg's variables (merged over egg defaults). */
  envJson?: Record<string, string> | null;
  descriptionId?: string;
  descriptionEn?: string;
  isActive?: boolean;
  sortOrder?: number;
}

/** Sanitize an env override map: valid identifier keys, string values, max 50 entries. */
function sanitizeEnvJson(input: unknown): string | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'string') {
    try {
      input = JSON.parse(input);
    } catch {
      return null;
    }
  }
  if (typeof input !== 'object' || Array.isArray(input)) return null;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (count >= 50) break;
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k)) continue;
    out[k] = String(v ?? '').slice(0, 300);
    count++;
  }
  return Object.keys(out).length > 0 ? JSON.stringify(out) : null;
}

export function handleListEggMappings(): Response {
  return json({ mappings: listAllEggMappings() });
}

function validateEggBody(b: EggBody): { label: string; egg: number; nest: number } {
  const label = sanitizeText(b.label || '', 60);
  if (label.length < 2) throw Errors.badRequest('Label runtime minimal 2 karakter.', 'Runtime label must be at least 2 characters.');
  const egg = Number(b.pteroEggId);
  const nest = Number(b.pteroNestId);
  if (!Number.isInteger(egg) || egg <= 0) throw Errors.badRequest('Pterodactyl Egg ID harus angka positif.', 'Pterodactyl Egg ID must be a positive number.');
  // Nest boleh 0 / kosong — artinya "deteksi otomatis dari Egg ID" saat deploy
  // (findEggAuto menelusuri semua nest) atau lewat tombol Auto-detect di admin.
  if (b.pteroNestId !== undefined && b.pteroNestId !== null && String(b.pteroNestId) !== '' && (!Number.isInteger(nest) || nest < 0)) {
    throw Errors.badRequest('Pterodactyl Nest ID harus angka 0 (auto) atau positif.', 'Pterodactyl Nest ID must be 0 (auto) or a positive number.');
  }
  return { label, egg, nest: Number.isInteger(nest) && nest > 0 ? nest : 0 };
}

export async function handleCreateEggMapping(req: Request): Promise<Response> {
  const b = await readJson<EggBody>(req);
  const { label, egg, nest } = validateEggBody(b);
  const res = getDb()
    .query(
      `INSERT INTO egg_mappings (label, ptero_egg_id, ptero_nest_id, docker_image, startup_cmd, env_json, description_id, description_en, is_active, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      label,
      egg,
      nest,
      sanitizeText(b.dockerImage || '', 200) || null,
      sanitizeText(b.startupCmd || '', 400) || null,
      sanitizeEnvJson(b.envJson),
      sanitizeText(b.descriptionId || '', 300),
      sanitizeText(b.descriptionEn || '', 300),
      b.isActive === false ? 0 : 1,
      Number.isFinite(Number(b.sortOrder)) ? Math.trunc(Number(b.sortOrder)) : 0,
    );
  const row = getDb().query<Record<string, unknown>, [number]>('SELECT * FROM egg_mappings WHERE id = ?').get(Number(res.lastInsertRowid))!;
  Ptero.invalidateEggCache();
  return json({ mapping: mapEggMapping(row) }, { status: 201 });
}

export async function handleUpdateEggMapping(req: Request, id: number): Promise<Response> {
  const existing = getDb().query<Record<string, unknown>, [number]>('SELECT * FROM egg_mappings WHERE id = ?').get(id);
  if (!existing) throw Errors.notFound('Mapping tidak ditemukan.', 'Mapping not found.');
  const b = await readJson<EggBody>(req);
  const { label, egg, nest } = validateEggBody({
    label: b.label ?? (existing.label as string),
    pteroEggId: b.pteroEggId ?? (existing.ptero_egg_id as number),
    pteroNestId: b.pteroNestId ?? (existing.ptero_nest_id as number),
  });
  getDb()
    .query(
      `UPDATE egg_mappings SET label = ?, ptero_egg_id = ?, ptero_nest_id = ?, docker_image = ?, startup_cmd = ?, env_json = ?, description_id = ?, description_en = ?, is_active = ?, sort_order = ? WHERE id = ?`,
    )
    .run(
      label,
      egg,
      nest,
      b.dockerImage !== undefined ? sanitizeText(b.dockerImage || '', 200) || null : (existing.docker_image as string | null),
      b.startupCmd !== undefined ? sanitizeText(b.startupCmd || '', 400) || null : (existing.startup_cmd as string | null),
      b.envJson !== undefined ? sanitizeEnvJson(b.envJson) : ((existing.env_json as string | null) ?? null),
      b.descriptionId !== undefined ? sanitizeText(b.descriptionId, 300) : (existing.description_id as string),
      b.descriptionEn !== undefined ? sanitizeText(b.descriptionEn, 300) : (existing.description_en as string),
      b.isActive !== undefined ? (b.isActive ? 1 : 0) : (existing.is_active as number),
      b.sortOrder !== undefined && Number.isFinite(Number(b.sortOrder)) ? Math.trunc(Number(b.sortOrder)) : (existing.sort_order as number),
      id,
    );
  const row = getDb().query<Record<string, unknown>, [number]>('SELECT * FROM egg_mappings WHERE id = ?').get(id)!;
  Ptero.invalidateEggCache();
  return json({ mapping: mapEggMapping(row) });
}

export function handleDeleteEggMapping(id: number): Response {
  const res = getDb().query('DELETE FROM egg_mappings WHERE id = ?').run(id);
  if (res.changes === 0) throw Errors.notFound('Mapping tidak ditemukan.', 'Mapping not found.');
  Ptero.invalidateEggCache();
  return json({ ok: true });
}

/* ───────────── Admin free server creation ───────────── */

export async function handleAdminCreateServer(req: Request, admin: UserRow): Promise<Response> {
  const body = await readJson<{ serverName?: string; eggMappingId?: number; nodeId?: number; userId?: number }>(req);
  const serverName = sanitizeText(body.serverName || '', 60);
  const issue = validateServerName(serverName);
  if (issue) throw Errors.badRequest(issue.messageId, issue.messageEn, { field: 'serverName' });
  const eggMappingId = Number(body.eggMappingId);
  if (!Number.isInteger(eggMappingId) || eggMappingId <= 0) throw Errors.badRequest('Pilih runtime terlebih dahulu.', 'Choose a runtime first.', { field: 'eggMappingId' });

  // Admin may deploy for another user (optional). Default = self.
  let target: UserRow | undefined = admin;
  if (body.userId && Number(body.userId) !== admin.id) {
    const other = findUserById(Number(body.userId));
    if (!other) throw Errors.notFound('User target tidak ditemukan.', 'Target user not found.');
    target = other;
  }
  // Admins bypass slot checks; deployServer handles `role === 'admin'` as unlimited.
  const actorForDeploy: UserRow = { ...target, role: 'admin' };
  const deployment = await deployServer(actorForDeploy, {
    serverName,
    eggMappingId,
    nodeId: body.nodeId ? Number(body.nodeId) : undefined,
  });
  log.info(`Admin #${admin.id} membuat server '${serverName}' untuk user #${target.id}`);
  return json({ deployment }, { status: 201 });
}

/* ───────────── Users & anti-farming inspector ───────────── */

export function handleListUsers(url: URL): Response {
  const db = getDb();
  const q = sanitizeText(url.searchParams.get('q') || '', 80).toLowerCase();
  const filter = url.searchParams.get('filter') || '';
  const rows = db
    .query<Record<string, unknown>, []>(
      `SELECT u.*, (SELECT COUNT(*) FROM deployments d WHERE d.user_id = u.id) AS deployments_count
       FROM users u ORDER BY u.created_at DESC, u.id DESC LIMIT 500`,
    )
    .all();
  let users = rows.map((r) => mapAdminUser(r as unknown as UserRow & { deployments_count: number }));
  if (q) {
    users = users.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.pteroUsername || '').toLowerCase().includes(q) ||
        (u.lastIp || '').includes(q),
    );
  }
  if (filter === 'admin') users = users.filter((u) => u.role === 'admin');
  if (filter === 'banned') users = users.filter((u) => u.isBanned);
  if (filter === 'flagged') users = users.filter((u) => Boolean(u.flagReason));
  if (filter === 'unprovisioned') users = users.filter((u) => !u.pteroUserId && u.role !== 'admin');
  return json({ users });
}

export function handleUserDetail(userId: number): Response {
  const db = getDb();
  const row = db
    .query<Record<string, unknown>, [number]>(
      `SELECT u.*, (SELECT COUNT(*) FROM deployments d WHERE d.user_id = u.id) AS deployments_count FROM users u WHERE u.id = ?`,
    )
    .get(userId);
  if (!row) throw Errors.notFound('User tidak ditemukan.', 'User not found.');
  const user = mapAdminUser(row as unknown as UserRow & { deployments_count: number });
  const deployments = db
    .query<Record<string, unknown>, [number]>('SELECT * FROM deployments WHERE user_id = ? ORDER BY created_at DESC, id DESC')
    .all(userId)
    .map(mapDeployment);
  const referrals = db
    .query<Record<string, unknown>, [number]>(
      `SELECT r.*, u.username AS referred_username, u.email AS referred_email
       FROM referrals r JOIN users u ON u.id = r.referred_user_id WHERE r.referrer_user_id = ? ORDER BY r.created_at DESC LIMIT 100`,
    )
    .all(userId)
    .map((r) => mapReferralRow({ ...r, referred_email_masked: maskEmail(String(r.referred_email || '')) }));
  const logs = db
    .query<Record<string, unknown>, [number]>(
      `SELECT l.*, u.username FROM fingerprint_logs l LEFT JOIN users u ON u.id = l.user_id WHERE l.user_id = ? ORDER BY l.id DESC LIMIT 100`,
    )
    .all(userId)
    .map(mapFingerprintLog);
  const ticketsCount = db.query<{ c: number }, [number]>('SELECT COUNT(*) AS c FROM tickets WHERE user_id = ?').get(userId)?.c ?? 0;
  const detail: AdminUserDetail = { user, deployments, referrals, fingerprintLogs: logs, ticketsCount };
  return json(detail);
}

export async function handleUpdateUser(req: Request, admin: UserRow, userId: number): Promise<Response> {
  const target = findUserById(userId);
  if (!target) throw Errors.notFound('User tidak ditemukan.', 'User not found.');
  const b = await readJson<{
    role?: 'user' | 'admin';
    xoinBalance?: number;
    maxSlots?: number;
    isBanned?: boolean;
    flagReason?: string | null;
    password?: string;
  }>(req);

  const db = getDb();
  if (target.id === admin.id && b.role === 'user') {
    throw Errors.badRequest('Kamu tidak bisa menurunkan role akunmu sendiri.', 'You cannot demote your own account.');
  }
  if (target.id === admin.id && b.isBanned === true) {
    throw Errors.badRequest('Kamu tidak bisa memblokir akunmu sendiri.', 'You cannot ban your own account.');
  }
  withTransaction(() => {
    if (b.role === 'user' || b.role === 'admin') db.query('UPDATE users SET role = ? WHERE id = ?').run(b.role, userId);
    if (b.xoinBalance !== undefined && Number.isFinite(Number(b.xoinBalance))) {
      db.query('UPDATE users SET xoin_balance = ? WHERE id = ?').run(Math.max(0, Math.trunc(Number(b.xoinBalance))), userId);
    }
    if (b.maxSlots !== undefined && Number.isFinite(Number(b.maxSlots))) {
      db.query('UPDATE users SET max_slots = ? WHERE id = ?').run(Math.max(1, Math.trunc(Number(b.maxSlots))), userId);
    }
    if (b.isBanned !== undefined) db.query('UPDATE users SET is_banned = ? WHERE id = ?').run(b.isBanned ? 1 : 0, userId);
    if (b.flagReason !== undefined) db.query('UPDATE users SET flag_reason = ? WHERE id = ?').run(b.flagReason ? sanitizeText(b.flagReason, 300) : null, userId);
  });
  if (b.password && typeof b.password === 'string' && b.password.length >= 8) {
    const { hashPassword } = await import('../security');
    const hash = await hashPassword(b.password);
    db.query('UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?').run(hash, userId);
  }
  const fresh = findUserById(userId)!;
  log.info(`Admin #${admin.id} memperbarui user #${userId}.`);
  return json({ user: toSessionUser(fresh) });
}

export async function handleReprovisionUser(userId: number): Promise<Response> {
  const target = findUserById(userId);
  if (!target) throw Errors.notFound('User tidak ditemukan.', 'User not found.');
  const result = await retryProvisionPterodactylUser(userId);
  const fresh = findUserById(userId)!;
  return json({ provisioning: result, user: toSessionUser(fresh) });
}

export function handleFingerprintLogs(url: URL): Response {
  const userId = Number(url.searchParams.get('userId') || 0);
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') || 150)));
  const rows = userId
    ? getDb()
      .query<Record<string, unknown>, [number, number]>(
        `SELECT l.*, u.username FROM fingerprint_logs l LEFT JOIN users u ON u.id = l.user_id WHERE l.user_id = ? ORDER BY l.id DESC LIMIT ?`,
      )
      .all(userId, limit)
    : getDb()
      .query<Record<string, unknown>, [number]>(
        `SELECT l.*, u.username FROM fingerprint_logs l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT ?`,
      )
      .all(limit);
  const logs: FingerprintLogRow[] = rows.map(mapFingerprintLog);
  return json({ logs });
}

export function handleAllReferrals(url: URL): Response {
  const status = url.searchParams.get('status');
  const where = status === 'valid' || status === 'flagged' ? 'WHERE r.status = ?' : '';
  const sql = `SELECT r.*, u.username AS referred_username, u.email AS referred_email, ru.username AS referrer_username
               FROM referrals r
               JOIN users u ON u.id = r.referred_user_id
               JOIN users ru ON ru.id = r.referrer_user_id
               ${where}
               ORDER BY r.created_at DESC LIMIT 300`;
  const rows = status === 'valid' || status === 'flagged'
    ? getDb().query<Record<string, unknown>, [string]>(sql).all(status)
    : getDb().query<Record<string, unknown>, []>(sql).all();
  return json({
    referrals: rows.map((r) => ({
      ...mapReferralRow(r),
      referrerUsername: r.referrer_username as string,
      referredEmailMasked: maskEmail(String(r.referred_email || '')),
    })),
  });
}

export function handleAdminTicketsSummary(): Response {
  return json({ tickets: listAllTickets() });
}

export function handleAdminDeployments(url: URL): Response {
  const limit = Math.min(300, Math.max(1, Number(url.searchParams.get('limit') || 100)));
  const rows = getDb()
    .query<Record<string, unknown>, [number]>(
      `SELECT d.*, u.username FROM deployments d JOIN users u ON u.id = d.user_id ORDER BY d.created_at DESC, d.id DESC LIMIT ?`,
    )
    .all(limit);
  return json({ deployments: rows.map(mapDeployment) });
}

export { mapTicket };
