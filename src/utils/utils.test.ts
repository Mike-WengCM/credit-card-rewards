import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Campaign } from '../types';
import {
  getCampaignPeriodKey,
  getTaipeiToday,
  isCardExpired,
  resetStaleCampaignStates,
} from './date';
import { buildCampaignIcs, buildGoogleCalendarUrl } from './ics';
import {
  exportUserBackup,
  importUserBackup,
  sanitizeHttpUrl,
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
});
