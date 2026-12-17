import { getDb, withTransaction } from '../db';
import { Errors, HttpError } from '../http';
import { readPublicSettings } from '../settings';
import * as Ptero from '../pterodactyl';
import { provisionPterodactylUser, defaultServerEnvironment } from './pteroProvisioning';
import { mapDeployment, type UserRow } from '../auth';
import type { Deployment } from '@shared/types';
import { createLogger } from '../logger';

const log = createLogger('deploy');

export interface DeployInput {
  serverName: string;
  eggMappingId: number;
  nodeId?: number;
  paidPlan?: { name: string; monthlyXoin: number; memoryMb: number; cpuPercent: number; diskMb: number };
}

/**
 * Full server deploy flow:
 *  1. Ensure user has a Pterodactyl account (create lazily if missing).
 *  2. Validate egg mapping & slot availability (unlimited for admins).
 *  3. Find a free allocation on a node (skipping full/maintenance nodes).
 *  4. POST /api/application/servers to Pterodactyl.
 *  5. Atomically record the deployment and deduct one slot for regular users.
 */
export async function deployServer(user: UserRow, input: DeployInput): Promise<Deployment> {
  const db = getDb();
  const settings = readPublicSettings();
  if (!settings.pteroConfigured) {
    throw Errors.badRequest(
      'Pterodactyl belum dikonfigurasi oleh admin. Hubungi admin / buka Pengaturan Sistem.',
      'Pterodactyl is not configured by the admin yet. Contact an admin / open System Settings.',
    );
  }

  const eggRow = db.query<Record<string, unknown>, [number]>('SELECT * FROM egg_mappings WHERE id = ? AND is_active = 1').get(input.eggMappingId);
  if (!eggRow) throw Errors.badRequest('Runtime yang dipilih tidak tersedia.', 'Selected runtime is not available.');
  const label = String(eggRow.label);
  const pteroEggId = Number(eggRow.ptero_egg_id);
  const pteroNestId = Number(eggRow.ptero_nest_id);

  const isAdmin = user.role === 'admin';
  if (!isAdmin && !input.paidPlan) {
    const fresh = db.query<UserRow, [number]>('SELECT * FROM users WHERE id = ?').get(user.id);
    if (!fresh) throw Errors.unauthorized();
    const available = fresh.max_slots - fresh.used_slots;
    if (available < 1) {
      const s = readPublicSettings();
      throw Errors.forbidden(
        `Slot deploy habis. Tukar ${s.slotCostXoin} Xoin untuk +1 slot di Ringkasan.`,
        `No deploy slots left. Exchange ${s.slotCostXoin} Xoin for +1 slot on the Overview page.`,
      );
    }
  }

  // Lazily provision Pterodactyl user if the earlier registration call failed.
  let pteroUserId = user.ptero_user_id;
  if (!pteroUserId) {
    const prov = await provisionPterodactylUser(user.id, user.username);
    if (!prov.provisioned || !prov.pteroUserId) {
      throw new HttpError(
        502,
        'PTERO_PROVISION',
        `Akun Pterodactyl belum siap (${prov.note || 'belum dibuat'}). Coba lagi atau hubungi admin.`,
        `Your Pterodactyl account is not ready (${prov.note || 'not created'}). Try again or contact an admin.`,
      );
    }
    pteroUserId = prov.pteroUserId;
  }

  // ── Resolve egg details (required by Pterodactyl: docker_image + startup + env) ──
  // Startup always comes from the selected egg itself. The mapping value is only
  // a fallback when the panel cannot return egg metadata. The egg lookup yields the egg's default
  // environment variables, so Pterodactyl's 422 "variable field is required" is
  // avoided for every egg variable.
  let dockerImage = ((eggRow.docker_image as string) || '').trim();
  let startup = '';
  let resolvedNestId = pteroNestId;
  let eggEnv: Record<string, string> | null = null;
  let lookupEgg: Ptero.PteroEgg | null = null;

  try {
    const lookup = await Ptero.findEggAuto(pteroEggId, pteroNestId);
    if (lookup) {
      resolvedNestId = lookup.nestId;
      lookupEgg = lookup.egg;
      if (!dockerImage) dockerImage = Ptero.eggDockerImage(lookup.egg);
      startup = (lookup.egg.startup || '').trim();
      const defaults = Ptero.eggDefaultEnvironment(lookup.egg);
      eggEnv = Object.keys(defaults).length > 0 ? defaults : null;
    }
  } catch (err) {
    log.warn(`Tidak bisa membaca detail egg ${pteroEggId}: ${err instanceof Error ? err.message : err}`);
  }
  if (!startup) startup = ((eggRow.startup_cmd as string) || '').trim();
  const missingRequiredVars = (egg: Ptero.PteroEgg, env: Record<string, unknown>) => Ptero.missingRequiredEggVars(egg, env);

  // Admin env overrides stored on the mapping (env_json) win over egg defaults.
  const mappingEnv = (() => {
    const raw = eggRow.env_json;
    if (typeof raw !== 'string' || !raw.trim()) return null;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        // An empty admin override must not erase a valid egg default. In
        // particular, Pterodactyl rejects an empty required "Command Run".
        const value = String(v ?? '').trim();
        if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) && value) clean[k] = value;
      }
      return Object.keys(clean).length > 0 ? clean : null;
    } catch {
      return null;
    }
  })();

  if (!dockerImage || !startup) {
    const missing: string[] = [];
    if (!dockerImage) missing.push('docker_image');
    if (!startup) missing.push('startup');
    log.error(`Deploy dibatalkan: egg ${pteroEggId} (nest ${resolvedNestId}) tidak memberi ${missing.join(' & ')}.`);
    throw Errors.badRequest(
      `Egg ${pteroEggId} tidak ditemukan di panel atau tidak memiliki ${missing.join(' / ')}. Admin: periksa mapping runtime (Egg ID / Nest ID / Docker Image / Startup Command) di /dashboard/admin → Runtime / Egg.`,
      `Egg ${pteroEggId} was not found on the panel or has no ${missing.join(' / ')}. Admin: check the runtime mapping (Egg ID / Nest ID / Docker Image / Startup Command) in /dashboard/admin → Runtime / Egg.`,
      { code: 'EGG_INVALID', field: 'eggMappingId' },
    );
  }

  // Pterodactyl validates EVERY egg variable on server create. If the egg's
  // variables could not be read (e.g. GET egg succeeded but relationships were
  // stripped), fall back to the generic env and let the panel tell us which
  // variable it wants — the 422 detail is surfaced verbatim to the admin below.
  const environment: Record<string, string> = { ...defaultServerEnvironment(), ...(eggEnv || {}), ...(mappingEnv || {}) };
  if (lookupEgg && missingRequiredVars(lookupEgg, environment).length > 0) {
    log.warn(`Egg ${pteroEggId} punya variable wajib yang kosong: ${missingRequiredVars(lookupEgg, environment).join(', ')}`);
  }

  // Find an unassigned allocation.
  const alloc = await Ptero.findFreeAllocation(input.nodeId);
  if (!alloc) {
    throw Errors.conflict(
      'Tidak ada alokasi/node yang tersedia saat ini. Coba lagi nanti atau hubungi admin.',
      'No allocation/node available right now. Try again later or contact an admin.',
    );
  }

  const serverName = input.serverName.trim();

  // Call Pterodactyl BEFORE the local DB transaction so a failed API call never deducts a slot.
  let created: Ptero.PteroServerAttributes;
  let paidXoinReserved = false;
  if (input.paidPlan) {
    withTransaction(() => {
      const wallet = db.query<{ xoin_balance: number }, [number]>('SELECT xoin_balance FROM users WHERE id = ?').get(user.id);
      if (!wallet || wallet.xoin_balance < input.paidPlan!.monthlyXoin) {
        throw Errors.badRequest(`Saldo Xoin tidak cukup. Paket ini membutuhkan ${input.paidPlan!.monthlyXoin} Xoin.`, `Not enough Xoin. This plan costs ${input.paidPlan!.monthlyXoin} Xoin.`, { code: 'INSUFFICIENT_XOIN' });
      }
      db.query('UPDATE users SET xoin_balance = xoin_balance - ? WHERE id = ?').run(input.paidPlan!.monthlyXoin, user.id);
    });
    paidXoinReserved = true;
  }
  try {
    created = await Ptero.createServer({
      name: serverName,
      userId: pteroUserId,
      eggId: pteroEggId,
      nestId: resolvedNestId,
      dockerImage,
      startup,
      environment,
      memoryMb: input.paidPlan?.memoryMb ?? settings.defaultMemoryMb,
      swapMb: settings.defaultSwapMb,
      diskMb: input.paidPlan?.diskMb ?? settings.defaultDiskMb,
      io: settings.defaultIoBlock,
      cpuPercent: input.paidPlan?.cpuPercent ?? settings.defaultCpuPercent,
      databases: settings.defaultDatabases,
      allocations: Math.max(1, settings.defaultAllocations),
      backups: settings.defaultBackups,
      allocationId: alloc.allocationId,
      nodeId: alloc.nodeId,
    });
  } catch (err) {
    if (paidXoinReserved && input.paidPlan) db.query('UPDATE users SET xoin_balance = xoin_balance + ? WHERE id = ?').run(input.paidPlan.monthlyXoin, user.id);
    const detail = err instanceof Ptero.PterodactylError ? err.message : err instanceof Error ? err.message : 'Pterodactyl error';
    log.error(`Gagal membuat server di Pterodactyl: ${detail}`);
    // 422 "The <X> variable field is required." → tell the admin which env var
    // the egg wants and how to fix it (usually setting a default on the egg in
    // the Pterodactyl panel, or adding an override in the egg mapping).
    const varMatch = /The (.+?) variable field is required/i.exec(detail);
    const hint = varMatch ? ` Variabel egg yang belum punya nilai default: "${varMatch[1]}". Atur default-nya di panel Pterodactyl (egg variables) atau tambahkan override env di mapping runtime.` : '';
    const hintEn = varMatch ? ` Egg variable without a default value: "${varMatch[1]}". Set a default in the Pterodactyl egg variables or add an env override in the runtime mapping.` : '';
    throw new HttpError(
      502,
      'PTERO_CREATE_FAILED',
      `Pterodactyl menolak pembuatan server: ${detail}${hint}`,
      `Pterodactyl rejected server creation: ${detail}${hintEn}`,
    );
  }

  const deploymentId = withTransaction(() => {
    // Re-check the slot inside the transaction for atomicity.
    if (!isAdmin && !input.paidPlan) {
      const current = db.query<{ max_slots: number; used_slots: number }, [number]>('SELECT max_slots, used_slots FROM users WHERE id = ?').get(user.id);
      if (!current || current.max_slots - current.used_slots < 1) {
        throw Errors.forbidden('Slot deploy habis.', 'No deploy slots left.');
      }
      db.query('UPDATE users SET used_slots = used_slots + 1 WHERE id = ?').run(user.id);
    }
    const res = db
      .query(
        `INSERT INTO deployments
         (user_id, server_name, runtime_label, ptero_egg_id, ptero_server_id, ptero_identifier, node_id, node_name, allocation_id, allocation_ip, allocation_port, memory_mb, cpu_percent, disk_mb)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        user.id,
        serverName,
        label,
        pteroEggId,
        created.id,
        created.identifier,
        alloc.nodeId,
        alloc.nodeName,
        alloc.allocationId,
        alloc.ip,
        alloc.port,
        input.paidPlan?.memoryMb ?? settings.defaultMemoryMb,
        input.paidPlan?.cpuPercent ?? settings.defaultCpuPercent,
        input.paidPlan?.diskMb ?? settings.defaultDiskMb,
      );
    if (input.paidPlan) {
      const expiry = new Date();
      const day = expiry.getUTCDate();
      expiry.setUTCDate(1);
      expiry.setUTCMonth(expiry.getUTCMonth() + 1);
      const lastDay = new Date(Date.UTC(expiry.getUTCFullYear(), expiry.getUTCMonth() + 1, 0)).getUTCDate();
      expiry.setUTCDate(Math.min(day, lastDay));
      db.query('INSERT INTO paid_subscriptions (deployment_id, user_id, plan_name, monthly_xoin, expires_at) VALUES (?, ?, ?, ?, ?)')
        .run(Number(res.lastInsertRowid), user.id, input.paidPlan.name, input.paidPlan.monthlyXoin, expiry.toISOString());
    }
    return Number(res.lastInsertRowid);
  });

  const row = db.query<Record<string, unknown>, [number]>('SELECT * FROM deployments WHERE id = ?').get(deploymentId);
  if (!row) throw Errors.server('Gagal menyimpan riwayat deployment.', 'Failed to store deployment record.');
  return mapDeployment(row);
}
