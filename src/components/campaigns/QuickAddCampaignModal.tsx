import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { Campaign, CreditCard, PaymentMethod } from '../../types';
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

const BASE_CATEGORY_OPTIONS = [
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

const REGION_OPTIONS = ['台灣', '日本', '韓國', '海外'];

interface QuickAddCampaignModalProps {
  cards: CreditCard[];
  initialCampaign?: Campaign | null;
  onClose: () => void;
  onSave: (campaign: Campaign) => void;
}

interface FormErrors {
  title?: string;
  endDate?: string;
}

export const QuickAddCampaignModal: React.FC<QuickAddCampaignModalProps> = ({
  cards,
  initialCampaign = null,
  onClose,
  onSave,
}) => {
  const today = getTaipeiToday();
  const isEditing = Boolean(initialCampaign);
  const startDate = initialCampaign?.spendPeriod.start ?? today;

  const hasInitialAdvanced = Boolean(
    initialCampaign &&
      ((initialCampaign.region[0] && initialCampaign.region[0] !== '台灣') ||
        (initialCampaign.minSpend !== null && initialCampaign.minSpend > 0) ||
        initialCampaign.applicableCardIds.length > 0 ||
        initialCampaign.merchants.length > 0 ||
        initialCampaign.fundingRequirement === 'bank_account_only')
  );

  const [title, setTitle] = useState(initialCampaign?.title ?? '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    initialCampaign?.paymentMethods[0] ?? 'LINE Pay'
  );
  const [category, setCategory] = useState<string>(
    initialCampaign?.categories[0] ?? '一般消費'
  );
  const [region, setRegion] = useState<string>(
    initialCampaign?.region[0] ?? '台灣'
  );
  const [rewardType, setRewardType] = useState<'rate' | 'fixed'>(
    initialCampaign?.fixedReward !== null &&
      initialCampaign?.fixedReward !== undefined &&
      initialCampaign.rate === null
      ? 'fixed'
      : 'rate'
  );
  const [rate, setRate] = useState(
    initialCampaign?.rate !== null && initialCampaign?.rate !== undefined
      ? String(initialCampaign.rate)
      : '5'
  );
  const [fixedReward, setFixedReward] = useState(
    initialCampaign?.fixedReward !== null &&
      initialCampaign?.fixedReward !== undefined
      ? String(initialCampaign.fixedReward)
      : '50'
  );
  const [cap, setCap] = useState(
    initialCampaign?.rewardCap !== null &&
      initialCampaign?.rewardCap !== undefined
      ? String(initialCampaign.rewardCap)
      : '100'
  );
  const [minSpend, setMinSpend] = useState(
    initialCampaign?.minSpend !== null &&
      initialCampaign?.minSpend !== undefined
      ? String(initialCampaign.minSpend)
      : ''
  );
  const [endDate, setEndDate] = useState(
    initialCampaign?.spendPeriod.end ?? today
  );
  const [merchantText, setMerchantText] = useState(
    initialCampaign?.merchants.join(', ') ?? ''
  );
  const [applicableCardId, setApplicableCardId] = useState<string>(
    initialCampaign?.applicableCardIds[0] ?? ''
  );
  const [requiresRegistration, setRequiresRegistration] = useState<boolean>(
    initialCampaign?.registration.required ?? false
  );
  const [bankAccountOnly, setBankAccountOnly] = useState<boolean>(
    initialCampaign?.fundingRequirement === 'bank_account_only'
  );
  const [showAdvanced, setShowAdvanced] = useState<boolean>(hasInitialAdvanced);
  const [errors, setErrors] = useState<FormErrors>({});

  const categoryOptions = useMemo(() => {
    if (!category || BASE_CATEGORY_OPTIONS.includes(category)) {
      return BASE_CATEGORY_OPTIONS;
    }
    return [category, ...BASE_CATEGORY_OPTIONS];
  }, [category]);

  const availablePayments = bankAccountOnly
    ? MOBILE_WALLET_OPTIONS
    : PAYMENT_OPTIONS;

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: FormErrors = {};

    if (!title.trim()) {
      nextErrors.title = '請輸入活動名稱';
    }
    if (!endDate || endDate < startDate) {
      nextErrors.endDate = `截止日期不可早於 ${startDate}`;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});

    const merchants = merchantText
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const parsedRate = rate ? Number(rate) : 0;
    const parsedFixed = fixedReward ? Number(fixedReward) : 0;
    const parsedCap = cap ? Number(cap) : null;
    const parsedMinSpend = minSpend ? Number(minSpend) : null;
    const resolvedPayment = availablePayments.includes(paymentMethod)
      ? paymentMethod
      : availablePayments[0];
    const selectedCard =
      !bankAccountOnly && applicableCardId
        ? cards.find((c) => c.id === applicableCardId) ?? null
        : null;

    const campaign: Campaign = {
      id: initialCampaign?.id ?? `custom-${Date.now()}`,
      sourceType: selectedCard ? 'combo' : 'payment',
      title: title.trim(),
      bank: selectedCard ? selectedCard.bank : null,
      applicableCardIds: selectedCard ? [selectedCard.id] : [],
      paymentMethods: [resolvedPayment],
      fundingRequirement: bankAccountOnly
        ? 'bank_account_only'
        : selectedCard
        ? 'credit_card'
        : 'any',
      activationType: requiresRegistration ? 'register' : 'coupon',
      stackable: !bankAccountOnly,
      newUserOnly: false,
      spendPeriod: { start: startDate, end: endDate },
      registration: {
        required: requiresRegistration,
        openAt: initialCampaign?.registration.openAt ?? null,
        closeAt: requiresRegistration ? `${endDate}T23:59:59+08:00` : null,
        recurrenceRule: initialCampaign?.registration.recurrenceRule ?? null,
        quota: initialCampaign?.registration.quota ?? null,
        url: initialCampaign?.registration.url ?? null,
        infoUrl: initialCampaign?.registration.infoUrl ?? null,
        urlType: initialCampaign?.registration.urlType ?? null,
        appPathHint: initialCampaign?.registration.appPathHint ?? null,
      },
      region: [region],
      categories: [category],
      merchants,
      minSpend:
        parsedMinSpend !== null &&
        Number.isFinite(parsedMinSpend) &&
        parsedMinSpend >= 0
          ? parsedMinSpend
          : null,
      rate:
        rewardType === 'rate' && Number.isFinite(parsedRate) && parsedRate >= 0
          ? parsedRate
          : null,
      fixedReward:
        rewardType === 'fixed' &&
        Number.isFinite(parsedFixed) &&
        parsedFixed >= 0
          ? parsedFixed
          : null,
      rewardCap:
        rewardType === 'rate' &&
        parsedCap !== null &&
        Number.isFinite(parsedCap) &&
        parsedCap >= 0
          ? parsedCap
          : null,
      rewardCurrency: selectedCard
        ? selectedCard.rewardCurrency
        : '活動加碼點數/現金',
      notes:
        initialCampaign?.notes && initialCampaign.notes.length > 0
          ? initialCampaign.notes
          : ['使用者自建快閃優惠'],
      isCustom: true,
    };

    onSave(campaign);
  };

  const advancedActiveParts: string[] = [];
  if (region !== '台灣') advancedActiveParts.push(region);
  if (minSpend) advancedActiveParts.push(`低消 ${minSpend}`);
  if (applicableCardId) advancedActiveParts.push('已限卡');
  if (merchantText.trim()) advancedActiveParts.push('已填店家');
  if (bankAccountOnly) advancedActiveParts.push('僅帳戶');
  const advancedSummary =
    advancedActiveParts.length > 0
      ? advancedActiveParts.join(' · ')
      : '地區 / 低消 / 限定卡 / 店家';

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
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-xl dark:bg-slate-900 dark:ring-1 dark:ring-slate-700">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
          <h3
            id="quick-add-modal-title"
            className="text-base font-bold text-slate-900 dark:text-white"
          >
            {isEditing ? '編輯自建活動／優惠券' : '10 秒快速新增活動／優惠券'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-3 space-y-3 text-xs">
          {/* Title */}
          <div>
            <label
              htmlFor="quick-add-title"
              className="mb-1 block font-medium text-slate-800 dark:text-slate-200"
            >
              活動名稱 *
            </label>
            <input
              id="quick-add-title"
              autoFocus
              value={title}
              aria-invalid={Boolean(errors.title)}
              aria-describedby={errors.title ? 'quick-add-title-error' : undefined}
              onChange={(e) => {
                setTitle(e.target.value);
                if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
              }}
              placeholder="例如：LINE Pay 餐飲 5% 優惠券"
              className={`min-h-[44px] w-full rounded-xl border px-3 py-2 text-base focus:outline-none sm:text-sm dark:bg-slate-800 dark:text-white ${
                errors.title
                  ? 'border-rose-500 ring-1 ring-rose-500/40 dark:border-rose-400'
                  : 'border-slate-200 focus:border-slate-900 dark:border-slate-700 dark:focus:border-emerald-400'
              }`}
            />
            {errors.title && (
              <p
                id="quick-add-title-error"
                role="alert"
                className="mt-1 text-xs font-medium text-rose-700 dark:text-rose-400"
              >
                {errors.title}
              </p>
            )}
          </div>

          {/* Payment + Category */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="quick-add-payment"
                className="mb-1 block font-medium text-slate-800 dark:text-slate-200"
              >
                適用支付
              </label>
              <select
                id="quick-add-payment"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                className="mb-1 block font-medium text-slate-800 dark:text-slate-200"
              >
                消費分類
              </label>
              <select
                id="quick-add-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Reward Type + Values */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-medium text-slate-800 dark:text-slate-200">
                回饋方式
              </span>
              <div
                role="group"
                aria-label="回饋計算方式"
                className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800"
              >
                <button
                  type="button"
                  aria-pressed={rewardType === 'rate'}
                  onClick={() => setRewardType('rate')}
                  className={`min-h-[32px] rounded-md px-2.5 text-xs font-medium transition ${
                    rewardType === 'rate'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  百分比 %
                </button>
                <button
                  type="button"
                  aria-pressed={rewardType === 'fixed'}
                  onClick={() => setRewardType('fixed')}
                  className={`min-h-[32px] rounded-md px-2.5 text-xs font-medium transition ${
                    rewardType === 'fixed'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  固定金額 NT$
                </button>
              </div>
            </div>

            {rewardType === 'rate' ? (
              <div className="grid grid-cols-2 gap-2.5">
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
                    inputMode="decimal"
                    step="0.1"
                    min={0}
                    value={rate}
                    onChange={(e) => setRate(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="quick-add-cap"
                    className="mb-1 block font-medium text-slate-700 dark:text-slate-300"
                  >
                    回饋上限（點/元）
                  </label>
                  <input
                    id="quick-add-cap"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={cap}
                    onChange={(e) => setCap(e.target.value)}
                    placeholder="選填"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label
                  htmlFor="quick-add-fixed"
                  className="mb-1 block font-medium text-slate-700 dark:text-slate-300"
                >
                  固定回饋／折抵金額（NT$）
                </label>
                <input
                  id="quick-add-fixed"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={fixedReward}
                  onChange={(e) => setFixedReward(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            )}
          </div>

          {/* End Date */}
          <div>
            <label
              htmlFor="quick-add-end-date"
              className="mb-1 block font-medium text-slate-800 dark:text-slate-200"
            >
              截止日期
            </label>
            <input
              id="quick-add-end-date"
              type="date"
              min={startDate}
              value={endDate}
              aria-invalid={Boolean(errors.endDate)}
              aria-describedby={errors.endDate ? 'quick-add-end-error' : undefined}
              onChange={(e) => {
                setEndDate(e.target.value);
                if (errors.endDate) {
                  setErrors((prev) => ({ ...prev, endDate: undefined }));
                }
              }}
              className={`min-h-[44px] w-full rounded-xl border px-3 py-2 text-base focus:outline-none sm:text-sm dark:bg-slate-800 dark:text-white ${
                errors.endDate
                  ? 'border-rose-500 ring-1 ring-rose-500/40 dark:border-rose-400'
                  : 'border-slate-200 focus:border-slate-900 dark:border-slate-700 dark:focus:border-emerald-400'
              }`}
            />
            {errors.endDate && (
              <p
                id="quick-add-end-error"
                role="alert"
                className="mt-1 text-xs font-medium text-rose-700 dark:text-rose-400"
              >
                {errors.endDate}
              </p>
            )}
          </div>

          {/* Primary Checkbox Row (44px+ touch area) */}
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2 text-slate-800 dark:bg-slate-800/60 dark:text-slate-200">
            <input
              type="checkbox"
              checked={requiresRegistration}
              onChange={(e) => setRequiresRegistration(e.target.checked)}
              className="h-4 w-4 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 dark:border-slate-600 dark:bg-slate-800"
            />
            <span>需要登錄／先領券（列入待登錄提醒與日曆匯出）</span>
          </label>

          {/* Collapsible Advanced Conditions */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
              className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/70"
            >
              <span className="truncate">
                進階條件（選填 · {advancedSummary}）
              </span>
              {showAdvanced ? (
                <ChevronUp className="h-4 w-4 shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0" />
              )}
            </button>

            {showAdvanced && (
              <div className="space-y-3 border-t border-slate-200 p-3 dark:border-slate-700">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="quick-add-region"
                      className="mb-1 block font-medium text-slate-700 dark:text-slate-300"
                    >
                      消費地區
                    </label>
                    <select
                      id="quick-add-region"
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {REGION_OPTIONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="quick-add-min-spend"
                      className="mb-1 block font-medium text-slate-700 dark:text-slate-300"
                    >
                      低消門檻（NT$）
                    </label>
                    <input
                      id="quick-add-min-spend"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={minSpend}
                      onChange={(e) => setMinSpend(e.target.value)}
                      placeholder="選填"
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                {!bankAccountOnly && (
                  <div>
                    <label
                      htmlFor="quick-add-card"
                      className="mb-1 block font-medium text-slate-700 dark:text-slate-300"
                    >
                      限定信用卡（選填）
                    </label>
                    <select
                      id="quick-add-card"
                      value={applicableCardId}
                      onChange={(e) => setApplicableCardId(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <option value="">不限信用卡（依所選支付疊加）</option>
                      {cards.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.bank} {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="quick-add-merchants"
                    className="mb-1 block font-medium text-slate-700 dark:text-slate-300"
                  >
                    指定店家（選填，逗號分隔；留空套用所選分類）
                  </label>
                  <input
                    id="quick-add-merchants"
                    value={merchantText}
                    onChange={(e) => setMerchantText(e.target.value)}
                    placeholder="例如：7-ELEVEN, 星巴克"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-base focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={bankAccountOnly}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setBankAccountOnly(checked);
                      if (checked) {
                        setApplicableCardId('');
                        if (!MOBILE_WALLET_OPTIONS.includes(paymentMethod)) {
                          setPaymentMethod('LINE Pay');
                        }
                      }
                    }}
                    className="h-4 w-4 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 dark:border-slate-600 dark:bg-slate-800"
                  />
                  <span>僅限銀行帳戶／錢包扣款（不與信用卡疊加）</span>
                </label>
              </div>
            )}
          </div>

          <button
            type="submit"
            className="min-h-[48px] w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {isEditing ? '儲存變更' : '儲存活動'}
          </button>
        </form>
      </div>
    </div>
  );
};
