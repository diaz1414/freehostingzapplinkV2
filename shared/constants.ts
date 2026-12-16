// Shared between Bun backend and React frontend — no runtime side effects.

export type Lang = 'id' | 'en';
export const LANGS: Lang[] = ['id', 'en'];

export const BASE_DAILY_XOIN = 5;
export const REFERRAL_BONUS_XOIN = 5;
export const DEFAULT_SLOT_COST_XOIN = 15;
export const STARTING_SLOTS = 1;
export const STARTING_XOIN = 0;

/** Attachment rules — MUST be enforced identically on both client and server. */
export const MAX_ATTACHMENTS = 3;
export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'] as const;

/** When a streak is broken, the user restarts at Day 1 of Cycle 0 (never loses Xoin). */
export const DEFAULT_STREAK_STEP_PERCENT = 20;
export const DEFAULT_STREAK_MAX_PERCENT = 200;

export const TICKET_CATEGORIES = ['technical', 'billing', 'account', 'abuse', 'other'] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const PTERODACTYL_API_BASE = '/api/application';

export const SETTING_KEYS = {
  pteroPanelUrl: 'ptero_panel_url',
  pteroClientUrl: 'ptero_client_url',
  pteroApiKey: 'ptero_api_key',
  pteroClientApiKey: 'ptero_client_api_key',
  defaultMemory: 'default_memory_mb',
  defaultCpu: 'default_cpu_percent',
  defaultDisk: 'default_disk_mb',
  defaultSwap: 'default_swap_mb',
  defaultIo: 'default_io_block',
  defaultDatabases: 'default_databases',
  defaultAllocations: 'default_allocations',
  defaultBackups: 'default_backups',
  slotCostXoin: 'slot_cost_xoin',
  streakStepPercent: 'streak_step_percent',
  streakMaxPercent: 'streak_max_percent',
  adsterraCode: 'adsterra_banner_code',
  adsterraScriptUrl: 'adsterra_script_url',
  adBannerSlotId: 'ad_banner_slot_id',
  disableAdsForAdmin: 'disable_ads_for_admin',
  adsGloballyDisabled: 'ads_globally_disabled',
  registrationOpen: 'registration_open',
  landingMetrics: 'landing_metrics_json',
  commerceEnabled: 'commerce_enabled',
  topupsEnabled: 'topups_enabled',
  backupsEnabled: 'backups_enabled',
  topupMinRupiah: 'topup_min_rupiah',
  xoinPerTenThousand: 'xoin_per_ten_thousand',
  paidPackagesJson: 'paid_packages_json',
  paidNodeId: 'paid_node_id',
  paidLifecycleApiKey: 'paid_lifecycle_api_key',
} as const;

export interface PublicSettings {
  pteroPanelUrl: string;
  pteroClientUrl: string;
  pteroConfigured: boolean;
  pteroClientApiKeySet: boolean;
  defaultMemoryMb: number;
  defaultCpuPercent: number;
  defaultDiskMb: number;
  defaultSwapMb: number;
  defaultIoBlock: number;
  defaultDatabases: number;
  defaultAllocations: number;
  defaultBackups: number;
  slotCostXoin: number;
  streakStepPercent: number;
  streakMaxPercent: number;
  adsterraCode: string;
  adsterraScriptUrl: string;
  adBannerSlotId: string;
  disableAdsForAdmin: boolean;
  adsGloballyDisabled: boolean;
  registrationOpen: boolean;
  discordConfigured: boolean;
  commerceEnabled: boolean;
  topupsEnabled: boolean;
  backupsEnabled: boolean;
  topupMinRupiah: number;
  xoinPerTenThousand: number;
  paidPackagesJson: string;
  paidNodeId: number;
}

/** Compute the daily Xoin reward for the user's NEXT/current claim. */
export function dailyRewardForCycle(
  completedCycles: number,
  stepPercent = DEFAULT_STREAK_STEP_PERCENT,
  maxPercent = DEFAULT_STREAK_MAX_PERCENT,
): number {
  const pct = Math.min(100 + Math.max(0, completedCycles) * Math.max(0, stepPercent), Math.max(100, maxPercent));
  return Math.max(1, Math.floor((BASE_DAILY_XOIN * pct) / 100));
}

export function cyclePercent(completedCycles: number, stepPercent = DEFAULT_STREAK_STEP_PERCENT, maxPercent = DEFAULT_STREAK_MAX_PERCENT): number {
  return Math.min(100 + Math.max(0, completedCycles) * Math.max(0, stepPercent), Math.max(100, maxPercent));
}

/** Local-time YYYY-MM-DD helper used for streak calculations. */
export function ymdLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysBetweenYmd(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  const ua = Date.UTC(ay, am - 1, ad);
  const ub = Date.UTC(by, bm - 1, bd);
  return Math.round((ub - ua) / 86_400_000);
}

/** Seconds until the next local midnight (claim resets at 00:00 local time). */
export function secondsUntilMidnight(now = new Date()): number {
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  return Math.max(0, Math.floor((next.getTime() - now.getTime()) / 1000));
}
