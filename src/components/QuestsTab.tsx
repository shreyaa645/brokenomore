import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { CustomQuestSuggestion, Quest } from '../types';

interface QuestsTabProps {
  quests: Quest[];
  suggestedQuests: CustomQuestSuggestion[];
  isGeneratingAi: boolean;
  aiError: string | null;
  onGenerateAiQuests: () => void;
  onAcceptSuggestedQuest: (suggestion: CustomQuestSuggestion) => void;
  onUpdateQuestProgress: (questId: string, delta: number) => void;
  onClaimQuest: (questId: string) => void;
}

export function QuestsTab({
  quests,
  suggestedQuests,
  isGeneratingAi,
  aiError,
  onGenerateAiQuests,
  onAcceptSuggestedQuest,
  onUpdateQuestProgress,
  onClaimQuest,
}: QuestsTabProps) {
  const activeQuests = quests.filter((q) => !q.completed);
  const completedQuests = quests.filter((q) => q.completed);

  const existingTitles = new Set(quests.map((q) => q.title.trim().toLowerCase()));
  const unacceptedSuggestions = suggestedQuests.filter(
    (s) => !existingTitles.has(s.title.trim().toLowerCase())
  );

  return (
    <div className="px-5 py-5 space-y-6">
      {/* Header & Gemini Quest Generator CTA */}
      <section className="rounded-2xl bg-[#F2EDE4] border border-[#E5DEC9] p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-lg font-extrabold text-[#1E1E1E]">
              Savings Quests
            </h1>
            <p className="text-xs text-[#5C5852] mt-0.5 leading-relaxed">
              {activeQuests.length} active · {completedQuests.length} completed. Finish streaks to level up.
            </p>
          </div>
          <Trophy className="w-5 h-5 text-[#D96B43] shrink-0 mt-0.5" aria-hidden="true" />
        </div>

        {aiError && (
          <div
            role="alert"
            className="mt-3.5 flex items-start gap-2 text-xs text-[#A83A1C] bg-[#FDF1EC] border border-[#EBC7B8] rounded-xl px-3.5 py-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="leading-relaxed">{aiError}</span>
          </div>
        )}

        <button
          type="button"
          onClick={onGenerateAiQuests}
          disabled={isGeneratingAi}
          className="mt-4 w-full h-12 rounded-xl bg-[#D96B43] hover:bg-[#BE5630] disabled:opacity-70 text-[#FAF8F5] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          {isGeneratingAi ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Crafting Quests from Your Spends...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>Generate Personalized AI Quests</span>
            </>
          )}
        </button>
      </section>

      {/* Loading Skeleton */}
      {isGeneratingAi && (
        <div className="space-y-3" aria-label="Loading personalized quests">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl bg-[#F2EDE4]/70 border border-[#E5DEC9] p-4 animate-pulse space-y-2.5"
            >
              <div className="h-4 w-2/3 rounded bg-[#E5DEC9]" />
              <div className="h-3 w-full rounded bg-[#E5DEC9]/75" />
              <div className="h-9 w-32 rounded-xl bg-[#E5DEC9]" />
            </div>
          ))}
        </div>
      )}

      {/* Gemini Suggested Custom Quests */}
      {!isGeneratingAi && unacceptedSuggestions.length > 0 && (
        <section aria-labelledby="ai-suggested-quests-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2
              id="ai-suggested-quests-heading"
              className="font-display text-sm font-bold text-[#1E1E1E]"
            >
              Tailored For Your Top Leaks
            </h2>
            <span className="text-xs text-[#5C5852]">AI Suggested</span>
          </div>

          {unacceptedSuggestions.map((suggestion, idx) => (
            <div
              key={`${suggestion.title}-${idx}`}
              className="rounded-2xl bg-[#FAF8F5] border border-[#D96B43]/40 p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-[#1E1E1E] leading-snug">
                  {suggestion.title}
                </h3>
                <span className="font-mono text-xs font-bold text-[#4A7C59] whitespace-nowrap shrink-0">
                  +{suggestion.xpReward} XP
                </span>
              </div>
              <p className="text-xs text-[#5C5852] leading-relaxed">{suggestion.description}</p>
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[#8A847A]">
                  {suggestion.targetCategory} · {suggestion.target} check-ins
                </span>
                <button
                  type="button"
                  onClick={() => onAcceptSuggestedQuest(suggestion)}
                  className="px-3.5 h-10 rounded-xl bg-[#1E1E1E] hover:bg-[#33302C] text-[#FAF8F5] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Accept Quest
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Active Quests */}
      <section aria-labelledby="active-quests-heading" className="space-y-3">
        <h2 id="active-quests-heading" className="font-display text-base font-bold text-[#1E1E1E]">
          Active Quests
        </h2>

        {activeQuests.length === 0 ? (
          <div className="rounded-2xl bg-[#F2EDE4]/60 border border-[#E5DEC9] p-6 text-center">
            <p className="font-display text-sm font-bold text-[#1E1E1E]">All quests cleared</p>
            <p className="text-xs text-[#5C5852] mt-1">
              Tap &ldquo;Generate Personalized AI Quests&rdquo; above to spin up fresh challenges.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {activeQuests.map((quest) => {
              const pct = Math.min(100, Math.round((quest.progress / Math.max(1, quest.target)) * 100));
              const isReadyToClaim = quest.progress >= quest.target;

              return (
                <article
                  key={quest.id}
                  data-testid="active-quest-card"
                  className="rounded-2xl bg-[#F2EDE4] border border-[#E5DEC9] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-bold text-[#1E1E1E] leading-snug">
                        {quest.title}
                      </h3>
                      <p className="text-xs text-[#5C5852] mt-1 leading-relaxed">
                        {quest.description}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-bold text-[#4A7C59] whitespace-nowrap shrink-0">
                      +{quest.xpReward} XP
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs text-[#5C5852]">
                    <span>
                      {quest.targetCategory}
                      {quest.isAiGenerated && ' · AI Tailored'}
                    </span>
                    <span className="font-mono font-semibold text-[#1E1E1E] tabular-nums">
                      {quest.progress} / {quest.target}
                    </span>
                  </div>

                  <div className="h-2 w-full rounded-full bg-[#E5DEC9] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isReadyToClaim ? 'bg-[#4A7C59]' : 'bg-[#D96B43]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    {isReadyToClaim ? (
                      <button
                        type="button"
                        onClick={() => onClaimQuest(quest.id)}
                        className="w-full h-11 rounded-xl bg-[#4A7C59] hover:bg-[#3C6648] text-[#FAF8F5] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>Claim +{quest.xpReward} XP</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onUpdateQuestProgress(quest.id, -1)}
                          disabled={quest.progress <= 0}
                          aria-label={`Decrease progress for ${quest.title}`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] text-[#5C5852] hover:text-[#1E1E1E] disabled:opacity-40 transition-colors cursor-pointer"
                        >
                          <Minus className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateQuestProgress(quest.id, 1)}
                          aria-label={`Log check-in for ${quest.title}`}
                          className="flex-1 h-11 rounded-xl bg-[#FAF8F5] hover:bg-[#EAE2D4] border border-[#E5DEC9] text-[#1E1E1E] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Plus className="w-4 h-4 text-[#D96B43]" aria-hidden="true" />
                          <span>Log Day / Check-in</span>
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Completed Quests */}
      {completedQuests.length > 0 && (
        <section aria-labelledby="completed-quests-heading" className="space-y-2.5">
          <h2
            id="completed-quests-heading"
            className="font-display text-sm font-bold text-[#5C5852]"
          >
            Completed ({completedQuests.length})
          </h2>
          <ul className="divide-y divide-[#E5DEC9]/80 border-t border-b border-[#E5DEC9]">
            {completedQuests.map((quest) => (
              <li key={quest.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-[#4A7C59] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#5C5852] line-through truncate">
                      {quest.title}
                    </p>
                    <p className="text-[11px] text-[#8A847A]">{quest.targetCategory}</p>
                  </div>
                </div>
                <span className="font-mono text-xs font-semibold text-[#4A7C59] whitespace-nowrap shrink-0">
                  +{quest.xpReward} XP
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
