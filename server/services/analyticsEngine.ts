import mongoose from 'mongoose';
import { EnvelopeModel, TransactionModel } from '../db/models.ts';
import { normalizeMerchantKey } from '../middleware/auth.ts';
import type { RagEnvelopeContext } from './ragContext.ts';

export interface CashFlowProjection {
  purchaseAmount: number;
  targetEnvelopeName: string;
  dailyBurnRate: number;
  envelopeDailyBurnRate: number;
  remainingDaysUntilPayday: number;
  currentEnvelopeBalance: number;
  projectedEndBalanceBefore: number;
  projectedEndBalanceAfter: number;
  projectedTotalEndBalanceBefore: number;
  projectedTotalEndBalanceAfter: number;
  safeDailySpendBefore: number;
  safeDailySpendAfter: number;
  riskLevel: 'safe' | 'tight' | 'deficit';
}

export interface SpendingAnomaly {
  transactionId: string;
  title: string;
  category: string;
  amount: number;
  rollingCategoryAvg: number;
  multiplier: number;
  occurredAt: string;
  reason: string;
}

export interface RecurringLeakDetection {
  merchant: string;
  monthlyAmount: number;
  yearlyAmount: number;
  occurrences: number;
  avgIntervalDays: number | null;
  category: string;
  confidence: 'high' | 'medium';
  reason: string;
}

export interface MultiTimeframeDistribution {
  source: 'mongodb-aggregation' | 'in-memory';
  generatedAt: string;
  daily: Array<{ bucket: string; totalSpent: number; count: number }>;
  weekly: Array<{ bucket: string; totalSpent: number; count: number }>;
  monthly: Array<{ bucket: string; totalSpent: number; count: number }>;
  categoryTotals: Array<{ category: string; totalSpent: number; count: number; percent: number }>;
  envelopeUtilization: Array<{
    envelopeId: string;
    name: string;
    allocatedAmount: number;
    spent: number;
    remaining: number;
    utilizationPercent: number;
  }>;
}

export function extractHypotheticalAmount(query: string): number {
  const cleaned = query.replace(/,/g, '');
  const rsMatch = cleaned.match(/(?:₹|rs\.?|inr)\s*(\d+(?:\.\d+)?)/i);
  if (rsMatch) return Math.round(Number(rsMatch[1]));
  const kMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*k\b/i);
  if (kMatch) return Math.round(Number(kMatch[1]) * 1000);
  const numMatch = cleaned.match(/\b(\d{2,7})\b/);
  return numMatch ? Math.round(Number(numMatch[1])) : 0;
}

export function pickTargetEnvelopeForQuery(
  query: string,
  envelopes: RagEnvelopeContext[]
): RagEnvelopeContext | null {
  if (envelopes.length === 0) return null;
  const q = query.toLowerCase();
  const keywordMap: Array<{ words: string[]; targets: string[] }> = [
    { words: ['food', 'swiggy', 'zomato', 'dinner', 'lunch', 'coffee', 'chai', 'cafe', 'pizza', 'biryani'], targets: ['food', 'dining', 'chai'] },
    { words: ['uber', 'ola', 'metro', 'flight', 'train', 'cab', 'auto', 'trip', 'travel', 'fuel'], targets: ['travel', 'commute', 'auto'] },
    { words: ['sneaker', 'shoe', 'shirt', 'myntra', 'zara', 'nykaa', 'amazon', 'phone', 'watch', 'shop', 'clothes', 'skincare'], targets: ['shop', 'skincare'] },
    { words: ['concert', 'ticket', 'movie', 'party', 'club', 'pub', 'weekend', 'hangout', 'goa', 'game'], targets: ['hangout', 'fun'] },
    { words: ['grocery', 'blinkit', 'zepto', 'rent', 'wifi', 'bill', 'electricity', 'netflix', 'spotify', 'medicine'], targets: ['grocer', 'essential', 'bill'] },
  ];

  for (const group of keywordMap) {
    if (group.words.some((w) => q.includes(w))) {
      const hit = envelopes.find((env) =>
        group.targets.some((t) => env.name.toLowerCase().includes(t))
      );
      if (hit) return hit;
    }
  }

  // Fallback to envelope with highest remaining balance
  return [...envelopes].sort((a, b) => b.remaining - a.remaining)[0] ?? envelopes[0];
}

/**
 * Statistical Cash-Flow Forecasting Engine:
 * Computes current daily burn rate, remaining days until payday, and projected
 * end-of-cycle envelope & total spendable balances before vs. after a hypothetical purchase.
 */
