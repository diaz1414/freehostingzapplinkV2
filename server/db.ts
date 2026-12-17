import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { env } from './config';
import { createLogger } from './logger';
import { hashPassword, generateReferralCode, randomString, generateStrongPassword } from './security';
import {
  BASE_DAILY_XOIN,
  DEFAULT_SLOT_COST_XOIN,
  DEFAULT_STREAK_MAX_PERCENT,
  DEFAULT_STREAK_STEP_PERCENT,
  SETTING_KEYS,
  STARTING_SLOTS,
} from '@shared/constants';

const log = createLogger('db');

let _db: Database | null = null;

interface Statement<T, P extends unknown[]> {
  get: (...params: P) => T | null;
  all: (...params: P) => T[];
  run: (...params: P) => { lastInsertRowid: number | bigint; changes: number };
}

type Db = Database & {
  query: <T = Record<string, unknown>, P extends unknown[] = unknown[]>(sql: string) => Statement<T, P>;
};

export function getDb(): Db {
  if (_db) return _db as Db;
  const abs = path.resolve(process.cwd(), env.databasePath);
  mkdirSync(path.dirname(abs), { recursive: true });
  const db = new Database(abs, { create: true });
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  _db = db;
  return db as Db;
}

export function initSchema(): void {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT,
      discord_id TEXT UNIQUE,
      avatar_url TEXT,
      role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
      language TEXT NOT NULL DEFAULT 'id' CHECK(language IN ('id','en')),
      xoin_balance INTEGER NOT NULL DEFAULT 0,
      max_slots INTEGER NOT NULL DEFAULT ${STARTING_SLOTS},
      used_slots INTEGER NOT NULL DEFAULT 0,
      streak_days INTEGER NOT NULL DEFAULT 0,
      completed_cycles INTEGER NOT NULL DEFAULT 0,
      last_claim_date TEXT,
      referral_code TEXT NOT NULL UNIQUE,
      referred_by_user_id INTEGER,
      ptero_user_id INTEGER,
      ptero_username TEXT,
      ptero_email TEXT,
      ptero_password TEXT,
      ptero_client_api_key TEXT,
      is_banned INTEGER NOT NULL DEFAULT 0,
      flag_reason TEXT,
      last_ip TEXT,
      device_fingerprint TEXT,
      session_version INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (referred_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_users_fp ON users(device_fingerprint);
    CREATE INDEX IF NOT EXISTS idx_users_ip ON users(last_ip);
    CREATE INDEX IF NOT EXISTS idx_users_refcode ON users(referral_code);

    CREATE TABLE IF NOT EXISTS deployments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      server_name TEXT NOT NULL,
      runtime_label TEXT NOT NULL,
      ptero_egg_id INTEGER NOT NULL,
      ptero_server_id INTEGER,
      ptero_identifier TEXT,
      node_id INTEGER NOT NULL,
      node_name TEXT NOT NULL,
      allocation_id INTEGER NOT NULL,
      allocation_ip TEXT NOT NULL,
      allocation_port INTEGER NOT NULL,
      memory_mb INTEGER NOT NULL,
      cpu_percent INTEGER NOT NULL,
      disk_mb INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_deployments_user ON deployments(user_id);

    CREATE TABLE IF NOT EXISTS paid_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      deployment_id INTEGER NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      plan_name TEXT NOT NULL,
      monthly_xoin INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','deleted')),
      suspended_at TEXT,
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (deployment_id) REFERENCES deployments(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_paid_subscriptions_due ON paid_subscriptions(status, expires_at);

    CREATE TABLE IF NOT EXISTS referral_clicks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      referrer_user_id INTEGER NOT NULL,
      visitor_ip TEXT,
      device_fingerprint TEXT,
      user_agent TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (referrer_user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_refclicks_referrer ON referral_clicks(referrer_user_id);

    CREATE TABLE IF NOT EXISTS referrals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      referrer_user_id INTEGER NOT NULL,
      referred_user_id INTEGER NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'valid' CHECK(status IN ('valid','flagged','pending')),
      xoin_awarded INTEGER NOT NULL DEFAULT 0,
      reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (referrer_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (referred_user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_user_id);

    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      subject TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'technical',
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_tickets_user ON tickets(user_id);

    CREATE TABLE IF NOT EXISTS ticket_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL,
      sender_user_id INTEGER,
      sender_role TEXT NOT NULL DEFAULT 'user',
      body TEXT NOT NULL,
      attachments_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_user_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket ON ticket_messages(ticket_id);

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title_id TEXT NOT NULL,
      title_en TEXT NOT NULL,
      content_id TEXT NOT NULL,
      content_en TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS egg_mappings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      label TEXT NOT NULL,
      ptero_egg_id INTEGER NOT NULL,
      ptero_nest_id INTEGER NOT NULL,
      docker_image TEXT,
      startup_cmd TEXT,
      env_json TEXT,
      description_id TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_egg_mappings_egg ON egg_mappings(ptero_egg_id);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS fingerprint_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      event_type TEXT NOT NULL,
      ip_address TEXT,
      device_fingerprint TEXT,
      risk_score INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_fplogs_fp ON fingerprint_logs(device_fingerprint);
    CREATE INDEX IF NOT EXISTS idx_fplogs_ip ON fingerprint_logs(ip_address);
    CREATE INDEX IF NOT EXISTS idx_fplogs_user ON fingerprint_logs(user_id);
  `);

  // Lightweight migrations for databases created by earlier versions.
  ensureColumn(db, 'egg_mappings', 'env_json', 'TEXT');
  ensureColumn(db, 'users', 'ptero_client_api_key', 'TEXT');
  ensureColumn(db, 'deployments', 'deleted_at', 'TEXT');
  ensureColumn(db, 'deployments', 'notes', 'TEXT NOT NULL DEFAULT \'\'');
  ensureColumn(db, 'deployments', 'extra_allocation_id', 'INTEGER');
  ensureColumn(db, 'deployments', 'extra_allocation_ip', 'TEXT');
  ensureColumn(db, 'deployments', 'extra_allocation_port', 'INTEGER');
}

/** Add a column if missing (SQLite has no ADD COLUMN IF NOT EXISTS). */
function ensureColumn(db: Database, table: string, column: string, ddl: string): void {
  const cols = db.query<{ name: string }, []>(`PRAGMA table_info(${table})`).all() as unknown as { name: string }[];
  if (cols.some((c) => c.name === column)) return;
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  } catch {
    // ignore concurrent migration races
  }
}

/* ───────────── Settings ───────────── */

export function getSetting(key: string, fallback = ''): string {
  const row = getDb().query<{ value: string }, [string]>('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string): void {
  getDb()
    .query('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, value);
}

export function getIntSetting(key: string, fallback: number): number {
  const raw = getSetting(key, '');
  if (raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function getBoolSetting(key: string, fallback: boolean): boolean {
  const raw = getSetting(key, '');
  if (raw === '') return fallback;
  return raw === '1' || raw.toLowerCase() === 'true';
}

export function seedDefaultSettings(): void {
  const defaults: Record<string, string> = {
    [SETTING_KEYS.pteroPanelUrl]: env.pterodactylPanelUrl.replace(/\/+$/, ''),
    [SETTING_KEYS.pteroClientUrl]: (env.pterodactylClientUrl || env.pterodactylPanelUrl).replace(/\/+$/, ''),
    [SETTING_KEYS.pteroApiKey]: env.pterodactylApiKey,
    [SETTING_KEYS.defaultMemory]: String(env.defaultMemory),
    [SETTING_KEYS.defaultCpu]: String(env.defaultCpu),
    [SETTING_KEYS.defaultDisk]: String(env.defaultDisk),
    [SETTING_KEYS.defaultSwap]: String(env.defaultSwap),
    [SETTING_KEYS.defaultIo]: String(env.defaultIo),
    [SETTING_KEYS.defaultDatabases]: '0',
    [SETTING_KEYS.defaultAllocations]: '1',
    [SETTING_KEYS.defaultBackups]: '0',
    [SETTING_KEYS.slotCostXoin]: String(DEFAULT_SLOT_COST_XOIN),
    [SETTING_KEYS.streakStepPercent]: String(DEFAULT_STREAK_STEP_PERCENT),
    [SETTING_KEYS.streakMaxPercent]: String(DEFAULT_STREAK_MAX_PERCENT),
    [SETTING_KEYS.adsterraCode]: '',
    [SETTING_KEYS.adsterraScriptUrl]: '',
    [SETTING_KEYS.adBannerSlotId]: '',
    [SETTING_KEYS.disableAdsForAdmin]: '1',
    [SETTING_KEYS.adsGloballyDisabled]: '0',
    [SETTING_KEYS.registrationOpen]: '1',
    [SETTING_KEYS.landingMetrics]: '',
  };
  for (const [k, v] of Object.entries(defaults)) {
    const exists = getDb().query<{ key: string }, [string]>('SELECT key FROM settings WHERE key = ?').get(k);
    if (!exists) setSetting(k, v);
  }
}

export function seedDefaultEggMappings(): void {
  const db = getDb();
  const count = db.query<{ c: number }, []>('SELECT COUNT(*) AS c FROM egg_mappings').get();
  if (count && count.c > 0) return;

  // Only seed illustrative rows when the admin hasn't configured anything yet.
  // Egg IDs are typical defaults for the Pterodactyl "Generic" nest (nest 1) and
  // MUST be reviewed & corrected in /dashboard/admin before deploying.
  const nestId = env.defaultNestId || 1;
  const seeds = [
    {
      label: 'Node.js',
      egg: 15,
      descId: 'Runtime JavaScript modern siap pakai untuk bot, API, dan aplikasi web.',
      descEn: 'Modern JavaScript runtime ready for bots, APIs, and web apps.',
      img: '',
      cmd: '',
    },
    {
      label: 'Python',
      egg: 16,
      descId: 'Runtime Python serbaguna untuk bot, scraper, dan layanan backend.',
      descEn: 'Versatile Python runtime for bots, scrapers, and backend services.',
      img: '',
      cmd: '',
    },
  ];
  const insert = db.prepare(
    `INSERT INTO egg_mappings (label, ptero_egg_id, ptero_nest_id, docker_image, startup_cmd, description_id, description_en, is_active, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
  );
  seeds.forEach((s, i) => insert.run(s.label, s.egg, nestId, s.img, s.cmd, s.descId, s.descEn, i));
  log.info(`Seed ${seeds.length} clean egg mappings (nest ${nestId}). Atur egg ID asli di /dashboard/admin.`);
}

export async function seedInitialAdmin(): Promise<void> {
  const db = getDb();
  const existing = db.query<{ id: number }, []>("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  if (existing) return;
  const passwordHash = await hashPassword(env.adminPassword);
  const referralCode = generateReferralCode(env.adminUsername);
  const pteroUsername = `${env.adminUsername.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16) || 'admin'}_${randomString(4)}`;
  const pteroPassword = generateStrongPassword(16);
  db.query(
    `INSERT INTO users (username, email, password_hash, role, language, xoin_balance, max_slots, referral_code, ptero_username, ptero_email, ptero_password)
     VALUES (?, ?, ?, 'admin', 'id', 0, 999999, ?, ?, ?, ?)`,
  ).run(env.adminUsername, env.adminEmail.toLowerCase(), passwordHash, referralCode, pteroUsername, `${pteroUsername}@zapplink.cv`, pteroPassword);
  log.info(`Admin awal dibuat: ${env.adminUsername} <${env.adminEmail}>. Segera ganti password default!`);
}

export async function bootstrapDatabase(): Promise<void> {
  initSchema();
  seedDefaultSettings();
  seedDefaultEggMappings();
  await seedInitialAdmin();
  log.info(`SQLite siap (${path.resolve(process.cwd(), env.databasePath)}), WAL aktif.`);
}

/* ───────────── Transactions ───────────── */

export function withTransaction<T>(fn: () => T): T {
  const db = getDb();
  const txn = db.transaction(fn);
  return txn();
}

export { BASE_DAILY_XOIN };
