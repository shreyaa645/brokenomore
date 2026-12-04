import type { ExpenseCategoryEnum } from '../db/models.ts';
import {
  sanitizeAndDedupeStatementTransactions,
  type ValidatedAffordabilityResult,
  type ValidatedAnalysisResult,
  type ValidatedExpenseItem,
  type ValidatedLowBalanceNudge,
  type ValidatedMerchantClassification,
  type ValidatedStatementResult,
} from './aiGuardrails.ts';
import {
  computeCashFlowProjection,
  extractHypotheticalAmount,
  type CashFlowProjection,
} from './analyticsEngine.ts';
import type { RagContextBundle } from './ragContext.ts';

function inferCategoryFromText(text: string): { category: ExpenseCategoryEnum; isImpulse: boolean } {
  const lower = text.toLowerCase();
  if (/(chai|coffee|starbucks|third wave|blue tokai|cafe|latte|cappuccino|tea|tapri)/.test(lower)) {
    return { category: 'Chai & Coffee', isImpulse: true };
  }
  if (/(swiggy|zomato|biryani|pizza|burger|momos|dinner|lunch|breakfast|restaurant|kfc|mcdonald|domino|food|cafe|thali|dosa)/.test(lower)) {
    return { category: 'Food & Delivery', isImpulse: /(late night|midnight|craving|pizza|burger|dessert|ice cream|biryani|swiggy|zomato)/.test(lower) };
  }
  if (/(uber|ola|rapido|auto|metro|cab|petrol|fuel|train|flight|bus|commute|rickshaw|irctc)/.test(lower)) {
    return { category: 'Auto & Metro', isImpulse: false };
  }
  if (/(myntra|zara|nykaa|amazon|flipkart|ajio|meesho|sneaker|shoe|shirt|dress|skincare|serum|perfume|clothes|mall)/.test(lower)) {
    return { category: 'Shopping & Skincare', isImpulse: true };
  }
  if (/(netflix|spotify|icloud|youtube|prime|hotstar|chatgpt|apple|google one|subscription|autopay|si\/|plan|ott)/.test(lower)) {
    return { category: 'Subscriptions', isImpulse: false };
  }
  if (/(movie|pvr|inox|bookmyshow|concert|club|pub|bar|bowling|hangout|party|weekend|drinks)/.test(lower)) {
    return { category: 'Hangouts', isImpulse: true };
  }
  return { category: 'Essentials', isImpulse: false };
}

function matchEnvelopeName(category: ExpenseCategoryEnum, cardNames: string[]): string {
  if (cardNames.length === 0) return 'Essentials';
  const matchMap: Record<ExpenseCategoryEnum, string[]> = {
    'Food & Delivery': ['food', 'dining'],
    'Chai & Coffee': ['food', 'dining', 'chai'],
    'Auto & Metro': ['travel', 'commute', 'auto'],
    'Shopping & Skincare': ['shop', 'skincare'],
    Hangouts: ['hangout', 'fun'],
    Subscriptions: ['grocer', 'essential', 'bill', 'sub'],
    Essentials: ['grocer', 'essential', 'bill'],
  };
  const hints = matchMap[category] ?? [];
  const hit = cardNames.find((name) => hints.some((h) => name.toLowerCase().includes(h)));
  return hit ?? cardNames[0];
}

/**
 * Deterministic regex parser for Hinglish / English / SMS / order-paste expense strings.
 */
