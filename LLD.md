# BrokeNoMore — Low-Level Design (LLD)

## 1. Directory & File Structure Breakdown

```text
/
├── api/
│   └── index.ts                       # Vercel serverless handler re-exporting Express `app`
├── server/
│   ├── db/
│   │   ├── connection.ts              # Cached Mongoose connection pool (globalThis.__brokenomoreMongooseCache)
│   │   └── models.ts                  # Mongoose schemas & indexes: User, Envelope, Transaction, Udhaar
│   ├── middleware/
│   │   └── auth.ts                    # scrypt password hashing, HS256 JWT (requireAuth/optionalAuth), NoSQL sanitizer
│   ├── routes/
│   │   ├── authRoutes.ts              # /api/auth/register, /api/auth/login, /api/auth/me
│   │   └── financeRoutes.ts           # Envelopes/Transactions/Udhaar CRUD, $facet aggregations, anomalies, forecast
│   └── services/
│       ├── aiGuardrails.ts            # Runtime JSON schema validators, 18s timeout, statement sanitizer & dedupeHash
│       ├── analyticsEngine.ts         # MongoDB $facet pipeline, Cash-Flow Forecasting, 2x Anomaly & Leak Detector
│       ├── ragContext.ts              # RAG retrieval pipeline (MongoDB parallel fetch + client-payload normalizer)
│       └── ruleFallbacks.ts           # Deterministic fallbacks for all 7 /api/ai/* routes
├── server.ts                          # Express app factory, all 7 hardened /api/ai/* routes, Vite dev / static prod
├── server.test.ts                     # Integration & unit tests (health, auth, NoSQL, fallbacks, sanitizer, anomalies)
├── src/
│   ├── App.tsx                        # Root state hub, tabs, modals, Payday Rollover, Udhaar & Low-Balance alerts
│   ├── types.ts                       # Shared domain, forecast, anomaly, and validation audit interfaces
│   ├── services/geminiService.ts      # Typed fetch client + in-memory JWT Bearer token holder
│   ├── hooks/                         # useTheme.ts, usePWAInstall.ts
│   ├── utils/                         # finance.ts, analytics.ts, upi.ts, lowBalanceAlerts.ts, storage.ts, cardExport.ts, liquidGlass.ts
│   └── components/                    # 22 modular components (AffordabilityBar, SummaryTab, DashboardTab, ScanPayModal, etc.)
├── public/share-target-sw.js          # Web Share Target SW handler (POST /share-target -> CacheStorage)
├── vercel.json                        # /api/* -> api/index.ts before SPA rewrite
└── vite.config.ts                     # Vite + React + Tailwind v4 + vite-plugin-pwa (Workbox)
```

---

## 2. Mongoose Data Schemas (`server/db/models.ts`)

### 2.1 `User` Collection (`UserModel`)
| Field | Type & Constraints | Purpose |
|---|---|---|
| `name` | `String`, required, trim, max 48 | Display name |
| `email` | `String`, required, unique, lowercase, indexed | Account login identifier |
| `passwordHash` | `String`, required, `select: false` | `scrypt:<16B-hex-salt>:<64B-hex-key>` |
| `monthlyAllowance` | `Number`, default `50000`, min `0` | Monthly salary / pocket money (INR) |
| `savingsGoal` | `Number`, default `10000`, min `0` | Monthly ring-fenced savings target |
| `savingsVault` | `Number`, default `0`, min `0` | Cumulative rolled-over savings |
| `xp` / `level` / `streakDays` | `Number`, min `0` / `1` / `0` | Gamification state |
| `paydayDay` | `Number`, default `1`, min `1`, max `31` | Billing cycle reset day for forecasting |
| `rolledOverByMonth` | `Mixed` (`Record<YYYY-MM, Record<cardId, number>>`) | Idempotency ledger preventing double Payday Rollover sweeps |

### 2.2 `Envelope` Collection (`EnvelopeModel`)
- **Fields:** `userId` (`ObjectId` ref `User`, indexed), `clientId` (`String`), `name` (`String`, max 48), `icon` (enum of 7 `ALLOWED_CARD_ICONS`), `allocatedAmount` (`Number`, min 0), `categories` (`ExpenseCategoryEnum[]`), `isActive` (`Boolean`, default `true`).
- **Indexes:** `{ userId: 1, isActive: 1 }`, `{ userId: 1, clientId: 1 }` (sparse).

