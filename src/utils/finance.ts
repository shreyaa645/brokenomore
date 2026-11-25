import {
  EXPENSE_CATEGORIES,
  type AppState,
  type BudgetStats,
  type BudgetStatusMode,
  type BurnRatePacing,
  type BurnRatePoint,
  type CardIconKey,
  type CoolOffItem,
  type ExpenseCategory,
  type LevelInfo,
  type ParsedExpenseDraft,
  type SalaryCard,
  type SalaryCardBalance,
  type Transaction,
  type UserProfile,
} from '../types';
import { findMatchingCardForCategory } from './upi';

export const LEVEL_TIERS = [
  { level: 1, title: 'Broke Fresher', minXp: 0 },
  { level: 2, title: 'Budget Rookie', minXp: 250 },
  { level: 3, title: 'Smart Spender', minXp: 650 },
  { level: 4, title: 'Money Boss', minXp: 1200 },
  { level: 5, title: 'Wealth Legend', minXp: 2000 },
] as const;

export const CARD_TEMPLATES: Array<{
  name: string;
  icon: CardIconKey;
  categories: ExpenseCategory[];
  defaultShare: number;
}> = [
  {
    name: 'Essentials & Groceries',
    icon: 'groceries',
    categories: ['Essentials'],
    defaultShare: 0.25,
  },
  {
    name: 'Food & Dining',
    icon: 'food',
    categories: ['Food & Delivery', 'Chai & Coffee'],
    defaultShare: 0.22,
  },
  {
    name: 'Travel & Commute',
    icon: 'travel',
    categories: ['Auto & Metro'],
    defaultShare: 0.13,
  },
  {
    name: 'Shopping & Skincare',
    icon: 'shopping',
    categories: ['Shopping & Skincare'],
    defaultShare: 0.18,
  },
  {
    name: 'Hangouts & Fun',
    icon: 'hangouts',
    categories: ['Hangouts'],
    defaultShare: 0.14,
  },
  {
    name: 'Bills & Subscriptions',
    icon: 'bills',
    categories: ['Subscriptions'],
    defaultShare: 0.08,
  },
];

export const SAMPLE_INDIAN_BANK_STATEMENT = `Date,Narration,Withdrawal(INR),Deposit(INR),Balance
2026-11-02,UPI/DR/432819102/BLINKIT/HDFC/blinkit@okhdfcbank,640,,49360
2026-11-04,UPI/DR/432998211/ZOMATO ORDER/ICICI/zomato@okicici,420,,48940
2026-11-05,SI/AUTODEBIT/SPOTIFY INDIA STUDENT/BILLDESK,59,,48881
2026-11-07,UPI/DR/433102944/UBER INDIA TRIP/AXIS/uber@okaxis,285,,48596
2026-11-09,AUTODEBIT/NETFLIX MOBILE PLAN/HDFC,199,,48397
2026-11-11,UPI/DR/433449012/THIRD WAVE COFFEE/HDFC/thirdwave@okhdfcbank,310,,48087
2026-11-13,UPI/DR/433712008/NYKAA E RETAIL/YESB/nykaa@ybl,890,,47197
2026-11-15,SI/AUTODEBIT/APPLE ICLOUD+ 50GB/HDFC,75,,47122
2026-11-17,UPI/DR/433981231/PVR INOX TICKETS/ICICI/pvr@okicici,760,,46362
2026-11-19,UPI/DR/434120091/ZEPTO MARKETPLACE/HDFC/zepto@okhdfcbank,515,,45847`;

export function createDefaultCards(spendableBudget = 40000): SalaryCard[] {
  const pool = Math.max(2000, spendableBudget);
  return CARD_TEMPLATES.map((tpl, idx) => ({
    id: `card_${idx + 1}`,
    name: tpl.name,
    icon: tpl.icon,
    allocatedAmount: Math.round((pool * tpl.defaultShare) / 100) * 100,
    categories: [...tpl.categories],
  }));
}

export function getLevelInfo(xp: number): LevelInfo {
  const safeXp = Math.max(0, Math.floor(xp));
  let currentIndex = 0;

  for (let i = 0; i < LEVEL_TIERS.length; i++) {
    if (safeXp >= LEVEL_TIERS[i].minXp) {
      currentIndex = i;
    }
  }

  const current = LEVEL_TIERS[currentIndex];
  const next = LEVEL_TIERS[currentIndex + 1] ?? null;

  if (!next) {
    return {
      level: current.level,
      title: current.title,
      currentXp: safeXp,
      minXp: current.minXp,
      nextLevelXp: null,
      nextLevelTitle: null,
      progressPercent: 100,
    };
  }

  const span = next.minXp - current.minXp;
  const gained = safeXp - current.minXp;
  const progressPercent = Math.min(100, Math.max(0, Math.round((gained / span) * 100)));

  return {
    level: current.level,
    title: current.title,
    currentXp: safeXp,
    minXp: current.minXp,
    nextLevelXp: next.minXp,
    nextLevelTitle: next.title,
    progressPercent,
  };
}

