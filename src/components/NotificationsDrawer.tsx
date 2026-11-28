import { ArrowLeftRight, Bell, Sparkles, Trash2, X } from 'lucide-react';
import type { LowBalanceAlertItem } from '../types';
import { formatINR, formatRelativeTime } from '../utils/finance';
import { liquidTapProps } from '../utils/liquidGlass';

interface NotificationsDrawerProps {
  isOpen: boolean;
  alerts: LowBalanceAlertItem[];
  onClose: () => void;
  onTopUpCard: (cardId: string) => void;
  onClearAll: () => void;
}

export function NotificationsDrawer({
  isOpen,
  alerts,
  onClose,
  onTopUpCard,
  onClearAll,
}: NotificationsDrawerProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[3px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nudges-drawer-title"
      data-testid="nudges-drawer"
    >
      <div className="w-full max-w-[430px] bg-[var(--hw-surface)] rounded-t-3xl sm:rounded-3xl border border-[var(--hw-border)] shadow-2xl max-h-[84dvh] flex flex-col overflow-hidden transition-colors duration-300">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 pt-4 sm:pt-5 pb-3 border-b border-[var(--hw-border)] shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2
                id="nudges-drawer-title"
                className="font-display text-lg font-bold text-[var(--hw-ink)]"
              >
                AI Nudges &amp; Alerts
              </h2>
              {alerts.length > 0 && (
                <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--hw-surface-alt)] text-[var(--hw-ink-muted)] tabular-nums">
                  {alerts.length}
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--hw-ink-muted)] mt-0.5">
              Personal bestie roasts when a Salary Card runs critically low
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Nudges and Alerts"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[var(--hw-ink-muted)] hover:bg-[var(--hw-surface-alt)] hover:text-[var(--hw-ink)] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          {alerts.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl mx-auto bg-[var(--hw-sage-soft)] border border-[var(--hw-sage-border)] flex items-center justify-center text-[var(--hw-sage)]">
                <Bell className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="font-display text-sm font-bold text-[var(--hw-ink)]">
                All Salary Cards are chilling
              </p>
              <p className="text-xs text-[var(--hw-ink-muted)] max-w-[260px] mx-auto leading-relaxed">
                Whenever any card drops below 20% or ₹300, your AI bestie will drop a personalized
                roast right here.
              </p>
            </div>
          ) : (
            <ul className="space-y-3" data-testid="nudges-list">
              {alerts.map((item) => (
                <li
                  key={item.id}
                  data-testid="nudge-history-item"
                  className="rounded-2xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start gap-3">
                    <div
                      className="w-10 h-10 rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] flex items-center justify-center text-lg shrink-0"
                      aria-hidden="true"
                    >
                      {item.emoji}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.06em] font-semibold text-[#E56B2D] dark:text-[#93C572]">
                          <Sparkles className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                          <span>{item.vibeTag}</span>
                        </span>
                        <span className="font-mono text-[10px] text-[var(--hw-ink-subtle)] whitespace-nowrap">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>

                      <p className="font-display text-[13.5px] font-bold text-[var(--hw-ink)] mt-0.5 leading-snug">
                        {item.title}
                      </p>
                      <p className="text-xs text-[var(--hw-ink-muted)] mt-1 leading-relaxed">
                        {item.message}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[var(--hw-border)] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-[10.5px] font-semibold tabular-nums px-2 py-0.5 rounded-full bg-[var(--hw-danger-soft)] text-[var(--hw-danger)] border border-[var(--hw-danger-border)] whitespace-nowrap">
                        {formatINR(item.remainingBalance)} left ({item.percentLeft}%)
                      </span>
                      <span className="text-[11px] text-[var(--hw-ink-muted)] truncate">
                        {item.cardName}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onTopUpCard(item.cardId);
                      }}
                      {...liquidTapProps(10)}
                      className="h-8 px-2.5 rounded-full glass-btn text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3 h-3 text-[#E56B2D] dark:text-[#93C572]" aria-hidden="true" />
                      <span>Top Up / Cover</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Footer */}
        {alerts.length > 0 && (
          <div className="px-4 sm:px-5 py-3.5 border-t border-[var(--hw-border)] shrink-0">
            <button
              type="button"
              onClick={onClearAll}
              className="w-full h-10 rounded-xl bg-transparent hover:bg-[var(--hw-surface-alt)] border border-[var(--hw-border)] text-xs font-semibold text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Alert History</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
