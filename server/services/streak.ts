import { dailyRewardForCycle, daysBetweenYmd, cyclePercent, secondsUntilMidnight, ymdLocal, BASE_DAILY_XOIN } from '@shared/constants';
import type { DailyClaimState } from '@shared/types';
import { withTransaction, getDb } from '../db';
import { readPublicSettings } from '../settings';
import { Errors } from '../http';
import { logFingerprint } from './antiFarming';

interface StreakUserRow {
  id: number;
  streak_days: number;
  completed_cycles: number;
  last_claim_date: string | null;
  xoin_balance: number;
}

/**
 * Pure calculation of pending streak state. Never mutates.
 * Missing one or more days resets `streak_days` to 0 (next claim = Day 1 of Cycle 0,
 * 5 Xoin) — the Xoin balance itself is NEVER reduced.
 */
export function computeDailyState(row: { streak_days: number; completed_cycles: number; last_claim_date: string | null }, now = new Date()): DailyClaimState {
  const s = readPublicSettings();
  const stepPercent = s.streakStepPercent;
  const maxPercent = s.streakMaxPercent;
  const today = ymdLocal(now);

  // Cycle rewards preview [day1..day7] at the user's *current* completedCycles tier.
  const claimedToday = row.last_claim_date === today;

  // Determine whether the current streak is still alive.
  let effectiveStreak = row.streak_days;
  let broken = false;
  if (row.last_claim_date) {
    const gap = daysBetweenYmd(row.last_claim_date, today);
    if (gap > 1) {
      effectiveStreak = 0;
      broken = true;
    }
  }

  if (claimedToday) {
    // When Day 7 was claimed today, the stored streak was reset to 0 and the
    // cycle counter was bumped: the day just claimed is Day 7 of the previous cycle.
    const completedJustNow = row.streak_days === 0 && row.completed_cycles > 0;
    const priorCycles = completedJustNow ? Math.max(0, row.completed_cycles - 1) : row.completed_cycles;
    const claimedDay = completedJustNow ? 7 : Math.min(6, Math.max(1, effectiveStreak));
    const claimedReward = dailyRewardForCycle(priorCycles, stepPercent, maxPercent);
    const nextCycles = completedJustNow ? row.completed_cycles : row.completed_cycles;
    const nextReward = dailyRewardForCycle(nextCycles, stepPercent, maxPercent);
    return {
      claimedToday: true,
      streakDays: effectiveStreak,
      completedCycles: nextCycles,
      cyclePercent: cyclePercent(nextCycles, stepPercent, maxPercent),
      nextReward,
      nextDay: claimedDay >= 7 ? 1 : claimedDay + 1,
      claimedDay,
      secondsUntilReset: secondsUntilMidnight(now),
      lastClaimDate: row.last_claim_date,
      baseReward: BASE_DAILY_XOIN,
      cycleRewards: Array.from({ length: 7 }, () => claimedReward),
      stepPercent,
      maxPercent,
    };
  }

  // Not claimed today: nextDay is (effectiveStreak % 7) + 1 within the current cycle; if broken, reset to Day 1.
  const streakForNext = broken ? 0 : effectiveStreak;
  const nextDay = (streakForNext % 7) + 1;
  // A broken streak restarts at Cycle 0 tier (5 Xoin) on the next claim, while
  // the user's existing Xoin balance is never reduced.
  const effectiveCycles = broken ? 0 : row.completed_cycles;
  const nextReward = dailyRewardForCycle(effectiveCycles, stepPercent, maxPercent);
  return {
    claimedToday: false,
    streakDays: streakForNext,
    completedCycles: effectiveCycles,
    cyclePercent: cyclePercent(effectiveCycles, stepPercent, maxPercent),
    nextReward,
    nextDay,
    cycleRewards: Array.from({ length: 7 }, () => nextReward),
    claimedDay: null,
    secondsUntilReset: secondsUntilMidnight(now),
    lastClaimDate: row.last_claim_date,
    baseReward: BASE_DAILY_XOIN,
    stepPercent,
    maxPercent,
  };
}

export interface ClaimOutcome {
  awarded: number;
  xoinBalance: number;
  streakDays: number;
  completedCycles: number;
  claimedDay: number;
  cycleBroken: boolean;
}

/**
 * Atomic claim. If the user has missed ≥1 full day since last_claim_date, the
 * streak resets BEFORE awarding so Day 1 is always at Cycle 0 reward (5 Xoin).
 */
export function performDailyClaim(userId: number, meta: { ip: string; fingerprint: string | null }, now = new Date()): ClaimOutcome {
  const s = readPublicSettings();
  const today = ymdLocal(now);

  return withTransaction(() => {
    const db = getDb();
    const row = db.query<StreakUserRow, [number]>(
      'SELECT id, streak_days, completed_cycles, last_claim_date, xoin_balance FROM users WHERE id = ?',
    ).get(userId);
    if (!row) throw Errors.notFound('User tidak ditemukan.', 'User not found.');

    if (row.last_claim_date === today) {
      throw Errors.conflict('Kamu sudah klaim hari ini. Kembali lagi besok!', 'You already claimed today. Come back tomorrow!');
    }

    let streakDays = row.streak_days;
    let completedCycles = row.completed_cycles;
    let cycleBroken = false;

    if (row.last_claim_date) {
      const gap = daysBetweenYmd(row.last_claim_date, today);
      if (gap > 1) {
        // Streak broken: reset to Day 1 of Cycle 0. Xoin balance untouched.
        streakDays = 0;
        completedCycles = 0;
        cycleBroken = true;
      }
    }

    // Determine day within the 7-day cycle and apply cycle completion.
    const dayInCycle = (streakDays % 7) + 1; // 1..7
    const completedThisClaim = dayInCycle === 7;
    const reward = dailyRewardForCycle(completedCycles, s.streakStepPercent, s.streakMaxPercent);

    const newStreak = completedThisClaim ? 0 : dayInCycle;
    const newCycles = completedThisClaim ? completedCycles + 1 : completedCycles;

    // Note: We award using the PRE-completion tier (reward), then bump completedCycles,
    // so Day 7 finishes the cycle and the *next* claim benefits from the +tier %.
    const awarded = reward;
    const newBalance = row.xoin_balance + awarded;

    db.query(
      `UPDATE users SET xoin_balance = ?, streak_days = ?, completed_cycles = ?, last_claim_date = ? WHERE id = ?`,
    ).run(newBalance, newStreak, newCycles, today, userId);

    db.query(
      `INSERT INTO fingerprint_logs (user_id, event_type, ip_address, device_fingerprint, risk_score, notes)
       VALUES (?, 'daily_claim', ?, ?, 0, ?)`,
    ).run(userId, meta.ip, meta.fingerprint, `day ${dayInCycle} of cycle; +${awarded} Xoin`);

    return {
      awarded,
      xoinBalance: newBalance,
      streakDays: newStreak,
      completedCycles: newCycles,
      claimedDay: dayInCycle,
      cycleBroken,
    };
  });
}

export { logFingerprint };
