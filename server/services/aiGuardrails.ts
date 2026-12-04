import crypto from 'crypto';
import { ALLOWED_EXPENSE_CATEGORIES, type ExpenseCategoryEnum } from '../db/models.ts';
import { normalizeMerchantKey } from '../middleware/auth.ts';

export class SchemaValidationError extends Error {
  code = 'SCHEMA_VALIDATION_FAILED';
  constructor(message: string) {
    super(message);
    this.name = 'SchemaValidationError';
  }
}

const CATEGORY_SET = new Set<string>(ALLOWED_EXPENSE_CATEGORIES);

export function coerceValidCategory(raw: unknown): ExpenseCategoryEnum | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (CATEGORY_SET.has(trimmed)) return trimmed as ExpenseCategoryEnum;
  const lower = trimmed.toLowerCase();
  if (lower.includes('coffee') || lower.includes('chai') || lower.includes('cafe')) return 'Chai & Coffee';
  if (lower.includes('food') || lower.includes('dining') || lower.includes('delivery')) return 'Food & Delivery';
  if (lower.includes('auto') || lower.includes('metro') || lower.includes('travel') || lower.includes('transport')) {
    return 'Auto & Metro';
  }
  if (lower.includes('shop') || lower.includes('skin') || lower.includes('fashion')) {
    return 'Shopping & Skincare';
  }
  if (lower.includes('hangout') || lower.includes('fun') || lower.includes('movie') || lower.includes('entertain')) {
    return 'Hangouts';
  }
  if (lower.includes('sub') || lower.includes('ott') || lower.includes('netflix') || lower.includes('spotify')) {
    return 'Subscriptions';
  }
  if (lower.includes('essential') || lower.includes('grocer') || lower.includes('bill') || lower.includes('health')) {
    return 'Essentials';
  }
  return null;
}

export function isNonEmptyString(val: unknown): val is string {
  return typeof val === 'string' && val.trim().length > 0;
}

export function isPositiveFiniteNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

export function safeJsonParse(rawText: string | undefined | null): unknown {
  if (!rawText || typeof rawText !== 'string') {
    throw new SchemaValidationError('Empty response from Gemini model.');
  }
  const stripped = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(stripped);
  } catch {
    throw new SchemaValidationError('Malformed JSON returned by Gemini model.');
  }
}

export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Validates and sanitizes an ISO YYYY-MM-DD date string.
 * Rejects impossible calendar dates (e.g. 2026-02-31) or out-of-range years.
 */
export function sanitizeIsoDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  // Accept YYYY-MM-DD or DD-MM-YYYY / DD/MM/YYYY
  let y = 0;
  let m = 0;
  let d = 0;

  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const dmyMatch = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);

  if (isoMatch) {
    y = Number(isoMatch[1]);
    m = Number(isoMatch[2]);
    d = Number(isoMatch[3]);
  } else if (dmyMatch) {
    d = Number(dmyMatch[1]);
    m = Number(dmyMatch[2]);
    const rawYear = Number(dmyMatch[3]);
    y = rawYear < 100 ? 2000 + rawYear : rawYear;
  } else {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    y = parsed.getUTCFullYear();
    m = parsed.getUTCMonth() + 1;
    d = parsed.getUTCDate();
  }

  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() + 1 !== m || check.getUTCDate() !== d) {
    return null;
  }
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function buildTransactionDedupeHash(dateIso: string, merchant: string, amount: number): string {
  const key = `${dateIso}|${normalizeMerchantKey(merchant)}|${Math.round(amount)}`;
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 24);
}

export interface ValidatedExpenseItem {
  title: string;
  amount: number;
  category: ExpenseCategoryEnum;
  isImpulse: boolean;
}

