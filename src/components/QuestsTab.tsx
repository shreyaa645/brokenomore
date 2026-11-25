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
import { liquidTapProps } from '../utils/liquidGlass';
import { SegmentedDotBar } from './HardwarePrimitives';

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
    <div className="px-4 sm:px-5 py-4 sm:py-5 space-y-5">
      {/* Header & Quest Generator CTA */}
      <section className="hw-module p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-lg font-bold text-[var(--hw-ink)]">
              Savings Quests
            </h1>
            <p className="text-xs text-[var(--hw-ink-muted)] mt-0.5 leading-relaxed">
              {activeQuests.length} active · {completedQuests.length} completed. Finish streaks to level up.
            </p>
          </div>
          <Trophy className="w-5 h-5 text-[var(--hw-amber-deep)] dark:text-[var(--hw-amber)] shrink-0 mt-0.5" aria-hidden="true" />
        </div>

        {aiError && (
          <div
            role="alert"
            className="mt-3.5 flex items-start gap-2 text-xs text-[var(--hw-danger)] bg-[var(--hw-danger-soft)] border border-[var(--hw-danger-border)] rounded-xl px-3.5 py-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="leading-relaxed">{aiError}</span>
          </div>
        )}

        <button
          type="button"
          onClick={onGenerateAiQuests}
          disabled={isGeneratingAi}
          {...liquidTapProps(12)}
          className="mt-4 w-full h-12 rounded-xl glass-btn-amber disabled:opacity-70 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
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
              className="hw-module p-5 animate-pulse space-y-2.5"
            >
              <div className="h-4 w-2/3 rounded bg-[var(--hw-surface-alt)]" />
              <div className="h-3 w-full rounded bg-[var(--hw-surface-alt)]/75" />
              <div className="h-9 w-32 rounded-xl bg-[var(--hw-surface-alt)]" />
            </div>
          ))}
        </div>
      )}

      {/* AI Suggested Custom Quests */}
      {!isGeneratingAi && unacceptedSuggestions.length > 0 && (
        <section aria-labelledby="ai-suggested-quests-heading" className="space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <h2
              id="ai-suggested-quests-heading"
              className="font-display text-sm font-bold text-[var(--hw-ink)]"
            >
              Tailored For Your Top Leaks
            </h2>
            <span className="font-mono text-[11px] text-[var(--hw-ink-muted)]">AI Suggested</span>
          </div>

          {unacceptedSuggestions.map((suggestion, idx) => (
            <div
              key={`${suggestion.title}-${idx}`}
              className="hw-module border-[var(--hw-amber-border)] p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-[var(--hw-ink)] leading-snug">
                  {suggestion.title}
                </h3>
                <span className="font-mono text-xs font-bold text-[var(--hw-sage)] whitespace-nowrap shrink-0">
                  +{suggestion.xpReward} XP
                </span>
              </div>
              <p className="text-xs text-[var(--hw-ink-muted)] leading-relaxed">{suggestion.description}</p>
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[var(--hw-ink-subtle)]">
                  {suggestion.targetCategory} · {suggestion.target} check-ins
                </span>
                <button
                  type="button"
                  onClick={() => onAcceptSuggestedQuest(suggestion)}
                  {...liquidTapProps(12)}
                  className="px-4 h-10 rounded-full glass-btn-amber text-xs font-semibold cursor-pointer whitespace-nowrap"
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
        <h2 id="active-quests-heading" className="font-display text-base font-bold text-[var(--hw-ink)] px-0.5">
          Active Quests
        </h2>

        {activeQuests.length === 0 ? (
          <div className="hw-module p-6 text-center">
            <p className="font-display text-sm font-bold text-[var(--hw-ink)]">All quests cleared</p>
            <p className="text-xs text-[var(--hw-ink-muted)] mt-1">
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
                  className="hw-module p-5 space-y-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-bold text-[var(--hw-ink)] leading-snug">
                        {quest.title}
                      </h3>
                      <p className="text-xs text-[var(--hw-ink-muted)] mt-1 leading-relaxed">
                        {quest.description}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-bold text-[var(--hw-sage)] whitespace-nowrap shrink-0">
                      +{quest.xpReward} XP
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs text-[var(--hw-ink-muted)]">
                    <span>
                      {quest.targetCategory}
                      {quest.isAiGenerated && ' · AI Tailored'}
                    </span>
                    <span className="font-mono font-semibold text-[var(--hw-ink)] tabular-nums">
                      {quest.progress} / {quest.target}
                    </span>
                  </div>

                  <SegmentedDotBar
                    percent={pct}
                    segments={18}
                    tone={isReadyToClaim ? 'sage' : 'amber'}
                    size="sm"
                    label={`${quest.title} progress ${pct}%`}
                  />

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    {isReadyToClaim ? (
                      <button
                        type="button"
                        onClick={() => onClaimQuest(quest.id)}
                        {...liquidTapProps(14)}
                        className="w-full h-11 rounded-full glass-btn-sage text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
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
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full glass-btn disabled:opacity-40 cursor-pointer"
                        >
                          <Minus className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateQuestProgress(quest.id, 1)}
                          {...liquidTapProps(10)}
                          aria-label={`Log check-in for ${quest.title}`}
                          className="flex-1 h-11 rounded-full glass-btn text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-4 h-4 text-[#E57A44] dark:text-[#93C572]" aria-hidden="true" />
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
        <section aria-labelledby="completed-quests-heading" className="hw-module p-5 space-y-2.5">
          <h2
            id="completed-quests-heading"
            className="font-display text-sm font-bold text-[var(--hw-ink-muted)]"
          >
            Completed ({completedQuests.length})
          </h2>
          <ul className="divide-y divide-[var(--hw-border)]">
            {completedQuests.map((quest) => (
              <li key={quest.id} className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-[var(--hw-sage)] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--hw-ink-muted)] line-through truncate">
                      {quest.title}
                    </p>
                    <p className="text-[11px] text-[var(--hw-ink-subtle)]">{quest.targetCategory}</p>
                  </div>
                </div>
                <span className="font-mono text-xs font-semibold text-[var(--hw-sage)] whitespace-nowrap shrink-0">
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
