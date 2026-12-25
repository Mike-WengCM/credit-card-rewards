import {
  ActiveSchedule,
  BrandGroup,
  Campaign,
  CampaignUserStatus,
  CardRule,
  ChannelType,
  CreditCard,
  Merchant,
  PaymentMethod,
  RewardPreference,
} from '../types';
import {
  getCardAllRules,
  getTaipeiToday,
  resolveCardRuleset,
} from '../utils/date';

export interface SearchQueryInput {
  merchant?: Merchant | null;
  categories: string[];
  region: string;
  amount: number | null;
  includeUnregistered: boolean;
  rewardPreference?: RewardPreference;
  today?: string; // YYYY-MM-DD
  ignoreSchedule?: boolean;
  channel?: ChannelType;
}

export interface AppliedCampaignDetail {
  campaign: Campaign;
  status: CampaignUserStatus;
  addedRate: number;
  addedRewardAmount: number | null;
  needsActivation: boolean;
}

export interface CurrencyBreakdownItem {
  currency: string;
  rate: number;
  amount: number | null;
}

export interface NearMinSpendHint {
  id: string;
  fundingLabel: string;
  paymentMethods: PaymentMethod[];
  minSpend: number;
  shortfall: number;
  potentialRate: number;
  fixedReward: number | null;
  rewardCurrency: string;
  sourceTitle: string;
}

export interface RecommendationItem {
  id: string;
  card: CreditCard | null; // null when standalone bank-account mobile payment
  paymentMethods: PaymentMethod[];
  fundingLabel: string;
  baseRule: CardRule | null;
  baseRate: number;
  baseEffectiveRate: number;
  baseRewardAmount: number | null;
  appliedCampaigns: AppliedCampaignDetail[];
  totalRate: number;
  effectiveRate: number;
  totalRewardAmount: number | null;
  rewardCurrency: string;
  hasMixedCurrency: boolean;
  currencyBreakdowns: CurrencyBreakdownItem[];
  hasPendingActivation: boolean;
  requiresRegistration: boolean;
  hasMinSpend: boolean;
  maxMinSpend: number;
  monthlyMinSpend: number;
  spendCapHints: string[];
  whitelistMerchants: string[];
  inactiveScheduleLabels: string[];
  notes: string[];
}

export interface SearchRecommendationsBundle {
  recommendations: RecommendationItem[];
  schedulePreviewOptions: RecommendationItem[];
  nearMinSpendHints: NearMinSpendHint[];
}

export function buildSearchableMerchants(
  merchants: Merchant[],
  cards: CreditCard[],
  campaigns: Campaign[],
  brandGroups: BrandGroup[] = []
): Merchant[] {
  const map = new Map<string, Merchant>();
  const authoritativeNames = new Set<string>();
  const excludedCategories = new Set<string>();
  for (const card of cards) {
    for (const ex of card.excludedCategories) {
      excludedCategories.add(ex);
    }
    if (card.rulesets) {
      for (const rs of card.rulesets) {
        if (rs.excludedCategories) {
          for (const ex of rs.excludedCategories) {
            excludedCategories.add(ex);
          }
        }
      }
    }
  }

  for (const m of merchants) {
    map.set(m.name, {
      ...m,
      aliases: [...m.aliases],
      categories: [...m.categories],
      ...(m.supportedPayments ? { supportedPayments: [...m.supportedPayments] } : {}),
      ...(m.notes ? { notes: [...m.notes] } : {}),
    });
    authoritativeNames.add(m.name);
  }

  const addIfMissing = (
    name: string,
    categories: string[],
    region: string,
    parentGroup?: string,
    channel?: ChannelType
  ) => {
    const existing = map.get(name);
    if (existing) {
      if (parentGroup && !existing.parentGroup) {
        existing.parentGroup = parentGroup;
      }
      if (
        !authoritativeNames.has(name) &&
        existing.channel &&
        existing.channel !== 'any' &&
        (channel ?? 'any') !== existing.channel
      ) {
        existing.channel = 'any';
      }
      return;
    }
    // Avoid polluting uncatalogued merchants with excluded-only categories (e.g. 超商)
    // when inferred from a multi-category rule/campaign bundle.
    const safeCategories =
      categories.length > 1
        ? categories.filter((c) => !excludedCategories.has(c))
        : [...categories];
    map.set(name, {
      name,
      aliases: [],
      categories: safeCategories.length > 0 ? safeCategories : ['一般消費'],
      defaultRegion: region || '台灣',
      channel,
      parentGroup,
    });
  };

  for (const card of cards) {
    for (const rule of getCardAllRules(card)) {
      if (rule.newUserOnly) continue;
      const defaultRegion = rule.region[0] ?? '台灣';
      for (const mName of rule.merchants) {
        addIfMissing(
          mName,
          rule.categories,
          defaultRegion,
          undefined,
          rule.channel
        );
      }
    }
  }

  for (const camp of campaigns) {
    if (camp.newUserOnly) continue;
    const defaultRegion = camp.region[0] ?? '台灣';
    for (const mName of camp.merchants) {
      addIfMissing(
        mName,
        camp.categories,
        defaultRegion,
        undefined,
        camp.channel
      );
    }
  }

  for (const group of brandGroups) {
    for (const brandName of group.brands) {
      addIfMissing(
        brandName,
        group.categories,
        group.defaultRegion,
        group.groupName
      );
    }
  }

  return Array.from(map.values());
}

function normalizeCompact(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\-_·・'’]+/g, '');
}

export interface IndexedMerchant {
  merchant: Merchant;
  nameLower: string;
  nameCompact: string;
  aliasLowers: string[];
  aliasCompacts: string[];
  parentGroupLower: string;
  parentGroupCompact: string;
  categoryLowers: string[];
  categoryCompacts: string[];
}

