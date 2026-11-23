import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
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
import { CardIcon } from './CardIcon';
import { AffordabilityBar } from './AffordabilityBar';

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
          bg: 'bg-[#E9F1EC]',
          text: 'text-[#366144]',
          border: 'border-[#C6DACD]',
          Icon: CheckCircle2,
        }
      : stats.statusMode === 'Watch Out'
        ? {
            bg: 'bg-[#FBF3E4]',
            text: 'text-[#8F5B14]',
            border: 'border-[#E9D3A9]',
            Icon: AlertTriangle,
          }
        : {
            bg: 'bg-[#FBEAE3]',
            text: 'text-[#A83E1B]',
            border: 'border-[#EAC1B2]',
            Icon: Flame,
          };

  const StatusIcon = statusConfig.Icon;

  return (
    <div className="px-5 py-5 space-y-6">
      {/* Remaining Total Salary & Safe-to-Spend Hero Card */}
      <section
        aria-labelledby="remaining-salary-heading"
        className="rounded-2xl bg-[#F2EDE4] border border-[#E5DEC9] p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1
              id="remaining-salary-heading"
              className="text-xs font-semibold text-[#5C5852] tracking-wide"
            >
              Remaining Total Salary
            </h1>
            <p className="text-xs text-[#8A847A] mt-0.5">
              Safe-to-spend:{' '}
              <strong
                data-testid="safe-to-spend-amount"
                className="font-mono text-[#1E1E1E] tabular-nums"
              >
                {formatINR(stats.safeToSpendDaily)}/day
              </strong>{' '}
              ({stats.remainingDaysInMonth}d left)
            </p>
          </div>

          <span
            data-testid="budget-status-pill"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 ${statusConfig.bg} ${statusConfig.text} ${statusConfig.border}`}
          >
            <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{stats.statusMode}</span>
          </span>
        </div>

        <div className="mt-3.5 flex items-baseline gap-2">
          <span
            data-testid="remaining-salary-amount"
            className="font-display text-[38px] leading-none font-extrabold tracking-tight text-[#1E1E1E] tabular-nums"
          >
            {formatINR(stats.remainingSalary)}
          </span>
          <span className="text-xs font-medium text-[#5C5852]">
            of {formatINR(profile.monthlyAllowance)}
          </span>
        </div>

        {/* Spendable Pool Progress Bar */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-[#5C5852]">Spendable pool used</span>
            <span className="font-mono font-semibold text-[#1E1E1E] tabular-nums">
              {stats.budgetUsedPercent}%
            </span>
          </div>
          <div
            className="h-2.5 w-full rounded-full bg-[#E5DEC9] overflow-hidden"
            role="progressbar"
            aria-valuenow={stats.budgetUsedPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Monthly budget used"
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ease-out ${
                stats.statusMode === 'Ramen Mode'
                  ? 'bg-[#D96B43]'
                  : stats.statusMode === 'Watch Out'
                    ? 'bg-[#B67A28]'
                    : 'bg-[#4A7C59]'
              }`}
              style={{ width: `${stats.budgetUsedPercent}%` }}
            />
          </div>
        </div>

        {/* 3-Column Footer */}
        <div className="mt-4 pt-3.5 border-t border-[#E5DEC9] grid grid-cols-3 gap-2">
          <div>
            <p className="text-[11px] text-[#5C5852]">Spent (Mo)</p>
            <p className="font-mono text-sm font-bold text-[#1E1E1E] tabular-nums mt-0.5">
              {formatINR(stats.totalSpent)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#5C5852]">Savings Goal</p>
            <p className="font-mono text-sm font-bold text-[#1E1E1E] tabular-nums mt-0.5">
              {formatINR(profile.savingsGoal)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#5C5852]">Savings Vault</p>
            <p
              data-testid="savings-vault-amount"
              className="font-mono text-sm font-bold text-[#4A7C59] tabular-nums mt-0.5"
            >
              {formatINR(profile.savingsVault || 0)}
            </p>
          </div>
        </div>
      </section>

      {/* Dynamic Salary Cards (Envelopes) Horizontal Showcase */}
      <section aria-labelledby="salary-cards-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="salary-cards-heading" className="font-display text-base font-bold text-[#1E1E1E]">
            Salary Cards ({cardBalances.length})
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onSimulatePaydayRollover}
              className="h-9 px-2.5 rounded-xl bg-[#E9F1EC] hover:bg-[#DCE9E1] border border-[#C6DACD] text-[#366144] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <PiggyBank className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Rollover</span>
            </button>
            <button
              type="button"
              onClick={onOpenCardSetup}
              aria-label="Edit Salary Cards"
              className="h-9 px-2.5 rounded-xl bg-[#F2EDE4] hover:bg-[#EAE2D4] border border-[#E5DEC9] text-[#1E1E1E] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#D96B43]" aria-hidden="true" />
              <span>Edit</span>
            </button>
          </div>
        </div>

        <div className="flex gap-3 overflow-x-auto pb-2 -mx-5 px-5 snap-x snap-mandatory">
          {cardBalances.map((cb) => {
            const isLowOrOver = cb.status === 'danger' || cb.remaining <= 500;
            const barColor =
              cb.status === 'danger'
                ? 'bg-[#D96B43]'
                : cb.status === 'warning'
                  ? 'bg-[#B67A28]'
                  : 'bg-[#4A7C59]';

            return (
              <article
                key={cb.card.id}
                data-testid={`salary-card-${cb.card.id}`}
                className="w-[238px] shrink-0 snap-start rounded-2xl bg-[#F2EDE4] border border-[#E5DEC9] p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] flex items-center justify-center text-[#D96B43] shrink-0">
                      <CardIcon icon={cb.card.icon} className="w-4 h-4" />
                    </div>
                    <h3 className="font-display text-xs font-bold text-[#1E1E1E] leading-snug line-clamp-2">
                      {cb.card.name}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenScanPayForCard(cb.card.id)}
                    aria-label={`Pay from ${cb.card.name}`}
                    className="h-8 px-2.5 rounded-lg bg-[#1E1E1E] hover:bg-[#33302C] text-[#FAF8F5] text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <QrCode className="w-3 h-3" aria-hidden="true" />
                    <span>Pay</span>
                  </button>
                </div>

                <div>
                  <p className="text-[10px] text-[#5C5852]">Remaining Balance</p>
                  <p
                    className={`font-mono text-xl font-extrabold tabular-nums mt-0.5 ${
                      cb.remaining < 0
                        ? 'text-[#B84B24]'
                        : cb.status === 'danger'
                          ? 'text-[#B84B24]'
                          : 'text-[#1E1E1E]'
                    }`}
                  >
                    {formatINR(cb.remaining)}
                  </p>
                  <p className="text-[11px] text-[#5C5852] mt-0.5 font-mono tabular-nums">
                    {formatINR(cb.spent)} / {formatINR(cb.card.allocatedAmount)}
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="h-2 w-full rounded-full bg-[#E5DEC9] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${cb.percentUsed}%` }}
                    />
                  </div>

                  {isLowOrOver ? (
                    <button
                      type="button"
                      onClick={() => onOpenCoverTransfer(cb.card.id)}
                      className="w-full h-9 rounded-xl bg-[#FDF1EC] hover:bg-[#F9E2D8] border border-[#EAC1B2] text-[#A83E1B] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Cover from Another Card</span>
                    </button>
                  ) : (
                    <div className="flex items-center justify-between text-[11px] text-[#5C5852]">
                      <span>{cb.percentUsed}% used</span>
                      <button
                        type="button"
                        onClick={() => onOpenCoverTransfer(cb.card.id)}
                        className="text-[#5C5852] hover:text-[#1E1E1E] font-medium underline underline-offset-2 cursor-pointer"
                      >
                        Top up
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Bank Statement Import & Quick AI Drop Actions */}
      <section aria-label="Smart import shortcuts" className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onOpenStatementImport}
          className="h-12 px-3 rounded-xl bg-[#FAF8F5] hover:bg-[#F2EDE4] border border-[#E5DEC9] text-[#1E1E1E] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <FileSpreadsheet className="w-4 h-4 text-[#4A7C59] shrink-0" aria-hidden="true" />
          <span className="truncate">Import Statement</span>
        </button>

        <button
          type="button"
          onClick={onNavigateAiDrop}
          className="h-12 px-3 rounded-xl bg-[#FAF8F5] hover:bg-[#F2EDE4] border border-[#E5DEC9] text-[#1E1E1E] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-[#D96B43] shrink-0" aria-hidden="true" />
          <span className="truncate">AI Drop / Paste</span>
        </button>
      </section>

      {/* What-If Affordability Check */}
      <AffordabilityBar profile={profile} cardBalances={cardBalances} stats={stats} />

      {/* Recent Transactions Feed */}
      <section aria-labelledby="recent-tx-heading">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 id="recent-tx-heading" className="font-display text-base font-bold text-[#1E1E1E]">
            This Month&rsquo;s Spends
          </h2>

          <div
            role="group"
            aria-label="Filter transactions"
            className="inline-flex items-center p-0.5 rounded-xl bg-[#F2EDE4] border border-[#E5DEC9]"
          >
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-3 min-h-[34px] text-xs font-semibold rounded-[10px] transition-colors whitespace-nowrap cursor-pointer ${
                filterMode === 'all'
                  ? 'bg-[#FAF8F5] text-[#1E1E1E] shadow-xs'
                  : 'text-[#5C5852] hover:text-[#1E1E1E]'
              }`}
            >
              All ({transactions.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('impulse')}
              className={`px-3 min-h-[34px] text-xs font-semibold rounded-[10px] transition-colors whitespace-nowrap cursor-pointer ${
                filterMode === 'impulse'
                  ? 'bg-[#FAF8F5] text-[#D96B43] shadow-xs'
                  : 'text-[#5C5852] hover:text-[#1E1E1E]'
              }`}
            >
              Impulse ({stats.impulseCount})
            </button>
          </div>
        </div>

        {visibleTransactions.length === 0 ? (
          <div className="rounded-2xl bg-[#F2EDE4]/60 border border-[#E5DEC9] p-6 text-center">
            <p className="font-display text-sm font-bold text-[#1E1E1E]">
              {filterMode === 'impulse' ? 'Zero impulse spends this month' : 'No expenses logged yet'}
            </p>
            <p className="text-xs text-[#5C5852] mt-1 leading-relaxed">
              {filterMode === 'impulse'
                ? 'Your streak is spotless. Keep those late-night cravings in check.'
                : 'Tap Scan & Pay below or import your bank statement to populate your cards.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#E5DEC9]/80 border-t border-b border-[#E5DEC9]">
            {visibleTransactions.map((tx) => {
              const cardName = tx.cardId ? cardNameById.get(tx.cardId) : undefined;
              return (
                <li
                  key={tx.id}
                  data-testid="transaction-row"
                  className="py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-[#1E1E1E] truncate">{tx.title}</p>
                      {tx.isImpulse && (
                        <span className="text-[11px] font-semibold text-[#B84B24] whitespace-nowrap shrink-0">
                          · Impulse
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-xs text-[#5C5852]">
                      <span>{cardName ?? tx.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        {tx.source === 'upi-scan-pay' && (
                          <QrCode className="w-3 h-3 text-[#D96B43]" aria-hidden="true" />
                        )}
                        {(tx.source === 'ai-text' || tx.source === 'order-paste') && (
                          <Sparkles className="w-3 h-3 text-[#D96B43]" aria-hidden="true" />
                        )}
                        {(tx.source === 'ai-receipt' || tx.source === 'bank-statement') && (
                          <Receipt className="w-3 h-3 text-[#4A7C59]" aria-hidden="true" />
                        )}
                        <span>{SOURCE_LABELS[tx.source]}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(tx.timestamp)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <span className="font-mono text-sm font-bold text-[#1E1E1E] tabular-nums">
                      {formatINR(tx.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteTransaction(tx.id)}
                      aria-label={`Delete ${tx.title}`}
                      className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#8A847A] hover:text-[#B84B24] hover:bg-[#FDF1EC] transition-colors cursor-pointer"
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
    </div>
  );
}
