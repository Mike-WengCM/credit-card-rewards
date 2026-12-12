import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard as CardIcon,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import {
  BrandGroup,
  Campaign,
  CampaignUserStatus,
  ChannelType,
  CreditCard,
  Merchant,
  MerchantHabit,
  RewardPreference,
} from '../types';
import brandGroupsData from '../../data/brandGroups.json';
import {
  buildSearchableMerchants,
  matchMerchants,
  recommendOptions,
  recommendSchedulePreviewOptions,
  RecommendationItem,
} from '../engine/searchEngine';
import {
  loadMerchantHabits,
  loadRewardPreference,
  recordMerchantHit,
  saveRewardPreference,
} from '../utils/storage';

interface SearchViewProps {
  cards: CreditCard[];
  merchants: Merchant[];
  campaigns: Campaign[];
  campaignStates: Record<string, CampaignUserStatus>;
}

const REGIONS = ['台灣', '日本', '韓國', '海外'];
const CHANNELS: { value: ChannelType; label: string }[] = [
  { value: 'any', label: '不限' },
  { value: 'physical', label: '實體' },
  { value: 'online', label: '線上' },
];
const QUICK_CATEGORIES = [
  '一般消費',
  '超商',
  '餐飲',
  '網購',
  '藥妝',
  '咖啡',
  '交通',
  '旅遊',
  '電動車充電',
];

