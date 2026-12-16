import { getDb } from '../db';
import { fingerprintHash, maskIp } from '../security';
import { createLogger } from '../logger';

const log = createLogger('anti-farming');

/**
 * Anti-Farming Engine
 *
 * Tracks registrations / referrals against (device_fingerprint, ip_address).
 * Heuristics (risk score 0..100):
 *   - Same device fingerprint used by ≥2 different accounts          → +60
 *   - Same IP used by ≥3 different accounts within 24 hours          → +35 (mobile NAT tolerant)
 *   - Same device fingerprint registered an account within 10 min    → +25
 *   - Self-referral (referrer == referred)                           → +100 (always flagged)
 *   - Referrer & referred share device fingerprint                    → +70
 *   - Referrer & referred share IP                                   → +45
 * Flag threshold: risk score ≥ 60 ⇒ referral status = 'flagged', no Xoin payout.
 */

export interface AntiFarmingInput {
  userId: number | null;
  eventType: 'register' | 'login' | 'daily_claim' | 'referral' | 'discord_login';
  ip: string;
  fingerprint: string | null;
  username?: string;
  referralCode?: string | null;
}

export interface AntiFarmingVerdict {
  riskScore: number;
  flagged: boolean;
  reasons: string[];
}

export function normalizeFingerprint(fp: string | null | undefined): string | null {
  if (!fp) return null;
  const clean = fp.trim().toLowerCase();
  if (!/^[a-f0-9]{32,128}$/.test(clean)) return null;
  return clean;
}

function countUsersByFingerprint(fp: string, excludeUserId?: number | null): number {
  const row = excludeUserId
    ? getDb().query<{ c: number }, [string, number]>('SELECT COUNT(*) AS c FROM users WHERE device_fingerprint = ? AND id != ?').get(fp, excludeUserId)
    : getDb().query<{ c: number }, [string]>('SELECT COUNT(*) AS c FROM users WHERE device_fingerprint = ?').get(fp);
  return row?.c ?? 0;
}

function countRecentUsersByIp(ip: string, hours = 24, excludeUserId?: number | null): number {
  const since = new Date(Date.now() - hours * 3600_000).toISOString().replace('T', ' ').slice(0, 19);
  const row = excludeUserId
    ? getDb().query<{ c: number }, [string, string, number]>(
        "SELECT COUNT(*) AS c FROM users WHERE last_ip = ? AND created_at >= ? AND id != ?",
      ).get(ip, since, excludeUserId)
    : getDb().query<{ c: number }, [string, string]>("SELECT COUNT(*) AS c FROM users WHERE last_ip = ? AND created_at >= ?").get(ip, since);
  return row?.c ?? 0;
}

function hasRecentFingerprintEvent(fp: string, minutes = 10): boolean {
  const since = new Date(Date.now() - minutes * 60_000).toISOString().replace('T', ' ').slice(0, 19);
  const row = getDb().query<{ c: number }, [string, string]>(
    "SELECT COUNT(*) AS c FROM fingerprint_logs WHERE device_fingerprint = ? AND created_at >= ? AND event_type IN ('register','discord_login')",
  ).get(fp, since);
  return (row?.c ?? 0) > 0;
}

/** Evaluate risk for a registration/referral event BEFORE inserting the user row. */
export function evaluateRisk(input: {
  ip: string;
  fingerprint: string | null;
  eventType: string;
  referrer?: { id: number; ip: string | null; fingerprint: string | null } | null;
  isSelfReferral?: boolean;
}): AntiFarmingVerdict {
  let score = 0;
  const reasons: string[] = [];
  const fp = normalizeFingerprint(input.fingerprint);

  if (fp) {
    const fpCount = countUsersByFingerprint(fp);
    if (fpCount >= 2) {
      score += 60;
      reasons.push(`device_fingerprint dipakai ${fpCount + 1}+ akun`);
    } else if (fpCount === 1) {
      score += 35;
      reasons.push('device_fingerprint sudah dipakai 1 akun lain');
    }
    if (hasRecentFingerprintEvent(fp, 10) && input.eventType === 'register') {
      score += 25;
      reasons.push('registrasi baru dari device yang sama dalam 10 menit');
    }
  }

  const ipCount = countRecentUsersByIp(input.ip, 24);
  if (ipCount >= 3) {
    score += 35;
    reasons.push(`IP dipakai ${ipCount + 1} akun dalam 24 jam`);
  } else if (ipCount === 2) {
    score += 20;
    reasons.push('IP dipakai 3 akun dalam 24 jam');
  }

  if (input.isSelfReferral) {
    score += 100;
    reasons.push('self-referral terdeteksi');
  }

  if (input.referrer) {
    if (fp && input.referrer.fingerprint && fp === normalizeFingerprint(input.referrer.fingerprint)) {
      score += 70;
      reasons.push('device fingerprint sama dengan referrer');
    }
    if (input.referrer.ip && input.referrer.ip === input.ip) {
      score += 45;
      reasons.push('IP sama dengan referrer');
    }
  }

  return { riskScore: Math.min(100, score), flagged: score >= 60, reasons };
}

export function logFingerprint(input: AntiFarmingInput & { riskScore: number; notes?: string }): void {
  try {
    getDb().query(
      `INSERT INTO fingerprint_logs (user_id, event_type, ip_address, device_fingerprint, risk_score, notes)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(input.userId, input.eventType, input.ip, normalizeFingerprint(input.fingerprint), input.riskScore, input.notes || null);
  } catch (err) {
    log.warn('Gagal menulis fingerprint_logs', err);
  }
}

export function clientFingerprintHash(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Accept already-hashed 64-hex client fingerprint as-is (lowercased).
  if (/^[a-f0-9]{64}$/i.test(trimmed)) return trimmed.toLowerCase();
  // Otherwise hash it server-side with a pepper so raw client strings are never stored.
  return fingerprintHash(trimmed);
}

export function summarizeIp(ip: string | null | undefined): string {
  return maskIp(ip);
}
