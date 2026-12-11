import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CreditCard as CardIcon, Moon, RefreshCw, Search, Sun } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';
import cardsData from '../data/cards.json';
import merchantsData from '../data/merchants.json';
import campaignsData from '../data/campaigns.json';
import {
  Campaign,
  CampaignUserStatus,
  CreditCard,
  Merchant,
} from './types';
import {
  loadCampaignStates,
  loadCustomCampaigns,
  saveCampaignStates,
  saveCustomCampaigns,
} from './utils/storage';
import { SearchView } from './components/SearchView';
import { CampaignHubView } from './components/CampaignHubView';
import { CardsView } from './components/CardsView';

type TabKey = 'search' | 'campaigns' | 'cards';

const THEME_KEY = 'ccr_theme_v1';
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
  const [isDark, setIsDark] = useState<boolean>(() => getInitialDark());
  const [campaignStates, setCampaignStates] = useState<
    Record<string, CampaignUserStatus>
  >(() => loadCampaignStates());
  const [customCampaigns, setCustomCampaigns] = useState<Campaign[]>(() =>
    loadCustomCampaigns()
  );
  const [needRefresh, setNeedRefresh] = useState(false);
  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    try {
      updateSWRef.current = registerSW({
        onNeedRefresh() {
          setNeedRefresh(true);
        },
      });
    } catch {
      // ignore SW registration errors in unsupported environments
    }
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  const allCampaigns = useMemo(
    () => [...customCampaigns, ...baseCampaigns],
    [customCampaigns]
  );

  const pendingCount = useMemo(() => {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    return allCampaigns.filter(
      (c) =>
        !c.newUserOnly &&
        c.spendPeriod.end >= today &&
        c.registration.required &&
        (campaignStates[c.id] ?? 'pending') === 'pending'
    ).length;
  }, [allCampaigns, campaignStates]);

  const handleUpdateStatus = (id: string, status: CampaignUserStatus) => {
    const next = { ...campaignStates, [id]: status };
    setCampaignStates(next);
    saveCampaignStates(next);
  };

  const handleAddCustomCampaign = (camp: Campaign) => {
    const next = [camp, ...customCampaigns];
    setCustomCampaigns(next);
    saveCustomCampaigns(next);
  };

  const handleDeleteCustomCampaign = (id: string) => {
    const next = customCampaigns.filter((c) => c.id !== id);
    setCustomCampaigns(next);
    saveCustomCampaigns(next);
  };

  const handleImportAll = (
    states: Record<string, CampaignUserStatus>,
    customs: Campaign[]
  ) => {
    setCampaignStates(states);
    setCustomCampaigns(customs);
  };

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
              11 張卡 · 7 種行動支付 · 更新 {typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              離線可用
            </span>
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

      {/* Main Content */}
      <main className="flex-1 px-3.5 pt-4 pb-20">
        {needRefresh && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-sky-600 px-3.5 py-2.5 text-xs font-medium text-white shadow-sm">
            <span>發現新版本信用卡／活動資料，請重新整理套用。</span>
            <button
              type="button"
              onClick={() => updateSWRef.current?.(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-semibold text-sky-700 hover:bg-sky-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              立即更新
            </button>
          </div>
        )}
        {activeTab === 'search' && (
          <SearchView
            cards={cards}
            merchants={merchants}
            campaigns={allCampaigns}
            campaignStates={campaignStates}
          />
        )}
        {activeTab === 'campaigns' && (
          <CampaignHubView
            campaigns={allCampaigns}
            campaignStates={campaignStates}
            onUpdateStatus={handleUpdateStatus}
            onAddCustomCampaign={handleAddCustomCampaign}
            onDeleteCustomCampaign={handleDeleteCustomCampaign}
            onImportAll={handleImportAll}
          />
        )}
        {activeTab === 'cards' && <CardsView cards={cards} />}
      </main>

      {/* Bottom Tab Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 mx-auto max-w-xl border-t border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="grid grid-cols-3">
          <button
            type="button"
            onClick={() => setActiveTab('search')}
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
