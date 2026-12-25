import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  CreditCard as CardIcon,
  Moon,
  RefreshCw,
  Search,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';
import cardsData from '../data/cards.json';
import merchantsData from '../data/merchants.json';
import campaignsData from '../data/campaigns.json';
import {
  Campaign,
  CampaignUserStatus,
  CreditCard,
  Merchant,
  PaymentMethod,
} from './types';
import {
  getCampaignPeriodKey,
  getCardAllRules,
  getTaipeiToday,
  resetStaleCampaignStates,
} from './utils/date';
import {
  loadCampaignStatePeriods,
  loadCampaignStates,
  loadCustomCampaigns,
  loadDisabledCardIds,
  saveCampaignStatePeriods,
  saveCampaignStates,
  saveCustomCampaigns,
  saveDisabledCardIds,
} from './utils/storage';
import { SearchView } from './components/SearchView';
import { CampaignHubView, ImportedBackupPayload } from './components/CampaignHubView';
import { CardsView } from './components/CardsView';

type TabKey = 'search' | 'campaigns' | 'cards';

interface ToastMessage {
  id: number;
  type: 'success' | 'error';
  text: string;
}

const THEME_KEY = 'ccr_theme_v1';
const NON_MOBILE_PAYMENTS = new Set<PaymentMethod>(['實體卡', '線上刷卡']);

const cards = cardsData as CreditCard[];
const merchants = merchantsData as Merchant[];
const baseCampaigns = campaignsData as Campaign[];

