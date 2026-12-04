export const EXPENSE_CATEGORIES = [
  'Food & Delivery',
  'Chai & Coffee',
  'Auto & Metro',
  'Shopping & Skincare',
  'Hangouts',
  'Subscriptions',
  'Essentials',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export type TransactionSource =
  | 'manual'
  | 'ai-text'
  | 'ai-receipt'
  | 'upi-scan-pay'
  | 'order-paste'
  | 'bank-statement';

export type TabId = 'dashboard' | 'summary' | 'ai-drop' | 'quests' | 'roast';

export type CardIconKey =
  | 'groceries'
  | 'food'
  | 'travel'
  | 'shopping'
  | 'hangouts'
  | 'bills'
  | 'wallet';

export interface SalaryCard {
  id: string;
  name: string;
  icon: CardIconKey;
  allocatedAmount: number;
  categories: ExpenseCategory[];
}

export interface SalaryCardBalance {
  card: SalaryCard;
  spent: number;
  swept?: number;
  remaining: number;
  percentUsed: number;
  status: 'safe' | 'warning' | 'danger';
}

export interface UserProfile {
  name: string;
  monthlyAllowance: number;
  savingsGoal: number;
  savingsVault: number;
  xp: number;
  level: number;
  streakDays: number;
  hasCompletedOnboarding: boolean;
  rolledOverByMonth?: Record<string, Record<string, number>>;
}

export interface Transaction {
  id: string;
  title: string;
  amount: number;
  category: ExpenseCategory;
  isImpulse: boolean;
  timestamp: string;
  source: TransactionSource;
  cardId?: string;
  vpa?: string;
  splitOwed?: number;
  splitSettled?: boolean;
}

export interface CoolOffItem {
  id: string;
  title: string;
  amount: number;
  verdict: 'Yes' | 'Tight' | 'No';
  recommendedCardName: string;
  createdAt: string;
  expiresAt: string;
}

export interface BurnRatePoint {
  day: number;
  ideal: number;
  actual: number | null;
}

export interface BurnRatePacing {
  daysInMonth: number;
  currentDay: number;
  idealSoFar: number;
  actualSoFar: number;
  delta: number;
  status: 'On Track' | 'Ahead of Pace';
  points: BurnRatePoint[];
}

export interface Quest {
  id: string;
  title: string;
  description: string;
  xpReward: number;
  targetCategory: ExpenseCategory;
  progress: number;
  target: number;
  completed: boolean;
  isAiGenerated: boolean;
}

export interface CustomQuestSuggestion {
  title: string;
  description: string;
  xpReward: number;
  targetCategory: ExpenseCategory;
  target: number;
}

export interface AiFinancialAnalysis {
  personaTitle: string;
  roastSummary: string;
  actionableTip: string;
  customQuests: CustomQuestSuggestion[];
  generatedAt: string;
}

export interface ParsedExpenseDraft {
  title: string;
  amount: number;
  category: ExpenseCategory;
  isImpulse: boolean;
  cardId?: string;
  vpa?: string;
  timestamp?: string;
  splitOwed?: number;
}

export interface AppState {
  profile: UserProfile;
  cards: SalaryCard[];
  merchantMemory: Record<string, string>;
  transactions: Transaction[];
  quests: Quest[];
  aiAnalysis: AiFinancialAnalysis | null;
  coolOffItems: CoolOffItem[];
}

export type BudgetStatusMode = 'Chill Mode' | 'Watch Out' | 'Ramen Mode';

export interface BudgetStats {
  totalSpent: number;
  spendableBudget: number;
  remainingBudget: number;
  remainingSalary: number;
  remainingDaysInMonth: number;
  safeToSpendDaily: number;
  budgetUsedPercent: number;
  statusMode: BudgetStatusMode;
  impulseSpent: number;
  impulseCount: number;
  impulseRatioPercent: number;
  topCategory: ExpenseCategory | null;
  topCategoryAmount: number;
  categoryTotals: Record<ExpenseCategory, number>;
}

export interface LevelInfo {
  level: number;
  title: string;
  currentXp: number;
  minXp: number;
  nextLevelXp: number | null;
  nextLevelTitle: string | null;
  progressPercent: number;
}

export interface ParsedUpiQr {
  raw: string;
  vpa: string;
  payeeName: string;
  mcc?: string;
  amount?: number;
  note?: string;
}

export interface MerchantClassificationResult {
  category: ExpenseCategory;
  suggestedCardName: string;
  isImpulse: boolean;
  reason: string;
}

export interface StatementTransactionDraft {
  id: string;
  date: string;
  merchant: string;
  rawNarration: string;
  amount: number;
  category: ExpenseCategory;
  cardId: string;
  isImpulse: boolean;
  selected: boolean;
}

export interface SubscriptionLeak {
  merchant: string;
  monthlyAmount: number;
  yearlyAmount: number;
  category: ExpenseCategory;
  note: string;
}

export interface StatementValidationAudit {
  cleanedCount: number;
  rejectedCount: number;
  duplicateCount: number;
  sanitizedDateCount: number;
}

export interface ParsedBankStatement {
  transactions: Array<{
    date: string;
    merchant: string;
    rawNarration: string;
    amount: number;
    category: ExpenseCategory;
    suggestedCardName: string;
    isImpulse: boolean;
    dedupeHash?: string;
  }>;
  subscriptions: SubscriptionLeak[];
  validationAudit?: StatementValidationAudit;
}

export interface CashFlowProjection {
  purchaseAmount: number;
  targetEnvelopeName: string;
  dailyBurnRate: number;
  envelopeDailyBurnRate: number;
  remainingDaysUntilPayday: number;
  currentEnvelopeBalance: number;
  projectedEndBalanceBefore: number;
  projectedEndBalanceAfter: number;
  projectedTotalEndBalanceBefore: number;
  projectedTotalEndBalanceAfter: number;
  safeDailySpendBefore: number;
  safeDailySpendAfter: number;
  riskLevel: 'safe' | 'tight' | 'deficit';
}

export interface SpendingAnomaly {
  transactionId: string;
  title: string;
  category: string;
  amount: number;
  rollingCategoryAvg: number;
  multiplier: number;
  occurredAt: string;
  reason: string;
}

export interface RecurringLeakDetection {
  merchant: string;
  monthlyAmount: number;
  yearlyAmount: number;
  occurrences: number;
  avgIntervalDays: number | null;
  category: string;
  confidence: 'high' | 'medium';
  reason: string;
}

export interface AffordabilityCheckResult {
  verdict: 'Yes' | 'Tight' | 'No';
  headline: string;
  explanation: string;
  recommendedCardName: string;
  impactSummary: string;
  cashFlowProjection?: CashFlowProjection;
  source?: 'gemini' | 'fallback';
}

export type AnalyticsTimeframe =
  | 'this-month'
  | 'last-month'
  | 'last-3-months'
  | 'last-6-months'
  | 'all-time';

export interface MonthlySummary {
  monthKey: string;
  label: string;
  income: number;
  totalSpent: number;
  netSaved: number;
  savingsRatePercent: number;
  topCardName: string;
  topCardSpent: number;
  highestImpulseTx: Transaction | null;
  cardBreakdowns: SalaryCardBalance[];
  transactions: Transaction[];
}

export type LowBalanceThresholdTier = '20pct' | '5pct';

export interface LowBalanceNudgeRequest {
  categoryName: string;
  remainingBalance: number;
  allocatedBudget: number;
  percentLeft: number;
  userName?: string;
  recentCategoryTransactions: Array<{
    title: string;
    amount: number;
  }>;
}

export interface LowBalanceNudgeResponse {
  title: string;
  message: string;
  emoji: string;
  vibeTag: string;
}

export interface LowBalanceAlertItem extends LowBalanceNudgeResponse {
  id: string;
  cardId: string;
  cardName: string;
  remainingBalance: number;
  allocatedBudget: number;
  percentLeft: number;
  tier: LowBalanceThresholdTier;
  createdAt: string;
  read: boolean;
  isFallback?: boolean;
}

