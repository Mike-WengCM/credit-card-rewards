import {
  Campaign,
  CampaignUserStatus,
  MerchantHabit,
  RewardPreference,
  UserBackupData,
} from '../types';
import { getTaipeiToday } from './date';

const STATES_KEY = 'ccr_campaign_states_v1';
const CUSTOM_CAMPAIGNS_KEY = 'ccr_custom_campaigns_v1';
const MERCHANT_HABITS_KEY = 'ccr_merchant_habits_v1';
const REWARD_PREF_KEY = 'ccr_reward_pref_v1';

const VALID_STATUSES = new Set<CampaignUserStatus>([
  'pending',
  'registered',
  'skipped',
]);

const VALID_REWARD_PREFS = new Set<RewardPreference>([
  'none',
  'cash',
  'line_points',
  'openpoint',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Restrict persisted or imported external URLs to http/https protocols.
 */
export function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore storage quota or private mode errors
  }
}

export function loadMerchantHabits(): Record<string, MerchantHabit> {
  try {
    const raw = localStorage.getItem(MERCHANT_HABITS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return {};
    const result: Record<string, MerchantHabit> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (
        isPlainObject(v) &&
        typeof v.count === 'number' &&
        Number.isFinite(v.count) &&
        v.count > 0 &&
        typeof v.lastSeen === 'string'
      ) {
        result[k] = { count: v.count, lastSeen: v.lastSeen };
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveMerchantHabits(habits: Record<string, MerchantHabit>): void {
  safeSetItem(MERCHANT_HABITS_KEY, JSON.stringify(habits));
}

export function recordMerchantHit(merchantName: string): Record<string, MerchantHabit> {
  const habits = loadMerchantHabits();
  const prev = habits[merchantName];
  const next: Record<string, MerchantHabit> = {
    ...habits,
    [merchantName]: {
      count: (prev?.count ?? 0) + 1,
      lastSeen: getTaipeiToday(),
    },
  };
  saveMerchantHabits(next);
  return next;
}

export function loadRewardPreference(): RewardPreference {
  try {
    const raw = localStorage.getItem(REWARD_PREF_KEY);
    if (raw && VALID_REWARD_PREFS.has(raw as RewardPreference)) {
      return raw as RewardPreference;
    }
    return 'none';
  } catch {
    return 'none';
  }
}

export function saveRewardPreference(pref: RewardPreference): void {
  safeSetItem(REWARD_PREF_KEY, pref);
}

export function loadCampaignStates(): Record<string, CampaignUserStatus> {
  try {
    const raw = localStorage.getItem(STATES_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return {};
    const sanitized: Record<string, CampaignUserStatus> = {};
    for (const [id, status] of Object.entries(parsed)) {
      if (typeof status === 'string' && VALID_STATUSES.has(status as CampaignUserStatus)) {
        sanitized[id] = status as CampaignUserStatus;
      }
    }
    return sanitized;
  } catch {
    return {};
  }
}

export function saveCampaignStates(states: Record<string, CampaignUserStatus>): void {
  safeSetItem(STATES_KEY, JSON.stringify(states));
}

function sanitizeCustomCampaign(item: unknown): Campaign | null {
  if (!isPlainObject(item)) return null;
  if (typeof item.id !== 'string' || !item.id.trim()) return null;
  if (typeof item.title !== 'string' || !item.title.trim()) return null;
  if (!isPlainObject(item.spendPeriod)) return null;
  if (
    typeof item.spendPeriod.start !== 'string' ||
    typeof item.spendPeriod.end !== 'string'
  ) {
    return null;
  }
  if (!Array.isArray(item.paymentMethods)) return null;

  const reg = isPlainObject(item.registration) ? item.registration : {};

  return {
    ...(item as unknown as Campaign),
    id: item.id,
    title: item.title,
    spendPeriod: {
      start: item.spendPeriod.start,
      end: item.spendPeriod.end,
    },
    registration: {
      required: Boolean(reg.required),
      openAt: typeof reg.openAt === 'string' ? reg.openAt : null,
      closeAt: typeof reg.closeAt === 'string' ? reg.closeAt : null,
      recurrenceRule:
        typeof reg.recurrenceRule === 'string' ? reg.recurrenceRule : null,
      quota: typeof reg.quota === 'string' ? reg.quota : null,
      url: sanitizeHttpUrl(reg.url),
      infoUrl: sanitizeHttpUrl(reg.infoUrl),
      urlType:
        reg.urlType === 'register' || reg.urlType === 'info' ? reg.urlType : null,
      appPathHint: typeof reg.appPathHint === 'string' ? reg.appPathHint : null,
    },
    region: Array.isArray(item.region) ? item.region.map(String) : ['台灣'],
    categories: Array.isArray(item.categories) ? item.categories.map(String) : [],
    merchants: Array.isArray(item.merchants) ? item.merchants.map(String) : [],
    notes: Array.isArray(item.notes) ? item.notes.map(String) : [],
    isCustom: true,
  };
}

export function loadCustomCampaigns(): Campaign[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CAMPAIGNS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeCustomCampaign)
      .filter((c): c is Campaign => c !== null);
  } catch {
    return [];
  }
}

export function saveCustomCampaigns(campaigns: Campaign[]): void {
  safeSetItem(CUSTOM_CAMPAIGNS_KEY, JSON.stringify(campaigns));
}

export function exportUserBackup(): UserBackupData {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    campaignStates: loadCampaignStates(),
    customCampaigns: loadCustomCampaigns(),
    merchantHabits: loadMerchantHabits(),
    rewardPreference: loadRewardPreference(),
  };
}

export function importUserBackup(jsonText: string): {
  campaignStates: Record<string, CampaignUserStatus>;
  customCampaigns: Campaign[];
  merchantHabits?: Record<string, MerchantHabit>;
  rewardPreference?: RewardPreference;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('備份檔案不是有效的 JSON 格式');
  }

  if (
    !isPlainObject(parsed) ||
    parsed.version !== 1 ||
    !isPlainObject(parsed.campaignStates) ||
    !Array.isArray(parsed.customCampaigns)
  ) {
    throw new Error('備份檔案格式不正確');
  }

  const sanitizedStates: Record<string, CampaignUserStatus> = {};
  for (const [id, status] of Object.entries(parsed.campaignStates)) {
    if (typeof status === 'string' && VALID_STATUSES.has(status as CampaignUserStatus)) {
      sanitizedStates[id] = status as CampaignUserStatus;
    }
  }

  const sanitizedCampaigns = parsed.customCampaigns
    .map(sanitizeCustomCampaign)
    .filter((c): c is Campaign => c !== null);

  if (sanitizedCampaigns.length !== parsed.customCampaigns.length) {
    throw new Error('備份檔案包含格式不正確的自建活動資料');
  }

  saveCampaignStates(sanitizedStates);
  saveCustomCampaigns(sanitizedCampaigns);

  let restoredHabits: Record<string, MerchantHabit> | undefined;
  if (isPlainObject(parsed.merchantHabits)) {
    restoredHabits = {};
    for (const [name, habit] of Object.entries(parsed.merchantHabits)) {
      if (
        isPlainObject(habit) &&
        typeof habit.count === 'number' &&
        Number.isFinite(habit.count) &&
        habit.count > 0 &&
        typeof habit.lastSeen === 'string'
      ) {
        restoredHabits[name] = { count: habit.count, lastSeen: habit.lastSeen };
      }
    }
    saveMerchantHabits(restoredHabits);
  }

  let restoredPref: RewardPreference | undefined;
  if (
    typeof parsed.rewardPreference === 'string' &&
    VALID_REWARD_PREFS.has(parsed.rewardPreference as RewardPreference)
  ) {
    restoredPref = parsed.rewardPreference as RewardPreference;
    saveRewardPreference(restoredPref);
  }

  return {
    campaignStates: sanitizedStates,
    customCampaigns: sanitizedCampaigns,
    merchantHabits: restoredHabits,
    rewardPreference: restoredPref,
  };
}
