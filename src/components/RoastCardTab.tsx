import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Flame,
  Loader2,
  Plus,
  RefreshCw,
} from 'lucide-react';
import type {
  AiFinancialAnalysis,
  BudgetStats,
  CustomQuestSuggestion,
  LevelInfo,
  Quest,
  UserProfile,
} from '../types';
import { formatINR } from '../utils/finance';
import { buildShareableRoastText, downloadRoastCardPng } from '../utils/cardExport';

interface RoastCardTabProps {
  profile: UserProfile;
  stats: BudgetStats;
  levelInfo: LevelInfo;
  analysis: AiFinancialAnalysis | null;
  existingQuests: Quest[];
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
  isRefreshing,
  aiError,
  onRefreshAnalysis,
  onAcceptSuggestedQuest,
  onNotify,
}: RoastCardTabProps) {
  const [copied, setCopied] = useState(false);

  const monthLabel = new Date().toLocaleDateString('en-IN', {
    month: 'long',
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
    downloadRoastCardPng(profile, stats, levelInfo, analysis);
    onNotify('Story Card downloaded', 'Saved as a crisp 9:16 PNG for Instagram Stories.');
  };

  return (
    <div className="px-5 py-5 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-lg font-extrabold text-[#1E1E1E]">
            Money Vibe Report
          </h1>
          <p className="text-xs text-[#5C5852] mt-0.5">
            9:16 Shareable Story Card · Smart AI Coach
          </p>
        </div>
      </div>

      {aiError && (
        <div
          role="alert"
          className="flex items-start gap-2 text-xs text-[#A83A1C] bg-[#FDF1EC] border border-[#EBC7B8] rounded-xl px-3.5 py-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="leading-relaxed">{aiError}</span>
        </div>
      )}

      {/* 9:16 Editorial Story Card Preview */}
      <article
        data-testid="roast-story-card"
        aria-label="Shareable Money Vibe Report Card"
        className="relative mx-auto w-full max-w-[348px] aspect-[9/16] rounded-3xl bg-[#FAF8F5] border border-[#1E1E1E]/20 shadow-sm overflow-hidden flex flex-col"
      >
        {/* Top Masthead Band */}
        <div className="bg-[#1E1E1E] text-[#FAF8F5] px-5 py-3.5 shrink-0">
          <div className="flex items-center justify-between text-[11px] text-[#D3CCC1]">
            <span className="font-display font-bold tracking-tight text-[#FAF8F5] text-sm">
              BrokeNoMore
            </span>
            <span className="font-mono">{monthLabel}</span>
          </div>
          <p className="text-[11px] font-medium text-[#E59373] mt-0.5">
            {profile.name}&rsquo;s Money Vibe Report
          </p>
        </div>

        {/* Center Editorial Body */}
        <div className="flex-1 px-5 py-3.5 flex flex-col justify-between gap-2.5 min-h-0">
          <div>
            <p className="text-[10px] font-medium text-[#8A847A]">Your Spending Archetype</p>
            <h2 className="font-display text-[22px] font-extrabold leading-[1.12] tracking-tight text-[#1E1E1E] mt-0.5 text-balance">
              {personaTitle}
            </h2>
          </div>

          {/* 3-Metric Editorial Strip */}
          <div className="grid grid-cols-3 gap-2 py-2.5 px-3 rounded-2xl bg-[#F2EDE4] border border-[#E5DEC9]">
            <div>
              <p className="text-[10px] text-[#5C5852]">Streak</p>
              <p className="font-mono text-[13px] font-bold text-[#D96B43] tabular-nums mt-0.5 flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{profile.streakDays}d</span>
              </p>
            </div>
            <div>
              <p className="text-[10px] text-[#5C5852]">Impulse</p>
              <p className="font-mono text-[13px] font-bold text-[#1E1E1E] tabular-nums mt-0.5">
                {stats.impulseRatioPercent}%
              </p>
            </div>
            <div>
              <p className="text-[10px] text-[#5C5852]">Safe / Day</p>
              <p className="font-mono text-[13px] font-bold text-[#4A7C59] tabular-nums mt-0.5 truncate">
                {formatINR(stats.safeToSpendDaily)}
              </p>
            </div>
          </div>

          {/* Top Category Line */}
          <div className="flex items-center justify-between text-[11px] border-y border-[#E5DEC9] py-2">
            <span className="text-[#5C5852]">Top Category</span>
            <span className="font-semibold text-[#1E1E1E] truncate ml-2">
              {stats.topCategory ? `${stats.topCategory} (${formatINR(stats.topCategoryAmount)})` : 'Balanced'}
            </span>
          </div>

          {/* Gemini Roast */}
          <div>
            <p className="text-[10px] font-bold text-[#D96B43] mb-1">The Reality Check</p>
            <p className="text-[12.5px] leading-[1.42] text-[#1E1E1E] font-medium">
              &ldquo;{roastSummary}&rdquo;
            </p>
          </div>

          {/* Concrete Money Tweak */}
          <div className="rounded-xl bg-[#E9F1EC] border border-[#C6DACD] px-3 py-2.5">
            <p className="text-[10px] font-bold text-[#366144]">Smart Money Tweak</p>
            <p className="text-[11.5px] leading-[1.4] text-[#1E1E1E] mt-0.5">{actionableTip}</p>
          </div>
        </div>

        {/* Footer Stamp */}
        <div className="px-5 py-2.5 border-t border-[#E5DEC9] bg-[#F2EDE4]/70 flex items-center justify-between text-[11px] shrink-0">
          <span className="font-semibold text-[#5C5852]">
            BrokeNoMore · Lvl {levelInfo.level} {levelInfo.title}
          </span>
          <span className="font-mono font-bold text-[#1E1E1E]">{stats.statusMode}</span>
        </div>

        {/* Loading Overlay */}
        {isRefreshing && (
          <div className="absolute inset-0 bg-[#FAF8F5]/85 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2.5 p-6 text-center">
            <Loader2 className="w-7 h-7 text-[#D96B43] animate-spin" aria-hidden="true" />
            <p className="font-display text-sm font-bold text-[#1E1E1E]">
              Roasting your UPI history...
            </p>
            <p className="text-xs text-[#5C5852]">
              Crunching your top category &amp; impulse ratio.
            </p>
          </div>
        )}
      </article>

      {/* Action Buttons */}
      <div className="space-y-2.5 max-w-[348px] mx-auto">
        <button
          type="button"
          onClick={onRefreshAnalysis}
          disabled={isRefreshing}
          className="w-full h-12 rounded-xl bg-[#D96B43] hover:bg-[#BE5630] disabled:opacity-70 text-[#FAF8F5] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{isRefreshing ? 'Refreshing AI Analysis...' : 'Refresh AI Analysis'}</span>
        </button>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleCopySummary}
            className="h-11 rounded-xl bg-[#F2EDE4] hover:bg-[#EAE2D4] border border-[#E5DEC9] text-[#1E1E1E] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-[#4A7C59]" aria-hidden="true" />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-[#5C5852]" aria-hidden="true" />
                <span>Copy Summary</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadCard}
            className="h-11 rounded-xl bg-[#1E1E1E] hover:bg-[#33302C] text-[#FAF8F5] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Download Card</span>
          </button>
        </div>
      </div>

      {/* Custom Quests Suggested by this Analysis */}
      {analysis && analysis.customQuests.length > 0 && (
        <section aria-labelledby="roast-quests-heading" className="pt-2 space-y-2.5">
          <h2 id="roast-quests-heading" className="font-display text-sm font-bold text-[#1E1E1E]">
            Quests From Your Roast
          </h2>
          {analysis.customQuests.map((q, idx) => {
            const alreadyAdded = existingTitles.has(q.title.trim().toLowerCase());
            return (
              <div
                key={`${q.title}-${idx}`}
                className="rounded-2xl bg-[#F2EDE4] border border-[#E5DEC9] p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#1E1E1E] leading-snug">{q.title}</p>
                  <p className="text-[11px] text-[#5C5852] mt-0.5">
                    {q.targetCategory} · +{q.xpReward} XP
                  </p>
                </div>
                <button
                  type="button"
                  disabled={alreadyAdded}
                  onClick={() => onAcceptSuggestedQuest(q)}
                  className={`px-3 h-10 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1 transition-colors ${
                    alreadyAdded
                      ? 'bg-[#E9F1EC] text-[#366144] cursor-default'
                      : 'bg-[#1E1E1E] hover:bg-[#33302C] text-[#FAF8F5] cursor-pointer'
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
