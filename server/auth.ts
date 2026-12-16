import type { Database } from 'bun:sqlite';
import { getDb } from './db';
import { COOKIE_SESSION, COOKIE_REF } from './config';
import { parseCookies, verifySession } from './security';
import { Errors, getClientIp } from './http';
import type { SessionUser, UserRole, Deployment, Announcement, EggMapping, ReferralRow, Ticket, TicketMessage, TicketAttachment, FingerprintLogRow, AdminUserRow } from '@shared/types';
import type { Lang } from '@shared/constants';

export interface UserRow {
  id: number;
  username: string;
  email: string;
  password_hash: string | null;
  discord_id: string | null;
  avatar_url: string | null;
  role: UserRole;
  language: Lang;
  xoin_balance: number;
  max_slots: number;
  used_slots: number;
  streak_days: number;
  completed_cycles: number;
  last_claim_date: string | null;
  referral_code: string;
  referred_by_user_id: number | null;
  ptero_user_id: number | null;
  ptero_username: string | null;
  ptero_email: string | null;
  ptero_password: string | null;
  ptero_client_api_key: string | null;
  is_banned: number;
  flag_reason: string | null;
  last_ip: string | null;
  device_fingerprint: string | null;
  session_version: number;
  created_at: string;
}

export function toSessionUser(row: UserRow): SessionUser {
  const isAdmin = row.role === 'admin';
  const availableSlots = isAdmin ? 'unlimited' : Math.max(0, row.max_slots - row.used_slots);
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    discordId: row.discord_id,
    avatarUrl: row.avatar_url,
    role: row.role,
    language: row.language,
    xoinBalance: row.xoin_balance,
    maxSlots: row.max_slots,
    usedSlots: row.used_slots,
    availableSlots,
    streakDays: row.streak_days,
    completedCycles: row.completed_cycles,
    lastClaimDate: row.last_claim_date,
    referralCode: row.referral_code,
    referredByUserId: row.referred_by_user_id,
    pteroUserId: row.ptero_user_id,
    pteroUsername: row.ptero_username,
    pteroEmail: row.ptero_email,
    pteroPassword: row.ptero_password,
    pteroClientApiKeySet: Boolean(row.ptero_client_api_key),
    isBanned: Boolean(row.is_banned),
    flagReason: row.flag_reason,
    createdAt: row.created_at,
  };
}

export function findUserById(id: number): UserRow | null {
  return getDb().query<UserRow, [number]>('SELECT * FROM users WHERE id = ?').get(id) ?? null;
}

export function findUserByUsername(username: string): UserRow | null {
  return getDb().query<UserRow, [string]>('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(username) ?? null;
}

export function findUserByEmail(email: string): UserRow | null {
  return getDb().query<UserRow, [string]>('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(email) ?? null;
}

export function findUserByDiscordId(discordId: string): UserRow | null {
  return getDb().query<UserRow, [string]>('SELECT * FROM users WHERE discord_id = ?').get(discordId) ?? null;
}

export function findUserByReferralCode(code: string): UserRow | null {
  return getDb().query<UserRow, [string]>('SELECT * FROM users WHERE referral_code = ? COLLATE NOCASE').get(code) ?? null;
}

export function sessionUserFromRequest(req: Request): UserRow | null {
  const cookies = parseCookies(req.headers.get('cookie'));
  const payload = verifySession(cookies[COOKIE_SESSION]);
  if (!payload) return null;
  const row = findUserById(payload.uid);
  if (!row) return null;
  if (row.session_version !== payload.v) return null;
  if (row.is_banned) return null;
  return row;
}

export function requireUser(req: Request): UserRow {
  const row = sessionUserFromRequest(req);
  if (!row) throw Errors.unauthorized();
  return row;
}

export function requireAdmin(req: Request): UserRow {
  const row = requireUser(req);
  if (row.role !== 'admin') throw Errors.forbidden('Halaman ini hanya untuk admin.', 'This area is admin-only.');
  return row;
}

export function refCodeFromRequest(req: Request): string | null {
  const cookies = parseCookies(req.headers.get('cookie'));
  const c = cookies[COOKIE_REF];
  return c && /^[A-Za-z0-9]{4,16}$/.test(c) ? c.toUpperCase() : null;
}

export function clientMeta(req: Request, server?: { requestIP?: (r: Request) => { address: string } | null }): { ip: string; ua: string } {
  return { ip: getClientIp(req, server), ua: (req.headers.get('user-agent') || '').slice(0, 300) };
}

/* ───────────── Row mappers ───────────── */

export function mapAnnouncement(r: Record<string, unknown>): Announcement {
  return {
    id: r.id as number,
    titleId: r.title_id as string,
    titleEn: r.title_en as string,
    contentId: r.content_id as string,
    contentEn: r.content_en as string,
    isActive: Boolean(r.is_active),
    createdAt: r.created_at as string,
  };
}

export function mapEggMapping(r: Record<string, unknown>): EggMapping {
  let envJson: Record<string, string> | null = null;
  if (typeof r.env_json === 'string' && r.env_json.trim()) {
    try {
      const parsed = JSON.parse(r.env_json);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const clean: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) clean[k] = String(v ?? '');
        }
        envJson = Object.keys(clean).length > 0 ? clean : null;
      }
    } catch {
      envJson = null;
    }
  }
  return {
    id: r.id as number,
    label: r.label as string,
    pteroEggId: r.ptero_egg_id as number,
    pteroNestId: r.ptero_nest_id as number,
    dockerImage: (r.docker_image as string) || null,
    startupCmd: (r.startup_cmd as string) || null,
    envJson,
    descriptionId: (r.description_id as string) || '',
    descriptionEn: (r.description_en as string) || '',
    isActive: Boolean(r.is_active),
    sortOrder: r.sort_order as number,
  };
}