export function computeCashFlowProjection(params: {
  purchaseAmount: number;
  totalMonthSpent: number;
  spendableBudget: number;
  remainingDaysUntilPayday: number;
  elapsedDaysInCycle: number;
  envelopes: RagEnvelopeContext[];
  query?: string;
}): CashFlowProjection {
  const purchaseAmount = Math.max(0, Math.round(params.purchaseAmount));
  const elapsedDays = Math.max(1, Math.round(params.elapsedDaysInCycle));
  const remainingDays = Math.max(1, Math.round(params.remainingDaysUntilPayday));

  const dailyBurnRate = Math.round(params.totalMonthSpent / elapsedDays);
  const currentTotalSpendableLeft = Math.round(params.spendableBudget - params.totalMonthSpent);

  // Projected end-of-cycle total balance if user continues at their historical daily burn rate
  // (using dampened remaining days = remainingDays - 1 since today is counted in elapsedDays)
  const futureDays = Math.max(0, remainingDays - 1);
  const projectedFutureTotalSpend = Math.round(dailyBurnRate * futureDays);
  const projectedTotalEndBalanceBefore = Math.round(
    currentTotalSpendableLeft - projectedFutureTotalSpend
  );
  const projectedTotalEndBalanceAfter = projectedTotalEndBalanceBefore - purchaseAmount;

  const targetEnv = pickTargetEnvelopeForQuery(params.query ?? '', params.envelopes);
  const targetEnvelopeName = targetEnv?.name ?? 'General Spendable Pool';
  const currentEnvelopeBalance = targetEnv ? Math.round(targetEnv.remaining) : currentTotalSpendableLeft;
  const envelopeDailyBurnRate = targetEnv ? Math.round(targetEnv.spent / elapsedDays) : dailyBurnRate;
  const projectedEndBalanceBefore = Math.round(
    currentEnvelopeBalance - envelopeDailyBurnRate * futureDays
  );
  const projectedEndBalanceAfter = projectedEndBalanceBefore - purchaseAmount;

  const safeDailySpendBefore = Math.max(0, Math.floor(Math.max(0, currentTotalSpendableLeft) / remainingDays));
  const safeDailySpendAfter = Math.max(
    0,
    Math.floor(Math.max(0, currentTotalSpendableLeft - purchaseAmount) / remainingDays)
  );

  let riskLevel: 'safe' | 'tight' | 'deficit' = 'safe';
  if (
    currentEnvelopeBalance - purchaseAmount < 0 ||
    currentTotalSpendableLeft - purchaseAmount < 0 ||
    projectedTotalEndBalanceAfter < -Math.round(params.spendableBudget * 0.1)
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

export interface AnalyticsTxInput {
  id: string;
  title: string;
  amount: number;
  category: string;
  timestamp: string;
  isImpulse?: boolean;
  cardId?: string;
}

const KNOWN_SUBSCRIPTION_KEYWORDS = [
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
  'act fibernet',
  'autopay',
  'si/',
];

/**
 * Rolling-Average Spending Anomaly (> 2x rolling category average) &
 * Recurring Subscription-Leak Detector across billing cycles.
 */
export function detectRollingAnomaliesAndLeaks(transactions: AnalyticsTxInput[]): {
  anomalies: SpendingAnomaly[];
  subscriptionLeaks: RecurringLeakDetection[];
  categoryAverages: Array<{ category: string; rollingAverage: number; sampleCount: number }>;
} {
  const validTxs = transactions
    .filter((t) => Number.isFinite(t.amount) && t.amount > 0)
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  // 1. Rolling-Average Anomaly Detection (per-category rolling baseline, 2x threshold)
  const categoryHistory = new Map<string, number[]>();
  const anomalies: SpendingAnomaly[] = [];

  for (const tx of validTxs) {
    const history = categoryHistory.get(tx.category) ?? [];
    if (history.length >= 2) {
      // Rolling window of up to last 6 transactions in this category
      const windowSlice = history.slice(-6);
      const rollingAvg = windowSlice.reduce((sum, val) => sum + val, 0) / windowSlice.length;
      if (rollingAvg >= 50 && tx.amount > rollingAvg * 2) {
        const multiplier = Math.round((tx.amount / rollingAvg) * 10) / 10;
        anomalies.push({
          transactionId: tx.id,
          title: tx.title,
          category: tx.category,
          amount: Math.round(tx.amount),
          rollingCategoryAvg: Math.round(rollingAvg),
          multiplier,
          occurredAt: tx.timestamp,
          reason: `${multiplier}× above your ₹${Math.round(rollingAvg)} rolling ${tx.category} average`,
        });
      }
    }
    history.push(tx.amount);
    categoryHistory.set(tx.category, history);
  }

  // Secondary check: if a category had only 2+ transactions and the earliest tx itself was an extreme >2x outlier
  // relative to the rest of the category (excluding itself), flag it too so small histories still catch spikes.
  const flaggedIds = new Set(anomalies.map((a) => a.transactionId));
  const byCategory = new Map<string, AnalyticsTxInput[]>();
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
          reason: `${multiplier}× above your ₹${Math.round(peerAvg)} ${category} baseline`,
        });
      }
    }
  }

  anomalies.sort((a, b) => b.multiplier - a.multiplier);

  const categoryAverages = Array.from(byCategory.entries()).map(([category, list]) => {
    const avg = list.reduce((s, t) => s + t.amount, 0) / Math.max(1, list.length);
    return {
      category,
      rollingAverage: Math.round(avg),
      sampleCount: list.length,
    };
  });

  // 2. Recurring Subscription-Leak Detection (identical-amount / merchant across cycles)
  const merchantGroups = new Map<string, AnalyticsTxInput[]>();
  for (const tx of validTxs) {
    const key = normalizeMerchantKey(tx.title).replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|202\d|monthly|plan|bill|autopay|si)\b/g, '').trim() || normalizeMerchantKey(tx.title);
    if (!key) continue;
    const list = merchantGroups.get(key) ?? [];
    list.push(tx);
    merchantGroups.set(key, list);
  }

  const subscriptionLeaks: RecurringLeakDetection[] = [];
  const seenLeakMerchants = new Set<string>();

  for (const [key, list] of merchantGroups.entries()) {
    if (list.length >= 2) {
      // Cluster transactions with near-identical amount (within ±₹5 or ±2%)
      const clusters: AnalyticsTxInput[][] = [];
      for (const tx of list) {
        const matchCluster = clusters.find((cluster) => {
          const ref = cluster[0].amount;
          return Math.abs(tx.amount - ref) <= Math.max(5, ref * 0.02);
        });
        if (matchCluster) matchCluster.push(tx);
        else clusters.push([tx]);
      }

      for (const cluster of clusters) {
        if (cluster.length < 2) continue;
        const sorted = [...cluster].sort(
          (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        );
        const intervals: number[] = [];
        for (let i = 1; i < sorted.length; i++) {
          const diffDays = Math.round(
            (new Date(sorted[i].timestamp).getTime() - new Date(sorted[i - 1].timestamp).getTime()) /
              86_400_000
          );
          if (diffDays >= 1) intervals.push(diffDays);
        }
        const avgInterval =
          intervals.length > 0
            ? Math.round(intervals.reduce((s, d) => s + d, 0) / intervals.length)
            : null;
        const distinctMonths = new Set(
          sorted.map((t) => {
            const d = new Date(t.timestamp);
            return `${d.getFullYear()}-${d.getMonth()}`;
          })
        );

        const isKnownSub =
          sorted[0].category === 'Subscriptions' ||
          KNOWN_SUBSCRIPTION_KEYWORDS.some((kw) => key.includes(kw));

        // Trigger if repeated across multiple billing cycles (>= 18 days apart or distinct months) or known subscription repeat
        if (
          distinctMonths.size >= 2 ||
          (avgInterval !== null && avgInterval >= 18 && avgInterval <= 45) ||
          (isKnownSub && sorted.length >= 2)
        ) {
          const avgAmt = Math.round(sorted.reduce((s, t) => s + t.amount, 0) / sorted.length);
          seenLeakMerchants.add(key);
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
                ? `Identical ₹${avgAmt} charge across ${distinctMonths.size} billing cycles`
                : `Recurring ₹${avgAmt} charge (${sorted.length}× detected)`,
          });
        }
      }
    }
  }

  // Also surface single-cycle explicit Subscriptions category charges as medium-confidence potential leaks
  for (const [key, list] of merchantGroups.entries()) {
    if (seenLeakMerchants.has(key)) continue;
    const tx = list[list.length - 1];
    const isExplicitSub =
      tx.category === 'Subscriptions' ||
      KNOWN_SUBSCRIPTION_KEYWORDS.some((kw) => key.includes(kw));
    if (isExplicitSub) {
      seenLeakMerchants.add(key);
      const amt = Math.round(tx.amount);
      subscriptionLeaks.push({
        merchant: tx.title,
        monthlyAmount: amt,
        yearlyAmount: amt * 12,
        occurrences: list.length,
        avgIntervalDays: null,
        category: tx.category,
        confidence: 'medium',
        reason: `Auto-debit / subscription merchant (₹${amt * 12}/yr projected)`,
      });
    }
  }

  subscriptionLeaks.sort((a, b) => b.yearlyAmount - a.yearlyAmount);

  return {
    anomalies: anomalies.slice(0, 12),
    subscriptionLeaks: subscriptionLeaks.slice(0, 12),
    categoryAverages,
  };
}

