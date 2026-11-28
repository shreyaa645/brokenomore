import { ArrowLeftRight, Sparkles, X } from 'lucide-react';
import type { LowBalanceAlertItem } from '../types';
import { formatINR } from '../utils/finance';
import { liquidTapProps } from '../utils/liquidGlass';

interface LowBalanceIslandAlertProps {
  alert: LowBalanceAlertItem | null;
  onDismiss: () => void;
  onTopUpCard: (cardId: string) => void;
}

export function LowBalanceIslandAlert({
  alert,
  onDismiss,
  onTopUpCard,
}: LowBalanceIslandAlertProps) {
  if (!alert) return null;

  const isCritical = alert.tier === '5pct';

  return (
    <div
      role="status"
      aria-live="assertive"
      data-testid="low-balance-island-alert"
      className="fixed top-3 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-24px)] max-w-[404px] animate-card-settle"
    >
      <div
        className={`relative overflow-hidden rounded-[26px] backdrop-blur-2xl border p-3.5 transition-all duration-300 ${
          isCritical
            ? 'bg-[rgba(255,251,248,0.92)] dark:bg-[rgba(40,25,36,0.94)] border-[#E57A44]/55 dark:border-[#E57A44]/50 shadow-[0_18px_46px_rgba(229,122,68,0.22),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_20px_52px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)]'
            : 'bg-[rgba(255,255,255,0.9)] dark:bg-[rgba(38,27,37,0.93)] border-[rgba(229,122,68,0.35)] dark:border-[rgba(147,197,114,0.35)] shadow-[0_18px_44px_rgba(42,27,40,0.16),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_20px_52px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.1)]'
        }`}
      >
        <div className="flex items-start gap-3">
          {/* Custom AI Emoji Tile */}
          <div
            className="w-11 h-11 rounded-2xl bg-[var(--hw-amber-soft)] border border-[var(--hw-amber-border)] flex items-center justify-center text-xl shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]"
            aria-hidden="true"
          >
            {alert.emoji}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-[0.06em] font-semibold text-[#E56B2D] dark:text-[#93C572] truncate">
                  <Sparkles className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                  <span>{alert.vibeTag}</span>
                </span>
              </div>

              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss low-balance alert"
                className="w-6 h-6 -mr-1 -mt-0.5 flex items-center justify-center rounded-full text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)] hover:bg-[var(--hw-surface-alt)] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <p className="font-display text-[14px] font-bold text-[var(--hw-ink)] leading-snug mt-0.5 truncate">
              {alert.title}
            </p>
            <p className="text-[12px] leading-relaxed text-[var(--hw-ink-muted)] mt-0.5">
              {alert.message}
            </p>
          </div>
        </div>

        <div className="mt-3 pt-2.5 border-t border-[var(--hw-border)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              data-testid="island-remaining-pill"
              className="inline-flex items-center px-2.5 py-1 rounded-full font-mono text-[11px] font-bold tabular-nums bg-[var(--hw-danger-soft)] text-[var(--hw-danger)] border border-[var(--hw-danger-border)] whitespace-nowrap"
            >
              {formatINR(alert.remainingBalance)} left
            </span>
            <span className="text-[11px] text-[var(--hw-ink-muted)] truncate">
              {alert.cardName}
            </span>
          </div>

          <button
            type="button"
            data-testid="island-topup-btn"
            onClick={() => {
              onDismiss();
              onTopUpCard(alert.cardId);
            }}
            {...liquidTapProps(12)}
            className="h-8 px-3 rounded-full glass-btn-amber text-[11.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeftRight className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>Top Up / Cover</span>
          </button>
        </div>
      </div>
    </div>
  );
}
