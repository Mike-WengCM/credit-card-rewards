import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Campaign, CreditCard } from '../types';
import {
  getCampaignPeriodKey,
  getCardAllRules,
  getTaipeiToday,
  isCardExpired,
  resetStaleCampaignStates,
  resolveCardRuleset,
} from './date';
import {
  buildCampaignIcs,
  buildGoogleCalendarUrl,
  getNextReminderPreview,
  resolveCampaignWindow,
} from './ics';
import {
  clearMerchantHabits,
  exportUserBackup,
  importUserBackup,
  loadDisabledCardIds,
  loadOnboardingDone,
  previewUserBackup,
  recordMerchantHit,
  removeMerchantHabit,
  sanitizeHttpUrl,
  saveDisabledCardIds,
  saveOnboardingDone,
} from './storage';

const sampleCampaign: Campaign = {
  id: 'test-camp-1',
  sourceType: 'card',
  title: '測試登錄活動',
  bank: '中國信託',
  applicableCardIds: ['ctbc-uniopen'],
  paymentMethods: ['LINE Pay'],
  fundingRequirement: 'credit_card',
  activationType: 'register',
  stackable: true,
  spendPeriod: { start: '2026-12-01', end: '2026-12-31' },
  registration: {
    required: true,
    openAt: '2026-12-15T10:00:00+08:00',
    closeAt: '2026-12-31T23:59:59+08:00',
    quota: '限量 1,000 名',
    url: 'https://example.com/reg',
    appPathHint: 'App > 活動登錄',
  },
  region: ['台灣'],
  categories: ['一般消費'],
  merchants: [],
  minSpend: null,
  rate: 5,
  rewardCap: 100,
  rewardCurrency: '現金回饋',
  notes: ['注意事項 A, B; C'],
};

describe('utils/date', () => {
  it('formats Taipei date accurately across UTC midnight boundary', () => {
    // 2026-12-12T20:30:00Z is 2026-12-13 04:30 in Asia/Taipei
    const utcNight = new Date('2026-12-12T20:30:00Z');
    expect(getTaipeiToday(utcNight)).toBe('2026-12-13');
  });

  it('detects expired cards accurately by ISO date comparison', () => {
    expect(isCardExpired('2026-12-31', '2026-12-31')).toBe(false);
    expect(isCardExpired('2026-12-31', '2027-01-01')).toBe(true);
    expect(isCardExpired(null, '2027-01-01')).toBe(false);
  });

  it('computes period keys and auto-resets recurring campaign states across periods', () => {
    const monthlyCamp: Campaign = {
      ...sampleCampaign,
      id: 'monthly-camp',
      registration: { ...sampleCampaign.registration, recurrenceRule: '每月 5 日開放登錄' },
    };
    const quarterlyCamp: Campaign = {
      ...sampleCampaign,
      id: 'quarterly-camp',
      registration: { ...sampleCampaign.registration, recurrenceRule: '每季登錄一次' },
    };
    const weeklyCamp: Campaign = {
      ...sampleCampaign,
      id: 'weekly-camp',
      registration: { ...sampleCampaign.registration, recurrenceRule: '每週領券' },
    };
    const oneTimeCamp: Campaign = {
      ...sampleCampaign,
      id: 'onetime-camp',
      registration: { ...sampleCampaign.registration, recurrenceRule: '當期活動登錄一次' },
    };

    expect(getCampaignPeriodKey(monthlyCamp, '2026-12-15')).toBe('2026-12');
    expect(getCampaignPeriodKey(quarterlyCamp, '2026-12-15')).toBe('2026-Q4');
    expect(getCampaignPeriodKey(weeklyCamp, '2026-12-15')).toBe('2026-W51');
    expect(getCampaignPeriodKey(oneTimeCamp, '2026-12-15')).toBeNull();

    const res = resetStaleCampaignStates(
      [monthlyCamp, quarterlyCamp, oneTimeCamp],
      {
        'monthly-camp': 'skipped',
        'quarterly-camp': 'registered',
        'onetime-camp': 'skipped',
      },
      {
        'monthly-camp': '2026-11',
        'quarterly-camp': '2026-Q4',
      },
      '2026-12-01'
    );

    expect(res.statesChanged).toBe(true);
    expect(res.states['monthly-camp']).toBeUndefined();
    expect(res.states['quarterly-camp']).toBe('registered');
    expect(res.states['onetime-camp']).toBe('skipped');
  });

  it('resolves multi-period rulesets, upcoming previews, and expired fallbacks', () => {
    const multiCard: CreditCard = {
      id: 'multi-card',
      bank: '測試銀行',
      name: '多期卡',
      tier: '御璽卡',
      network: 'VISA',
      rewardCurrency: '現金回饋',
      validUntil: '2027-06-30',
      sourceUrl: 'https://example.com/base',
      excludedCategories: ['繳稅'],
      rulesets: [
        {
          validFrom: '2027-01-01',
          validUntil: '2027-06-30',
          label: '2027 H1',
          sourceUrl: 'https://example.com/2027h1',
          rules: [
            {
              name: '國內一般',
              region: ['台灣'],
              categories: ['一般消費'],
              merchants: [],
              paymentMethods: ['實體卡'],
              rate: 3,
              monthlyCap: null,
              requiresRegistration: false,
              notes: [],
            },
          ],
        },
        {
          validFrom: '2026-01-01',
          validUntil: '2026-12-31',
          label: '2026 年度',
          rules: [
            {
              name: '國內一般',
              region: ['台灣'],
              categories: ['一般消費'],
              merchants: [],
              paymentMethods: ['實體卡'],
              rate: 2,
              monthlyCap: null,
              requiresRegistration: false,
              notes: [],
            },
          ],
        },
      ],
    };

    expect(getCardAllRules(multiCard)).toHaveLength(2);

    const in2026 = resolveCardRuleset(multiCard, '2026-12-25');
    expect(in2026.label).toBe('2026 年度');
    expect(in2026.isExpired).toBe(false);
    expect(in2026.upcomingRulesets).toHaveLength(1);
    expect(in2026.upcomingRulesets[0].validFrom).toBe('2027-01-01');
    expect(in2026.sourceUrl).toBe('https://example.com/base');

    const in2027 = resolveCardRuleset(multiCard, '2027-01-01');
    expect(in2027.label).toBe('2027 H1');
    expect(in2027.isExpired).toBe(false);
    expect(in2027.upcomingRulesets).toHaveLength(0);
    expect(in2027.sourceUrl).toBe('https://example.com/2027h1');

    const expired = resolveCardRuleset(multiCard, '2027-07-01');
    expect(expired.label).toBe('2027 H1');
    expect(expired.isExpired).toBe(true);

    const futureOnly = resolveCardRuleset(multiCard, '2025-12-01');
    expect(futureOnly.label).toBe('2026 年度');
    expect(futureOnly.isUpcomingOnly).toBe(true);
    expect(futureOnly.isExpired).toBe(false);
  });
});

