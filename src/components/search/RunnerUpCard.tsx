import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { RecommendationItem } from '../../engine/searchEngine';
import { CampaignUserStatus } from '../../types';
import { resolveCardRuleset } from '../../utils/date';
import { formatRewardSummary } from './TopPickCard';

interface RunnerUpCardProps {
  rank: number;
  item: RecommendationItem;
  today: string;
  expanded: boolean;
  onToggle: () => void;
  onUpdateCampaignStatus?: (id: string, status: CampaignUserStatus) => void;
  onOpenCampaign?: (campaignId?: string) => void;
}

export const RunnerUpCard: React.FC<RunnerUpCardProps> = ({
  rank,
  item,
  today,
  expanded,
  onToggle,
  onUpdateCampaignStatus,
  onOpenCampaign,
}) => {
  const maxShowMethods = 3;
  const shownMethods = item.paymentMethods.slice(0, maxShowMethods);
  const extraCount = item.paymentMethods.length - maxShowMethods;
  const isScheduleInactive = item.inactiveScheduleLabels.length > 0;
  const resolvedCard = item.card
    ? resolveCardRuleset(item.card, today)
    : null;
  const cardExpired = resolvedCard ? resolvedCard.isExpired : false;
  const rewardSummary = formatRewardSummary(
    item.totalRewardAmount,
    item.rewardCurrency,
    item.hasMixedCurrency,
    item.currencyBreakdowns
  );
  const currencyLabel =
    item.hasMixedCurrency && item.currencyBreakdowns.length > 1
      ? item.currencyBreakdowns.map((b) => b.currency).join(' + ')
      : item.rewardCurrency;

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
        aria-expanded={expanded}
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
            <span>· {currencyLabel}</span>
            {cardExpired && resolvedCard && (
              <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                <AlertTriangle className="h-3 w-3" />
                權益待更新（原至 {resolvedCard.validUntil}）
              </span>
            )}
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

        <div className="flex shrink-0 items-center gap-2">
          <div className="text-right">
            <div className="text-lg font-bold text-slate-900 dark:text-white">
              {item.effectiveRate}%
            </div>
            {rewardSummary && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                約 {rewardSummary}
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
        <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2.5 pl-7 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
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
          {item.appliedCampaigns.map((ac) => {
            const bonusLabel =
              ac.addedRate > 0
                ? `+${ac.addedRate}%`
                : ac.campaign.fixedReward
                ? `贈 NT$${ac.campaign.fixedReward}`
                : `+${ac.addedRate}%`;
            return (
              <div
                key={ac.campaign.id}
                className="flex flex-wrap items-center justify-between gap-1.5"
              >
                <div
                  className={
                    ac.needsActivation
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }
                >
                  + 活動：{ac.campaign.title}（{bonusLabel}）
                  <span
                    className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      ac.needsActivation
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                        : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    }`}
                  >
                    {ac.needsActivation
                      ? '未登錄'
                      : ac.campaign.registration.required
                      ? '已登錄'
                      : '免登錄'}
                  </span>
                </div>
                {ac.needsActivation &&
                  (onUpdateCampaignStatus || onOpenCampaign) && (
                    <div className="flex items-center gap-1">
                      {onUpdateCampaignStatus && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateCampaignStatus(ac.campaign.id, 'registered')
                          }
                          className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-emerald-700"
                        >
                          <Check className="h-3 w-3" />
                          已登錄
                        </button>
                      )}
                      {onOpenCampaign && (
                        <button
                          type="button"
                          onClick={() => onOpenCampaign(ac.campaign.id)}
                          className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          查看
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}
              </div>
            );
          })}
          {item.notes.map((n) => (
            <div key={n}>• {n}</div>
          ))}
        </div>
      )}
    </div>
  );
};