export function fallbackParseExpenses(text: string): ValidatedExpenseItem[] {
  const cleaned = text.replace(/\r/g, '\n').trim();
  const segments = cleaned
    .split(/\n|(?:\s+and\s+)|(?:,\s+(?=[a-zA-Z₹]))|(?:;\s*)/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const items: ValidatedExpenseItem[] = [];
  const amountRegex = /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)\s*(?:rs\.?|inr|rupees|\/-)?/i;

  for (const seg of segments) {
    // Prefer currency-prefixed number first; else any standalone positive number
    const currencyMatch = seg.match(/(?:₹|rs\.?|inr)\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?)/i);
    const plainMatch = seg.match(/\b(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?)\b/);
    const match = currencyMatch ?? plainMatch;
    if (!match) continue;

    const amount = Math.round(Number(match[1].replace(/,/g, '')));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 50_000_000) continue;

    let title = seg
      .replace(match[0], ' ')
      .replace(/\b(spent|paid|debited|rs|inr|for|on|at|to|via|upi|from|a\/c|acct|account|order|total|amount|rupees|ke|ka|ki|pe|par|mein)\b/gi, ' ')
      .replace(/[₹.,:;\-\(\)\[\]\/]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!title || title.length < 2) {
      const fallbackHit = amountRegex.exec(seg);
      title = fallbackHit ? 'UPI Expense' : 'Quick Expense';
    } else {
      title = title
        .split(' ')
        .slice(0, 5)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    }

    const { category, isImpulse } = inferCategoryFromText(`${seg} ${title}`);
    items.push({
      title: title.slice(0, 64),
      amount,
      category,
      isImpulse,
    });
  }

  return items;
}

export function fallbackClassifyMerchant(
  payeeName: string,
  vpa: string,
  cardNames: string[]
): ValidatedMerchantClassification {
  const combined = `${payeeName} ${vpa}`.trim();
  const { category, isImpulse } = inferCategoryFromText(combined);
  const suggestedCardName = matchEnvelopeName(category, cardNames);
  return {
    category,
    suggestedCardName,
    isImpulse,
    reason: `Rule-based merchant match for "${payeeName || vpa}" routed to ${suggestedCardName}.`,
  };
}

/**
 * Deterministic CSV/text bank statement parser with date/amount sanitization,
 * deduplication, and recurring subscription leak detection.
 */
export function fallbackParseStatement(
  contentText: string,
  cardNames: string[]
): ValidatedStatementResult {
  const lines = contentText
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const rawRows: Array<Record<string, unknown>> = [];
  const subCounter = new Map<string, { merchant: string; amount: number; count: number; category: ExpenseCategoryEnum }>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i === 0 && /date/i.test(line) && /(narration|desc|debit|amount)/i.test(line)) {
      continue; // skip CSV header
    }

    // Parse CSV columns (handling basic quoted commas)
    const cols = line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.replace(/^"|"$/g, '').trim());
    const dateCol = cols[0] ?? '';
    const narration = cols[1] ?? line;
    const lowerNarration = narration.toLowerCase();

    // Skip obvious credits/salary/refunds
    if (/(salary|credit|refund|cashback|interest cr|neft cr)/i.test(lowerNarration)) {
      continue;
    }

    // HDFC/ICICI style: Date, Narration, Debit, Credit (if Debit col is empty/0, skip)
    let amount = 0;
    if (cols.length >= 3) {
      const debitVal = Number((cols[2] ?? '').replace(/[₹,\s]/g, ''));
      if (Number.isFinite(debitVal) && debitVal > 0) {
        amount = debitVal;
      }
    } else {
      const amtMatch = line.match(/(?:₹|rs\.?|inr)?\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/i);
      if (amtMatch) amount = Number(amtMatch[1].replace(/,/g, ''));
    }

    if (!Number.isFinite(amount) || amount <= 0) continue;

    // Extract readable merchant from UPI narration (e.g. "UPI/ZOMATO/9921@okaxis/Dinner")
    const upiParts = narration.split(/[\/\-|]/).map((p) => p.trim()).filter(Boolean);
    let merchant = narration;
    if (upiParts.length >= 2 && /^(upi|pos|si|ach|ecs|imps|neft)$/i.test(upiParts[0])) {
      merchant = upiParts[1];
    }
    merchant = merchant
      .replace(/\b(pvt|ltd|india|online|payments|autopay)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 48) || 'Bank Debit';

    const { category, isImpulse } = inferCategoryFromText(`${narration} ${merchant}`);
    const suggestedCardName = matchEnvelopeName(category, cardNames);

    rawRows.push({
      date: dateCol,
      merchant,
      rawNarration: narration.slice(0, 140),
      amount: Math.round(amount),
      category,
      suggestedCardName,
      isImpulse,
    });

    if (category === 'Subscriptions' || /(si\/|autopay|netflix|spotify|icloud|prime|youtube|hotstar)/i.test(narration)) {
      const key = merchant.toLowerCase();
      const prev = subCounter.get(key);
      if (prev) prev.count += 1;
      else subCounter.set(key, { merchant, amount: Math.round(amount), count: 1, category });
    }
  }

  const rawSubs = Array.from(subCounter.values()).map((s) => ({
    merchant: s.merchant,
    monthlyAmount: s.amount,
    yearlyAmount: s.amount * 12,
    category: s.category,
    note: s.count > 1 ? `Recurring auto-debit (${s.count}× found)` : 'Auto-debit subscription detected',
  }));

  return sanitizeAndDedupeStatementTransactions(rawRows, rawSubs, cardNames[0] ?? 'Essentials');
}