describe('utils/ics', () => {
  it('generates valid Google Calendar URL and RFC 5545 ICS content', () => {
    const url = buildGoogleCalendarUrl(sampleCampaign);
    expect(url).toContain('https://calendar.google.com/calendar/render?');
    expect(url).toContain('20261215T020000Z');

    const ics = buildCampaignIcs(sampleCampaign, new Date('2026-12-01T00:00:00Z'));
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('DTSTART:20261215T020000Z');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('注意事項 A\\, B\\; C');
  });

  it('falls back safely when campaign dates are invalid', () => {
    const broken: Campaign = {
      ...sampleCampaign,
      spendPeriod: { start: 'not-a-date', end: '2026-12-31' },
      registration: { ...sampleCampaign.registration, openAt: 'bad-date' },
    };
    expect(() => buildGoogleCalendarUrl(broken)).not.toThrow();
    expect(() => buildCampaignIcs(broken)).not.toThrow();
  });

  it('resolves next upcoming occurrence and RRULE for monthly recurring campaigns', () => {
    const monthlyRecurring: Campaign = {
      ...sampleCampaign,
      spendPeriod: { start: '2026-07-01', end: '2027-06-30' },
      registration: {
        ...sampleCampaign.registration,
        openAt: null,
        recurrenceRule: '每月 5 日 10:00 開放登錄',
      },
    };
    // Current Taipei time: 2026-12-16 12:00 -> next 5th is 2027-01-05 10:00 Taipei (02:00 UTC)
    const now = new Date('2026-12-16T04:00:00Z');
    const win = resolveCampaignWindow(monthlyRecurring, now);
    expect(win.start.toISOString()).toBe('2027-01-05T02:00:00.000Z');
    expect(win.rrule).toContain('FREQ=MONTHLY;BYMONTHDAY=5');

    const ics = buildCampaignIcs(monthlyRecurring, now);
    expect(ics).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=5');
    expect(getNextReminderPreview(monthlyRecurring, now)).toBe('2027-01-05 10:00（每月重複）');
  });
});