export function applyXpGain(profile: UserProfile, xpGain: number): {
  profile: UserProfile;
  leveledUp: boolean;
  newTitle: string;
} {
  const previousInfo = getLevelInfo(profile.xp);
  const nextXp = Math.max(0, profile.xp + Math.round(xpGain));
  const nextInfo = getLevelInfo(nextXp);

  return {
    profile: {
      ...profile,
      xp: nextXp,
      level: nextInfo.level,
    },
    leveledUp: nextInfo.level > previousInfo.level,
    newTitle: nextInfo.title,
  };
}

export function getRemainingDaysInMonth(now: Date = new Date()): number {
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const currentDay = now.getDate();
  return Math.max(1, daysInMonth - currentDay + 1);
}

export function isSameMonth(isoTimestamp: string, now: Date = new Date()): boolean {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return true;
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}

export function getCurrentMonthTransactions(
  transactions: Transaction[],
  now: Date = new Date()
): Transaction[] {
  return transactions.filter((tx) => isSameMonth(tx.timestamp, now));
}

export function getCycleMonthKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function calculateCardBalances(
  cards: SalaryCard[],
  transactions: Transaction[],
  sweptByCardId?: Record<string, number>
): SalaryCardBalance[] {
  const spentByCardId: Record<string, number> = {};
  for (const card of cards) {
    spentByCardId[card.id] = 0;
  }

  for (const tx of transactions) {
    const amt = Number.isFinite(tx.amount) && tx.amount > 0 ? tx.amount : 0;
    let targetId = tx.cardId;
    if (!targetId || !(targetId in spentByCardId)) {
      const matched = findMatchingCardForCategory(cards, tx.category);
      targetId = matched?.id;
    }
    if (targetId && targetId in spentByCardId) {
      spentByCardId[targetId] += amt;
    }
  }

  return cards.map((card) => {
    const spent = Math.round(spentByCardId[card.id] ?? 0);
    const swept = Math.max(0, Math.round(sweptByCardId?.[card.id] ?? 0));
    const remaining = Math.round(card.allocatedAmount - spent - swept);
    const spentPercent =
      card.allocatedAmount > 0
        ? Math.min(100, Math.max(0, Math.round((spent / card.allocatedAmount) * 100)))
        : spent > 0
          ? 100
          : 0;
    const percentUsed =
      card.allocatedAmount > 0
        ? Math.min(100, Math.max(0, Math.round(((spent + swept) / card.allocatedAmount) * 100)))
        : spent > 0
          ? 100
          : 0;

    let status: 'safe' | 'warning' | 'danger' = 'safe';
    if (remaining < 0 || spentPercent > 85) {
      status = 'danger';
    } else if (spentPercent >= 65) {
      status = 'warning';
    }

    return {
      card,
      spent,
      swept,
      remaining,
      percentUsed,
      status,
    };
  });
}

export function transferBetweenCards(
  cards: SalaryCard[],
  fromCardId: string,
  toCardId: string,
  amount: number
): { ok: boolean; error?: string; cards?: SalaryCard[] } {
  const rounded = Math.round(amount);
  if (fromCardId === toCardId) {
    return { ok: false, error: 'Choose two different Salary Cards to transfer between.' };
  }
  if (!Number.isFinite(rounded) || rounded <= 0) {
    return { ok: false, error: 'Enter a valid ₹ transfer amount greater than 0.' };
  }
  const source = cards.find((c) => c.id === fromCardId);
  const dest = cards.find((c) => c.id === toCardId);
  if (!source || !dest) {
    return { ok: false, error: 'Selected Salary Card could not be found.' };
  }
  if (source.allocatedAmount < rounded) {
    return {
      ok: false,
      error: `${source.name} only has ${formatINR(source.allocatedAmount)} allocated.`,
    };
  }

  return {
    ok: true,
    cards: cards.map((c) => {
      if (c.id === fromCardId) {
        return { ...c, allocatedAmount: c.allocatedAmount - rounded };
      }
      if (c.id === toCardId) {
        return { ...c, allocatedAmount: c.allocatedAmount + rounded };
      }
      return c;
    }),
  };
}

export function simulatePaydayRollover(
  profile: UserProfile,
  cards: SalaryCard[],
  transactions: Transaction[],
  now: Date = new Date()
): {
  didRollover: boolean;
  sweptAmount: number;
  profile: UserProfile;
  leveledUp: boolean;
  newTitle: string;
} {
  const monthKey = getCycleMonthKey(now);
  const existingSwept = profile.rolledOverByMonth?.[monthKey] ?? {};
  const monthTxs = getCurrentMonthTransactions(transactions, now);
  const balances = calculateCardBalances(cards, monthTxs, existingSwept);
  const sweptAmount = balances.reduce((sum, b) => sum + Math.max(0, b.remaining), 0);

  if (sweptAmount <= 0) {
    return {
      didRollover: false,
      sweptAmount: 0,
      profile,
      leveledUp: false,
      newTitle: getLevelInfo(profile.xp).title,
    };
  }

  const nextMonthSwept: Record<string, number> = { ...existingSwept };
  for (const balance of balances) {
    if (balance.remaining > 0) {
      nextMonthSwept[balance.card.id] = (nextMonthSwept[balance.card.id] ?? 0) + balance.remaining;
    }
  }

  const xpRes = applyXpGain(profile, 300);
  return {
    didRollover: true,
    sweptAmount,
    profile: {
      ...xpRes.profile,
      savingsVault: (profile.savingsVault || 0) + sweptAmount,
      streakDays: profile.streakDays + 1,
      rolledOverByMonth: {
        ...(profile.rolledOverByMonth ?? {}),
        [monthKey]: nextMonthSwept,
      },
    },
    leveledUp: xpRes.leveledUp,
    newTitle: xpRes.newTitle,
  };
}

