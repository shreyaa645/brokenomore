import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Flame,
  PiggyBank,
  QrCode,
  Receipt,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  BudgetStats,
  SalaryCard,
  SalaryCardBalance,
  Transaction,
  UserProfile,
} from '../types';
import { formatINR, formatRelativeTime } from '../utils/finance';
import { AffordabilityBar } from './AffordabilityBar';
import { AnimatedINR, ScrollReveal, SegmentedDotBar } from './HardwarePrimitives';
import { SalaryCardCarousel } from './SalaryCardCarousel';

interface DashboardTabProps {
  profile: UserProfile;
  cards: SalaryCard[];
  cardBalances: SalaryCardBalance[];
  transactions: Transaction[];
  stats: BudgetStats;
  onDeleteTransaction: (id: string) => void;
  onNavigateAiDrop: () => void;
  onOpenCardSetup: () => void;
  onOpenScanPayForCard: (cardId: string) => void;
  onOpenCoverTransfer: (targetCardId: string) => void;
  onOpenStatementImport: () => void;
  onSimulatePaydayRollover: () => void;
  unspentRolloverPreview: number;
}

const SOURCE_LABELS: Record<Transaction['source'], string> = {
  'upi-scan-pay': 'UPI Scan & Pay',
  'order-paste': 'Order Paste',
  'bank-statement': 'Bank Statement',
  'ai-text': 'AI Text',
  'ai-receipt': 'Receipt Scan',
  manual: 'Manual',
};