### 2.3 `Transaction` Collection (`TransactionModel`)
- **Fields:** `userId` (`ObjectId` ref `User`, indexed), `clientId`, `envelopeId` (`ObjectId` ref `Envelope`), `cardId`, `title` (`String`, max 120), `normalizedMerchant` (`String`, lowercase), `amount` (`Number`, min `0.01`, net personal share), `category` (enum of 7 `ALLOWED_EXPENSE_CATEGORIES`), `isImpulse` (`Boolean`), `source` (enum of 6 `ALLOWED_TX_SOURCES`), `vpa`, `splitOwed` (`Number`, default `0`), `splitSettled` (`Boolean`, default `false`), `occurredAt` (`Date`, indexed), `dedupeHash` (`String`, 24-char SHA-256 hex).
- **Indexes:** `{ userId: 1, occurredAt: -1 }`, `{ userId: 1, category: 1, occurredAt: -1 }`, `{ userId: 1, dedupeHash: 1 }` (sparse).

### 2.4 `Udhaar` Collection (`UdhaarModel`)
- **Fields:** `userId` (`ObjectId` ref `User`, indexed), `transactionId` (`ObjectId` ref `Transaction`), `counterpartyName` (`String`, default `'Friend'`), `description` (`String`, max 140), `amountOwed` (`Number`, min `1`), `personalShare` (`Number`, min `0`), `settled` (`Boolean`, default `false`), `settledAt` (`Date`).
- **Indexes:** `{ userId: 1, settled: 1, createdAt: -1 }`.

---

## 3. REST Endpoint Contracts (`/api/*` & `/api/ai/*`)

### 3.1 System, Auth & Finance Routes
| Method & Endpoint | Auth | Request Payload / Query | Response Contract |
|---|---|---|---|
| `GET /api/health` | Public | — | `{ status: 'ok', ok: true, app: 'BrokeNoMore', model: 'gemini-2.5-flash', aiConfigured, mongoConfigured, mongoConnected }` |
| `POST /api/auth/register` | Public | `{ name, email, password (>=8 chars), monthlyAllowance?, savingsGoal? }` | `201 { token, user }` (creates User + 5 default Envelopes) |
| `POST /api/auth/login` | Public | `{ email, password }` | `200 { token, user }` or `401 INVALID_CREDENTIALS` |
| `GET /api/auth/me` | `requireAuth` | Bearer JWT | `200 { user, envelopes, udhaarPendingTotal }` |
| `GET / PUT /api/envelopes` | `requireAuth` | `PUT`: `{ envelopes: Array<{ id?, name, icon, allocatedAmount, categories }> }` | `200 { envelopes }` |
| `GET / POST / DELETE /api/transactions` | `requireAuth` | `POST`: `{ title, amount, category, occurredAt?, cardId?, splitOwed?, isImpulse?, source?, vpa? }` | `POST` enforces date/amount validation & `dedupeHash` (`409 DUPLICATE_TRANSACTION`), auto-creates `Udhaar` doc if `splitOwed > 0` |
| `GET /api/udhaar` & `PATCH /api/udhaar/:id/settle` | `requireAuth` | Bearer JWT | Lists receivables with `totalPending`; `settle` marks `settled: true`, `settledAt` and syncs linked `Transaction.splitSettled` |
| `GET /api/analytics/distributions` | `requireAuth` | Bearer JWT | `200 { distribution: { source: 'mongodb-aggregation', daily[], weekly[], monthly[], categoryTotals[], envelopeUtilization[] } }` |
| `POST /api/analytics/anomalies` | `optionalAuth` | `{ transactions?: Transaction[] }` (uses MongoDB if authenticated) | `200 { source, evaluatedTransactions, anomalies[], subscriptionLeaks[], categoryAverages[] }` |
| `POST /api/analytics/cash-flow-forecast` | `optionalAuth` | `{ query?, purchaseAmount?, profile?, cardBalances?, stats? }` | `200 { contextSource, cashFlowProjection }` |

