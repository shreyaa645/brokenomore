import {
  EXPENSE_CATEGORIES,
  type AnalyticsTimeframe,
  type BudgetStats,
  type CashFlowProjection,
  type ExpenseCategory,
  type MonthlySummary,
  type RecurringLeakDetection,
  type SalaryCard,
  type SalaryCardBalance,
  type SpendingAnomaly,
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

function normalizeMerchantLabel(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|202\d|monthly|plan|bill|autopay|si)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const SUBSCRIPTION_KEYWORDS = [
  'netflix',
  'spotify',
  'icloud',
  'youtube',
  'prime',
  'hotstar',
  'jiocinema',
  'chatgpt',
  'openai',
  'apple',
  'google one',
  'swiggy one',
  'zomato gold',
  'cult.fit',
  'gym',
  'airtel',
  'jiofiber',
  'autopay',
];

/**
 * Statistical Cash-Flow Projection for What-If Affordability Simulation:
 * Computes daily burn rate, remaining days until payday, and projected
 * end-of-cycle envelope & total spendable balances before vs. after purchase.
 */
export function computeClientCashFlowProjection(params: {
  query: string;
  purchaseAmount: number;
  stats: BudgetStats;
  cardBalances: SalaryCardBalance[];
  now?: Date;
}): CashFlowProjection {
  const now = params.now ?? new Date();
  const elapsedDays = Math.max(1, now.getDate());
  const remainingDays = Math.max(1, params.stats.remainingDaysInMonth);
  const futureDays = Math.max(0, remainingDays - 1);
  const purchaseAmount = Math.max(0, Math.round(params.purchaseAmount));

  const dailyBurnRate = Math.round(params.stats.totalSpent / elapsedDays);
  const currentTotalLeft = Math.round(params.stats.spendableBudget - params.stats.totalSpent);
  const projectedTotalEndBalanceBefore = Math.round(currentTotalLeft - dailyBurnRate * futureDays);
  const projectedTotalEndBalanceAfter = projectedTotalEndBalanceBefore - purchaseAmount;

  // Match target salary envelope by query keywords or fallback to highest remaining balance
  const q = params.query.toLowerCase();
  const keywordGroups: Array<{ words: string[]; targets: string[] }> = [
    { words: ['food', 'swiggy', 'zomato', 'dinner', 'lunch', 'coffee', 'chai', 'cafe', 'pizza', 'biryani'], targets: ['food', 'dining', 'chai'] },
    { words: ['uber', 'ola', 'metro', 'flight', 'train', 'cab', 'auto', 'trip', 'travel', 'fuel'], targets: ['travel', 'commute'] },
    { words: ['sneaker', 'shoe', 'shirt', 'myntra', 'zara', 'nykaa', 'amazon', 'phone', 'watch', 'shop', 'skincare'], targets: ['shop', 'skincare'] },
    { words: ['concert', 'ticket', 'movie', 'party', 'club', 'pub', 'weekend', 'hangout', 'goa'], targets: ['hangout', 'fun'] },
    { words: ['grocery', 'blinkit', 'zepto', 'rent', 'wifi', 'bill', 'netflix', 'spotify'], targets: ['grocer', 'essential', 'bill'] },
  ];

  let targetCard: SalaryCardBalance | undefined;
  for (const group of keywordGroups) {
    if (group.words.some((w) => q.includes(w))) {
      targetCard = params.cardBalances.find((cb) =>
        group.targets.some((t) => cb.card.name.toLowerCase().includes(t))
      );
      if (targetCard) break;
    }
  }
  if (!targetCard) {
    targetCard = [...params.cardBalances].sort((a, b) => b.remaining - a.remaining)[0];
  }

  const targetEnvelopeName = targetCard?.card.name ?? 'Spendable Pool';
  const currentEnvelopeBalance = targetCard ? Math.round(targetCard.remaining) : currentTotalLeft;
  const envelopeDailyBurnRate = targetCard
    ? Math.round(targetCard.spent / elapsedDays)
    : dailyBurnRate;
  const projectedEndBalanceBefore = Math.round(
    currentEnvelopeBalance - envelopeDailyBurnRate * futureDays
  );
  const projectedEndBalanceAfter = projectedEndBalanceBefore - purchaseAmount;

  const safeDailySpendBefore = Math.max(0, Math.floor(Math.max(0, currentTotalLeft) / remainingDays));
  const safeDailySpendAfter = Math.max(
    0,
    Math.floor(Math.max(0, currentTotalLeft - purchaseAmount) / remainingDays)
  );

  let riskLevel: 'safe' | 'tight' | 'deficit' = 'safe';
  if (
    currentEnvelopeBalance - purchaseAmount < 0 ||
    currentTotalLeft - purchaseAmount < 0 ||
    projectedTotalEndBalanceAfter < -Math.round(params.stats.spendableBudget * 0.1)
  ) {
    riskLevel = 'deficit';
  } else if (
    projectedEndBalanceAfter < 0 ||
    projectedTotalEndBalanceAfter < 0 ||
    safeDailySpendAfter < Math.round(safeDailySpendBefore * 0.7)
  ) {
    riskLevel = 'tight';
  }

  return {
    purchaseAmount,
    targetEnvelopeName,
    dailyBurnRate,
    envelopeDailyBurnRate,
    remainingDaysUntilPayday: remainingDays,
    currentEnvelopeBalance,
    projectedEndBalanceBefore,
    projectedEndBalanceAfter,
    projectedTotalEndBalanceBefore,
    projectedTotalEndBalanceAfter,
    safeDailySpendBefore,
    safeDailySpendAfter,
    riskLevel,
  };
}

/**
 * Rolling-Average Anomaly Detector (> 2x rolling category average) &
 * Recurring Subscription-Leak Detector across billing cycles.
 */
export function detectClientAnomaliesAndLeaks(transactions: Transaction[]): {
  anomalies: SpendingAnomaly[];
  subscriptionLeaks: RecurringLeakDetection[];
} {
  const validTxs = transactions
    .filter((t) => Number.isFinite(t.amount) && t.amount > 0)
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  const categoryHistory = new Map<string, number[]>();
  const anomalies: SpendingAnomaly[] = [];
  const flaggedIds = new Set<string>();

  for (const tx of validTxs) {
    const history = categoryHistory.get(tx.category) ?? [];
    if (history.length >= 2) {
      const windowSlice = history.slice(-6);
      const rollingAvg = windowSlice.reduce((s, v) => s + v, 0) / windowSlice.length;
      if (rollingAvg >= 50 && tx.amount > rollingAvg * 2) {
        const multiplier = Math.round((tx.amount / rollingAvg) * 10) / 10;
        flaggedIds.add(tx.id);
        anomalies.push({
          transactionId: tx.id,
          title: tx.title,
          category: tx.category,
          amount: Math.round(tx.amount),
          rollingCategoryAvg: Math.round(rollingAvg),
          multiplier,
          occurredAt: tx.timestamp,
          reason: `${multiplier}× above ₹${Math.round(rollingAvg).toLocaleString('en-IN')} rolling ${tx.category} avg`,
        });
      }
    }
    history.push(tx.amount);
    categoryHistory.set(tx.category, history);
  }

  // Leave-one-out check for categories with >= 3 samples so early outliers are also caught
  const byCategory = new Map<string, Transaction[]>();
  for (const tx of validTxs) {
    const list = byCategory.get(tx.category) ?? [];
    list.push(tx);
    byCategory.set(tx.category, list);
  }
  for (const [category, list] of byCategory.entries()) {
    if (list.length < 3) continue;
    for (const tx of list) {
      if (flaggedIds.has(tx.id)) continue;
      const peers = list.filter((other) => other.id !== tx.id);
      const peerAvg = peers.reduce((s, p) => s + p.amount, 0) / peers.length;
      if (peerAvg >= 50 && tx.amount > peerAvg * 2) {
        const multiplier = Math.round((tx.amount / peerAvg) * 10) / 10;
        flaggedIds.add(tx.id);
        anomalies.push({
          transactionId: tx.id,
          title: tx.title,
          category,
          amount: Math.round(tx.amount),
          rollingCategoryAvg: Math.round(peerAvg),
          multiplier,
          occurredAt: tx.timestamp,
          reason: `${multiplier}× above ₹${Math.round(peerAvg).toLocaleString('en-IN')} ${category} baseline`,
        });
      }
    }
  }
  anomalies.sort((a, b) => b.multiplier - a.multiplier);

  // Recurring identical-amount / merchant subscription leak detector
  const merchantGroups = new Map<string, Transaction[]>();
  for (const tx of validTxs) {
    const key = normalizeMerchantLabel(tx.title);
    if (!key) continue;
    const list = merchantGroups.get(key) ?? [];
    list.push(tx);
    merchantGroups.set(key, list);
  }

  const subscriptionLeaks: RecurringLeakDetection[] = [];
  const seenKeys = new Set<string>();

  for (const [key, list] of merchantGroups.entries()) {
    if (list.length >= 2) {
      const clusters: Transaction[][] = [];
      for (const tx of list) {
        const match = clusters.find((c) => Math.abs(tx.amount - c[0].amount) <= Math.max(5, c[0].amount * 0.02));
        if (match) match.push(tx);
        else clusters.push([tx]);
      }

      for (const cluster of clusters) {
        if (cluster.length < 2) continue;
        const sorted = [...cluster].sort(
          (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        );
        const intervals: number[] = [];
        for (let i = 1; i < sorted.length; i++) {
          const days = Math.round(
            (new Date(sorted[i].timestamp).getTime() - new Date(sorted[i - 1].timestamp).getTime()) /
              86_400_000
          );
          if (days >= 1) intervals.push(days);
        }
        const avgInterval =
          intervals.length > 0
            ? Math.round(intervals.reduce((s, d) => s + d, 0) / intervals.length)
            : null;
        const distinctMonths = new Set(sorted.map((t) => getMonthKey(t.timestamp)));
        const isKnownSub =
          sorted[0].category === 'Subscriptions' ||
          SUBSCRIPTION_KEYWORDS.some((kw) => key.includes(kw));

        if (
          distinctMonths.size >= 2 ||
          (avgInterval !== null && avgInterval >= 18 && avgInterval <= 45) ||
          (isKnownSub && sorted.length >= 2)
        ) {
          const avgAmt = Math.round(sorted.reduce((s, t) => s + t.amount, 0) / sorted.length);
          seenKeys.add(key);
          subscriptionLeaks.push({
            merchant: sorted[sorted.length - 1].title,
            monthlyAmount: avgAmt,
            yearlyAmount: avgAmt * 12,
            occurrences: sorted.length,
            avgIntervalDays: avgInterval,
            category: sorted[0].category,
            confidence: distinctMonths.size >= 2 || isKnownSub ? 'high' : 'medium',
            reason:
              distinctMonths.size >= 2
                ? `Identical ₹${avgAmt.toLocaleString('en-IN')} charge across ${distinctMonths.size} billing cycles`
                : `Recurring ₹${avgAmt.toLocaleString('en-IN')} charge (${sorted.length}×)`,
          });
        }
      }
    }
  }

  for (const [key, list] of merchantGroups.entries()) {
    if (seenKeys.has(key)) continue;
    const latest = list[list.length - 1];
    if (
      latest.category === 'Subscriptions' ||
      SUBSCRIPTION_KEYWORDS.some((kw) => key.includes(kw))
    ) {
      seenKeys.add(key);
      const amt = Math.round(latest.amount);
      subscriptionLeaks.push({
        merchant: latest.title,
        monthlyAmount: amt,
        yearlyAmount: amt * 12,
        occurrences: list.length,
        avgIntervalDays: null,
        category: latest.category,
        confidence: 'medium',
        reason: `Auto-debit subscription · ₹${(amt * 12).toLocaleString('en-IN')}/yr projected`,
      });
    }
  }

  subscriptionLeaks.sort((a, b) => b.yearlyAmount - a.yearlyAmount);

  return {
    anomalies: anomalies.slice(0, 8),
    subscriptionLeaks: subscriptionLeaks.slice(0, 8),
  };
}