describe('utils/storage', () => {
  let store: Record<string, string> = {};

  beforeEach(() => {
    store = {};
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => (key in store ? store[key] : null),
      setItem: (key: string, value: string) => {
        store[key] = value;
      },
      removeItem: (key: string) => {
        delete store[key];
      },
      clear: () => {
        store = {};
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sanitizes external URLs to http/https only', () => {
    expect(sanitizeHttpUrl('https://example.com/a')).toBe('https://example.com/a');
    expect(sanitizeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeHttpUrl('data:text/html,<script>')).toBeNull();
    expect(sanitizeHttpUrl('not-a-url')).toBeNull();
  });

  it('rejects malformed backup structures and sanitizes imported custom campaign URLs', () => {
    expect(() => importUserBackup('not json')).toThrow();
    expect(() =>
      importUserBackup(JSON.stringify({ version: 1, campaignStates: null, customCampaigns: [] }))
    ).toThrow();
    expect(() =>
      importUserBackup(JSON.stringify({ version: 1, campaignStates: [], customCampaigns: [] }))
    ).toThrow();

    const payload = {
      version: 1,
      exportedAt: '2026-12-12T00:00:00Z',
      campaignStates: { 'c-1': 'registered', 'c-2': 'invalid_status' },
      customCampaigns: [
        {
          ...sampleCampaign,
          id: 'custom-1',
          registration: {
            ...sampleCampaign.registration,
            url: 'javascript:alert(1)',
            infoUrl: 'https://example.com/ok',
          },
        },
      ],
      merchantHabits: { '7-ELEVEN': { count: 3, lastSeen: '2026-12-12' } },
      rewardPreference: 'cash',
    };

    const restored = importUserBackup(JSON.stringify(payload));
    expect(restored.campaignStates).toEqual({ 'c-1': 'registered' });
    expect(restored.customCampaigns[0].registration.url).toBeNull();
    expect(restored.customCampaigns[0].registration.infoUrl).toBe('https://example.com/ok');

    const exported = exportUserBackup();
    expect(exported.rewardPreference).toBe('cash');
    expect(exported.merchantHabits?.['7-ELEVEN']?.count).toBe(3);
  });

  it('fills safe defaults for partial custom campaigns and rejects invalid paymentMethods', () => {
    const rawJson = `{
      "version": 1,
      "exportedAt": "2026-12-12T00:00:00Z",
      "campaignStates": {
        "__proto__": "registered",
        "c-ok": "registered"
      },
      "customCampaigns": [
        {
          "id": "partial-1",
          "title": "精簡自建活動",
          "paymentMethods": ["LINE Pay"],
          "spendPeriod": { "start": "2026-12-01", "end": "2026-12-31" },
          "rate": -5
        }
      ]
    }`;

    const restored = importUserBackup(rawJson);
    expect(Object.prototype.hasOwnProperty.call(restored.campaignStates, '__proto__')).toBe(false);
    expect(restored.campaignStates['c-ok']).toBe('registered');
    expect(restored.customCampaigns[0].applicableCardIds).toEqual([]);
    expect(restored.customCampaigns[0].notes).toEqual([]);
    expect(restored.customCampaigns[0].rate).toBeNull();

    const invalidPmPayload = {
      version: 1,
      exportedAt: '2026-12-12T00:00:00Z',
      campaignStates: {},
      customCampaigns: [
        {
          id: 'bad-pm',
          title: '無效支付',
          paymentMethods: ['不存在的支付'],
          spendPeriod: { start: '2026-12-01', end: '2026-12-31' },
        },
      ],
    };
    expect(() => importUserBackup(JSON.stringify(invalidPmPayload))).toThrow();
  });

  it('persists disabled cards, habit deletion, and campaignStatePeriods in backup', () => {
    recordMerchantHit('7-ELEVEN');
    recordMerchantHit('星巴克');
    const afterRemove = removeMerchantHabit('7-ELEVEN');
    expect(afterRemove['7-ELEVEN']).toBeUndefined();
    expect(afterRemove['星巴克']?.count).toBe(1);
    expect(clearMerchantHabits()).toEqual({});

    saveDisabledCardIds(['fubon-digital']);
    expect(loadDisabledCardIds()).toEqual(['fubon-digital']);

    const exported = exportUserBackup();
    expect(exported.disabledCardIds).toEqual(['fubon-digital']);

    const exportedJson = JSON.stringify(exported);
    const restored = importUserBackup(
      `{"version":1,"exportedAt":"2026-12-16T00:00:00Z","campaignStates":${JSON.stringify(
        exported.campaignStates
      )},"campaignStatePeriods":{"monthly-camp":"2026-12","__proto__":"bad"},"customCampaigns":${JSON.stringify(
        exported.customCampaigns
      )},"disabledCardIds":["fubon-digital","ubot-green"]}`
    );
    expect(exportedJson).toContain('"disabledCardIds"');
    expect(restored.campaignStatePeriods).toEqual({ 'monthly-camp': '2026-12' });
    expect(restored.disabledCardIds).toEqual(['fubon-digital', 'ubot-green']);
  });

  it('previews backup counts without mutating localStorage and persists onboarding flag', () => {
    saveDisabledCardIds(['fubon-digital']);
    const payload = JSON.stringify({
      version: 1,
      exportedAt: '2026-12-26T00:00:00Z',
      campaignStates: { 'c-1': 'registered', 'c-2': 'skipped', 'c-bad': 'unknown' },
      customCampaigns: [{ ...sampleCampaign, id: 'custom-preview-1' }],
      disabledCardIds: ['ubot-green', 'ctbc-allme'],
    });

    const summary = previewUserBackup(payload);
    expect(summary.campaignStateCount).toBe(2);
    expect(summary.customCampaignCount).toBe(1);
    expect(summary.disabledCardCount).toBe(2);
    // localStorage must remain unchanged after preview
    expect(loadDisabledCardIds()).toEqual(['fubon-digital']);

    expect(loadOnboardingDone()).toBe(false);
    saveOnboardingDone(true);
    expect(loadOnboardingDone()).toBe(true);
  });
});
