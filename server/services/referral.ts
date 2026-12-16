import { getDb } from '../db';
import { REFERRAL_BONUS_XOIN } from '@shared/constants';
import type { ReferralRow, ReferralStats } from '@shared/types';
import { maskEmail } from '../security';
import { mapReferralRow } from '../auth';

export function recordReferralClick(referrerId: number, meta: { ip: string; fingerprint: string | null; userAgent: string }): void {
  getDb().query(
    `INSERT INTO referral_clicks (referrer_user_id, visitor_ip, device_fingerprint, user_agent) VALUES (?, ?, ?, ?)`,
  ).run(referrerId, meta.ip, meta.fingerprint, meta.userAgent.slice(0, 300));
}

export interface ReferralRewardInput {
  referrerId: number;
  referredUserId: number;
  flagged: boolean;
  riskScore: number;
  reasons: string[];
}

/**
 * Create the referral record and (only if not flagged) award +5 Xoin to BOTH
 * the referrer and the newly registered user atomically.
 */
export function settleReferral(input: ReferralRewardInput): { status: 'valid' | 'flagged'; xoinAwarded: number } {
  const db = getDb();
  const txn = db.transaction(() => {
    const existing = db.query<{ id: number }, [number]>('SELECT id FROM referrals WHERE referred_user_id = ?').get(input.referredUserId);
    if (existing) return { status: 'valid' as const, xoinAwarded: 0 };

    if (input.flagged) {
      const reason = input.reasons.join('; ') || `risk_score=${input.riskScore}`;
      db.query(
        `INSERT INTO referrals (referrer_user_id, referred_user_id, status, xoin_awarded, reason) VALUES (?, ?, 'flagged', 0, ?)`,
      ).run(input.referrerId, input.referredUserId, reason);
      return { status: 'flagged' as const, xoinAwarded: 0 };
    }

    db.query(
      `INSERT INTO referrals (referrer_user_id, referred_user_id, status, xoin_awarded, reason) VALUES (?, ?, 'valid', ?, NULL)`,
    ).run(input.referrerId, input.referredUserId, REFERRAL_BONUS_XOIN);

    // Award both sides. Guard against missing referrer row.
    db.query('UPDATE users SET xoin_balance = xoin_balance + ? WHERE id = ?').run(REFERRAL_BONUS_XOIN, input.referrerId);
    db.query('UPDATE users SET xoin_balance = xoin_balance + ? WHERE id = ?').run(REFERRAL_BONUS_XOIN, input.referredUserId);

    return { status: 'valid' as const, xoinAwarded: REFERRAL_BONUS_XOIN };
  });
  return txn();
}

export function getReferralStats(referrerUserId: number): ReferralStats {
  const db = getDb();
  const clicks = db.query<{ c: number }, [number]>('SELECT COUNT(*) AS c FROM referral_clicks WHERE referrer_user_id = ?').get(referrerUserId);
  const base = db
    .query<{ status: string; c: number; total: number }, [number]>(
      'SELECT status, COUNT(*) AS c, COALESCE(SUM(xoin_awarded),0) AS total FROM referrals WHERE referrer_user_id = ? GROUP BY status',
    )
    .all(referrerUserId);

  let valid = 0;
  let flagged = 0;
  let pending = 0;
  let xoin = 0;
  for (const b of base) {
    if (b.status === 'valid') valid += b.c;
    else if (b.status === 'flagged') flagged += b.c;
    else pending += b.c;
    xoin += b.total;
  }

  const rows = db
    .query<Record<string, unknown>, [number]>(
      `SELECT r.*, u.username AS referred_username, u.email AS referred_email
       FROM referrals r JOIN users u ON u.id = r.referred_user_id
       WHERE r.referrer_user_id = ?
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 200`,
    )
    .all(referrerUserId)
    .map((r) => mapReferralRow({ ...r, referred_email_masked: maskEmail(String(r.referred_email || '')) }));

  const recentClicks = db
    .query<{ id: number; visitor_ip: string; created_at: string }, [number]>(
      'SELECT id, visitor_ip, created_at FROM referral_clicks WHERE referrer_user_id = ? ORDER BY id DESC LIMIT 20',
    )
    .all(referrerUserId)
    .map((r) => ({ id: r.id, visitorIp: r.visitor_ip, createdAt: r.created_at }));

  return {
    totalClicks: clicks?.c ?? 0,
    totalReferrals: valid + flagged + pending,
    validReferrals: valid,
    flaggedReferrals: flagged,
    pendingReferrals: pending,
    totalXoinEarned: xoin,
    referrals: rows as ReferralRow[],
    recentClicks,
  };
}
