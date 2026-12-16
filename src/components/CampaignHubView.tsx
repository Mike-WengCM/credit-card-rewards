import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Plus, Search, Upload, X } from 'lucide-react';
import { Campaign, CampaignUserStatus, CreditCard } from '../../types';
import { getTaipeiToday } from '../../utils/date';
import { exportUserBackup, importUserBackup } from '../../utils/storage';
import { CampaignCard } from './campaigns/CampaignCard';
import { QuickAddCampaignModal } from './campaigns/QuickAddCampaignModal';

export interface ImportedBackupPayload {
  campaignStates: Record<string, CampaignUserStatus>;
  campaignStatePeriods?: Record<string, string>;
  customCampaigns: Campaign[];
  disabledCardIds?: string[];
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
      const restored = importUserBackup(text);
      onImportAll({
        campaignStates: restored.campaignStates,
        campaignStatePeriods: restored.campaignStatePeriods,
        customCampaigns: restored.customCampaigns,
        disabledCardIds: restored.disabledCardIds,
      });
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '匯入失敗');
    } finally {
      e.target.value = '';
    }
  };

  const list = grouped[filterTab];

  return (
    <div className="space-y-3.5 pb-6">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            setEditingCampaign(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
        >
          <Plus className="h-4 w-4" />
          快速新增活動／優惠券
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            匯出
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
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
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          type="text"
          aria-label="搜尋活動"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="搜尋活動名稱、銀行、支付或店家..."
          className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-8 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-500"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="清除活動搜尋"
            className="absolute right-2 top-2 rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Source / Bank Filter Chips */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
        {sourceFilters.map((sf) => (
          <button
            key={sf}
            type="button"
            aria-pressed={sourceFilter === sf}
            onClick={() => setSourceFilter(sf)}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
              sourceFilter === sf
                ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800'
            }`}
          >
            {sf}
          </button>
        ))}
      </div>

      {/* Secondary Filters */}
      <div className="flex flex-wrap items-center gap-4 px-1 text-xs text-slate-600 dark:text-slate-300">
        <label className="flex cursor-pointer items-center gap-1.5">
          <input
            type="checkbox"
            checked={onlyRequireReg}
            onChange={(e) => setOnlyRequireReg(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900 dark:border-slate-600 dark:bg-slate-800"
          />
          <span>僅顯示需登錄／領券</span>
        </label>

        {expiredHiddenCount > 0 && (
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={showExpired}
              onChange={(e) => setShowExpired(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900 dark:border-slate-600 dark:bg-slate-800"
            />
            <span>顯示已過期（{expiredHiddenCount}）</span>
          </label>
        )}
      </div>

      {/* Status Filter Tabs */}
      <div className="flex rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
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
            onClick={() => setFilterTab(key)}
            className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition ${
              filterTab === key
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Campaign List */}
      <div className="space-y-3">
        {list.length === 0 ? (
          <div className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-800">
            此分類目前沒有符合條件的活動。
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
