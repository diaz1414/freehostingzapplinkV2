import { discordConfigured } from './config';
import { getBoolSetting, getIntSetting, getSetting, setSetting } from './db';
import { SETTING_KEYS, type PublicSettings } from '@shared/constants';
import { encryptSecret } from './security';

export function readPublicSettings(): PublicSettings {
  const apiKey = getSetting(SETTING_KEYS.pteroApiKey, '');
  const panelUrl = getSetting(SETTING_KEYS.pteroPanelUrl, '').replace(/\/+$/, '');
  return {
    pteroPanelUrl: panelUrl,
    pteroClientUrl: (getSetting(SETTING_KEYS.pteroClientUrl, '') || panelUrl).replace(/\/+$/, ''),
    pteroConfigured: Boolean(panelUrl && apiKey),
    pteroClientApiKeySet: Boolean(getSetting(SETTING_KEYS.pteroClientApiKey, '')),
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
    commerceEnabled: getBoolSetting(SETTING_KEYS.commerceEnabled, false),
    topupsEnabled: getBoolSetting(SETTING_KEYS.topupsEnabled, false),
    backupsEnabled: getBoolSetting(SETTING_KEYS.backupsEnabled, false),
    topupMinRupiah: getIntSetting(SETTING_KEYS.topupMinRupiah, 10000),
    xoinPerTenThousand: getIntSetting(SETTING_KEYS.xoinPerTenThousand, 100),
    paidPackagesJson: getSetting(SETTING_KEYS.paidPackagesJson, JSON.stringify([
      { name: 'Starter', price: 20000, memoryMb: 1024, cpuPercent: 100, diskMb: 10240 },
      { name: 'Basic', price: 35000, memoryMb: 2048, cpuPercent: 150, diskMb: 20480 },
      { name: 'Plus', price: 50000, memoryMb: 4096, cpuPercent: 250, diskMb: 40960 },
      { name: 'Pro', price: 75000, memoryMb: 6144, cpuPercent: 350, diskMb: 61440 },
    ])),
    paidNodeId: getIntSetting(SETTING_KEYS.paidNodeId, 0),
  };
}

export interface AdminSettingsInput {
  pteroPanelUrl?: string;
  pteroClientUrl?: string;
  /** Optional: leave undefined to keep the existing API key untouched. */
  pteroApiKey?: string;
  pteroClientApiKey?: string;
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
  commerceEnabled?: boolean;
  topupsEnabled?: boolean;
  backupsEnabled?: boolean;
  topupMinRupiah?: number;
  xoinPerTenThousand?: number;
  paidPackagesJson?: string;
  paidNodeId?: number;
  paidLifecycleApiKey?: string;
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
  if (patch.pteroClientApiKey !== undefined && patch.pteroClientApiKey.trim() !== '') setSetting(SETTING_KEYS.pteroClientApiKey, encryptSecret(patch.pteroClientApiKey.trim()));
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
  if (patch.commerceEnabled !== undefined) setSetting(SETTING_KEYS.commerceEnabled, patch.commerceEnabled ? '1' : '0');
  if (patch.topupsEnabled !== undefined) setSetting(SETTING_KEYS.topupsEnabled, patch.topupsEnabled ? '1' : '0');
  if (patch.backupsEnabled !== undefined) setSetting(SETTING_KEYS.backupsEnabled, patch.backupsEnabled ? '1' : '0');
  num(SETTING_KEYS.topupMinRupiah, patch.topupMinRupiah, 1000, 10000000, 10000);
  num(SETTING_KEYS.xoinPerTenThousand, patch.xoinPerTenThousand, 1, 1000000, 100);
  num(SETTING_KEYS.paidNodeId, patch.paidNodeId, 0, 1000000, 0);
  if (patch.paidPackagesJson !== undefined) {
    try {
      const packages = JSON.parse(patch.paidPackagesJson);
      if (Array.isArray(packages) && packages.length === 4 && packages.every((p) => p && typeof p.name === 'string' && Number.isFinite(Number(p.price)) && Number(p.price) >= 20000 && Number.isFinite(Number(p.memoryMb)) && Number.isFinite(Number(p.cpuPercent)) && Number.isFinite(Number(p.diskMb)))) {
        setSetting(SETTING_KEYS.paidPackagesJson, JSON.stringify(packages.map((p) => ({ name: p.name.slice(0, 32), price: Math.trunc(Number(p.price)), memoryMb: Math.trunc(Number(p.memoryMb)), cpuPercent: Math.trunc(Number(p.cpuPercent)), diskMb: Math.trunc(Number(p.diskMb)) }))));
      }
    } catch { /* Ignore invalid package JSON; keep the saved catalog. */ }
  }
  if (patch.paidLifecycleApiKey !== undefined && patch.paidLifecycleApiKey.trim()) setSetting(SETTING_KEYS.paidLifecycleApiKey, patch.paidLifecycleApiKey.trim());
  return readPublicSettings();
}

/** Ensure streak maxPercent is never below stepPercent's base 100. */
export function normalizeStreakSettings(): void {
  const step = getIntSetting(SETTING_KEYS.streakStepPercent, 20);
  const max = getIntSetting(SETTING_KEYS.streakMaxPercent, 200);
  if (max < 100 + step) setSetting(SETTING_KEYS.streakMaxPercent, String(100 + step));
}
