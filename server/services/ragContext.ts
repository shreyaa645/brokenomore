import mongoose from 'mongoose';
import { connectToDatabase, isMongoConfigured } from '../db/connection.ts';
import { EnvelopeModel, TransactionModel, UdhaarModel, UserModel } from '../db/models.ts';

export interface RagEnvelopeContext {
  id: string;
  name: string;
  allocatedAmount: number;
  spent: number;
  remaining: number;
  utilizationPercent: number;
  categories: string[];
}

export interface RagTransactionContext {
  title: string;
  amount: number;
  category: string;
  isImpulse: boolean;
  occurredAt: string;
  cardId?: string;
}

export interface RagUdhaarSummary {
  pendingCount: number;
  totalOwed: number;
  items: Array<{ counterpartyName: string; description: string; amountOwed: number }>;
}

export interface RagContextBundle {
  source: 'mongodb' | 'client-payload';
  user: {
    name: string;
    monthlyAllowance: number;
    savingsGoal: number;
    savingsVault: number;
    streakDays: number;
    xp: number;
    paydayDay: number;
  };
  envelopes: RagEnvelopeContext[];
  recentTransactions: RagTransactionContext[];
  categoryTransactions: RagTransactionContext[];
  udhaar: RagUdhaarSummary;
  metrics: {
    totalMonthSpent: number;
    spendableBudget: number;
    remainingSalary: number;
    remainingDaysUntilPayday: number;
    dailyBurnRate: number;
    safeToSpendDaily: number;
  };
  promptContextText: string;
}

export interface ClientFallbackContextInput {
  userName?: string;
  profile?: {
    name?: string;
    monthlyAllowance?: number;
    savingsGoal?: number;
    savingsVault?: number;
    streakDays?: number;
    xp?: number;
    paydayDay?: number;
  };
  cardBalances?: Array<{
    card?: { id?: string; name?: string; allocatedAmount?: number; categories?: string[] };
    name?: string;
    allocatedAmount?: number;
    spent?: number;
    remaining?: number;
  }>;
  cardNames?: string[];
  transactions?: Array<{
    title?: string;
    amount?: number;
    category?: string;
    isImpulse?: boolean;
    timestamp?: string;
    cardId?: string;
  }>;
  recentCategoryTransactions?: Array<{
    title?: string;
    amount?: number;
  }>;
  stats?: {
    totalSpent?: number;
    remainingSalary?: number;
    safeToSpendDaily?: number;
    remainingDaysInMonth?: number;
  };
  udhaarOwed?: number;
}

function computeDaysUntilPayday(now: Date, paydayDay = 1): {
  elapsedDays: number;
  remainingDays: number;
  totalCycleDays: number;
} {
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = now.getDate();

  if (paydayDay <= 1 || paydayDay > 28) {
    return {
      elapsedDays: Math.max(1, today),
      remainingDays: Math.max(1, daysInMonth - today + 1),
      totalCycleDays: daysInMonth,
    };
  }

  let nextPayday: Date;
  let prevPayday: Date;
  if (today < paydayDay) {
    nextPayday = new Date(year, month, paydayDay);
    prevPayday = new Date(year, month - 1, paydayDay);
  } else {
    nextPayday = new Date(year, month + 1, paydayDay);
    prevPayday = new Date(year, month, paydayDay);
  }

  const msPerDay = 86_400_000;
  const totalCycleDays = Math.max(1, Math.round((nextPayday.getTime() - prevPayday.getTime()) / msPerDay));
  const remainingDays = Math.max(1, Math.ceil((nextPayday.getTime() - now.getTime()) / msPerDay));
  const elapsedDays = Math.max(1, totalCycleDays - remainingDays + 1);
  return { elapsedDays, remainingDays, totalCycleDays };
}