export function mapDeployment(r: Record<string, unknown>): Deployment {
  return {
    id: r.id as number,
    userId: r.user_id as number,
    serverName: r.server_name as string,
    runtimeLabel: r.runtime_label as string,
    pteroEggId: r.ptero_egg_id as number,
    pteroServerId: (r.ptero_server_id as number) ?? null,
    pteroIdentifier: (r.ptero_identifier as string) ?? null,
    nodeId: r.node_id as number,
    nodeName: r.node_name as string,
    allocationId: r.allocation_id as number,
    allocationIp: r.allocation_ip as string,
    allocationPort: r.allocation_port as number,
    memoryMb: r.memory_mb as number,
    cpuPercent: r.cpu_percent as number,
    diskMb: r.disk_mb as number,
    createdAt: r.created_at as string,
    deletedAt: (r.deleted_at as string) ?? null,
    ...(r.username ? { username: r.username as string } : {}),
  };
}

export function mapReferralRow(r: Record<string, unknown>): ReferralRow {
  return {
    id: r.id as number,
    referrerUserId: r.referrer_user_id as number,
    referredUserId: r.referred_user_id as number,
    referredUsername: (r.referred_username as string) || 'unknown',
    referredEmailMasked: (r.referred_email_masked as string) || '***',
    status: r.status as ReferralRow['status'],
    xoinAwarded: r.xoin_awarded as number,
    reason: (r.reason as string) || null,
    createdAt: r.created_at as string,
  };
}

export function mapTicket(r: Record<string, unknown>): Ticket {
  return {
    id: r.id as number,
    userId: r.user_id as number,
    username: (r.username as string) || 'unknown',
    subject: r.subject as string,
    status: r.status as 'open' | 'closed',
    category: (r.category as Ticket['category']) || 'technical',
    lastMessagePreview: (r.last_message_preview as string) ?? undefined,
    messageCount: (r.message_count as number) ?? undefined,
    updatedAt: r.updated_at as string,
    createdAt: r.created_at as string,
  };
}

export function mapTicketMessage(r: Record<string, unknown>): TicketMessage {
  let attachments: TicketAttachment[] = [];
  try {
    const parsed = JSON.parse((r.attachments_json as string) || '[]');
    if (Array.isArray(parsed)) attachments = parsed as TicketAttachment[];
  } catch {
    attachments = [];
  }
  return {
    id: r.id as number,
    ticketId: r.ticket_id as number,
    senderUserId: (r.sender_user_id as number) ?? null,
    senderUsername: (r.sender_username as string) || (r.sender_role === 'admin' ? 'Admin' : r.sender_role === 'system' ? 'System' : 'User'),
    senderRole: (r.sender_role as TicketMessage['senderRole']) || 'user',
    body: r.body as string,
    attachments,
    createdAt: r.created_at as string,
  };
}

export function mapFingerprintLog(r: Record<string, unknown>): FingerprintLogRow {
  return {
    id: r.id as number,
    userId: (r.user_id as number) ?? null,
    username: (r.username as string) ?? null,
    eventType: r.event_type as string,
    ipAddress: (r.ip_address as string) ?? null,
    deviceFingerprint: (r.device_fingerprint as string) ?? null,
    riskScore: r.risk_score as number,
    notes: (r.notes as string) ?? null,
    createdAt: r.created_at as string,
  };
}

export function mapAdminUser(r: UserRow & { deployments_count?: number }): AdminUserRow {
  const s = toSessionUser(r);
  return {
    ...s,
    lastIp: r.last_ip,
    deviceFingerprint: r.device_fingerprint,
    deploymentsCount: r.deployments_count ?? 0,
  };
}

export function listActiveAnnouncements(db: Database = getDb()): Announcement[] {
  const rows = db.query<Record<string, unknown>, []>('SELECT * FROM announcements WHERE is_active = 1 ORDER BY created_at DESC, id DESC').all();
  return rows.map(mapAnnouncement);
}

export function listActiveEggMappings(db: Database = getDb()): EggMapping[] {
  const rows = db.query<Record<string, unknown>, []>('SELECT * FROM egg_mappings WHERE is_active = 1 ORDER BY sort_order ASC, id ASC').all();
  return rows.map(mapEggMapping);
}

export function listAllEggMappings(db: Database = getDb()): EggMapping[] {
  const rows = db.query<Record<string, unknown>, []>('SELECT * FROM egg_mappings ORDER BY sort_order ASC, id ASC').all();
  return rows.map(mapEggMapping);
}
