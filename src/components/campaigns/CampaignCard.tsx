import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarPlus,
  Check,
  Clock,
  Download,
  ExternalLink,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { Campaign, CampaignUserStatus } from '../../types';
import {
  buildGoogleCalendarUrl,
  downloadCampaignIcs,
  getNextReminderPreview,
} from '../../utils/ics';
import { sanitizeHttpUrl } from '../../utils/storage';

interface CampaignCardProps {
  campaign: Campaign;
  status: CampaignUserStatus;
  isExpired: boolean;
  isHighlighted?: boolean;
  onUpdateStatus: (id: string, status: CampaignUserStatus) => void;
  onEditCustomCampaign?: (campaign: Campaign) => void;
  onDeleteCustomCampaign: (id: string) => void;
}

export const CampaignCard: React.FC<CampaignCardProps> = ({
  campaign: c,
  status,
  isExpired,
  isHighlighted = false,
  onUpdateStatus,
  onEditCustomCampaign,
  onDeleteCustomCampaign,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showMerchants, setShowMerchants] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isHighlighted && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [isHighlighted]);

  const safeInfoUrl = sanitizeHttpUrl(c.registration.infoUrl);
  const safeRegUrl = sanitizeHttpUrl(c.registration.url);
  const isListUrl =
    safeRegUrl !== null &&
    /advertMessage|offers|events|newevent|campaign\/d\//i.test(safeRegUrl);
  const linkLabel =
    c.registration.urlType === 'register'
      ? '前往登錄'
      : isListUrl
      ? '活動列表'
      : '活動網站';

  const capRate = c.capRate ?? c.rate;
  const maxSpend =
    c.rewardCap !== null && capRate && capRate > 0
      ? Math.round(c.rewardCap / (capRate / 100))
      : null;

  const nextReminderPreview =
    c.registration.required && !isExpired ? getNextReminderPreview(c) : null;

  return (
    <div
      ref={cardRef}
      className={`rounded-2xl bg-white p-4 shadow-sm ring-1 transition dark:bg-slate-900 ${
        isHighlighted
          ? 'ring-2 ring-sky-500 shadow-md dark:ring-sky-400'
          : isExpired
          ? 'opacity-75 ring-slate-200/60 dark:ring-slate-800/60'
          : 'ring-slate-200/80 dark:ring-slate-800'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                c.sourceType === 'payment'
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : c.sourceType === 'combo'
                  ? 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300'
                  : 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
              }`}
            >
              {c.sourceType === 'payment'
                ? '行動支付'
                : c.sourceType === 'combo'
                ? '卡 × 支付'
                : '銀行活動'}
            </span>
            {c.registration.required ? (
              <span className="rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                需登錄／領券
              </span>
            ) : (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                免登錄
              </span>
            )}
            {isExpired && (
              <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                已過期
              </span>
            )}
            {c.fundingRequirement === 'bank_account_only' && (
              <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                限帳戶／錢包
              </span>
            )}
            {c.isCustom && (
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                自建快閃
              </span>
            )}
          </div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {c.title}
          </h3>
        </div>

        {c.rate !== null ? (
          <div className="shrink-0 text-right">
            <span className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
              +{c.rate}%
            </span>
            <div className="text-[11px] text-slate-400">{c.rewardCurrency}</div>
          </div>
        ) : (
          c.fixedReward !== null &&
          c.fixedReward !== undefined && (
            <div className="shrink-0 text-right">
              <span className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                贈 NT${c.fixedReward}
              </span>
              <div className="text-[11px] text-slate-400">
                {c.rewardCurrency}
              </div>
            </div>
          )
        )}
      </div>

      {/* Structured Rules Summary */}
      <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
          支付：{c.paymentMethods.join('、')}
        </span>
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
          地區：{c.region.join('、')}
          {c.channel === 'physical'
            ? '（限實體）'
            : c.channel === 'online'
            ? '（限線上）'
            : ''}
        </span>
        {c.minSpend !== null && c.minSpend > 0 && (
          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
            低消 NT${c.minSpend.toLocaleString()}
          </span>
        )}
        {c.rewardCap !== null && (
          <span className="rounded bg-sky-50 px-1.5 py-0.5 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
            上限 {c.rewardCap}
            {maxSpend !== null ? `（刷約 NT$${maxSpend.toLocaleString()} 封頂）` : ''}
          </span>
        )}
      </div>

      <div className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
        <div>
          消費期間：{c.spendPeriod.start} ～ {c.spendPeriod.end}
        </div>
        {c.registration.recurrenceRule && (
          <div className="font-medium text-rose-600 dark:text-rose-400">
            時程提醒：{c.registration.recurrenceRule}
          </div>
        )}
        {nextReminderPreview && (
          <div className="inline-flex items-center gap-1 text-[11px] text-sky-700 dark:text-sky-300">
            <Clock className="h-3 w-3 shrink-0" />
            <span>日曆下次提醒：{nextReminderPreview}</span>
          </div>
        )}
        {c.registration.quota && <div>名額：{c.registration.quota}</div>}
        {c.registration.appPathHint && (
          <div className="text-sky-700 dark:text-sky-300">
            登錄路徑：{c.registration.appPathHint}
          </div>
        )}
        {c.notes.map((n) => (
          <div key={n} className="text-slate-500 dark:text-slate-400">
            • {n}
          </div>
        ))}
        {c.merchants.length > 0 && (
          <div className="pt-0.5">
            <button
              type="button"
              onClick={() => setShowMerchants((v) => !v)}
              className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              {showMerchants ? '收合' : '查看'}指定店家白名單（{c.merchants.length} 家）
            </button>
            {showMerchants && (
              <div className="mt-1 text-slate-600 dark:text-slate-300">
                {c.merchants.join('、')}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
        {c.registration.required && status !== 'registered' && (
          <button
            type="button"
            onClick={() => onUpdateStatus(c.id, 'registered')}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
          >
            <Check className="h-3.5 w-3.5" />
            標記已登錄
          </button>
        )}

        {status !== 'skipped' && (
          <button
            type="button"
            onClick={() => onUpdateStatus(c.id, 'skipped')}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            略過／額滿
          </button>
        )}

        {(status === 'skipped' ||
          (c.registration.required && status !== 'pending')) && (
          <button
            type="button"
            onClick={() => onUpdateStatus(c.id, 'pending')}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重設
          </button>
        )}

        {safeInfoUrl && (
          <a
            href={safeInfoUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            活動網站
          </a>
        )}

        {safeRegUrl && (
          <a
            href={safeRegUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {linkLabel}
          </a>
        )}

        {c.registration.required && (
          <>
            <a
              href={buildGoogleCalendarUrl(c)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              Google 日曆
            </a>
            <button
              type="button"
              onClick={() => downloadCampaignIcs(c)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              .ics
            </button>
          </>
        )}

        {c.isCustom && (
          <div className="ml-auto flex items-center gap-1">
            {onEditCustomCampaign && !confirmDelete && (
              <button
                type="button"
                onClick={() => onEditCustomCampaign(c)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Pencil className="h-3.5 w-3.5" />
                編輯
              </button>
            )}
            {confirmDelete ? (
              <>
                <button
                  type="button"
                  onClick={() => onDeleteCustomCampaign(c.id)}
                  className="rounded-lg bg-rose-600 px-2 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  確認刪除
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                >
                  取消
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                刪除
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