export function calculateBudgetStats(
  profile: UserProfile,
  transactions: Transaction[],
  now: Date = new Date()
): BudgetStats {
  const categoryTotals = EXPENSE_CATEGORIES.reduce(
    (acc, category) => {
      acc[category] = 0;
      return acc;
    },
    {} as Record<ExpenseCategory, number>
  );

  let totalSpent = 0;
  let impulseSpent = 0;
  let impulseCount = 0;

  for (const tx of transactions) {
    const amt = Number.isFinite(tx.amount) && tx.amount > 0 ? tx.amount : 0;
    totalSpent += amt;
    if (tx.category in categoryTotals) {
      categoryTotals[tx.category] += amt;
    }
    if (tx.isImpulse) {
      impulseSpent += amt;
      impulseCount += 1;
    }
  }

  const spendableBudget = Math.max(0, profile.monthlyAllowance - profile.savingsGoal);
  const remainingBudget = spendableBudget - totalSpent;
  const remainingSalary = profile.monthlyAllowance - totalSpent;
  const remainingDaysInMonth = getRemainingDaysInMonth(now);
  const safeToSpendDaily = Math.max(0, Math.floor(remainingBudget / remainingDaysInMonth));

  const budgetUsedPercent =
    spendableBudget > 0
      ? Math.min(100, Math.max(0, Math.round((totalSpent / spendableBudget) * 100)))
      : totalSpent > 0
        ? 100
        : 0;

  let statusMode: BudgetStatusMode = 'Chill Mode';
  if (remainingBudget <= 0 || safeToSpendDaily < 150 || budgetUsedPercent >= 88) {
    statusMode = 'Ramen Mode';
  } else if (safeToSpendDaily < 280 || budgetUsedPercent >= 68) {
    statusMode = 'Watch Out';
  }

  const impulseRatioPercent =
    totalSpent > 0 ? Math.round((impulseSpent / totalSpent) * 100) : 0;

  let topCategory: ExpenseCategory | null = null;
  let topCategoryAmount = 0;
  for (const category of EXPENSE_CATEGORIES) {
    if (categoryTotals[category] > topCategoryAmount) {
      topCategoryAmount = categoryTotals[category];
      topCategory = category;
    }
  }

  return {
    totalSpent,
    spendableBudget,
    remainingBudget,
    remainingSalary,
    remainingDaysInMonth,
    safeToSpendDaily,
    budgetUsedPercent,
    statusMode,
    impulseSpent,
    impulseCount,
    impulseRatioPercent,
    topCategory,
    topCategoryAmount,
    categoryTotals,
  };
}

export function formatINR(amount: number): string {
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? '-' : '';
  const absFormatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(Math.abs(rounded));
  return `${sign}₹${absFormatted}`;
}

export function formatRelativeTime(isoTimestamp: string, now: Date = new Date()): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return 'Recently';
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function validateManualExpense(input: {
  title: string;
  amount: string;
}): { valid: boolean; error?: string; parsedAmount?: number; cleanTitle?: string } {
  const cleanTitle = input.title.trim();
  if (!cleanTitle) {
    return { valid: false, error: 'Enter a short description (e.g. Filter Coffee).' };
  }
  const parsedAmount = Number(input.amount);
  if (!input.amount.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return { valid: false, error: 'Enter a valid amount greater than ₹0.' };
  }
  if (parsedAmount > 500000) {
    return { valid: false, error: 'Amount looks unusually high. Double-check the ₹ figure.' };
  }
  return {
    valid: true,
    cleanTitle: cleanTitle.slice(0, 80),
    parsedAmount: Math.round(parsedAmount),
  };
}

export function normalizeCategory(raw: unknown): ExpenseCategory {
  if (typeof raw === 'string') {
    const found = EXPENSE_CATEGORIES.find(
      (cat) => cat.toLowerCase() === raw.trim().toLowerCase()
    );
    if (found) return found;
  }
  return 'Essentials';
}

export function normalizeAiTransactions(raw: unknown[]): ParsedExpenseDraft[] {
  const results: ParsedExpenseDraft[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const amount = Number(obj.amount);
    if (!title || !Number.isFinite(amount) || amount <= 0) continue;
    results.push({
      title: title.slice(0, 80),
      amount: Math.round(amount),
      category: normalizeCategory(obj.category),
      isImpulse: Boolean(obj.isImpulse),
    });
  }
  return results;
}

