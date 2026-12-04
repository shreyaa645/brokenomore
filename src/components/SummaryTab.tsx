import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  Flame,
  Repeat,
  Search,
} from 'lucide-react';
import type {
  AnalyticsTimeframe,
  BudgetStats,
  CoolOffItem,
  SalaryCard,
  SalaryCardBalance,
  Transaction,
  UserProfile,
} from '../types';
import {
  buildMonthlySummaries,
  computeTimeframeKpis,
  detectClientAnomaliesAndLeaks,
} from '../utils/analytics';
import { formatINR } from '../utils/finance';
import { AffordabilityBar } from './AffordabilityBar';
import { CardIcon } from './CardIcon';
import { SegmentedDotBar } from './HardwarePrimitives';

interface SummaryTabProps {
  profile: UserProfile;
  cards: SalaryCard[];
  cardBalances: SalaryCardBalance[];
  transactions: Transaction[];
  currentMonthStats: BudgetStats;
  coolOffItems: CoolOffItem[];
  onFreezeImpulse: (
    query: string,
    verdict: 'Yes' | 'Tight' | 'No',
    recommendedCardName: string
  ) => void;
  onResolveCoolOff: (id: string, skipped: boolean) => void;
  onOpenRoastCard: () => void;
}

const TIMEFRAMES: Array<{ id: AnalyticsTimeframe; label: string }> = [
  { id: 'this-month', label: 'This Month' },
  { id: 'last-month', label: 'Last Month' },
  { id: 'last-3-months', label: 'Last 3 Months' },
  { id: 'last-6-months', label: 'Last 6 Months' },
  { id: 'all-time', label: 'All Time' },
];