### 3.2 Hardened GenAI Routes (`/api/ai/*` — All Use `optionalAuth` + RAG + Guardrails + Fallback)
| Endpoint | Input | Validated Output Shape | Fallback Guarantee |
|---|---|---|---|
| `POST /api/ai/parse-expenses` | `{ text, mode?: 'quick-drop' \| 'order-paste' }` | `{ transactions: [{ title, amount, category, isImpulse }], source, contextSource }` | `fallbackParseExpenses` regex INR/Hinglish parser |
| `POST /api/ai/scan-receipt` | `{ imageBase64, mimeType, ocrText? }` | `{ transaction: { title, amount, category, isImpulse }, source, contextSource }` | Regex parse on `ocrText` or editable review draft |
| `POST /api/ai/classify-merchant` | `{ payeeName, vpa, cardNames }` | `{ classification: { category, suggestedCardName, isImpulse, reason }, source, contextSource }` | `fallbackClassifyMerchant` keyword/VPA matcher |
| `POST /api/ai/parse-statement` | `{ contentText?, fileBase64?, mimeType?, cardNames }` | `{ statement: { transactions[], subscriptions[], validationAudit }, source, contextSource }` | `fallbackParseStatement` CSV/narration parser + deduper |
| `POST /api/ai/affordability-check` | `{ query, profile, cardBalances, stats }` | `{ result: { verdict, headline, explanation, recommendedCardName, impactSummary, cashFlowProjection }, source, contextSource }` | `fallbackAffordabilityCheck` using exact `computeCashFlowProjection` |
| `POST /api/ai/analyze-finances` | `{ profile, transactions, stats }` | `{ analysis: { personaTitle, roastSummary, actionableTip, customQuests[], generatedAt }, source, contextSource }` | `fallbackAnalyzeFinances` category-leak generator |
| `POST /api/ai/low-balance-nudge` | `{ categoryName, remainingBalance, allocatedBudget, percentLeft, userName?, recentCategoryTransactions }` | `{ nudge: { title (<=32), message (<=115), emoji, vibeTag }, source, contextSource }` | `fallbackLowBalanceNudge` merchant-pattern bestie bank |

---

## 4. JSON Schema Validation, Sanitization & Fallback Logic (`server/services/aiGuardrails.ts`)

1. **Timeout Guard:** `withTimeout(promise, 18_000, label)` aborts waiting via `Promise.race` before Vercel's 30s timeout.
2. **Safe Parse:** `safeJsonParse()` strips optional Markdown fences and throws `SchemaValidationError` on empty or malformed JSON.
3. **Strict Structural Checks:** Every response validator enforces:
   - Required top-level keys and enum membership (`ALLOWED_EXPENSE_CATEGORIES`, `'Yes' | 'Tight' | 'No'`).
   - Finite positive numbers (`Number.isFinite(n) && n > 0 && n <= 50_000_000`).
   - Non-empty trimmed strings bounded to UI character limits (`title <= 32`, `message <= 115` for bestie nudges).
4. **Statement Data-Cleaning & Deduplication (`sanitizeAndDedupeStatementTransactions`):**
   - `sanitizeIsoDate()` accepts `YYYY-MM-DD` and `DD/MM/YYYY` / `DD-MM-YYYY`, normalizing to `YYYY-MM-DD` while verifying actual calendar validity via `Date.UTC` round-trip (rejecting impossible dates like `2026-02-31`).
   - Rejects rows with missing merchant, invalid date, or `amount <= 0` (`rejectedCount++`).
   - Computes `dedupeHash = sha256("${isoDate}|${normalizeMerchantKey(merchant)}|${Math.round(amount)}").slice(0, 24)` and drops duplicate entries (`duplicateCount++`).
   - Surfaces `validationAudit: { cleanedCount, rejectedCount, duplicateCount, sanitizedDateCount }` directly inside `StatementImportModal`.

---

## 5. MongoDB Aggregation Pipeline & Statistical Formulas (`server/services/analyticsEngine.ts`)

