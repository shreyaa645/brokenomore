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
    <header className="px-5 pt-4 pb-4 border-b border-[var(--hw-border)] bg-[var(--hw-surface)]/90 backdrop-blur-md sticky top-0 z-30 transition-colors duration-300">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-display text-[19px] font-bold tracking-tight text-[var(--hw-ink)] whitespace-nowrap">
              BrokeNoMore
            </span>
          </div>
          <p className="text-[11px] font-medium text-[var(--hw-ink-muted)] mt-0.5 truncate">
            {profile.name} · Lvl {levelInfo.level} {levelInfo.title}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Streak Hardware Indicator */}
          <div
            className="flex items-center gap-1 px-2.5 h-8 rounded-full bg-[var(--hw-surface-alt)] border border-[var(--hw-border)] text-[var(--hw-ink)]"
            title="Active No-Impulse Streak"
          >
            <Zap
              className="w-3 h-3 text-[var(--hw-amber-deep)] fill-[var(--hw-amber)] shrink-0"
              aria-hidden="true"
            />
            <span className="font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap">
              {profile.streakDays}d
            </span>
          </div>

          {/* Roast Quick Action */}
          <button
            type="button"
            onClick={onOpenRoast}
            aria-label="Open Roast Story Card"
            aria-pressed={activeTab === 'roast'}
            className={`h-8 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-all ${
              activeTab === 'roast'
                ? 'glass-btn-amber'
                : 'glass-btn'
            }`}
          >
            <Flame
              className={`w-3.5 h-3.5 shrink-0 ${
                activeTab === 'roast' ? 'text-[#181818]' : 'text-[var(--hw-orange)]'
              }`}
              aria-hidden="true"
            />
            <span>Roast</span>
          </button>

          {/* Physical Braun Mechanical Light/Dark Rocker Switch */}
          <ThemeHardwareSwitch theme={theme} onToggle={onToggleTheme} />

          {/* Settings Gear */}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open budget settings"
            className="w-9 h-9 -mr-1 flex items-center justify-center rounded-full text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)] hover:bg-[var(--hw-surface-alt)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F5B800]"
          >
            <Settings className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Segmented Dot-Matrix XP Bar */}
      <div className="mt-3 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-[var(--hw-ink-muted)]">
          <span className="font-medium text-[var(--hw-ink)]">{levelInfo.title}</span>
          <span className="font-mono tabular-nums">
            {levelInfo.nextLevelXp !== null
              ? `${levelInfo.currentXp} / ${levelInfo.nextLevelXp} XP`
              : `${levelInfo.currentXp} XP · Max`}
          </span>
        </div>
        <SegmentedDotBar
          percent={levelInfo.progressPercent}
          segments={24}
          tone="amber"
          size="sm"
          label="Level XP progress"
        />
      </div>
    </header>
  );
}
