import React, { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import { CreditCard } from '../types';
import { isCardExpired } from '../utils/date';
import { sanitizeHttpUrl } from '../utils/storage';

interface CardsViewProps {
  cards: CreditCard[];
  today: string;
}

export const CardsView: React.FC<CardsViewProps> = ({ cards, today }) => {
  const [expandedId, setExpandedId] = useState<string | null>(cards[0]?.id ?? null);
  const [openWhitelists, setOpenWhitelists] = useState<Record<string, boolean>>({});

  const toggleWhitelist = (key: string) => {
    setOpenWhitelists((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const bankGroups = useMemo(() => {
    const map = new Map<string, CreditCard[]>();
    for (const card of cards) {
      const list = map.get(card.bank);
      if (list) {
        list.push(card);
      } else {
        map.set(card.bank, [card]);
      }
    }
    return Array.from(map.entries());
  }, [cards]);

  return (
    <div className="space-y-5 pb-6">
      {bankGroups.map(([bank, bankCards]) => (
        <section key={bank} className="space-y-2.5">
          <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {bank}（{bankCards.length} 張）
          </h2>

          {bankCards.map((card) => {
            const isOpen = expandedId === card.id;
            const isExpired = isCardExpired(card.validUntil, today);
            const safeSourceUrl = sanitizeHttpUrl(card.sourceUrl);
            return (
              <div
                key={card.id}
                className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : card.id)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between p-4 text-left"
                >
                  <div>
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
                      {isExpired && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                          <AlertTriangle className="h-3 w-3" />
                          權益待更新（原至 {card.validUntil}）
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      回饋幣別：{card.rewardCurrency} ｜ 效期至 {card.validUntil}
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
                    {card.prerequisites && card.prerequisites.length > 0 && (
                      <div className="rounded-xl bg-amber-50 p-2.5 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                        <strong>門檻／注意事項：</strong>
                        {card.prerequisites.join('；')}
                      </div>
                    )}

                    <div className="space-y-2">
                      {card.rules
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
                            <div className="mt-1 text-slate-500 dark:text-slate-400">
                              地區：{rule.region.join('、')} ｜ 支付：
                              {rule.paymentMethods.join('、')}
                            </div>
                            {rule.monthlyCap !== null &&
                              (() => {
                                const capRate = rule.capRate ?? rule.rate;
                                const maxSpend =
                                  capRate > 0
                                    ? Math.round(rule.monthlyCap / (capRate / 100))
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
                                const wlKey = `${card.id}__${rule.name}`;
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

                    <div className="flex items-center justify-between pt-1 text-slate-500 dark:text-slate-400">
                      <span>
                        排除項目：{card.excludedCategories.join('、')}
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
      ))}
    </div>
  );
};
