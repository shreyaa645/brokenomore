import { BarChart3, LayoutGrid, QrCode, Sparkles, Trophy } from 'lucide-react';
import type { TabId } from '../types';

interface BottomNavProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  onOpenScanPay: () => void;
  readyQuestsCount: number;
}

export function BottomNav({
  activeTab,
  onSelectTab,
  onOpenScanPay,
  readyQuestsCount,
}: BottomNavProps) {
  const renderTabButton = (
    id: TabId,
    label: string,
    Icon: typeof LayoutGrid,
    badgeCount = 0
  ) => {
    const isActive = activeTab === id;
    const ariaLabel =
      badgeCount > 0 ? `${label}, ${badgeCount} ready to claim` : undefined;

    return (
      <button
        key={id}
        type="button"
        onClick={() => onSelectTab(id)}
        aria-label={ariaLabel}
        aria-current={isActive ? 'page' : undefined}
        className={`relative flex flex-col items-center justify-center min-h-[48px] gap-1 rounded-xl transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#D96B43] ${
          isActive
            ? 'text-[#D96B43] font-semibold'
            : 'text-[#5C5852] hover:text-[#1E1E1E] font-medium'
        }`}
      >
        <span className="relative flex items-center justify-center">
          <Icon
            className={`w-[20px] h-[20px] transition-transform duration-150 ${
              isActive ? 'scale-105 stroke-[2.25]' : 'stroke-[1.75]'
            }`}
            aria-hidden="true"
          />
          {badgeCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-1.5 -right-3 min-w-[16px] h-4 px-1 rounded-full bg-[#4A7C59] text-[#FAF8F5] font-mono text-[10px] font-bold flex items-center justify-center tabular-nums"
            >
              {badgeCount}
            </span>
          )}
        </span>
        <span className="text-[10px] leading-none whitespace-nowrap tracking-tight">
          {label}
        </span>
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-0.5 rounded-full bg-[#D96B43]"
          />
        )}
      </button>
    );
  };

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-40 bg-[#FAF8F5]/95 backdrop-blur-md border-t sm:border-x border-[#E5DEC9] pb-safe"
    >
      <div className="grid grid-cols-5 items-center h-16 px-1.5">
        {renderTabButton('dashboard', 'Dashboard', LayoutGrid)}
        {renderTabButton('summary', 'Summary', BarChart3)}

        {/* Prominent Center Global Scan & Pay Action */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={onOpenScanPay}
            aria-label="Scan and Pay UPI QR"
            className="-mt-4 flex flex-col items-center justify-center px-2.5 min-w-[68px] h-14 rounded-2xl bg-[#D96B43] hover:bg-[#BE5630] active:scale-95 text-[#FAF8F5] shadow-md shadow-[#D96B43]/30 border-2 border-[#FAF8F5] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E1E1E]"
          >
            <QrCode className="w-5 h-5 stroke-[2.25]" aria-hidden="true" />
            <span className="text-[9.5px] font-bold leading-none mt-1 whitespace-nowrap">
              Scan &amp; Pay
            </span>
          </button>
        </div>

        {renderTabButton('ai-drop', 'AI Drop', Sparkles)}
        {renderTabButton('quests', 'Quests', Trophy, readyQuestsCount)}
      </div>
    </nav>
  );
}