export function validateParsedExpensesResponse(rawJson: unknown): ValidatedExpenseItem[] {
  if (!rawJson || typeof rawJson !== 'object') {
    throw new SchemaValidationError('Expected JSON object with transactions array.');
  }
  const list = (rawJson as { transactions?: unknown }).transactions;
  if (!Array.isArray(list)) {
    throw new SchemaValidationError('Missing required "transactions" array.');
  }

  const seen = new Set<string>();
  const valid: ValidatedExpenseItem[] = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = isNonEmptyString(obj.title) ? obj.title.trim().slice(0, 80) : '';
    const amountNum = Number(obj.amount);
    const category = coerceValidCategory(obj.category);
    if (!title || !isPositiveFiniteNumber(amountNum) || amountNum > 50_000_000 || !category) {
      continue;
    }
    const rounded = Math.round(amountNum);
    const dedupeKey = `${normalizeMerchantKey(title)}|${rounded}|${category}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    valid.push({
      title,
      amount: rounded,
      category,
      isImpulse: Boolean(obj.isImpulse),
    });
  }

  if (valid.length === 0) {
    throw new SchemaValidationError('No schema-valid expense items were extracted.');
  }
  return valid;
}

export function validateReceiptResponse(rawJson: unknown): ValidatedExpenseItem {
  if (!rawJson || typeof rawJson !== 'object') {
    throw new SchemaValidationError('Expected receipt JSON object.');
  }
  const obj = rawJson as Record<string, unknown>;
  if (!isNonEmptyString(obj.title)) {
    throw new SchemaValidationError('Receipt missing required non-empty "title".');
  }
  const amountNum = Number(obj.amount);
  if (!isPositiveFiniteNumber(amountNum) || amountNum > 50_000_000) {
    throw new SchemaValidationError('Receipt missing valid positive numeric "amount".');
  }
  const category = coerceValidCategory(obj.category);
  if (!category) {
    throw new SchemaValidationError('Receipt missing valid "category".');
  }
  return {
    title: obj.title.trim().slice(0, 80),
    amount: Math.round(amountNum),
    category,
    isImpulse: Boolean(obj.isImpulse),
  };
}

export interface ValidatedMerchantClassification {
  category: ExpenseCategoryEnum;
  suggestedCardName: string;
  isImpulse: boolean;
  reason: string;
}

export function validateMerchantClassificationResponse(
  rawJson: unknown,
  fallbackCardName: string
): ValidatedMerchantClassification {
  if (!rawJson || typeof rawJson !== 'object') {
    throw new SchemaValidationError('Expected classification JSON object.');
  }
  const obj = rawJson as Record<string, unknown>;
  const category = coerceValidCategory(obj.category);
  if (!category) {
    throw new SchemaValidationError('Missing valid "category".');
  }
  if (!isNonEmptyString(obj.reason)) {
    throw new SchemaValidationError('Missing required non-empty "reason".');
  }
  const suggestedCardName = isNonEmptyString(obj.suggestedCardName)
    ? obj.suggestedCardName.trim().slice(0, 48)
    : fallbackCardName;

  return {
    category,
    suggestedCardName,
    isImpulse: Boolean(obj.isImpulse),
    reason: obj.reason.trim().slice(0, 140),
  };
}

export interface ValidatedStatementTx {
  date: string;
  merchant: string;
  rawNarration: string;
  amount: number;
  category: ExpenseCategoryEnum;
  suggestedCardName: string;
  isImpulse: boolean;
  dedupeHash: string;
}

export interface ValidatedSubscriptionLeak {
  merchant: string;
  monthlyAmount: number;
  yearlyAmount: number;
  category: ExpenseCategoryEnum;
  note: string;
}

export interface StatementValidationAudit {
  cleanedCount: number;
  rejectedCount: number;
  duplicateCount: number;
  sanitizedDateCount: number;
}

export interface ValidatedStatementResult {
  transactions: ValidatedStatementTx[];
  subscriptions: ValidatedSubscriptionLeak[];
  validationAudit: StatementValidationAudit;
}

export function sanitizeAndDedupeStatementTransactions(
  rawTransactions: unknown[],
  rawSubscriptions: unknown[],
  fallbackCardName: string,
  existingHashes: Set<string> = new Set()
): ValidatedStatementResult {
  const seenHashes = new Set<string>(existingHashes);
  const cleaned: ValidatedStatementTx[] = [];
  let rejectedCount = 0;
  let duplicateCount = 0;
  let sanitizedDateCount = 0;

  for (const row of rawTransactions) {
    if (!row || typeof row !== 'object') {
      rejectedCount += 1;
      continue;
    }
    const obj = row as Record<string, unknown>;
    const merchant = isNonEmptyString(obj.merchant) ? obj.merchant.trim().slice(0, 64) : '';
    const amountNum = Number(obj.amount);
    const isoDate = sanitizeIsoDate(obj.date);

    // Guardrail: reject missing/invalid dates, invalid amounts, or empty merchants
    if (!merchant || !isPositiveFiniteNumber(amountNum) || amountNum > 50_000_000 || !isoDate) {
      rejectedCount += 1;
      continue;
    }

    if (typeof obj.date === 'string' && obj.date.trim() !== isoDate) {
      sanitizedDateCount += 1;
    }

    const roundedAmount = Math.round(amountNum);
    const dedupeHash = buildTransactionDedupeHash(isoDate, merchant, roundedAmount);
    if (seenHashes.has(dedupeHash)) {
      duplicateCount += 1;
      continue;
    }
    seenHashes.add(dedupeHash);

    const category = coerceValidCategory(obj.category) ?? 'Essentials';
    cleaned.push({
      date: isoDate,
      merchant,
      rawNarration: isNonEmptyString(obj.rawNarration)
        ? obj.rawNarration.trim().slice(0, 140)
        : merchant,
      amount: roundedAmount,
      category,
      suggestedCardName: isNonEmptyString(obj.suggestedCardName)
        ? obj.suggestedCardName.trim().slice(0, 48)
        : fallbackCardName,
      isImpulse: Boolean(obj.isImpulse),
      dedupeHash,
    });
  }

  const subscriptions: ValidatedSubscriptionLeak[] = [];
  const seenSubs = new Set<string>();
  for (const item of rawSubscriptions) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const merchant = isNonEmptyString(obj.merchant) ? obj.merchant.trim().slice(0, 60) : '';
    const monthlyAmount = Number(obj.monthlyAmount);
    if (!merchant || !isPositiveFiniteNumber(monthlyAmount)) continue;
    const key = normalizeMerchantKey(merchant);
    if (seenSubs.has(key)) continue;
    seenSubs.add(key);

    const roundedMonthly = Math.round(monthlyAmount);
    const yearlyRaw = Number(obj.yearlyAmount);
    const yearlyAmount = isPositiveFiniteNumber(yearlyRaw)
      ? Math.round(yearlyRaw)
      : roundedMonthly * 12;

    subscriptions.push({
      merchant,
      monthlyAmount: roundedMonthly,
      yearlyAmount,
      category: coerceValidCategory(obj.category) ?? 'Subscriptions',
      note: isNonEmptyString(obj.note)
        ? obj.note.trim().slice(0, 140)
        : 'Recurring auto-debit detected in statement',
    });
  }

  return {
    transactions: cleaned,
    subscriptions,
    validationAudit: {
      cleanedCount: cleaned.length,
      rejectedCount,
      duplicateCount,
      sanitizedDateCount,
    },
  };
}

export function validateStatementResponse(
  rawJson: unknown,
  fallbackCardName: string,
  existingHashes: Set<string> = new Set()
): ValidatedStatementResult {
  if (!rawJson || typeof rawJson !== 'object') {
    throw new SchemaValidationError('Expected statement JSON object.');
  }
  const obj = rawJson as { transactions?: unknown; subscriptions?: unknown };
  if (!Array.isArray(obj.transactions)) {
    throw new SchemaValidationError('Statement response missing "transactions" array.');
  }
  const result = sanitizeAndDedupeStatementTransactions(
    obj.transactions,
    Array.isArray(obj.subscriptions) ? obj.subscriptions : [],
    fallbackCardName,
    existingHashes
  );
  if (
    result.transactions.length === 0 &&
    obj.transactions.length > 0 &&
    result.validationAudit.duplicateCount === 0
  ) {
    throw new SchemaValidationError('All parsed statement rows failed data-cleaning validation.');
  }
  return result;
}

export interface ValidatedAffordabilityResult {
  verdict: 'Yes' | 'Tight' | 'No';
  headline: string;
  explanation: string;
  recommendedCardName: string;
  impactSummary: string;
}

export function validateAffordabilityResponse(
  rawJson: unknown,
  fallbackCardName: string
): ValidatedAffordabilityResult {
  if (!rawJson || typeof rawJson !== 'object') {
    throw new SchemaValidationError('Expected affordability JSON object.');
  }
  const obj = rawJson as Record<string, unknown>;
  const verdict =
    obj.verdict === 'Yes' || obj.verdict === 'Tight' || obj.verdict === 'No' ? obj.verdict : null;
  if (!verdict) {
    throw new SchemaValidationError('Invalid or missing "verdict" enum.');
  }
  if (!isNonEmptyString(obj.headline) || !isNonEmptyString(obj.explanation) || !isNonEmptyString(obj.impactSummary)) {
    throw new SchemaValidationError('Missing required non-empty strings in affordability response.');
  }
  return {
    verdict,
    headline: obj.headline.trim().slice(0, 80),
    explanation: obj.explanation.trim().slice(0, 260),
    recommendedCardName: isNonEmptyString(obj.recommendedCardName)
      ? obj.recommendedCardName.trim().slice(0, 48)
      : fallbackCardName,
    impactSummary: obj.impactSummary.trim().slice(0, 140),
  };
}

export interface ValidatedAnalysisResult {
  personaTitle: string;
  roastSummary: string;
  actionableTip: string;
  customQuests: Array<{
    title: string;
    description: string;
    xpReward: number;
    targetCategory: ExpenseCategoryEnum;
    target: number;
  }>;
  generatedAt: string;
}

export function validateAnalysisResponse(rawJson: unknown): ValidatedAnalysisResult {
  if (!rawJson || typeof rawJson !== 'object') {
    throw new SchemaValidationError('Expected analysis JSON object.');
  }
  const obj = rawJson as Record<string, unknown>;
  if (
    !isNonEmptyString(obj.personaTitle) ||
    !isNonEmptyString(obj.roastSummary) ||
    !isNonEmptyString(obj.actionableTip)
  ) {
    throw new SchemaValidationError('Missing required non-empty analysis fields.');
  }
  if (!Array.isArray(obj.customQuests) || obj.customQuests.length === 0) {
    throw new SchemaValidationError('Missing required "customQuests" array.');
  }

  const customQuests = obj.customQuests
    .slice(0, 3)
    .map((q) => {
      if (!q || typeof q !== 'object') return null;
      const item = q as Record<string, unknown>;
      const title = isNonEmptyString(item.title) ? item.title.trim().slice(0, 64) : '';
      const description = isNonEmptyString(item.description) ? item.description.trim().slice(0, 160) : '';
      const targetCategory = coerceValidCategory(item.targetCategory) ?? 'Food & Delivery';
      const xpRaw = Number(item.xpReward);
      const targetRaw = Number(item.target);
      if (!title || !description || !Number.isFinite(xpRaw) || !Number.isFinite(targetRaw)) {
        return null;
      }
      return {
        title,
        description,
        xpReward: Math.min(400, Math.max(100, Math.round(xpRaw))),
        targetCategory,
        target: Math.min(14, Math.max(1, Math.round(targetRaw))),
      };
    })
    .filter((q): q is NonNullable<typeof q> => q !== null);

  if (customQuests.length === 0) {
    throw new SchemaValidationError('No valid customQuests found in analysis response.');
  }

  return {
    personaTitle: obj.personaTitle.trim().slice(0, 48),
    roastSummary: obj.roastSummary.trim().slice(0, 280),
    actionableTip: obj.actionableTip.trim().slice(0, 180),
    customQuests,
    generatedAt: new Date().toISOString(),
  };
}

export interface ValidatedLowBalanceNudge {
  title: string;
  message: string;
  emoji: string;
  vibeTag: string;
}

export function validateLowBalanceNudgeResponse(rawJson: unknown): ValidatedLowBalanceNudge {
  if (!rawJson || typeof rawJson !== 'object') {
    throw new SchemaValidationError('Expected nudge JSON object.');
  }
  const obj = rawJson as Record<string, unknown>;
  if (!isNonEmptyString(obj.title) || !isNonEmptyString(obj.message)) {
    throw new SchemaValidationError('Low-balance nudge missing required title or message.');
  }
  return {
    title: obj.title.trim().slice(0, 32),
    message: obj.message.trim().slice(0, 115),
    emoji: isNonEmptyString(obj.emoji) ? obj.emoji.trim().slice(0, 4) : '😭',
    vibeTag: isNonEmptyString(obj.vibeTag) ? obj.vibeTag.trim().slice(0, 24) : 'Bestie Alert',
  };
}
