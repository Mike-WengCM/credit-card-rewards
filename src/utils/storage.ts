import {
  Campaign,
  CampaignUserStatus,
  MerchantHabit,
  RewardPreference,
  UserBackupData,
} from '../types';

const STATES_KEY = 'ccr_campaign_states_v1';
const CUSTOM_CAMPAIGNS_KEY = 'ccr_custom_campaigns_v1';
const MERCHANT_HABITS_KEY = 'ccr_merchant_habits_v1';
const REWARD_PREF_KEY = 'ccr_reward_pref_v1';

export function loadMerchantHabits(): Record<string, MerchantHabit> {
  try {
    const raw = localStorage.getItem(MERCHANT_HABITS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, MerchantHabit>) : {};
  } catch {
    return {};
  }
}

export function recordMerchantHit(merchantName: string): Record<string, MerchantHabit> {
  const habits = loadMerchantHabits();
  const prev = habits[merchantName];
  const next: Record<string, MerchantHabit> = {
    ...habits,
    [merchantName]: {
      count: (prev?.count ?? 0) + 1,
      lastSeen: new Date().toISOString().slice(0, 10),
    },
  };
  try {
    localStorage.setItem(MERCHANT_HABITS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function loadRewardPreference(): RewardPreference {
  try {
    const raw = localStorage.getItem(REWARD_PREF_KEY);
    if (
      raw === 'cash' ||
      raw === 'line_points' ||
      raw === 'openpoint' ||
      raw === 'none'
    ) {
      return raw;
    }
    return 'none';
  } catch {
    return 'none';
  }
}

export function saveRewardPreference(pref: RewardPreference): void {
  try {
    localStorage.setItem(REWARD_PREF_KEY, pref);
  } catch {
    // ignore storage errors
  }
}

export function loadCampaignStates(): Record<string, CampaignUserStatus> {
  try {
    const raw = localStorage.getItem(STATES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, CampaignUserStatus>) : {};
  } catch {
    return {};
  }
}

export function saveCampaignStates(states: Record<string, CampaignUserStatus>): void {
  localStorage.setItem(STATES_KEY, JSON.stringify(states));
}

export function loadCustomCampaigns(): Campaign[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CAMPAIGNS_KEY);
    return raw ? (JSON.parse(raw) as Campaign[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomCampaigns(campaigns: Campaign[]): void {
  localStorage.setItem(CUSTOM_CAMPAIGNS_KEY, JSON.stringify(campaigns));
}

export function exportUserBackup(): UserBackupData {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    campaignStates: loadCampaignStates(),
    customCampaigns: loadCustomCampaigns(),
  };
}

export function importUserBackup(jsonText: string): {
  campaignStates: Record<string, CampaignUserStatus>;
  customCampaigns: Campaign[];
} {
  const parsed = JSON.parse(jsonText) as Partial<UserBackupData>;
  if (parsed.version !== 1 || typeof parsed.campaignStates !== 'object' || !Array.isArray(parsed.customCampaigns)) {
    throw new Error('備份檔案格式不正確');
  }
  saveCampaignStates(parsed.campaignStates);
  saveCustomCampaigns(parsed.customCampaigns);
  return {
    campaignStates: parsed.campaignStates,
    customCampaigns: parsed.customCampaigns,
  };
}
