import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Campaign, PaymentMethod } from '../../types';
import { getTaipeiToday } from '../../utils/date';

const MOBILE_WALLET_OPTIONS: PaymentMethod[] = [
  'LINE Pay',
  'Pi 拍錢包',
  '街口支付',
  'icash Pay',
  '悠遊付',
];

const PAYMENT_OPTIONS: PaymentMethod[] = [
  ...MOBILE_WALLET_OPTIONS,
  'Google Pay',
  'Samsung Pay',
  '實體卡',
  '線上刷卡',
];

const CATEGORY_OPTIONS = [
  '一般消費',
  '餐飲',
  '超商',
  '網購',
  '藥妝',
  '咖啡',
  '交通',
  '旅遊',
  '百貨',
  '生活百貨',
];

interface QuickAddCampaignModalProps {
  onClose: () => void;
  onSave: (campaign: Campaign) => void;
}

export const QuickAddCampaignModal: React.FC<QuickAddCampaignModalProps> = ({
  onClose,
  onSave,
}) => {
  const today = getTaipeiToday();
  const [title, setTitle] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('LINE Pay');
  const [category, setCategory] = useState<string>('一般消費');
  const [rate, setRate] = useState('5');
  const [cap, setCap] = useState('100');
  const [minSpend, setMinSpend] = useState('');
  const [endDate, setEndDate] = useState(today);
  const [merchantText, setMerchantText] = useState('');
  const [bankAccountOnly, setBankAccountOnly] = useState(false);

  const availablePayments = bankAccountOnly
    ? MOBILE_WALLET_OPTIONS
    : PAYMENT_OPTIONS;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const merchants = merchantText
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const parsedRate = rate ? Number(rate) : 0;
    const parsedCap = cap ? Number(cap) : null;
    const parsedMinSpend = minSpend ? Number(minSpend) : null;
    const safeEndDate = endDate && endDate >= today ? endDate : today;
    const resolvedPayment = availablePayments.includes(paymentMethod)
      ? paymentMethod
      : availablePayments[0];

    const campaign: Campaign = {
      id: `custom-${Date.now()}`,
      sourceType: 'payment',
      title: title.trim(),
      bank: null,
      applicableCardIds: [],
      paymentMethods: [resolvedPayment],
      fundingRequirement: bankAccountOnly ? 'bank_account_only' : 'any',
      activationType: 'coupon',
      stackable: !bankAccountOnly,
      newUserOnly: false,
      spendPeriod: { start: today, end: safeEndDate },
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
      categories: [category],
      merchants,
      minSpend:
        parsedMinSpend !== null && Number.isFinite(parsedMinSpend) && parsedMinSpend >= 0
          ? parsedMinSpend
          : null,
      rate: Number.isFinite(parsedRate) && parsedRate >= 0 ? parsedRate : 0,
      fixedReward: null,
      rewardCap:
        parsedCap !== null && Number.isFinite(parsedCap) && parsedCap >= 0
          ? parsedCap
          : null,
      rewardCurrency: '活動加碼點數/現金',
      notes: ['使用者自建快閃優惠'],
      isCustom: true,
    };

    onSave(campaign);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-3 sm:items-center"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-4 shadow-xl dark:bg-slate-900 dark:ring-1 dark:ring-slate-700">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
          <h3
            id="quick-add-modal-title"
            className="text-sm font-bold text-slate-900 dark:text-white"
          >
            10 秒快速新增活動／優惠券
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 space-y-3 text-xs">
          <div>
            <label
              htmlFor="quick-add-title"
              className="mb-1 block font-medium text-slate-700 dark:text-slate-300"
            >
              活動名稱 *
            </label>
            <input
              id="quick-add-title"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：LINE Pay 餐飲 5% 優惠券"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label
                htmlFor="quick-add-payment"
                className="mb-1 block font-medium text-slate-700 dark:text-slate-300"
              >
                適用支付
              </label>
              <select
                id="quick-add-payment"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-xl border border-slate-200 px-2 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {availablePayments.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="quick-add-category"
                className="mb-1 block font-medium text-slate-700 dark:text-slate-300"
              >
                消費分類
              </label>
              <select
                id="quick-add-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-2 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {CATEGORY_OPTIONS.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="quick-add-end-date"
                className="mb-1 block font-medium text-slate-700 dark:text-slate-300"
              >
                截止日期
              </label>
              <input
                id="quick-add-end-date"
                type="date"
                min={today}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-2 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label
                htmlFor="quick-add-rate"
                className="mb-1 block font-medium text-slate-700 dark:text-slate-300"
              >
                加碼 %
              </label>
              <input
                id="quick-add-rate"
                type="number"
                step="0.1"
                min={0}
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="quick-add-cap"
                className="mb-1 block font-medium text-slate-700 dark:text-slate-300"
              >
                回饋上限
              </label>
              <input
                id="quick-add-cap"
                type="number"
                min={0}
                value={cap}
                onChange={(e) => setCap(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="quick-add-min-spend"
                className="mb-1 block font-medium text-slate-700 dark:text-slate-300"
              >
                低消門檻
              </label>
              <input
                id="quick-add-min-spend"
                type="number"
                min={0}
                value={minSpend}
                onChange={(e) => setMinSpend(e.target.value)}
                placeholder="選填"
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="quick-add-merchants"
              className="mb-1 block font-medium text-slate-700 dark:text-slate-300"
            >
              指定店家（選填，用逗號分隔；留空套用所選分類）
            </label>
            <input
              id="quick-add-merchants"
              value={merchantText}
              onChange={(e) => setMerchantText(e.target.value)}
              placeholder="例如：7-ELEVEN, 星巴克"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={bankAccountOnly}
              onChange={(e) => {
                const checked = e.target.checked;
                setBankAccountOnly(checked);
                if (checked && !MOBILE_WALLET_OPTIONS.includes(paymentMethod)) {
                  setPaymentMethod('LINE Pay');
                }
              }}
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
