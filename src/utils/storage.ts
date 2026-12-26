import {
  ActiveSchedule,
  Campaign,
  CampaignUserStatus,
  ChannelType,
  MerchantHabit,
  PaymentMethod,
  RewardPreference,
  UserBackupData,
} from '../types';
import { getTaipeiToday } from './date';

const STATES_KEY = 'ccr_campaign_states_v1';
const STATE_PERIODS_KEY = 'ccr_campaign_state_periods_v1';
const CUSTOM_CAMPAIGNS_KEY = 'ccr_custom_campaigns_v1';
const MERCHANT_HABITS_KEY = 'ccr_merchant_habits_v1';
const REWARD_PREF_KEY = 'ccr_reward_pref_v1';
const DISABLED_CARDS_KEY = 'ccr_disabled_cards_v1';
const ONBOARDING_DONE_KEY = 'ccr_onboarding_done_v1';

const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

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

const VALID_PAYMENT_METHODS = new Set<PaymentMethod>([
  '實體卡',
  '線上刷卡',
  'LINE Pay',
  'Pi 拍錢包',
  '街口支付',
  'icash Pay',
  '悠遊付',
  'Google Pay',
  'Samsung Pay',
]);

const VALID_CHANNELS = new Set<ChannelType>(['any', 'physical', 'online']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeNonNegNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

function sanitizeStringArray(value: unknown, fallback: string[] = []): string[] {
  if (!Array.isArray(value)) return fallback;
  return value.filter((v): v is string => typeof v === 'string' && v.trim() !== '');
}

function sanitizeActiveSchedule(value: unknown): ActiveSchedule | null {
  if (!isPlainObject(value) || typeof value.label !== 'string' || !value.label.trim()) {
    return null;
  }
  const schedule: ActiveSchedule = { label: value.label.trim() };
  if (typeof value.evenDaysOnly === 'boolean') {
    schedule.evenDaysOnly = value.evenDaysOnly;
  }
  if (Array.isArray(value.weekdays)) {
    schedule.weekdays = value.weekdays.filter(
      (n): n is number =>
        typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 6
    );
  }
  if (Array.isArray(value.monthDays)) {
    schedule.monthDays = value.monthDays.filter(
      (n): n is number =>
        typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 31
    );
  }
  return schedule;
}

export function clearUserStorageData(): void {
  try {
    localStorage.removeItem(STATES_KEY);
    localStorage.removeItem(STATE_PERIODS_KEY);
    localStorage.removeItem(CUSTOM_CAMPAIGNS_KEY);
    localStorage.removeItem(MERCHANT_HABITS_KEY);
    localStorage.removeItem(REWARD_PREF_KEY);
    localStorage.removeItem(DISABLED_CARDS_KEY);
    localStorage.removeItem(ONBOARDING_DONE_KEY);
  } catch {
    // ignore storage errors
  }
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
      if (UNSAFE_OBJECT_KEYS.has(k)) continue;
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

export function removeMerchantHabit(merchantName: string): Record<string, MerchantHabit> {
  const habits = loadMerchantHabits();
  if (!(merchantName in habits)) return habits;
  const next = { ...habits };
  delete next[merchantName];
  saveMerchantHabits(next);
  return next;
}

export function clearMerchantHabits(): Record<string, MerchantHabit> {
  saveMerchantHabits({});
  return {};
}

export function loadDisabledCardIds(): string[] {
  try {
    const raw = localStorage.getItem(DISABLED_CARDS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.from(new Set(sanitizeStringArray(parsed)));
  } catch {
    return [];
  }
}

export function saveDisabledCardIds(cardIds: string[]): void {
  safeSetItem(DISABLED_CARDS_KEY, JSON.stringify(Array.from(new Set(cardIds))));
}

export function loadOnboardingDone(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_DONE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveOnboardingDone(done: boolean): void {
  safeSetItem(ONBOARDING_DONE_KEY, done ? '1' : '0');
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
      if (UNSAFE_OBJECT_KEYS.has(id)) continue;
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

export function loadCampaignStatePeriods(): Record<string, string> {
  try {
    const raw = localStorage.getItem(STATE_PERIODS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return {};
    const sanitized: Record<string, string> = {};
    for (const [id, period] of Object.entries(parsed)) {
      if (UNSAFE_OBJECT_KEYS.has(id)) continue;
      if (typeof period === 'string' && period.trim() !== '') {
        sanitized[id] = period;
      }
    }
    return sanitized;
  } catch {
    return {};
  }
}

export function saveCampaignStatePeriods(periods: Record<string, string>): void {
  safeSetItem(STATE_PERIODS_KEY, JSON.stringify(periods));
}

function sanitizeCustomCampaign(item: unknown): Campaign | null {
  if (!isPlainObject(item)) return null;
  if (typeof item.id !== 'string' || !item.id.trim()) return null;
  if (typeof item.title !== 'string' || !item.title.trim()) return null;
  if (!isPlainObject(item.spendPeriod)) return null;
  if (
    typeof item.spendPeriod.start !== 'string' ||
    !item.spendPeriod.start.trim() ||
    typeof item.spendPeriod.end !== 'string' ||
    !item.spendPeriod.end.trim()
  ) {
    return null;
  }
  if (!Array.isArray(item.paymentMethods)) return null;

  const paymentMethods = item.paymentMethods.filter(
    (pm): pm is PaymentMethod =>
      typeof pm === 'string' && VALID_PAYMENT_METHODS.has(pm as PaymentMethod)
  );
  if (paymentMethods.length === 0) return null;

  const reg = isPlainObject(item.registration) ? item.registration : {};
  const sourceType: Campaign['sourceType'] =
    item.sourceType === 'card' ||
    item.sourceType === 'payment' ||
    item.sourceType === 'combo'
      ? item.sourceType
      : 'payment';
  const fundingRequirement: Campaign['fundingRequirement'] =
    item.fundingRequirement === 'credit_card' ||
    item.fundingRequirement === 'bank_account_only' ||
    item.fundingRequirement === 'any'
      ? item.fundingRequirement
      : 'any';
  const activationType: Campaign['activationType'] =
    item.activationType === 'none' ||
    item.activationType === 'register' ||
    item.activationType === 'coupon'
      ? item.activationType
      : 'coupon';

  const region = sanitizeStringArray(item.region, ['台灣']);
  const channel =
    typeof item.channel === 'string' && VALID_CHANNELS.has(item.channel as ChannelType)
      ? (item.channel as ChannelType)
      : undefined;

  return {
    id: item.id.trim(),
    sourceType,
    title: item.title.trim(),
    bank: typeof item.bank === 'string' && item.bank.trim() ? item.bank.trim() : null,
    applicableCardIds: sanitizeStringArray(item.applicableCardIds),
    paymentMethods,
    fundingRequirement,
    activationType,
    stackable:
      typeof item.stackable === 'boolean'
        ? item.stackable
        : fundingRequirement !== 'bank_account_only',
    newUserOnly: Boolean(item.newUserOnly),
    spendPeriod: {
      start: item.spendPeriod.start.trim(),
      end: item.spendPeriod.end.trim(),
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
    region: region.length > 0 ? region : ['台灣'],
    categories: sanitizeStringArray(item.categories),
    merchants: sanitizeStringArray(item.merchants),
    ...(channel ? { channel } : {}),
    minSpend: sanitizeNonNegNumber(item.minSpend),
    rate: sanitizeNonNegNumber(item.rate),
    capRate: sanitizeNonNegNumber(item.capRate),
    fixedReward: sanitizeNonNegNumber(item.fixedReward),
    rewardCap: sanitizeNonNegNumber(item.rewardCap),
    rewardCurrency:
      typeof item.rewardCurrency === 'string' && item.rewardCurrency.trim()
        ? item.rewardCurrency.trim()
        : '活動加碼點數/現金',
    activeSchedule: sanitizeActiveSchedule(item.activeSchedule),
    notes: sanitizeStringArray(item.notes),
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
    campaignStatePeriods: loadCampaignStatePeriods(),
    customCampaigns: loadCustomCampaigns(),
    merchantHabits: loadMerchantHabits(),
    rewardPreference: loadRewardPreference(),
    disabledCardIds: loadDisabledCardIds(),
  };
}

export interface BackupPreviewSummary {
  campaignStateCount: number;
  customCampaignCount: number;
  disabledCardCount: number | null;
  hasMerchantHabits: boolean;
  hasRewardPreference: boolean;
}

/**
 * Validate backup JSON without mutating localStorage so users can confirm before overwriting.
 */
export function previewUserBackup(jsonText: string): BackupPreviewSummary {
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

  let campaignStateCount = 0;
  for (const [id, status] of Object.entries(parsed.campaignStates)) {
    if (UNSAFE_OBJECT_KEYS.has(id)) continue;
    if (typeof status === 'string' && VALID_STATUSES.has(status as CampaignUserStatus)) {
      campaignStateCount += 1;
    }
  }

  const sanitizedCampaigns = parsed.customCampaigns
    .map(sanitizeCustomCampaign)
    .filter((c): c is Campaign => c !== null);

  if (sanitizedCampaigns.length !== parsed.customCampaigns.length) {
    throw new Error('備份檔案包含格式不正確的自建活動資料');
  }

  const disabledCardCount = Array.isArray(parsed.disabledCardIds)
    ? new Set(sanitizeStringArray(parsed.disabledCardIds)).size
    : null;

  return {
    campaignStateCount,
    customCampaignCount: sanitizedCampaigns.length,
    disabledCardCount,
    hasMerchantHabits: isPlainObject(parsed.merchantHabits),
    hasRewardPreference:
      typeof parsed.rewardPreference === 'string' &&
      VALID_REWARD_PREFS.has(parsed.rewardPreference as RewardPreference),
  };
}

export function importUserBackup(jsonText: string): {
  campaignStates: Record<string, CampaignUserStatus>;
  campaignStatePeriods?: Record<string, string>;
  customCampaigns: Campaign[];
  merchantHabits?: Record<string, MerchantHabit>;
  rewardPreference?: RewardPreference;
  disabledCardIds?: string[];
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
    if (UNSAFE_OBJECT_KEYS.has(id)) continue;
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

  let restoredPeriods: Record<string, string> | undefined;
  if (isPlainObject(parsed.campaignStatePeriods)) {
    restoredPeriods = {};
    for (const [id, period] of Object.entries(parsed.campaignStatePeriods)) {
      if (UNSAFE_OBJECT_KEYS.has(id)) continue;
      if (typeof period === 'string' && period.trim() !== '') {
        restoredPeriods[id] = period.trim();
      }
    }
    saveCampaignStatePeriods(restoredPeriods);
  }

  let restoredHabits: Record<string, MerchantHabit> | undefined;
  if (isPlainObject(parsed.merchantHabits)) {
    restoredHabits = {};
    for (const [name, habit] of Object.entries(parsed.merchantHabits)) {
      if (UNSAFE_OBJECT_KEYS.has(name)) continue;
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

  let restoredDisabledCards: string[] | undefined;
  if (Array.isArray(parsed.disabledCardIds)) {
    restoredDisabledCards = Array.from(new Set(sanitizeStringArray(parsed.disabledCardIds)));
    saveDisabledCardIds(restoredDisabledCards);
  }

  return {
    campaignStates: sanitizedStates,
    campaignStatePeriods: restoredPeriods,
    customCampaigns: sanitizedCampaigns,
    merchantHabits: restoredHabits,
    rewardPreference: restoredPref,
    disabledCardIds: restoredDisabledCards,
  };
}