export function buildMerchantSearchIndex(merchants: Merchant[]): IndexedMerchant[] {
  return merchants.map((merchant) => ({
    merchant,
    nameLower: merchant.name.normalize('NFKC').toLowerCase(),
    nameCompact: normalizeCompact(merchant.name),
    aliasLowers: merchant.aliases.map((a) => a.normalize('NFKC').toLowerCase()),
    aliasCompacts: merchant.aliases.map(normalizeCompact),
    parentGroupLower: merchant.parentGroup
      ? merchant.parentGroup.normalize('NFKC').toLowerCase()
      : '',
    parentGroupCompact: merchant.parentGroup
      ? normalizeCompact(merchant.parentGroup)
      : '',
    categoryLowers: merchant.categories.map((c) => c.normalize('NFKC').toLowerCase()),
    categoryCompacts: merchant.categories.map(normalizeCompact),
  }));
}

export function matchIndexedMerchants(
  query: string,
  index: IndexedMerchant[]
): Merchant[] {
  const qRaw = query.trim().normalize('NFKC').toLowerCase();
  const qCompact = normalizeCompact(query);
  if (!qRaw && !qCompact) return [];

  const scored: { merchant: Merchant; score: number }[] = [];

  for (const entry of index) {
    const {
      merchant,
      nameLower,
      nameCompact,
      aliasLowers,
      aliasCompacts,
      parentGroupLower,
      parentGroupCompact,
      categoryLowers,
      categoryCompacts,
    } = entry;
    let score = 0;

    if (
      nameLower === qRaw ||
      aliasLowers.includes(qRaw) ||
      (qCompact && (nameCompact === qCompact || aliasCompacts.includes(qCompact)))
    ) {
      score = 100;
    } else if (
      nameLower.startsWith(qRaw) ||
      aliasLowers.some((a) => a.startsWith(qRaw)) ||
      (qCompact &&
        (nameCompact.startsWith(qCompact) ||
          aliasCompacts.some((a) => a.startsWith(qCompact))))
    ) {
      score = 80;
    } else if (
      nameLower.includes(qRaw) ||
      aliasLowers.some((a) => a.includes(qRaw)) ||
      (qCompact &&
        (nameCompact.includes(qCompact) ||
          aliasCompacts.some((a) => a.includes(qCompact))))
    ) {
      score = 60;
    } else if (
      parentGroupLower &&
      (parentGroupLower.includes(qRaw) ||
        (qCompact && parentGroupCompact.includes(qCompact)))
    ) {
      score = 45;
    } else if (
      categoryLowers.some(
        (catLower, idx) =>
          catLower.includes(qRaw) ||
          (qCompact && categoryCompacts[idx].includes(qCompact))
      )
    ) {
      score = 30;
    }

    if (score > 0) {
      scored.push({ merchant, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.merchant);
}

export function matchMerchants(query: string, merchants: Merchant[]): Merchant[] {
  return matchIndexedMerchants(query, buildMerchantSearchIndex(merchants));
}

const ONLINE_ONLY_CATEGORIES = new Set([
  '網購',
  '影音串流',
  '遊戲',
  '訂房',
  '外送',
]);

function matchesChannel(
  ruleChannel: ChannelType | undefined,
  targetChannel: ChannelType
): boolean {
  const r = ruleChannel ?? 'any';
  if (targetChannel === 'any' || r === 'any') return true;
  return r === targetChannel;
}

function isWithinDateRange(today: string, start: string, end: string): boolean {
  return today >= start && today <= end;
}

function isScheduleActive(
  schedule: ActiveSchedule | null | undefined,
  today: string
): boolean {
  if (!schedule) return true;
  const parts = today.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return true;
  const [y, m, d] = parts;
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();

  if (schedule.evenDaysOnly && d % 2 !== 0) return false;
  if (schedule.weekdays && schedule.weekdays.length > 0 && !schedule.weekdays.includes(weekday)) {
    return false;
  }
  if (schedule.monthDays && schedule.monthDays.length > 0 && !schedule.monthDays.includes(d)) {
    return false;
  }
  return true;
}

function matchesScope(
  ruleRegions: string[],
  ruleCategories: string[],
  ruleMerchants: string[],
  targetRegion: string,
  targetCategories: string[],
  targetMerchantName?: string,
  excludedMerchants: string[] = [],
  targetParentGroup?: string
): number {
  if (!ruleRegions.includes(targetRegion)) return 0;

  if (targetMerchantName && excludedMerchants.includes(targetMerchantName)) {
    return 0;
  }

  const hasCategoryMatch =
    ruleCategories.some((c) => targetCategories.includes(c)) &&
    !(ruleCategories.length === 1 && ruleCategories[0] === '一般消費');

  // When a rule/campaign defines an explicit merchant whitelist:
  // - With a specific merchant query, match either the merchant name or its parent brand group.
  // - With a category-only query (no merchant), allow category match so users can see the option with a whitelist hint.
  if (ruleMerchants.length > 0) {
    if (targetMerchantName) {
      const directMatch = ruleMerchants.includes(targetMerchantName);
      const groupMatch = Boolean(
        targetParentGroup && ruleMerchants.includes(targetParentGroup)
      );
      return directMatch || groupMatch ? 3 : 0;
    }
    return hasCategoryMatch ? 2 : 0;
  }

  if (hasCategoryMatch) {
    return 2;
  }

  if (ruleCategories.includes('一般消費')) {
    return 1;
  }

  return 0;
}

function buildSpendCapHints(
  baseRule: CardRule | null,
  appliedCampaigns: AppliedCampaignDetail[]
): string[] {
  const hints: string[] = [];
  if (baseRule && baseRule.monthlyCap !== null) {
    const capRate = baseRule.capRate ?? baseRule.rate;
    if (capRate > 0) {
      const maxSpend = Math.round(baseRule.monthlyCap / (capRate / 100));
      hints.push(`原卡月刷約 NT$${maxSpend.toLocaleString()} 封頂`);
    }
  }
  for (const ac of appliedCampaigns) {
    const camp = ac.campaign;
    const capRate = camp.capRate ?? camp.rate;
    if (camp.rewardCap !== null && capRate && capRate > 0) {
      const maxSpend = Math.round(camp.rewardCap / (capRate / 100));
      hints.push(`活動刷約 NT$${maxSpend.toLocaleString()} 封頂`);
    }
  }
  return Array.from(new Set(hints));
}

function matchesRewardPref(currency: string, pref: RewardPreference): number {
  if (pref === 'none') return 0;
  if (pref === 'cash' && currency.includes('現金')) return 1;
  if (pref === 'line_points' && currency.includes('LINE POINTS')) return 1;
  if (pref === 'openpoint' && currency.includes('OPENPOINT')) return 1;
  return 0;
}

function calcCappedReward(
  rate: number | null,
  fixedReward: number | null | undefined,
  cap: number | null,
  minSpend: number | null | undefined,
  amount: number | null,
  capRate?: number | null
): { effectiveRate: number; rewardAmount: number | null } {
  const nominalRate = rate ?? 0;
  if (amount === null || amount <= 0) {
    return { effectiveRate: nominalRate, rewardAmount: null };
  }

  if (minSpend && amount < minSpend) {
    return { effectiveRate: 0, rewardAmount: 0 };
  }

  let rawReward: number;
  if (fixedReward !== null && fixedReward !== undefined) {
    rawReward = cap !== null ? Math.min(fixedReward, cap) : fixedReward;
  } else if (
    cap !== null &&
    capRate !== null &&
    capRate !== undefined &&
    capRate > 0 &&
    nominalRate > capRate
  ) {
    const unlimitedPart = (amount * (nominalRate - capRate)) / 100;
    const cappedPart = Math.min((amount * capRate) / 100, cap);
    rawReward = unlimitedPart + cappedPart;
  } else {
    rawReward = (amount * nominalRate) / 100;
    if (cap !== null && rawReward > cap) {
      rawReward = cap;
    }
  }

  const rounded = Math.round(rawReward * 10) / 10;
  const effectiveRate = Math.round((rounded / amount) * 100 * 100) / 100;
  return { effectiveRate, rewardAmount: rounded };
}

function buildCurrencyBreakdowns(
  baseCurrency: string,
  baseRate: number,
  baseAmount: number | null,
  appliedCampaigns: AppliedCampaignDetail[]
): CurrencyBreakdownItem[] {
  const map = new Map<string, CurrencyBreakdownItem>();
  const addPart = (currency: string, rate: number, amount: number | null) => {
    if (rate <= 0 && (amount === null || amount <= 0)) return;
    const existing = map.get(currency);
    if (existing) {
      existing.rate = Math.round((existing.rate + rate) * 100) / 100;
      if (existing.amount !== null && amount !== null) {
        existing.amount = Math.round((existing.amount + amount) * 10) / 10;
      } else if (amount !== null) {
        existing.amount = amount;
      }
    } else {
      map.set(currency, {
        currency,
        rate: Math.round(rate * 100) / 100,
        amount,
      });
    }
  };

  addPart(baseCurrency, baseRate, baseAmount);
  for (const ac of appliedCampaigns) {
    addPart(ac.campaign.rewardCurrency, ac.addedRate, ac.addedRewardAmount);
  }
  return Array.from(map.values());
}

function isPaymentAllowed(
  pm: PaymentMethod,
  supportedPayments: PaymentMethod[] | undefined,
  resolvedChannel: ChannelType
): boolean {
  if (supportedPayments && !supportedPayments.includes(pm)) {
    return false;
  }
  if (resolvedChannel === 'online' && pm === '實體卡') {
    return false;
  }
  if (resolvedChannel === 'physical' && pm === '線上刷卡') return false;
  return true;
}

function resolveCampaignsForCard(
  card: CreditCard,
  pm: PaymentMethod,
  bestRule: CardRule | null,
  baseCalc: { effectiveRate: number; rewardAmount: number | null },
  campaigns: Campaign[],
  campaignStates: Record<string, CampaignUserStatus>,
  context: {
    resolvedChannel: ChannelType;
    region: string;
    targetCategories: string[];
    targetMerchantName?: string;
    targetParentGroup?: string;
    amount: number | null;
    today: string;
    isExcluded: boolean;
  }
): RecommendationItem {
  const appliedCampaigns: AppliedCampaignDetail[] = [];
  let bestNonStackable: AppliedCampaignDetail | null = null;
  let bestNonStackableNominalRate = 0;

  for (const camp of campaigns) {
    if (camp.fundingRequirement === 'bank_account_only') continue;
    if (!matchesChannel(camp.channel, context.resolvedChannel)) continue;
    if (!camp.paymentMethods.includes(pm)) continue;
    if (
      camp.applicableCardIds.length > 0 &&
      !camp.applicableCardIds.includes(card.id)
    ) {
      continue;
    }
    if (!bestRule && !camp.applicableCardIds.includes(card.id)) {
      continue;
    }
    if (
      context.amount !== null &&
      context.amount > 0 &&
      camp.minSpend &&
      context.amount < camp.minSpend
    ) {
      continue;
    }

    const campScope = matchesScope(
      camp.region,
      camp.categories,
      camp.merchants,
      context.region,
      context.targetCategories,
      context.targetMerchantName,
      [],
      context.targetParentGroup
    );
    if (campScope === 0) continue;
    if (context.isExcluded && !bestRule && campScope < 2) {
      continue;
    }

    const status = campaignStates[camp.id] ?? 'pending';
    const needsActivation =
      camp.registration.required && status !== 'registered';
    const campCalc = calcCappedReward(
      camp.rate,
      camp.fixedReward,
      camp.rewardCap,
      camp.minSpend,
      context.amount,
      camp.capRate
    );

    if (!camp.stackable) {
      // Non-stackable campaigns quote an inclusive rate (e.g. 5% or 10% total replacing base)
      const hasFixedOnlyWhenNoAmount =
        context.amount === null &&
        camp.fixedReward !== null &&
        camp.fixedReward !== undefined &&
        camp.fixedReward > 0;
      const addedRate = Math.max(
        0,
        Math.round((campCalc.effectiveRate - baseCalc.effectiveRate) * 100) / 100
      );
      if (addedRate <= 0 && !hasFixedOnlyWhenNoAmount) continue;

      const addedRewardAmount =
        campCalc.rewardAmount !== null
          ? Math.max(
              0,
              Math.round((campCalc.rewardAmount - (baseCalc.rewardAmount ?? 0)) * 10) / 10
            )
          : null;

      const candidate: AppliedCampaignDetail = {
        campaign: camp,
        status,
        addedRate,
        addedRewardAmount,
        needsActivation,
      };
      if (
        !bestNonStackable ||
        candidate.addedRate > bestNonStackable.addedRate ||
        (candidate.addedRate === bestNonStackable.addedRate &&
          !candidate.needsActivation &&
          bestNonStackable.needsActivation)
      ) {
        bestNonStackable = candidate;
        bestNonStackableNominalRate = Math.max(
          0,
          (camp.rate ?? 0) - (bestRule?.rate ?? 0)
        );
      }
      continue;
    }

    const addedRewardAmount = campCalc.rewardAmount;
    appliedCampaigns.push({
      campaign: camp,
      status,
      addedRate: campCalc.effectiveRate,
      addedRewardAmount,
      needsActivation,
    });
  }

  let totalCampaignRate = 0;
  let totalCampaignNominalRate = 0;
  let totalCampaignReward = context.amount !== null ? 0 : null;

  for (const ac of appliedCampaigns) {
    totalCampaignRate += ac.addedRate;
    totalCampaignNominalRate += ac.campaign.rate ?? 0;
    if (totalCampaignReward !== null && ac.addedRewardAmount !== null) {
      totalCampaignReward += ac.addedRewardAmount;
    }
  }

  if (bestNonStackable) {
    appliedCampaigns.unshift(bestNonStackable);
    totalCampaignRate += bestNonStackable.addedRate;
    totalCampaignNominalRate += bestNonStackableNominalRate;
    if (totalCampaignReward !== null && bestNonStackable.addedRewardAmount !== null) {
      totalCampaignReward += bestNonStackable.addedRewardAmount;
    }
  }

  const effectiveRate =
    Math.round((baseCalc.effectiveRate + totalCampaignRate) * 100) / 100;
  const totalRate =
    Math.round(((bestRule?.rate ?? 0) + totalCampaignNominalRate) * 100) / 100;

  const totalRewardAmount =
    baseCalc.rewardAmount !== null && totalCampaignReward !== null
      ? Math.round((baseCalc.rewardAmount + totalCampaignReward) * 10) / 10
      : null;

  const notes = bestRule ? [...bestRule.notes] : [];
  const inactiveScheduleLabels: string[] = [];
  if (bestRule?.activeSchedule) {
    if (isScheduleActive(bestRule.activeSchedule, context.today)) {
      notes.unshift(`今日適用（${bestRule.activeSchedule.label}）`);
    } else {
      inactiveScheduleLabels.push(bestRule.activeSchedule.label);
    }
  }
  for (const ac of appliedCampaigns) {
    if (ac.campaign.activeSchedule) {
      if (isScheduleActive(ac.campaign.activeSchedule, context.today)) {
        notes.push(`今日適用（${ac.campaign.activeSchedule.label}）`);
      } else {
        inactiveScheduleLabels.push(ac.campaign.activeSchedule.label);
      }
    }
    notes.push(...ac.campaign.notes);
  }

  const whitelistMerchants = !context.targetMerchantName
    ? Array.from(
        new Set([
          ...(bestRule?.merchants ?? []),
          ...appliedCampaigns.flatMap((ac) => ac.campaign.merchants),
        ])
      )
    : [];

  const maxMinSpend = Math.max(
    bestRule?.minSpend ?? 0,
    ...appliedCampaigns.map((ac) => ac.campaign.minSpend ?? 0)
  );

  const currencyBreakdowns = buildCurrencyBreakdowns(
    card.rewardCurrency,
    baseCalc.effectiveRate,
    bestRule ? baseCalc.rewardAmount : null,
    appliedCampaigns
  );

  return {
    id: `${card.id}__${pm}`,
    card,
    paymentMethods: [pm],
    fundingLabel: `${card.bank} ${card.name}`,
    baseRule: bestRule,
    baseRate: bestRule?.rate ?? 0,
    baseEffectiveRate: baseCalc.effectiveRate,
    baseRewardAmount: bestRule ? baseCalc.rewardAmount : null,
    appliedCampaigns,
    totalRate,
    effectiveRate,
    totalRewardAmount,
    rewardCurrency: card.rewardCurrency,
    hasMixedCurrency: currencyBreakdowns.length > 1,
    currencyBreakdowns,
    hasPendingActivation: appliedCampaigns.some((c) => c.needsActivation),
    requiresRegistration:
      (bestRule?.requiresRegistration ?? false) ||
      appliedCampaigns.some((c) => c.campaign.registration.required),
    hasMinSpend: maxMinSpend > 0,
    maxMinSpend,
    monthlyMinSpend: bestRule?.monthlyMinSpend ?? 0,
    spendCapHints: buildSpendCapHints(bestRule, appliedCampaigns),
    whitelistMerchants,
    inactiveScheduleLabels: Array.from(new Set(inactiveScheduleLabels)),
    notes: Array.from(new Set(notes)),
  };
}

function finalizeRecommendations(
  rawResults: RecommendationItem[],
  rewardPreference: RewardPreference
): RecommendationItem[] {
  // Merge identical (cardId, effectiveRate, appliedCampaignIds) across paymentMethods
  const mergedMap = new Map<string, RecommendationItem>();
  for (const item of rawResults) {
    const campKey = item.appliedCampaigns
      .map((ac) => ac.campaign.id)
      .sort()
      .join(',');
    const groupKey = `${item.card?.id ?? item.fundingLabel}__${item.effectiveRate}__${campKey}`;
    const existing = mergedMap.get(groupKey);
    if (existing) {
      for (const pm of item.paymentMethods) {
        if (!existing.paymentMethods.includes(pm)) {
          existing.paymentMethods.push(pm);
        }
      }
    } else {
      mergedMap.set(groupKey, {
        ...item,
        id: groupKey,
        paymentMethods: [...item.paymentMethods],
      });
    }
  }

  // Keep only the highest-rate option per card (or if tied, keep both registered & unregistered)
  const sortedAll = Array.from(mergedMap.values()).sort((a, b) => {
    if (b.effectiveRate !== a.effectiveRate) {
      return b.effectiveRate - a.effectiveRate;
    }
    if (a.hasPendingActivation !== b.hasPendingActivation) {
      return a.hasPendingActivation ? 1 : -1;
    }
    const aHasMonthly = a.monthlyMinSpend > 0;
    const bHasMonthly = b.monthlyMinSpend > 0;
    if (aHasMonthly !== bHasMonthly) {
      return aHasMonthly ? 1 : -1;
    }
    if (a.hasMinSpend !== b.hasMinSpend) {
      return a.hasMinSpend ? 1 : -1;
    }
    const prefDiff =
      matchesRewardPref(b.rewardCurrency, rewardPreference) -
      matchesRewardPref(a.rewardCurrency, rewardPreference);
    if (prefDiff !== 0) return prefDiff;
    if (a.requiresRegistration !== b.requiresRegistration) {
      return (a.requiresRegistration ? 1 : 0) - (b.requiresRegistration ? 1 : 0);
    }
    if (a.monthlyMinSpend !== b.monthlyMinSpend) {
      return a.monthlyMinSpend - b.monthlyMinSpend;
    }
    return a.maxMinSpend - b.maxMinSpend;
  });

  const bestCardRate = new Map<string, number>();
  const finalResults: RecommendationItem[] = [];
  for (const item of sortedAll) {
    if (!item.card) {
      finalResults.push(item);
      continue;
    }
    const prevBest = bestCardRate.get(item.card.id);
    if (prevBest === undefined) {
      bestCardRate.set(item.card.id, item.effectiveRate);
      finalResults.push(item);
    } else if (item.effectiveRate >= prevBest) {
      finalResults.push(item);
    }
  }

  return finalResults;
}

function isBetterRule(
  scopeScore: number,
  effectiveRate: number,
  bestScope: number,
  bestRate: number
): boolean {
  if (scopeScore !== bestScope) return scopeScore > bestScope;
  return effectiveRate > bestRate;
}

interface ResolvedQueryContext {
  today: string;
  targetMerchantName?: string;
  targetParentGroup?: string;
  targetCategories: string[];
  supportedPayments?: PaymentMethod[];
  resolvedChannel: ChannelType;
}

function resolveQueryContext(input: SearchQueryInput): ResolvedQueryContext {
  const today = input.today ?? getTaipeiToday();
  const targetMerchantName = input.merchant?.name;
  const targetParentGroup = input.merchant?.parentGroup;
  const targetCategories =
    input.categories.length > 0 ? input.categories : ['一般消費'];
  const supportedPayments = input.merchant?.supportedPayments;
  const resolvedChannel: ChannelType =
    input.channel && input.channel !== 'any'
      ? input.channel
      : input.merchant?.channel && input.merchant.channel !== 'any'
      ? input.merchant.channel
      : targetCategories.some((c) => ONLINE_ONLY_CATEGORIES.has(c))
      ? 'online'
      : 'any';

  return {
    today,
    targetMerchantName,
    targetParentGroup,
    targetCategories,
    supportedPayments,
    resolvedChannel,
  };
}

function filterActiveCampaigns(
  campaigns: Campaign[],
  campaignStates: Record<string, CampaignUserStatus>,
  today: string,
  includeUnregistered: boolean,
  ignoreSchedule?: boolean
): Campaign[] {
  return campaigns.filter((c) => {
    if (c.newUserOnly) return false;
    if (!isWithinDateRange(today, c.spendPeriod.start, c.spendPeriod.end)) {
      return false;
    }
    if (!ignoreSchedule && !isScheduleActive(c.activeSchedule, today)) {
      return false;
    }
    const status = campaignStates[c.id] ?? 'pending';
    if (status === 'skipped') return false;
    if (
      c.registration.required &&
      status !== 'registered' &&
      !includeUnregistered
    ) {
      return false;
    }
    return true;
  });
}

export function recommendOptions(
  cards: CreditCard[],
  campaigns: Campaign[],
  campaignStates: Record<string, CampaignUserStatus>,
  input: SearchQueryInput
): RecommendationItem[] {
  const {
    today,
    targetMerchantName,
    targetParentGroup,
    targetCategories,
    supportedPayments,
    resolvedChannel,
  } = resolveQueryContext(input);

  const activeCampaigns = filterActiveCampaigns(
    campaigns,
    campaignStates,
    today,
    input.includeUnregistered,
    input.ignoreSchedule
  );

  const rawResults: RecommendationItem[] = [];
  const baseContext = {
    resolvedChannel,
    region: input.region,
    targetCategories,
    targetMerchantName,
    targetParentGroup,
    amount: input.amount,
    today,
  };

  // 1. Evaluate all (Card x PaymentMethod) combinations
  for (const card of cards) {
    const resolvedCard = resolveCardRuleset(card, today);
    const cardRules = resolvedCard.rules;
    const isExcluded = resolvedCard.excludedCategories.some((ex) =>
      targetCategories.includes(ex)
    );

    const paymentSet = new Set<PaymentMethod>();
    for (const rule of cardRules) {
      if (rule.newUserOnly) continue;
      for (const pm of rule.paymentMethods) {
        paymentSet.add(pm);
      }
    }
    for (const camp of activeCampaigns) {
      if (camp.fundingRequirement === 'bank_account_only') continue;
      if (!camp.applicableCardIds.includes(card.id)) continue;
      for (const pm of camp.paymentMethods) {
        paymentSet.add(pm);
      }
    }

    for (const pm of paymentSet) {
      if (!isPaymentAllowed(pm, supportedPayments, resolvedChannel)) {
        continue;
      }

      let bestRule: CardRule | null = null;
      let bestScope = 0;
      let bestEffRate = -1;
      let bestBaseCalc: { effectiveRate: number; rewardAmount: number | null } | null = null;

      for (const rule of cardRules) {
        if (rule.newUserOnly) continue;
        if (rule.requiresRegistration && !input.includeUnregistered) continue;
        if (!input.ignoreSchedule && !isScheduleActive(rule.activeSchedule, today)) {
          continue;
        }
        if (!matchesChannel(rule.channel, resolvedChannel)) continue;
        if (!rule.paymentMethods.includes(pm)) continue;
        if (
          input.amount !== null &&
          input.amount > 0 &&
          rule.minSpend &&
          input.amount < rule.minSpend
        ) {
          continue;
        }
        const scopeScore = matchesScope(
          rule.region,
          rule.categories,
          rule.merchants,
          input.region,
          targetCategories,
          targetMerchantName,
          rule.excludedMerchants ?? [],
          targetParentGroup
        );
        if (scopeScore === 0) continue;

        if (isExcluded && scopeScore < 3 && rule.merchants.length === 0) {
          continue;
        }

        const evalCalc = calcCappedReward(
          rule.rate,
          null,
          rule.monthlyCap,
          rule.minSpend,
          input.amount,
          rule.capRate
        );

        if (isBetterRule(scopeScore, evalCalc.effectiveRate, bestScope, bestEffRate)) {
          bestScope = scopeScore;
          bestEffRate = evalCalc.effectiveRate;
          bestRule = rule;
          bestBaseCalc = evalCalc;
        }
      }

      const fallbackCalc = bestBaseCalc ?? {
        effectiveRate: 0,
        rewardAmount: input.amount !== null && input.amount > 0 ? 0 : null,
      };
      const resolved = resolveCampaignsForCard(
        card,
        pm,
        bestRule,
        fallbackCalc,
        activeCampaigns,
        campaignStates,
        { ...baseContext, isExcluded }
      );

      if (!bestRule && resolved.appliedCampaigns.length === 0) continue;

      rawResults.push(resolved);
    }
  }

  // 2. Evaluate standalone bank-account-only mobile payment campaigns
  for (const camp of activeCampaigns) {
    if (camp.fundingRequirement !== 'bank_account_only') continue;
    if (!matchesChannel(camp.channel, resolvedChannel)) continue;
    if (
      input.amount !== null &&
      input.amount > 0 &&
      camp.minSpend &&
      input.amount < camp.minSpend
    ) {
      continue;
    }
    const campScope = matchesScope(
      camp.region,
      camp.categories,
      camp.merchants,
      input.region,
      targetCategories,
      targetMerchantName,
      [],
      targetParentGroup
    );
    if (campScope === 0) continue;

    for (const pm of camp.paymentMethods) {
      if (!isPaymentAllowed(pm, supportedPayments, resolvedChannel)) {
        continue;
      }

      const status = campaignStates[camp.id] ?? 'pending';
      const needsActivation =
        camp.registration.required && status !== 'registered';
      const campCalc = calcCappedReward(
        camp.rate,
        camp.fixedReward,
        camp.rewardCap,
        camp.minSpend,
        input.amount,
        camp.capRate
      );

      const applied = [
        {
          campaign: camp,
          status,
          addedRate: campCalc.effectiveRate,
          addedRewardAmount: campCalc.rewardAmount,
          needsActivation,
        },
      ];

      const campInactiveLabels =
        camp.activeSchedule && !isScheduleActive(camp.activeSchedule, today)
          ? [camp.activeSchedule.label]
          : [];

      rawResults.push({
        id: `standalone__${camp.id}__${pm}`,
        card: null,
        paymentMethods: [pm],
        fundingLabel: `${pm}（錢包／銀行帳戶扣款）`,
        baseRule: null,
        baseRate: 0,
        baseEffectiveRate: 0,
        baseRewardAmount: null,
        appliedCampaigns: applied,
        totalRate: camp.rate ?? 0,
        effectiveRate: campCalc.effectiveRate,
        totalRewardAmount: campCalc.rewardAmount,
        rewardCurrency: camp.rewardCurrency,
        hasMixedCurrency: false,
        currencyBreakdowns: buildCurrencyBreakdowns(
          camp.rewardCurrency,
          0,
          null,
          applied
        ),
        hasPendingActivation: needsActivation,
        requiresRegistration: camp.registration.required,
        hasMinSpend: (camp.minSpend ?? 0) > 0,
        maxMinSpend: camp.minSpend ?? 0,
        monthlyMinSpend: 0,
        spendCapHints: buildSpendCapHints(null, applied),
        whitelistMerchants: !targetMerchantName ? camp.merchants : [],
        inactiveScheduleLabels: campInactiveLabels,
        notes: camp.notes,
      });
    }
  }

  return finalizeRecommendations(rawResults, input.rewardPreference ?? 'none');
}

export function recommendSchedulePreviewOptions(
  cards: CreditCard[],
  campaigns: Campaign[],
  campaignStates: Record<string, CampaignUserStatus>,
  input: SearchQueryInput
): RecommendationItem[] {
  const allWithSchedule = recommendOptions(cards, campaigns, campaignStates, {
    ...input,
    ignoreSchedule: true,
  });
  return allWithSchedule.filter(
    (item) => item.inactiveScheduleLabels.length > 0 && item.effectiveRate > 0
  );
}

function findNearMinSpendHints(
  cards: CreditCard[],
  campaigns: Campaign[],
  campaignStates: Record<string, CampaignUserStatus>,
  input: SearchQueryInput,
  ctx: ResolvedQueryContext,
  currentBestRate: number
): NearMinSpendHint[] {
  const amount = input.amount;
  if (amount === null || amount <= 0) return [];

  const activeCampaigns = filterActiveCampaigns(
    campaigns,
    campaignStates,
    ctx.today,
    input.includeUnregistered,
    input.ignoreSchedule
  );

  const hints: NearMinSpendHint[] = [];
  const seen = new Set<string>();

  for (const card of cards) {
    const resolvedCard = resolveCardRuleset(card, ctx.today);
    const isExcluded = resolvedCard.excludedCategories.some((ex) =>
      ctx.targetCategories.includes(ex)
    );
    for (const rule of resolvedCard.rules) {
      if (rule.newUserOnly) continue;
      if (!rule.minSpend || rule.minSpend <= amount) continue;
      if (rule.requiresRegistration && !input.includeUnregistered) continue;
      if (!input.ignoreSchedule && !isScheduleActive(rule.activeSchedule, ctx.today)) {
        continue;
      }
      if (!matchesChannel(rule.channel, ctx.resolvedChannel)) continue;
      const allowedPms = rule.paymentMethods.filter((pm) =>
        isPaymentAllowed(pm, ctx.supportedPayments, ctx.resolvedChannel)
      );
      if (allowedPms.length === 0) continue;

      const scopeScore = matchesScope(
        rule.region,
        rule.categories,
        rule.merchants,
        input.region,
        ctx.targetCategories,
        ctx.targetMerchantName,
        rule.excludedMerchants ?? [],
        ctx.targetParentGroup
      );
      if (scopeScore === 0) continue;
      if (isExcluded && scopeScore < 3 && rule.merchants.length === 0) continue;

      const evalAtMin = calcCappedReward(
        rule.rate,
        null,
        rule.monthlyCap,
        rule.minSpend,
        rule.minSpend,
        rule.capRate
      );
      if (evalAtMin.effectiveRate <= currentBestRate) continue;

      const key = `rule__${card.id}__${rule.minSpend}`;
      if (seen.has(key)) continue;
      seen.add(key);

      hints.push({
        id: key,
        fundingLabel: `${card.bank} ${card.name}`,
        paymentMethods: allowedPms,
        minSpend: rule.minSpend,
        shortfall: Math.ceil(rule.minSpend - amount),
        potentialRate: evalAtMin.effectiveRate,
        fixedReward: null,
        rewardCurrency: card.rewardCurrency,
        sourceTitle: rule.name,
      });
    }
  }

  for (const camp of activeCampaigns) {
    const campMinSpend = camp.minSpend;
    if (!campMinSpend || campMinSpend <= amount) continue;
    if (!matchesChannel(camp.channel, ctx.resolvedChannel)) continue;
    const allowedPms = camp.paymentMethods.filter((pm) =>
      isPaymentAllowed(pm, ctx.supportedPayments, ctx.resolvedChannel)
    );
    if (allowedPms.length === 0) continue;

    const campScope = matchesScope(
      camp.region,
      camp.categories,
      camp.merchants,
      input.region,
      ctx.targetCategories,
      ctx.targetMerchantName,
      [],
      ctx.targetParentGroup
    );
    if (campScope === 0) continue;

    const campCalcAtMin = calcCappedReward(
      camp.rate,
      camp.fixedReward,
      camp.rewardCap,
      campMinSpend,
      campMinSpend,
      camp.capRate
    );

    if (camp.fundingRequirement === 'bank_account_only') {
      if (campCalcAtMin.effectiveRate <= currentBestRate) continue;
      const key = `camp__${camp.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      hints.push({
        id: key,
        fundingLabel: `${allowedPms[0]}（錢包／銀行帳戶扣款）`,
        paymentMethods: allowedPms,
        minSpend: campMinSpend,
        shortfall: Math.ceil(campMinSpend - amount),
        potentialRate: campCalcAtMin.effectiveRate,
        fixedReward: camp.fixedReward ?? null,
        rewardCurrency: camp.rewardCurrency,
        sourceTitle: camp.title,
      });
      continue;
    }

    if (camp.applicableCardIds.length === 1) {
      const targetCard = cards.find((c) => c.id === camp.applicableCardIds[0]);
      if (!targetCard) continue;
      const pm = allowedPms[0];
      const bestBaseAtMin = resolveCardRuleset(targetCard, ctx.today).rules
        .filter((r) => {
          if (r.newUserOnly) return false;
          if (r.requiresRegistration && !input.includeUnregistered) return false;
          if (!input.ignoreSchedule && !isScheduleActive(r.activeSchedule, ctx.today)) {
            return false;
          }
          if (!matchesChannel(r.channel, ctx.resolvedChannel)) return false;
          if (!r.paymentMethods.includes(pm)) return false;
          if (r.minSpend && campMinSpend < r.minSpend) return false;
          return (
            matchesScope(
              r.region,
              r.categories,
              r.merchants,
              input.region,
              ctx.targetCategories,
              ctx.targetMerchantName,
              r.excludedMerchants ?? [],
              ctx.targetParentGroup
            ) > 0
          );
        })
        .reduce(
          (maxR, r) =>
            Math.max(
              maxR,
              calcCappedReward(
                r.rate,
                null,
                r.monthlyCap,
                r.minSpend,
                campMinSpend,
                r.capRate
              ).effectiveRate
            ),
          0
        );

      const potentialRate = camp.stackable
        ? Math.round((bestBaseAtMin + campCalcAtMin.effectiveRate) * 100) / 100
        : Math.max(bestBaseAtMin, campCalcAtMin.effectiveRate);

      if (potentialRate <= currentBestRate) continue;
      const key = `camp__${camp.id}`;
      if (seen.has(key)) continue;
      seen.add(key);

      hints.push({
        id: key,
        fundingLabel: `${targetCard.bank} ${targetCard.name}`,
        paymentMethods: allowedPms,
        minSpend: campMinSpend,
        shortfall: Math.ceil(campMinSpend - amount),
        potentialRate,
        fixedReward: camp.fixedReward ?? null,
        rewardCurrency: camp.rewardCurrency,
        sourceTitle: camp.title,
      });
    } else if (campCalcAtMin.effectiveRate > 0) {
      const potentialRate = campCalcAtMin.effectiveRate;
      if (potentialRate <= currentBestRate && !camp.stackable) continue;
      const key = `camp__${camp.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      hints.push({
        id: key,
        fundingLabel: `綁定 ${allowedPms.join('／')} 搭配信用卡`,
        paymentMethods: allowedPms,
        minSpend: campMinSpend,
        shortfall: Math.ceil(campMinSpend - amount),
        potentialRate,
        fixedReward: camp.fixedReward ?? null,
        rewardCurrency: camp.rewardCurrency,
        sourceTitle: camp.title,
      });
    }
  }

  return hints
    .sort((a, b) => a.shortfall - b.shortfall || b.potentialRate - a.potentialRate)
    .slice(0, 2);
}

/**
 * Compute both active-today recommendations and schedule-restricted preview options
 * while skipping the second evaluation if no matching rules or campaigns have inactive schedules.
 */
export function recommendWithSchedulePreview(
  cards: CreditCard[],
  campaigns: Campaign[],
  campaignStates: Record<string, CampaignUserStatus>,
  input: SearchQueryInput
): SearchRecommendationsBundle {
  const ctx = resolveQueryContext(input);
  const resolvedInput: SearchQueryInput = { ...input, today: ctx.today };
  const recommendations = recommendOptions(
    cards,
    campaigns,
    campaignStates,
    resolvedInput
  );
  const currentBestRate = recommendations[0]?.effectiveRate ?? 0;
  const nearMinSpendHints = findNearMinSpendHints(
    cards,
    campaigns,
    campaignStates,
    resolvedInput,
    ctx,
    currentBestRate
  );

  const hasRelevantInactiveRule = cards.some((card) => {
    const resolvedCard = resolveCardRuleset(card, ctx.today);
    const isExcluded = resolvedCard.excludedCategories.some((ex) =>
      ctx.targetCategories.includes(ex)
    );
    return resolvedCard.rules.some((rule) => {
      if (rule.newUserOnly || !rule.activeSchedule) return false;
      if (isScheduleActive(rule.activeSchedule, ctx.today)) return false;
      if (rule.requiresRegistration && !input.includeUnregistered) return false;
      if (!matchesChannel(rule.channel, ctx.resolvedChannel)) return false;
      if (
        input.amount !== null &&
        input.amount > 0 &&
        rule.minSpend &&
        input.amount < rule.minSpend
      ) {
        return false;
      }
      if (
        !rule.paymentMethods.some((pm) =>
          isPaymentAllowed(
            pm,
            ctx.supportedPayments,
            ctx.resolvedChannel
          )
        )
      ) {
        return false;
      }
      const scopeScore = matchesScope(
        rule.region,
        rule.categories,
        rule.merchants,
        input.region,
        ctx.targetCategories,
        ctx.targetMerchantName,
        rule.excludedMerchants ?? [],
        ctx.targetParentGroup
      );
      if (scopeScore === 0) return false;
      if (isExcluded && scopeScore < 3 && rule.merchants.length === 0) {
        return false;
      }
      return true;
    });
  });

  const hasRelevantInactiveCampaign =
    !hasRelevantInactiveRule &&
    campaigns.some((camp) => {
      if (camp.newUserOnly || !camp.activeSchedule) return false;
      if (!isWithinDateRange(ctx.today, camp.spendPeriod.start, camp.spendPeriod.end)) {
        return false;
      }
      if (isScheduleActive(camp.activeSchedule, ctx.today)) return false;
      const status = campaignStates[camp.id] ?? 'pending';
      if (status === 'skipped') return false;
      if (
        camp.registration.required &&
        status !== 'registered' &&
        !input.includeUnregistered
      ) {
        return false;
      }
      if (!matchesChannel(camp.channel, ctx.resolvedChannel)) return false;
      if (
        input.amount !== null &&
        input.amount > 0 &&
        camp.minSpend &&
        input.amount < camp.minSpend
      ) {
        return false;
      }
      if (
        !camp.paymentMethods.some((pm) =>
          isPaymentAllowed(
            pm,
            ctx.supportedPayments,
            ctx.resolvedChannel
          )
        )
      ) {
        return false;
      }
      const campScope = matchesScope(
        camp.region,
        camp.categories,
        camp.merchants,
        input.region,
        ctx.targetCategories,
        ctx.targetMerchantName,
        [],
        ctx.targetParentGroup
      );
      return campScope > 0;
    });

  if (!hasRelevantInactiveRule && !hasRelevantInactiveCampaign) {
    return { recommendations, schedulePreviewOptions: [], nearMinSpendHints };
  }

  const schedulePreviewOptions = recommendSchedulePreviewOptions(
    cards,
    campaigns,
    campaignStates,
    resolvedInput
  );

  return { recommendations, schedulePreviewOptions, nearMinSpendHints };
}
