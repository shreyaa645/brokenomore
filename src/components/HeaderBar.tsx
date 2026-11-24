import { Flame, Settings, Zap } from 'lucide-react';
import type { LevelInfo, TabId, UserProfile } from '../types';
import type { ThemeMode } from '../hooks/useTheme';
import { SegmentedDotBar, ThemeHardwareSwitch } from './HardwarePrimitives';

interface HeaderBarProps {
  profile: UserProfile;
  levelInfo: LevelInfo;
  activeTab: TabId;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenRoast: () => void;
  onOpenSettings: () => void;
}

export function HeaderBar({
  profile,
  levelInfo,
  activeTab,
  theme,
  onToggleTheme,
  onOpenRoast,
  onOpenSettings,
}: HeaderBarProps) {
  return (
    <header className="px-5 pt-4 pb-4 border-b border-[var(--hw-border)] bg-[var(--hw-canvas)]/92 backdrop-blur-md sticky top-0 z-30 transition-colors duration-300">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="block font-display text-[18px] sm:text-[20px] leading-tight font-bold tracking-tight text-[var(--hw-ink)] whitespace-nowrap">
            BrokeNoMore
          </span>
          <p className="font-mono text-[11px] font-medium text-[var(--hw-ink-muted)] mt-0.5 whitespace-nowrap">
            {profile.name} · Level {levelInfo.level}
          </p>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Vivid Apricot (Light) / Fresh Pistachio (Dark) Streak Pill */}
          <div
            className="flex items-center gap-1 px-2 sm:px-2.5 h-8 rounded-full bg-[#E57A44] text-white dark:bg-[#93C572] dark:text-[#1A121A] shadow-[0_4px_14px_rgba(229,122,68,0.28)] dark:shadow-[0_4px_16px_rgba(147,197,114,0.3)]"
            title="Active No-Impulse Streak"
          >
            <Zap className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
            <span className="font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
              {profile.streakDays}d
            </span>
          </div>

          {/* Specular Glass Roast Quick Action */}
          <button
            type="button"
            onClick={onOpenRoast}
            aria-label="Open Roast Story Card"
            aria-pressed={activeTab === 'roast'}
            className={`h-8 px-2 sm:px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              activeTab === 'roast' ? 'glass-btn-amber' : 'glass-btn'
            }`}
          >
            <Flame
              className={`w-3.5 h-3.5 shrink-0 ${
                activeTab === 'roast'
                  ? 'text-white dark:text-[#1A121A]'
                  : 'text-[#E57A44] dark:text-[#DCA134]'
              }`}
              aria-hidden="true"
            />
            <span>Roast</span>
          </button>

          {/* Physical Light/Dark Mode Slide Switch */}
          <ThemeHardwareSwitch theme={theme} onToggle={onToggleTheme} />

          {/* Settings Trigger */}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open budget settings"
            className="w-8 h-8 sm:w-9 sm:h-9 -mr-1 flex items-center justify-center rounded-full text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)] hover:bg-[var(--hw-surface-alt)] transition-all duration-200 hover:scale-[1.05] active:scale-[0.95] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E57A44] dark:focus-visible:outline-[#93C572]"
          >
            <Settings className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        </div>
      </div>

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
