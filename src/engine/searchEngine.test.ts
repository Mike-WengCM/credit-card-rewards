import { describe, expect, it } from 'vitest';
import cardsData from '../../data/cards.json';
import merchantsData from '../../data/merchants.json';
import campaignsData from '../../data/campaigns.json';
import brandGroupsData from '../../data/brandGroups.json';
import {
  BrandGroup,
  Campaign,
  CreditCard,
  Merchant,
} from '../types';
import {
  buildSearchableMerchants,
  matchMerchants,
  recommendOptions,
  recommendSchedulePreviewOptions,
} from './searchEngine';

const cards = cardsData as CreditCard[];
const merchants = merchantsData as Merchant[];
const campaigns = campaignsData as Campaign[];
const brandGroups = brandGroupsData as BrandGroup[];

const allMerchants = buildSearchableMerchants(
  merchants,
  cards,
  campaigns,
  brandGroups
);

function findMerchant(query: string): Merchant {
  const found = matchMerchants(query, allMerchants);
  expect(found.length).toBeGreaterThan(0);
  return found[0];
}

describe('searchEngine regression suite', () => {
  it('excludes 台灣高鐵 from 聯邦幸福 M 卡 6%', () => {
    const thsr = findMerchant('台灣高鐵');
    const res = recommendOptions(cards, campaigns, {}, {
      merchant: thsr,
      categories: thsr.categories,
      region: '台灣',
      amount: 1500,
      includeUnregistered: true,
      today: '2026-12-11',
    });
    const mCard = res.find((r) => r.card?.id === 'ubot-m');
    expect(mCard?.effectiveRate).toBe(1);
  });

  it('excludes 屈臣氏 from 中信 uniopen 7%/11%', () => {
    const watsons = findMerchant('屈臣氏');
    const res = recommendOptions(cards, campaigns, {}, {
      merchant: watsons,
      categories: watsons.categories,
      region: '台灣',
      amount: 500,
      includeUnregistered: false,
      today: '2026-12-11',
    });
    const uniopen = res.find((r) => r.card?.id === 'ctbc-uniopen');
    expect(uniopen?.baseRate).toBe(1);
    expect(uniopen?.effectiveRate).toBe(1);
  });

  it('matches 家樂福 alias to 萬家福 on 中信 uniopen', () => {
    const carrefour = findMerchant('家樂福');
    expect(carrefour.name).toBe('萬家福');
    const res = recommendOptions(cards, campaigns, {}, {
      merchant: carrefour,
      categories: carrefour.categories,
      region: '台灣',
      amount: 500,
      includeUnregistered: true,
      today: '2026-12-11',
    });
    const uniopen = res.find((r) => r.card?.id === 'ctbc-uniopen');
    expect(uniopen).toBeDefined();
    expect(uniopen!.effectiveRate).toBeGreaterThanOrEqual(7);
  });

  it('matches brand groups (王品/三商/輕井澤) on 聯邦賴點卡 even days only', () => {
    for (const q of ['石二鍋', '三商巧福', '茶六燒肉堂']) {
      const m = findMerchant(q);
      const evenRes = recommendOptions(cards, campaigns, {}, {
        merchant: m,
        categories: m.categories,
        region: '台灣',
        amount: 500,
        includeUnregistered: true,
        today: '2026-12-12', // even day
      });
      const evenLaidian = evenRes.find((r) => r.card?.id === 'ubot-laidian');
      expect(evenLaidian?.effectiveRate).toBe(7);

      const oddRes = recommendOptions(cards, campaigns, {}, {
        merchant: m,
        categories: m.categories,
        region: '台灣',
        amount: 500,
        includeUnregistered: true,
        today: '2026-12-11', // odd day
      });
      const oddLaidian = oddRes.find((r) => r.card?.id === 'ubot-laidian');
      expect(oddLaidian?.effectiveRate).toBe(2);
    }
  });

  it('respects registration toggle & skipped status for UNIQLO on LINE Pay JCB 10%', () => {
    const uniqlo = findMerchant('UNIQLO');
    const included = recommendOptions(cards, campaigns, {}, {
      merchant: uniqlo,
      categories: uniqlo.categories,
      region: '台灣',
      amount: 1000,
      includeUnregistered: true,
      today: '2026-12-11',
    });
    expect(included.find((r) => r.card?.id === 'ctbc-linepay-jcb')?.effectiveRate).toBe(10);

    const excluded = recommendOptions(cards, campaigns, {}, {
      merchant: uniqlo,
      categories: uniqlo.categories,
      region: '台灣',
      amount: 1000,
      includeUnregistered: false,
      today: '2026-12-11',
    });
    expect(excluded.find((r) => r.card?.id === 'ctbc-linepay-jcb')?.effectiveRate).toBe(1);
  });

  it('computes unlimited base + capped bonus correctly via capRate on ALL ME', () => {
    const m = findMerchant('鬍鬚張');
    const res = recommendOptions(cards, campaigns, {}, {
      merchant: m,
      categories: m.categories,
      region: '台灣',
      amount: 15000,
      includeUnregistered: true,
      today: '2026-12-11',
    });
    const allme = res.find((r) => r.card?.id === 'ctbc-allme');
    expect(allme?.effectiveRate).toBe(3);
    expect(allme?.totalRewardAmount).toBe(450);
    expect(allme?.spendCapHints.some((h) => h.includes('15,000'))).toBe(true);
  });

  it('uses exact split rates for 寶雅 (3%) and 全國特急電 (10%) on LINE Pay card', () => {
    const poya = findMerchant('寶雅');
    const poyaRes = recommendOptions(cards, campaigns, {}, {
      merchant: poya,
      categories: poya.categories,
      region: '台灣',
      amount: 300,
      includeUnregistered: false,
      today: '2026-12-11',
    });
    expect(poyaRes.find((r) => r.card?.id === 'ctbc-linepay-visa')?.effectiveRate).toBe(3);

    const ev = findMerchant('全國特急電');
    const evRes = recommendOptions(cards, campaigns, {}, {
      merchant: ev,
      categories: ev.categories,
      region: '台灣',
      amount: 200,
      includeUnregistered: false,
      today: '2026-12-11',
    });
    expect(evRes.find((r) => r.card?.id === 'ctbc-linepay-visa')?.effectiveRate).toBe(10);
  });

  it('ranks no-minSpend ahead of minSpend when effectiveRate is tied', () => {
    const customCards: CreditCard[] = [
      {
        ...cards[0],
        id: 'test-with-min',
        name: '有低消卡',
        rules: [
          {
            name: '一般消費',
            region: ['台灣'],
            categories: ['一般消費'],
            merchants: [],
            paymentMethods: ['實體卡'],
            rate: 3,
            monthlyCap: null,
            minSpend: 500,
            requiresRegistration: false,
            notes: [],
          },
        ],
      },
      {
        ...cards[0],
        id: 'test-no-min',
        name: '無低消卡',
        rules: [
          {
            name: '一般消費',
            region: ['台灣'],
            categories: ['一般消費'],
            merchants: [],
            paymentMethods: ['實體卡'],
            rate: 3,
            monthlyCap: null,
            minSpend: null,
            requiresRegistration: false,
            notes: [],
          },
        ],
      },
    ];
    const res = recommendOptions(customCards, [], {}, {
      categories: ['一般消費'],
      region: '台灣',
      amount: 1000,
      includeUnregistered: true,
      today: '2026-12-11',
    });
    expect(res[0].card?.id).toBe('test-no-min');
    expect(res[1].card?.id).toBe('test-with-min');
  });

  it('ranks 聯邦賴點卡 (minSpend 100) ahead of 富邦數位生活卡 (monthlyMinSpend 5000) when both are 2%', () => {
    const res = recommendOptions(cards, [], {}, {
      categories: ['一般消費'],
      region: '台灣',
      amount: 500,
      includeUnregistered: false,
      today: '2026-12-11',
    });
    const laidianIdx = res.findIndex((r) => r.card?.id === 'ubot-laidian');
    const digitalIdx = res.findIndex((r) => r.card?.id === 'fubon-digital');
    expect(laidianIdx).toBeGreaterThanOrEqual(0);
    expect(digitalIdx).toBeGreaterThanOrEqual(0);
    expect(laidianIdx).toBeLessThan(digitalIdx);
  });

  it('previews inactive schedule-restricted options on non-matching days', () => {
    const shierguo = findMerchant('石二鍋');
    const oddPreview = recommendSchedulePreviewOptions(cards, campaigns, {}, {
      merchant: shierguo,
      categories: shierguo.categories,
      region: '台灣',
      amount: 500,
      includeUnregistered: true,
      today: '2026-12-11', // odd day, Friday
    });
    const laidianOdd = oddPreview.find((r) => r.card?.id === 'ubot-laidian');
    expect(laidianOdd?.effectiveRate).toBe(7);
    expect(laidianOdd?.inactiveScheduleLabels).toContain('限每月偶數日');

    const evenPreview = recommendSchedulePreviewOptions(cards, campaigns, {}, {
      merchant: shierguo,
      categories: shierguo.categories,
      region: '台灣',
      amount: 500,
      includeUnregistered: true,
      today: '2026-12-12', // even day, Saturday
    });
    expect(evenPreview.find((r) => r.card?.id === 'ubot-laidian')).toBeUndefined();

    const xiaobei = findMerchant('小北百貨');
    const xiaobeiPreview = recommendSchedulePreviewOptions(cards, campaigns, {}, {
      merchant: xiaobei,
      categories: xiaobei.categories,
      region: '台灣',
      amount: 500,
      includeUnregistered: true,
      today: '2026-12-11', // Friday (not Thursday)
    });
    const lpJcb = xiaobeiPreview.find((r) => r.card?.id === 'ctbc-linepay-jcb');
    expect(lpJcb?.effectiveRate).toBe(5);
    expect(lpJcb?.inactiveScheduleLabels).toContain('限每週四');
  });

  it('excludes physical-only overseas rewards for 淘寶, Agoda, and overseas online category', () => {
    const taobao = findMerchant('淘寶');
    const taobaoRes = recommendOptions(cards, campaigns, {}, {
      merchant: taobao,
      categories: taobao.categories,
      region: '海外',
      amount: 1000,
      includeUnregistered: true,
      today: '2026-12-12',
    });
    expect(taobaoRes[0]?.card?.id).toBe('ubot-linebank');
    expect(taobaoRes[0]?.effectiveRate).toBe(5.5);
    expect(taobaoRes.find((r) => r.card?.id === 'ctbc-uniopen')?.effectiveRate).toBe(2);

    const agoda = findMerchant('Agoda');
    const agodaRes = recommendOptions(cards, campaigns, {}, {
      merchant: agoda,
      categories: agoda.categories,
      region: '海外',
      amount: 1000,
      includeUnregistered: true,
      today: '2026-12-12',
    });
    expect(agodaRes.find((r) => r.card?.id === 'ctbc-uniopen')?.effectiveRate).toBe(2);

    const onlineCatRes = recommendOptions(cards, campaigns, {}, {
      categories: ['網購'],
      region: '海外',
      amount: 1000,
      includeUnregistered: true,
      today: '2026-12-12',
    });
    expect(onlineCatRes.find((r) => r.card?.id === 'ctbc-uniopen')?.effectiveRate).toBe(2);

    const donkiJp = findMerchant('唐吉訶德（日本）');
    const donkiRes = recommendOptions(cards, campaigns, {}, {
      merchant: donkiJp,
      categories: donkiJp.categories,
      region: '日本',
      amount: 1000,
      includeUnregistered: true,
      today: '2026-12-12',
    });
    expect(donkiRes.find((r) => r.card?.id === 'ctbc-uniopen')?.effectiveRate).toBe(11);
  });
});
