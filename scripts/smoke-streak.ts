/**
 * Streak-escalation and missed-day verification.
 * Directly invokes the streak service against the real SQLite DB so we can
 * simulate days via `now` without waiting 7 days.
 *
 * Usage: bun scripts/smoke-streak.ts
 */
export {};
process.env.DATABASE_PATH = process.env.DATABASE_PATH || './data/zapplink.sqlite';

import { bootstrapDatabase, getDb, getSetting, setSetting } from '../server/db';
import { computeDailyState, performDailyClaim } from '../server/services/streak';
import { dailyRewardForCycle, ymdLocal } from '../shared/constants';
import { SETTING_KEYS } from '../shared/constants';

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) {
    pass++;
    console.log(`  PASS  ${name}`);
  } else {
    fail++;
    console.log(`  FAIL  ${name}`, extra !== undefined ? JSON.stringify(extra) : '');
  }
}

await bootstrapDatabase();
const db = getDb();

// Save + force deterministic streak settings
const prevStep = getSetting(SETTING_KEYS.streakStepPercent, '20');
const prevMax = getSetting(SETTING_KEYS.streakMaxPercent, '200');
setSetting(SETTING_KEYS.streakStepPercent, '20');
setSetting(SETTING_KEYS.streakMaxPercent, '200');

const rand = Math.random().toString(36).slice(2, 8);
const res = db
  .query(
    `INSERT INTO users (username, email, password_hash, role, xoin_balance, max_slots, referral_code) VALUES (?, ?, 'x', 'user', 100, 1, ?)`,
  )
  .run(`streak_${rand}`, `streak_${rand}@example.com`, `STK${rand.toUpperCase()}`);
const userId = Number(res.lastInsertRowid);

console.log(`\n== Streak test for user #${userId} ==\n`);

// Baseline: user already has 100 Xoin; this must NEVER decrease.
const base = new Date(2026, 0, 10, 12, 0, 0); // Jan 10, 2026 local noon
let now = base;

/* Days 1..6 of cycle 0: 5 Xoin each */
let total = 100;
for (let day = 1; day <= 6; day++) {
  const out = performDailyClaim(userId, { ip: '127.0.0.1', fingerprint: null }, now);
  total += 5;
  check(`Cycle 0 day ${day}: +5 Xoin (dayIndex ${out.claimedDay})`, out.awarded === 5 && out.claimedDay === day && out.xoinBalance === total && out.completedCycles === 0, out);
  now = new Date(now.getTime() + 86_400_000);
}

/* Day 7 completes cycle 0 at the current tier (5), then bumps completedCycles to 1 */
{
  const out = performDailyClaim(userId, { ip: '127.0.0.1', fingerprint: null }, now);
  total += 5;
  check('Cycle 0 day 7: +5 Xoin, completedCycles→1, streak resets to 0', out.awarded === 5 && out.claimedDay === 7 && out.completedCycles === 1 && out.streakDays === 0 && out.xoinBalance === total, out);
  now = new Date(now.getTime() + 86_400_000);
}

/* Cycle 1 (week 2, +20%) → each claim is 6 Xoin, days 1..7 */
for (let day = 1; day <= 7; day++) {
  const out = performDailyClaim(userId, { ip: '127.0.0.1', fingerprint: null }, now);
  total += 6;
  const ok = out.awarded === 6 && out.claimedDay === day && out.xoinBalance === total;
  check(`Cycle 1 day ${day}: +6 Xoin`, ok, out);
  now = new Date(now.getTime() + 86_400_000);
}
{
  const state = computeDailyState(db.query<any, [number]>('SELECT * FROM users WHERE id = ?').get(userId)!, now);
  check('After cycle 1: completedCycles=2, next reward 7 Xoin (+40%)', state.completedCycles === 2 && state.nextReward === 7 && state.cyclePercent === 140, state);
  check('Insufficient state.claimedToday=false', state.claimedToday === false, state);
}

