import express from 'express';
import mongoose from 'mongoose';
import { connectToDatabase, isMongoConfigured } from '../db/connection.ts';
import {
  ALLOWED_CARD_ICONS,
  ALLOWED_TX_SOURCES,
  EnvelopeModel,
  TransactionModel,
  UdhaarModel,
} from '../db/models.ts';
import {
  hasNoSqlOperator,
  normalizeMerchantKey,
  optionalAuth,
  requireAuth,
  sanitizePlainString,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import {
  buildTransactionDedupeHash,
  coerceValidCategory,
  isPositiveFiniteNumber,
  sanitizeIsoDate,
} from '../services/aiGuardrails.ts';
import {
  aggregateSpendingDistributionsFromMongo,
  computeCashFlowProjection,
  detectRollingAnomaliesAndLeaks,
  extractHypotheticalAmount,
  type AnalyticsTxInput,
} from '../services/analyticsEngine.ts';
import { retrieveUserRagContext, type ClientFallbackContextInput } from '../services/ragContext.ts';

const ICON_SET = new Set<string>(ALLOWED_CARD_ICONS);
const SOURCE_SET = new Set<string>(ALLOWED_TX_SOURCES);

export function createFinanceRouter(): express.Router {
  const router = express.Router();

  // ---- Salary Envelopes CRUD (JWT Protected) ----
  router.get('/envelopes', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    if (!isMongoConfigured()) {
      res.status(503).json({ error: 'Database not configured.', code: 'DB_NOT_CONFIGURED' });
      return;
    }
    try {
      await connectToDatabase();
      const oid = new mongoose.Types.ObjectId(authReq.authUser!.userId);
      const envelopes = await EnvelopeModel.find({ userId: oid, isActive: true })
        .sort({ createdAt: 1 })
        .lean();
      res.json({ envelopes });
    } catch {
      res.status(500).json({ error: 'Failed to load salary envelopes.', code: 'DB_ERROR' });
    }
  });

  router.put('/envelopes', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    if (hasNoSqlOperator(req.body) || !Array.isArray(req.body?.envelopes)) {
      res.status(400).json({ error: 'Provide a valid envelopes array.', code: 'BAD_INPUT' });
      return;
    }
    if (!isMongoConfigured()) {
      res.status(503).json({ error: 'Database not configured.', code: 'DB_NOT_CONFIGURED' });
      return;
    }

    const rawList = req.body.envelopes.slice(0, 10) as Array<Record<string, unknown>>;
    const sanitized = rawList
      .map((item, idx) => {
        const name = sanitizePlainString(item?.name, 48);
        const allocatedAmount = Math.round(Number(item?.allocatedAmount));
        const icon =
          typeof item?.icon === 'string' && ICON_SET.has(item.icon)
            ? (item.icon as (typeof ALLOWED_CARD_ICONS)[number])
            : 'wallet';
        const categories = Array.isArray(item?.categories)
          ? item.categories
              .map((c) => coerceValidCategory(c))
              .filter((c): c is NonNullable<typeof c> => c !== null)
          : [];
        if (!name || !Number.isFinite(allocatedAmount) || allocatedAmount < 0) return null;
        return {
          clientId: sanitizePlainString(item?.id ?? item?.clientId, 64) || `env_${idx + 1}`,
          name,
          icon,
          allocatedAmount,
          categories: categories.length > 0 ? categories : (['Essentials'] as const),
        };
      })
      .filter((e): e is NonNullable<typeof e> => e !== null);

    if (sanitized.length === 0) {
      res.status(400).json({ error: 'At least one valid salary envelope is required.', code: 'BAD_INPUT' });
      return;
    }

    try {
      await connectToDatabase();
      const oid = new mongoose.Types.ObjectId(authReq.authUser!.userId);
      await EnvelopeModel.updateMany({ userId: oid }, { $set: { isActive: false } });
      const created = await Promise.all(
        sanitized.map((env) =>
          EnvelopeModel.findOneAndUpdate(
            { userId: oid, clientId: env.clientId },
            {
              $set: {
                name: env.name,
                icon: env.icon,
                allocatedAmount: env.allocatedAmount,
                categories: [...env.categories],
                isActive: true,
              },
            },
            { upsert: true, new: true }
          ).lean()
        )
      );
      res.json({ envelopes: created });
    } catch {
      res.status(500).json({ error: 'Failed to save salary envelopes.', code: 'DB_ERROR' });
    }
  });

  // ---- Transactions CRUD with Data-Cleaning & Duplicate Guard (JWT Protected) ----
  router.get('/transactions', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    if (!isMongoConfigured()) {
      res.status(503).json({ error: 'Database not configured.', code: 'DB_NOT_CONFIGURED' });
      return;
    }
    const limit = Math.min(200, Math.max(1, Math.round(Number(req.query.limit) || 100)));
    try {
      await connectToDatabase();
      const oid = new mongoose.Types.ObjectId(authReq.authUser!.userId);
      const transactions = await TransactionModel.find({ userId: oid })
        .sort({ occurredAt: -1 })
        .limit(limit)
        .lean();
      res.json({ transactions });
    } catch {
      res.status(500).json({ error: 'Failed to load transactions.', code: 'DB_ERROR' });
    }
  });

  router.post('/transactions', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    if (hasNoSqlOperator(req.body)) {
      res.status(400).json({ error: 'Invalid transaction payload.', code: 'BAD_INPUT' });
      return;
    }

    const title = sanitizePlainString(req.body?.title, 120);
    const amount = Number(req.body?.amount);
    const category = coerceValidCategory(req.body?.category);
    const isoDate = req.body?.occurredAt
      ? sanitizeIsoDate(String(req.body.occurredAt))
      : new Date().toISOString().slice(0, 10);

    if (!title || !isPositiveFiniteNumber(amount) || amount > 50_000_000 || !category || !isoDate) {
      res.status(400).json({
        error: 'Provide valid title, positive amount, allowed category, and valid date.',
        code: 'BAD_INPUT',
      });
      return;
    }

    if (!isMongoConfigured()) {
      res.status(503).json({ error: 'Database not configured.', code: 'DB_NOT_CONFIGURED' });
      return;
    }

    const splitOwed = Math.max(0, Math.round(Number(req.body?.splitOwed) || 0));
    const source =
      typeof req.body?.source === 'string' && SOURCE_SET.has(req.body.source)
        ? (req.body.source as (typeof ALLOWED_TX_SOURCES)[number])
        : 'manual';
    const cardId = sanitizePlainString(req.body?.cardId, 64) || undefined;
    const vpa = sanitizePlainString(req.body?.vpa, 120).toLowerCase() || undefined;
    const counterpartyName = sanitizePlainString(req.body?.counterpartyName, 64) || 'Friend';
    const dedupeHash = buildTransactionDedupeHash(isoDate, title, amount);

    try {
      await connectToDatabase();
      const oid = new mongoose.Types.ObjectId(authReq.authUser!.userId);

      // Duplicate entry guardrail before insertion
      const allowDuplicate = req.body?.allowDuplicate === true;
      if (!allowDuplicate) {
        const existing = await TransactionModel.findOne({ userId: oid, dedupeHash }).lean();
        if (existing) {
          res.status(409).json({
            error: 'Duplicate transaction detected for the same date, merchant, and amount.',
            code: 'DUPLICATE_TRANSACTION',
          });
          return;
        }
      }

      const occurredAt =
        typeof req.body?.occurredAt === 'string' && !Number.isNaN(new Date(req.body.occurredAt).getTime())
          ? new Date(req.body.occurredAt)
          : new Date(`${isoDate}T12:00:00.000Z`);

      const tx = await TransactionModel.create({
        userId: oid,
        cardId,
        title,
        normalizedMerchant: normalizeMerchantKey(title) || 'expense',
        amount: Math.round(amount),
        category,
        isImpulse: Boolean(req.body?.isImpulse),
        source,
        vpa,
        splitOwed,
        splitSettled: false,
        occurredAt,
        dedupeHash,
      });

      let udhaar = null;
      if (splitOwed > 0) {
        udhaar = await UdhaarModel.create({
          userId: oid,
          transactionId: tx._id,
          counterpartyName,
          description: title,
          amountOwed: splitOwed,
          personalShare: Math.round(amount),
          settled: false,
        });
      }

      res.status(201).json({ transaction: tx, udhaar });
    } catch {
      res.status(500).json({ error: 'Failed to create transaction.', code: 'DB_ERROR' });
    }
  });

  router.delete('/transactions/:id', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    const id = String(req.params.id ?? '');
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ error: 'Invalid transaction ID.', code: 'BAD_INPUT' });
      return;
    }
    if (!isMongoConfigured()) {
      res.status(503).json({ error: 'Database not configured.', code: 'DB_NOT_CONFIGURED' });
      return;
    }
    try {
      await connectToDatabase();
      const oid = new mongoose.Types.ObjectId(authReq.authUser!.userId);
      const deleted = await TransactionModel.findOneAndDelete({
        _id: new mongoose.Types.ObjectId(id),
        userId: oid,
      });
      if (!deleted) {
        res.status(404).json({ error: 'Transaction not found.', code: 'NOT_FOUND' });
        return;
      }
      await UdhaarModel.deleteMany({ userId: oid, transactionId: deleted._id });
      res.json({ deleted: true, id });
    } catch {
      res.status(500).json({ error: 'Failed to delete transaction.', code: 'DB_ERROR' });
    }
  });

  // ---- Udhaar Receivables CRUD (JWT Protected) ----
  router.get('/udhaar', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    if (!isMongoConfigured()) {
      res.status(503).json({ error: 'Database not configured.', code: 'DB_NOT_CONFIGURED' });
      return;
    }
    try {
      await connectToDatabase();
      const oid = new mongoose.Types.ObjectId(authReq.authUser!.userId);
      const items = await UdhaarModel.find({ userId: oid }).sort({ settled: 1, createdAt: -1 }).lean();
      const totalPending = items
        .filter((u) => !u.settled)
        .reduce((s, u) => s + (u.amountOwed || 0), 0);
      res.json({ items, totalPending });
    } catch {
      res.status(500).json({ error: 'Failed to load Udhaar receivables.', code: 'DB_ERROR' });
    }
  });

  router.patch('/udhaar/:id/settle', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    const id = String(req.params.id ?? '');
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ error: 'Invalid Udhaar ID.', code: 'BAD_INPUT' });
      return;
    }
    if (!isMongoConfigured()) {
      res.status(503).json({ error: 'Database not configured.', code: 'DB_NOT_CONFIGURED' });
      return;
    }
    try {
      await connectToDatabase();
      const oid = new mongoose.Types.ObjectId(authReq.authUser!.userId);
      const updated = await UdhaarModel.findOneAndUpdate(
        { _id: new mongoose.Types.ObjectId(id), userId: oid },
        { $set: { settled: true, settledAt: new Date() } },
        { new: true }
      ).lean();
      if (!updated) {
        res.status(404).json({ error: 'Udhaar record not found.', code: 'NOT_FOUND' });
        return;
      }
      if (updated.transactionId) {
        await TransactionModel.updateOne(
          { _id: updated.transactionId, userId: oid },
          { $set: { splitSettled: true } }
        );
      }
      res.json({ udhaar: updated });
    } catch {
      res.status(500).json({ error: 'Failed to settle Udhaar record.', code: 'DB_ERROR' });
    }
  });

  // ---- MongoDB Multi-Timeframe Spending Distribution Aggregation Pipeline ----
  router.get('/analytics/distributions', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    if (!isMongoConfigured()) {
      res.status(503).json({
        error: 'Cloud database (MONGODB_URI) is required for server-side MongoDB aggregation.',
        code: 'DB_NOT_CONFIGURED',
      });
      return;
    }
    try {
      await connectToDatabase();
      const distribution = await aggregateSpendingDistributionsFromMongo(authReq.authUser!.userId);
      res.json({ distribution });
    } catch {
      res.status(500).json({ error: 'Failed to run spending aggregation pipeline.', code: 'AGGREGATION_ERROR' });
    }
  });

  // ---- Hybrid Rolling-Average Anomaly & Subscription-Leak Detector ----
  router.post('/analytics/anomalies', optionalAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    if (hasNoSqlOperator(req.body)) {
      res.status(400).json({ error: 'Invalid analytics payload.', code: 'BAD_INPUT' });
      return;
    }

    let txs: AnalyticsTxInput[] = [];
    let source: 'mongodb' | 'client-payload' = 'client-payload';

    if (authReq.authUser && isMongoConfigured()) {
      try {
        const db = await connectToDatabase();
        if (db) {
          const oid = new mongoose.Types.ObjectId(authReq.authUser.userId);
          const docs = await TransactionModel.find({ userId: oid })
            .sort({ occurredAt: -1 })
            .limit(300)
            .lean();
          txs = docs.map((d) => ({
            id: d._id.toString(),
            title: d.title,
            amount: d.amount,
            category: d.category,
            timestamp: new Date(d.occurredAt).toISOString(),
            isImpulse: d.isImpulse,
            cardId: d.cardId,
          }));
          source = 'mongodb';
        }
      } catch {
        // Fall through to client payload
      }
    }

    if (txs.length === 0 && Array.isArray(req.body?.transactions)) {
      txs = (req.body.transactions as Array<Record<string, unknown>>)
        .slice(0, 300)
        .map((t, idx) => ({
          id: sanitizePlainString(t?.id, 64) || `tx_${idx}`,
          title: sanitizePlainString(t?.title, 100) || 'Expense',
          amount: Number(t?.amount) || 0,
          category: sanitizePlainString(t?.category, 40) || 'Essentials',
          timestamp:
            typeof t?.timestamp === 'string' && !Number.isNaN(new Date(t.timestamp).getTime())
              ? t.timestamp
              : new Date().toISOString(),
          isImpulse: Boolean(t?.isImpulse),
          cardId: sanitizePlainString(t?.cardId, 64) || undefined,
        }))
        .filter((t) => Number.isFinite(t.amount) && t.amount > 0);
    }

    const report = detectRollingAnomaliesAndLeaks(txs);
    res.json({
      source,
      evaluatedTransactions: txs.length,
      ...report,
    });
  });

  // ---- Statistical Cash-Flow Forecast Endpoint ----
  router.post('/analytics/cash-flow-forecast', optionalAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    if (hasNoSqlOperator(req.body)) {
      res.status(400).json({ error: 'Invalid forecast payload.', code: 'BAD_INPUT' });
      return;
    }

    const query = sanitizePlainString(req.body?.query, 240);
    const explicitAmount = Number(req.body?.purchaseAmount);
    const purchaseAmount =
      Number.isFinite(explicitAmount) && explicitAmount >= 0
        ? Math.round(explicitAmount)
        : extractHypotheticalAmount(query);

    const rag = await retrieveUserRagContext({
      userId: authReq.authUser?.userId,
      fallback: req.body as ClientFallbackContextInput,
    });

    const projection = computeCashFlowProjection({
      purchaseAmount,
      totalMonthSpent: rag.metrics.totalMonthSpent,
      spendableBudget: rag.metrics.spendableBudget,
      remainingDaysUntilPayday: rag.metrics.remainingDaysUntilPayday,
      elapsedDaysInCycle: Math.max(1, new Date().getDate()),
      envelopes: rag.envelopes,
      query,
    });

    res.json({
      contextSource: rag.source,
      cashFlowProjection: projection,
    });
  });

  return router;
}
