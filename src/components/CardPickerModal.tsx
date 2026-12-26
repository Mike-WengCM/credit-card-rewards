import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { CreditCard } from '../types';

interface CardPickerModalProps {
  cards: CreditCard[];
  disabledCardIds: string[];
  isOnboarding?: boolean;
  onClose: () => void;
  onSave: (nextDisabledCardIds: string[]) => void;
}

export const CardPickerModal: React.FC<CardPickerModalProps> = ({
  cards,
  disabledCardIds,
  isOnboarding = false,
  onClose,
  onSave,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    const disabled = new Set(disabledCardIds);
    return new Set(cards.filter((c) => !disabled.has(c.id)).map((c) => c.id));
  });

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const bankGroups = useMemo(() => {
    const map = new Map<string, CreditCard[]>();
    for (const card of cards) {
      const list = map.get(card.bank);
      if (list) {
        list.push(card);
      } else {
        map.set(card.bank, [card]);
      }
    }
    return Array.from(map.entries());
  }, [cards]);

  const allSelected = selectedIds.size === cards.length && cards.length > 0;

  const handleToggleCard = (cardId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) {
        next.delete(cardId);
      } else {
        next.add(cardId);
      }
      return next;
    });
  };

  const handleToggleAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(cards.map((c) => c.id)));
    }
  };

  const handleConfirm = () => {
    const nextDisabled = cards
      .filter((c) => !selectedIds.has(c.id))
      .map((c) => c.id);
    onSave(nextDisabled);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-picker-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-3 sm:items-center"
    >
      <div className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-xl dark:bg-slate-900 dark:ring-1 dark:ring-slate-700">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3.5 dark:border-slate-800">
          <div>
            <h3
              id="card-picker-modal-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              {isOnboarding ? '選擇你持有的信用卡' : '快速勾選持有卡片'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              只比價你勾選的卡片，之後可隨時調整（已選 {selectedIds.size}/{cards.length} 張）
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Select All Bar */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2 dark:border-slate-800 dark:bg-slate-800/50">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
            未勾選的卡片將暫時隱藏，不參與首頁推薦
          </span>
          <button
            type="button"
            onClick={handleToggleAll}
            className="min-h-[36px] shrink-0 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {allSelected ? '取消全選' : '全選'}
          </button>
        </div>

        {/* Scrollable Card Groups */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3">
          {bankGroups.map(([bank, bankCards]) => (
            <section key={bank}>
              <h4 className="mb-1.5 text-xs font-bold text-slate-600 dark:text-slate-400">
                {bank}（{bankCards.length} 張）
              </h4>
              <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                {bankCards.map((card) => {
                  const checked = selectedIds.has(card.id);
                  return (
                    <label
                      key={card.id}
                      className={`flex min-h-[48px] cursor-pointer items-center gap-3 px-3.5 py-2.5 transition ${
                        checked
                          ? 'bg-emerald-50/50 dark:bg-emerald-950/20'
                          : 'bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleCard(card.id)}
                        className="h-5 w-5 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 dark:border-slate-600 dark:bg-slate-800"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-medium text-slate-900 dark:text-white">
                            {card.name}
                          </span>
                          {card.discontinued && (
                            <span className="rounded bg-rose-50 px-1.5 py-0.5 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                              停發
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {card.rewardCurrency}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center gap-2 border-t border-slate-100 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {isOnboarding ? '稍後' : '取消'}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="min-h-[44px] flex-1 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {isOnboarding ? '完成設定，開始查詢' : '儲存卡片設定'}
          </button>
        </div>
      </div>
    </div>
  );
};
