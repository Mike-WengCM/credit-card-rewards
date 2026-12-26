import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  CreditCard as CardIcon,
  Search,
  SearchX,
  SlidersHorizontal,
  Sparkles,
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
  clearMerchantHabits,
  loadMerchantHabits,
  loadRewardPreference,
  recordMerchantHit,
  removeMerchantHabit,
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
  showOnboardingBanner?: boolean;
  onDismissOnboarding?: () => void;
  onOpenCardPicker?: () => void;
  onUpdateCampaignStatus?: (id: string, status: CampaignUserStatus) => void;
  onOpenCampaign?: (campaignId?: string) => void;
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
const QUICK_AMOUNTS = [200, 500, 1000, 3000];
const REWARD_PREF_LABELS: Record<RewardPreference, string> = {
  none: '不限',
  cash: '現金優先',
  line_points: 'LINE POINTS 優先',
  openpoint: 'OPENPOINT 優先',
};

export const SearchView: React.FC<SearchViewProps> = ({
  cards,
  merchants,
  campaigns,
  campaignStates,
  today,
  backupRevision = 0,
  showOnboardingBanner = false,
  onDismissOnboarding,
  onOpenCardPicker,
  onUpdateCampaignStatus,
  onOpenCampaign,
}) => {
  const activeToday = today ?? getTaipeiToday();
  const [query, setQuery] = useState('');
  const [selectedMerchant, setSelectedMerchant] = useState<Merchant | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('一般消費');
  const [region, setRegion] = useState<string>('台灣');
  const [channel, setChannel] = useState<ChannelType>('any');
  const [amountText, setAmountText] = useState<string>('');
  const [includeUnregistered, setIncludeUnregistered] = useState<boolean>(true);
  const [showFilters, setShowFilters] = useState<boolean>(false);
  const [editingHabits, setEditingHabits] = useState<boolean>(false);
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

  const {
    recommendations,
    schedulePreviewOptions,
    nearMinSpendHints,
  } = useMemo(() => {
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
    setEditingHabits(false);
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

  const handleResetFilters = () => {
    setSelectedMerchant(null);
    setQuery('');
    setSelectedCategory('一般消費');
    setRegion('台灣');
    setChannel('any');
    setAmountText('');
    setIncludeUnregistered(true);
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
  const showUnlistedHint =
    !selectedMerchant &&
    deferredQuery.trim().length > 0 &&
    suggestions.length === 0;

  // Compact single-row filter summary text
  const summaryParts: string[] = [];
  if (!selectedMerchant) {
    summaryParts.push(selectedCategory);
  }
  summaryParts.push(region);
  if (parsedAmount !== null) {
    summaryParts.push(`NT$${parsedAmount.toLocaleString()}`);
  }
  if (channel !== 'any') {
    summaryParts.push(channel === 'physical' ? '限實體' : '限線上');
  }
  summaryParts.push(includeUnregistered ? '含未登錄' : '僅已登錄');
  if (rewardPreference !== 'none') {
    summaryParts.push(REWARD_PREF_LABELS[rewardPreference]);
  }

  return (
    <div className="space-y-3 pb-6">
      {/* Subtle Non-Blocking First-Time Onboarding Banner */}
      {showOnboardingBanner && onOpenCardPicker && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-950 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-100">
          <button
            type="button"
            onClick={onOpenCardPicker}
            className="flex min-h-[40px] flex-1 items-center gap-2 text-left font-medium hover:underline"
          >
            <CardIcon className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
            <span>首次使用？快速勾選你持有的卡片，讓推薦更精準</span>
          </button>
          {onDismissOnboarding && (
            <button
              type="button"
              onClick={onDismissOnboarding}
              aria-label="關閉選卡提示"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-emerald-800 hover:bg-emerald-100 dark:text-emerald-200 dark:hover:bg-emerald-900/60"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Search & Collapsible Filter Panel */}
      <section className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800">
        <div className="relative" ref={searchBoxRef}>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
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
            placeholder="輸入店家（如 7-11、星巴克、momo）"
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-11 text-base text-slate-900 placeholder:text-slate-500 focus:border-slate-900 focus:bg-white focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-emerald-400 dark:focus:bg-slate-800"
          />
          {query && (
            <button
              type="button"
              onClick={handleClearMerchant}
              aria-label="清除搜尋"
              className="absolute right-1 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          {/* Autocomplete Dropdown */}
          {showDropdown && (
            <div
              id="merchant-suggestions-listbox"
              role="listbox"
              className="absolute left-0 right-0 top-[52px] z-20 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-800"
            >
              {suggestions.map((m, idx) => (
                <button
                  id={`merchant-option-${idx}`}
                  role="option"
                  aria-selected={idx === activeSuggestionIdx}
                  key={m.name}
                  type="button"
                  onClick={() => handleSelectMerchant(m)}
                  className={`flex min-h-[44px] w-full items-center justify-between border-b border-slate-100 px-3.5 py-2.5 text-left text-sm last:border-b-0 dark:border-slate-700 ${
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
                      <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-0.5 text-xs font-medium text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                        {m.parentGroup}
                      </span>
                    )}
                    <span className="ml-2 text-xs text-slate-600 dark:text-slate-400">
                      {m.categories.join(' · ')}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                    {m.defaultRegion}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Unlisted merchant fallback explanation */}
        {showUnlistedHint && (
          <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
            查無「{deferredQuery.trim()}」建檔店家，目前以「{selectedCategory} · {region}」分類試算。
          </p>
        )}

        {/* Selected Merchant Auto-Applied Categories (no duplicate merchant-name pill) */}
        {selectedMerchant && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
            {selectedMerchant.parentGroup && (
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-medium text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                {selectedMerchant.parentGroup}
              </span>
            )}
            {selectedMerchant.categories
              .filter((cat) => cat !== selectedMerchant.parentGroup)
              .map((cat) => (
                <span
                  key={cat}
                  className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {cat}
                </span>
              ))}
            <span className="text-xs text-slate-600 dark:text-slate-400">
              · 已自動套用分類
            </span>
            {selectedMerchant.notes?.map((note) => (
              <p
                key={note}
                className="mt-0.5 w-full text-pretty text-xs leading-relaxed text-amber-800 dark:text-amber-300"
              >
                ※ {note}
              </p>
            ))}
          </div>
        )}

        {/* Quick Habit Merchants */}
        {!selectedMerchant && topHabitMerchants.length > 0 && (
          <div className="mt-2.5">
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
              <span>常用店家・或依分類查詢</span>
              <div className="flex items-center gap-2">
                {editingHabits && (
                  <button
                    type="button"
                    onClick={() => {
                      setMerchantHabits(clearMerchantHabits());
                      setEditingHabits(false);
                    }}
                    className="min-h-[32px] px-1 text-rose-700 hover:underline dark:text-rose-400"
                  >
                    全部清空
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditingHabits((v) => !v)}
                  className="min-h-[32px] px-1 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                >
                  {editingHabits ? '完成' : '管理'}
                </button>
              </div>
            </div>
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
              {topHabitMerchants.map((m) => (
                <div key={m.name} className="inline-flex shrink-0 items-center">
                  <button
                    type="button"
                    onClick={() => handleSelectMerchant(m)}
                    className={`min-h-[36px] border border-sky-200 bg-sky-50 px-3 text-xs font-medium text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-sky-900/60 ${
                      editingHabits ? 'rounded-l-full border-r-0' : 'rounded-full'
                    }`}
                  >
                    {m.name}
                  </button>
                  {editingHabits && (
                    <button
                      type="button"
                      aria-label={`移除常用店家 ${m.name}`}
                      onClick={() =>
                        setMerchantHabits(removeMerchantHabit(m.name))
                      }
                      className="min-h-[36px] rounded-r-full border border-l-0 border-sky-200 bg-sky-100 px-2.5 text-xs text-sky-900 hover:bg-rose-100 hover:text-rose-800 dark:border-sky-800 dark:bg-sky-900/70 dark:text-sky-100 dark:hover:bg-rose-950 dark:hover:text-rose-200"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Single-Row Collapsed Filter Summary Bar */}
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          aria-expanded={showFilters}
          className="mt-2.5 flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl bg-slate-100 px-3 py-2 text-left text-xs transition hover:bg-slate-200/70 dark:bg-slate-800 dark:hover:bg-slate-700/80"
        >
          <span className="truncate font-medium text-slate-800 dark:text-slate-100">
            {summaryParts.join(' · ')}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-slate-700 dark:text-emerald-300">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{showFilters ? '收合條件' : '調整條件'}</span>
            {showFilters ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </span>
        </button>

        {/* Expandable Filter Controls */}
        {showFilters && (
          <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
            {/* Quick Category Chips */}
            {!selectedMerchant && (
              <div>
                <div className="mb-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                  消費分類（選擇店家後會自動帶入）
                </div>
                <div
                  role="group"
                  aria-label="消費分類快選"
                  className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5"
                >
                  {QUICK_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={selectedCategory === cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`min-h-[36px] shrink-0 rounded-full px-3.5 text-xs font-medium transition ${
                        selectedCategory === cat
                          ? 'bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Region + Amount */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <span
                  id="region-group-label"
                  className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  消費地區
                </span>
                <div
                  role="group"
                  aria-labelledby="region-group-label"
                  className="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
                >
                  {REGIONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={region === r}
                      onClick={() => setRegion(r)}
                      className={`min-h-[36px] flex-1 rounded-lg py-1 text-xs font-medium transition ${
                        region === r
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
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
                  className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  消費金額（選填）
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-500 dark:text-slate-400">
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
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-11 pr-11 text-base text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-emerald-400"
                  />
                  {amountText && (
                    <button
                      type="button"
                      onClick={() => setAmountText('')}
                      aria-label="清除金額"
                      className="absolute right-1 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Quick Amount Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-600 dark:text-slate-400">金額快選</span>
              {QUICK_AMOUNTS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  aria-pressed={amountText === String(amt)}
                  onClick={() =>
                    setAmountText((prev) =>
                      prev === String(amt) ? '' : String(amt)
                    )
                  }
                  className={`min-h-[36px] rounded-lg px-2.5 text-xs font-medium transition ${
                    amountText === String(amt)
                      ? 'bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {amt.toLocaleString()}
                </button>
              ))}
            </div>

            {/* Channel */}
            <div className="flex items-center gap-2">
              <span
                id="channel-group-label"
                className="shrink-0 text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                消費通路
              </span>
              <div
                role="group"
                aria-labelledby="channel-group-label"
                className="flex flex-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
              >
                {CHANNELS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    aria-pressed={channel === c.value}
                    onClick={() => setChannel(c.value)}
                    className={`min-h-[36px] flex-1 rounded-lg py-1 text-xs font-medium transition ${
                      channel === c.value
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Unregistered toggle & Tie-break preference */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200">
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={includeUnregistered}
                  onChange={(e) => setIncludeUnregistered(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-emerald-500 dark:border-slate-600 dark:bg-slate-800"
                />
                <span>包含未登錄／未領券活動</span>
              </label>

              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="reward-pref-select"
                  className="text-xs text-slate-600 dark:text-slate-400"
                >
                  同率優先：
                </label>
                <select
                  id="reward-pref-select"
                  value={rewardPreference}
                  onChange={(e) =>
                    handleChangeRewardPref(e.target.value as RewardPreference)
                  }
                  className="min-h-[40px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-base text-slate-800 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="none">不限</option>
                  <option value="cash">現金回饋</option>
                  <option value="line_points">LINE POINTS</option>
                  <option value="openpoint">OPENPOINT</option>
                </select>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* #1 Top Pick */}
      {topPick ? (
        <TopPickCard
          topPick={topPick}
          today={activeToday}
          onUpdateCampaignStatus={onUpdateCampaignStatus}
          onOpenCampaign={onOpenCampaign}
        />
      ) : accountPaymentRecommendations.length === 0 &&
        schedulePreviewOptions.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl bg-white px-5 py-8 text-center ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
          <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <SearchX className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            找不到符合條件的推薦組合
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            可試著調整地區、分類，或點擊上方「張卡」確認是否有隱藏卡片。
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="mt-4 min-h-[44px] rounded-xl bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            重設篩選條件
          </button>
        </div>
      ) : (
        <div className="rounded-2xl bg-white p-4 text-center text-xs text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-800">
          此條件無適用信用卡回饋，請參考下方行動支付帳戶或特定日優惠。
        </div>
      )}

      {/* Near-Threshold MinSpend Hints */}
      {nearMinSpendHints.length > 0 && (
        <section className="rounded-xl border border-sky-200/80 bg-sky-50/80 p-3 text-xs text-sky-950 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-100">
          <div className="mb-1.5 flex items-center gap-1 font-semibold">
            <Sparkles className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300" />
            <span>差額解鎖更高回饋</span>
          </div>
          <div className="space-y-2">
            {nearMinSpendHints.map((hint) => (
              <div
                key={hint.id}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span className="min-w-0 flex-1 leading-relaxed">
                  再消費 <strong>NT${hint.shortfall.toLocaleString()}</strong>（滿 NT$
                  {hint.minSpend.toLocaleString()}），改用「{hint.fundingLabel} ·{' '}
                  {hint.paymentMethods[0]}」可享{' '}
                  <strong className="text-emerald-800 dark:text-emerald-300">
                    {hint.potentialRate > 0
                      ? `${hint.potentialRate}%`
                      : `贈 NT$${hint.fixedReward}`}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setAmountText(String(hint.minSpend))}
                  className="min-h-[36px] shrink-0 rounded-lg bg-sky-700 px-3 text-xs font-semibold text-white hover:bg-sky-800 dark:bg-sky-500 dark:text-slate-950"
                >
                  試算 NT${hint.minSpend.toLocaleString()}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Schedule-Restricted Preview (Not active today) */}
      {schedulePreviewOptions.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center gap-1.5 px-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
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
              onUpdateCampaignStatus={onUpdateCampaignStatus}
              onOpenCampaign={onOpenCampaign}
            />
          ))}
        </section>
      )}

      {/* Highlighted Alternatives */}
      {highlightedAlternatives.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-xs font-semibold text-slate-600 dark:text-slate-400">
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
              onUpdateCampaignStatus={onUpdateCampaignStatus}
              onOpenCampaign={onOpenCampaign}
            />
          ))}
        </section>
      )}

      {/* Standalone Wallet / Bank-Account Mobile Payment Promos */}
      {accountPaymentRecommendations.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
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
              onUpdateCampaignStatus={onUpdateCampaignStatus}
              onOpenCampaign={onOpenCampaign}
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
            aria-expanded={showBaseFallback}
            className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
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
                onUpdateCampaignStatus={onUpdateCampaignStatus}
                onOpenCampaign={onOpenCampaign}
              />
            ))}
        </section>
      )}
    </div>
  );
};