/**
 * MongoDB Aggregation Pipeline computing multi-timeframe spending distributions
 * (daily, weekly, monthly category totals & salary envelope utilization percentages)
 * directly inside MongoDB via $match + $facet + $group.
 */
export async function aggregateSpendingDistributionsFromMongo(
  userId: string
): Promise<MultiTimeframeDistribution> {
  const oid = new mongoose.Types.ObjectId(userId);
  const now = new Date();
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [facetRows, envelopes] = await Promise.all([
    TransactionModel.aggregate([
      { $match: { userId: oid, occurredAt: { $gte: sixMonthsAgo } } },
      {
        $facet: {
          daily: [
            { $match: { occurredAt: { $gte: new Date(now.getTime() - 30 * 86_400_000) } } },
            {
              $group: {
                _id: { $dateToString: { format: '%Y-%m-%d', date: '$occurredAt' } },
                totalSpent: { $sum: '$amount' },
                count: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
            { $project: { _id: 0, bucket: '$_id', totalSpent: { $round: ['$totalSpent', 0] }, count: 1 } },
          ],
          weekly: [
            { $match: { occurredAt: { $gte: new Date(now.getTime() - 84 * 86_400_000) } } },
            {
              $group: {
                _id: { $dateToString: { format: '%G-W%V', date: '$occurredAt' } },
                totalSpent: { $sum: '$amount' },
                count: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
            { $project: { _id: 0, bucket: '$_id', totalSpent: { $round: ['$totalSpent', 0] }, count: 1 } },
          ],
          monthly: [
            {
              $group: {
                _id: { $dateToString: { format: '%Y-%m', date: '$occurredAt' } },
                totalSpent: { $sum: '$amount' },
                count: { $sum: 1 },
              },
            },
            { $sort: { _id: -1 } },
            { $project: { _id: 0, bucket: '$_id', totalSpent: { $round: ['$totalSpent', 0] }, count: 1 } },
          ],
          byCategory: [
            { $match: { occurredAt: { $gte: monthStart } } },
            {
              $group: {
                _id: '$category',
                totalSpent: { $sum: '$amount' },
                count: { $sum: 1 },
              },
            },
            { $sort: { totalSpent: -1 } },
          ],
          byEnvelope: [
            { $match: { occurredAt: { $gte: monthStart } } },
            {
              $group: {
                _id: { $ifNull: [{ $toString: '$envelopeId' }, '$cardId'] },
                totalSpent: { $sum: '$amount' },
              },
            },
          ],
        },
      },
    ]),
    EnvelopeModel.find({ userId: oid, isActive: true }).sort({ createdAt: 1 }).lean(),
  ]);

  const facet = facetRows[0] ?? {
    daily: [],
    weekly: [],
    monthly: [],
    byCategory: [],
    byEnvelope: [],
  };

  const monthTotal = (facet.byCategory as Array<{ totalSpent: number }>).reduce(
    (s, r) => s + (r.totalSpent || 0),
    0
  );

  const categoryTotals = (
    facet.byCategory as Array<{ _id: string; totalSpent: number; count: number }>
  ).map((row) => ({
    category: row._id,
    totalSpent: Math.round(row.totalSpent),
    count: row.count,
    percent: monthTotal > 0 ? Math.round((row.totalSpent / monthTotal) * 100) : 0,
  }));

  const envSpendMap = new Map<string, number>();
  for (const row of facet.byEnvelope as Array<{ _id: string | null; totalSpent: number }>) {
    if (row._id) envSpendMap.set(row._id, Math.round(row.totalSpent));
  }

  const envelopeUtilization = envelopes.map((env) => {
    const spent =
      (envSpendMap.get(env._id.toString()) ?? 0) +
      (env.clientId ? envSpendMap.get(env.clientId) ?? 0 : 0);
    const allocated = Math.round(env.allocatedAmount);
    const remaining = allocated - spent;
    const utilizationPercent =
      allocated > 0 ? Math.min(100, Math.max(0, Math.round((spent / allocated) * 100))) : 100;
    return {
      envelopeId: env.clientId || env._id.toString(),
      name: env.name,
      allocatedAmount: allocated,
      spent,
      remaining,
      utilizationPercent,
    };
  });

  return {
    source: 'mongodb-aggregation',
    generatedAt: now.toISOString(),
    daily: facet.daily,
    weekly: facet.weekly,
    monthly: facet.monthly,
    categoryTotals,
    envelopeUtilization,
  };
}
