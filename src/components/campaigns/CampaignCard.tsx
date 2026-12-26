import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarPlus,
  Check,
  Download,
  ExternalLink,
  MoreHorizontal,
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
  const [menuOpen, setMenuOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isHighlighted && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [isHighlighted]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const safeInfoUrl = sanitizeHttpUrl(c.registration.infoUrl);
  const safeRegUrl = sanitizeHttpUrl(c.registration.url);
  const isListUrl =
    safeRegUrl !== null &&
    /advertMessage|offers|events|newevent|campaign\/d\//i.test(safeRegUrl);
  const regLinkLabel =
    c.registration.urlType === 'register'
      ? '前往登錄'
      : isListUrl
      ? '活動列表'
      : '活動網站';

  const secondaryLink = safeRegUrl
    ? { url: safeRegUrl, label: regLinkLabel }
    : safeInfoUrl
    ? { url: safeInfoUrl, label: '活動網站' }
    : null;
  const showInfoInMenu = Boolean(
    safeInfoUrl && secondaryLink?.url !== safeInfoUrl
  );

  const capRate = c.capRate ?? c.rate;
  const maxSpend =
    c.rewardCap !== null && capRate && capRate > 0
      ? Math.round(c.rewardCap / (capRate / 100))
      : null;

  const nextReminderPreview =
    c.registration.required && !isExpired ? getNextReminderPreview(c) : null;

  const canMarkRegistered = c.registration.required && status !== 'registered';
  const canSkip = status !== 'skipped';
  const canReset =
    status === 'skipped' || (c.registration.required && status !== 'pending');
  const hasMoreMenuItems =
    canSkip || canReset || showInfoInMenu || c.registration.required;

  return (
    <div
      ref={cardRef}
      className={`rounded-2xl bg-white p-4 shadow-sm ring-1 transition dark:bg-slate-900 ${
        isHighlighted
          ? 'ring-2 ring-emerald-500 shadow-md dark:ring-emerald-400'
          : isExpired
          ? 'opacity-80 ring-slate-200/70 dark:ring-slate-800/70'
          : 'ring-slate-200/80 dark:ring-slate-800'
      }`}
    >
      {/* Header Badges + Title + Rate */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                c.sourceType === 'payment'
                  ? 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : c.sourceType === 'combo'
                  ? 'bg-purple-50 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300'
                  : 'bg-sky-50 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
              }`}
            >
              {c.sourceType === 'payment'
                ? '行動支付'
                : c.sourceType === 'combo'
                ? '卡 × 支付'
                : '銀行活動'}
            </span>
            {c.registration.required ? (
              <span className="rounded-md bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                需登錄／領券
              </span>
            ) : (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                免登錄
              </span>
            )}
            {isExpired && (
              <span className="rounded-md bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                已過期
              </span>
            )}
            {c.fundingRequirement === 'bank_account_only' && (
              <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
                限帳戶／錢包
              </span>
            )}
            {c.isCustom && (
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                自建快閃
              </span>
            )}
          </div>
          <h3 className="text-sm font-bold leading-snug text-slate-900 dark:text-white">
            {c.title}
          </h3>
        </div>

        {c.rate !== null ? (
          <div className="shrink-0 text-right">
            <span className="text-lg font-extrabold text-emerald-700 dark:text-emerald-400">
              +{c.rate}%
            </span>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {c.rewardCurrency}
            </div>
          </div>
        ) : (
          c.fixedReward !== null &&
          c.fixedReward !== undefined && (
            <div className="shrink-0 text-right">
              <span className="text-base font-extrabold text-emerald-700 dark:text-emerald-400">
                贈 NT${c.fixedReward}
              </span>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                {c.rewardCurrency}
              </div>
            </div>
          )
        )}
      </div>

      {/* Rule Chips */}
      <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          {c.paymentMethods.join(' / ')}
        </span>
        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          {c.region.join('、')}
          {c.channel === 'physical'
            ? '（限實體）'
            : c.channel === 'online'
            ? '（限線上）'
            : ''}
        </span>
        {c.minSpend !== null && c.minSpend > 0 && (
          <span className="rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
            低消 NT${c.minSpend.toLocaleString()}
          </span>
        )}
        {c.rewardCap !== null && (
          <span className="rounded-md bg-sky-50 px-2 py-0.5 font-medium text-sky-800 dark:bg-sky-950/50 dark:text-sky-300">
            上限 {c.rewardCap}
            {maxSpend !== null ? `（約 NT$${maxSpend.toLocaleString()}）` : ''}
          </span>
        )}
      </div>

      {/* Compact 2-Column Metadata Grid */}
      <div className="mt-2.5 grid grid-cols-1 gap-x-3 gap-y-2 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-2 dark:bg-slate-800/60">
        <div>
          <div className="text-slate-500 dark:text-slate-400">消費期間</div>
          <div className="mt-0.5 font-medium text-slate-800 dark:text-slate-100">
            {c.spendPeriod.start} ～ {c.spendPeriod.end}
          </div>
        </div>

        {(c.registration.quota || c.registration.recurrenceRule) && (
          <div>
            <div className="text-slate-500 dark:text-slate-400">名額與時程</div>
            <div className="mt-0.5 font-medium text-rose-700 dark:text-rose-300">
              {[c.registration.recurrenceRule, c.registration.quota]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>
        )}

        {c.registration.appPathHint && (
          <div>
            <div className="text-slate-500 dark:text-slate-400">登錄路徑</div>
            <div className="mt-0.5 font-medium text-sky-800 dark:text-sky-300">
              {c.registration.appPathHint}
            </div>
          </div>
        )}

        {nextReminderPreview && (
          <div>
            <div className="text-slate-500 dark:text-slate-400">日曆下次提醒</div>
            <div className="mt-0.5 font-medium text-sky-800 dark:text-sky-300">
              {nextReminderPreview}
            </div>
          </div>
        )}
      </div>

      {/* Whitelist & Notes */}
      {(c.merchants.length > 0 || c.notes.length > 0) && (
        <div className="mt-2 space-y-1 text-xs">
          {c.notes.map((n) => (
            <div key={n} className="leading-relaxed text-slate-600 dark:text-slate-300">
              • {n}
            </div>
          ))}
          {c.merchants.length > 0 && (
            <div className="pt-0.5">
              <button
                type="button"
                onClick={() => setShowMerchants((v) => !v)}
                aria-expanded={showMerchants}
                className="min-h-[36px] font-medium text-indigo-700 hover:underline dark:text-indigo-300"
              >
                {showMerchants ? '收合' : '查看'}指定店家白名單（{c.merchants.length} 家）
              </button>
              {showMerchants && (
                <div className="mt-1 rounded-lg bg-indigo-50/70 px-2.5 py-2 leading-relaxed text-slate-700 dark:bg-indigo-950/30 dark:text-slate-200">
                  {c.merchants.join('、')}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Simplified Action Bar: 1 Primary + 1 Secondary + "More" Popover */}
      <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
        {canMarkRegistered && (
          <button
            type="button"
            onClick={() => onUpdateStatus(c.id, 'registered')}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <Check className="h-4 w-4" />
            標記已登錄
          </button>
        )}

        {secondaryLink && (
          <a
            href={secondaryLink.url}
            target="_blank"
            rel="noreferrer"
            className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl px-3.5 text-xs font-semibold transition ${
              canMarkRegistered
                ? 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
                : 'flex-1 bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500'
            }`}
          >
            {secondaryLink.label}
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}

        {hasMoreMenuItems && (
          <div className="relative" ref={menuContainerRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="更多活動操作"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border transition ${
                menuOpen
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <MoreHorizontal className="h-5 w-5" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-[48px] z-20 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-slate-800"
              >
                {canSkip && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onUpdateStatus(c.id, 'skipped');
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2 px-3.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    略過／額滿
                  </button>
                )}

                {canReset && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onUpdateStatus(c.id, 'pending');
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2 px-3.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    重設狀態
                  </button>
                )}

                {showInfoInMenu && safeInfoUrl && (
                  <a
                    href={safeInfoUrl}
                    target="_blank"
                    rel="noreferrer"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-[44px] w-full items-center gap-2 px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    活動網站
                  </a>
                )}

                {c.registration.required && (
                  <>
                    <a
                      href={buildGoogleCalendarUrl(c)}
                      target="_blank"
                      rel="noreferrer"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-[44px] w-full items-center gap-2 px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      加入 Google 日曆
                    </a>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        downloadCampaignIcs(c);
                      }}
                      className="flex min-h-[44px] w-full items-center gap-2 px-3.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      下載 .ics 行事曆提醒
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Custom Campaign Management Row (Preserves 2-Step Delete Confirmation) */}
      {c.isCustom && (
        <div className="mt-2 flex items-center justify-end gap-1.5 border-t border-slate-100 pt-2 dark:border-slate-800">
          {onEditCustomCampaign && !confirmDelete && (
            <button
              type="button"
              onClick={() => onEditCustomCampaign(c)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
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
                className="min-h-[36px] rounded-lg bg-rose-700 px-3 text-xs font-semibold text-white hover:bg-rose-800"
              >
                確認刪除
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[36px] rounded-lg bg-slate-100 px-3 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
              >
                取消
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              刪除
            </button>
          )}
        </div>
      )}
    </div>
  );
};
