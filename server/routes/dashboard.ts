import { getDb, getSetting, withTransaction } from '../db';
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
import { listSubscriptions, renewSubscription } from '../services/subscriptions';
import * as Ptero from '../pterodactyl';
import { decryptSecret } from '../security';
import { SETTING_KEYS } from '@shared/constants';

const log = createLogger('dashboard-routes');

function statusFromPteroError(err: unknown): string | null {
  const message = err instanceof Error ? err.message : String(err);
  if (/not yet completed its installation|installation process/i.test(message)) return 'installing';
  return null;
}

export async function handleOverview(user: UserRow): Promise<Response> {
  const db = getDb();
  let deployments = db
    .query<Record<string, unknown>, [number]>('SELECT * FROM deployments WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC, id DESC')
    .all(user.id)
    .map(mapDeployment);
  const storedClientKey = getSetting(SETTING_KEYS.pteroClientApiKey, '');
  if (storedClientKey) {
    const clientKey = decryptSecret(storedClientKey);
    deployments = await Promise.all(deployments.map(async (deployment) => {
      if (!deployment.pteroIdentifier) return { ...deployment, status: 'unknown' };
      try {
        const live = await Ptero.clientServerResources(deployment.pteroIdentifier, clientKey);
        return { ...deployment, status: String(live.current_state || live.state || 'unknown') };
      } catch (err) {
        const transitional = statusFromPteroError(err);
        if (!transitional) log.warn(`Gagal mengambil status live server ${deployment.id}: ${err instanceof Error ? err.message : err}`);
        return { ...deployment, status: transitional || 'unknown' };
      }
    }));
  }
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

export async function handleBuyPaidServer(req: Request, user: UserRow): Promise<Response> {
  const settings = readPublicSettings();
  if (!settings.commerceEnabled) throw Errors.conflict('Penjualan server berbayar belum diaktifkan admin.', 'Paid server sales are not enabled.');
  if (settings.paidNodeId <= 0) throw Errors.conflict('Node berbayar belum dipilih admin.', 'The admin has not configured a paid node.');
  const body = await readJson<{ serverName?: string; eggMappingId?: number; planIndex?: number }>(req);
  const issue = validateServerName((body.serverName || '').trim());
  if (issue) throw Errors.badRequest(issue.messageId, issue.messageEn, { field: 'serverName' });
  const planIndex = Number(body.planIndex);
  let plans: { name: string; price: number; memoryMb: number; cpuPercent: number; diskMb: number }[];
  try { plans = JSON.parse(settings.paidPackagesJson); } catch { throw Errors.server('Konfigurasi paket berbayar tidak valid.'); }
  const plan = plans[planIndex];
  if (!plan || plans.length !== 4) throw Errors.badRequest('Pilih paket yang tersedia.', 'Choose an available plan.');
  const xoin = Math.ceil(Number(plan.price) / 10000 * settings.xoinPerTenThousand);
  const balance = getDb().query<{ xoin_balance: number }, [number]>('SELECT xoin_balance FROM users WHERE id = ?').get(user.id)?.xoin_balance ?? 0;
  if (balance < xoin) throw Errors.badRequest(`Saldo kurang. Paket ini membutuhkan ${xoin} Xoin.`, `Insufficient balance. This plan costs ${xoin} Xoin.`, { code: 'INSUFFICIENT_XOIN', price: xoin });
  const eggMappingId = Number(body.eggMappingId);
  if (!Number.isInteger(eggMappingId) || eggMappingId <= 0) throw Errors.badRequest('Pilih runtime terlebih dahulu.', 'Choose a runtime first.');
  const deployment = await deployServer(user, {
    serverName: (body.serverName || '').trim(), eggMappingId, nodeId: settings.paidNodeId,
    paidPlan: { name: plan.name, monthlyXoin: xoin, memoryMb: Number(plan.memoryMb), cpuPercent: Number(plan.cpuPercent), diskMb: Number(plan.diskMb) },
  });
  const subscription = getDb().query<{ id: number; expires_at: string }, [number]>('SELECT id, expires_at FROM paid_subscriptions WHERE deployment_id = ?').get(deployment.id);
  const fresh = getDb().query<UserRow, [number]>('SELECT * FROM users WHERE id = ?').get(user.id);
  return json({ deployment, subscription: subscription && { id: subscription.id, expiresAt: subscription.expires_at, monthlyXoin: xoin }, user: fresh ? toSessionUser(fresh) : undefined }, { status: 201 });
}

export function handleListSubscriptions(user: UserRow): Response {
  return json({ subscriptions: listSubscriptions(user.id) });
}

export async function handleRenewSubscription(req: Request, user: UserRow, subscriptionId: number): Promise<Response> {
  const result = await renewSubscription(user, subscriptionId);
  const fresh = getDb().query<UserRow, [number]>('SELECT * FROM users WHERE id = ?').get(user.id);
  return json({ renewal: result, user: fresh ? toSessionUser(fresh) : undefined });
}

export function handleDeployments(user: UserRow): Response {
  const deployments = getDb()
    .query<Record<string, unknown>, [number]>('SELECT * FROM deployments WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC, id DESC')
    .all(user.id)
    .map(mapDeployment);
  return json({ deployments });
}

export async function handleServerAction(req: Request, user: UserRow, deploymentId: number): Promise<Response> {
  const body = await readJson<{ action?: string; signal?: string }>(req);
  const action = String(body.action || '');
  if (!['start', 'stop', 'restart', 'reinstall', 'delete'].includes(action)) throw Errors.badRequest('Aksi server tidak dikenal.', 'Unknown server action.');
  const db = getDb();
  const row = db.query<{ id: number; ptero_server_id: number | null; ptero_identifier: string | null; deleted_at: string | null }, [number, number]>(
    'SELECT id, ptero_server_id, ptero_identifier, deleted_at FROM deployments WHERE id = ? AND user_id = ?',
  ).get(deploymentId, user.id);
  if (!row) throw Errors.notFound('Server tidak ditemukan.', 'Server not found.');
  if (row.deleted_at || !row.ptero_server_id || !row.ptero_identifier) throw Errors.conflict('Server sudah dihapus.', 'This server has already been deleted.');
  if (action === 'delete') {
    try { await Ptero.deleteServer(row.ptero_server_id, getSetting(SETTING_KEYS.paidLifecycleApiKey, '') || undefined); }
    catch (err) {
      if (!(err instanceof Ptero.PterodactylError && err.status === 404)) throw Errors.conflict(`Gagal menghapus server dari panel: ${err instanceof Error ? err.message : err}`, 'Could not delete the server from Pterodactyl.');
    }
    withTransaction(() => {
      const updated = db.query('UPDATE deployments SET deleted_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL').run(new Date().toISOString(), deploymentId, user.id);
      if (updated.changes === 0) return;
      const paid = db.query<{ id: number }, [number]>('SELECT id FROM paid_subscriptions WHERE deployment_id = ?').get(deploymentId);
      if (paid) db.query("UPDATE paid_subscriptions SET status = 'deleted', deleted_at = COALESCE(deleted_at, ?) WHERE id = ?").run(new Date().toISOString(), paid.id);
      else if (user.role !== 'admin') db.query('UPDATE users SET used_slots = MAX(0, used_slots - 1) WHERE id = ?').run(user.id);
    });
    return json({ ok: true, action, slotReturned: user.role !== 'admin' && !db.query<{ id: number }, [number]>('SELECT id FROM paid_subscriptions WHERE deployment_id = ?').get(deploymentId) });
  }
  const storedClientKey = getSetting(SETTING_KEYS.pteroClientApiKey, '');
  if (!storedClientKey) throw Errors.badRequest('Admin belum mengatur PTLC owner/root admin di Pengaturan Sistem.', 'The admin has not configured the owner/root admin Client API key.', { code: 'PTERO_CLIENT_KEY_REQUIRED' });
  const clientKey = decryptSecret(storedClientKey);
  try {
    if (action === 'reinstall') await Ptero.clientReinstall(row.ptero_identifier, clientKey);
    else {
      const signal = body.signal === 'stop' ? 'stop' : body.signal === 'restart' ? 'restart' : body.signal === 'start' ? 'start' : action;
      if (signal !== 'start' && signal !== 'stop' && signal !== 'restart') throw Errors.badRequest('Pilih start, stop, atau restart.', 'Choose start, stop, or restart.');
      await Ptero.clientPower(row.ptero_identifier, clientKey, signal);
    }
  } catch (err) { throw Errors.conflict(`Aksi Pterodactyl gagal: ${err instanceof Error ? err.message : err}`, 'The Pterodactyl action failed.'); }
  return json({ ok: true, action });
}

export async function handleServerDetail(user: UserRow, deploymentId: number): Promise<Response> {
  const db = getDb();
  const server = db.query<Record<string, unknown>, [number, number]>(`SELECT d.*, p.status AS paidStatus, p.expires_at AS expiresAt, p.monthly_xoin AS monthlyXoin,
    (SELECT em.id FROM egg_mappings em WHERE em.ptero_egg_id = d.ptero_egg_id AND em.is_active = 1 ORDER BY em.id LIMIT 1) AS runtimeMappingId
    FROM deployments d LEFT JOIN paid_subscriptions p ON p.deployment_id = d.id
    WHERE d.id = ? AND d.user_id = ? AND d.deleted_at IS NULL`).get(deploymentId, user.id);
  if (!server) throw Errors.notFound('Server tidak ditemukan.', 'Server not found.');
  let resources: Record<string, unknown> = {};
  let status = 'unknown';
  const key = getSetting(SETTING_KEYS.pteroClientApiKey, '');
  if (server.ptero_identifier && key) {
    try {
      resources = await Ptero.clientServerResources(String(server.ptero_identifier), decryptSecret(key));
      status = String(resources.current_state || resources.state || 'unknown');
    } catch (err) {
      const transitional = statusFromPteroError(err);
      if (transitional) status = transitional;
      else log.warn(`Gagal mengambil status live server ${deploymentId}: ${err instanceof Error ? err.message : err}`);
    }
  }
  return json({ server: { id: server.id, identifier: server.ptero_identifier, pteroEggId: server.ptero_egg_id, runtimeMappingId: server.runtimeMappingId || null, serverName: server.server_name, runtimeLabel: server.runtime_label, nodeName: server.node_name,
    allocationIp: server.allocation_ip, allocationPort: server.allocation_port, memoryMb: server.memory_mb, cpuPercent: server.cpu_percent,
    diskMb: server.disk_mb, createdAt: server.created_at, notes: server.notes || '', extraAllocationIp: server.extra_allocation_ip || null,
    extraAllocationPort: server.extra_allocation_port || null, hasExtraPort: Boolean(server.extra_allocation_id), paidStatus: server.paidStatus || null,
    expiresAt: server.expiresAt || null, monthlyXoin: server.monthlyXoin || null, status,
    resources } });
}

export async function handleUpdateServerDetail(req: Request, user: UserRow, deploymentId: number): Promise<Response> {
  const body = await readJson<{ serverName?: string; notes?: string }>(req);
  const serverName = String(body.serverName || '').trim();
  const issue = validateServerName(serverName);
  if (issue) throw Errors.badRequest(issue.messageId, issue.messageEn, { field: 'serverName' });
  const notes = String(body.notes || '').trim().slice(0, 500);
  const db = getDb();
  const row = db.query<{ ptero_server_id: number | null; ptero_identifier: string | null; ptero_user_id: number | null }, [number, number]>(
    'SELECT d.ptero_server_id, d.ptero_identifier, u.ptero_user_id FROM deployments d JOIN users u ON u.id = d.user_id WHERE d.id = ? AND d.user_id = ? AND d.deleted_at IS NULL',
  ).get(deploymentId, user.id);
  if (!row) throw Errors.notFound('Server tidak ditemukan.', 'Server not found.');
  if (row.ptero_server_id) {
    if (!row.ptero_user_id) throw Errors.conflict('Akun Pterodactyl pemilik server tidak ditemukan.', 'The server owner Pterodactyl account was not found.');
    try { await Ptero.updateServerDetails(row.ptero_server_id, row.ptero_user_id, serverName, notes); }
    catch (err) { throw Errors.conflict(`Gagal memperbarui server di panel: ${err instanceof Error ? err.message : err}`, 'Could not update server in panel.'); }
  }
  db.query('UPDATE deployments SET server_name = ?, notes = ? WHERE id = ? AND user_id = ?').run(serverName, notes, deploymentId, user.id);
  return json({ ok: true });
}

export async function handleAddServerPort(user: UserRow, deploymentId: number): Promise<Response> {
  const db = getDb();
  const row = db.query<{ id: number; node_id: number; ptero_server_id: number | null; allocation_id: number; extra_allocation_id: number | null }, [number, number]>(
    'SELECT id, node_id, ptero_server_id, allocation_id, extra_allocation_id FROM deployments WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
  ).get(deploymentId, user.id);
  if (!row) throw Errors.notFound('Server tidak ditemukan.', 'Server not found.');
  if (row.extra_allocation_id) throw Errors.conflict('Port ekstra untuk server ini sudah pernah ditambahkan.', 'An extra port has already been added to this server.');
  if (!row.ptero_server_id) throw Errors.conflict('Server belum terhubung ke panel.', 'This server is not linked to the panel.');
  const allocation = await Ptero.findFreeAllocation(row.node_id);
  if (!allocation) throw Errors.conflict('Tidak ada allocation kosong di node server ini.', 'No free allocation is available on this server node.');
  try { await Ptero.addServerAllocation(row.ptero_server_id, allocation.allocationId, row.allocation_id); }
  catch (err) { throw Errors.conflict(`Gagal menambahkan port: ${err instanceof Error ? err.message : err}`, 'Could not add the port.'); }
  db.query('UPDATE deployments SET extra_allocation_id = ?, extra_allocation_ip = ?, extra_allocation_port = ? WHERE id = ? AND extra_allocation_id IS NULL')
    .run(allocation.allocationId, allocation.ip, allocation.port, deploymentId);
  return json({ ok: true, ip: allocation.ip, port: allocation.port });
}

export async function handleChangeServerRuntime(req: Request, user: UserRow, deploymentId: number): Promise<Response> {
  const body = await readJson<{ eggMappingId?: number }>(req);
  const mappingId = Number(body.eggMappingId);
  if (!Number.isSafeInteger(mappingId) || mappingId <= 0) throw Errors.badRequest('Pilih runtime yang valid.', 'Choose a valid runtime.');
  const db = getDb();
  const deployment = db.query<{ ptero_server_id: number | null; ptero_egg_id: number; user_id: number }, [number, number]>(
    'SELECT ptero_server_id, ptero_egg_id, user_id FROM deployments WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
  ).get(deploymentId, user.id);
  if (!deployment) throw Errors.notFound('Server tidak ditemukan.', 'Server not found.');
  if (!deployment.ptero_server_id) throw Errors.conflict('Server belum terhubung ke panel.', 'This server is not linked to Pterodactyl.');
  const mapping = db.query<{ id: number; label: string; ptero_egg_id: number; ptero_nest_id: number }, [number]>(
    'SELECT id, label, ptero_egg_id, ptero_nest_id FROM egg_mappings WHERE id = ? AND is_active = 1',
  ).get(mappingId);
  if (!mapping) throw Errors.badRequest('Runtime tidak tersedia.', 'This runtime is not available.');
  if (mapping.ptero_egg_id === deployment.ptero_egg_id) return json({ ok: true, unchanged: true });
  let egg: Ptero.PteroEgg;
  try { egg = await Ptero.getEgg(mapping.ptero_nest_id, mapping.ptero_egg_id); }
  catch (err) { throw Errors.conflict(`Egg runtime gagal dibaca: ${err instanceof Error ? err.message : err}`, 'Could not read the selected runtime egg.'); }
  const startup = String(egg.startup || '').trim();
  const image = Ptero.eggDockerImage(egg);
  if (!startup || !image) throw Errors.conflict('Egg runtime tidak memiliki startup command atau Docker image.', 'The selected egg is missing its startup command or Docker image.');
  try {
    await Ptero.updateServerStartup(deployment.ptero_server_id, mapping.ptero_egg_id, image, startup, Ptero.eggDefaultEnvironment(egg));
    await Ptero.reinstallServer(deployment.ptero_server_id);
  } catch (err) {
    throw Errors.conflict(`Gagal mengganti runtime atau memulai reinstall: ${err instanceof Error ? err.message : err}`, 'Could not change the runtime or start the reinstall.');
  }
  db.query('UPDATE deployments SET ptero_egg_id = ?, runtime_label = ? WHERE id = ? AND user_id = ?')
    .run(mapping.ptero_egg_id, mapping.label, deploymentId, user.id);
  return json({ ok: true, runtimeLabel: mapping.label, status: 'installing' });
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
