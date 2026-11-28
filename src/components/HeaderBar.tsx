import { Bell, Flame, Settings, Zap } from 'lucide-react';
import type { LevelInfo, TabId, UserProfile } from '../types';
import type { ThemeMode } from '../hooks/useTheme';
import { SegmentedDotBar, ThemeHardwareSwitch } from './HardwarePrimitives';

interface HeaderBarProps {
  profile: UserProfile;
  levelInfo: LevelInfo;
  activeTab: TabId;
  theme: ThemeMode;
  unreadNudgesCount: number;
  onToggleTheme: () => void;
  onOpenRoast: () => void;
  onOpenNudges: () => void;
  onOpenSettings: () => void;
}

export function HeaderBar({
  profile,
  levelInfo,
  activeTab,
  theme,
  unreadNudgesCount,
  onToggleTheme,
  onOpenRoast,
  onOpenNudges,
  onOpenSettings,
}: HeaderBarProps) {
  return (
    <header className="px-3.5 sm:px-5 pt-3.5 pb-3.5 border-b border-[var(--hw-border)] bg-[var(--hw-canvas)]/92 backdrop-blur-md sticky top-0 z-30 transition-colors duration-300">
      {/* Row 1: Wordmark Left + Compact Controls Right */}
      <div className="flex items-center justify-between gap-1.5">
        <span className="font-display text-[18px] leading-tight font-bold tracking-tight text-[var(--hw-ink)] whitespace-nowrap shrink-0">
          BrokeNoMore
        </span>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Vivid Apricot (Light) / Fresh Pistachio (Dark) Streak Badge */}
          <div
            className="flex items-center gap-0.5 px-2 py-0.5 h-7 rounded-full bg-[#E57A44] text-white dark:bg-[#93C572] dark:text-[#1A121A] shadow-[0_4px_14px_rgba(229,122,68,0.28)] dark:shadow-[0_4px_16px_rgba(147,197,114,0.3)] shrink-0"
            title="Active No-Impulse Streak"
          >
            <Zap className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
            <span className="font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
              {profile.streakDays}d
            </span>
          </div>

          {/* Compact Specular Glass Roast Button */}
          <button
            type="button"
            onClick={onOpenRoast}
            aria-label="Open Roast Story Card"
            aria-pressed={activeTab === 'roast'}
            className={`h-7 px-2 py-0.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'roast' ? 'glass-btn-amber' : 'glass-btn'
            }`}
          >
            <Flame
              className={`w-3 h-3 shrink-0 ${
                activeTab === 'roast'
                  ? 'text-white dark:text-[#1A121A]'
                  : 'text-[#E57A44] dark:text-[#DCA134]'
              }`}
              aria-hidden="true"
            />
            <span>Roast</span>
          </button>

          {/* Compact Light/Dark Mode Slide Switch */}
          <div className="scale-90 origin-center -mx-1.5 shrink-0">
            <ThemeHardwareSwitch theme={theme} onToggle={onToggleTheme} />
          </div>

          {/* AI Nudges & Alerts Bell Trigger */}
          <button
            type="button"
            data-testid="nudge-bell-btn"
            onClick={onOpenNudges}
            aria-label={
              unreadNudgesCount > 0
                ? `Open AI Nudges and Alerts (${unreadNudgesCount} unread)`
                : 'Open AI Nudges and Alerts'
            }
            className="relative p-1.5 flex items-center justify-center rounded-full text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)] hover:bg-[var(--hw-surface-alt)] transition-all duration-200 active:scale-[0.94] cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E57A44] dark:focus-visible:outline-[#93C572]"
          >
            <Bell className="w-[17px] h-[17px]" aria-hidden="true" />
            {unreadNudgesCount > 0 && (
              <span
                data-testid="nudge-unread-dot"
                aria-hidden="true"
                className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#E57A44] dark:bg-[#93C572] ring-2 ring-[var(--hw-canvas)]"
              />
            )}
          </button>

          {/* Settings Trigger */}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open budget settings"
            className="p-1.5 -mr-1 flex items-center justify-center rounded-full text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)] hover:bg-[var(--hw-surface-alt)] transition-all duration-200 active:scale-[0.94] cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E57A44] dark:focus-visible:outline-[#93C572]"
          >
            <Settings className="w-[17px] h-[17px]" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Row 2: Full-width Subtitle cleanly below without truncation */}
      <p className="font-mono text-[11px] font-medium text-[var(--hw-ink-muted)] mt-1 leading-tight">
        {profile.name} · Level {levelInfo.level}
      </p>

      {/* Sequential Pistachio LED XP Progress Strip */}
      <div className="mt-3.5 space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-[var(--hw-ink)]">{levelInfo.title}</span>
          <span className="font-mono text-[var(--hw-ink-muted)] tabular-nums">
            {levelInfo.nextLevelXp === null
              ? `${levelInfo.currentXp} XP · Max`
              : `${levelInfo.currentXp} / ${levelInfo.nextLevelXp} XP`}
          </span>
        </div>
        <SegmentedDotBar
          percent={levelInfo.progressPercent}
          segments={22}
          tone="sage"
          size="sm"
          label="Level XP progress"
        />
      </div>
    </header>
  );
}
