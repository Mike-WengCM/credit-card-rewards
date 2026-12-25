export type PaymentMethod =
  | '實體卡'
  | '線上刷卡'
  | 'LINE Pay'
  | 'Pi 拍錢包'
  | '街口支付'
  | 'icash Pay'
  | '悠遊付'
  | 'Google Pay'
  | 'Samsung Pay';

export type ChannelType = 'any' | 'physical' | 'online';

export interface ActiveSchedule {
  evenDaysOnly?: boolean;
  weekdays?: number[]; // 0=Sun .. 6=Sat
  monthDays?: number[]; // 1..31
  label: string;
}

export interface CardRule {
  name: string;
  region: string[];
  categories: string[];
  merchants: string[];
  excludedMerchants?: string[];
  channel?: ChannelType;
  paymentMethods: PaymentMethod[];
  rate: number;
  capRate?: number | null;
  monthlyCap: number | null;
  minSpend?: number | null;
  monthlyMinSpend?: number | null;
  requiresRegistration: boolean;
  newUserOnly?: boolean;
  activeSchedule?: ActiveSchedule | null;
  notes: string[];
}

export interface CardRuleset {
  validFrom: string;
  validUntil: string;
  label?: string;
  sourceUrl?: string;
  excludedCategories?: string[];
  prerequisites?: string[];
  rules: CardRule[];
}

export interface CreditCard {
  id: string;
  bank: string;
  name: string;
  tier: string;
  network: 'VISA' | 'Mastercard' | 'JCB';
  rewardCurrency: string;
  validUntil: string;
  sourceUrl: string;
  discontinued?: boolean;
  excludedCategories: string[];
  prerequisites?: string[];
  rulesets?: CardRuleset[];
  rules?: CardRule[];
}

export interface Merchant {
  name: string;
  aliases: string[];
  categories: string[];
  defaultRegion: string;
  channel?: ChannelType;
  supportedPayments?: PaymentMethod[];
  notes?: string[];
  parentGroup?: string;
}

export interface BrandGroup {
  groupName: string;
  categories: string[];
  defaultRegion: string;
  brands: string[];
}

export interface Campaign {
  id: string;
  sourceType: 'card' | 'payment' | 'combo';
  title: string;
  bank: string | null;
  applicableCardIds: string[];
  paymentMethods: PaymentMethod[];
  fundingRequirement: 'credit_card' | 'bank_account_only' | 'any';
  activationType: 'none' | 'register' | 'coupon';
  stackable: boolean;
  newUserOnly?: boolean;
  spendPeriod: {
    start: string;
    end: string;
  };
  registration: {
    required: boolean;
    openAt: string | null;
    closeAt: string | null;
    recurrenceRule?: string | null;
    quota: string | null;
    url: string | null;
    infoUrl?: string | null;
    urlType?: 'register' | 'info' | null;
    appPathHint: string | null;
  };
  region: string[];
  categories: string[];
  merchants: string[];
  channel?: ChannelType;
  minSpend: number | null;
  rate: number | null;
  capRate?: number | null;
  fixedReward?: number | null;
  rewardCap: number | null;
  rewardCurrency: string;
  activeSchedule?: ActiveSchedule | null;
  notes: string[];
  isCustom?: boolean;
}

export type CampaignUserStatus = 'pending' | 'registered' | 'skipped';

export type RewardPreference = 'none' | 'cash' | 'line_points' | 'openpoint';

export interface MerchantHabit {
  count: number;
  lastSeen: string;
}

export interface UserBackupData {
  version: 1;
  exportedAt: string;
  campaignStates: Record<string, CampaignUserStatus>;
  campaignStatePeriods?: Record<string, string>;
  customCampaigns: Campaign[];
  merchantHabits?: Record<string, MerchantHabit>;
  rewardPreference?: RewardPreference;
  disabledCardIds?: string[];
}
