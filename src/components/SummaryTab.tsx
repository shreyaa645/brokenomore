import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Flame,
  Search,
} from 'lucide-react';
import type {
  AnalyticsTimeframe,
  BudgetStats,
  SalaryCard,
  SalaryCardBalance,
  Transaction,
  UserProfile,
} from '../types';
import {
  buildMonthlySummaries,
  computeTimeframeKpis,
} from '../utils/analytics';
import { formatINR } from '../utils/finance';
import { AffordabilityBar } from './AffordabilityBar';
import { CardIcon } from './CardIcon';

interface SummaryTabProps {
  profile: UserProfile;
  cards: SalaryCard[];
  cardBalances: SalaryCardBalance[];
  transactions: Transaction[];
  currentMonthStats: BudgetStats;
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
      <div className="px-5 py-5 space-y-5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedMonthKey(null);
              setSearchQuery('');
              setDetailFilter('all');
            }}
            aria-label="Back to all monthly summaries"
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-[#1E1E1E] hover:bg-[#F2EDE4] cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </button>
          <div>
            <h1 className="font-display text-lg font-extrabold text-[#1E1E1E]">
              {selectedMonth.label}
            </h1>
            <p className="text-xs text-[#5C5852]">
              {selectedMonth.transactions.length} transactions · Savings rate{' '}
              <span className="font-mono font-semibold text-[#4A7C59]">
                {selectedMonth.savingsRatePercent}%
              </span>
            </p>
          </div>
        </div>

        {/* Month KPI Summary */}
        <section className="rounded-2xl bg-[#F2EDE4] border border-[#E5DEC9] p-4 grid grid-cols-3 gap-2">
          <div>
            <p className="text-[11px] text-[#5C5852]">Salary</p>
            <p className="font-mono text-sm font-bold text-[#1E1E1E] tabular-nums mt-0.5">
              {formatINR(selectedMonth.income)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#5C5852]">Total Spent</p>
            <p className="font-mono text-sm font-bold text-[#D96B43] tabular-nums mt-0.5">
              {formatINR(selectedMonth.totalSpent)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#5C5852]">Net Saved</p>
            <p
              className={`font-mono text-sm font-bold tabular-nums mt-0.5 ${
                selectedMonth.netSaved >= 0 ? 'text-[#4A7C59]' : 'text-[#B84B24]'
              }`}
            >
              {formatINR(selectedMonth.netSaved)}
            </p>
          </div>
        </section>

        {/* Highest Impulse Callout */}
        {selectedMonth.highestImpulseTx && (
          <div className="rounded-2xl bg-[#FBEAE3] border border-[#EAC1B2] px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#A83E1B]">Highest Impulse Spend</p>
              <p className="text-xs font-semibold text-[#1E1E1E] truncate mt-0.5">
                {selectedMonth.highestImpulseTx.title}
              </p>
            </div>
            <span className="font-mono text-sm font-bold text-[#A83E1B] tabular-nums shrink-0">
              {formatINR(selectedMonth.highestImpulseTx.amount)}
            </span>
          </div>
        )}

        {/* Every Salary Card Allocated vs Actual Spend */}
        <section aria-labelledby="month-cards-heading" className="space-y-3">
          <h2 id="month-cards-heading" className="font-display text-sm font-bold text-[#1E1E1E]">
            Salary Cards — Allocated vs Actual
          </h2>
          <div className="space-y-2.5">
            {selectedMonth.cardBreakdowns.map((cb) => (
              <div
                key={cb.card.id}
                className="rounded-xl bg-[#F2EDE4] border border-[#E5DEC9] p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CardIcon icon={cb.card.icon} className="w-4 h-4 text-[#D96B43] shrink-0" />
                    <span className="text-xs font-bold text-[#1E1E1E] truncate">
                      {cb.card.name}
                    </span>
                  </div>
                  <span className="font-mono text-xs tabular-nums shrink-0">
                    <strong className="text-[#1E1E1E]">{formatINR(cb.spent)}</strong>
                    <span className="text-[#8A847A]"> / {formatINR(cb.card.allocatedAmount)}</span>
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#E5DEC9] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      cb.status === 'danger'
                        ? 'bg-[#D96B43]'
                        : cb.status === 'warning'
                          ? 'bg-[#B67A28]'
                          : 'bg-[#4A7C59]'
                    }`}
                    style={{ width: `${cb.percentUsed}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Searchable / Filterable Transactions for Selected Month */}
        <section aria-labelledby="month-tx-heading" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 id="month-tx-heading" className="font-display text-sm font-bold text-[#1E1E1E]">
              Month Transactions
            </h2>
            <div className="inline-flex p-0.5 rounded-xl bg-[#F2EDE4] border border-[#E5DEC9]">
              <button
                type="button"
                onClick={() => setDetailFilter('all')}
                className={`px-2.5 h-7 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  detailFilter === 'all' ? 'bg-[#FAF8F5] text-[#1E1E1E]' : 'text-[#5C5852]'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setDetailFilter('impulse')}
                className={`px-2.5 h-7 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  detailFilter === 'impulse' ? 'bg-[#FAF8F5] text-[#D96B43]' : 'text-[#5C5852]'
                }`}
              >
                Impulse
              </button>
            </div>
          </div>

          <div className="relative">
            <Search
              className="w-4 h-4 text-[#8A847A] absolute left-3.5 top-1/2 -translate-y-1/2"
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
              className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] text-xs text-[#1E1E1E] focus:outline-none focus:border-[#D96B43]"
            />
          </div>

          {filteredMonthTxs.length === 0 ? (
            <p className="text-xs text-[#5C5852] text-center py-6">
              No matching transactions in {selectedMonth.label}.
            </p>
          ) : (
            <ul className="divide-y divide-[#E5DEC9]/80 border-t border-b border-[#E5DEC9]">
              {filteredMonthTxs.map((tx) => (
                <li key={tx.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#1E1E1E] truncate">
                      {tx.title}
                      {tx.isImpulse && (
                        <span className="text-[#B84B24] ml-1.5">· Impulse</span>
                      )}
                    </p>
                    <p className="text-[11px] text-[#5C5852] mt-0.5">
                      {tx.category} ·{' '}
                      {new Date(tx.timestamp).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#1E1E1E] tabular-nums shrink-0">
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
    <div className="px-5 py-5 space-y-6">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-lg font-extrabold text-[#1E1E1E]">
            Expense Summary
          </h1>
          <p className="text-xs text-[#5C5852] mt-0.5">
            Multi-month trends &amp; monthly card drill-downs
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenRoastCard}
          className="h-10 px-3 rounded-xl bg-[#F2EDE4] hover:bg-[#EAE2D4] border border-[#E5DEC9] text-xs font-semibold text-[#1E1E1E] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Flame className="w-3.5 h-3.5 text-[#D96B43]" aria-hidden="true" />
          <span>Roast Card</span>
        </button>
      </div>

      {/* What-If Affordability Check Bar */}
      <AffordabilityBar
        profile={profile}
        cardBalances={cardBalances}
        stats={currentMonthStats}
      />

      {/* Timeframe Filter Pills */}
      <div
        role="group"
        aria-label="Analytics timeframe"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-5 px-5"
      >
        {TIMEFRAMES.map((tf) => {
          const active = timeframe === tf.id;
          return (
            <button
              key={tf.id}
              type="button"
              onClick={() => setTimeframe(tf.id)}
              aria-pressed={active}
              className={`h-9 px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                active
                  ? 'bg-[#1E1E1E] text-[#FAF8F5] border-[#1E1E1E]'
                  : 'bg-[#F2EDE4] text-[#5C5852] border-[#E5DEC9] hover:text-[#1E1E1E]'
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
        className="rounded-2xl bg-[#F2EDE4] border border-[#E5DEC9] p-4 grid grid-cols-2 gap-3.5"
      >
        <div>
          <p className="text-[11px] text-[#5C5852]">Total Income</p>
          <p className="font-mono text-lg font-extrabold text-[#1E1E1E] tabular-nums mt-0.5">
            {formatINR(kpis.totalIncome)}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-[#5C5852]">Total Spent</p>
          <p className="font-mono text-lg font-extrabold text-[#D96B43] tabular-nums mt-0.5">
            {formatINR(kpis.totalSpent)}
          </p>
        </div>
        <div className="pt-3 border-t border-[#E5DEC9]">
          <p className="text-[11px] text-[#5C5852]">Net Saved</p>
          <p
            className={`font-mono text-base font-bold tabular-nums mt-0.5 ${
              kpis.netSaved >= 0 ? 'text-[#4A7C59]' : 'text-[#B84B24]'
            }`}
          >
            {formatINR(kpis.netSaved)}
          </p>
        </div>
        <div className="pt-3 border-t border-[#E5DEC9]">
          <p className="text-[11px] text-[#5C5852]">Savings Rate</p>
          <p className="font-mono text-base font-bold text-[#1E1E1E] tabular-nums mt-0.5">
            {kpis.savingsRatePercent}%
          </p>
        </div>
      </section>

      {/* Category Breakdown Bars */}
      <section aria-labelledby="category-breakdown-heading" className="space-y-3">
        <h2
          id="category-breakdown-heading"
          className="font-display text-sm font-bold text-[#1E1E1E]"
        >
          Category Breakdown
        </h2>

        {kpis.categoryBreakdown.length === 0 ? (
          <p className="text-xs text-[#5C5852] rounded-2xl bg-[#F2EDE4]/60 border border-[#E5DEC9] p-4 text-center">
            No transactions recorded for this timeframe yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {kpis.categoryBreakdown.map((item) => (
              <div key={item.category} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#1E1E1E]">{item.category}</span>
                  <span className="font-mono tabular-nums text-[#5C5852]">
                    <strong className="text-[#1E1E1E]">{formatINR(item.amount)}</strong> ({item.percent}%)
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#E5DEC9]/80 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#D96B43]"
                    style={{ width: `${Math.max(4, item.percent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Clickable Monthly Summary Cards */}
      <section aria-labelledby="monthly-cards-heading" className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 id="monthly-cards-heading" className="font-display text-base font-bold text-[#1E1E1E]">
            Monthly Drill-Down Cards
          </h2>
          <span className="text-xs text-[#5C5852]">Tap any month</span>
        </div>

        <div className="space-y-2.5">
          {monthlySummaries.map((month) => (
            <button
              key={month.monthKey}
              type="button"
              data-testid={`month-card-${month.monthKey}`}
              onClick={() => setSelectedMonthKey(month.monthKey)}
              className="w-full text-left rounded-2xl bg-[#F2EDE4] hover:bg-[#EAE2D4] border border-[#E5DEC9] p-4 transition-colors cursor-pointer space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-extrabold text-[#1E1E1E]">
                    {month.label}
                  </h3>
                  <p className="text-[11px] text-[#5C5852] mt-0.5">
                    Top card: {month.topCardName} ({formatINR(month.topCardSpent)})
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${
                      month.netSaved >= 0 ? 'text-[#4A7C59]' : 'text-[#B84B24]'
                    }`}
                  >
                    {month.netSaved >= 0 ? `+${formatINR(month.netSaved)}` : formatINR(month.netSaved)}
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#8A847A]" aria-hidden="true" />
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#5C5852] pt-2 border-t border-[#E5DEC9]">
                <span>
                  Spent{' '}
                  <strong className="font-mono text-[#1E1E1E] tabular-nums">
                    {formatINR(month.totalSpent)}
                  </strong>{' '}
                  / {formatINR(month.income)}
                </span>
                <span className="font-mono font-semibold text-[#4A7C59] tabular-nums">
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
