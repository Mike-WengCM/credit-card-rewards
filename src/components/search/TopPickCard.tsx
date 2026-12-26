import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard as CardIcon,
  Sparkles,
} from 'lucide-react';
import {
  CurrencyBreakdownItem,
  RecommendationItem,
} from '../../engine/searchEngine';
import { CampaignUserStatus } from '../../types';
import { resolveCardRuleset } from '../../utils/date';

interface TopPickCardProps {
  topPick: RecommendationItem;
  today: string;
  onUpdateCampaignStatus?: (id: string, status: CampaignUserStatus) => void;
  onOpenCampaign?: (campaignId?: string) => void;
}

export function formatCurrencyUnit(currency: string): string {
  if (currency.includes('現金') || currency.includes('回饋金')) return '元';
  if (currency.includes('街口幣') || currency.includes('P 幣')) return '幣';
  if (
    currency.includes('POINTS') ||
    currency.includes('Point') ||
    currency.includes('OPENPOINT')
  ) {
    return '點';
  }
  return '';
}

export function formatRewardSummary(
  totalAmount: number | null,
  rewardCurrency: string,
  hasMixedCurrency: boolean,
  breakdowns: CurrencyBreakdownItem[]
): string | null {
  if (totalAmount === null) return null;
  if (hasMixedCurrency && breakdowns.length > 1) {
    const parts = breakdowns
      .filter((b) => b.amount !== null && b.amount > 0)
      .map((b) => {
        const unit = formatCurrencyUnit(b.currency);
        return unit ? `${b.amount} ${unit}` : `${b.amount}`;
      });
    if (parts.length > 0) {
      return parts.join(' + ');
    }
  }
  const unit = formatCurrencyUnit(rewardCurrency);
  return unit ? `${totalAmount} ${unit}` : `${totalAmount}`;
}