export function createId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function calculateBurnRatePacing(
  spendableBudget: number,
  transactions: Transaction[],
  now: Date = new Date()
): BurnRatePacing {
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const currentDay = Math.min(daysInMonth, Math.max(1, now.getDate()));
  const safeBudget = Math.max(0, Math.round(spendableBudget));

  const spendByDay = new Array<number>(daysInMonth + 1).fill(0);
  for (const tx of transactions) {
    if (!isSameMonth(tx.timestamp, now)) continue;
    const amt = Number.isFinite(tx.amount) && tx.amount > 0 ? tx.amount : 0;
    const d = new Date(tx.timestamp);
    const day = Number.isNaN(d.getTime())
      ? currentDay
      : Math.min(daysInMonth, Math.max(1, d.getDate()));
    spendByDay[day] += amt;
  }

  const points: BurnRatePoint[] = [];
  let cumulativeActual = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const ideal = Math.round((safeBudget * day) / daysInMonth);
    if (day <= currentDay) {
      cumulativeActual += spendByDay[day];
      points.push({ day, ideal, actual: Math.round(cumulativeActual) });
    } else {
      points.push({ day, ideal, actual: null });
    }
  }

  const idealSoFar = points[currentDay - 1]?.ideal ?? 0;
  const actualSoFar = points[currentDay - 1]?.actual ?? 0;
  const delta = Math.round(actualSoFar - idealSoFar);
  const status: 'On Track' | 'Ahead of Pace' =
    actualSoFar <= Math.round(idealSoFar * 1.05) ? 'On Track' : 'Ahead of Pace';

  return {
    daysInMonth,
    currentDay,
    idealSoFar,
    actualSoFar,
    delta,
    status,
    points,
  };
}

export function applyTransactionSplit(
  tx: Transaction,
  owedAmountRaw: number
): { ok: boolean; transaction?: Transaction; error?: string } {
  const owed = Math.round(owedAmountRaw);
  const originalTotal = tx.amount + (tx.splitOwed && tx.splitOwed > 0 ? tx.splitOwed : 0);

  if (!Number.isFinite(owed) || owed < 0) {
    return { ok: false, error: 'Enter a valid ₹ owed amount (0 or more).' };
  }
  if (owed >= originalTotal) {
    return {
      ok: false,
      error: `Owed amount must be less than the full ${formatINR(originalTotal)} bill.`,
    };
  }

  if (owed === 0) {
    return {
      ok: true,
      transaction: {
        ...tx,
        amount: originalTotal,
        splitOwed: undefined,
        splitSettled: undefined,
      },
    };
  }

  return {
    ok: true,
    transaction: {
      ...tx,
      amount: originalTotal - owed,
      splitOwed: owed,
      splitSettled: false,
    },
  };
}

export function calculatePendingUdhaar(transactions: Transaction[]): {
  totalOwed: number;
  items: Transaction[];
} {
  const items = transactions.filter(
    (tx) => typeof tx.splitOwed === 'number' && tx.splitOwed > 0 && !tx.splitSettled
  );
  const totalOwed = items.reduce((sum, tx) => sum + (tx.splitOwed ?? 0), 0);
  return { totalOwed: Math.round(totalOwed), items };
}