function buildPromptSummary(bundle: Omit<RagContextBundle, 'promptContextText'>): string {
  const envSummary =
    bundle.envelopes.length > 0
      ? bundle.envelopes
          .map(
            (e) =>
              `${e.name}: ₹${e.remaining} left / ₹${e.allocatedAmount} (${e.utilizationPercent}% used)`
          )
          .join('; ')
      : 'No active envelopes recorded';

  const txSummary =
    bundle.recentTransactions.length > 0
      ? bundle.recentTransactions
          .slice(0, 12)
          .map((t) => `${t.title} ₹${t.amount} [${t.category}${t.isImpulse ? ', impulse' : ''}]`)
          .join('; ')
      : 'No recent transactions';

  const udhaarText =
    bundle.udhaar.totalOwed > 0
      ? `₹${bundle.udhaar.totalOwed} owed across ${bundle.udhaar.pendingCount} unsettled Udhaar split(s)`
      : '₹0 pending Udhaar';

  return [
    `Context Source: ${bundle.source}`,
    `User: ${bundle.user.name} | Monthly Salary: ₹${bundle.user.monthlyAllowance} | Savings Goal: ₹${bundle.user.savingsGoal} | Vault: ₹${bundle.user.savingsVault}`,
    `Month Spent: ₹${bundle.metrics.totalMonthSpent} | Remaining Salary: ₹${bundle.metrics.remainingSalary} | Burn Rate: ₹${bundle.metrics.dailyBurnRate}/day | Days to Payday: ${bundle.metrics.remainingDaysUntilPayday}`,
    `Salary Envelopes: ${envSummary}`,
    `Pending Udhaar Receivables: ${udhaarText}`,
    `Recent Transactions: ${txSummary}`,
  ].join('\n');
}

/**
 * Retrieval-Augmented Transaction-Context Pipeline (RAG):
 * Fetches recent transactions, active salary envelopes, and unsettled Udhaar balances
 * directly from MongoDB whenever an authenticated userId + MongoDB connection exists,
 * and seamlessly normalizes client context otherwise.
 */
