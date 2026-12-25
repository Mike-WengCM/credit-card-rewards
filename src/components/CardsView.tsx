import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  Search,
  X,
} from 'lucide-react';
import { CreditCard } from '../types';
import { getCardAllRules, resolveCardRuleset } from '../utils/date';
import { sanitizeHttpUrl } from '../utils/storage';

interface CardsViewProps {
  cards: CreditCard[];
  disabledCardIds?: string[];
  today: string;
  onToggleCardDisabled?: (cardId: string) => void;
}

const BANK_ACCENT: Record<string, string> = {
  中國信託: 'border-l-4 border-l-teal-500',
  台北富邦: 'border-l-4 border-l-sky-500',
  聯邦銀行: 'border-l-4 border-l-indigo-500',
};

export const CardsView: React.FC<CardsViewProps> = ({
  cards,
  disabledCardIds = [],
  today,
  onToggleCardDisabled,
}) => {
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>(() =>
    cards[0]?.id ? { [cards[0].id]: true } : {}
  );
  const [openWhitelists, setOpenWhitelists] = useState<Record<string, boolean>>({});
  const [selectedPeriodMap, setSelectedPeriodMap] = useState<Record<string, number>>({});
  const [searchQuery, setSearchQuery] = useState('');

  const disabledSet = useMemo(
    () => new Set(disabledCardIds),
    [disabledCardIds]
  );

  const toggleWhitelist = (key: string) => {
    setOpenWhitelists((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleCard = (id: string) => {
    setExpandedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter((card) => {
      const text = [
        card.bank,
        card.name,
        card.network,
        card.tier,
        card.rewardCurrency,
        ...(card.rulesets?.flatMap((rs) => [
          rs.label ?? '',
          rs.validFrom,
          rs.validUntil,
        ]) ?? []),
        ...getCardAllRules(card).flatMap((r) => [
          r.name,
          ...r.categories,
          ...r.merchants,
          ...r.paymentMethods,
        ]),
      ]
        .join(' ')
        .toLowerCase();
      return text.includes(q);
    });
  }, [cards, searchQuery]);

  const bankGroups = useMemo(() => {
    const map = new Map<string, CreditCard[]>();
    for (const card of filteredCards) {
      const list = map.get(card.bank);
      if (list) {
        list.push(card);
      } else {
        map.set(card.bank, [card]);
      }
    }
    return Array.from(map.entries());
  }, [filteredCards]);

  const allExpanded =
    filteredCards.length > 0 && filteredCards.every((c) => expandedMap[c.id]);

  const handleToggleExpandAll = () => {
    const nextState = !allExpanded;
    const next: Record<string, boolean> = { ...expandedMap };
    for (const c of filteredCards) {
      next[c.id] = nextState;
    }
    setExpandedMap(next);
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Search + Expand All */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            aria-label="搜尋卡片或通路"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜尋銀行、卡名、通路或白名單店家..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-8 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="清除卡片搜尋"
              className="absolute right-2 top-2 rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={handleToggleExpandAll}
          className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {allExpanded ? '全部收合' : '全部展開'}
        </button>
      </div>

      {bankGroups.length === 0 ? (
        <div className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-800">
          找不到符合「{searchQuery}」的信用卡或通路規則。
        </div>
      ) : (
        bankGroups.map(([bank, bankCards]) => (
          <section key={bank} className="space-y-2.5">
            <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {bank}（{bankCards.length} 張）
            </h2>

            {bankCards.map((card) => {
              const isOpen = Boolean(expandedMap[card.id]);
              const resolved = resolveCardRuleset(card, today);
              const isExpired = resolved.isExpired;
              const isDisabled = disabledSet.has(card.id);
              const hasMultiplePeriods = resolved.allRulesets.length > 1;
              const rawSelectedIdx = selectedPeriodMap[card.id];
              const selectedIdx =
                hasMultiplePeriods &&
                rawSelectedIdx !== undefined &&
                rawSelectedIdx >= 0 &&
                rawSelectedIdx < resolved.allRulesets.length
                  ? rawSelectedIdx
                  : resolved.activeRulesetIndex;
              const activeSelectedRs =
                selectedIdx >= 0 ? resolved.allRulesets[selectedIdx] : null;
              const displayRules = activeSelectedRs
                ? activeSelectedRs.rules
                : resolved.rules;
              const displayExcluded = activeSelectedRs
                ? (activeSelectedRs.excludedCategories ?? card.excludedCategories)
                : resolved.excludedCategories;
              const displayPrerequisites = activeSelectedRs
                ? (activeSelectedRs.prerequisites ?? card.prerequisites ?? [])
                : resolved.prerequisites;
              const displaySourceUrl = activeSelectedRs
                ? (activeSelectedRs.sourceUrl ?? card.sourceUrl)
                : resolved.sourceUrl;
              const safeSourceUrl = sanitizeHttpUrl(displaySourceUrl);
              const nextUpcoming = resolved.upcomingRulesets[0] ?? null;
              const accentClass = BANK_ACCENT[card.bank] ?? '';

              return (
                <div
                  key={card.id}
                  className={`overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800 ${accentClass} ${
                    isDisabled ? 'opacity-65' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleCard(card.id)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between p-4 text-left"
                  >
                    <div className="min-w-0 flex-1 pr-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {card.name}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {card.network} · {card.tier}
                        </span>
                        {card.discontinued && (
                          <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                            已停發
                          </span>
                        )}
                        {isDisabled && (
                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                            已隱藏（不比價）
                          </span>
                        )}
                        {nextUpcoming && (
                          <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[11px] font-medium text-sky-800 dark:bg-sky-900/50 dark:text-sky-300">
                            已排入下期（{nextUpcoming.validFrom} 起）
                          </span>
                        )}
                        {resolved.isUpcomingOnly && (
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[11px] font-medium text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-300">
                            尚未生效（{resolved.validFrom} 起）
                          </span>
                        )}
                        {isExpired && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                            <AlertTriangle className="h-3 w-3" />
                            權益待更新（原至 {resolved.validUntil}）
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        回饋幣別：{card.rewardCurrency} ｜ 效期：
                        {resolved.validFrom
                          ? `${resolved.validFrom} ～ ${resolved.validUntil}`
                          : `至 ${resolved.validUntil}`}
                      </div>
                    </div>

                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="space-y-3 border-t border-slate-100 bg-slate-50/60 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/40">
                      {hasMultiplePeriods && (
                        <div className="flex flex-wrap gap-1.5">
                          {resolved.allRulesets.map((rs, idx) => {
                            const isCurrentActive =
                              idx === resolved.activeRulesetIndex &&
                              !resolved.isExpired &&
                              !resolved.isUpcomingOnly;
                            const isFuture = rs.validFrom > today;
                            const statusLabel = isCurrentActive
                              ? '目前'
                              : isFuture
                              ? '預告'
                              : '歷史';
                            const isSelected = idx === selectedIdx;
                            return (
                              <button
                                key={`${rs.validFrom}_${rs.validUntil}`}
                                type="button"
                                onClick={() =>
                                  setSelectedPeriodMap((prev) => ({
                                    ...prev,
                                    [card.id]: idx,
                                  }))
                                }
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                                  isSelected
                                    ? 'bg-slate-900 text-white dark:bg-sky-600 dark:text-white'
                                    : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800'
                                }`}
                              >
                                [{statusLabel}]{' '}
                                {rs.label ?? `${rs.validFrom}～${rs.validUntil}`}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {onToggleCardDisabled && (
                        <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-slate-800">
                          <span className="text-slate-600 dark:text-slate-300">
                            {isDisabled
                              ? '此卡目前不參與首頁推薦比價'
                              : '此卡目前正常參與首頁推薦比價'}
                          </span>
                          <button
                            type="button"
                            onClick={() => onToggleCardDisabled(card.id)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                              isDisabled
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            {isDisabled ? (
                              <>
                                <Eye className="h-3.5 w-3.5" />
                                重新啟用
                              </>
                            ) : (
                              <>
                                <EyeOff className="h-3.5 w-3.5" />
                                隱藏不比價
                              </>
                            )}
                          </button>
                        </div>
                      )}

                      {displayPrerequisites.length > 0 && (
                        <div className="rounded-xl bg-amber-50 p-2.5 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                          <strong>門檻／注意事項：</strong>
                          {displayPrerequisites.join('；')}
                        </div>
                      )}

                      <div className="space-y-2">
                        {displayRules
                          .filter((r) => !r.newUserOnly)
                          .map((rule) => (
                            <div
                              key={rule.name}
                              className="rounded-xl bg-white p-3 ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-slate-800"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="font-semibold text-slate-900 dark:text-white">
                                  {rule.name}
                                </span>
                                <span className="shrink-0 font-bold text-emerald-600 dark:text-emerald-400">
                                  {rule.rate}%
                                </span>
                              </div>

                              <div className="mt-1.5 flex flex-wrap gap-1 text-[11px]">
                                {rule.requiresRegistration && (
                                  <span className="rounded bg-rose-50 px-1.5 py-0.5 font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                                    需登錄
                                  </span>
                                )}
                                {rule.channel === 'physical' && (
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                    限實體通路
                                  </span>
                                )}
                                {rule.channel === 'online' && (
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                    限線上消費
                                  </span>
                                )}
                                {rule.activeSchedule && (
                                  <span className="rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                    {rule.activeSchedule.label}
                                  </span>
                                )}
                                {rule.minSpend !== null &&
                                  rule.minSpend !== undefined &&
                                  rule.minSpend > 0 && (
                                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                      單筆滿 NT${rule.minSpend.toLocaleString()}
                                    </span>
                                  )}
                                {rule.monthlyMinSpend !== null &&
                                  rule.monthlyMinSpend !== undefined &&
                                  rule.monthlyMinSpend > 0 && (
                                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                      月累積滿 NT$
                                      {rule.monthlyMinSpend.toLocaleString()}
                                    </span>
                                  )}
                              </div>

                              <div className="mt-1 text-slate-500 dark:text-slate-400">
                                地區：{rule.region.join('、')} ｜ 支付：
                                {rule.paymentMethods.join('、')}
                              </div>
                              {rule.monthlyCap !== null &&
                                (() => {
                                  const capRate = rule.capRate ?? rule.rate;
                                  const maxSpend =
                                    capRate > 0
                                      ? Math.round(
                                          rule.monthlyCap / (capRate / 100)
                                        )
                                      : null;
                                  return (
                                    <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                                      每月上限：{rule.monthlyCap}
                                      {maxSpend !== null && (
                                        <span className="ml-1 text-sky-700 dark:text-sky-400">
                                          （月刷約 NT${maxSpend.toLocaleString()} 封頂）
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()}
                              {rule.excludedMerchants &&
                                rule.excludedMerchants.length > 0 && (
                                  <div className="mt-0.5 text-rose-600 dark:text-rose-400">
                                    排除店家：{rule.excludedMerchants.join('、')}
                                  </div>
                                )}
                              {rule.notes.map((n) => (
                                <div
                                  key={n}
                                  className="mt-0.5 text-slate-500 dark:text-slate-400"
                                >
                                  • {n}
                                </div>
                              ))}
                              {rule.merchants.length > 0 &&
                                (() => {
                                  const wlKey = `${card.id}__${selectedIdx}__${rule.name}`;
                                  const isWlOpen = Boolean(openWhitelists[wlKey]);
                                  return (
                                    <div className="mt-2 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                                      <button
                                        type="button"
                                        onClick={() => toggleWhitelist(wlKey)}
                                        className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                                      >
                                        {isWlOpen ? '收合' : '查看'}適用白名單（
                                        {rule.merchants.length} 家）
                                      </button>
                                      {isWlOpen && (
                                        <div className="mt-1 text-slate-600 dark:text-slate-300">
                                          {rule.merchants.join('、')}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()}
                            </div>
                          ))}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 text-slate-500 dark:text-slate-400">
                        <span>
                          排除項目：{displayExcluded.join('、')}
                        </span>
                        {safeSourceUrl && (
                          <a
                            href={safeSourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 font-medium text-slate-700 hover:underline dark:text-sky-400"
                          >
                            官網權益
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        ))
      )}
    </div>
  );
};