export function extractAmountFromQuery(query: string): number | null {
  const cleaned = query.replace(/,/g, '');
  const match = cleaned.match(/(?:₹|rs\.?|inr)?\s*(\d{2,7})/i);
  if (!match) return null;
  const num = Math.round(Number(match[1]));
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function createCoolOffItem(
  query: string,
  verdict: 'Yes' | 'Tight' | 'No',
  recommendedCardName: string,
  now: Date = new Date()
): CoolOffItem {
  const extractedAmount = extractAmountFromQuery(query) ?? 1500;
  const cleanedTitle = query
    .replace(/can i (afford|buy|get|spend on)\s*/i, '')
    .replace(/without breaking.*$/i, '')
    .replace(/right now\??/i, '')
    .replace(/[₹?]/g, '')
    .replace(/\b(?:rs\.?|inr)\s*\d[\d,]*/gi, '')
    .replace(/\b\d[\d,]*\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const title = cleanedTitle
    ? cleanedTitle.charAt(0).toUpperCase() + cleanedTitle.slice(1, 56)
    : 'Impulse Purchase';

  return {
    id: createId('cool'),
    title,
    amount: extractedAmount,
    verdict,
    recommendedCardName: recommendedCardName || 'Hangouts & Fun',
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 24 * 3600 * 1000).toISOString(),
  };
}

export function createBackupExportPayload(state: AppState, now: Date = new Date()) {
  return {
    app: 'BrokeNoMore',
    version: 2,
    exportedAt: now.toISOString(),
    state,
  };
}

const VALID_ICON_KEYS = new Set<CardIconKey>([
  'groceries',
  'food',
  'travel',
  'shopping',
  'hangouts',
  'bills',
  'wallet',
]);

const VALID_SOURCES = new Set<Transaction['source']>([
  'manual',
  'ai-text',
  'ai-receipt',
  'upi-scan-pay',
  'order-paste',
  'bank-statement',
]);

export function validateBackupPayload(raw: unknown): {
  ok: boolean;
  state?: AppState;
  error?: string;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Backup file must be a valid JSON object.' };
  }

  const root = raw as Record<string, unknown>;
  const candidate = (
    root.state && typeof root.state === 'object' && !Array.isArray(root.state) ? root.state : root
  ) as Partial<AppState>;

  if (!candidate.profile || typeof candidate.profile !== 'object') {
    return { ok: false, error: 'Backup file is missing profile settings.' };
  }
  if (!Array.isArray(candidate.cards) || candidate.cards.length === 0) {
    return { ok: false, error: 'Backup file must include at least one Salary Card.' };
  }
  if (!Array.isArray(candidate.transactions)) {
    return { ok: false, error: 'Backup file is missing the transactions list.' };
  }

  const p = candidate.profile as unknown as Record<string, unknown>;
  const monthlyAllowance = Math.round(Number(p.monthlyAllowance));
  const savingsGoal = Math.round(Number(p.savingsGoal));
  if (!Number.isFinite(monthlyAllowance) || monthlyAllowance < 500 || monthlyAllowance > 50000000) {
    return { ok: false, error: 'Backup profile has an invalid monthly salary amount.' };
  }
  if (!Number.isFinite(savingsGoal) || savingsGoal < 0 || savingsGoal >= monthlyAllowance) {
    return { ok: false, error: 'Backup profile has an invalid savings target.' };
  }

  const sanitizedCards: SalaryCard[] = [];
  for (const c of candidate.cards) {
    if (!c || typeof c !== 'object') continue;
    const obj = c as unknown as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : '';
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 60) : '';
    const allocatedAmount = Math.round(Number(obj.allocatedAmount));
    if (!id || !name || !Number.isFinite(allocatedAmount) || allocatedAmount < 0) continue;
    const icon = VALID_ICON_KEYS.has(obj.icon as CardIconKey) ? (obj.icon as CardIconKey) : 'wallet';
    const categories = Array.isArray(obj.categories)
      ? obj.categories.map((cat) => normalizeCategory(cat))
      : ['Essentials' as ExpenseCategory];
    sanitizedCards.push({
      id,
      name,
      icon,
      allocatedAmount,
      categories: categories.length > 0 ? categories : ['Essentials'],
    });
  }

  if (sanitizedCards.length === 0) {
    return { ok: false, error: 'No valid Salary Cards were found in the backup file.' };
  }

  const sanitizedTxs: Transaction[] = [];
  for (const t of candidate.transactions) {
    if (!t || typeof t !== 'object') continue;
    const obj = t as unknown as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 80) : createId('tx');
    const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 100) : '';
    const amount = Math.round(Number(obj.amount));
    if (!title || !Number.isFinite(amount) || amount <= 0) continue;
    const source = VALID_SOURCES.has(obj.source as Transaction['source'])
      ? (obj.source as Transaction['source'])
      : 'manual';
    const splitOwedNum = Math.round(Number(obj.splitOwed));
    const hasSplit = Number.isFinite(splitOwedNum) && splitOwedNum > 0;
    sanitizedTxs.push({
      id,
      title,
      amount,
      category: normalizeCategory(obj.category),
      isImpulse: Boolean(obj.isImpulse),
      timestamp:
        typeof obj.timestamp === 'string' && !Number.isNaN(new Date(obj.timestamp).getTime())
          ? obj.timestamp
          : new Date().toISOString(),
      source,
      cardId: typeof obj.cardId === 'string' ? obj.cardId.slice(0, 64) : undefined,
      vpa: typeof obj.vpa === 'string' ? obj.vpa.slice(0, 100) : undefined,
      ...(hasSplit ? { splitOwed: splitOwedNum, splitSettled: Boolean(obj.splitSettled) } : {}),
    });
  }

  const sanitizedMemory: Record<string, string> = {};
  if (candidate.merchantMemory && typeof candidate.merchantMemory === 'object' && !Array.isArray(candidate.merchantMemory)) {
    for (const [vpa, cardId] of Object.entries(candidate.merchantMemory)) {
      if (typeof vpa === 'string' && typeof cardId === 'string' && vpa.trim() && cardId.trim()) {
        sanitizedMemory[vpa.trim().toLowerCase().slice(0, 100)] = cardId.trim().slice(0, 64);
      }
    }
  }

  const sanitizedQuests = Array.isArray(candidate.quests)
    ? candidate.quests
        .filter((q): q is NonNullable<typeof q> => Boolean(q && typeof q === 'object'))
        .map((q) => {
          const obj = q as unknown as Record<string, unknown>;
          const target = Math.max(1, Math.round(Number(obj.target) || 3));
          const progress = Math.max(0, Math.min(target, Math.round(Number(obj.progress) || 0)));
          return {
            id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : createId('q'),
            title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 100) : 'Savings Quest',
            description: typeof obj.description === 'string' ? obj.description.trim().slice(0, 200) : '',
            xpReward: Math.max(50, Math.min(1000, Math.round(Number(obj.xpReward) || 200))),
            targetCategory: normalizeCategory(obj.targetCategory),
            progress,
            target,
            completed: Boolean(obj.completed),
            isAiGenerated: Boolean(obj.isAiGenerated),
          };
        })
    : [];

  const sanitizedCoolOff: CoolOffItem[] = Array.isArray(candidate.coolOffItems)
    ? candidate.coolOffItems
        .filter((item): item is CoolOffItem => Boolean(item && typeof item === 'object'))
        .map((item) => {
          const obj = item as unknown as Record<string, unknown>;
          const amount = Math.round(Number(obj.amount));
          if (!Number.isFinite(amount) || amount <= 0) return null;
          const verdict = obj.verdict === 'Yes' || obj.verdict === 'Tight' || obj.verdict === 'No' ? obj.verdict : 'Tight';
          return {
            id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : createId('cool'),
            title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 80) : 'Impulse Item',
            amount,
            verdict,
            recommendedCardName: typeof obj.recommendedCardName === 'string' ? obj.recommendedCardName.slice(0, 60) : 'Hangouts & Fun',
            createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
            expiresAt: typeof obj.expiresAt === 'string' ? obj.expiresAt : new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          };
        })
        .filter((x): x is CoolOffItem => x !== null)
    : [];

  const rolledOverByMonth: Record<string, Record<string, number>> = {};
  if (p.rolledOverByMonth && typeof p.rolledOverByMonth === 'object' && !Array.isArray(p.rolledOverByMonth)) {
    for (const [mKey, cardMap] of Object.entries(p.rolledOverByMonth as Record<string, unknown>)) {
      if (!cardMap || typeof cardMap !== 'object' || Array.isArray(cardMap)) continue;
      const cleanMap: Record<string, number> = {};
      for (const [cId, amt] of Object.entries(cardMap as Record<string, unknown>)) {
        const num = Math.round(Number(amt));
        if (Number.isFinite(num) && num > 0) cleanMap[cId] = num;
      }
      if (Object.keys(cleanMap).length > 0) rolledOverByMonth[mKey] = cleanMap;
    }
  }

  const xp = Math.max(0, Math.round(Number(p.xp) || 0));
  const levelInfo = getLevelInfo(xp);

  return {
    ok: true,
    state: {
      profile: {
        name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 32) : 'Aarav',
        monthlyAllowance,
        savingsGoal,
        savingsVault: Math.max(0, Math.round(Number(p.savingsVault) || 0)),
        xp,
        level: levelInfo.level,
        streakDays: Math.max(0, Math.round(Number(p.streakDays) || 1)),
        hasCompletedOnboarding: true,
        rolledOverByMonth,
      },
      cards: sanitizedCards,
      merchantMemory: sanitizedMemory,
      transactions: sanitizedTxs,
      quests: sanitizedQuests,
      aiAnalysis: candidate.aiAnalysis ?? null,
      coolOffItems: sanitizedCoolOff,
    },
  };
}