/**
 * Deterministic mathematical What-If Affordability verdict + full cash-flow projection.
 */
export function fallbackAffordabilityCheck(
  query: string,
  rag: RagContextBundle
): ValidatedAffordabilityResult & { cashFlowProjection: CashFlowProjection } {
  const purchaseAmount = extractHypotheticalAmount(query);
  const now = new Date();
  const elapsedDays = Math.max(1, now.getDate());

  const projection = computeCashFlowProjection({
    purchaseAmount,
    totalMonthSpent: rag.metrics.totalMonthSpent,
    spendableBudget: rag.metrics.spendableBudget,
    remainingDaysUntilPayday: rag.metrics.remainingDaysUntilPayday,
    elapsedDaysInCycle: elapsedDays,
    envelopes: rag.envelopes,
    query,
  });

  const verdict: 'Yes' | 'Tight' | 'No' =
    projection.riskLevel === 'deficit'
      ? 'No'
      : projection.riskLevel === 'tight'
        ? 'Tight'
        : 'Yes';

  const fmt = (n: number) => `₹${Math.abs(Math.round(n)).toLocaleString('en-IN')}`;
  const signedFmt = (n: number) => (n < 0 ? `-${fmt(n)}` : fmt(n));

  const headline =
    verdict === 'Yes'
      ? 'Fits your cash-flow runway'
      : verdict === 'Tight'
        ? 'Doable, but tightens payday buffer'
        : 'Pushes your envelope into deficit';

  const explanation =
    purchaseAmount > 0
      ? `At your ₹${projection.dailyBurnRate.toLocaleString('en-IN')}/day burn rate with ${projection.remainingDaysUntilPayday} days to payday, spending ${fmt(purchaseAmount)} shifts your ${projection.targetEnvelopeName} end-of-cycle forecast from ${signedFmt(projection.projectedEndBalanceBefore)} to ${signedFmt(projection.projectedEndBalanceAfter)}.`
      : `You currently have ${fmt(projection.currentEnvelopeBalance)} left in ${projection.targetEnvelopeName} with ${projection.remainingDaysUntilPayday} days left until payday (safe daily spend ${fmt(projection.safeDailySpendBefore)}/day).`;

  const impactSummary = `Safe/day: ${fmt(projection.safeDailySpendBefore)} → ${fmt(projection.safeDailySpendAfter)} · Projected EOM: ${signedFmt(projection.projectedEndBalanceAfter)}`;

  return {
    verdict,
    headline,
    explanation,
    recommendedCardName: projection.targetEnvelopeName,
    impactSummary,
    cashFlowProjection: projection,
  };
}

