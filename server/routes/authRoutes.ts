import express from 'express';
import mongoose from 'mongoose';
import { connectToDatabase, isMongoConfigured } from '../db/connection.ts';
import { EnvelopeModel, UdhaarModel, UserModel } from '../db/models.ts';
import {
  hashPassword,
  hasNoSqlOperator,
  requireAuth,
  sanitizePlainString,
  signAuthToken,
  verifyPassword,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const DEFAULT_ENVELOPES = [
  {
    clientId: 'card_groceries',
    name: 'Groceries & Essentials',
    icon: 'groceries' as const,
    allocatedAmount: 12000,
    categories: ['Essentials', 'Subscriptions'] as const,
  },
  {
    clientId: 'card_food',
    name: 'Food & Dining',
    icon: 'food' as const,
    allocatedAmount: 8000,
    categories: ['Food & Delivery', 'Chai & Coffee'] as const,
  },
  {
    clientId: 'card_travel',
    name: 'Travel & Commute',
    icon: 'travel' as const,
    allocatedAmount: 6000,
    categories: ['Auto & Metro'] as const,
  },
  {
    clientId: 'card_shopping',
    name: 'Shopping',
    icon: 'shopping' as const,
    allocatedAmount: 7000,
    categories: ['Shopping & Skincare'] as const,
  },
  {
    clientId: 'card_hangouts',
    name: 'Hangouts & Fun',
    icon: 'hangouts' as const,
    allocatedAmount: 7000,
    categories: ['Hangouts'] as const,
  },
];

export function createAuthRouter(): express.Router {
  const router = express.Router();

  router.post('/register', async (req, res) => {
    if (hasNoSqlOperator(req.body)) {
      res.status(400).json({ error: 'Invalid input structure.', code: 'BAD_INPUT' });
      return;
    }

    const name = sanitizePlainString(req.body?.name, 48);
    const email = sanitizePlainString(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const monthlyAllowance = Math.max(1000, Math.round(Number(req.body?.monthlyAllowance) || 50000));
    const savingsGoal = Math.max(0, Math.min(monthlyAllowance - 500, Math.round(Number(req.body?.savingsGoal) || 10000)));

    if (!name || !EMAIL_REGEX.test(email) || password.length < 8) {
      res.status(400).json({
        error: 'Provide a valid name, email address, and password of at least 8 characters.',
        code: 'BAD_INPUT',
      });
      return;
    }

    if (!isMongoConfigured()) {
      res.status(503).json({
        error: 'Cloud database (MONGODB_URI) is not configured in this environment. Local-first mode remains active.',
        code: 'DB_NOT_CONFIGURED',
      });
      return;
    }

    try {
      const db = await connectToDatabase();
      if (!db) {
        res.status(503).json({ error: 'Database unavailable.', code: 'DB_UNAVAILABLE' });
        return;
      }

      const existing = await UserModel.findOne({ email }).lean();
      if (existing) {
        res.status(409).json({
          error: 'An account with this email already exists.',
          code: 'EMAIL_EXISTS',
        });
        return;
      }

      const user = await UserModel.create({
        name,
        email,
        passwordHash: hashPassword(password),
        monthlyAllowance,
        savingsGoal,
        savingsVault: 0,
        xp: 0,
        level: 1,
        streakDays: 1,
        paydayDay: 1,
      });

      await EnvelopeModel.insertMany(
        DEFAULT_ENVELOPES.map((env) => ({
          userId: user._id,
          clientId: env.clientId,
          name: env.name,
          icon: env.icon,
          allocatedAmount: env.allocatedAmount,
          categories: [...env.categories],
          isActive: true,
        }))
      );

      const token = signAuthToken({ userId: user._id.toString(), email: user.email });
      res.status(201).json({
        token,
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          monthlyAllowance: user.monthlyAllowance,
          savingsGoal: user.savingsGoal,
          savingsVault: user.savingsVault,
          xp: user.xp,
          level: user.level,
          streakDays: user.streakDays,
        },
      });
    } catch {
      res.status(500).json({ error: 'Failed to create account.', code: 'AUTH_ERROR' });
    }
  });

  router.post('/login', async (req, res) => {
    if (hasNoSqlOperator(req.body)) {
      res.status(400).json({ error: 'Invalid input structure.', code: 'BAD_INPUT' });
      return;
    }

    const email = sanitizePlainString(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!EMAIL_REGEX.test(email) || !password) {
      res.status(400).json({ error: 'Enter a valid email and password.', code: 'BAD_INPUT' });
      return;
    }

    if (!isMongoConfigured()) {
      res.status(503).json({
        error: 'Cloud database (MONGODB_URI) is not configured in this environment.',
        code: 'DB_NOT_CONFIGURED',
      });
      return;
    }

    try {
      const db = await connectToDatabase();
      if (!db) {
        res.status(503).json({ error: 'Database unavailable.', code: 'DB_UNAVAILABLE' });
        return;
      }

      const user = await UserModel.findOne({ email }).select('+passwordHash');
      if (!user || !verifyPassword(password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.', code: 'INVALID_CREDENTIALS' });
        return;
      }

      const token = signAuthToken({ userId: user._id.toString(), email: user.email });
      res.json({
        token,
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          monthlyAllowance: user.monthlyAllowance,
          savingsGoal: user.savingsGoal,
          savingsVault: user.savingsVault,
          xp: user.xp,
          level: user.level,
          streakDays: user.streakDays,
        },
      });
    } catch {
      res.status(500).json({ error: 'Failed to sign in.', code: 'AUTH_ERROR' });
    }
  });

  router.get('/me', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    if (!isMongoConfigured()) {
      res.status(503).json({ error: 'Database not configured.', code: 'DB_NOT_CONFIGURED' });
      return;
    }

    try {
      const db = await connectToDatabase();
      if (!db || !authReq.authUser) {
        res.status(503).json({ error: 'Database unavailable.', code: 'DB_UNAVAILABLE' });
        return;
      }

      const oid = new mongoose.Types.ObjectId(authReq.authUser.userId);
      const [user, envelopes, pendingUdhaar] = await Promise.all([
        UserModel.findById(oid).lean(),
        EnvelopeModel.find({ userId: oid, isActive: true }).sort({ createdAt: 1 }).lean(),
        UdhaarModel.find({ userId: oid, settled: false }).lean(),
      ]);

      if (!user) {
        res.status(404).json({ error: 'User account not found.', code: 'USER_NOT_FOUND' });
        return;
      }

      res.json({
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          monthlyAllowance: user.monthlyAllowance,
          savingsGoal: user.savingsGoal,
          savingsVault: user.savingsVault,
          xp: user.xp,
          level: user.level,
          streakDays: user.streakDays,
          paydayDay: user.paydayDay,
        },
        envelopes,
        udhaarPendingTotal: pendingUdhaar.reduce((s, u) => s + (u.amountOwed || 0), 0),
      });
    } catch {
      res.status(500).json({ error: 'Failed to fetch user profile.', code: 'AUTH_ERROR' });
    }
  });

  return router;
}