/* Cycle 2 day 1..3 then MISS a day */
for (let day = 1; day <= 3; day++) {
  const out = performDailyClaim(userId, { ip: '127.0.0.1', fingerprint: null }, now);
  total += 7;
  check(`Cycle 2 day ${day}: +7 Xoin`, out.awarded === 7 && out.xoinBalance === total, out);
  now = new Date(now.getTime() + 86_400_000);
}
// Skip one full day → now + 2 days from last claim
const brokenNow = new Date(now.getTime() + 86_400_000);
{
  const before = computeDailyState(db.query<any, [number]>('SELECT * FROM users WHERE id = ?').get(userId)!, brokenNow);
  check('Missed day: daily state shows streak reset to 0, day 1 target, reward 5 Xoin', before.streakDays === 0 && before.nextDay === 1 && before.nextReward === 5, before);
  const out = performDailyClaim(userId, { ip: '127.0.0.1', fingerprint: null }, brokenNow);
  total += 5;
  check('After miss: claim gives 5 Xoin (day 1), cycle reset, balance NOT reduced', out.awarded === 5 && out.claimedDay === 1 && out.completedCycles === 0 && out.cycleBroken === true && out.xoinBalance === total, out);
  check('Balance after miss equals previous total + 5 (no Xoin lost)', out.xoinBalance === total, { balance: out.xoinBalance, expected: total });
  const row = db.query<{ xoin_balance: number }, [number]>('SELECT xoin_balance FROM users WHERE id = ?').get(userId)!;
  check('Persisted balance matches in-memory total', row.xoin_balance === total, row);
}

/* Escalation cap: completedCycles 50 with max 200% → 10 Xoin max */
{
  const capped = dailyRewardForCycle(50, 20, 200);
  check('Reward cap: cycle 50 with max 200% → 10 Xoin', capped === 10, capped);
  const tier3 = dailyRewardForCycle(3, 20, 200);
  check('Cycle 3 → 8 Xoin (100% + 60%)', tier3 === 8, tier3);
}

/* Non-consecutive gap of exactly 1 day (yesterday → today) must NOT break */
{
  // Reset user to last_claim_date = yesterday via manual SQL and streak 3
  const y = new Date(2026, 5, 15, 12, 0, 0);
  const today = new Date(2026, 5, 16, 9, 0, 0);
  db.query('UPDATE users SET last_claim_date = ?, streak_days = 3, completed_cycles = 0 WHERE id = ?').run(ymdLocal(y), userId);
  const st = computeDailyState(db.query<any, [number]>('SELECT * FROM users WHERE id = ?').get(userId)!, today);
  check('Consecutive day (gap=1): streak stays 3, nextDay=4, not claimed today', st.streakDays === 3 && st.nextDay === 4 && !st.claimedToday, st);
  // Note: after the missed-day test the user is at completedCycles=0, so day 4 in cycle 0 → 5 Xoin.
  const out = performDailyClaim(userId, { ip: '127.0.0.1', fingerprint: null }, today);
  check('Consecutive claim: awarded 5, day 4, cycleBroken=false', out.awarded === 5 && out.claimedDay === 4 && out.cycleBroken === false, out);
  const st2 = computeDailyState(db.query<any, [number]>('SELECT * FROM users WHERE id = ?').get(userId)!, today);
  check('After claiming day 4: claimedDay=4, nextDay=5, streakDays=4', st2.claimedDay === 4 && st2.nextDay === 5 && st2.streakDays === 4 && st2.claimedToday === true, st2);
}

// Restore settings
setSetting(SETTING_KEYS.streakStepPercent, prevStep);
setSetting(SETTING_KEYS.streakMaxPercent, prevMax);

// Cleanup the temporary user
db.query('DELETE FROM fingerprint_logs WHERE user_id = ?').run(userId);
db.query('DELETE FROM users WHERE id = ?').run(userId);

console.log(`\n== STREAK RESULT: ${pass} passed, ${fail} failed ==\n`);
process.exit(fail > 0 ? 1 : 0);