export function DashboardTab({
  profile,
  cards,
  cardBalances,
  transactions,
  stats,
  onDeleteTransaction,
  onNavigateAiDrop,
  onOpenCardSetup,
  onOpenScanPayForCard,
  onOpenCoverTransfer,
  onOpenStatementImport,
  onSimulatePaydayRollover,
  unspentRolloverPreview,
}: DashboardTabProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'impulse'>('all');

  const cardNameById = new Map(cards.map((c) => [c.id, c.name]));

  const visibleTransactions =
    filterMode === 'impulse'
      ? transactions.filter((t) => t.isImpulse)
      : transactions;

  const statusConfig =
    stats.statusMode === 'Chill Mode'
      ? {
          bg: 'bg-[var(--hw-sage-soft)]',
          text: 'text-[var(--hw-sage)]',
          border: 'border-[var(--hw-sage-border)]',
          tone: 'sage' as const,
          Icon: CheckCircle2,
        }
      : stats.statusMode === 'Watch Out'
        ? {
            bg: 'bg-[var(--hw-amber-soft)]',
            text: 'text-[var(--hw-amber-text)]',
            border: 'border-[var(--hw-amber-border)]',
            tone: 'amber' as const,
            Icon: AlertTriangle,
          }
        : {
            bg: 'bg-[var(--hw-danger-soft)]',
            text: 'text-[var(--hw-danger)]',
            border: 'border-[var(--hw-danger-border)]',
            tone: 'danger' as const,
            Icon: Flame,
          };

  const StatusIcon = statusConfig.Icon;

  return (
    <div className="px-4 sm:px-5 py-4 sm:py-5 space-y-5 sm:space-y-6">
      {/* Zone 1: Hero Remaining Salary Porcelain / Aubergine Module */}
      <ScrollReveal>
        <section
          aria-labelledby="remaining-salary-heading"
          className="hw-module p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1
                id="remaining-salary-heading"
                className="text-xs font-semibold text-[var(--hw-ink-muted)]"
              >
                Remaining Total Salary
              </h1>
              <p className="text-xs text-[var(--hw-ink-muted)] mt-1">
                Safe-to-spend:{' '}
                <strong
                  data-testid="safe-to-spend-amount"
                  className="font-mono text-[var(--hw-ink)] tabular-nums"
                >
                  {formatINR(stats.safeToSpendDaily)}/day
                </strong>{' '}
                · {stats.remainingDaysInMonth}d left
              </p>
            </div>

            <span
              data-testid="budget-status-pill"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap shrink-0 ${statusConfig.bg} ${statusConfig.text} ${statusConfig.border}`}
            >
              <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{stats.statusMode}</span>
            </span>
          </div>

          <div className="flex items-baseline gap-2.5 pt-0.5">
            <AnimatedINR
              value={stats.remainingSalary}
              testId="remaining-salary-amount"
              className="font-display text-[42px] leading-none font-bold tracking-tight text-[var(--hw-ink)]"
            />
            <span className="font-mono text-xs text-[var(--hw-ink-muted)] tabular-nums">
              / {formatINR(profile.monthlyAllowance)}
            </span>
          </div>

          {/* Sequential Pistachio LED Usage Bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--hw-ink-muted)]">Spendable pool used</span>
              <span className="font-mono font-semibold text-[var(--hw-ink)] tabular-nums">
                {stats.budgetUsedPercent}%
              </span>
            </div>
            <SegmentedDotBar
              percent={stats.budgetUsedPercent}
              segments={22}
              tone={statusConfig.tone}
              size="md"
              label="Monthly budget used"
            />
          </div>

          {/* 3 Clean Sub-Metrics */}
          <div className="pt-4 border-t border-[var(--hw-border)] grid grid-cols-3 gap-3">
            <div>
              <p className="text-[11px] text-[var(--hw-ink-muted)]">Spent (Mo)</p>
              <p className="font-mono text-sm font-semibold text-[var(--hw-ink)] tabular-nums mt-0.5">
                {formatINR(stats.totalSpent)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--hw-ink-muted)]">Savings Goal</p>
              <p className="font-mono text-sm font-semibold text-[var(--hw-ink)] tabular-nums mt-0.5">
                {formatINR(profile.savingsGoal)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--hw-ink-muted)]">Savings Vault</p>
              <p
                data-testid="savings-vault-amount"
                className="font-mono text-sm font-semibold text-[var(--hw-sage)] tabular-nums mt-0.5"
              >
                {formatINR(profile.savingsVault || 0)}
              </p>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* Zone 2: Single-Card Swipeable Salary Envelope Carousel with Side-Peek Framing */}
      <ScrollReveal delayMs={40}>
        <section aria-labelledby="salary-cards-heading" className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h2
              id="salary-cards-heading"
              className="font-display text-base font-bold text-[var(--hw-ink)]"
            >
              Salary Cards
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="rollover-btn"
                onClick={onSimulatePaydayRollover}
                aria-label={
                  unspentRolloverPreview > 0
                    ? `Rollover ${formatINR(unspentRolloverPreview)} to Savings Vault`
                    : 'Nothing left to roll over for this cycle'
                }
                className={`h-9 px-3.5 rounded-full glass-btn text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-opacity ${
                  unspentRolloverPreview <= 0 ? 'opacity-60' : ''
                }`}
              >
                <PiggyBank className="w-3.5 h-3.5 text-[var(--hw-sage)]" aria-hidden="true" />
                <span>{unspentRolloverPreview <= 0 ? 'Rolled Over' : 'Rollover'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenCardSetup}
                aria-label="Edit Salary Cards"
                className="h-9 px-3.5 rounded-full glass-btn text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal
                  className="w-3.5 h-3.5 text-[#E57A44] dark:text-[#DCA134]"
                  aria-hidden="true"
                />
                <span>Edit</span>
              </button>
            </div>
          </div>

          <SalaryCardCarousel
            cardBalances={cardBalances}
            onOpenScanPayForCard={onOpenScanPayForCard}
            onOpenCoverTransfer={onOpenCoverTransfer}
          />
        </section>
      </ScrollReveal>

      {/* Zone 3: Specular Glass Quick Actions + What-If Affordability */}
      <ScrollReveal delayMs={70}>
        <section aria-label="Smart import shortcuts" className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onOpenStatementImport}
              className="h-[54px] sm:h-[58px] px-2.5 sm:px-3.5 rounded-full glass-btn text-left flex items-center gap-2 sm:gap-2.5 cursor-pointer min-w-0"
            >
              <span className="w-7 h-7 sm:w-9 sm:h-9 rounded-full bg-[var(--hw-sage-soft)] border border-[var(--hw-sage-border)] flex items-center justify-center text-[var(--hw-sage)] shrink-0">
                <FileSpreadsheet className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[11px] sm:text-xs font-semibold text-[var(--hw-ink)] truncate">
                  Import Statement
                </span>
                <span className="block text-[9.5px] sm:text-[10px] text-[var(--hw-ink-muted)] truncate">
                  CSV · PDF · +100 XP
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={onNavigateAiDrop}
              className="h-[54px] sm:h-[58px] px-2.5 sm:px-3.5 rounded-full glass-btn text-left flex items-center gap-2 sm:gap-2.5 cursor-pointer min-w-0"
            >
              <span className="w-7 h-7 sm:w-9 sm:h-9 rounded-full bg-[var(--hw-amber-soft)] border border-[var(--hw-amber-border)] flex items-center justify-center text-[#E57A44] dark:text-[#DCA134] shrink-0">
                <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[11px] sm:text-xs font-semibold text-[var(--hw-ink)] truncate">
                  AI Quick Drop
                </span>
                <span className="block text-[9.5px] sm:text-[10px] text-[var(--hw-ink-muted)] truncate">
                  Text · Receipt · Paste
                </span>
              </span>
            </button>
          </div>

          <AffordabilityBar profile={profile} cardBalances={cardBalances} stats={stats} />
        </section>
      </ScrollReveal>

      {/* Zone 4: Breathable Recent Transactions Feed */}
      <ScrollReveal delayMs={90}>
        <section aria-labelledby="recent-tx-heading" className="hw-module p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="recent-tx-heading"
              className="font-display text-[15px] font-bold text-[var(--hw-ink)] whitespace-nowrap truncate min-w-0"
            >
              This Month&rsquo;s Spends
            </h2>

            <div
              role="group"
              aria-label="Filter transactions"
              className="inline-flex items-center p-0.5 sm:p-1 rounded-full bg-[var(--hw-surface-alt)] border border-[var(--hw-border)] shrink-0"
            >
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-2.5 sm:px-3 min-h-[28px] text-[10.5px] sm:text-[11px] font-semibold rounded-full transition-all whitespace-nowrap cursor-pointer ${
                  filterMode === 'all'
                    ? 'bg-[var(--hw-surface)] text-[var(--hw-ink)] shadow-xs'
                    : 'text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)]'
                }`}
              >
                All ({transactions.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('impulse')}
                className={`px-2.5 sm:px-3 min-h-[28px] text-[10.5px] sm:text-[11px] font-semibold rounded-full transition-all whitespace-nowrap cursor-pointer ${
                  filterMode === 'impulse'
                    ? 'bg-[#E57A44] text-white dark:bg-[#93C572] dark:text-[#1A121A] shadow-xs'
                    : 'text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)]'
                }`}
              >
                Impulse ({stats.impulseCount})
              </button>
            </div>
          </div>

          {visibleTransactions.length === 0 ? (
            <div className="rounded-2xl bg-[var(--hw-surface-alt)]/55 border border-[var(--hw-border)] p-6 text-center">
              <p className="font-display text-sm font-bold text-[var(--hw-ink)]">
                {filterMode === 'impulse' ? 'Zero impulse spends this month' : 'No expenses logged yet'}
              </p>
              <p className="text-xs text-[var(--hw-ink-muted)] mt-1 leading-relaxed">
                {filterMode === 'impulse'
                  ? 'Your streak is spotless. Keep those late-night cravings in check.'
                  : 'Tap Scan & Pay below or import your bank statement to populate your cards.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--hw-border)]">
              {visibleTransactions.map((tx) => {
                const cardName = tx.cardId ? cardNameById.get(tx.cardId) : undefined;
                return (
                  <li
                    key={tx.id}
                    data-testid="transaction-row"
                    className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-semibold text-[var(--hw-ink)] truncate">
                          {tx.title}
                        </p>
                        {tx.isImpulse && (
                          <span className="text-[11px] font-semibold text-[#E56B2D] dark:text-[#E57A44] whitespace-nowrap shrink-0">
                            · Impulse
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--hw-ink-muted)]">
                        <span>{cardName ?? tx.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          {tx.source === 'upi-scan-pay' && (
                            <QrCode className="w-3 h-3 text-[#E57A44] dark:text-[#93C572]" aria-hidden="true" />
                          )}
                          {(tx.source === 'ai-text' || tx.source === 'order-paste') && (
                            <Sparkles className="w-3 h-3 text-[#E57A44] dark:text-[#DCA134]" aria-hidden="true" />
                          )}
                          {(tx.source === 'ai-receipt' || tx.source === 'bank-statement') && (
                            <Receipt className="w-3 h-3 text-[var(--hw-sage)]" aria-hidden="true" />
                          )}
                          <span>{SOURCE_LABELS[tx.source]}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(tx.timestamp)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-mono text-sm font-semibold text-[var(--hw-ink)] tabular-nums">
                        {formatINR(tx.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteTransaction(tx.id)}
                        aria-label={`Delete ${tx.title}`}
                        className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-full text-[var(--hw-ink-subtle)] hover:text-[var(--hw-danger)] hover:bg-[var(--hw-danger-soft)] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </ScrollReveal>
    </div>
  );
}
