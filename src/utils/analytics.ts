import {
  EXPENSE_CATEGORIES,
  type AnalyticsTimeframe,
  type ExpenseCategory,
  type MonthlySummary,
  type SalaryCard,
  type Transaction,
  type UserProfile,
} from '../types';
import { calculateCardBalances } from './finance';

export function getMonthKey(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '2026-11';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return monthKey;
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function shiftMonthKey(baseDate: Date, deltaMonths: number): string {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth() + deltaMonths, 1);
  return getMonthKey(d);
}

export function getMonthCountForTimeframe(
  timeframe: AnalyticsTimeframe,
  transactions: Transaction[],
  now: Date = new Date()
): number {
  if (timeframe === 'this-month' || timeframe === 'last-month') return 1;
  if (timeframe === 'last-3-months') return 3;
  if (timeframe === 'last-6-months') return 6;
  const distinctMonths = new Set(transactions.map((t) => getMonthKey(t.timestamp)));
  distinctMonths.add(getMonthKey(now));
  return Math.max(1, distinctMonths.size);
}

export function filterTransactionsByTimeframe(
  transactions: Transaction[],
  timeframe: AnalyticsTimeframe,
  now: Date = new Date()
): Transaction[] {
  if (timeframe === 'all-time') return transactions;

  const thisMonthKey = getMonthKey(now);
  if (timeframe === 'this-month') {
    return transactions.filter((t) => getMonthKey(t.timestamp) === thisMonthKey);
  }

  const lastMonthKey = shiftMonthKey(now, -1);
  if (timeframe === 'last-month') {
    return transactions.filter((t) => getMonthKey(t.timestamp) === lastMonthKey);
  }

  const monthsBack = timeframe === 'last-3-months' ? 2 : 5;
  const minMonthKey = shiftMonthKey(now, -monthsBack);
  return transactions.filter((t) => {
    const key = getMonthKey(t.timestamp);
    return key >= minMonthKey && key <= thisMonthKey;
  });
}

export function computeTimeframeKpis(
  profile: UserProfile,
  transactions: Transaction[],
  timeframe: AnalyticsTimeframe,
  now: Date = new Date()
): {
  filtered: Transaction[];
  totalIncome: number;
  totalSpent: number;
  netSaved: number;
  savingsRatePercent: number;
  categoryBreakdown: Array<{ category: ExpenseCategory; amount: number; percent: number }>;
} {
  const filtered = filterTransactionsByTimeframe(transactions, timeframe, now);
  const monthCount = getMonthCountForTimeframe(timeframe, transactions, now);
  const totalIncome = profile.monthlyAllowance * monthCount;

  const totals = EXPENSE_CATEGORIES.reduce(
    (acc, cat) => {
      acc[cat] = 0;
      return acc;
    },
    {} as Record<ExpenseCategory, number>
  );

  let totalSpent = 0;
  for (const tx of filtered) {
    const amt = Number.isFinite(tx.amount) && tx.amount > 0 ? tx.amount : 0;
    totalSpent += amt;
    if (tx.category in totals) {
      totals[tx.category] += amt;
    }
  }

  const netSaved = totalIncome - totalSpent;
  const savingsRatePercent =
    totalIncome > 0 ? Math.max(-100, Math.min(100, Math.round((netSaved / totalIncome) * 100))) : 0;

  const categoryBreakdown = EXPENSE_CATEGORIES.map((category) => ({
    category,
    amount: totals[category],
    percent: totalSpent > 0 ? Math.round((totals[category] / totalSpent) * 100) : 0,
  }))
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  return {
    filtered,
    totalIncome,
    totalSpent,
    netSaved,
    savingsRatePercent,
    categoryBreakdown,
  };
}

export function buildMonthlySummaries(
  profile: UserProfile,
  cards: SalaryCard[],
  transactions: Transaction[],
  now: Date = new Date()
): MonthlySummary[] {
  const grouped = new Map<string, Transaction[]>();
  const currentMonthKey = getMonthKey(now);
  grouped.set(currentMonthKey, []);

  for (const tx of transactions) {
    const key = getMonthKey(tx.timestamp);
    const list = grouped.get(key);
    if (list) {
      list.push(tx);
    } else {
      grouped.set(key, [tx]);
    }
  }

  const sortedKeys = Array.from(grouped.keys()).sort((a, b) => b.localeCompare(a));

  return sortedKeys.map((monthKey) => {
    const monthTxs = (grouped.get(monthKey) ?? []).sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    const totalSpent = monthTxs.reduce((sum, tx) => sum + tx.amount, 0);
    const income = profile.monthlyAllowance;
    const netSaved = income - totalSpent;
    const savingsRatePercent =
      income > 0 ? Math.max(-100, Math.min(100, Math.round((netSaved / income) * 100))) : 0;

    const cardBreakdowns = calculateCardBalances(cards, monthTxs);
    const sortedBySpend = [...cardBreakdowns].sort((a, b) => b.spent - a.spent);
    const topCard = sortedBySpend[0];

    let highestImpulseTx: Transaction | null = null;
    for (const tx of monthTxs) {
      if (tx.isImpulse && (!highestImpulseTx || tx.amount > highestImpulseTx.amount)) {
        highestImpulseTx = tx;
      }
    }

    return {
      monthKey,
      label: formatMonthLabel(monthKey),
      income,
      totalSpent,
      netSaved,
      savingsRatePercent,
      topCardName: topCard && topCard.spent > 0 ? topCard.card.name : 'No spends yet',
      topCardSpent: topCard ? topCard.spent : 0,
      highestImpulseTx,
      cardBreakdowns,
      transactions: monthTxs,
    };
  });
}
