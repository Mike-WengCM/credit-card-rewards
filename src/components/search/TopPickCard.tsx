import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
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

  return (
    <section className="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-4 text-white shadow-md dark:from-slate-800 dark:via-slate-900 dark:to-slate-950 dark:ring-1 dark:ring-slate-700">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
          <Sparkles className="h-3.5 w-3.5" />
          結帳首選推薦
        </span>
        <span className="truncate text-xs text-slate-300">{currencyLabel}</span>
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
          {rewardSummary && (
            <div className="text-xs text-emerald-200">
              預估回饋 {rewardSummary}
            </div>
          )}
        </div>
      </div>

      {/* Breakdown */}
      <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
        {topPick.baseRule && (
          <span className="rounded-md bg-white/10 px-2 py-0.5 text-slate-200">
            {topPick.baseEffectiveRate < topPick.baseRate
              ? `原卡實領 ${topPick.baseEffectiveRate}%（名目 ${topPick.baseRate}% 已封頂）`
              : `原卡 ${topPick.baseRate}%`}
          </span>
        )}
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
              {ac.campaign.title.length > 18 ? '…' : ''} ({bonusLabel})
            </span>
          );
        })}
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

      {cardExpired && resolvedCard && (
        <div className="mt-2.5 flex items-center gap-1.5 rounded-xl bg-amber-500/20 px-3 py-2 text-xs text-amber-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            注意：此卡權益效期原至 {resolvedCard.validUntil}，官網新期別尚待更新，刷卡前請留意最新公告。
          </span>
        </div>
      )}

      {topPick.hasPendingActivation && pendingCampaigns.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-500/20 px-3 py-2 text-xs text-amber-200">
          <span>
            提醒：含「尚未登錄／未領券」活動，結帳前請先確認完成登錄。
          </span>
          {(onUpdateCampaignStatus || onOpenCampaign) && (
            <div className="flex items-center gap-1.5">
              {onUpdateCampaignStatus && (
                <button
                  type="button"
                  onClick={() => {
                    for (const pc of pendingCampaigns) {
                      onUpdateCampaignStatus(pc.campaign.id, 'registered');
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  <Check className="h-3 w-3" />
                  標記已登錄
                </button>
              )}
              {onOpenCampaign && (
                <button
                  type="button"
                  onClick={() => onOpenCampaign(pendingCampaigns[0]?.campaign.id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25"
                >
                  前往活動
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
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
  );
};
