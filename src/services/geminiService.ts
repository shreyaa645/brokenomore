import type {
  AffordabilityCheckResult,
  AiFinancialAnalysis,
  BudgetStats,
  LowBalanceNudgeRequest,
  LowBalanceNudgeResponse,
  MerchantClassificationResult,
  ParsedBankStatement,
  ParsedExpenseDraft,
  SalaryCardBalance,
  Transaction,
  UserProfile,
} from '../types';
import { normalizeAiTransactions } from '../utils/finance';

export class GeminiServiceError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = 'GEMINI_ERROR', status = 500) {
    super(message);
    this.name = 'GeminiServiceError';
    this.code = code;
    this.status = status;
  }
}

// In-memory JWT Bearer token (never persisted in localStorage or sessionStorage)
let inMemoryAuthToken: string | null = null;

export function setInMemoryAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getInMemoryAuthToken(): string | null {
  return inMemoryAuthToken;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (inMemoryAuthToken) {
    headers.Authorization = `Bearer ${inMemoryAuthToken}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
  } catch {
    throw new GeminiServiceError(
      'Network error while reaching BrokeNoMore AI server. Please check your connection and retry.',
      'NETWORK_ERROR',
      0
    );
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON error body
  }

  if (!response.ok) {
    const message =
      typeof data.error === 'string' && data.error.trim()
        ? data.error
        : 'AI request failed. Please try again.';
    const code = typeof data.code === 'string' ? data.code : 'GEMINI_ERROR';
    throw new GeminiServiceError(message, code, response.status);
  }

  return data as T;
}

export async function parseNaturalLanguageExpenses(
  text: string,
  mode: 'quick-drop' | 'order-paste' = 'quick-drop'
): Promise<ParsedExpenseDraft[]> {
  const data = await postJson<{ transactions?: unknown[] }>('/api/ai/parse-expenses', {
    text,
    mode,
  });
  const normalized = normalizeAiTransactions(Array.isArray(data.transactions) ? data.transactions : []);
  if (normalized.length === 0) {
    throw new GeminiServiceError(
      'No valid expenses were detected. Include item names and ₹ amounts and try again.',
      'NO_EXPENSES_FOUND',
      422
    );
  }
  return normalized;
}

export async function scanReceiptImage(
  imageBase64: string,
  mimeType: string
): Promise<ParsedExpenseDraft> {
  const data = await postJson<{ transaction?: ParsedExpenseDraft }>('/api/ai/scan-receipt', {
    imageBase64,
    mimeType,
  });
  if (!data.transaction || !data.transaction.title || !data.transaction.amount) {
    throw new GeminiServiceError(
      'Could not extract a valid transaction from that image.',
      'UNREADABLE_RECEIPT',
      422
    );
  }
  return data.transaction;
}

export async function classifyMerchantWithAi(payload: {
  payeeName: string;
  vpa: string;
  cardNames: string[];
}): Promise<MerchantClassificationResult> {
  const data = await postJson<{ classification?: MerchantClassificationResult }>(
    '/api/ai/classify-merchant',
    payload
  );
  if (!data.classification) {
    throw new GeminiServiceError(
      'Could not classify this merchant right now.',
      'CLASSIFICATION_FAILED',
      500
    );
  }
  return data.classification;
}

export async function parseBankStatementWithAi(payload: {
  contentText?: string;
  fileBase64?: string;
  mimeType?: string;
  cardNames: string[];
}): Promise<ParsedBankStatement> {
  const data = await postJson<{ statement?: ParsedBankStatement }>(
    '/api/ai/parse-statement',
    payload
  );
  if (!data.statement || !Array.isArray(data.statement.transactions)) {
    throw new GeminiServiceError(
      'Could not parse transactions from this statement.',
      'EMPTY_STATEMENT',
      422
    );
  }
  return data.statement;
}

export async function checkAffordabilityWithAi(payload: {
  query: string;
  profile: UserProfile;
  cardBalances: SalaryCardBalance[];
  stats: BudgetStats;
}): Promise<AffordabilityCheckResult> {
  const data = await postJson<{ result?: AffordabilityCheckResult }>(
    '/api/ai/affordability-check',
    payload
  );
  if (!data.result) {
    throw new GeminiServiceError(
      'Could not run affordability check right now.',
      'AFFORDABILITY_FAILED',
      500
    );
  }
  return data.result;
}

export async function analyzeFinancesWithAi(payload: {
  profile: UserProfile;
  transactions: Transaction[];
  stats: BudgetStats;
}): Promise<AiFinancialAnalysis> {
  const data = await postJson<{ analysis?: AiFinancialAnalysis }>('/api/ai/analyze-finances', payload);
  if (!data.analysis) {
    throw new GeminiServiceError(
      'AI analysis response was empty. Please try refreshing.',
      'EMPTY_ANALYSIS',
      500
    );
  }
  return data.analysis;
}

export async function generateLowBalanceNudgeWithAi(
  payload: LowBalanceNudgeRequest
): Promise<LowBalanceNudgeResponse> {
  const data = await postJson<{ nudge?: LowBalanceNudgeResponse }>(
    '/api/ai/low-balance-nudge',
    payload
  );
  if (!data.nudge || !data.nudge.title || !data.nudge.message) {
    throw new GeminiServiceError(
      'Could not generate a low-balance nudge right now.',
      'EMPTY_NUDGE',
      500
    );
  }
  return data.nudge;
}