### 5.1 Multi-Timeframe MongoDB `$facet` Pipeline (`aggregateSpendingDistributionsFromMongo`)
```js
TransactionModel.aggregate([
  { $match: { userId: oid, occurredAt: { $gte: sixMonthsAgo } } },
  {
    $facet: {
      daily: [
        { $match: { occurredAt: { $gte: last30Days } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$occurredAt' } }, totalSpent: { $sum: '$amount' }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ],
      weekly: [
        { $match: { occurredAt: { $gte: last12Weeks } } },
        { $group: { _id: { $dateToString: { format: '%G-W%V', date: '$occurredAt' } }, totalSpent: { $sum: '$amount' }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ],
      monthly: [
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$occurredAt' } }, totalSpent: { $sum: '$amount' }, count: { $sum: 1 } } },
        { $sort: { _id: -1 } }
      ],
      byCategory: [
        { $match: { occurredAt: { $gte: monthStart } } },
        { $group: { _id: '$category', totalSpent: { $sum: '$amount' }, count: { $sum: 1 } } },
        { $sort: { totalSpent: -1 } }
      ],
      byEnvelope: [
        { $match: { occurredAt: { $gte: monthStart } } },
        { $group: { _id: { $ifNull: [{ $toString: '$envelopeId' }, '$cardId'] }, totalSpent: { $sum: '$amount' } } }
      ]
    }
  }
]);
```
Envelope utilization is joined with active `EnvelopeModel` documents:
`utilizationPercent = clamp(0, 100, round((spent / allocatedAmount) * 100))`.

### 5.2 Statistical Cash-Flow Forecast Formula (`computeCashFlowProjection`)
- `dailyBurnRate = round(totalMonthSpent / elapsedDaysInCycle)`
- `envelopeDailyBurnRate = round(targetEnvelope.spent / elapsedDaysInCycle)`
- `futureDays = max(0, remainingDaysUntilPayday - 1)`
- `projectedEndBalanceBefore = round(currentEnvelopeBalance - envelopeDailyBurnRate * futureDays)`
- `projectedEndBalanceAfter = projectedEndBalanceBefore - purchaseAmount`
- `safeDailySpendBefore = floor(max(0, spendableBudget - totalMonthSpent) / remainingDaysUntilPayday)`
- `safeDailySpendAfter = floor(max(0, spendableBudget - totalMonthSpent - purchaseAmount) / remainingDaysUntilPayday)`
- **Risk Classification:**
  - `deficit` (`No`): `currentEnvelopeBalance - purchaseAmount < 0` OR `currentTotalLeft - purchaseAmount < 0` OR `projectedTotalEndBalanceAfter < -0.10 * spendableBudget`.
  - `tight` (`Tight`): `projectedEndBalanceAfter < 0` OR `projectedTotalEndBalanceAfter < 0` OR `safeDailySpendAfter < 0.70 * safeDailySpendBefore`.
  - `safe` (`Yes`): Otherwise.

### 5.3 Rolling-Average Anomaly & Subscription-Leak Formulas (`detectRollingAnomaliesAndLeaks`)
1. **Rolling-Average Spending Anomaly (`> 2×` Threshold):**
   - Sort valid positive transactions chronologically by `occurredAt`.
   - Maintain a sliding window of up to the last `6` prior transactions per `category`.
   - When `history.length >= 2` and `rollingAvg = mean(window) >= ₹50`:
     - Flag transaction if `tx.amount > 2.0 * rollingAvg`.
     - Compute `multiplier = round((tx.amount / rollingAvg) * 10) / 10`.
   - Also execute a leave-one-out check for categories with `>= 3` transactions so early extreme spikes are never missed.
2. **Recurring Subscription-Leak Detector:**
   - Normalize merchant title (stripping punctuation, month labels, and autopay tokens).
   - Cluster transactions per normalized merchant whose amounts match within `max(₹5, 2% of refAmount)`.
   - Flag a cluster as a **high-confidence** recurring leak when `cluster.length >= 2` AND (`distinctBillingMonths >= 2` OR `18 <= avgIntervalDays <= 45` OR category is `Subscriptions` / matches known OTT/SaaS/autopay keywords).
   - Project annualized drain: `yearlyAmount = monthlyAmount * 12`.