export const SearchView: React.FC<SearchViewProps> = ({
  cards,
  merchants,
  campaigns,
  campaignStates,
}) => {
  const [query, setQuery] = useState('');
  const [selectedMerchant, setSelectedMerchant] = useState<Merchant | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('一般消費');
  const [region, setRegion] = useState<string>('台灣');
  const [channel, setChannel] = useState<ChannelType>('any');
  const [amountText, setAmountText] = useState<string>('');
  const [includeUnregistered, setIncludeUnregistered] = useState<boolean>(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showBaseFallback, setShowBaseFallback] = useState<boolean>(false);
  const [merchantHabits, setMerchantHabits] = useState<
    Record<string, MerchantHabit>
  >(() => loadMerchantHabits());
  const [rewardPreference, setRewardPreference] = useState<RewardPreference>(() =>
    loadRewardPreference()
  );

  const searchableMerchants = useMemo(
    () =>
      buildSearchableMerchants(
        merchants,
        cards,
        campaigns,
        brandGroupsData as BrandGroup[]
      ),
    [merchants, cards, campaigns]
  );

  const topHabitMerchants = useMemo(() => {
    const merchantMap = new Map(searchableMerchants.map((m) => [m.name, m]));
    return Object.entries(merchantHabits)
      .sort((a, b) => b[1].count - a[1].count)
      .map(([name]) => merchantMap.get(name))
      .filter((m): m is Merchant => Boolean(m))
      .slice(0, 5);
  }, [merchantHabits, searchableMerchants]);

  const suggestions = useMemo(() => {
    if (selectedMerchant || !query.trim()) return [];
    return matchMerchants(query, searchableMerchants).slice(0, 8);
  }, [query, searchableMerchants, selectedMerchant]);

  const parsedAmount = useMemo(() => {
    const n = Number(amountText);
    return amountText.trim() !== '' && !Number.isNaN(n) && n > 0 ? n : null;
  }, [amountText]);

  const recommendations = useMemo(() => {
    const categories = selectedMerchant
      ? selectedMerchant.categories
      : [selectedCategory];
    return recommendOptions(cards, campaigns, campaignStates, {
      merchant: selectedMerchant,
      categories,
      region,
      channel,
      amount: parsedAmount,
      includeUnregistered,
      rewardPreference,
    });
  }, [
    cards,
    campaigns,
    campaignStates,
    selectedMerchant,
    selectedCategory,
    region,
    channel,
    parsedAmount,
    includeUnregistered,
    rewardPreference,
  ]);

  const schedulePreviewOptions = useMemo(() => {
    const categories = selectedMerchant
      ? selectedMerchant.categories
      : [selectedCategory];
    return recommendSchedulePreviewOptions(cards, campaigns, campaignStates, {
      merchant: selectedMerchant,
      categories,
      region,
      channel,
      amount: parsedAmount,
      includeUnregistered,
      rewardPreference,
    });
  }, [
    cards,
    campaigns,
    campaignStates,
    selectedMerchant,
    selectedCategory,
    region,
    channel,
    parsedAmount,
    includeUnregistered,
    rewardPreference,
  ]);

  const handleSelectMerchant = (m: Merchant) => {
    setSelectedMerchant(m);
    setQuery(m.name);
    setRegion(m.defaultRegion);
    setChannel(m.channel ?? 'any');
    setMerchantHabits(recordMerchantHit(m.name));
  };

  const handleChangeRewardPref = (pref: RewardPreference) => {
    setRewardPreference(pref);
    saveRewardPreference(pref);
  };

  const handleClearMerchant = () => {
    setSelectedMerchant(null);
    setQuery('');
    setChannel('any');
  };

  const creditCardRecommendations = useMemo(
    () => recommendations.filter((item) => item.card !== null),
    [recommendations]
  );
  const accountPaymentRecommendations = useMemo(
    () => recommendations.filter((item) => item.card === null),
    [recommendations]
  );

  const topPick = creditCardRecommendations[0] ?? null;
  const allRunnerUps = creditCardRecommendations.slice(1);
  // Highlighted alternatives: higher than 1% (or top 3 if everything is <= 1%)
  const highlightedAlternatives = allRunnerUps.filter(
    (item, idx) => item.effectiveRate > 1.0 || idx < 2
  );
  const baseFallbackAlternatives = allRunnerUps.filter(
    (item, idx) => item.effectiveRate <= 1.0 && idx >= 2
  );

  return (
    <div className="space-y-4 pb-6">
      {/* Search & Filter Panel */}
      <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (selectedMerchant) setSelectedMerchant(null);
            }}
            placeholder="輸入店家名稱（如 7-11、星巴克、momo、唐吉訶德）"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-500 dark:focus:bg-slate-800"
          />
          {query && (
            <button
              type="button"
              onClick={handleClearMerchant}
              aria-label="清除搜尋"
              className="absolute right-2.5 top-2.5 rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          {/* Autocomplete Dropdown */}
          {suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-12 z-20 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-800">
              {suggestions.map((m) => (
                <button
                  key={m.name}
                  type="button"
                  onClick={() => handleSelectMerchant(m)}
                  className="flex w-full items-center justify-between border-b border-slate-100 px-3.5 py-2.5 text-left text-sm last:border-b-0 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-700/60"
                >
                  <div>
                    <span className="font-medium text-slate-900 dark:text-white">
                      {m.name}
                    </span>
                    {m.parentGroup && (
                      <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                        {m.parentGroup}
                      </span>
                    )}
                    <span className="ml-2 text-xs text-slate-400">
                      {m.categories.join(' · ')}
                    </span>
                  </div>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                    {m.defaultRegion}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Selected Merchant Badge */}
        {selectedMerchant && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 font-medium text-white dark:bg-sky-600">
              <Tag className="h-3 w-3" />
              {selectedMerchant.name}
            </span>
            {selectedMerchant.parentGroup && (
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                {selectedMerchant.parentGroup}
              </span>
            )}
            {selectedMerchant.categories.map((cat) => (
              <span
                key={cat}
                className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              >
                {cat}
              </span>
            ))}
            {selectedMerchant.notes?.map((note) => (
              <p key={note} className="mt-1 w-full text-xs text-amber-700 dark:text-amber-400">
                ※ {note}
              </p>
            ))}
          </div>
        )}

        {/* Quick Habit Merchants (learned from usage) */}
        {!selectedMerchant && topHabitMerchants.length > 0 && (
          <div className="mt-2.5">
            <div className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              常用店家（一鍵查詢）
            </div>
            <div className="flex flex-wrap gap-1.5">
              {topHabitMerchants.map((m) => (
                <button
                  key={m.name}
                  type="button"
                  onClick={() => handleSelectMerchant(m)}
                  className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-900/60"
                >
                  {m.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Quick Category Chips when no merchant selected */}
        {!selectedMerchant && (
          <div className="mt-3">
            <div className="mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              未指定店家・快選消費分類
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    selectedCategory === cat
                      ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Region + Amount + Toggle */}
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
              消費地區
            </label>
            <div className="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {REGIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRegion(r)}
                  className={`flex-1 rounded-lg py-1 text-xs font-medium transition ${
                    region === r
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
              消費金額（選填）
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-2 text-xs text-slate-400">
                NT$
              </span>
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                placeholder="試算上限"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-10 pr-3 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-sky-500"
              />
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex items-center gap-2">
          <span className="shrink-0 text-xs font-medium text-slate-500 dark:text-slate-400">
            消費通路
          </span>
          <div className="flex flex-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {CHANNELS.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => setChannel(c.value)}
                className={`flex-1 rounded-lg py-1 text-xs font-medium transition ${
                  channel === c.value
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={includeUnregistered}
              onChange={(e) => setIncludeUnregistered(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 dark:border-slate-600 dark:bg-slate-800"
            />
            <span>包含未登錄／未領券活動</span>
          </label>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-400">同率優先：</span>
            <select
              value={rewardPreference}
              onChange={(e) =>
                handleChangeRewardPref(e.target.value as RewardPreference)
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="none">不限</option>
              <option value="cash">現金回饋</option>
              <option value="line_points">LINE POINTS</option>
              <option value="openpoint">OPENPOINT</option>
            </select>
          </div>
        </div>
      </section>

      {/* #1 Top Pick */}
      {topPick ? (
        <section className="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-4 text-white shadow-md dark:from-slate-800 dark:via-slate-900 dark:to-slate-950 dark:ring-1 dark:ring-slate-700">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              結帳首選推薦
            </span>
            <span className="text-xs text-slate-300">{topPick.rewardCurrency}</span>
          </div>

          <div className="mt-3 flex items-end justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-lg font-bold leading-snug">
                {topPick.fundingLabel}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                {topPick.paymentMethods.map((pm) => (
                  <span
                    key={pm}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-0.5 text-xs font-medium text-slate-100"
                  >
                    <CardIcon className="h-3 w-3" />
                    {pm}
                  </span>
                ))}
              </div>
            </div>

            <div className="shrink-0 text-right">
              <div className="text-3xl font-extrabold tracking-tight text-emerald-400">
                {topPick.effectiveRate}%
              </div>
              {topPick.totalRewardAmount !== null && (
                <div className="text-xs text-emerald-200">
                  預估回饋 {topPick.totalRewardAmount}
                </div>
              )}
            </div>
          </div>

          {/* Breakdown */}
          <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
            {topPick.card && (
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-slate-200">
                原卡 {topPick.baseRate}%
              </span>
            )}
            {topPick.appliedCampaigns.map((ac) => (
              <span
                key={ac.campaign.id}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                  ac.needsActivation
                    ? 'bg-amber-400/20 text-amber-200'
                    : 'bg-emerald-400/20 text-emerald-200'
                }`}
              >
                {ac.needsActivation ? (
                  <AlertCircle className="h-3 w-3" />
                ) : (
                  <CheckCircle2 className="h-3 w-3" />
                )}
                {ac.campaign.title.slice(0, 18)}
                {ac.campaign.title.length > 18 ? '…' : ''} (+{ac.addedRate}%)
              </span>
            ))}
            {topPick.spendCapHints.map((hint) => (
              <span
                key={hint}
                className="rounded-md bg-sky-400/20 px-2 py-0.5 text-sky-200"
              >
                {hint}
              </span>
            ))}
            {topPick.whitelistMerchants.length > 0 && (
              <span className="rounded-md bg-indigo-400/25 px-2 py-0.5 text-indigo-200">
                限指定白名單（{topPick.whitelistMerchants.length} 家）
              </span>
            )}
          </div>

          {topPick.whitelistMerchants.length > 0 && (
            <div className="mt-2.5 rounded-xl bg-indigo-500/20 px-3 py-2 text-xs text-indigo-100">
              <span className="font-semibold">適用白名單：</span>
              {topPick.whitelistMerchants.slice(0, 12).join('、')}
              {topPick.whitelistMerchants.length > 12
                ? ` 等共 ${topPick.whitelistMerchants.length} 家`
                : ''}
            </div>
          )}

          {topPick.hasPendingActivation && (
            <div className="mt-2.5 rounded-xl bg-amber-500/20 px-3 py-2 text-xs text-amber-200">
              提醒：此組合含「尚未登錄／未領券」活動，請至「活動登錄」分頁確認並完成登錄。
            </div>
          )}

          {topPick.notes.length > 0 && (
            <ul className="mt-3 space-y-1 border-t border-white/10 pt-2.5 text-xs text-slate-300">
              {topPick.notes.map((n) => (
                <li key={n}>• {n}</li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <div className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-800">
          找不到符合條件的推薦組合，請調整地區或分類試試。
        </div>
      )}

      {/* Schedule-Restricted Preview (Not active today) */}
      {schedulePreviewOptions.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center gap-1.5 px-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
            <Calendar className="h-3.5 w-3.5" />
            <span>
              特定日限定優惠（今日不適用 · {schedulePreviewOptions.length} 項）
            </span>
          </div>
          {schedulePreviewOptions.map((item, idx) => (
            <RunnerUpCard
              key={`schedule_${item.id}`}
              rank={idx + 1}
              item={item}
              expanded={expandedId === `schedule_${item.id}`}
              onToggle={() =>
                setExpandedId(
                  expandedId === `schedule_${item.id}`
                    ? null
                    : `schedule_${item.id}`
                )
              }
            />
          ))}
        </section>
      )}

      {/* Highlighted Alternatives */}
      {highlightedAlternatives.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            其他信用卡加碼／替代方案（{highlightedAlternatives.length} 項）
          </h2>
          {highlightedAlternatives.map((item, idx) => (
            <RunnerUpCard
              key={item.id}
              rank={idx + 2}
              item={item}
              expanded={expandedId === item.id}
              onToggle={() =>
                setExpandedId(expandedId === item.id ? null : item.id)
              }
            />
          ))}
        </section>
      )}

      {/* Standalone Wallet / Bank-Account Mobile Payment Promos */}
      {accountPaymentRecommendations.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            行動支付錢包／銀行帳戶扣款加碼（免刷信用卡 · {accountPaymentRecommendations.length} 項）
          </h2>
          {accountPaymentRecommendations.map((item, idx) => (
            <RunnerUpCard
              key={item.id}
              rank={idx + 1}
              item={item}
              expanded={expandedId === item.id}
              onToggle={() =>
                setExpandedId(expandedId === item.id ? null : item.id)
              }
            />
          ))}
        </section>
      )}

      {/* Collapsible General Base Cards */}
      {baseFallbackAlternatives.length > 0 && (
        <section className="space-y-2">
          <button
            type="button"
            onClick={() => setShowBaseFallback((v) => !v)}
            className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <span>
              {showBaseFallback ? '收合' : '展開'}其餘一般基礎回饋卡片（
              {baseFallbackAlternatives.length} 張）
            </span>
            {showBaseFallback ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>

          {showBaseFallback &&
            baseFallbackAlternatives.map((item, idx) => (
              <RunnerUpCard
                key={item.id}
                rank={highlightedAlternatives.length + idx + 2}
                item={item}
                expanded={expandedId === item.id}
                onToggle={() =>
                  setExpandedId(expandedId === item.id ? null : item.id)
                }
              />
            ))}
        </section>
      )}
    </div>
  );
};

const RunnerUpCard: React.FC<{
  rank: number;
  item: RecommendationItem;
  expanded: boolean;
  onToggle: () => void;
}> = ({ rank, item, expanded, onToggle }) => {
  const maxShowMethods = 3;
  const shownMethods = item.paymentMethods.slice(0, maxShowMethods);
  const extraCount = item.paymentMethods.length - maxShowMethods;

  const isScheduleInactive = item.inactiveScheduleLabels.length > 0;

  return (
    <div
      className={`rounded-xl bg-white p-3.5 shadow-sm ring-1 dark:bg-slate-900 ${
        isScheduleInactive
          ? 'ring-amber-300/90 dark:ring-amber-700/70'
          : 'ring-slate-200/80 dark:ring-slate-800'
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between text-left"
      >
        <div className="min-w-0 flex-1 pr-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {rank}
            </span>
            <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
              {item.fundingLabel}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pl-7 text-xs text-slate-500 dark:text-slate-400">
            {shownMethods.map((pm) => (
              <span
                key={pm}
                className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                {pm}
              </span>
            ))}
            {extraCount > 0 && (
              <span className="text-[11px] text-slate-400">
                +{extraCount} 種支付
              </span>
            )}
            <span>· {item.rewardCurrency}</span>
            {item.inactiveScheduleLabels.map((label) => (
              <span
                key={label}
                className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800 dark:bg-amber-900/50 dark:text-amber-300"
              >
                今日不適用・{label}
              </span>
            ))}
            {item.hasPendingActivation && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                需登錄/領券
              </span>
            )}
            {item.spendCapHints.map((hint) => (
              <span
                key={hint}
                className="rounded bg-sky-50 px-1.5 py-0.5 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
              >
                {hint}
              </span>
            ))}
            {item.whitelistMerchants.length > 0 && (
              <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                限指定白名單（{item.whitelistMerchants.length} 家）
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="text-right">
            <div className="text-lg font-bold text-slate-900 dark:text-white">
              {item.effectiveRate}%
            </div>
            {item.totalRewardAmount !== null && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                約 {item.totalRewardAmount}
              </div>
            )}
          </div>
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="mt-2.5 space-y-1 border-t border-slate-100 pt-2.5 pl-7 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
          {item.paymentMethods.length > maxShowMethods && (
            <div className="text-slate-500 dark:text-slate-400">
              適用支付：{item.paymentMethods.join('、')}
            </div>
          )}
          {item.whitelistMerchants.length > 0 && (
            <div className="text-indigo-700 dark:text-indigo-300">
              適用白名單：{item.whitelistMerchants.join('、')}
            </div>
          )}
          {item.appliedCampaigns.map((ac) => (
            <div key={ac.campaign.id} className="text-emerald-700 dark:text-emerald-400">
              + 活動：{ac.campaign.title}（+{ac.addedRate}%）
            </div>
          ))}
          {item.notes.map((n) => (
            <div key={n}>• {n}</div>
          ))}
        </div>
      )}
    </div>
  );
};
