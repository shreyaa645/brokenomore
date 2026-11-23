import { Flame, Settings, Sparkles } from 'lucide-react';
import type { LevelInfo, TabId, UserProfile } from '../types';

interface HeaderBarProps {
  profile: UserProfile;
  levelInfo: LevelInfo;
  activeTab: TabId;
  onOpenRoast: () => void;
  onOpenSettings: () => void;
}

export function HeaderBar({
  profile,
  levelInfo,
  activeTab,
  onOpenRoast,
  onOpenSettings,
}: HeaderBarProps) {
  return (
    <header className="px-5 pt-4 pb-3.5 border-b border-[#E5DEC9] bg-[#FAF8F5]">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-display text-lg font-extrabold tracking-tight text-[#1E1E1E] whitespace-nowrap">
              BrokeNoMore
            </span>
          </div>
          <p className="text-xs text-[#5C5852] mt-0.5 truncate">
            {profile.name} · Lvl {levelInfo.level} {levelInfo.title}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div
            className="flex items-center gap-1 px-2.5 h-9 rounded-xl bg-[#F2EDE4] border border-[#E5DEC9] text-[#1E1E1E]"
            title="Active No-Impulse Streak"
          >
            <Flame className="w-3.5 h-3.5 text-[#D96B43] fill-[#D96B43]/20 shrink-0" aria-hidden="true" />
            <span className="font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
              {profile.streakDays}d
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenRoast}
            aria-label="Open Roast Story Card"
            aria-pressed={activeTab === 'roast'}
            className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'roast'
                ? 'bg-[#1E1E1E] text-[#FAF8F5] border-[#1E1E1E]'
                : 'bg-[#F2EDE4] hover:bg-[#EAE2D4] text-[#1E1E1E] border-[#E5DEC9]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#D96B43]" aria-hidden="true" />
            <span>Roast</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open budget settings"
            className="min-h-[44px] min-w-[44px] -mr-1.5 flex items-center justify-center rounded-xl text-[#5C5852] hover:text-[#1E1E1E] hover:bg-[#F2EDE4] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D96B43] cursor-pointer"
          >
            <Settings className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* XP Progress Bar */}
      <div className="mt-3">
        <div className="flex items-center justify-between text-xs text-[#5C5852] mb-1">
          <span className="font-medium text-[#1E1E1E]">{levelInfo.title}</span>
          <span className="font-mono tabular-nums">
            {levelInfo.nextLevelXp !== null
              ? `${levelInfo.currentXp} / ${levelInfo.nextLevelXp} XP`
              : `${levelInfo.currentXp} XP · Max Tier`}
          </span>
        </div>
        <div
          className="h-1.5 w-full rounded-full bg-[#E5DEC9]/75 overflow-hidden"
          role="progressbar"
          aria-valuenow={levelInfo.progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Level XP progress"
        >
          <div
            className="h-full rounded-full bg-[#D96B43] transition-all duration-300 ease-out"
            style={{ width: `${levelInfo.progressPercent}%` }}
          />
        </div>
      </div>
    </header>
  );
}