export async function retrieveUserRagContext(params: {
  userId?: string;
  categoryHint?: string;
  fallback?: ClientFallbackContextInput;
  now?: Date;
}): Promise<RagContextBundle> {
  const now = params.now ?? new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const categoryHintLower = (params.categoryHint ?? '').trim().toLowerCase();

  // Attempt live MongoDB RAG retrieval for authenticated users when MONGODB_URI is configured
  if (params.userId && mongoose.Types.ObjectId.isValid(params.userId) && isMongoConfigured()) {
    try {
      const db = await connectToDatabase();
      if (db) {
        const oid = new mongoose.Types.ObjectId(params.userId);
        const [userDoc, envelopesDocs, recentTxDocs, monthTxDocs, pendingUdhaarDocs] =
          await Promise.all([
            UserModel.findById(oid).lean(),
            EnvelopeModel.find({ userId: oid, isActive: true }).sort({ createdAt: 1 }).lean(),
            TransactionModel.find({ userId: oid }).sort({ occurredAt: -1 }).limit(30).lean(),
            TransactionModel.find({ userId: oid, occurredAt: { $gte: monthStart } }).lean(),
            UdhaarModel.find({ userId: oid, settled: false }).sort({ createdAt: -1 }).limit(20).lean(),
          ]);

        if (userDoc) {
          const spentByEnvelope = new Map<string, number>();
          let totalMonthSpent = 0;
          for (const tx of monthTxDocs) {
            totalMonthSpent += tx.amount;
            const key = tx.envelopeId?.toString() || tx.cardId || '';
            if (key) {
              spentByEnvelope.set(key, (spentByEnvelope.get(key) ?? 0) + tx.amount);
            }
          }

          const envelopes: RagEnvelopeContext[] = envelopesDocs.map((env) => {
            const spent = Math.round(
              (spentByEnvelope.get(env._id.toString()) ?? 0) +
                (env.clientId ? spentByEnvelope.get(env.clientId) ?? 0 : 0)
            );
            const remaining = Math.round(env.allocatedAmount - spent);
            const utilizationPercent =
              env.allocatedAmount > 0
                ? Math.min(100, Math.max(0, Math.round((spent / env.allocatedAmount) * 100)))
                : 100;
            return {
              id: env.clientId || env._id.toString(),
              name: env.name,
              allocatedAmount: Math.round(env.allocatedAmount),
              spent,
              remaining,
              utilizationPercent,
              categories: env.categories ?? [],
            };
          });

          const recentTransactions: RagTransactionContext[] = recentTxDocs.map((t) => ({
            title: t.title,
            amount: Math.round(t.amount),
            category: t.category,
            isImpulse: Boolean(t.isImpulse),
            occurredAt: new Date(t.occurredAt).toISOString(),
            cardId: t.cardId,
          }));

          const categoryTransactions = categoryHintLower
            ? recentTransactions
                .filter(
                  (t) =>
                    t.category.toLowerCase().includes(categoryHintLower) ||
                    categoryHintLower.includes(t.category.toLowerCase())
                )
                .slice(0, 10)
            : recentTransactions.slice(0, 10);

          const totalOwed = Math.round(
            pendingUdhaarDocs.reduce((sum, u) => sum + (u.amountOwed || 0), 0)
          );
          const { elapsedDays, remainingDays } = computeDaysUntilPayday(now, userDoc.paydayDay || 1);
          const spendableBudget = Math.max(
            0,
            Math.round((userDoc.monthlyAllowance || 0) - (userDoc.savingsGoal || 0))
          );
          const remainingSalary = Math.max(0, Math.round((userDoc.monthlyAllowance || 0) - totalMonthSpent));
          const dailyBurnRate = Math.round(totalMonthSpent / elapsedDays);
          const safeToSpendDaily = Math.max(
            0,
            Math.floor(Math.max(0, spendableBudget - totalMonthSpent) / remainingDays)
          );

          const base = {
            source: 'mongodb' as const,
            user: {
              name: userDoc.name,
              monthlyAllowance: Math.round(userDoc.monthlyAllowance),
              savingsGoal: Math.round(userDoc.savingsGoal),
              savingsVault: Math.round(userDoc.savingsVault),
              streakDays: userDoc.streakDays,
              xp: userDoc.xp,
              paydayDay: userDoc.paydayDay || 1,
            },
            envelopes,
            recentTransactions,
            categoryTransactions,
            udhaar: {
              pendingCount: pendingUdhaarDocs.length,
              totalOwed,
              items: pendingUdhaarDocs.slice(0, 8).map((u) => ({
                counterpartyName: u.counterpartyName,
                description: u.description,
                amountOwed: Math.round(u.amountOwed),
              })),
            },
            metrics: {
              totalMonthSpent: Math.round(totalMonthSpent),
              spendableBudget,
              remainingSalary,
              remainingDaysUntilPayday: remainingDays,
              dailyBurnRate,
              safeToSpendDaily,
            },
          };

          return {
            ...base,
            promptContextText: buildPromptSummary(base),
          };
        }
      }
    } catch {
      // Fall back cleanly to client-provided structured context if MongoDB is temporarily unreachable
    }
  }

  // Client-payload structured context (guest/local-first mode or unconfigured MongoDB)
  const fb = params.fallback ?? {};
  const monthlyAllowance = Math.max(0, Math.round(Number(fb.profile?.monthlyAllowance) || 50000));
  const savingsGoal = Math.max(0, Math.round(Number(fb.profile?.savingsGoal) || 10000));
  const savingsVault = Math.max(0, Math.round(Number(fb.profile?.savingsVault) || 0));
  const paydayDay = Number(fb.profile?.paydayDay) || 1;
  const { elapsedDays, remainingDays } = computeDaysUntilPayday(now, paydayDay);

  const envelopes: RagEnvelopeContext[] = Array.isArray(fb.cardBalances)
    ? fb.cardBalances.map((cb, idx) => {
        const allocated = Math.max(
          0,
          Math.round(Number(cb.card?.allocatedAmount ?? cb.allocatedAmount) || 0)
        );
        const spent = Math.max(0, Math.round(Number(cb.spent) || 0));
        const remaining =
          typeof cb.remaining === 'number' && Number.isFinite(cb.remaining)
            ? Math.round(cb.remaining)
            : allocated - spent;
        const utilizationPercent =
          allocated > 0 ? Math.min(100, Math.max(0, Math.round((spent / allocated) * 100))) : 0;
        return {
          id: cb.card?.id || `env_${idx}`,
          name: cb.card?.name || cb.name || `Card ${idx + 1}`,
          allocatedAmount: allocated,
          spent,
          remaining,
          utilizationPercent,
          categories: cb.card?.categories ?? [],
        };
      })
    : Array.isArray(fb.cardNames)
      ? fb.cardNames.map((name, idx) => ({
          id: `env_${idx}`,
          name: String(name),
          allocatedAmount: 0,
          spent: 0,
          remaining: 0,
          utilizationPercent: 0,
          categories: [],
        }))
      : [];

  const recentTransactions: RagTransactionContext[] = Array.isArray(fb.transactions)
    ? fb.transactions.slice(0, 35).map((t) => ({
        title: String(t.title ?? 'Expense').slice(0, 80),
        amount: Math.max(0, Math.round(Number(t.amount) || 0)),
        category: String(t.category ?? 'Essentials'),
        isImpulse: Boolean(t.isImpulse),
        occurredAt: typeof t.timestamp === 'string' ? t.timestamp : now.toISOString(),
        cardId: t.cardId,
      }))
    : [];

  const categoryTransactions: RagTransactionContext[] = Array.isArray(fb.recentCategoryTransactions)
    ? fb.recentCategoryTransactions.slice(0, 10).map((t) => ({
        title: String(t.title ?? 'Purchase').slice(0, 80),
        amount: Math.max(0, Math.round(Number(t.amount) || 0)),
        category: params.categoryHint || 'Essentials',
        isImpulse: false,
        occurredAt: now.toISOString(),
      }))
    : categoryHintLower
      ? recentTransactions
          .filter((t) => t.category.toLowerCase().includes(categoryHintLower))
          .slice(0, 10)
      : recentTransactions.slice(0, 10);

  const totalMonthSpent =
    typeof fb.stats?.totalSpent === 'number' && Number.isFinite(fb.stats.totalSpent)
      ? Math.max(0, Math.round(fb.stats.totalSpent))
      : Math.round(recentTransactions.reduce((s, t) => s + t.amount, 0));

  const spendableBudget = Math.max(0, monthlyAllowance - savingsGoal);
  const remainingSalary =
    typeof fb.stats?.remainingSalary === 'number' && Number.isFinite(fb.stats.remainingSalary)
      ? Math.round(fb.stats.remainingSalary)
      : Math.max(0, monthlyAllowance - totalMonthSpent);
  const effectiveRemainingDays =
    typeof fb.stats?.remainingDaysInMonth === 'number' && fb.stats.remainingDaysInMonth > 0
      ? Math.round(fb.stats.remainingDaysInMonth)
      : remainingDays;
  const dailyBurnRate = Math.round(totalMonthSpent / elapsedDays);
  const safeToSpendDaily =
    typeof fb.stats?.safeToSpendDaily === 'number' && Number.isFinite(fb.stats.safeToSpendDaily)
      ? Math.round(fb.stats.safeToSpendDaily)
      : Math.max(0, Math.floor(Math.max(0, spendableBudget - totalMonthSpent) / effectiveRemainingDays));

  const udhaarOwed = Math.max(0, Math.round(Number(fb.udhaarOwed) || 0));

  const base = {
    source: 'client-payload' as const,
    user: {
      name: String(fb.profile?.name || fb.userName || 'Friend').slice(0, 32),
      monthlyAllowance,
      savingsGoal,
      savingsVault,
      streakDays: Math.max(0, Math.round(Number(fb.profile?.streakDays) || 0)),
      xp: Math.max(0, Math.round(Number(fb.profile?.xp) || 0)),
      paydayDay,
    },
    envelopes,
    recentTransactions,
    categoryTransactions,
    udhaar: {
      pendingCount: udhaarOwed > 0 ? 1 : 0,
      totalOwed: udhaarOwed,
      items: [],
    },
    metrics: {
      totalMonthSpent,
      spendableBudget,
      remainingSalary,
      remainingDaysUntilPayday: effectiveRemainingDays,
      dailyBurnRate,
      safeToSpendDaily,
    },
  };

  return {
    ...base,
    promptContextText: buildPromptSummary(base),
  };
}