export function fallbackAnalyzeFinances(rag: RagContextBundle): ValidatedAnalysisResult {
  const totals = new Map<ExpenseCategoryEnum, number>();
  let impulseSpent = 0;
  for (const tx of rag.recentTransactions) {
    const cat = (tx.category as ExpenseCategoryEnum) || 'Essentials';
    totals.set(cat, (totals.get(cat) ?? 0) + tx.amount);
    if (tx.isImpulse) impulseSpent += tx.amount;
  }

  let topCategory: ExpenseCategoryEnum = 'Food & Delivery';
  let topAmount = 0;
  for (const [cat, amt] of totals.entries()) {
    if (amt > topAmount) {
      topAmount = amt;
      topCategory = cat;
    }
  }

  const impulsePct =
    rag.metrics.totalMonthSpent > 0
      ? Math.round((impulseSpent / rag.metrics.totalMonthSpent) * 100)
      : 0;

  const personaTitle =
    impulsePct >= 40
      ? 'Midnight UPI Impulse Royalty'
      : topCategory === 'Food & Delivery'
        ? 'Swiggy Cart Philosopher'
        : topCategory === 'Chai & Coffee'
          ? 'Artisanal Caffeine Patron'
          : 'Milanese Budget Tactician';

  return {
    personaTitle,
    roastSummary: `${rag.user.name}, ${topCategory} alone soaked up ₹${topAmount.toLocaleString('en-IN')} with ${impulsePct}% impulse energy. Your savings vault is begging for one calm week before payday.`,
    actionableTip: `Cap daily spending at ₹${rag.metrics.safeToSpendDaily.toLocaleString('en-IN')}/day for the next ${Math.min(7, rag.metrics.remainingDaysUntilPayday)} days and freeze unplanned ${topCategory} taps.`,
    customQuests: [
      {
        title: `4-Day ${topCategory} Cooldown`,
        description: `Skip unplanned ${topCategory} orders for 4 days to protect your envelope buffer.`,
        xpReward: 250,
        targetCategory: topCategory,
        target: 4,
      },
      {
        title: 'Zero-Impulse Weekday Run',
        description: `Stay under ₹${rag.metrics.safeToSpendDaily.toLocaleString('en-IN')}/day across 3 weekdays.`,
        xpReward: 200,
        targetCategory: 'Essentials',
        target: 3,
      },
    ],
    generatedAt: new Date().toISOString(),
  };
}

export function fallbackLowBalanceNudge(
  params: {
    categoryName: string;
    remainingBalance: number;
    allocatedBudget: number;
    percentLeft: number;
    userName?: string;
    recentCategoryTransactions?: Array<{ title: string; amount: number }>;
  },
  rag?: RagContextBundle
): ValidatedLowBalanceNudge {
  const recent =
    params.recentCategoryTransactions && params.recentCategoryTransactions.length > 0
      ? params.recentCategoryTransactions
      : rag?.categoryTransactions ?? [];

  const historyText = recent.map((t) => t.title.toLowerCase()).join(' ');
  const rem = Math.max(0, Math.round(params.remainingBalance));
  const remText = `₹${rem.toLocaleString('en-IN')}`;
  const namePrefix = params.userName ? `${params.userName}, ` : '';

  if (/(coffee|starbucks|third wave|blue tokai|chai|cafe)/.test(historyText)) {
    return {
      title: 'Step away from the latte ☕',
      message: `${namePrefix}sleep is free and ${params.categoryName} only has ${remText} left. Home chai era starts now 😭`,
      emoji: '☕',
      vibeTag: 'Caffeine Tax',
    };
  }
  if (/(swiggy|zomato|biryani|pizza|burger|momos)/.test(historyText)) {
    return {
      title: 'Delete Zomato rn bestie 🍜',
      message: `${namePrefix}${params.categoryName} is down to ${remText} (${params.percentLeft}%). Time to channel home-cooked Maggi energy 💀`,
      emoji: '🍜',
      vibeTag: 'Delivery Freeze',
    };
  }
  if (/(uber|ola|rapido|auto|cab)/.test(historyText)) {
    return {
      title: 'Metro era unlocked 🚇',
      message: `${params.categoryName} has just ${remText} left. Ditch surge-priced cabs until payday bestie 🫡`,
      emoji: '🚇',
      vibeTag: 'Surge Alert',
    };
  }
  if (/(myntra|zara|nykaa|amazon|flipkart|ajio)/.test(historyText)) {
    return {
      title: 'Close the shopping cart 🛍️',
      message: `Only ${remText} left in ${params.categoryName}! Wishlist it for 24h before your savings goal cries 😭`,
      emoji: '🛍️',
      vibeTag: 'Cart Lock',
    };
  }

  return {
    title: `${params.categoryName.slice(0, 18)} is low 🚨`,
    message: `${namePrefix}only ${remText} (${params.percentLeft}%) left in ${params.categoryName}. Protect your payday streak bestie ✨`,
    emoji: '🚨',
    vibeTag: 'Low Envelope',
  };
}