export function SummaryTab({
  profile,
  cards,
  cardBalances,
  transactions,
  currentMonthStats,
  coolOffItems,
  onFreezeImpulse,
  onResolveCoolOff,
  onOpenRoastCard,
}: SummaryTabProps) {
  const [timeframe, setTimeframe] = useState<AnalyticsTimeframe>('this-month');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [detailFilter, setDetailFilter] = useState<'all' | 'impulse'>('all');

  const kpis = useMemo(
    () => computeTimeframeKpis(profile, transactions, timeframe),
    [profile, transactions, timeframe]
  );

  const monthlySummaries = useMemo(
    () => buildMonthlySummaries(profile, cards, transactions),
    [profile, cards, transactions]
  );

  const anomalyReport = useMemo(
    () => detectClientAnomaliesAndLeaks(transactions),
    [transactions]
  );

  const selectedMonth = useMemo(
    () => monthlySummaries.find((m) => m.monthKey === selectedMonthKey) ?? null,
    [monthlySummaries, selectedMonthKey]
  );

  // Month Detail Drill-Down View
  if (selectedMonth) {
    const filteredMonthTxs = selectedMonth.transactions.filter((tx) => {
      if (detailFilter === 'impulse' && !tx.isImpulse) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          tx.title.toLowerCase().includes(q) ||
          tx.category.toLowerCase().includes(q)
        );
      }
      return true;
    });

    return (
      <div className="px-4 sm:px-5 py-4 sm:py-5 space-y-5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setSelectedMonthKey(null);
              setSearchQuery('');
              setDetailFilter('all');
            }}
            aria-label="Back to all monthly summaries"
            className="w-10 h-10 rounded-full glass-btn flex items-center justify-center cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <div>
            <h1 className="font-display text-lg font-bold text-[var(--hw-ink)]">
              {selectedMonth.label}
            </h1>
            <p className="text-xs text-[var(--hw-ink-muted)]">
              {selectedMonth.transactions.length} transactions · Savings rate{' '}
              <span className="font-mono font-semibold text-[var(--hw-sage)]">
                {selectedMonth.savingsRatePercent}%
              </span>
            </p>
          </div>
        </div>

        {/* Month KPI Summary */}
        <section className="hw-module p-5 grid grid-cols-3 gap-3">
          <div>
            <p className="text-[11px] text-[var(--hw-ink-muted)]">Salary</p>
            <p className="font-mono text-sm font-semibold text-[var(--hw-ink)] tabular-nums mt-0.5">
              {formatINR(selectedMonth.income)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[var(--hw-ink-muted)]">Total Spent</p>
            <p className="font-mono text-sm font-semibold text-[var(--hw-danger)] tabular-nums mt-0.5">
              {formatINR(selectedMonth.totalSpent)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[var(--hw-ink-muted)]">Net Saved</p>
            <p
              className={`font-mono text-sm font-semibold tabular-nums mt-0.5 ${
                selectedMonth.netSaved >= 0 ? 'text-[var(--hw-sage)]' : 'text-[var(--hw-danger)]'
              }`}
            >
              {formatINR(selectedMonth.netSaved)}
            </p>
          </div>
        </section>

        {/* Highest Impulse Callout */}
        {selectedMonth.highestImpulseTx && (
          <div className="rounded-[20px] bg-[var(--hw-danger-soft)] border border-[var(--hw-danger-border)] px-5 py-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[var(--hw-danger)]">Highest Impulse Spend</p>
              <p className="text-xs font-semibold text-[var(--hw-ink)] truncate mt-0.5">
                {selectedMonth.highestImpulseTx.title}
              </p>
            </div>
            <span className="font-mono text-sm font-bold text-[var(--hw-danger)] tabular-nums shrink-0">
              {formatINR(selectedMonth.highestImpulseTx.amount)}
            </span>
          </div>
        )}

        {/* Every Salary Card Allocated vs Actual Spend */}
        <section aria-labelledby="month-cards-heading" className="space-y-3">
          <h2 id="month-cards-heading" className="font-display text-sm font-bold text-[var(--hw-ink)]">
            Salary Cards — Allocated vs Actual
          </h2>
          <div className="space-y-2.5">
            {selectedMonth.cardBreakdowns.map((cb) => (
              <div
                key={cb.card.id}
                className="hw-module p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CardIcon icon={cb.card.icon} className="w-4 h-4 text-[var(--hw-amber-deep)] dark:text-[var(--hw-amber)] shrink-0" />
                    <span className="text-xs font-bold text-[var(--hw-ink)] truncate">
                      {cb.card.name}
                    </span>
                  </div>
                  <span className="font-mono text-xs tabular-nums shrink-0">
                    <strong className="text-[var(--hw-ink)]">{formatINR(cb.spent)}</strong>
                    <span className="text-[var(--hw-ink-muted)]"> / {formatINR(cb.card.allocatedAmount)}</span>
                  </span>
                </div>
                <SegmentedDotBar
                  percent={cb.percentUsed}
                  segments={20}
                  tone={cb.status === 'danger' ? 'danger' : cb.status === 'warning' ? 'amber' : 'sage'}
                  size="sm"
                  label={`${cb.card.name} ${cb.percentUsed}% used`}
                />
              </div>
            ))}
          </div>
        </section>

        {/* Searchable / Filterable Transactions for Selected Month */}
        <section aria-labelledby="month-tx-heading" className="hw-module p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 id="month-tx-heading" className="font-display text-sm font-bold text-[var(--hw-ink)]">
              Month Transactions
            </h2>
            <div className="inline-flex p-1 rounded-full bg-[var(--hw-surface-alt)] border border-[var(--hw-border)]">
              <button
                type="button"
                onClick={() => setDetailFilter('all')}
                className={`px-3 h-7 rounded-full text-[11px] font-semibold cursor-pointer ${
                  detailFilter === 'all'
                    ? 'bg-[var(--hw-surface)] text-[var(--hw-ink)] shadow-xs'
                    : 'text-[var(--hw-ink-muted)]'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setDetailFilter('impulse')}
                className={`px-3 h-7 rounded-full text-[11px] font-semibold cursor-pointer ${
                  detailFilter === 'impulse'
                    ? 'bg-[#E57A44] text-white dark:bg-[#93C572] dark:text-[#1A121A] shadow-xs'
                    : 'text-[var(--hw-ink-muted)]'
                }`}
              >
                Impulse
              </button>
            </div>
          </div>

          <div className="relative">
            <Search
              className="w-4 h-4 text-[var(--hw-ink-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <label htmlFor="month-tx-search" className="sr-only">
              Search transactions in {selectedMonth.label}
            </label>
            <input
              id="month-tx-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search in ${selectedMonth.label}...`}
              className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] text-xs text-[var(--hw-ink)] placeholder:text-[var(--hw-ink-subtle)] focus:outline-none focus:border-[var(--hw-amber)]"
            />
          </div>

          {filteredMonthTxs.length === 0 ? (
            <p className="text-xs text-[var(--hw-ink-muted)] text-center py-6">
              No matching transactions in {selectedMonth.label}.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--hw-border)]">
              {filteredMonthTxs.map((tx) => (
                <li key={tx.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--hw-ink)] truncate">
                      {tx.title}
                      {tx.isImpulse && (
                        <span className="text-[var(--hw-danger)] ml-1.5">· Impulse</span>
                      )}
                    </p>
                    <p className="text-[11px] text-[var(--hw-ink-muted)] mt-0.5">
                      {tx.category} ·{' '}
                      {new Date(tx.timestamp).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[var(--hw-ink)] tabular-nums shrink-0">
                    {formatINR(tx.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="px-4 sm:px-5 py-4 sm:py-5 space-y-5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="font-display text-lg font-bold text-[var(--hw-ink)]">
            Expense Summary
          </h1>
          <p className="text-xs text-[var(--hw-ink-muted)] mt-0.5">
            Multi-month trends &amp; monthly card drill-downs
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenRoastCard}
          className="h-9 sm:h-10 px-3 sm:px-3.5 rounded-full glass-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Flame className="w-3.5 h-3.5 text-[var(--hw-orange)]" aria-hidden="true" />
          <span>Roast Card</span>
        </button>
      </div>

      {/* What-If Affordability Check Bar */}
      <AffordabilityBar
        profile={profile}
        cardBalances={cardBalances}
        stats={currentMonthStats}
        coolOffItems={coolOffItems}
        onFreezeImpulse={onFreezeImpulse}
        onResolveCoolOff={onResolveCoolOff}
      />

      {/* Timeframe Filter Pills */}
      <div
        role="group"
        aria-label="Analytics timeframe"
        className="flex items-center gap-2 overflow-x-auto pb-1 -mx-4 px-4 sm:-mx-5 sm:px-5 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
      >
        {TIMEFRAMES.map((tf) => {
          const active = timeframe === tf.id;
          return (
            <button
              key={tf.id}
              type="button"
              onClick={() => setTimeframe(tf.id)}
              aria-pressed={active}
              className={`h-9 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                active ? 'glass-btn-amber' : 'glass-btn'
              }`}
            >
              {tf.label}
            </button>
          );
        })}
      </div>

      {/* 4-KPI Summary Card */}
      <section
        aria-label="Timeframe KPI totals"
        className="hw-module p-5 grid grid-cols-2 gap-4"
      >
        <div>
          <p className="text-[11px] text-[var(--hw-ink-muted)]">Total Income</p>
          <p className="font-mono text-lg font-bold text-[var(--hw-ink)] tabular-nums mt-0.5">
            {formatINR(kpis.totalIncome)}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-[var(--hw-ink-muted)]">Total Spent</p>
          <p className="font-mono text-lg font-bold text-[var(--hw-danger)] tabular-nums mt-0.5">
            {formatINR(kpis.totalSpent)}
          </p>
        </div>
        <div className="pt-3.5 border-t border-[var(--hw-border)]">
          <p className="text-[11px] text-[var(--hw-ink-muted)]">Net Saved</p>
          <p
            className={`font-mono text-base font-bold tabular-nums mt-0.5 ${
              kpis.netSaved >= 0 ? 'text-[var(--hw-sage)]' : 'text-[var(--hw-danger)]'
            }`}
          >
            {formatINR(kpis.netSaved)}
          </p>
        </div>
        <div className="pt-3.5 border-t border-[var(--hw-border)]">
          <p className="text-[11px] text-[var(--hw-ink-muted)]">Savings Rate</p>
          <p className="font-mono text-base font-bold text-[var(--hw-ink)] tabular-nums mt-0.5">
            {kpis.savingsRatePercent}%
          </p>
        </div>
      </section>

      {/* Category Breakdown Bars */}
      <section aria-labelledby="category-breakdown-heading" className="hw-module p-5 space-y-3.5">
        <h2
          id="category-breakdown-heading"
          className="font-display text-sm font-bold text-[var(--hw-ink)]"
        >
          Category Breakdown
        </h2>

        {kpis.categoryBreakdown.length === 0 ? (
          <p className="text-xs text-[var(--hw-ink-muted)] py-4 text-center">
            No transactions recorded for this timeframe yet.
          </p>
        ) : (
          <div className="space-y-3">
            {kpis.categoryBreakdown.map((item) => (
              <div key={item.category} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--hw-ink)]">{item.category}</span>
                  <span className="font-mono tabular-nums text-[var(--hw-ink-muted)]">
                    <strong className="text-[var(--hw-ink)]">{formatINR(item.amount)}</strong> ({item.percent}%)
                  </span>
                </div>
                <SegmentedDotBar
                  percent={Math.max(4, item.percent)}
                  segments={20}
                  tone="amber"
                  size="sm"
                  label={`${item.category} ${item.percent}%`}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Rolling-Average Anomaly (> 2x Category Avg) & Subscription-Leak Detector */}
      <section
        aria-labelledby="anomaly-detector-heading"
        data-testid="anomaly-leak-detector"
        className="hw-module p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2
              id="anomaly-detector-heading"
              className="font-display text-sm font-bold text-[var(--hw-ink)]"
            >
              Anomaly &amp; Subscription-Leak Radar
            </h2>
            <p className="text-[11px] text-[var(--hw-ink-muted)] mt-0.5">
              Flags spends &gt;2× rolling category average &amp; recurring billing drains
            </p>
          </div>
          <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--hw-surface-alt)] border border-[var(--hw-border)] text-[var(--hw-ink-muted)] whitespace-nowrap shrink-0 tabular-nums">
            {anomalyReport.anomalies.length + anomalyReport.subscriptionLeaks.length} alerts
          </span>
        </div>

        {/* 2x Rolling-Average Anomalies */}
        <div className="space-y-2">
          <p className="text-[11px] font-bold text-[var(--hw-amber-text)] inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Spending Spikes (&gt;2× Rolling Category Avg)</span>
          </p>
          {anomalyReport.anomalies.length === 0 ? (
            <p className="text-xs text-[var(--hw-ink-muted)] rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] px-3.5 py-2.5">
              No abnormal spending spikes detected — every transaction is within 2× its rolling category baseline.
            </p>
          ) : (
            <ul className="space-y-2">
              {anomalyReport.anomalies.slice(0, 4).map((item) => (
                <li
                  key={item.transactionId}
                  data-testid="spending-anomaly-item"
                  className="rounded-xl bg-[var(--hw-amber-soft)] border border-[var(--hw-amber-border)] px-3.5 py-2.5 flex items-start justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--hw-ink)] truncate">{item.title}</p>
                    <p className="text-[11px] text-[var(--hw-ink-muted)] mt-0.5">{item.reason}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-xs font-bold text-[var(--hw-danger)] tabular-nums">
                      {formatINR(item.amount)}
                    </p>
                    <span className="font-mono text-[10px] font-semibold text-[var(--hw-amber-text)] tabular-nums">
                      {item.multiplier}× avg
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Recurring Subscription Leaks */}
        <div className="space-y-2 pt-3 border-t border-[var(--hw-border)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold text-[var(--hw-danger)] inline-flex items-center gap-1.5">
              <Repeat className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Recurring Subscription Leaks</span>
            </p>
            {anomalyReport.subscriptionLeaks.length > 0 && (
              <span className="font-mono text-[11px] font-bold text-[var(--hw-danger)] tabular-nums">
                {formatINR(
                  anomalyReport.subscriptionLeaks.reduce((s, l) => s + l.yearlyAmount, 0)
                )}
                /yr
              </span>
            )}
          </div>

          {anomalyReport.subscriptionLeaks.length === 0 ? (
            <p className="text-xs text-[var(--hw-ink-muted)] rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] px-3.5 py-2.5">
              No recurring identical-amount subscription leaks spotted across your cycles.
            </p>
          ) : (
            <ul className="space-y-2">
              {anomalyReport.subscriptionLeaks.slice(0, 5).map((leak, idx) => (
                <li
                  key={`${leak.merchant}-${idx}`}
                  data-testid="subscription-leak-item"
                  className="rounded-xl bg-[var(--hw-danger-soft)] border border-[var(--hw-danger-border)] px-3.5 py-2.5 flex items-start justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--hw-ink)] truncate">{leak.merchant}</p>
                    <p className="text-[11px] text-[var(--hw-ink-muted)] mt-0.5">{leak.reason}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-xs font-bold text-[var(--hw-ink)] tabular-nums">
                      {formatINR(leak.monthlyAmount)}/mo
                    </p>
                    <p className="font-mono text-[10px] font-semibold text-[var(--hw-danger)] tabular-nums">
                      {formatINR(leak.yearlyAmount)}/yr
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Clickable Monthly Summary Cards */}
      <section aria-labelledby="monthly-cards-heading" className="space-y-3">
        <div className="flex items-baseline justify-between px-0.5">
          <h2 id="monthly-cards-heading" className="font-display text-base font-bold text-[var(--hw-ink)]">
            Monthly Drill-Down Cards
          </h2>
          <span className="text-xs text-[var(--hw-ink-muted)]">Tap any month</span>
        </div>

        <div className="space-y-3">
          {monthlySummaries.map((month) => (
            <button
              key={month.monthKey}
              type="button"
              data-testid={`month-card-${month.monthKey}`}
              onClick={() => setSelectedMonthKey(month.monthKey)}
              className="w-full text-left hw-module hover:border-[var(--hw-border-strong)] active:scale-[0.99] p-5 transition-all cursor-pointer space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[var(--hw-ink)]">
                    {month.label}
                  </h3>
                  <p className="text-[11px] text-[var(--hw-ink-muted)] mt-0.5">
                    Top card: {month.topCardName} ({formatINR(month.topCardSpent)})
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${
                      month.netSaved >= 0 ? 'text-[var(--hw-sage)]' : 'text-[var(--hw-danger)]'
                    }`}
                  >
                    {month.netSaved >= 0 ? `+${formatINR(month.netSaved)}` : formatINR(month.netSaved)}
                  </span>
                  <ChevronRight className="w-4 h-4 text-[var(--hw-ink-subtle)]" aria-hidden="true" />
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-[var(--hw-ink-muted)] pt-2.5 border-t border-[var(--hw-border)]">
                <span>
                  Spent{' '}
                  <strong className="font-mono text-[var(--hw-ink)] tabular-nums">
                    {formatINR(month.totalSpent)}
                  </strong>{' '}
                  / {formatINR(month.income)}
                </span>
                <span className="font-mono font-semibold text-[var(--hw-sage)] tabular-nums">
                  {month.savingsRatePercent}% saved
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
