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
        className={`relative flex flex-col items-center justify-center min-h-[48px] gap-1 rounded-2xl transition-all duration-150 active:scale-[0.95] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#F5B800] ${
          isActive
            ? 'text-[var(--hw-ink)] font-semibold'
            : 'text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)] font-medium'
        }`}
      >
        <span className="relative flex items-center justify-center">
          <Icon
            className={`w-[19px] h-[19px] transition-transform duration-150 ${
              isActive ? 'scale-105 stroke-[2.25] text-[var(--hw-amber-deep)] dark:text-[var(--hw-amber)]' : 'stroke-[1.75]'
            }`}
            aria-hidden="true"
          />
          {badgeCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-1.5 -right-3 min-w-[16px] h-4 px-1 rounded-full bg-[var(--hw-sage)] text-[#FAF9F6] font-mono text-[10px] font-bold flex items-center justify-center tabular-nums"
            >
              {badgeCount}
            </span>
          )}
        </span>
        <span className="text-[10px] leading-none whitespace-nowrap tracking-tight">
          {label}
        </span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-3 left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-[416px] z-40 rounded-[28px] glass-dock pb-safe transition-colors duration-300"
    >
      <div className="grid grid-cols-5 items-center h-[62px] px-2">
        {renderTabButton('dashboard', 'Dashboard', LayoutGrid)}
        {renderTabButton('summary', 'Summary', BarChart3)}

        {/* Raised Glowing Signal Amber / Safety Orange Circular Scan & Pay Button */}
        <div className="flex flex-col items-center justify-center">
          <button
            type="button"
            onClick={onOpenScanPay}
            aria-label="Scan and Pay UPI QR"
            data-testid="dock-scan-pay-btn"
            className="-mt-7 w-14 h-14 rounded-full bg-gradient-to-b from-[#F5B800] to-[#EA580C] text-[#181818] border-2 border-[var(--hw-surface)] shadow-[0_8px_22px_rgba(234,88,12,0.38),inset_0_1px_1px_rgba(255,255,255,0.65)] hover:scale-[1.06] active:scale-[0.94] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F5B800]"
          >
            <QrCode className="w-6 h-6 stroke-[2.25] text-[#181818]" aria-hidden="true" />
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
