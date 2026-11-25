import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyXpGain,
  calculateBudgetStats,
  calculateCardBalances,
  createRichMultiMonthDemoState,
  formatINR,
  getCurrentMonthTransactions,
  getLevelInfo,
  getRemainingDaysInMonth,
  normalizeAiTransactions,
  simulatePaydayRollover,
  transferBetweenCards,
  validateManualExpense,
} from './finance';
import { buildMonthlySummaries, computeTimeframeKpis } from './analytics';

test('getLevelInfo resolves level titles and XP progress accurately', () => {
  const fresher = getLevelInfo(125);
  assert.equal(fresher.level, 1);
  assert.equal(fresher.title, 'Broke Fresher');
  assert.equal(fresher.progressPercent, 50);

  const boss = getLevelInfo(1200);
  assert.equal(boss.level, 4);
  assert.equal(boss.title, 'Money Boss');
});

test('applyXpGain detects level-up transitions cleanly', () => {
  const baseProfile = {
    name: 'Diya',
    monthlyAllowance: 50000,
    savingsGoal: 10000,
    savingsVault: 0,
    xp: 240,
    level: 1,
    streakDays: 2,
    hasCompletedOnboarding: true,
  };
  const res = applyXpGain(baseProfile, 25);
  assert.equal(res.leveledUp, true);
  assert.equal(res.profile.xp, 265);
  assert.equal(res.profile.level, 2);
  assert.equal(res.newTitle, 'Budget Rookie');
});

test('calculateBudgetStats and Salary Card balances compute accurately for current month', () => {
  const fixedDate = new Date('2026-11-21T10:00:00Z');
  assert.equal(getRemainingDaysInMonth(fixedDate), 10);

  const demo = createRichMultiMonthDemoState(fixedDate);
  const novTxs = getCurrentMonthTransactions(demo.transactions, fixedDate);
  const stats = calculateBudgetStats(demo.profile, novTxs, fixedDate);

  assert.equal(stats.spendableBudget, 40000);
  assert.ok(stats.totalSpent > 10000);
  assert.equal(stats.remainingBudget, 40000 - stats.totalSpent);

  const balances = calculateCardBalances(demo.cards, novTxs);
  const travelCard = balances.find((b) => b.card.id === 'card_travel');
  assert.ok(travelCard);
  // Travel spent: 1200 + 2950 = 4150 out of 4500 (>85% => danger!)
  assert.equal(travelCard.spent, 4150);
  assert.equal(travelCard.remaining, 350);
  assert.equal(travelCard.status, 'danger');
});

test('transferBetweenCards moves funds cleanly and rejects over-transfers', () => {
  const demo = createRichMultiMonthDemoState(new Date('2026-11-21T10:00:00Z'));
  const ok = transferBetweenCards(demo.cards, 'card_shopping', 'card_travel', 1000);
  assert.equal(ok.ok, true);
  assert.equal(ok.cards?.find((c) => c.id === 'card_shopping')?.allocatedAmount, 6000);
  assert.equal(ok.cards?.find((c) => c.id === 'card_travel')?.allocatedAmount, 5500);

  const bad = transferBetweenCards(demo.cards, 'card_travel', 'card_travel', 500);
  assert.equal(bad.ok, false);
});

test('simulatePaydayRollover sweeps unspent card balances once and prevents double-sweep in the same cycle', () => {
  const fixedDate = new Date('2026-11-21T10:00:00Z');
  const demo = createRichMultiMonthDemoState(fixedDate);
  const rolled = simulatePaydayRollover(demo.profile, demo.cards, demo.transactions, fixedDate);

  assert.equal(rolled.didRollover, true);
  assert.ok(rolled.sweptAmount > 0);
  assert.equal(rolled.profile.savingsVault, demo.profile.savingsVault + rolled.sweptAmount);
  assert.equal(rolled.profile.xp, demo.profile.xp + 300);
  assert.equal(rolled.profile.streakDays, demo.profile.streakDays + 1);

  // Current month card remaining balances should all be ₹0 after sweep
  const novTxs = getCurrentMonthTransactions(demo.transactions, fixedDate);
  const postBalances = calculateCardBalances(
    demo.cards,
    novTxs,
    rolled.profile.rolledOverByMonth?.['2026-11']
  );
  assert.equal(
    postBalances.reduce((sum, b) => sum + Math.max(0, b.remaining), 0),
    0
  );

  // Second rollover in the same cycle must be a no-op (no duplicate funds or XP)
  const secondRoll = simulatePaydayRollover(
    rolled.profile,
    demo.cards,
    demo.transactions,
    fixedDate
  );
  assert.equal(secondRoll.didRollover, false);
  assert.equal(secondRoll.sweptAmount, 0);
  assert.equal(secondRoll.profile.savingsVault, rolled.profile.savingsVault);
  assert.equal(secondRoll.profile.xp, rolled.profile.xp);
  assert.equal(secondRoll.profile.streakDays, rolled.profile.streakDays);

  // Historical October card allocations remain completely intact
  const summaries = buildMonthlySummaries(rolled.profile, demo.cards, demo.transactions, fixedDate);
  const octSummary = summaries.find((m) => m.monthKey === '2026-10');
  assert.ok(octSummary);
  assert.equal(
    octSummary.cardBreakdowns.find((b) => b.card.id === 'card_essentials')?.card.allocatedAmount,
    10000
  );
});

test('multi-timeframe analytics & monthly drill-down summaries aggregate 3 historical months', () => {
  const fixedDate = new Date('2026-11-21T10:00:00Z');
  const demo = createRichMultiMonthDemoState(fixedDate);

  const summaries = buildMonthlySummaries(demo.profile, demo.cards, demo.transactions, fixedDate);
  assert.equal(summaries.length, 3);
  assert.equal(summaries[0].monthKey, '2026-11');
  assert.equal(summaries[1].monthKey, '2026-10');
  assert.equal(summaries[2].monthKey, '2026-09');

  const qtr = computeTimeframeKpis(demo.profile, demo.transactions, 'last-3-months', fixedDate);
  assert.equal(qtr.totalIncome, 150000);
  assert.equal(qtr.filtered.length, demo.transactions.length);
});

test('formatINR, validation, and AI sanitization work cleanly', () => {
  assert.equal(formatINR(50000), '₹50,000');
  assert.equal(validateManualExpense({ title: '', amount: '50' }).valid, false);
  const cleaned = normalizeAiTransactions([
    { title: 'Starbucks Latte', amount: 180, category: 'chai & coffee', isImpulse: true },
  ]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].category, 'Chai & Coffee');
});
