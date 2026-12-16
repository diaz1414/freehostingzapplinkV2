import { getDb, withTransaction } from '../db';
import { Errors, json, readJson, getClientIp } from '../http';
import { readPublicSettings } from '../settings';
import { clientFingerprintHash, logFingerprint } from '../services/antiFarming';
import { computeDailyState, performDailyClaim } from '../services/streak';
import { getReferralStats, recordReferralClick } from '../services/referral';
import { deployServer, type DeployInput } from '../services/deploy';
import {
  listActiveAnnouncements,
  listActiveEggMappings,
  mapDeployment,
  toSessionUser,
  type UserRow,
} from '../auth';
import { createLogger } from '../logger';
import type { DashboardOverview, LandingStats, SessionUser } from '@shared/types';
import { validateServerName } from '@shared/validation';

const log = createLogger('dashboard-routes');

export function handleOverview(user: UserRow): Response {
  const db = getDb();
  const deployments = db
    .query<Record<string, unknown>, [number]>('SELECT * FROM deployments WHERE user_id = ? ORDER BY created_at DESC, id DESC')
    .all(user.id)
    .map(mapDeployment);
  const daily = computeDailyState(user);
  // Re-sync streak display after a missed day: computeDailyState already resets
  // in-memory, but persist the reset lazily so the UI stays coherent.
  const payload: DashboardOverview = {
    user: toSessionUser(user),
    announcements: listActiveAnnouncements(db),
    daily,
    deployments,
    metrics: { activeServers: deployments.length, online: true },
  };
  return json(payload);
}

export async function handleDailyClaim(req: Request, user: UserRow, server?: { requestIP?: (r: Request) => { address: string } | null }): Promise<Response> {
  const body = await readJson<{ fingerprint?: string }>(req).catch(() => ({ fingerprint: undefined }));
  const ip = getClientIp(req, server);
  const fp = clientFingerprintHash(body.fingerprint || null);
  const result = performDailyClaim(user.id, { ip, fingerprint: fp });
  const fresh = getDb().query<UserRow, [number]>('SELECT * FROM users WHERE id = ?').get(user.id);
  if (!fresh) throw Errors.notFound();
  const daily = computeDailyState(fresh);
  return json({ claim: result, daily, user: toSessionUser(fresh) });
}

export async function handleBuySlot(user: UserRow): Promise<Response> {
  const settings = readPublicSettings();
  const cost = settings.slotCostXoin;
  const outcome = withTransaction(() => {
    const db = getDb();
    const row = db.query<{ xoin_balance: number; max_slots: number; used_slots: number }, [number]>(
      'SELECT xoin_balance, max_slots, used_slots FROM users WHERE id = ?',
    ).get(user.id);
    if (!row) throw Errors.notFound('User tidak ditemukan.', 'User not found.');
    if (row.xoin_balance < cost) {
      throw Errors.badRequest(
        `Xoin tidak cukup. Butuh ${cost} Xoin, kamu punya ${row.xoin_balance} Xoin.`,
        `Not enough Xoin. You need ${cost} Xoin and have ${row.xoin_balance} Xoin.`,
        { code: 'INSUFFICIENT_XOIN', cost, balance: row.xoin_balance },
      );
    }
    db.query('UPDATE users SET xoin_balance = xoin_balance - ?, max_slots = max_slots + 1 WHERE id = ?').run(cost, user.id);
    return { xoinBalance: row.xoin_balance - cost, maxSlots: row.max_slots + 1 };
  });
  const fresh = getDb().query<UserRow, [number]>('SELECT * FROM users WHERE id = ?').get(user.id);
  if (!fresh) throw Errors.notFound();
  log.info(`User #${user.id} membeli +1 slot seharga ${cost} Xoin.`);
  return json({ purchase: outcome, user: toSessionUser(fresh) });
}

export function handleReferralStats(user: UserRow): Response {
  const stats = getReferralStats(user.id);
  const settings = readPublicSettings();
  return json({
    referralCode: user.referral_code,
    slotCostXoin: settings.slotCostXoin,
    referralBonusXoin: 5,
    ...stats,
  });
}

export async function handleReferralClick(req: Request, user: UserRow, server?: { requestIP?: (r: Request) => { address: string } | null }): Promise<Response> {
  const body = await readJson<{ fingerprint?: string }>(req).catch(() => ({ fingerprint: undefined }));
  const ip = getClientIp(req, server);
  const fp = clientFingerprintHash(body.fingerprint || null);
  const ua = (req.headers.get('user-agent') || '').slice(0, 300);
  if (fp && user.device_fingerprint && fp === user.device_fingerprint) {
    return json({ ok: true, skipped: 'self_click' });
  }
  recordReferralClick(user.id, { ip, fingerprint: fp, userAgent: ua });
  return json({ ok: true });
}

export function handleEggMappings(): Response {
  // Never expose raw Pterodactyl egg/nest IDs or docker/startup internals to users —
  // the frontend only needs the clean label, description and active flag.
  const runtimes = listActiveEggMappings().map((m) => ({
    id: m.id,
    label: m.label,
    descriptionId: m.descriptionId,
    descriptionEn: m.descriptionEn,
    isActive: m.isActive,
    sortOrder: m.sortOrder,
  }));
  return json({ runtimes });
}

export async function handleCreateServer(req: Request, user: UserRow): Promise<Response> {
  const body = await readJson<Partial<DeployInput>>(req);
  const serverName = (body.serverName || '').trim();
  const issue = validateServerName(serverName);
  if (issue) throw Errors.badRequest(issue.messageId, issue.messageEn, { field: 'serverName' });
  const eggMappingId = Number(body.eggMappingId);
  if (!Number.isFinite(eggMappingId) || eggMappingId <= 0) {
    throw Errors.badRequest('Pilih runtime terlebih dahulu.', 'Choose a runtime first.', { field: 'eggMappingId' });
  }
  const deployment = await deployServer(user, {
    serverName,
    eggMappingId,
    nodeId: body.nodeId && Number.isFinite(Number(body.nodeId)) ? Number(body.nodeId) : undefined,
  });
  const fresh = getDb().query<UserRow, [number]>('SELECT * FROM users WHERE id = ?').get(user.id);
  log.info(`Deployment #${deployment.id} dibuat untuk user #${user.id} (${deployment.runtimeLabel}) di ${deployment.nodeName}`);
  return json({ deployment, user: fresh ? toSessionUser(fresh) : undefined }, { status: 201 });
}

export function handleDeployments(user: UserRow): Response {
  const deployments = getDb()
    .query<Record<string, unknown>, [number]>('SELECT * FROM deployments WHERE user_id = ? ORDER BY created_at DESC, id DESC')
    .all(user.id)
    .map(mapDeployment);
  return json({ deployments });
}

export function handleLandingStats(): Response {
  const db = getDb();
  const users = db.query<{ c: number }, []>("SELECT COUNT(*) AS c FROM users").get();
  const deployments = db.query<{ c: number }, []>('SELECT COUNT(*) AS c FROM deployments').get();
  const referrals = db.query<{ c: number }, []>("SELECT COUNT(*) AS c FROM referrals WHERE status = 'valid'").get();
  const payload: LandingStats = {
    totalUsers: users?.c ?? 0,
    totalDeployments: deployments?.c ?? 0,
    totalReferrals: referrals?.c ?? 0,
    online: true,
  };
  return json(payload);
}

export { logFingerprint };
export type { SessionUser };
