import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Plus,
  Search,
  SearchX,
  Upload,
  X,
} from 'lucide-react';
import { Campaign, CampaignUserStatus, CreditCard } from '../types';
import { getTaipeiToday } from '../utils/date';
import {
  BackupPreviewSummary,
  exportUserBackup,
  importUserBackup,
  previewUserBackup,
} from '../utils/storage';
import { CampaignCard } from './campaigns/CampaignCard';
import { QuickAddCampaignModal } from './campaigns/QuickAddCampaignModal';

export interface ImportedBackupPayload {
  campaignStates: Record<string, CampaignUserStatus>;
  campaignStatePeriods?: Record<string, string>;
  customCampaigns: Campaign[];
  disabledCardIds?: string[];
}

interface PendingBackupImport {
  fileName: string;
  jsonText: string;
  summary: BackupPreviewSummary;
}

interface CampaignHubViewProps {
  cards: CreditCard[];
  campaigns: Campaign[];
  campaignStates: Record<string, CampaignUserStatus>;
  today?: string;
  focusedCampaignId?: string | null;
  onClearFocusedCampaign?: () => void;
  onUpdateStatus: (id: string, status: CampaignUserStatus) => void;
  onAddCustomCampaign: (campaign: Campaign) => void;
  onUpdateCustomCampaign: (campaign: Campaign) => void;
  onDeleteCustomCampaign: (id: string) => void;
  onImportAll: (payload: ImportedBackupPayload) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const CampaignHubView: React.FC<CampaignHubViewProps> = ({
  cards,
  campaigns,
  campaignStates,
  today,
  focusedCampaignId = null,
  onClearFocusedCampaign,
  onUpdateStatus,
  onAddCustomCampaign,
  onUpdateCustomCampaign,
  onDeleteCustomCampaign,
  onImportAll,
  onNotify,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<Campaign | null>(null);
  const [pendingImport, setPendingImport] = useState<PendingBackupImport | null>(
    null
  );
  const [filterTab, setFilterTab] = useState<'pending' | 'registered' | 'skipped'>(
    'pending'
  );
  const [sourceFilter, setSourceFilter] = useState<string>('全部');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [onlyRequireReg, setOnlyRequireReg] = useState<boolean>(false);
  const [showExpired, setShowExpired] = useState<boolean>(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeToday = today ?? getTaipeiToday();

  useEffect(() => {
    if (!pendingImport) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingImport(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [pendingImport]);

  useEffect(() => {
    if (!focusedCampaignId) return;
    const target = campaigns.find((c) => c.id === focusedCampaignId);
    if (!target) {
      onClearFocusedCampaign?.();
      return;
    }

    const st = campaignStates[target.id] ?? 'pending';
    if (st === 'skipped') {
      setFilterTab('skipped');
    } else if (st === 'registered' || !target.registration.required) {
      setFilterTab('registered');
    } else {
      setFilterTab('pending');
    }
    setSourceFilter('全部');
    setSearchQuery('');
    setOnlyRequireReg(false);
    if (target.spendPeriod.end < activeToday) {
      setShowExpired(true);
    }
    setHighlightedId(target.id);
    onClearFocusedCampaign?.();

    const timer = window.setTimeout(() => {
      setHighlightedId((prev) => (prev === target.id ? null : prev));
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [
    focusedCampaignId,
    campaigns,
    campaignStates,
    activeToday,
    onClearFocusedCampaign,
  ]);

  const sourceFilters = useMemo(() => {
    const banks = Array.from(
      new Set(
        campaigns
          .map((c) => c.bank)
          .filter((b): b is string => Boolean(b))
      )
    );
    return ['全部', ...banks, '行動支付'];
  }, [campaigns]);

  const { visibleCampaigns, expiredHiddenCount } = useMemo(() => {
    let expiredCount = 0;
    const q = searchQuery.trim().toLowerCase();
    const filtered = campaigns.filter((c) => {
      if (c.newUserOnly) return false;
      if (sourceFilter !== '全部') {
        if (sourceFilter === '行動支付') {
          if (c.sourceType !== 'payment' && c.bank !== null) return false;
        } else if (c.bank !== sourceFilter) {
          return false;
        }
      }
      if (onlyRequireReg && !c.registration.required) return false;
      if (q) {
        const haystack = [
          c.title,
          c.bank ?? '',
          ...c.paymentMethods,
          ...c.categories,
          ...c.merchants,
          ...c.notes,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (c.spendPeriod.end < activeToday) {
        expiredCount += 1;
        if (!showExpired) return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      const aExpired = a.spendPeriod.end < activeToday ? 1 : 0;
      const bExpired = b.spendPeriod.end < activeToday ? 1 : 0;
      if (aExpired !== bExpired) return aExpired - bExpired;
      if (Boolean(a.isCustom) !== Boolean(b.isCustom)) {
        return a.isCustom ? -1 : 1;
      }
      return a.spendPeriod.end.localeCompare(b.spendPeriod.end);
    });

    return { visibleCampaigns: sorted, expiredHiddenCount: expiredCount };
  }, [campaigns, sourceFilter, onlyRequireReg, searchQuery, showExpired, activeToday]);

  const grouped = useMemo(
    () => ({
      pending: visibleCampaigns.filter(
        (c) =>
          c.registration.required &&
          (campaignStates[c.id] ?? 'pending') === 'pending'
      ),
      registered: visibleCampaigns.filter((c) => {
        const st = campaignStates[c.id] ?? 'pending';
        return st === 'registered' || (!c.registration.required && st === 'pending');
      }),
      skipped: visibleCampaigns.filter(
        (c) => campaignStates[c.id] === 'skipped'
      ),
    }),
    [visibleCampaigns, campaignStates]
  );

  const handleExport = () => {
    const data = exportUserBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ccr-backup-${getTaipeiToday()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('success', '已匯出備份檔');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const summary = previewUserBackup(text);
      setPendingImport({
        fileName: file.name,
        jsonText: text,
        summary,
      });
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '匯入失敗');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    try {
      const restored = importUserBackup(pendingImport.jsonText);
      onImportAll({
        campaignStates: restored.campaignStates,
        campaignStatePeriods: restored.campaignStatePeriods,
        customCampaigns: restored.customCampaigns,
        disabledCardIds: restored.disabledCardIds,
      });
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '匯入失敗');
    } finally {
      setPendingImport(null);
    }
  };

  const handleResetFilters = () => {
    setSourceFilter('全部');
    setSearchQuery('');
    setOnlyRequireReg(false);
  };

  const hasActiveFilters =
    sourceFilter !== '全部' || searchQuery.trim().length > 0 || onlyRequireReg;
  const list = grouped[filterTab];

  return (
    <div className="space-y-3 pb-6">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            setEditingCampaign(null);
            setModalOpen(true);
          }}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
        >
          <Plus className="h-4 w-4" />
          新增活動／優惠券
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            匯出
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Upload className="h-3.5 w-3.5" />
            匯入
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>
      </div>

      {/* Search Campaigns */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
        <input
          type="text"
          aria-label="搜尋活動"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="搜尋活動名稱、銀行、支付或店家..."
          className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-11 text-base text-slate-900 placeholder:text-slate-500 focus:border-slate-900 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-emerald-400"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="清除活動搜尋"
            className="absolute right-1 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Source / Bank Filter Chips */}
      <div
        role="group"
        aria-label="銀行與支付來源篩選"
        className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5"
      >
        {sourceFilters.map((sf) => (
          <button
            key={sf}
            type="button"
            aria-pressed={sourceFilter === sf}
            onClick={() => setSourceFilter(sf)}
            className={`min-h-[36px] shrink-0 rounded-full px-3.5 text-xs font-medium transition ${
              sourceFilter === sf
                ? 'bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950'
                : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800'
            }`}
          >
            {sf}
          </button>
        ))}
      </div>

      {/* Secondary Filters */}
      <div className="flex flex-wrap items-center gap-4 px-1 text-xs text-slate-700 dark:text-slate-200">
        <label className="flex min-h-[40px] cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={onlyRequireReg}
            onChange={(e) => setOnlyRequireReg(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-emerald-500 dark:border-slate-600 dark:bg-slate-800"
          />
          <span>僅顯示需登錄／領券</span>
        </label>

        {expiredHiddenCount > 0 && (
          <label className="flex min-h-[40px] cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={showExpired}
              onChange={(e) => setShowExpired(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-emerald-500 dark:border-slate-600 dark:bg-slate-800"
            />
            <span>顯示已過期（{expiredHiddenCount}）</span>
          </label>
        )}
      </div>

      {/* Semantic Status Filter Tablist */}
      <div
        role="tablist"
        aria-label="活動狀態分類"
        className="flex rounded-xl bg-slate-200/80 p-1 dark:bg-slate-800"
      >
        {(
          [
            ['pending', `待登錄 (${grouped.pending.length})`],
            ['registered', `進行中 (${grouped.registered.length})`],
            ['skipped', `已略過 (${grouped.skipped.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filterTab === key}
            onClick={() => setFilterTab(key)}
            className={`min-h-[44px] flex-1 rounded-lg text-xs transition ${
              filterTab === key
                ? 'bg-white font-semibold text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                : 'font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Campaign List */}
      <div className="space-y-3" role="tabpanel">
        {list.length === 0 ? (
          <div className="flex flex-col items-center rounded-2xl bg-white px-5 py-8 text-center ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
            <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <SearchX className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {searchQuery.trim()
                ? `找不到符合「${searchQuery.trim()}」的活動`
                : '此分類目前沒有符合條件的活動'}
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {hasActiveFilters
                ? '可清除關鍵字，或重設銀行與篩選條件。'
                : filterTab === 'pending'
                ? '太棒了，目前沒有待登錄的活動。'
                : filterTab === 'skipped'
                ? '標記為略過／額滿的活動會顯示在這裡。'
                : '已登錄或免登錄的活動會顯示在這裡。'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-4 min-h-[44px] rounded-xl bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                重設篩選
              </button>
            )}
          </div>
        ) : (
          list.map((c) => (
            <CampaignCard
              key={c.id}
              campaign={c}
              status={campaignStates[c.id] ?? 'pending'}
              isExpired={c.spendPeriod.end < activeToday}
              isHighlighted={highlightedId === c.id}
              onUpdateStatus={onUpdateStatus}
              onEditCustomCampaign={(camp) => {
                setEditingCampaign(camp);
                setModalOpen(true);
              }}
              onDeleteCustomCampaign={onDeleteCustomCampaign}
            />
          ))
        )}
      </div>

      {/* Import Overwrite Confirmation Dialog */}
      {pendingImport && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-confirm-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingImport(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900 dark:ring-1 dark:ring-slate-700">
            <div className="flex items-start gap-3">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3
                  id="import-confirm-title"
                  className="text-sm font-bold text-slate-900 dark:text-white"
                >
                  確認覆蓋匯入備份？
                </h3>
                <p className="mt-1 break-all text-xs text-slate-600 dark:text-slate-400">
                  即將匯入 <strong className="text-slate-900 dark:text-white">{pendingImport.fileName}</strong>
                </p>
                <ul className="mt-2.5 space-y-1 rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
                  <li>
                    • 將覆蓋 <strong>{pendingImport.summary.campaignStateCount} 筆</strong> 登錄狀態
                  </li>
                  <li>
                    • 新增／替換 <strong>{pendingImport.summary.customCampaignCount} 筆</strong> 自建活動
                  </li>
                  {pendingImport.summary.disabledCardCount !== null && (
                    <li>
                      • 更新 <strong>{pendingImport.summary.disabledCardCount} 張</strong> 隱藏卡片設定
                    </li>
                  )}
                  {(pendingImport.summary.hasMerchantHabits ||
                    pendingImport.summary.hasRewardPreference) && (
                    <li>• 同步還原常用店家／幣別偏好設定</li>
                  )}
                </ul>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                className="min-h-[44px] rounded-xl bg-amber-700 px-4 text-xs font-semibold text-white hover:bg-amber-800 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
              >
                確認覆蓋匯入
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add / Edit Modal */}
      {modalOpen && (
        <QuickAddCampaignModal
          cards={cards}
          initialCampaign={editingCampaign}
          onClose={() => {
            setModalOpen(false);
            setEditingCampaign(null);
          }}
          onSave={(savedCamp) => {
            if (editingCampaign) {
              onUpdateCustomCampaign(savedCamp);
            } else {
              onAddCustomCampaign(savedCamp);
              setFilterTab(savedCamp.registration.required ? 'pending' : 'registered');
            }
            setModalOpen(false);
            setEditingCampaign(null);
          }}
        />
      )}
    </div>
  );
};
