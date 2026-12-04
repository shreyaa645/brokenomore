import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import vercelApiHandler from './api/index';
import {
  sanitizeAndDedupeStatementTransactions,
  validateAffordabilityResponse,
  validateLowBalanceNudgeResponse,
} from './server/services/aiGuardrails.ts';
import {
  computeCashFlowProjection,
  detectRollingAnomaliesAndLeaks,
} from './server/services/analyticsEngine.ts';
import { hashPassword, verifyPassword } from './server/middleware/auth.ts';

function startTestServer() {
  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    const server = http.createServer(vercelApiHandler);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('Vercel serverless entry point serves /api/health as JSON with status ok', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /application\/json/i);
    const body = (await res.json()) as {
      status?: string;
      ok?: boolean;
      app?: string;
      model?: string;
    };
    assert.equal(body.status, 'ok');
    assert.equal(body.ok, true);
    assert.equal(body.app, 'BrokeNoMore');
    assert.equal(body.model, 'gemini-2.5-flash');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Unknown /api/* routes return structured JSON 404 instead of SPA HTML', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/non-existent-route`);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type') ?? '', /application\/json/i);
    const body = (await res.json()) as { code?: string; error?: string };
    assert.equal(body.code, 'NOT_FOUND');
    assert.ok(body.error);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('/api/ai/parse-expenses validates empty input and malformed JSON with JSON 400 responses', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const emptyRes = await fetch(`${baseUrl}/api/ai/parse-expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '   ' }),
    });
    assert.equal(emptyRes.status, 400);
    assert.match(emptyRes.headers.get('content-type') ?? '', /application\/json/i);
    const emptyBody = (await emptyRes.json()) as { code?: string };
    assert.equal(emptyBody.code, 'BAD_INPUT');

    const badJsonRes = await fetch(`${baseUrl}/api/ai/parse-expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(badJsonRes.status, 400);
    assert.match(badJsonRes.headers.get('content-type') ?? '', /application\/json/i);
    const badJsonBody = (await badJsonRes.json()) as { code?: string };
    assert.equal(badJsonBody.code, 'BAD_JSON');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('/api/ai/low-balance-nudge validates required budget fields with JSON 400', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/ai/low-balance-nudge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ categoryName: '', remainingBalance: 100, allocatedBudget: 0 }),
    });
    assert.equal(res.status, 400);
    assert.match(res.headers.get('content-type') ?? '', /application\/json/i);
    const body = (await res.json()) as { code?: string };
    assert.equal(body.code, 'BAD_INPUT');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Protected MongoDB routes reject unauthenticated calls with 401 and block NoSQL operators', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const unauthRes = await fetch(`${baseUrl}/api/analytics/distributions`);
    assert.equal(unauthRes.status, 401);
    const unauthBody = (await unauthRes.json()) as { code?: string };
    assert.equal(unauthBody.code, 'UNAUTHORIZED');

    const nosqlRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: { $gt: '' }, password: 'password123' }),
    });
    assert.equal(nosqlRes.status, 400);
    const nosqlBody = (await nosqlRes.json()) as { code?: string };
    assert.equal(nosqlBody.code, 'BAD_INPUT');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Deterministic rule-based fallback handles affordability, expenses, and nudges gracefully when Gemini key is absent', async () => {
  const originalKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = '';
  const { server, baseUrl } = await startTestServer();
  try {
    const parseRes = await fetch(`${baseUrl}/api/ai/parse-expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Paid 450 on Swiggy biryani and 120 for Uber auto' }),
    });
    assert.equal(parseRes.status, 200);
    const parseBody = (await parseRes.json()) as {
      source?: string;
      transactions?: Array<{ title: string; amount: number }>;
    };
    assert.equal(parseBody.source, 'fallback');
    assert.equal(parseBody.transactions?.length, 2);
    assert.equal(parseBody.transactions?.[0].amount, 450);

    const affRes = await fetch(`${baseUrl}/api/ai/affordability-check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: 'Can I afford ₹3,500 concert tickets?',
        profile: { monthlyAllowance: 50000, savingsGoal: 10000, savingsVault: 4000 },
        cardBalances: [
          { card: { id: 'hangouts', name: 'Hangouts & Fun', allocatedAmount: 5000 }, spent: 3000, remaining: 2000 },
        ],
        stats: { totalSpent: 20000, remainingSalary: 30000, remainingDaysInMonth: 10, safeToSpendDaily: 2000 },
      }),
    });
    assert.equal(affRes.status, 200);
    const affBody = (await affRes.json()) as {
      source?: string;
      result?: { verdict?: string; cashFlowProjection?: { purchaseAmount?: number } };
    };
    assert.equal(affBody.source, 'fallback');
    assert.equal(affBody.result?.verdict, 'No');
    assert.equal(affBody.result?.cashFlowProjection?.purchaseAmount, 3500);

    const nudgeRes = await fetch(`${baseUrl}/api/ai/low-balance-nudge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        categoryName: 'Food & Delivery',
        remainingBalance: 180,
        allocatedBudget: 6000,
        percentLeft: 3,
        recentCategoryTransactions: [{ title: 'Zomato Biryani', amount: 420 }],
      }),
    });
    assert.equal(nudgeRes.status, 200);
    const nudgeBody = (await nudgeRes.json()) as {
      source?: string;
      nudge?: { title: string; message: string };
    };
    assert.equal(nudgeBody.source, 'fallback');
    assert.ok((nudgeBody.nudge?.title.length ?? 0) <= 32);
    assert.ok((nudgeBody.nudge?.message.length ?? 0) <= 115);
  } finally {
    process.env.GEMINI_API_KEY = originalKey;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Statement sanitizer rejects invalid dates/amounts and deduplicates entries before insertion', () => {
  const result = sanitizeAndDedupeStatementTransactions(
    [
      { date: '15/11/2026', merchant: 'Zomato', rawNarration: 'UPI/ZOMATO', amount: 450, category: 'Food & Delivery', suggestedCardName: 'Food', isImpulse: true },
      { date: '2026-11-15', merchant: 'Zomato', rawNarration: 'UPI/ZOMATO dup', amount: 450, category: 'Food & Delivery', suggestedCardName: 'Food', isImpulse: true },
      { date: '2026-02-31', merchant: 'BadDate', rawNarration: 'bad', amount: 200, category: 'Essentials', suggestedCardName: 'Essentials', isImpulse: false },
      { date: '2026-11-16', merchant: 'NegativeAmt', rawNarration: 'bad', amount: -50, category: 'Essentials', suggestedCardName: 'Essentials', isImpulse: false },
    ],
    [],
    'Essentials'
  );
  assert.equal(result.transactions.length, 1);
  assert.equal(result.transactions[0].date, '2026-11-15');
  assert.equal(result.validationAudit.duplicateCount, 1);
  assert.equal(result.validationAudit.rejectedCount, 2);
  assert.equal(result.validationAudit.sanitizedDateCount, 1);
});

test('Strict JSON schema validators reject malformed AI payloads', () => {
  assert.throws(() => validateAffordabilityResponse({ verdict: 'Maybe', headline: '' }, 'Food'));
  assert.throws(() => validateLowBalanceNudgeResponse({ title: '', message: '' }));
});

test('Statistical cash-flow projection and rolling-average 2x anomaly + subscription leak detector work accurately', async () => {
  const projection = computeCashFlowProjection({
    purchaseAmount: 2500,
    totalMonthSpent: 15000,
    spendableBudget: 40000,
    remainingDaysUntilPayday: 15,
    elapsedDaysInCycle: 15,
    envelopes: [
      { id: 'shop', name: 'Shopping', allocatedAmount: 5000, spent: 2000, remaining: 3000, utilizationPercent: 40, categories: ['Shopping & Skincare'] },
    ],
    query: 'Can I buy ₹2,500 sneakers?',
  });
  assert.equal(projection.dailyBurnRate, 1000);
  assert.equal(projection.targetEnvelopeName, 'Shopping');
  assert.equal(projection.projectedEndBalanceAfter, projection.projectedEndBalanceBefore - 2500);

  const report = detectRollingAnomaliesAndLeaks([
    { id: '1', title: 'Swiggy Lunch', amount: 200, category: 'Food & Delivery', timestamp: '2026-10-02T12:00:00.000Z' },
    { id: '2', title: 'Swiggy Dinner', amount: 220, category: 'Food & Delivery', timestamp: '2026-10-10T12:00:00.000Z' },
    { id: '3', title: 'Fancy Steakhouse', amount: 1800, category: 'Food & Delivery', timestamp: '2026-10-18T12:00:00.000Z' },
    { id: '4', title: 'Netflix Plan', amount: 649, category: 'Subscriptions', timestamp: '2026-09-05T12:00:00.000Z' },
    { id: '5', title: 'Netflix Plan', amount: 649, category: 'Subscriptions', timestamp: '2026-10-05T12:00:00.000Z' },
  ]);
  assert.equal(report.anomalies.length, 1);
  assert.equal(report.anomalies[0].transactionId, '3');
  assert.ok(report.anomalies[0].multiplier > 2);
  assert.equal(report.subscriptionLeaks.length, 1);
  assert.equal(report.subscriptionLeaks[0].monthlyAmount, 649);
  assert.equal(report.subscriptionLeaks[0].yearlyAmount, 649 * 12);

  // Also test scrypt password hashing round-trip
  const hashed = hashPassword('SuperSecure123!');
  assert.equal(verifyPassword('SuperSecure123!', hashed), true);
  assert.equal(verifyPassword('WrongPassword', hashed), false);
});
