import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTransactionSplit,
  applyXpGain,
  calculateBudgetStats,
  calculateBurnRatePacing,
  calculateCardBalances,
  calculatePendingUdhaar,
  createBackupExportPayload,
  createCoolOffItem,
  createRichMultiMonthDemoState,
  extractAmountFromQuery,
  formatINR,
  getCurrentMonthTransactions,
  getLevelInfo,
  getRemainingDaysInMonth,
  normalizeAiTransactions,
  simulatePaydayRollover,
  transferBetweenCards,
  validateBackupPayload,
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

test('calculateBurnRatePacing computes ideal vs actual daily pace and status cleanly', () => {
  const fixedDate = new Date('2026-11-15T10:00:00Z'); // Day 15 of 30
  // Ideal spend on day 15 of 30 for ₹40,000 spendable budget is ₹20,000
  const lightTxs = [
    {
      id: 'tx_1',
      title: 'Groceries',
      amount: 5000,
      category: 'Essentials' as const,
      timestamp: '2026-11-05T10:00:00Z',
      isImpulse: false,
      source: 'manual' as const,
      cardId: 'card_essentials',
    },
    {
      id: 'tx_2',
      title: 'Metro',
      amount: 2000,
      category: 'Auto & Metro' as const,
      timestamp: '2026-11-12T10:00:00Z',
      isImpulse: false,
      source: 'manual' as const,
      cardId: 'card_travel',
    },
  ];
  const onTrack = calculateBurnRatePacing(40000, lightTxs, fixedDate);
  assert.equal(onTrack.daysInMonth, 30);
  assert.equal(onTrack.currentDay, 15);
  assert.equal(onTrack.points.length, 30);
  assert.equal(onTrack.status, 'On Track');
  assert.equal(onTrack.actualSoFar, 7000);
  assert.equal(onTrack.idealSoFar, 20000);
  assert.equal(onTrack.points[14].actual, 7000);
  assert.equal(onTrack.points[20].actual, null);

  const heavyTxs = [
    ...lightTxs,
    {
      id: 'tx_3',
      title: 'Shopping Spree',
      amount: 19000,
      category: 'Shopping & Skincare' as const,
      timestamp: '2026-11-14T10:00:00Z',
      isImpulse: true,
      source: 'manual' as const,
      cardId: 'card_shopping',
    },
  ];
  const ahead = calculateBurnRatePacing(40000, heavyTxs, fixedDate);
  assert.equal(ahead.status, 'Ahead of Pace');
  assert.equal(ahead.actualSoFar, 26000);
  assert.ok(ahead.delta > 0);
});

test('applyTransactionSplit and calculatePendingUdhaar preserve net personal share invariant', () => {
  const baseTx = {
    id: 'tx_dinner',
    title: 'Team Dinner',
    amount: 2400,
    category: 'Food & Delivery' as const,
    timestamp: '2026-11-18T19:30:00Z',
    isImpulse: false,
    source: 'manual' as const,
    cardId: 'card_food',
  };

  // Split ₹1,600 owed by friends -> personal share becomes ₹800
  const split = applyTransactionSplit(baseTx, 1600);
  assert.equal(split.ok, true);
  assert.ok(split.transaction);
  assert.equal(split.transaction.amount, 800);
  assert.equal(split.transaction.splitOwed, 1600);
  assert.equal(split.transaction.splitSettled, false);

  const pending = calculatePendingUdhaar([split.transaction]);
  assert.equal(pending.totalOwed, 1600);
  assert.equal(pending.items.length, 1);

  // Reject split equal to or exceeding original ₹2,400 total
  const tooHigh = applyTransactionSplit(split.transaction, 2400);
  assert.equal(tooHigh.ok, false);

  // Removing split (owed = 0) restores full ₹2,400 personal share cleanly
  const unsplit = applyTransactionSplit(split.transaction, 0);
  assert.equal(unsplit.ok, true);
  assert.equal(unsplit.transaction?.amount, 2400);
  assert.equal(unsplit.transaction?.splitOwed, undefined);
  assert.equal(calculatePendingUdhaar([unsplit.transaction!]).totalOwed, 0);
});

test('extractAmountFromQuery and createCoolOffItem parse rupees and set 24h window', () => {
  assert.equal(extractAmountFromQuery('Can I buy Nike sneakers for ₹3,500?'), 3500);
  assert.equal(extractAmountFromQuery('Rs. 1800 concert ticket'), 1800);
  assert.equal(extractAmountFromQuery('Should I grab coffee?'), null);

  const now = new Date('2026-11-21T12:00:00.000Z');
  const item = createCoolOffItem('Can I buy Nike Sneakers ₹3,500?', 'Tight', 'Shopping & Wardrobe', now);
  assert.equal(item.title, 'Nike Sneakers');
  assert.equal(item.amount, 3500);
  assert.equal(item.verdict, 'Tight');
  assert.equal(item.recommendedCardName, 'Shopping & Wardrobe');
  assert.equal(item.expiresAt, '2026-11-22T12:00:00.000Z');
});

test('createBackupExportPayload and validateBackupPayload round-trip full AppState safely', () => {
  const fixedDate = new Date('2026-11-21T10:00:00Z');
  const demo = createRichMultiMonthDemoState(fixedDate);
  demo.coolOffItems = [
    createCoolOffItem('Can I buy Mechanical Keyboard ₹4,200?', 'No', 'Shopping & Wardrobe', fixedDate),
  ];
  demo.transactions[0] = {
    ...demo.transactions[0],
    splitOwed: 500,
    splitSettled: false,
  };

  const payload = createBackupExportPayload(demo);
  const parsed = JSON.parse(JSON.stringify(payload));
  const validated = validateBackupPayload(parsed);

  assert.equal(validated.ok, true);
  assert.ok(validated.state);
  assert.equal(validated.state.profile.name, demo.profile.name);
  assert.equal(validated.state.cards.length, demo.cards.length);
  assert.equal(validated.state.transactions.length, demo.transactions.length);
  assert.equal(validated.state.transactions[0].splitOwed, 500);
  assert.equal(validated.state.coolOffItems.length, 1);
  assert.equal(validated.state.coolOffItems[0].title, 'Mechanical Keyboard');

  assert.equal(validateBackupPayload(null).ok, false);
  assert.equal(validateBackupPayload({ state: { profile: {} } }).ok, false);
});