function getInitialDark(): boolean {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  } catch {
    return false;
  }
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('search');
  const [today, setToday] = useState<string>(() => getTaipeiToday());
  const [isDark, setIsDark] = useState<boolean>(() => getInitialDark());
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [campaignStates, setCampaignStates] = useState<
    Record<string, CampaignUserStatus>
  >(() => loadCampaignStates());
  const [campaignStatePeriods, setCampaignStatePeriods] = useState<
    Record<string, string>
  >(() => loadCampaignStatePeriods());
  const [customCampaigns, setCustomCampaigns] = useState<Campaign[]>(() =>
    loadCustomCampaigns()
  );
  const [disabledCardIds, setDisabledCardIds] = useState<string[]>(() =>
    loadDisabledCardIds()
  );
  const [focusedCampaignId, setFocusedCampaignId] = useState<string | null>(null);
  const [backupRevision, setBackupRevision] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [needRefresh, setNeedRefresh] = useState(false);
  const [needRefreshDismissed, setNeedRefreshDismissed] = useState(false);
  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const swRegistrationRef = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), type, text });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3500);
  }, []);

  useEffect(() => {
    try {
      updateSWRef.current = registerSW({
        onNeedRefresh() {
          setNeedRefresh(true);
          setNeedRefreshDismissed(false);
        },
        onOfflineReady() {
          showToast('success', '離線快取已就緒，無網路也能查詢');
        },
        onRegisteredSW(_swUrl, registration) {
          swRegistrationRef.current = registration;
        },
      });
    } catch {
      // ignore SW registration errors in unsupported environments
    }
  }, [showToast]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0f172a' : '#f8fafc');
    }
    try {
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    const syncTodayAndSW = () => {
      const current = getTaipeiToday();
      setToday((prev) => (prev === current ? prev : current));
      swRegistrationRef.current?.update().catch(() => {
        // ignore offline update check errors
      });
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncTodayAndSW();
      }
    };
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', syncTodayAndSW);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', syncTodayAndSW);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const allCampaigns = useMemo(
    () => [...customCampaigns, ...baseCampaigns],
    [customCampaigns]
  );

  const disabledCardIdSet = useMemo(
    () => new Set(disabledCardIds),
    [disabledCardIds]
  );

  const activeCards = useMemo(
    () => cards.filter((c) => !disabledCardIdSet.has(c.id)),
    [disabledCardIdSet]
  );

  useEffect(() => {
    const result = resetStaleCampaignStates(
      allCampaigns,
      campaignStates,
      campaignStatePeriods,
      today
    );
    if (result.statesChanged) {
      setCampaignStates(result.states);
      saveCampaignStates(result.states);
    }
    if (result.periodsChanged) {
      setCampaignStatePeriods(result.periods);
      saveCampaignStatePeriods(result.periods);
    }
  }, [allCampaigns, campaignStates, campaignStatePeriods, today]);

  const mobilePaymentCount = useMemo(() => {
    const pms = new Set<PaymentMethod>();
    for (const card of cards) {
      for (const rule of getCardAllRules(card)) {
        for (const pm of rule.paymentMethods) {
          if (!NON_MOBILE_PAYMENTS.has(pm)) pms.add(pm);
        }
      }
    }
    for (const camp of baseCampaigns) {
      for (const pm of camp.paymentMethods) {
        if (!NON_MOBILE_PAYMENTS.has(pm)) pms.add(pm);
      }
    }
    return pms.size;
  }, []);

  const pendingCount = useMemo(() => {
    return allCampaigns.filter(
      (c) =>
        !c.newUserOnly &&
        c.spendPeriod.end >= today &&
        c.registration.required &&
        (campaignStates[c.id] ?? 'pending') === 'pending'
    ).length;
  }, [allCampaigns, campaignStates, today]);

  const handleUpdateStatus = useCallback(
    (id: string, status: CampaignUserStatus) => {
      setCampaignStates((prev) => {
        const next = { ...prev, [id]: status };
        saveCampaignStates(next);
        return next;
      });
      const target = allCampaigns.find((c) => c.id === id);
      const periodKey = target ? getCampaignPeriodKey(target, today) : null;
      setCampaignStatePeriods((prev) => {
        const next = { ...prev };
        if (status === 'pending' || !periodKey) {
          if (!(id in next)) return prev;
          delete next[id];
        } else {
          if (next[id] === periodKey) return prev;
          next[id] = periodKey;
        }
        saveCampaignStatePeriods(next);
        return next;
      });
      if (status === 'registered' && target) {
        showToast('success', `已標記「${target.title}」為已登錄`);
      }
    },
    [allCampaigns, showToast, today]
  );

  const handleAddCustomCampaign = useCallback(
    (camp: Campaign) => {
      setCustomCampaigns((prev) => {
        const next = [camp, ...prev];
        saveCustomCampaigns(next);
        return next;
      });
      showToast('success', `已新增「${camp.title}」`);
    },
    [showToast]
  );

  const handleUpdateCustomCampaign = useCallback(
    (camp: Campaign) => {
      setCustomCampaigns((prev) => {
        const next = prev.map((c) => (c.id === camp.id ? camp : c));
        saveCustomCampaigns(next);
        return next;
      });
      showToast('success', `已更新「${camp.title}」`);
    },
    [showToast]
  );

  const handleDeleteCustomCampaign = useCallback(
    (id: string) => {
      setCustomCampaigns((prev) => {
        const next = prev.filter((c) => c.id !== id);
        saveCustomCampaigns(next);
        return next;
      });
      setCampaignStates((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        saveCampaignStates(next);
        return next;
      });
      setCampaignStatePeriods((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        saveCampaignStatePeriods(next);
        return next;
      });
      showToast('success', '已刪除自建活動');
    },
    [showToast]
  );

  const handleToggleCardDisabled = useCallback(
    (cardId: string) => {
      const target = cards.find((c) => c.id === cardId);
      setDisabledCardIds((prev) => {
        const isDisabled = prev.includes(cardId);
        const next = isDisabled
          ? prev.filter((id) => id !== cardId)
          : [...prev, cardId];
        saveDisabledCardIds(next);
        if (target) {
          showToast(
            'success',
            isDisabled
              ? `已啟用「${target.bank} ${target.name}」參與比價`
              : `已隱藏「${target.bank} ${target.name}」`
          );
        }
        return next;
      });
    },
    [showToast]
  );

  const handleOpenCampaign = useCallback((campaignId?: string) => {
    setFocusedCampaignId(campaignId ?? null);
    setActiveTab('campaigns');
  }, []);

  const handleImportAll = useCallback(
    (payload: ImportedBackupPayload) => {
      const merged = [...payload.customCampaigns, ...baseCampaigns];
      const nextPeriods: Record<string, string> = {};
      if (payload.campaignStatePeriods) {
        Object.assign(nextPeriods, payload.campaignStatePeriods);
      } else {
        for (const c of merged) {
          const st = payload.campaignStates[c.id];
          if (st === 'registered' || st === 'skipped') {
            const pk = getCampaignPeriodKey(c, today);
            if (pk) nextPeriods[c.id] = pk;
          }
        }
      }
      setCampaignStates(payload.campaignStates);
      setCampaignStatePeriods(nextPeriods);
      saveCampaignStatePeriods(nextPeriods);
      setCustomCampaigns(payload.customCampaigns);
      if (payload.disabledCardIds) {
        setDisabledCardIds(payload.disabledCardIds);
      }
      setBackupRevision((r) => r + 1);
      showToast('success', '備份匯入成功！');
    },
    [showToast, today]
  );

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
              刷哪張？信用卡回饋查詢
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {activeCards.length}/{cards.length} 張卡 · {mobilePaymentCount} 種行動支付 · 更新{' '}
              {typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isOnline ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                離線可用
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                <WifiOff className="h-3 w-3" />
                離線中
              </span>
            )}
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label={isDark ? '切換為淺色模式' : '切換為深色模式'}
              className="rounded-full border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 top-16 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium text-white shadow-lg ring-1 ring-black/10 transition-all"
          style={{
            backgroundColor: toast.type === 'success' ? '#059669' : '#e11d48',
          }}
        >
          <span className="inline-flex items-center gap-1.5">
            {toast.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            {toast.text}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="關閉通知"
            className="rounded-full p-0.5 hover:bg-white/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="pb-main-safe flex-1 px-3.5 pt-3.5">
        {needRefresh && !needRefreshDismissed && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-sky-600 px-3.5 py-2.5 text-xs font-medium text-white shadow-sm">
            <span>發現新版本信用卡／活動資料，請重新整理套用。</span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => updateSWRef.current?.(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-semibold text-sky-700 hover:bg-sky-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                立即更新
              </button>
              <button
                type="button"
                onClick={() => setNeedRefreshDismissed(true)}
                aria-label="稍後更新"
                className="rounded-lg px-1.5 py-1 text-sky-100 hover:bg-sky-500/40"
              >
                稍後
              </button>
            </div>
          </div>
        )}

        <div className={activeTab === 'search' ? '' : 'hidden'}>
          <SearchView
            cards={activeCards}
            disabledCardCount={disabledCardIds.length}
            merchants={merchants}
            campaigns={allCampaigns}
            campaignStates={campaignStates}
            today={today}
            backupRevision={backupRevision}
            onUpdateCampaignStatus={handleUpdateStatus}
            onOpenCampaign={handleOpenCampaign}
            onOpenCardsTab={() => setActiveTab('cards')}
          />
        </div>

        {activeTab === 'campaigns' && (
          <CampaignHubView
            cards={cards}
            campaigns={allCampaigns}
            campaignStates={campaignStates}
            today={today}
            focusedCampaignId={focusedCampaignId}
            onClearFocusedCampaign={() => setFocusedCampaignId(null)}
            onUpdateStatus={handleUpdateStatus}
            onAddCustomCampaign={handleAddCustomCampaign}
            onUpdateCustomCampaign={handleUpdateCustomCampaign}
            onDeleteCustomCampaign={handleDeleteCustomCampaign}
            onImportAll={handleImportAll}
            onNotify={showToast}
          />
        )}

        {activeTab === 'cards' && (
          <CardsView
            cards={cards}
            disabledCardIds={disabledCardIds}
            today={today}
            onToggleCardDisabled={handleToggleCardDisabled}
          />
        )}
      </main>

      {/* Bottom Tab Navigation */}
      <nav
        aria-label="主導覽列"
        className="pb-safe-nav fixed bottom-0 left-0 right-0 z-30 mx-auto max-w-xl border-t border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95"
      >
        <div className="grid grid-cols-3">
          <button
            type="button"
            onClick={() => setActiveTab('search')}
            aria-current={activeTab === 'search' ? 'page' : undefined}
            className={`flex flex-col items-center py-2.5 text-xs font-medium ${
              activeTab === 'search'
                ? 'text-slate-900 dark:text-white'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            <Search className="mb-0.5 h-5 w-5" />
            3 秒查詢
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('campaigns')}
            aria-current={activeTab === 'campaigns' ? 'page' : undefined}
            className={`relative flex flex-col items-center py-2.5 text-xs font-medium ${
              activeTab === 'campaigns'
                ? 'text-slate-900 dark:text-white'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            <div className="relative">
              <Bell className="mb-0.5 h-5 w-5" />
              {pendingCount > 0 && (
                <span className="absolute -right-2 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {pendingCount}
                </span>
              )}
            </div>
            活動登錄
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cards')}
            aria-current={activeTab === 'cards' ? 'page' : undefined}
            className={`flex flex-col items-center py-2.5 text-xs font-medium ${
              activeTab === 'cards'
                ? 'text-slate-900 dark:text-white'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            <CardIcon className="mb-0.5 h-5 w-5" />
            卡片總覽
          </button>
        </div>
      </nav>
    </div>
  );
}

export default App;
