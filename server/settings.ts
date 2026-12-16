import { discordConfigured } from './config';
import { getBoolSetting, getIntSetting, getSetting, setSetting } from './db';
import { SETTING_KEYS, type PublicSettings } from '@shared/constants';

export function readPublicSettings(): PublicSettings {
  const apiKey = getSetting(SETTING_KEYS.pteroApiKey, '');
  const panelUrl = getSetting(SETTING_KEYS.pteroPanelUrl, '').replace(/\/+$/, '');
  return {
    pteroPanelUrl: panelUrl,
    pteroClientUrl: (getSetting(SETTING_KEYS.pteroClientUrl, '') || panelUrl).replace(/\/+$/, ''),
    pteroConfigured: Boolean(panelUrl && apiKey),
    defaultMemoryMb: getIntSetting(SETTING_KEYS.defaultMemory, 512),
    defaultCpuPercent: getIntSetting(SETTING_KEYS.defaultCpu, 50),
    defaultDiskMb: getIntSetting(SETTING_KEYS.defaultDisk, 3072),
    defaultSwapMb: getIntSetting(SETTING_KEYS.defaultSwap, 0),
    defaultIoBlock: getIntSetting(SETTING_KEYS.defaultIo, 500),
    defaultDatabases: getIntSetting(SETTING_KEYS.defaultDatabases, 0),
    defaultAllocations: getIntSetting(SETTING_KEYS.defaultAllocations, 1),
    defaultBackups: getIntSetting(SETTING_KEYS.defaultBackups, 0),
    slotCostXoin: getIntSetting(SETTING_KEYS.slotCostXoin, 15),
    streakStepPercent: getIntSetting(SETTING_KEYS.streakStepPercent, 20),
    streakMaxPercent: getIntSetting(SETTING_KEYS.streakMaxPercent, 200),
    adsterraCode: getSetting(SETTING_KEYS.adsterraCode, ''),
    adsterraScriptUrl: getSetting(SETTING_KEYS.adsterraScriptUrl, ''),
    adBannerSlotId: getSetting(SETTING_KEYS.adBannerSlotId, ''),
    disableAdsForAdmin: getBoolSetting(SETTING_KEYS.disableAdsForAdmin, true),
    adsGloballyDisabled: getBoolSetting(SETTING_KEYS.adsGloballyDisabled, false),
    registrationOpen: getBoolSetting(SETTING_KEYS.registrationOpen, true),
    discordConfigured,
  };
}

export interface AdminSettingsInput {
  pteroPanelUrl?: string;
  pteroClientUrl?: string;
  /** Optional: leave undefined to keep the existing API key untouched. */
  pteroApiKey?: string;
  defaultMemoryMb?: number;
  defaultCpuPercent?: number;
  defaultDiskMb?: number;
  defaultSwapMb?: number;
  defaultIoBlock?: number;
  defaultDatabases?: number;
  defaultAllocations?: number;
  defaultBackups?: number;
  slotCostXoin?: number;
  streakStepPercent?: number;
  streakMaxPercent?: number;
  adsterraCode?: string;
  adsterraScriptUrl?: string;
  adBannerSlotId?: string;
  disableAdsForAdmin?: boolean;
  adsGloballyDisabled?: boolean;
  registrationOpen?: boolean;
}

function clampInt(n: unknown, min: number, max: number, fallback: number): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? Math.trunc(n) : fallback;
  return Math.min(max, Math.max(min, v));
}

export function writeSettings(patch: AdminSettingsInput): PublicSettings {
  const num = (key: string, value: unknown, min: number, max: number, fallback: number) => {
    if (value === undefined || value === null) return;
    setSetting(key, String(clampInt(value, min, max, fallback)));
  };
  if (patch.pteroPanelUrl !== undefined) setSetting(SETTING_KEYS.pteroPanelUrl, String(patch.pteroPanelUrl).trim().replace(/\/+$/, ''));
  if (patch.pteroClientUrl !== undefined) setSetting(SETTING_KEYS.pteroClientUrl, String(patch.pteroClientUrl).trim().replace(/\/+$/, ''));
  if (patch.pteroApiKey !== undefined && patch.pteroApiKey.trim() !== '') setSetting(SETTING_KEYS.pteroApiKey, patch.pteroApiKey.trim());
  num(SETTING_KEYS.defaultMemory, patch.defaultMemoryMb, 64, 65536, 512);
  num(SETTING_KEYS.defaultCpu, patch.defaultCpuPercent, 10, 1600, 50);
  num(SETTING_KEYS.defaultDisk, patch.defaultDiskMb, 64, 262144, 3072);
  num(SETTING_KEYS.defaultSwap, patch.defaultSwapMb, 0, 65536, 0);
  num(SETTING_KEYS.defaultIo, patch.defaultIoBlock, 10, 1000, 500);
  num(SETTING_KEYS.defaultDatabases, patch.defaultDatabases, 0, 50, 0);
  num(SETTING_KEYS.defaultAllocations, patch.defaultAllocations, 0, 50, 1);
  num(SETTING_KEYS.defaultBackups, patch.defaultBackups, 0, 50, 0);
  num(SETTING_KEYS.slotCostXoin, patch.slotCostXoin, 1, 100000, 15);
  num(SETTING_KEYS.streakStepPercent, patch.streakStepPercent, 0, 200, 20);
  num(SETTING_KEYS.streakMaxPercent, patch.streakMaxPercent, 100, 10000, 200);
  if (patch.adsterraCode !== undefined) setSetting(SETTING_KEYS.adsterraCode, String(patch.adsterraCode));
  if (patch.adsterraScriptUrl !== undefined) setSetting(SETTING_KEYS.adsterraScriptUrl, String(patch.adsterraScriptUrl).trim());
  if (patch.adBannerSlotId !== undefined) setSetting(SETTING_KEYS.adBannerSlotId, String(patch.adBannerSlotId).trim());
  if (patch.disableAdsForAdmin !== undefined) setSetting(SETTING_KEYS.disableAdsForAdmin, patch.disableAdsForAdmin ? '1' : '0');
  if (patch.adsGloballyDisabled !== undefined) setSetting(SETTING_KEYS.adsGloballyDisabled, patch.adsGloballyDisabled ? '1' : '0');
  if (patch.registrationOpen !== undefined) setSetting(SETTING_KEYS.registrationOpen, patch.registrationOpen ? '1' : '0');
  return readPublicSettings();
}

/** Ensure streak maxPercent is never below stepPercent's base 100. */
export function normalizeStreakSettings(): void {
  const step = getIntSetting(SETTING_KEYS.streakStepPercent, 20);
  const max = getIntSetting(SETTING_KEYS.streakMaxPercent, 200);
  if (max < 100 + step) setSetting(SETTING_KEYS.streakMaxPercent, String(100 + step));
}
