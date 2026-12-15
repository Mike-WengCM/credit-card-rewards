import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Search,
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
  buildMerchantSearchIndex,
  buildSearchableMerchants,
  matchIndexedMerchants,
  recommendWithSchedulePreview,
} from '../engine/searchEngine';
import { getTaipeiToday } from '../utils/date';
import {
  loadMerchantHabits,
  loadRewardPreference,
  recordMerchantHit,
  saveRewardPreference,
} from '../utils/storage';
import { TopPickCard } from './search/TopPickCard';
import { RunnerUpCard } from './search/RunnerUpCard';

interface SearchViewProps {
  cards: CreditCard[];
  merchants: Merchant[];
  campaigns: Campaign[];
  campaignStates: Record<string, CampaignUserStatus>;
  today?: string;
  backupRevision?: number;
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
  today,
  backupRevision = 0,
}) => {
  const activeToday = today ?? getTaipeiToday();
  const [query, setQuery] = useState('');
  const [selectedMerchant, setSelectedMerchant] = useState<Merchant | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('一般消費');
  const [region, setRegion] = useState<string>('台灣');
  const [channel, setChannel] = useState<ChannelType>('any');
  const [amountText, setAmountText] = useState<string>('');
  const [includeUnregistered, setIncludeUnregistered] = useState<boolean>(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showBaseFallback, setShowBaseFallback] = useState<boolean>(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState<boolean>(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState<number>(-1);
  const [merchantHabits, setMerchantHabits] = useState<
    Record<string, MerchantHabit>
  >(() => loadMerchantHabits());
  const [rewardPreference, setRewardPreference] = useState<RewardPreference>(() =>
    loadRewardPreference()
  );

  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (backupRevision > 0) {
      setMerchantHabits(loadMerchantHabits());
      setRewardPreference(loadRewardPreference());
    }
  }, [backupRevision]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setIsDropdownOpen(false);
        setActiveSuggestionIdx(-1);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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

  const merchantMap = useMemo(
    () => new Map(searchableMerchants.map((m) => [m.name, m])),
    [searchableMerchants]
  );

  const merchantSearchIndex = useMemo(
    () => buildMerchantSearchIndex(searchableMerchants),
    [searchableMerchants]
  );

  const topHabitMerchants = useMemo(() => {
    return Object.entries(merchantHabits)
      .sort((a, b) => b[1].count - a[1].count)
      .map(([name]) => merchantMap.get(name))
      .filter((m): m is Merchant => Boolean(m))
      .slice(0, 5);
  }, [merchantHabits, merchantMap]);

  const deferredQuery = useDeferredValue(query);
  const suggestions = useMemo(() => {
    if (selectedMerchant || !deferredQuery.trim()) return [];
    return matchIndexedMerchants(deferredQuery, merchantSearchIndex).slice(0, 8);
  }, [deferredQuery, merchantSearchIndex, selectedMerchant]);

  useEffect(() => {
    setActiveSuggestionIdx(-1);
  }, [suggestions]);

  const parsedAmount = useMemo(() => {
    const n = Number(amountText);
    return amountText.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null;
  }, [amountText]);
  const deferredAmount = useDeferredValue(parsedAmount);

  const { recommendations, schedulePreviewOptions } = useMemo(() => {
    const categories = selectedMerchant
      ? selectedMerchant.categories
      : [selectedCategory];
    return recommendWithSchedulePreview(cards, campaigns, campaignStates, {
      merchant: selectedMerchant,
      categories,
      region,
      channel,
      amount: deferredAmount,
      includeUnregistered,
      rewardPreference,
      today: activeToday,
    });
  }, [
    cards,
    campaigns,
    campaignStates,
    selectedMerchant,
    selectedCategory,
    region,
    channel,
    deferredAmount,
    includeUnregistered,
    rewardPreference,
    activeToday,
  ]);

  const handleSelectMerchant = (m: Merchant) => {
    setSelectedMerchant(m);
    setQuery(m.name);
    setRegion(m.defaultRegion);
    setChannel(m.channel ?? 'any');
    setIsDropdownOpen(false);
    setActiveSuggestionIdx(-1);
    setMerchantHabits(recordMerchantHit(m.name));
  };

  const handleChangeRewardPref = (pref: RewardPreference) => {
    setRewardPreference(pref);
    saveRewardPreference(pref);
  };

  const handleClearMerchant = () => {
    setSelectedMerchant(null);
    setQuery('');
    setRegion('台灣');
    setChannel('any');
    setIsDropdownOpen(false);
    setActiveSuggestionIdx(-1);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (suggestions.length === 0 || !isDropdownOpen) {
      if (e.key === 'Escape' && query) {
        handleClearMerchant();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveSuggestionIdx((prev) =>
        prev < suggestions.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveSuggestionIdx((prev) =>
        prev > 0 ? prev - 1 : suggestions.length - 1
      );
    } else if (e.key === 'Enter') {
      if (activeSuggestionIdx >= 0 && suggestions[activeSuggestionIdx]) {
        e.preventDefault();
        handleSelectMerchant(suggestions[activeSuggestionIdx]);
      } else if (suggestions.length === 1) {
        e.preventDefault();
        handleSelectMerchant(suggestions[0]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsDropdownOpen(false);
      setActiveSuggestionIdx(-1);
    }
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
  const highlightedAlternatives = allRunnerUps.filter(
    (item, idx) => item.effectiveRate > 1.0 || idx < 2
  );
  const baseFallbackAlternatives = allRunnerUps.filter(
    (item, idx) => item.effectiveRate <= 1.0 && idx >= 2
  );

  const showDropdown = isDropdownOpen && suggestions.length > 0;

  return (
    <div className="space-y-4 pb-6">
      {/* Search & Filter Panel */}
      <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800">
        <div className="relative" ref={searchBoxRef}>
          <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-slate-400" />
          <input
            type="text"
            role="combobox"
            aria-label="搜尋店家名稱"
            aria-expanded={showDropdown}
            aria-controls="merchant-suggestions-listbox"
            aria-activedescendant={
              activeSuggestionIdx >= 0
                ? `merchant-option-${activeSuggestionIdx}`
                : undefined
            }
            value={query}
            onFocus={() => setIsDropdownOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsDropdownOpen(true);
              if (selectedMerchant) {
                setSelectedMerchant(null);
                setRegion('台灣');
                setChannel('any');
              }
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder="輸入店家名稱（如 7-11、星巴克、momo、唐吉訶德）"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-9 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-500 dark:focus:bg-slate-800"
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
          {showDropdown && (
            <div
              id="merchant-suggestions-listbox"
              role="listbox"
              className="absolute left-0 right-0 top-12 z-20 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-800"
            >
              {suggestions.map((m, idx) => (
                <button
                  id={`merchant-option-${idx}`}
                  role="option"
                  aria-selected={idx === activeSuggestionIdx}
                  key={m.name}
                  type="button"
                  onClick={() => handleSelectMerchant(m)}
                  className={`flex w-full items-center justify-between border-b border-slate-100 px-3.5 py-2.5 text-left text-sm last:border-b-0 dark:border-slate-700 ${
                    idx === activeSuggestionIdx
                      ? 'bg-slate-100 dark:bg-slate-700'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-700/60'
                  }`}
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
            <label
              htmlFor="search-amount-input"
              className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              消費金額（選填）
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-2 text-xs text-slate-400">
                NT$
              </span>
              <input
                id="search-amount-input"
                type="number"
                min={0}
                inputMode="numeric"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                placeholder="試算上限"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-10 pr-3 text-base text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-sky-500"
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
            <label htmlFor="reward-pref-select" className="text-[11px] text-slate-400">
              同率優先：
            </label>
            <select
              id="reward-pref-select"
              value={rewardPreference}
              onChange={(e) =>
                handleChangeRewardPref(e.target.value as RewardPreference)
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-base text-slate-700 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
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
        <TopPickCard topPick={topPick} today={activeToday} />
      ) : accountPaymentRecommendations.length === 0 &&
        schedulePreviewOptions.length === 0 ? (
        <div className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-800">
          找不到符合條件的推薦組合，請調整地區或分類試試。
        </div>
      ) : (
        <div className="rounded-2xl bg-white p-4 text-center text-xs text-slate-500 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-800">
          此條件無適用信用卡回饋，請參考下方行動支付帳戶或特定日優惠。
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
              today={activeToday}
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
              today={activeToday}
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
              today={activeToday}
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
                today={activeToday}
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
