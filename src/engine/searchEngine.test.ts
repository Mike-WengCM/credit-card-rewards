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
  buildMerchantSearchIndex,
  buildSearchableMerchants,
  matchIndexedMerchants,
  matchMerchants,
  recommendOptions,
  recommendSchedulePreviewOptions,
  recommendWithSchedulePreview,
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
        rulesets: undefined,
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
        rulesets: undefined,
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

  it('does not mutate input merchants in buildSearchableMerchants', () => {
    const rawMerchants: Merchant[] = [
      {
        name: '石二鍋',
        aliases: [],
        categories: ['餐飲'],
        defaultRegion: '台灣',
      },
    ];
    const snapshot = JSON.stringify(rawMerchants);
    const built = buildSearchableMerchants(rawMerchants, cards, campaigns, brandGroups);
    expect(JSON.stringify(rawMerchants)).toBe(snapshot);
    expect(built.find((m) => m.name === '石二鍋')?.parentGroup).toBe('王品集團');
  });

  it('normalizes whitespace/hyphens and matches parentGroup in matchMerchants', () => {
    const spaced = matchMerchants('7 11', allMerchants);
    expect(spaced[0]?.name).toBe('7-ELEVEN');

    const groupMatches = matchMerchants('王品', allMerchants);
    expect(groupMatches.some((m) => m.name === '石二鍋')).toBe(true);
  });

  it('picks higher effective-rate rule when amount exceeds low cap on same scopeScore', () => {
    const cappedVsUnlimited: CreditCard[] = [
      {
        ...cards[0],
        id: 'cap-vs-unlimited',
        name: '上限切換測試卡',
        rulesets: undefined,
        rules: [
          {
            name: '高率低上限',
            region: ['台灣'],
            categories: ['一般消費'],
            merchants: [],
            paymentMethods: ['實體卡'],
            rate: 5,
            monthlyCap: 50,
            requiresRegistration: false,
            notes: [],
          },
          {
            name: '低率無上限',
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
    ];
    const smallRes = recommendOptions(cappedVsUnlimited, [], {}, {
      categories: ['一般消費'],
      region: '台灣',
      amount: 500,
      includeUnregistered: true,
      today: '2026-12-11',
    });
    expect(smallRes[0]?.effectiveRate).toBe(5);

    const largeRes = recommendOptions(cappedVsUnlimited, [], {}, {
      categories: ['一般消費'],
      region: '台灣',
      amount: 10000,
      includeUnregistered: true,
      today: '2026-12-11',
    });
    expect(largeRes[0]?.effectiveRate).toBe(2);
    expect(largeRes[0]?.totalRewardAmount).toBe(200);
  });

  it('picks only the single best non-stackable campaign instead of summing them', () => {
    const testCard: CreditCard = {
      ...cards[0],
      id: 'nonstack-test-card',
      name: '非疊加測試卡',
      rulesets: undefined,
      rules: [
        {
          name: '一般消費',
          region: ['台灣'],
          categories: ['一般消費'],
          merchants: [],
          paymentMethods: ['LINE Pay'],
          rate: 1,
          monthlyCap: null,
          requiresRegistration: false,
          notes: [],
        },
      ],
    };
    const makeNonStackable = (id: string, rate: number): Campaign => ({
      id,
      sourceType: 'card',
      title: `活動 ${rate}%`,
      bank: '測試銀行',
      applicableCardIds: ['nonstack-test-card'],
      paymentMethods: ['LINE Pay'],
      fundingRequirement: 'credit_card',
      activationType: 'none',
      stackable: false,
      spendPeriod: { start: '2026-01-01', end: '2026-12-31' },
      registration: {
        required: false,
        openAt: null,
        closeAt: null,
        quota: null,
        url: null,
        appPathHint: null,
      },
      region: ['台灣'],
      categories: ['一般消費'],
      merchants: [],
      minSpend: null,
      rate,
      rewardCap: null,
      rewardCurrency: '現金回饋',
      notes: [],
    });

    const res = recommendOptions(
      [testCard],
      [makeNonStackable('ns-5', 5), makeNonStackable('ns-8', 8)],
      {},
      {
        categories: ['一般消費'],
        region: '台灣',
        amount: 1000,
        includeUnregistered: true,
        today: '2026-12-11',
      }
    );
    expect(res[0]?.effectiveRate).toBe(8);
    expect(res[0]?.appliedCampaigns).toHaveLength(1);
    expect(res[0]?.appliedCampaigns[0]?.campaign.id).toBe('ns-8');
  });

  it('bundles recommendations and schedule previews in recommendWithSchedulePreview', () => {
    const shierguo = findMerchant('石二鍋');
    const bundle = recommendWithSchedulePreview(cards, campaigns, {}, {
      merchant: shierguo,
      categories: shierguo.categories,
      region: '台灣',
      amount: 500,
      includeUnregistered: true,
      today: '2026-12-11',
    });
    expect(bundle.recommendations.find((r) => r.card?.id === 'ubot-laidian')?.effectiveRate).toBe(2);
    expect(bundle.schedulePreviewOptions.find((r) => r.card?.id === 'ubot-laidian')?.effectiveRate).toBe(7);
  });

  it('excludes uniopen outside 7-ELEVEN and does not surface removed auto-topup rules/campaigns', () => {
    const familymart = findMerchant('全家便利商店');
    const fmRes = recommendOptions(cards, campaigns, {}, {
      merchant: familymart,
      categories: familymart.categories,
      region: '台灣',
      amount: 500,
      includeUnregistered: true,
      today: '2026-12-11',
    });
    expect(fmRes.find((r) => r.card?.id === 'ctbc-uniopen')).toBeUndefined();
    const transitRes = recommendOptions(cards, campaigns, {}, {
      categories: ['大眾運輸'],
      region: '台灣',
      amount: 500,
      includeUnregistered: true,
      today: '2026-12-11',
    });
    for (const list of [fmRes, transitRes]) {
      expect(
        list.some((r) =>
          r.paymentMethods.some((pm) => pm.includes('自動加值'))
        )
      ).toBe(false);
    }
  });

  it('does not contaminate non-convenience-store merchants with 超商 or mix 寵物公園/格上租車', () => {
    const umai = findMerchant('屋馬燒肉');
    const umaiRes = recommendOptions(cards, campaigns, {}, {
      merchant: umai,
      categories: umai.categories,
      region: '台灣',
      amount: 1000,
      includeUnregistered: true,
      today: '2026-12-11',
    });
    expect(umaiRes.find((r) => r.card?.id === 'ubot-laidian')?.effectiveRate).toBeGreaterThanOrEqual(1);

    const petPark = findMerchant('寵物公園');
    expect(petPark.categories).not.toContain('交通');
    const petRes = recommendOptions(cards, campaigns, {}, {
      merchant: petPark,
      categories: petPark.categories,
      region: '台灣',
      amount: 500,
      includeUnregistered: false,
      today: '2026-12-11',
    });
    const visaPet = petRes.find((r) => r.card?.id === 'ctbc-linepay-visa');
    expect(visaPet?.effectiveRate).toBe(8);
    expect(visaPet?.baseRule?.monthlyCap).toBe(140);

    const carPlus = findMerchant('格上租車');
    const carRes = recommendOptions(cards, campaigns, {}, {
      merchant: carPlus,
      categories: carPlus.categories,
      region: '台灣',
      amount: 500,
      includeUnregistered: false,
      today: '2026-12-11',
    });
    const visaCar = carRes.find((r) => r.card?.id === 'ctbc-linepay-visa');
    expect(visaCar?.effectiveRate).toBe(8);
    expect(visaCar?.baseRule?.monthlyCap).toBe(250);

    const customMerchants = buildSearchableMerchants([], [
      {
        ...cards[0],
        excludedCategories: ['超商'],
        rulesets: undefined,
        rules: [
          {
            name: 'mixed',
            region: ['台灣'],
            categories: ['超商', '餐飲'],
            merchants: ['未建檔餐廳'],
            paymentMethods: ['實體卡'],
            rate: 3,
            monthlyCap: null,
            requiresRegistration: false,
            notes: [],
          },
        ],
      },
    ], []);
    expect(customMerchants.find((m) => m.name === '未建檔餐廳')?.categories).toEqual(['餐飲']);
  });

  it('omits campaigns and standalone promos when amount is below minSpend', () => {
    const seven = findMerchant('7-ELEVEN');
    const smallRes = recommendOptions(cards, campaigns, {}, {
      merchant: seven,
      categories: seven.categories,
      region: '台灣',
      amount: 100,
      includeUnregistered: true,
      today: '2026-12-05', // 5th of month (jkopay minSpend 500) and weekend/Saturday
    });
    const uniopen = smallRes.find((r) => r.card?.id === 'ctbc-uniopen');
    expect(uniopen?.effectiveRate).toBe(3);
    expect(uniopen?.appliedCampaigns).toHaveLength(0);
    const jko = smallRes.find((r) => r.id.includes('jkopay-day5-member-2026'));
    expect(jko).toBeUndefined();
  });

  it('tracks baseEffectiveRate separately from nominal baseRate when capped', () => {
    const m = findMerchant('鬍鬚張');
    const res = recommendOptions(cards, campaigns, {}, {
      merchant: m,
      categories: m.categories,
      region: '台灣',
      amount: 30000,
      includeUnregistered: true,
      today: '2026-12-11',
    });
    const allme = res.find((r) => r.card?.id === 'ctbc-allme');
    expect(allme?.baseRate).toBe(3);
    expect(allme?.baseEffectiveRate).toBe(2);
    expect(allme?.effectiveRate).toBe(2);
  });

  it('matches via pre-built merchant search index', () => {
    const index = buildMerchantSearchIndex(allMerchants);
    const spaced = matchIndexedMerchants('7 11', index);
    expect(spaced[0]?.name).toBe('7-ELEVEN');
  });

  it('matches newly catalogued merchant aliases such as 任天堂 and 愛彼迎', () => {
    const nintendo = findMerchant('任天堂');
    expect(nintendo.name).toBe('Nintendo');
    expect(nintendo.defaultRegion).toBe('海外');

    const airbnb = findMerchant('愛彼迎');
    expect(airbnb.name).toBe('Airbnb');
  });

  it('surfaces nearMinSpendHints when spending is just below a higher-rate threshold', () => {
    const seven = findMerchant('7-ELEVEN');
    const bundle = recommendWithSchedulePreview(cards, campaigns, {}, {
      merchant: seven,
      categories: seven.categories,
      region: '台灣',
      amount: 100,
      includeUnregistered: true,
      today: '2026-12-10',
    });
    expect(bundle.nearMinSpendHints.length).toBeGreaterThan(0);
    const uniopenHint = bundle.nearMinSpendHints.find((h) =>
      h.fundingLabel.includes('uniopen')
    );
    expect(uniopenHint?.minSpend).toBe(199);
    expect(uniopenHint?.shortfall).toBe(99);
  });

  it('tracks mixed currency breakdowns when card and stacked campaign use different currencies', () => {
    const cashCard: CreditCard = {
      ...cards[0],
      id: 'cash-test-card',
      name: '現金測試卡',
      rewardCurrency: '現金回饋',
      rulesets: undefined,
      rules: [
        {
          name: '一般消費',
          region: ['台灣'],
          categories: ['一般消費'],
          merchants: [],
          paymentMethods: ['LINE Pay'],
          rate: 2,
          monthlyCap: null,
          requiresRegistration: false,
          notes: [],
        },
      ],
    };
    const lpCamp: Campaign = {
      id: 'lp-stack-camp',
      sourceType: 'payment',
      title: 'LINE Pay 加碼 3%',
      bank: null,
      applicableCardIds: [],
      paymentMethods: ['LINE Pay'],
      fundingRequirement: 'any',
      activationType: 'none',
      stackable: true,
      spendPeriod: { start: '2026-01-01', end: '2026-12-31' },
      registration: {
        required: false,
        openAt: null,
        closeAt: null,
        quota: null,
        url: null,
        appPathHint: null,
      },
      region: ['台灣'],
      categories: ['一般消費'],
      merchants: [],
      minSpend: null,
      rate: 3,
      rewardCap: null,
      rewardCurrency: 'LINE POINTS',
      notes: [],
    };
    const res = recommendOptions([cashCard], [lpCamp], {}, {
      categories: ['一般消費'],
      region: '台灣',
      amount: 1000,
      includeUnregistered: true,
      today: '2026-12-11',
    });
    expect(res[0]?.hasMixedCurrency).toBe(true);
    expect(res[0]?.currencyBreakdowns).toHaveLength(2);
    expect(res[0]?.currencyBreakdowns.find((b) => b.currency === '現金回饋')?.amount).toBe(20);
    expect(res[0]?.currencyBreakdowns.find((b) => b.currency === 'LINE POINTS')?.amount).toBe(30);
  });

  it('switches automatically between multi-period rulesets by query date', () => {
    const versionedCard: CreditCard = {
      id: 'versioned-test-card',
      bank: '測試銀行',
      name: '分期權益測試卡',
      tier: '御璽卡',
      network: 'VISA',
      rewardCurrency: '現金回饋',
      validUntil: '2027-06-30',
      sourceUrl: 'https://example.com/2026',
      excludedCategories: ['繳稅'],
      rulesets: [
        {
          validFrom: '2026-01-01',
          validUntil: '2026-12-31',
          label: '2026 年度',
          excludedCategories: ['繳稅'],
          rules: [
            {
              name: '國內一般消費',
              region: ['台灣'],
              categories: ['一般消費'],
              merchants: [],
              paymentMethods: ['實體卡'],
              rate: 2,
              monthlyCap: null,
              requiresRegistration: false,
              notes: ['2026 規則'],
            },
          ],
        },
        {
          validFrom: '2027-01-01',
          validUntil: '2027-06-30',
          label: '2027 上半年',
          sourceUrl: 'https://example.com/2027',
          excludedCategories: ['繳稅', '超商'],
          rules: [
            {
              name: '國內一般消費',
              region: ['台灣'],
              categories: ['一般消費'],
              merchants: [],
              paymentMethods: ['實體卡'],
              rate: 3.5,
              monthlyCap: null,
              requiresRegistration: false,
              notes: ['2027 新規則'],
            },
          ],
        },
      ],
    };

    const res2026 = recommendOptions([versionedCard], [], {}, {
      categories: ['一般消費'],
      region: '台灣',
      amount: 1000,
      includeUnregistered: true,
      today: '2026-12-31',
    });
    expect(res2026[0]?.effectiveRate).toBe(2);

    const res2027 = recommendOptions([versionedCard], [], {}, {
      categories: ['一般消費'],
      region: '台灣',
      amount: 1000,
      includeUnregistered: true,
      today: '2027-01-01',
    });
    expect(res2027[0]?.effectiveRate).toBe(3.5);

    // 2027 excludes 超商 while 2026 did not
    const conv2026 = recommendOptions([versionedCard], [], {}, {
      categories: ['超商'],
      region: '台灣',
      amount: 500,
      includeUnregistered: true,
      today: '2026-12-31',
    });
    expect(conv2026).toHaveLength(1);
    const conv2027 = recommendOptions([versionedCard], [], {}, {
      categories: ['超商'],
      region: '台灣',
      amount: 500,
      includeUnregistered: true,
      today: '2027-01-01',
    });
    expect(conv2027).toHaveLength(0);

    // Past all rulesets: falls back to latest past ruleset (2027 H1)
    const afterEnd = recommendOptions([versionedCard], [], {}, {
      categories: ['一般消費'],
      region: '台灣',
      amount: 1000,
      includeUnregistered: true,
      today: '2027-07-05',
    });
    expect(afterEnd[0]?.effectiveRate).toBe(3.5);
  });

  it('switches 聯邦吉鶴卡 to 2027 H1 ruleset with JP 11 stores (9%) and TW JP-brands (6% excl. 3rd-party pay)', () => {
    const jp711 = findMerchant('日本7-11');
    expect(jp711.name).toBe('7-ELEVEN（日本）');

    const jp2027Reg = recommendOptions(cards, campaigns, {}, {
      merchant: jp711,
      categories: jp711.categories,
      region: '日本',
      amount: 1000,
      includeUnregistered: true,
      today: '2027-01-05',
    });
    const jiheJpReg = jp2027Reg.find((r) => r.card?.id === 'ubot-jihe');
    expect(jiheJpReg?.effectiveRate).toBe(9);
    expect(jiheJpReg?.paymentMethods).toContain('Google Pay');

    const jp2027Unreg = recommendOptions(cards, campaigns, {}, {
      merchant: jp711,
      categories: jp711.categories,
      region: '日本',
      amount: 1000,
      includeUnregistered: false,
      today: '2027-01-05',
    });
    const jiheJpUnreg = jp2027Unreg.find((r) => r.card?.id === 'ubot-jihe');
    expect(jiheJpUnreg?.effectiveRate).toBe(5.5);

    const lopia = findMerchant('LOPIA');
    const lopia2027 = recommendOptions(cards, campaigns, {}, {
      merchant: lopia,
      categories: lopia.categories,
      region: '台灣',
      amount: 1000,
      includeUnregistered: true,
      today: '2027-01-05',
    });
    const jiheLopia = lopia2027.find((r) => r.card?.id === 'ubot-jihe');
    expect(jiheLopia?.effectiveRate).toBe(6);
    expect(jiheLopia?.paymentMethods).not.toContain('LINE Pay');
  });

  it('switches UBOT 2027 cards accurately and avoids double-counting ubot-jihe 20k', () => {
    const kfc = findMerchant('肯德基');
    const laidianEven2027 = recommendOptions(cards, campaigns, {}, {
      merchant: kfc,
      categories: kfc.categories,
      region: '台灣',
      amount: 200,
      includeUnregistered: true,
      today: '2027-01-06',
    });
    expect(laidianEven2027.find((r) => r.card?.id === 'ubot-laidian')?.effectiveRate).toBe(7);

    const hilife = findMerchant('萊爾富');
    const laidianHilife = recommendOptions(cards, campaigns, {}, {
      merchant: hilife,
      categories: hilife.categories,
      region: '台灣',
      amount: 100,
      includeUnregistered: false,
      today: '2027-01-05',
    });
    const hilifePick = laidianHilife.find((r) => r.card?.id === 'ubot-laidian');
    expect(hilifePick?.effectiveRate).toBe(5);
    expect(hilifePick?.paymentMethods).not.toContain('LINE Pay');

    const jihe20k = recommendOptions(cards, campaigns, {}, {
      categories: ['一般消費'],
      region: '台灣',
      amount: 20000,
      includeUnregistered: true,
      today: '2027-01-05',
    });
    expect(jihe20k.find((r) => r.card?.id === 'ubot-jihe')?.effectiveRate).toBe(4);

    const bolt = findMerchant('Bolt');
    const m2026 = recommendOptions(cards, campaigns, {}, {
      merchant: bolt,
      categories: bolt.categories,
      region: '台灣',
      amount: 500,
      includeUnregistered: false,
      today: '2026-12-29',
    });
    expect(m2026.find((r) => r.card?.id === 'ubot-m')?.effectiveRate).toBe(1);

    const m2027 = recommendOptions(cards, campaigns, {}, {
      merchant: bolt,
      categories: bolt.categories,
      region: '台灣',
      amount: 500,
      includeUnregistered: false,
      today: '2027-01-05',
    });
    expect(m2027.find((r) => r.card?.id === 'ubot-m')?.effectiveRate).toBe(6);

    const worldGym = findMerchant('World Gym');
    const greenGym2027 = recommendOptions(cards, campaigns, {}, {
      merchant: worldGym,
      categories: worldGym.categories,
      region: '台灣',
      amount: 1000,
      includeUnregistered: false,
      today: '2027-01-05',
    });
    expect(greenGym2027.find((r) => r.card?.id === 'ubot-green')?.effectiveRate).toBe(6);

    const yangming = findMerchant('陽明春天');
    const greenVeg2027 = recommendOptions(cards, campaigns, {}, {
      merchant: yangming,
      categories: yangming.categories,
      region: '台灣',
      amount: 1000,
      includeUnregistered: false,
      today: '2027-01-05',
    });
    expect(greenVeg2027.find((r) => r.card?.id === 'ubot-green')?.effectiveRate).toBe(1);

    const tixcraft = findMerchant('tixCraft拓元');
    const lb2027 = recommendOptions(cards, campaigns, {}, {
      merchant: tixcraft,
      categories: tixcraft.categories,
      region: '台灣',
      amount: 1000,
      includeUnregistered: false,
      today: '2027-01-05',
    });
    expect(lb2027.find((r) => r.card?.id === 'ubot-linebank')?.effectiveRate).toBe(4);
    expect(lb2027.find((r) => r.card?.id === 'ubot-laidian')?.effectiveRate).toBe(6);

    const fubonTh = recommendOptions(cards, campaigns, {}, {
      categories: ['一般消費', '海外實體'],
      region: '泰國',
      amount: 2000,
      includeUnregistered: true,
      today: '2026-12-29',
    });
    expect(fubonTh.find((r) => r.card?.id === 'fubon-j')?.effectiveRate).toBe(6);
  });
});
