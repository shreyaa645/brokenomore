import test from 'node:test';
import assert from 'node:assert/strict';
import type { SalaryCardBalance } from '../types';
import {
  buildCooldownKey,
  buildFallbackLowBalanceNudge,
  clearCardAlertCooldown,
  evaluateLowBalanceTriggers,
  getLowBalanceTier,
} from './lowBalanceAlerts';

function makeCardBalance(
  id: string,
  name: string,
  allocatedAmount: number,
  remaining: number
): SalaryCardBalance {
  const spent = Math.max(0, allocatedAmount - remaining);
  return {
    card: {
      id,
      name,
      icon: 'food',
      allocatedAmount,
      categories: ['Food & Delivery'],
    },
    spent,
    remaining,
    percentUsed: allocatedAmount > 0 ? Math.round((spent / allocatedAmount) * 100) : 0,
    status: remaining / allocatedAmount < 0.2 ? 'danger' : 'safe',
  };
}

test('getLowBalanceTier classifies healthy, 20pct warning, and 5pct critical tiers accurately', () => {
  // Healthy: ₹2,500 left out of ₹5,000 (50%)
  assert.equal(getLowBalanceTier(2500, 5000), null);

  // < 20% left: ₹900 left out of ₹5,000 (18%)
  const warn = getLowBalanceTier(900, 5000);
  assert.equal(warn?.tier, '20pct');
  assert.equal(warn?.percentLeft, 18);

  // <= ₹300 remaining even on small ₹1,000 card (30%) triggers 20pct tier
  const absoluteFloor = getLowBalanceTier(280, 1000);
  assert.equal(absoluteFloor?.tier, '20pct');

  // <= 5% left: ₹200 left out of ₹5,000 (4%) triggers 5pct tier
  const critical = getLowBalanceTier(200, 5000);
  assert.equal(critical?.tier, '5pct');
  assert.equal(critical?.percentLeft, 4);
});

test('evaluateLowBalanceTriggers fires once per tier and resets cleanly on Card-to-Card Cover', () => {
  const cycle = '2026-11';
  const affected = new Set(['card_food']);

  // 1. Crosses 20% threshold (₹1,200 left out of ₹8,000 = 15%) -> fires 20pct once
  const first = evaluateLowBalanceTriggers(
    [makeCardBalance('card_food', 'Food & Dining', 8000, 1200)],
    {},
    cycle,
    affected
  );
  assert.equal(first.triggers.length, 1);
  assert.equal(first.triggers[0].tier, '20pct');
  assert.equal(first.nextAlertedCycles[buildCooldownKey('card_food', cycle, '20pct')], true);

  // 2. Another ₹50 chai spend (₹1,150 left = 14%) -> suppressed by anti-spam cooldown!
  const repeat = evaluateLowBalanceTriggers(
    [makeCardBalance('card_food', 'Food & Dining', 8000, 1150)],
    first.nextAlertedCycles,
    cycle,
    affected
  );
  assert.equal(repeat.triggers.length, 0);

  // 3. Crosses 5% threshold (₹300 left = 4%) -> fires 5pct tier once!
  const critical = evaluateLowBalanceTriggers(
    [makeCardBalance('card_food', 'Food & Dining', 8000, 300)],
    repeat.nextAlertedCycles,
    cycle,
    affected
  );
  assert.equal(critical.triggers.length, 1);
  assert.equal(critical.triggers[0].tier, '5pct');

  // 4. Another spend inside 5pct tier (₹150 left) -> suppressed!
  const criticalRepeat = evaluateLowBalanceTriggers(
    [makeCardBalance('card_food', 'Food & Dining', 8000, 150)],
    critical.nextAlertedCycles,
    cycle,
    affected
  );
  assert.equal(criticalRepeat.triggers.length, 0);

  // 5. User tops up via Card-to-Card Cover -> cooldown clears so future dips alert fresh!
  const afterCover = clearCardAlertCooldown(criticalRepeat.nextAlertedCycles, 'card_food', cycle);
  assert.equal(afterCover[buildCooldownKey('card_food', cycle, '20pct')], undefined);
  assert.equal(afterCover[buildCooldownKey('card_food', cycle, '5pct')], undefined);

  const afterDipAgain = evaluateLowBalanceTriggers(
    [makeCardBalance('card_food', 'Food & Dining', 8000, 1000)],
    afterCover,
    cycle,
    affected
  );
  assert.equal(afterDipAgain.triggers.length, 1);
  assert.equal(afterDipAgain.triggers[0].tier, '20pct');
});

test('buildFallbackLowBalanceNudge personalizes roasts from recent habits and respects length bounds', () => {
  const coffeeNudge = buildFallbackLowBalanceNudge({
    categoryName: 'Food & Dining',
    remainingBalance: 180,
    allocatedBudget: 8500,
    percentLeft: 2,
    userName: 'Aarav',
    recentCategoryTransactions: [
      { title: 'Third Wave Iced Hazelnut Latte', amount: 285 },
      { title: 'Starbucks Cold Brew', amount: 310 },
    ],
  });
  assert.ok(coffeeNudge.title.length <= 32);
  assert.ok(coffeeNudge.message.length <= 115);
  assert.equal(coffeeNudge.emoji, '☕');
  assert.match(coffeeNudge.message, /₹180/);

  const zomatoNudge = buildFallbackLowBalanceNudge({
    categoryName: 'Food & Dining',
    remainingBalance: 240,
    allocatedBudget: 8500,
    percentLeft: 3,
    userName: 'Diya',
    recentCategoryTransactions: [{ title: 'Zomato Late-Night Fries', amount: 540 }],
  });
  assert.ok(zomatoNudge.title.length <= 32);
  assert.ok(zomatoNudge.message.length <= 115);
  assert.equal(zomatoNudge.emoji, '🍜');
  assert.match(zomatoNudge.message, /Zomato/i);
});
