import { getDb, withTransaction } from '../db';
import { Errors } from '../http';
import { evaluateRisk, logFingerprint, normalizeFingerprint, clientFingerprintHash } from './antiFarming';
import { provisionPterodactylUser } from './pteroProvisioning';
import { settleReferral } from './referral';
import { generateReferralCode, maskEmail } from '../security';
import { findUserByReferralCode, findUserByEmail, findUserByUsername, type UserRow } from '../auth';
import { readPublicSettings } from '../settings';
import { REFERRAL_BONUS_XOIN, STARTING_SLOTS } from '@shared/constants';
import { createLogger } from '../logger';
import type { ProvisionResult } from './pteroProvisioning';

const log = createLogger('registration');

export interface RegisterInput {
  username: string;
  email: string;
  passwordHash: string;
  discordId?: string | null;
  avatarUrl?: string | null;
  ip: string;
  rawFingerprint: string | null;
  referralCode?: string | null;
  language?: 'id' | 'en';
}

export interface RegisterResult {
  user: UserRow;
  referralStatus: 'valid' | 'flagged' | null;
  referralXoin: number;
  riskScore: number;
  flagged: boolean;
  provisioning: ProvisionResult;
}

/**
 * Creates a user row, evaluates anti-farming heuristics, settles any referral
 * (awarding +5 Xoin to both sides only when valid), logs fingerprints, and
 * kicks off Pterodactyl account provisioning.
 */
export async function registerUser(input: RegisterInput): Promise<RegisterResult> {
  const db = getDb();
  const settings = readPublicSettings();
  if (!settings.registrationOpen) {
    throw Errors.forbidden('Pendaftaran sedang ditutup sementara oleh admin.', 'Registration is temporarily closed by the admin.');
  }

  const username = input.username.trim();
  const email = input.email.trim().toLowerCase();

  if (findUserByUsername(username)) throw Errors.conflict('Username sudah digunakan.', 'Username is already taken.', { field: 'username' });
  if (findUserByEmail(email)) throw Errors.conflict('Email sudah terdaftar. Silakan masuk.', 'Email is already registered. Please sign in.', { field: 'email' });

  const fp = normalizeFingerprint(clientFingerprintHash(input.rawFingerprint));

  // Resolve referral code (valid & not self). Referrer may not exist → silently ignored.
  const referrer = input.referralCode ? findUserByReferralCode(input.referralCode.trim().toUpperCase()) : null;

  // Risk evaluation must run BEFORE inserting the new row so counts only reflect existing accounts.
  const verdict = evaluateRisk({
    ip: input.ip,
    fingerprint: fp,
    eventType: input.discordId ? 'discord_login' : 'register',
    referrer: referrer ? { id: referrer.id, ip: referrer.last_ip, fingerprint: referrer.device_fingerprint } : null,
  });

  let referralCode = generateReferralCode(username);
  for (let i = 0; i < 5 && findUserByReferralCode(referralCode); i++) referralCode = generateReferralCode(username);

  // Insert the user row first (FK for referrals requires the user to exist).
  const userId = withTransaction(() => {
    const res = db
      .query(
        `INSERT INTO users (username, email, password_hash, discord_id, avatar_url, role, language, xoin_balance, max_slots, referral_code, referred_by_user_id, last_ip, device_fingerprint, flag_reason)
         VALUES (?, ?, ?, ?, ?, 'user', ?, 0, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        username,
        email,
        input.passwordHash,
        input.discordId || null,
        input.avatarUrl || null,
        input.language || 'id',
        STARTING_SLOTS,
        referralCode,
        referrer?.id ?? null,
        input.ip,
        fp,
        verdict.flagged ? verdict.reasons.join('; ') || 'anti-farming flag' : null,
      );
    return Number(res.lastInsertRowid);
  });

  logFingerprint({
    userId,
    eventType: input.discordId ? 'discord_login' : 'register',
    ip: input.ip,
    fingerprint: fp,
    riskScore: verdict.riskScore,
    notes: verdict.reasons.join('; ') || 'ok',
  });

  // Settle referral AFTER user exists; flagged referrals are recorded but never paid.
  let referralStatus: 'valid' | 'flagged' | null = null;
  let referralXoin = 0;
  if (referrer && referrer.id !== userId) {
    const settled = settleReferral({
      referrerId: referrer.id,
      referredUserId: userId,
      flagged: verdict.flagged,
      riskScore: verdict.riskScore,
      reasons: verdict.reasons,
    });
    referralStatus = settled.status;
    referralXoin = settled.xoinAwarded;
    logFingerprint({
      userId,
      eventType: 'referral',
      ip: input.ip,
      fingerprint: fp,
      riskScore: verdict.riskScore,
      notes: settled.status === 'flagged' ? `referral flagged: ${verdict.reasons.join('; ')}` : `referral valid, +${REFERRAL_BONUS_XOIN} Xoin ke kedua pihak`,
    });
  }

  // Provision the Pterodactyl identity. This is best-effort: if the panel is
  // unreachable the credentials are stored and provisioning retries on deploy.
  const provisioning = await provisionPterodactylUser(userId, username);

  const user = db.query<UserRow, [number]>('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) throw Errors.server('Gagal membuat akun.', 'Failed to create account.');

  log.info(`User baru #${userId} ${username} (${maskEmail(email)}) risk=${verdict.riskScore} referral=${referralStatus ?? 'none'}`);

  return {
    user,
    referralStatus,
    referralXoin,
    riskScore: verdict.riskScore,
    flagged: verdict.flagged,
    provisioning,
  };
}
