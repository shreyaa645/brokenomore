import { BarChart3, LayoutGrid, QrCode, Sparkles, Trophy } from 'lucide-react';
import type { TabId } from '../types';
import { liquidTapProps } from '../utils/liquidGlass';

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
        className={`relative min-w-0 flex flex-col items-center justify-center min-h-[46px] gap-1 px-0.5 rounded-full transition-all duration-200 hover:scale-[1.04] active:scale-[0.94] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#E57A44] dark:focus-visible:outline-[#93C572] ${
          isActive
            ? 'text-[var(--hw-ink)] font-semibold'
            : 'text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)] font-medium'
        }`}
      >
        <span className="relative flex items-center justify-center">
          <Icon
            className={`w-[18px] h-[18px] sm:w-[19px] sm:h-[19px] transition-transform duration-200 ${
              isActive
                ? 'scale-105 stroke-[2.25] text-[#E57A44] dark:text-[#93C572]'
                : 'stroke-[1.75]'
            }`}
            aria-hidden="true"
          />
          {badgeCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-1.5 -right-2.5 min-w-[15px] h-3.5 px-1 rounded-full bg-[#E57A44] dark:bg-[#93C572] text-white dark:text-[#1A121A] font-mono text-[9.5px] font-bold flex items-center justify-center tabular-nums shadow-xs"
            >
              {badgeCount}
            </span>
          )}
        </span>
        <span className="text-[9.5px] sm:text-[10px] leading-none whitespace-nowrap tracking-tight">
          {label}
        </span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-3 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-[400px] z-40 rounded-full glass-dock pb-safe transition-colors duration-300"
    >
      <div className="grid grid-cols-5 items-center h-[62px] px-1.5 sm:px-2">
        {renderTabButton('dashboard', 'Dashboard', LayoutGrid)}
        {renderTabButton('summary', 'Summary', BarChart3)}

        {/* Elevated Glowing Circular Apricot (Light) / Fresh Pistachio (Dark) Scan & Pay Orb */}
        <div className="flex flex-col items-center justify-center min-w-0">
          <button
            type="button"
            onClick={onOpenScanPay}
            {...liquidTapProps(14)}
            aria-label="Scan and Pay UPI QR"
            data-testid="dock-scan-pay-btn"
            className="liquid-touch scan-orb-hover -mt-7 sm:-mt-8 w-[54px] h-[54px] sm:w-[58px] sm:h-[58px] rounded-full bg-gradient-to-b from-[#EE8954] to-[#E56B2D] dark:from-[#A6D686] dark:to-[#82B862] text-white dark:text-[#1A121A] border-[2.5px] border-[#FFFFFF] dark:border-[#261B25] scan-orb-pulse transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E57A44] dark:focus-visible:outline-[#93C572]"
          >
            <QrCode className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.25]" aria-hidden="true" />
          </button>
          <span className="text-[9.5px] font-semibold text-[var(--hw-ink)] leading-none mt-1 whitespace-nowrap">
            Scan &amp; Pay
          </span>
        </div>

        {renderTabButton('ai-drop', 'AI Drop', Sparkles)}
        {renderTabButton('quests', 'Quests', Trophy, readyQuestsCount)}
      </div>
    </nav>
  );
}
