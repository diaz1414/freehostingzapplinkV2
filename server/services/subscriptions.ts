import { getDb, getSetting, withTransaction } from '../db';
import { Errors } from '../http';
import * as Ptero from '../pterodactyl';
import { createLogger } from '../logger';
import type { UserRow } from '../auth';
import { SETTING_KEYS } from '@shared/constants';

const log = createLogger('subscriptions');
const lifecycleKey = () => getSetting(SETTING_KEYS.paidLifecycleApiKey, '') || undefined;

function addMonth(from: Date): Date {
  const next = new Date(from);
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const end = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, end));
  return next;
}

export function listSubscriptions(userId: number) {
  return getDb().query<Record<string, unknown>, [number]>(
    `SELECT s.id, s.deployment_id AS deploymentId, s.plan_name AS planName,
      s.monthly_xoin AS monthlyXoin, s.expires_at AS expiresAt, s.status,
      s.suspended_at AS suspendedAt, d.server_name AS serverName,
      d.allocation_ip AS allocationIp, d.allocation_port AS allocationPort
     FROM paid_subscriptions s JOIN deployments d ON d.id = s.deployment_id
     WHERE s.user_id = ? ORDER BY s.expires_at ASC`,
  ).all(userId).map((s) => ({ ...s, warningDue: s.status === 'active' && new Date(String(s.expiresAt)).getTime() - Date.now() <= 3 * 86400000 }));
}

export async function renewSubscription(user: UserRow, subscriptionId: number) {
  const row = getDb().query<Record<string, unknown>, [number, number]>(
    `SELECT s.id, s.monthly_xoin, s.expires_at, s.status, d.ptero_server_id
     FROM paid_subscriptions s JOIN deployments d ON d.id = s.deployment_id
     WHERE s.id = ? AND s.user_id = ?`,
  ).get(subscriptionId, user.id);
  if (!row) throw Errors.notFound('Langganan tidak ditemukan.', 'Subscription not found.');
  if (row.status === 'deleted' || !row.ptero_server_id) throw Errors.conflict('Server sudah dihapus dan tidak dapat diperpanjang.', 'This server was deleted and cannot be renewed.');
  const price = Number(row.monthly_xoin);
  const wallet = getDb().query<{ xoin_balance: number }, [number]>('SELECT xoin_balance FROM users WHERE id = ?').get(user.id);
  if (!wallet || wallet.xoin_balance < price) throw Errors.badRequest(`Saldo Xoin tidak cukup. Perpanjangan membutuhkan ${price} Xoin.`, `Not enough Xoin. Renewal costs ${price} Xoin.`, { code: 'INSUFFICIENT_XOIN', price });

  if (row.status === 'suspended') {
    try { await Ptero.unsuspendServer(Number(row.ptero_server_id), lifecycleKey()); }
    catch (err) { throw Errors.conflict(`Panel gagal mengaktifkan server: ${err instanceof Error ? err.message : err}`, 'The panel could not unsuspend this server.'); }
  }
  const now = new Date();
  const previousExpiry = new Date(String(row.expires_at));
  const newExpiry = addMonth(previousExpiry.getTime() > now.getTime() ? previousExpiry : now).toISOString();
  const balance = withTransaction(() => {
    const current = getDb().query<{ xoin_balance: number }, [number]>('SELECT xoin_balance FROM users WHERE id = ?').get(user.id);
    if (!current || current.xoin_balance < price) throw Errors.badRequest('Saldo Xoin tidak cukup untuk perpanjangan.', 'Not enough Xoin to renew.');
    getDb().query('UPDATE users SET xoin_balance = xoin_balance - ? WHERE id = ?').run(price, user.id);
    getDb().query("UPDATE paid_subscriptions SET expires_at = ?, status = 'active', suspended_at = NULL WHERE id = ? AND status != 'deleted'").run(newExpiry, Number(row.id));
    return current.xoin_balance - price;
  });
  return { expiresAt: newExpiry, xoinBalance: balance, price };
}

/** Suspend on expiry; permanently delete after seven full days suspended. */
export async function maintainPaidSubscriptions(): Promise<void> {
  const db = getDb();
  const expired = db.query<{ id: number; ptero_server_id: number; plan_name: string }, [string]>(
    `SELECT s.id, d.ptero_server_id, s.plan_name FROM paid_subscriptions s
     JOIN deployments d ON d.id = s.deployment_id
     WHERE s.status = 'active' AND s.expires_at <= ? AND d.ptero_server_id IS NOT NULL LIMIT 50`,
  ).all(new Date().toISOString());
  for (const sub of expired) {
    try {
      await Ptero.suspendServer(sub.ptero_server_id, lifecycleKey());
      db.query("UPDATE paid_subscriptions SET status = 'suspended', suspended_at = ? WHERE id = ? AND status = 'active'").run(new Date().toISOString(), sub.id);
      log.info(`Langganan #${sub.id} (${sub.plan_name}) disuspend karena kedaluwarsa.`);
    } catch (err) { log.error(`Gagal suspend langganan #${sub.id}: ${err instanceof Error ? err.message : err}`); }
  }
  const deleteDue = db.query<{ id: number; deployment_id: number; ptero_server_id: number; plan_name: string }, [string]>(
    `SELECT s.id, s.deployment_id, d.ptero_server_id, s.plan_name FROM paid_subscriptions s
     JOIN deployments d ON d.id = s.deployment_id
     WHERE s.status = 'suspended' AND s.suspended_at <= ? AND d.ptero_server_id IS NOT NULL LIMIT 50`,
  ).all(new Date(Date.now() - 7 * 86400000).toISOString());
  for (const sub of deleteDue) {
    try {
      await Ptero.deleteServer(sub.ptero_server_id, lifecycleKey());
      db.query("UPDATE paid_subscriptions SET status = 'deleted', deleted_at = ? WHERE id = ? AND status = 'suspended'").run(new Date().toISOString(), sub.id);
      log.info(`Langganan #${sub.id} dihapus setelah masa tenggang tujuh hari.`);
    } catch (err) { log.error(`Gagal hapus server langganan #${sub.id}: ${err instanceof Error ? err.message : err}`); }
  }
}
