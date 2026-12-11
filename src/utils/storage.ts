import { Campaign, CampaignUserStatus, UserBackupData } from '../types';

const STATES_KEY = 'ccr_campaign_states_v1';
const CUSTOM_CAMPAIGNS_KEY = 'ccr_custom_campaigns_v1';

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
