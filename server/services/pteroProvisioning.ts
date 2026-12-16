import { getDb } from '../db';
import {
  generateStrongPassword,
  randomString,
  sanitizePteroLocalPart,
  shortHash,
} from '../security';
import * as Ptero from '../pterodactyl';
import { createLogger } from '../logger';

const log = createLogger('ptero-provisioning');

export interface ProvisionResult {
  pteroUserId: number | null;
  pteroUsername: string;
  pteroEmail: string;
  pteroPassword: string;
  provisioned: boolean;
  note: string | null;
}

/**
 * Generates the Pterodactyl identity pair for a user:
 *   username: `<sanitized_user>_<4 random alnum>` (lowercase)
 *   email:    `<sanitized_user>@zapplink.cv`  (collision → `<sanitized_user><4>@zapplink.cv`)
 * The local Zapplink login email is never used here.
 */
export function generatePteroIdentity(username: string): { pteroUsername: string; pteroEmail: string; pteroPassword: string } {
  const local = sanitizePteroLocalPart(username);
  const db = getDb();
  let pteroUsername = '';
  for (let i = 0; i < 6; i++) {
    const candidate = `${local}_${randomString(4)}`;
    const exists = db.query<{ id: number }, [string]>('SELECT id FROM users WHERE ptero_username = ? COLLATE NOCASE').get(candidate);
    if (!exists) {
      pteroUsername = candidate;
      break;
    }
  }
  if (!pteroUsername) pteroUsername = `${local}_${randomString(6)}`;

  let pteroEmail = `${local}@zapplink.cv`;
  const emailTaken = db.query<{ id: number }, [string]>('SELECT id FROM users WHERE ptero_email = ? COLLATE NOCASE').get(pteroEmail);
  if (emailTaken) pteroEmail = `${local}${randomString(4)}@zapplink.cv`;

  const pteroPassword = generateStrongPassword(16);
  return { pteroUsername, pteroEmail, pteroPassword };
}

/**
 * Attempts to create the matching Pterodactyl user. If the panel is not yet
 * configured or the call fails, the generated identity is still persisted so
 * the profile shows credentials and the admin can retry provisioning later.
 */
export async function provisionPterodactylUser(userId: number, username: string): Promise<ProvisionResult> {
  const db = getDb();
  const existing = db.query<{ ptero_user_id: number | null; ptero_username: string | null; ptero_email: string | null; ptero_password: string | null }, [number]>(
    'SELECT ptero_user_id, ptero_username, ptero_email, ptero_password FROM users WHERE id = ?',
  ).get(userId);
  if (existing?.ptero_user_id) {
    return {
      pteroUserId: existing.ptero_user_id,
      pteroUsername: existing.ptero_username || '',
      pteroEmail: existing.ptero_email || '',
      pteroPassword: existing.ptero_password || '',
      provisioned: true,
      note: null,
    };
  }

  const identity = existing?.ptero_username
    ? { pteroUsername: existing.ptero_username, pteroEmail: existing.ptero_email || '', pteroPassword: existing.ptero_password || generateStrongPassword(16) }
    : generatePteroIdentity(username);
  const password = existing?.ptero_password || identity.pteroPassword;

  db.query('UPDATE users SET ptero_username = ?, ptero_email = ?, ptero_password = ? WHERE id = ?').run(
    identity.pteroUsername,
    identity.pteroEmail,
    password,
    userId,
  );

  if (!Ptero.isPteroConfigured()) {
    return { pteroUserId: null, pteroUsername: identity.pteroUsername, pteroEmail: identity.pteroEmail, pteroPassword: password, provisioned: false, note: 'Pterodactyl belum dikonfigurasi.' };
  }

  try {
    const firstName = username.slice(0, 24);
    const created = await Ptero.createUser({
      username: identity.pteroUsername,
      email: identity.pteroEmail,
      password,
      firstName,
      lastName: `#${userId}`,
    });
    db.query('UPDATE users SET ptero_user_id = ? WHERE id = ?').run(created.id, userId);
    log.info(`Pterodactyl user dibuat untuk user #${userId}: ${identity.pteroUsername} (id ${created.id})`);
    return { pteroUserId: created.id, pteroUsername: identity.pteroUsername, pteroEmail: identity.pteroEmail, pteroPassword: password, provisioned: true, note: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown';
    log.warn(`Gagal membuat Pterodactyl user #${userId}: ${msg}. Identitas tetap disimpan untuk retry.`);
    return {
      pteroUserId: null,
      pteroUsername: identity.pteroUsername,
      pteroEmail: identity.pteroEmail,
      pteroPassword: password,
      provisioned: false,
      note: msg,
    };
  }
}

/** Admin helper to retry provisioning a Pterodactyl account for a user. */
export async function retryProvisionPterodactylUser(userId: number): Promise<ProvisionResult> {
  const db = getDb();
  const row = db.query<{ id: number; username: string; ptero_user_id: number | null }, [number]>('SELECT id, username, ptero_user_id FROM users WHERE id = ?').get(userId);
  if (!row) throw new Error('User tidak ditemukan');
  if (row.ptero_user_id) {
    const full = db.query<{ ptero_username: string | null; ptero_email: string | null; ptero_password: string | null }, [number]>(
      'SELECT ptero_username, ptero_email, ptero_password FROM users WHERE id = ?',
    ).get(userId);
    return {
      pteroUserId: row.ptero_user_id,
      pteroUsername: full?.ptero_username || '',
      pteroEmail: full?.ptero_email || '',
      pteroPassword: full?.ptero_password || '',
      provisioned: true,
      note: null,
    };
  }
  return provisionPterodactylUser(row.id, row.username);
}

export function defaultServerEnvironment(): Record<string, string> {
  // Common generic env keys; Pterodactyl merges these with the egg's defaults.
  return {
    SERVER_JARFILE: 'server.jar',
    MAIN_FILE: 'index.js',
    USER_UPLOAD: '0',
    CMD_RUN: 'node index.js',
    MINECRAFT_VERSION: 'latest',
    AUTO_UPDATE: '0',
  };
}

export { shortHash };
