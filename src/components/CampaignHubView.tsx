import React, { useRef, useState } from 'react';
import {
  CalendarPlus,
  Check,
  Download,
  ExternalLink,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  Campaign,
  CampaignUserStatus,
  PaymentMethod,
} from '../types';
import { buildGoogleCalendarUrl } from '../utils/ics';
import { exportUserBackup, importUserBackup } from '../utils/storage';

interface CampaignHubViewProps {
  campaigns: Campaign[];
  campaignStates: Record<string, CampaignUserStatus>;
  onUpdateStatus: (id: string, status: CampaignUserStatus) => void;
  onAddCustomCampaign: (campaign: Campaign) => void;
  onDeleteCustomCampaign: (id: string) => void;
  onImportAll: (
    states: Record<string, CampaignUserStatus>,
    customs: Campaign[]
  ) => void;
}

const PAYMENT_OPTIONS: PaymentMethod[] = [
  'LINE Pay',
  'Pi 拍錢包',
  '街口支付',
  'icash Pay',
  '悠遊付',
  'Google Pay',
  'Samsung Pay',
  '實體卡',
  '線上刷卡',
];

export const CampaignHubView: React.FC<CampaignHubViewProps> = ({
  campaigns,
  campaignStates,
  onUpdateStatus,
  onAddCustomCampaign,
  onDeleteCustomCampaign,
  onImportAll,
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [filterTab, setFilterTab] = useState<'pending' | 'registered' | 'skipped'>('pending');
  const [sourceFilter, setSourceFilter] = useState<string>('全部');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const SOURCE_FILTERS = ['全部', '中國信託', '台北富邦', '聯邦銀行', '行動支付'];

  const visibleCampaigns = campaigns.filter((c) => {
    if (c.newUserOnly) return false;
    if (sourceFilter === '全部') return true;
    if (sourceFilter === '行動支付') return c.sourceType === 'payment' || c.bank === null;
    return c.bank === sourceFilter;
  });

  const grouped = {
    pending: visibleCampaigns.filter(
      (c) => (campaignStates[c.id] ?? 'pending') === 'pending'
    ),
    registered: visibleCampaigns.filter(
      (c) => campaignStates[c.id] === 'registered'
    ),
    skipped: visibleCampaigns.filter(
      (c) => campaignStates[c.id] === 'skipped'
    ),
  };

  const handleExport = () => {
    const data = exportUserBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ccr-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const restored = importUserBackup(text);
      onImportAll(restored.campaignStates, restored.customCampaigns);
      alert('備份匯入成功！');
    } catch (err) {
      alert(err instanceof Error ? err.message : '匯入失敗');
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
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>
      </div>

      {/* Source / Bank Filter Chips */}
      <div className="flex flex-wrap gap-1.5">
        {SOURCE_FILTERS.map((sf) => (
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

      {/* Status Filter Tabs */}
      <div className="flex rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
        {(
          [
            ['pending', `待登錄／領券 (${grouped.pending.length})`],
            ['registered', `已登錄進行中 (${grouped.registered.length})`],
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
          list.map((c) => {
            const status = campaignStates[c.id] ?? 'pending';
            const rawUrl = c.registration.url ?? '';
            const isListUrl =
              /advertMessage|offers|events|newevent|campaign\/d\//i.test(
                rawUrl
              );
            const linkLabel =
              c.registration.urlType === 'register'
                ? '前往登錄'
                : isListUrl
                ? '活動列表'
                : '活動網站';

            return (
              <div
                key={c.id}
                className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800"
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

                  {c.rate !== null && (
                    <div className="shrink-0 text-right">
                      <span className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
                        +{c.rate}%
                      </span>
                      <div className="text-[11px] text-slate-400">
                        {c.rewardCurrency}
                      </div>
                    </div>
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
                  {c.registration.quota && (
                    <div>名額：{c.registration.quota}</div>
                  )}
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
                </div>

                {/* Action Buttons */}
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  {status !== 'registered' && (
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

                  {status !== 'pending' && (
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(c.id, 'pending')}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      重設
                    </button>
                  )}

                  {c.registration.infoUrl && (
                    <a
                      href={c.registration.infoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      活動網站
                    </a>
                  )}

                  {c.registration.url && (
                    <a
                      href={c.registration.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {linkLabel}
                    </a>
                  )}

                  {c.registration.required && (
                    <a
                      href={buildGoogleCalendarUrl(c)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      Google 日曆
                    </a>
                  )}

                  {c.isCustom && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomCampaign(c.id)}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      刪除
                    </button>
                  )}
                </div>
              </div>
            );
          })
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

const QuickAddCampaignModal: React.FC<{
  onClose: () => void;
  onSave: (campaign: Campaign) => void;
}> = ({ onClose, onSave }) => {
  const today = new Date().toISOString().slice(0, 10);
  const [title, setTitle] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('LINE Pay');
  const [rate, setRate] = useState('5');
  const [cap, setCap] = useState('100');
  const [minSpend, setMinSpend] = useState('');
  const [endDate, setEndDate] = useState(today);
  const [merchantText, setMerchantText] = useState('');
  const [bankAccountOnly, setBankAccountOnly] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const merchants = merchantText
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const campaign: Campaign = {
      id: `custom-${Date.now()}`,
      sourceType: 'payment',
      title: title.trim(),
      bank: null,
      applicableCardIds: [],
      paymentMethods: [paymentMethod],
      fundingRequirement: bankAccountOnly ? 'bank_account_only' : 'any',
      activationType: 'coupon',
      stackable: !bankAccountOnly,
      newUserOnly: false,
      spendPeriod: { start: today, end: endDate || today },
      registration: {
        required: false,
        openAt: null,
        closeAt: null,
        quota: null,
        url: null,
        urlType: null,
        appPathHint: null,
      },
      region: ['台灣'],
      categories: merchants.length > 0 ? [] : ['一般消費'],
      merchants,
      minSpend: minSpend ? Number(minSpend) : null,
      rate: rate ? Number(rate) : 0,
      fixedReward: null,
      rewardCap: cap ? Number(cap) : null,
      rewardCurrency: '活動加碼點數/現金',
      notes: ['使用者自建快閃優惠'],
      isCustom: true,
    };

    onSave(campaign);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-3 sm:items-center">
      <div className="w-full max-w-md rounded-2xl bg-white p-4 shadow-xl dark:bg-slate-900 dark:ring-1 dark:ring-slate-700">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            10 秒快速新增活動／優惠券
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
              活動名稱 *
            </label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：LINE Pay 餐飲 5% 優惠券"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                適用支付
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {PAYMENT_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                截止日期
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                加碼 %
              </label>
              <input
                type="number"
                step="0.1"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                回饋上限
              </label>
              <input
                type="number"
                value={cap}
                onChange={(e) => setCap(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                低消門檻
              </label>
              <input
                type="number"
                value={minSpend}
                onChange={(e) => setMinSpend(e.target.value)}
                placeholder="選填"
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
              指定店家（選填，用逗號分隔；留空套用一般消費）
            </label>
            <input
              value={merchantText}
              onChange={(e) => setMerchantText(e.target.value)}
              placeholder="例如：7-ELEVEN, 星巴克"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={bankAccountOnly}
              onChange={(e) => setBankAccountOnly(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            <span>僅限銀行帳戶／錢包扣款（不與信用卡疊加）</span>
          </label>

          <button
            type="submit"
            className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            儲存活動
          </button>
        </form>
      </div>
    </div>
  );
};