export const TopPickCard: React.FC<TopPickCardProps> = ({
  topPick,
  today,
  onUpdateCampaignStatus,
  onOpenCampaign,
}) => {
  const [detailsOpen, setDetailsOpen] = useState(false);

  const resolvedCard = topPick.card
    ? resolveCardRuleset(topPick.card, today)
    : null;
  const cardExpired = resolvedCard ? resolvedCard.isExpired : false;
  const pendingCampaigns = topPick.appliedCampaigns.filter(
    (ac) => ac.needsActivation
  );
  const rewardSummary = formatRewardSummary(
    topPick.totalRewardAmount,
    topPick.rewardCurrency,
    topPick.hasMixedCurrency,
    topPick.currencyBreakdowns
  );
  const currencyLabel =
    topPick.hasMixedCurrency && topPick.currencyBreakdowns.length > 1
      ? topPick.currencyBreakdowns.map((b) => b.currency).join(' + ')
      : topPick.rewardCurrency;

  const hasCollapsibleDetails =
    topPick.whitelistMerchants.length > 0 || topPick.notes.length > 0;
  const detailsSummaryLabel =
    topPick.whitelistMerchants.length > 0 && topPick.notes.length > 0
      ? `查看 ${topPick.whitelistMerchants.length} 家白名單與注意事項`
      : topPick.whitelistMerchants.length > 0
      ? `查看適用白名單（${topPick.whitelistMerchants.length} 家）`
      : `查看注意事項（${topPick.notes.length} 則）`;

  return (
    <section className="rounded-2xl bg-gradient-to-br from-emerald-50 via-white to-teal-50/70 p-4 text-slate-900 shadow-md shadow-emerald-900/5 ring-2 ring-emerald-500 dark:bg-gradient-to-br dark:from-emerald-950/80 dark:via-slate-900 dark:to-slate-950 dark:text-white dark:shadow-lg dark:shadow-emerald-950/50 dark:ring-2 dark:ring-emerald-400/50">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white dark:bg-emerald-500/25 dark:text-emerald-200">
          <Sparkles className="h-3.5 w-3.5" />
          結帳首選推薦
        </span>
        <span className="truncate text-xs font-medium text-slate-600 dark:text-slate-300">
          {currencyLabel}
        </span>
      </div>

      <div className="mt-3 flex items-end justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-lg font-bold leading-snug text-slate-900 dark:text-white">
            {topPick.fundingLabel}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {topPick.paymentMethods.map((pm) => (
              <span
                key={pm}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-medium text-white dark:bg-white/15 dark:text-slate-100"
              >
                <CardIcon className="h-3.5 w-3.5" />
                {pm}
              </span>
            ))}
            {topPick.baseRule && (
              <span className="rounded-lg bg-white px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200 dark:bg-white/10 dark:text-slate-200 dark:ring-0">
                {topPick.baseEffectiveRate < topPick.baseRate
                  ? `原卡實領 ${topPick.baseEffectiveRate}%（名目 ${topPick.baseRate}% 已封頂）`
                  : `原卡 ${topPick.baseRate}%`}
              </span>
            )}
          </div>
        </div>

        <div className="shrink-0 text-right">
          <div className="text-3xl font-extrabold tracking-tight text-emerald-700 dark:text-emerald-300">
            {topPick.effectiveRate}%
          </div>
          {rewardSummary && (
            <div className="text-xs font-medium text-emerald-800 dark:text-emerald-200">
              預估回饋 {rewardSummary}
            </div>
          )}
        </div>
      </div>

      {/* Campaign & Cap Summary Chips */}
      {(topPick.appliedCampaigns.length > 0 || topPick.spendCapHints.length > 0) && (
        <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
          {topPick.appliedCampaigns.map((ac) => {
            const bonusLabel =
              ac.addedRate > 0
                ? `+${ac.addedRate}%`
                : ac.campaign.fixedReward
                ? `贈 NT$${ac.campaign.fixedReward}`
                : `+${ac.addedRate}%`;
            return (
              <span
                key={ac.campaign.id}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                  ac.needsActivation
                    ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300/70 dark:bg-amber-400/20 dark:text-amber-200 dark:ring-0'
                    : 'bg-emerald-100 text-emerald-900 ring-1 ring-emerald-300/70 dark:bg-emerald-400/20 dark:text-emerald-200 dark:ring-0'
                }`}
              >
                {ac.needsActivation ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                )}
                {ac.campaign.title.slice(0, 18)}
                {ac.campaign.title.length > 18 ? '…' : ''} ({bonusLabel})
              </span>
            );
          })}
          {topPick.spendCapHints.map((hint) => (
            <span
              key={hint}
              className="rounded-md bg-sky-100 px-2 py-0.5 font-medium text-sky-900 dark:bg-sky-400/20 dark:text-sky-200"
            >
              {hint}
            </span>
          ))}
        </div>
      )}

      {cardExpired && resolvedCard && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            權益待更新（原至 {resolvedCard.validUntil}），目前仍依原公告試算，刷卡前請核對官網最新公告。
          </span>
        </div>
      )}

      {topPick.hasPendingActivation && pendingCampaigns.length > 0 && (
        <div className="mt-2.5 rounded-xl border border-amber-300/80 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-100">
          <p className="leading-relaxed">
            提醒：含「尚未登錄／未領券」活動，結帳前請先確認完成登錄。
          </p>
          {(onUpdateCampaignStatus || onOpenCampaign) && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {onUpdateCampaignStatus && (
                <button
                  type="button"
                  onClick={() => {
                    for (const pc of pendingCampaigns) {
                      onUpdateCampaignStatus(pc.campaign.id, 'registered');
                    }
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                >
                  <Check className="h-3.5 w-3.5" />
                  標記已登錄
                </button>
              )}
              {onOpenCampaign && (
                <button
                  type="button"
                  onClick={() => onOpenCampaign(pendingCampaigns[0]?.campaign.id)}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50 dark:bg-white/15 dark:text-white dark:ring-0 dark:hover:bg-white/25"
                >
                  前往活動
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Whitelist & Notes to keep #1 card compact above the fold */}
      {hasCollapsibleDetails && (
        <div className="mt-2.5 border-t border-emerald-200/80 pt-1 dark:border-white/10">
          <button
            type="button"
            onClick={() => setDetailsOpen((v) => !v)}
            aria-expanded={detailsOpen}
            className="flex min-h-[44px] w-full items-center justify-between rounded-lg px-1 text-left text-xs font-medium text-slate-700 hover:text-slate-950 dark:text-slate-200 dark:hover:text-white"
          >
            <span>{detailsSummaryLabel}</span>
            {detailsOpen ? (
              <ChevronUp className="h-4 w-4 shrink-0" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0" />
            )}
          </button>

          {detailsOpen && (
            <div className="space-y-2 pb-1 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
              {topPick.whitelistMerchants.length > 0 && (
                <div className="rounded-xl bg-white/80 px-3 py-2 ring-1 ring-emerald-200/70 dark:bg-white/10 dark:ring-0">
                  <span className="font-semibold text-indigo-800 dark:text-indigo-200">
                    適用白名單（{topPick.whitelistMerchants.length} 家）：
                  </span>
                  {topPick.whitelistMerchants.join('、')}
                </div>
              )}
              {topPick.notes.length > 0 && (
                <ul className="space-y-1 px-1">
                  {topPick.notes.map((n) => (
                    <li key={n}>• {n}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
