import React, { useMemo, useRef, useState } from 'react';
import { Download, Plus, Upload } from 'lucide-react';
import { Campaign, CampaignUserStatus } from '../types';
import { getTaipeiToday } from '../utils/date';
import { exportUserBackup, importUserBackup } from '../utils/storage';
import { CampaignCard } from './campaigns/CampaignCard';
import { QuickAddCampaignModal } from './campaigns/QuickAddCampaignModal';

interface CampaignHubViewProps {
  campaigns: Campaign[];
  campaignStates: Record<string, CampaignUserStatus>;
  today?: string;
  onUpdateStatus: (id: string, status: CampaignUserStatus) => void;
  onAddCustomCampaign: (campaign: Campaign) => void;
  onDeleteCustomCampaign: (id: string) => void;
  onImportAll: (
    states: Record<string, CampaignUserStatus>,
    customs: Campaign[]
  ) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const CampaignHubView: React.FC<CampaignHubViewProps> = ({
  campaigns,
  campaignStates,
  today,
  onUpdateStatus,
  onAddCustomCampaign,
  onDeleteCustomCampaign,
  onImportAll,
  onNotify,
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [filterTab, setFilterTab] = useState<'pending' | 'registered' | 'skipped'>(
    'pending'
  );
  const [sourceFilter, setSourceFilter] = useState<string>('全部');
  const [onlyRequireReg, setOnlyRequireReg] = useState<boolean>(false);
  const [showExpired, setShowExpired] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeToday = today ?? getTaipeiToday();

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
      if (c.spendPeriod.end < activeToday) {
        expiredCount += 1;
        if (!showExpired) return false;
      }
      return true;
    });
    return { visibleCampaigns: filtered, expiredHiddenCount: expiredCount };
  }, [campaigns, sourceFilter, onlyRequireReg, showExpired, activeToday]);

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
      onImportAll(restored.campaignStates, restored.customCampaigns);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '匯入失敗');
    } finally {
      e.target.value = '';
    }
  };

  const list = grouped[filterTab];

  return (
    <div className="space-y-4 pb-6">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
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

      {/* Source / Bank Filter Chips */}
      <div className="flex flex-wrap gap-1.5">
        {sourceFilters.map((sf) => (
          <button
            key={sf}
            type="button"
            onClick={() => setSourceFilter(sf)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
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
          <span>僅顯示需登錄／領券活動</span>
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
            ['pending', `待登錄／領券 (${grouped.pending.length})`],
            ['registered', `進行中／已登錄 (${grouped.registered.length})`],
            ['skipped', `略過 (${grouped.skipped.length})`],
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
            此分類目前沒有活動。
          </div>
        ) : (
          list.map((c) => (
            <CampaignCard
              key={c.id}
              campaign={c}
              status={campaignStates[c.id] ?? 'pending'}
              isExpired={c.spendPeriod.end < activeToday}
              onUpdateStatus={onUpdateStatus}
              onDeleteCustomCampaign={onDeleteCustomCampaign}
            />
          ))
        )}
      </div>

      {/* Quick Add Modal */}
      {showAddModal && (
        <QuickAddCampaignModal
          onClose={() => setShowAddModal(false)}
          onSave={(newCamp) => {
            onAddCustomCampaign(newCamp);
            setShowAddModal(false);
          }}
        />
      )}
    </div>
  );
};