export function createRichMultiMonthDemoState(
  now: Date = new Date(),
  hasCompletedOnboarding = true
): AppState {
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
  const makePastDate = (monthsAgo: number, day: number) => {
    const d = new Date(now.getFullYear(), now.getMonth() - monthsAgo, day, 14, 30, 0);
    return d.toISOString();
  };

  const cards: SalaryCard[] = [
    {
      id: 'card_essentials',
      name: 'Essentials & Groceries',
      icon: 'groceries',
      allocatedAmount: 10000,
      categories: ['Essentials'],
    },
    {
      id: 'card_food',
      name: 'Food & Dining',
      icon: 'food',
      allocatedAmount: 8500,
      categories: ['Food & Delivery', 'Chai & Coffee'],
    },
    {
      id: 'card_travel',
      name: 'Travel & Commute',
      icon: 'travel',
      allocatedAmount: 4500,
      categories: ['Auto & Metro'],
    },
    {
      id: 'card_shopping',
      name: 'Shopping & Skincare',
      icon: 'shopping',
      allocatedAmount: 7000,
      categories: ['Shopping & Skincare'],
    },
    {
      id: 'card_hangouts',
      name: 'Hangouts & Fun',
      icon: 'hangouts',
      allocatedAmount: 6000,
      categories: ['Hangouts'],
    },
    {
      id: 'card_bills',
      name: 'Bills & Subscriptions',
      icon: 'bills',
      allocatedAmount: 4000,
      categories: ['Subscriptions'],
    },
  ];

  const transactions: Transaction[] = [
    // Current month (Nov 2026)
    {
      id: 'tx_nov_1',
      title: 'Third Wave Iced Hazelnut Latte',
      amount: 285,
      category: 'Chai & Coffee',
      isImpulse: true,
      timestamp: hoursAgo(2),
      source: 'upi-scan-pay',
      cardId: 'card_food',
      vpa: 'thirdwave@okhdfcbank',
    },
    {
      id: 'tx_nov_2',
      title: 'Metro Card Smart Recharge',
      amount: 1200,
      category: 'Auto & Metro',
      isImpulse: false,
      timestamp: hoursAgo(6),
      source: 'upi-scan-pay',
      cardId: 'card_travel',
      vpa: 'dmrc.metro@okicici',
    },
    {
      id: 'tx_nov_3',
      title: 'Zomato Late-Night Peri Peri Fries & Wrap',
      amount: 540,
      category: 'Food & Delivery',
      isImpulse: true,
      timestamp: hoursAgo(18),
      source: 'order-paste',
      cardId: 'card_food',
    },
    {
      id: 'tx_nov_4',
      title: 'Zudio Oversized Linen Shirt & Tee',
      amount: 2499,
      category: 'Shopping & Skincare',
      isImpulse: true,
      timestamp: hoursAgo(30),
      source: 'ai-text',
      cardId: 'card_shopping',
    },
    {
      id: 'tx_nov_5',
      title: 'Blinkit Weekly Groceries & Protein',
      amount: 2150,
      category: 'Essentials',
      isImpulse: false,
      timestamp: hoursAgo(44),
      source: 'order-paste',
      cardId: 'card_essentials',
    },
    {
      id: 'tx_nov_6',
      title: 'Uber Airport & Office Commute Pass',
      amount: 2950,
      category: 'Auto & Metro',
      isImpulse: false,
      timestamp: hoursAgo(62),
      source: 'bank-statement',
      cardId: 'card_travel',
    },
    {
      id: 'tx_nov_7',
      title: 'Nykaa Dewy Lip Tint & Sunscreen',
      amount: 1680,
      category: 'Shopping & Skincare',
      isImpulse: true,
      timestamp: hoursAgo(86),
      source: 'ai-receipt',
      cardId: 'card_shopping',
    },
    {
      id: 'tx_nov_8',
      title: 'Friday Bowling & Dinner Split',
      amount: 2100,
      category: 'Hangouts',
      isImpulse: false,
      timestamp: hoursAgo(110),
      source: 'manual',
      cardId: 'card_hangouts',
    },
    {
      id: 'tx_nov_9',
      title: 'WiFi, Spotify Student & iCloud+',
      amount: 1334,
      category: 'Subscriptions',
      isImpulse: false,
      timestamp: hoursAgo(140),
      source: 'bank-statement',
      cardId: 'card_bills',
    },
    {
      id: 'tx_nov_10',
      title: 'Zepto Fresh Veggies, Milk & Oats',
      amount: 1840,
      category: 'Essentials',
      isImpulse: false,
      timestamp: hoursAgo(168),
      source: 'bank-statement',
      cardId: 'card_essentials',
    },
    {
      id: 'tx_nov_11',
      title: 'Swiggy Masala Dosa & Cold Coffee',
      amount: 690,
      category: 'Food & Delivery',
      isImpulse: false,
      timestamp: hoursAgo(210),
      source: 'ai-receipt',
      cardId: 'card_food',
    },

    // Last month (October 2026)
    {
      id: 'tx_oct_1',
      title: 'Blinkit Monthly Pantry & Essentials',
      amount: 6850,
      category: 'Essentials',
      isImpulse: false,
      timestamp: makePastDate(1, 5),
      source: 'bank-statement',
      cardId: 'card_essentials',
    },
    {
      id: 'tx_oct_2',
      title: 'Swiggy & Zomato October Orders',
      amount: 5420,
      category: 'Food & Delivery',
      isImpulse: true,
      timestamp: makePastDate(1, 11),
      source: 'bank-statement',
      cardId: 'card_food',
    },
    {
      id: 'tx_oct_3',
      title: 'Blue Tokai & Third Wave Coffee Runs',
      amount: 1890,
      category: 'Chai & Coffee',
      isImpulse: true,
      timestamp: makePastDate(1, 14),
      source: 'upi-scan-pay',
      cardId: 'card_food',
    },
    {
      id: 'tx_oct_4',
      title: 'Metro + Uber Auto October Commute',
      amount: 3650,
      category: 'Auto & Metro',
      isImpulse: false,
      timestamp: makePastDate(1, 18),
      source: 'bank-statement',
      cardId: 'card_travel',
    },
    {
      id: 'tx_oct_5',
      title: 'Myntra Festive Sneakers (Impulse Drop)',
      amount: 4299,
      category: 'Shopping & Skincare',
      isImpulse: true,
      timestamp: makePastDate(1, 21),
      source: 'order-paste',
      cardId: 'card_shopping',
    },
    {
      id: 'tx_oct_6',
      title: 'Diwali House Party & PVR IMAX',
      amount: 4400,
      category: 'Hangouts',
      isImpulse: false,
      timestamp: makePastDate(1, 24),
      source: 'upi-scan-pay',
      cardId: 'card_hangouts',
    },
    {
      id: 'tx_oct_7',
      title: 'Broadband, Jio, Spotify & Netflix',
      amount: 2450,
      category: 'Subscriptions',
      isImpulse: false,
      timestamp: makePastDate(1, 26),
      source: 'bank-statement',
      cardId: 'card_bills',
    },

    // Two months ago (September 2026)
    {
      id: 'tx_sep_1',
      title: 'DMart & Zepto September Essentials',
      amount: 7400,
      category: 'Essentials',
      isImpulse: false,
      timestamp: makePastDate(2, 6),
      source: 'bank-statement',
      cardId: 'card_essentials',
    },
    {
      id: 'tx_sep_2',
      title: 'Campus Canteen & Zomato Meals',
      amount: 6150,
      category: 'Food & Delivery',
      isImpulse: false,
      timestamp: makePastDate(2, 12),
      source: 'upi-scan-pay',
      cardId: 'card_food',
    },
    {
      id: 'tx_sep_3',
      title: 'Metro Smart Card & Ola Cabs',
      amount: 3920,
      category: 'Auto & Metro',
      isImpulse: false,
      timestamp: makePastDate(2, 15),
      source: 'bank-statement',
      cardId: 'card_travel',
    },
    {
      id: 'tx_sep_4',
      title: 'Nykaa Skincare Restock & Zara Perfume',
      amount: 3850,
      category: 'Shopping & Skincare',
      isImpulse: true,
      timestamp: makePastDate(2, 19),
      source: 'ai-receipt',
      cardId: 'card_shopping',
    },
    {
      id: 'tx_sep_5',
      title: 'Weekend Lonavala Roadtrip Split',
      amount: 5100,
      category: 'Hangouts',
      isImpulse: false,
      timestamp: makePastDate(2, 23),
      source: 'manual',
      cardId: 'card_hangouts',
    },
    {
      id: 'tx_sep_6',
      title: 'Monthly Subscriptions & Mobile Bill',
      amount: 2380,
      category: 'Subscriptions',
      isImpulse: false,
      timestamp: makePastDate(2, 27),
      source: 'bank-statement',
      cardId: 'card_bills',
    },
  ];

  return {
    profile: {
      name: 'Aarav',
      monthlyAllowance: 50000,
      savingsGoal: 10000,
      savingsVault: 24500,
      xp: 480,
      level: 2,
      streakDays: 5,
      hasCompletedOnboarding,
      rolledOverByMonth: {},
    },
    cards,
    merchantMemory: {
      'thirdwave@okhdfcbank': 'card_food',
      'dmrc.metro@okicici': 'card_travel',
      'sharma.kirana@okaxis': 'card_essentials',
    },
    transactions,
    quests: [
      {
        id: 'q_seed_1',
        title: 'Tapri Over Café — Save ~₹900',
        description: 'Swap 3 overpriced cold coffees for ₹20 cutting chai or home brew this week.',
        xpReward: 220,
        targetCategory: 'Chai & Coffee',
        progress: 2,
        target: 3,
        completed: false,
        isAiGenerated: true,
      },
      {
        id: 'q_seed_2',
        title: 'No Midnight Zomato Streak',
        description: 'Avoid ordering food delivery after 10 PM for 3 nights straight.',
        xpReward: 250,
        targetCategory: 'Food & Delivery',
        progress: 3,
        target: 3,
        completed: false,
        isAiGenerated: true,
      },
      {
        id: 'q_seed_3',
        title: '48-Hour Wishlist Rule',
        description: 'Pause before buying non-essential fashion or skincare twice this week.',
        xpReward: 180,
        targetCategory: 'Shopping & Skincare',
        progress: 1,
        target: 2,
        completed: false,
        isAiGenerated: false,
      },
    ],
    aiAnalysis: {
      personaTitle: 'Certified Iced Coffee Investor',
      roastSummary:
        'Your Travel card is running on fumes while Zudio and Nykaa impulse drops quietly ate 60% of your Shopping card before month-end. Your UPI PIN gets more cardio than your gym membership.',
      actionableTip:
        'Trim 1 Zudio/Nykaa drop (₹1,680) and 2 late-night delivery runs (₹1,080) to protect ₹2,760 extra straight into your Savings Vault.',
      customQuests: [
        {
          title: 'Skip Food Delivery for 3 Days — Save ~₹950',
          description: 'Cook or eat mess meals for 3 straight days instead of Zomato/Swiggy.',
          xpReward: 250,
          targetCategory: 'Food & Delivery',
          target: 3,
        },
        {
          title: 'Zero Aesthetic Cart Checkout — Save ~₹1,500',
          description: 'Hold Zudio & Nykaa impulse picks in your wishlist for 48 hours twice.',
          xpReward: 200,
          targetCategory: 'Shopping & Skincare',
          target: 2,
        },
      ],
      generatedAt: hoursAgo(1),
    },
    coolOffItems: [],
  };
}

// Keep alias for backward compatibility with tests
export const createSampleStudentState = createRichMultiMonthDemoState;
