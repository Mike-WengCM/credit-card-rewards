import { useMemo, useState } from 'react';
import { Bell, CreditCard as CardIcon, Search } from 'lucide-react';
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

const cards = cardsData as CreditCard[];
const merchants = merchantsData as Merchant[];
const baseCampaigns = campaignsData as Campaign[];

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('search');
  const [campaignStates, setCampaignStates] = useState<
    Record<string, CampaignUserStatus>
  >(() => loadCampaignStates());
  const [customCampaigns, setCustomCampaigns] = useState<Campaign[]>(() =>
    loadCustomCampaigns()
  );

  const allCampaigns = useMemo(
    () => [...customCampaigns, ...baseCampaigns],
    [customCampaigns]
  );

  const pendingCount = useMemo(
    () =>
      allCampaigns.filter(
        (c) =>
          c.registration.required &&
          (campaignStates[c.id] ?? 'pending') === 'pending'
      ).length,
    [allCampaigns, campaignStates]
  );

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
    <div className="mx-auto flex min-h-screen max-w-xl flex-col bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-base font-extrabold tracking-tight text-slate-900">
              刷哪張？信用卡回饋查詢
            </h1>
            <p className="text-[11px] text-slate-500">
              11 張卡 · 7 種行動支付 · 活動登錄疊加
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
            離線可用
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-3.5 pt-4 pb-20">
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
      <nav className="fixed bottom-0 left-0 right-0 z-30 mx-auto max-w-xl border-t border-slate-200 bg-white/95 backdrop-blur">
        <div className="grid grid-cols-3">
          <button
            type="button"
            onClick={() => setActiveTab('search')}
            className={`flex flex-col items-center py-2.5 text-xs font-medium ${
              activeTab === 'search' ? 'text-slate-900' : 'text-slate-400'
            }`}
          >
            <Search className="mb-0.5 h-5 w-5" />
            3 秒查詢
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('campaigns')}
            className={`relative flex flex-col items-center py-2.5 text-xs font-medium ${
              activeTab === 'campaigns' ? 'text-slate-900' : 'text-slate-400'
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
              activeTab === 'cards' ? 'text-slate-900' : 'text-slate-400'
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
