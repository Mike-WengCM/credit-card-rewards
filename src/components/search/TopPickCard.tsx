import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  CreditCard as CardIcon,
  Sparkles,
} from 'lucide-react';
import { RecommendationItem } from '../../engine/searchEngine';
import { isCardExpired } from '../../utils/date';

interface TopPickCardProps {
  topPick: RecommendationItem;
  today: string;
}

export const TopPickCard: React.FC<TopPickCardProps> = ({ topPick, today }) => {
  const cardExpired = topPick.card
    ? isCardExpired(topPick.card.validUntil, today)
    : false;
  return (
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

      {cardExpired && topPick.card && (
        <div className="mt-2.5 flex items-center gap-1.5 rounded-xl bg-amber-500/20 px-3 py-2 text-xs text-amber-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            注意：此卡權益效期原至 {topPick.card.validUntil}，官網新期別尚待更新，刷卡前請留意最新公告。
          </span>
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
  );
};
