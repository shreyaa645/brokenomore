import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  Zap,
} from 'lucide-react';
import type {
  AiFinancialAnalysis,
  BudgetStats,
  CustomQuestSuggestion,
  LevelInfo,
  Quest,
  UserProfile,
} from '../types';
import type { ThemeMode } from '../hooks/useTheme';
import { formatINR } from '../utils/finance';
import { buildShareableRoastText, downloadRoastCardPng } from '../utils/cardExport';
import { SegmentedDotBar } from './HardwarePrimitives';

interface RoastCardTabProps {
  profile: UserProfile;
  stats: BudgetStats;
  levelInfo: LevelInfo;
  analysis: AiFinancialAnalysis | null;
  existingQuests: Quest[];
  theme: ThemeMode;
  isRefreshing: boolean;
  aiError: string | null;
  onRefreshAnalysis: () => void;
  onAcceptSuggestedQuest: (suggestion: CustomQuestSuggestion) => void;
  onNotify: (title: string, detail?: string) => void;
}

export function RoastCardTab({
  profile,
  stats,
  levelInfo,
  analysis,
  existingQuests,
  theme,
  isRefreshing,
  aiError,
  onRefreshAnalysis,
  onAcceptSuggestedQuest,
  onNotify,
}: RoastCardTabProps) {
  const [copied, setCopied] = useState(false);

  const monthLabel = new Date().toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
  });

  const personaTitle = analysis?.personaTitle ?? 'Mindful Budget Explorer';
  const roastSummary =
    analysis?.roastSummary ??
    'Tap Refresh AI Analysis to inspect your real ₹ expenses and unlock your monthly reality check.';
  const actionableTip =
    analysis?.actionableTip ??
    `Keep daily spending under ${formatINR(stats.safeToSpendDaily)}/day to protect your ${formatINR(profile.savingsGoal)} goal.`;

  const existingTitles = new Set(existingQuests.map((q) => q.title.trim().toLowerCase()));

  const handleCopySummary = async () => {
    const text = buildShareableRoastText(profile, stats, levelInfo, analysis);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onNotify('Summary copied to clipboard', 'Ready to paste into WhatsApp or Stories.');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      onNotify('Could not access clipboard', 'Try downloading the PNG Story Card instead.');
    }
  };

  const handleDownloadCard = () => {
    downloadRoastCardPng(profile, stats, levelInfo, analysis, theme);
    onNotify('Story Card downloaded', 'Saved as a crisp 1080×1920 Braun Hardware PNG.');
  };

  return (
    <div className="px-4 sm:px-5 py-4 sm:py-5 pb-8 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-lg font-bold text-[var(--hw-ink)]">
            Money Vibe Report
          </h1>
          <p className="text-xs text-[var(--hw-ink-muted)] mt-0.5">
            9:16 Shareable Story Card · Milanese Studio Edition
          </p>
        </div>
      </div>

      {aiError && (
        <div
          role="alert"
          className="flex items-start gap-2 text-xs text-[var(--hw-danger)] bg-[var(--hw-danger-soft)] border border-[var(--hw-danger-border)] rounded-xl px-3.5 py-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="leading-relaxed">{aiError}</span>
        </div>
      )}

      {/* 9:16 Milanese Studio Story Card Preview */}
      <article
        data-testid="roast-story-card"
        aria-label="Shareable Money Vibe Report Card"
        className="relative mx-auto w-full max-w-[332px] sm:max-w-[348px] aspect-[9/16] rounded-[28px] studio-canvas border border-[var(--hw-border-strong)] shadow-lg overflow-hidden flex flex-col"
      >
        {/* Top Hardware Plate */}
        <div className="bg-[var(--hw-surface)] border-b border-[var(--hw-border)] px-5 py-3.5 shrink-0">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-display font-bold tracking-tight text-[var(--hw-ink)] text-sm">
              BrokeNoMore
            </span>
            <span className="font-mono text-[10px] text-[var(--hw-ink-muted)] uppercase tracking-wider">
              {monthLabel}
            </span>
          </div>
          <p className="font-mono text-[10px] text-[var(--hw-ink-muted)] mt-0.5">
            {profile.name}&rsquo;s Money Vibe · Lvl {levelInfo.level}
          </p>
        </div>

        {/* Center Hairline Bento Modules */}
        <div className="flex-1 p-4 flex flex-col justify-between gap-2.5 min-h-0">
          {/* Signal Amber Persona Module */}
          <div className="rounded-2xl bg-[var(--hw-surface)] border border-[var(--hw-border)] p-3.5 space-y-1.5">
            <span className="inline-block font-mono text-[10px] font-bold tracking-wider uppercase px-2.5 py-0.5 rounded-full bg-[#E57A44] text-white dark:bg-[#93C572] dark:text-[#1A121A]">
              Spending Archetype
            </span>
            <h2 className="font-display text-[20px] font-bold leading-[1.15] tracking-tight text-[var(--hw-ink)] text-balance">
              {personaTitle}
            </h2>
          </div>

          {/* 3-Metric Hairline Bento Strip */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] p-2.5">
              <p className="text-[10px] text-[var(--hw-ink-muted)]">Streak</p>
              <p className="font-mono text-xs font-bold text-[var(--hw-ink)] tabular-nums mt-0.5 flex items-center gap-0.5">
                <Zap className="w-3 h-3 text-[var(--hw-amber-deep)] fill-[var(--hw-amber)] shrink-0" aria-hidden="true" />
                <span>{profile.streakDays}d</span>
              </p>
            </div>
            <div className="rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] p-2.5">
              <p className="text-[10px] text-[var(--hw-ink-muted)]">Impulse</p>
              <p className="font-mono text-xs font-bold text-[var(--hw-danger)] tabular-nums mt-0.5">
                {stats.impulseRatioPercent}%
              </p>
            </div>
            <div className="rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] p-2.5">
              <p className="text-[10px] text-[var(--hw-ink-muted)]">Safe / Day</p>
              <p className="font-mono text-xs font-bold text-[var(--hw-sage)] tabular-nums mt-0.5 truncate">
                {formatINR(stats.safeToSpendDaily)}
              </p>
            </div>
          </div>

          {/* Dot-Matrix Impulse Meter + Top Leak */}
          <div className="rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] px-3.5 py-2.5 space-y-2">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-mono text-[var(--hw-ink-muted)]">IMPULSE METER</span>
              <span className="font-semibold text-[var(--hw-ink)] truncate ml-2">
                {stats.topCategory ? `${stats.topCategory}` : 'Balanced'}
              </span>
            </div>
            <SegmentedDotBar
              percent={stats.impulseRatioPercent}
              segments={20}
              tone={stats.impulseRatioPercent >= 35 ? 'danger' : 'amber'}
              size="sm"
              label={`Impulse meter ${stats.impulseRatioPercent}%`}
            />
          </div>

          {/* Reality Check Module */}
          <div className="rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] px-3.5 py-2.5">
            <p className="font-mono text-[10px] font-bold text-[var(--hw-amber-text)] mb-1">
              THE REALITY CHECK
            </p>
            <p className="text-[12px] leading-[1.42] text-[var(--hw-ink)] font-medium">
              &ldquo;{roastSummary}&rdquo;
            </p>
          </div>

          {/* Concrete Money Tweak */}
          <div className="rounded-xl bg-[var(--hw-sage-soft)] border border-[var(--hw-sage-border)] px-3.5 py-2.5">
            <p className="font-mono text-[10px] font-bold text-[var(--hw-sage)]">
              SMART MONEY TWEAK
            </p>
            <p className="text-[11px] leading-[1.4] text-[var(--hw-ink)] mt-0.5">{actionableTip}</p>
          </div>
        </div>

        {/* Footer Hardware Stamp */}
        <div className="px-5 py-2.5 border-t border-[var(--hw-border)] bg-[var(--hw-surface)] flex items-center justify-between text-[10px] shrink-0">
          <span className="font-mono font-semibold text-[var(--hw-ink-muted)]">
            BrokeNoMore · {levelInfo.title}
          </span>
          <span className="font-mono font-bold text-[var(--hw-ink)]">{stats.statusMode}</span>
        </div>

        {/* Loading Overlay */}
        {isRefreshing && (
          <div className="absolute inset-0 bg-[var(--hw-surface)]/85 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2.5 p-6 text-center">
            <Loader2 className="w-7 h-7 text-[var(--hw-amber-deep)] animate-spin" aria-hidden="true" />
            <p className="font-display text-sm font-bold text-[var(--hw-ink)]">
              Roasting your UPI history...
            </p>
            <p className="text-xs text-[var(--hw-ink-muted)]">
              Crunching your top category &amp; impulse ratio.
            </p>
          </div>
        )}
      </article>

      {/* Tactile 3D Specular Glass Pill Action Buttons */}
      <div className="space-y-2.5 max-w-[348px] mx-auto">
        <button
          type="button"
          onClick={onRefreshAnalysis}
          disabled={isRefreshing}
          className="w-full h-12 rounded-full glass-btn-amber disabled:opacity-70 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{isRefreshing ? 'Refreshing AI Analysis...' : 'Refresh AI Analysis'}</span>
        </button>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleCopySummary}
            className="h-11 rounded-full glass-btn text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-[var(--hw-sage)]" aria-hidden="true" />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-[var(--hw-ink-muted)]" aria-hidden="true" />
                <span>Copy Summary</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadCard}
            className="h-11 rounded-full glass-btn-dark text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Download Card</span>
          </button>
        </div>
      </div>

      {/* Custom Quests Suggested by this Analysis */}
      {analysis && analysis.customQuests.length > 0 && (
        <section aria-labelledby="roast-quests-heading" className="pt-1 space-y-2.5">
          <h2 id="roast-quests-heading" className="font-display text-sm font-bold text-[var(--hw-ink)]">
            Quests From Your Roast
          </h2>
          {analysis.customQuests.map((q, idx) => {
            const alreadyAdded = existingTitles.has(q.title.trim().toLowerCase());
            return (
              <div
                key={`${q.title}-${idx}`}
                className="hw-module p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[var(--hw-ink)] leading-snug">{q.title}</p>
                  <p className="text-[11px] text-[var(--hw-ink-muted)] mt-0.5">
                    {q.targetCategory} · +{q.xpReward} XP
                  </p>
                </div>
                <button
                  type="button"
                  disabled={alreadyAdded}
                  onClick={() => onAcceptSuggestedQuest(q)}
                  className={`px-3.5 h-10 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1 ${
                    alreadyAdded
                      ? 'bg-[var(--hw-sage-soft)] text-[var(--hw-sage)] border border-[var(--hw-sage-border)] cursor-default'
                      : 'glass-btn-dark cursor-pointer'
                  }`}
                >
                  {alreadyAdded ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Active</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Accept</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
