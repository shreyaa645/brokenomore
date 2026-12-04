# BrokeNoMore — Low-Level Design (LLD)

## 1. Directory & File Structure Breakdown

```text
/
├── api/
│   └── index.ts                      # Vercel Serverless entry point; re-exports Express `app` from ../server
├── public/
│   ├── apple-touch-icon.png          # iOS Home Screen icon
│   ├── icon.svg                      # Vector app icon
│   ├── pwa-192x192.png               # Standard PWA icon (192x192)
│   ├── pwa-512x512.png               # Standard PWA icon (512x512)
│   ├── pwa-maskable-512x512.png      # Maskable PWA icon (512x512)
│   ├── share-target-sw.js            # Custom SW fetch listener for POST /share-target (receipt & text caching)
│   └── assets/                       # Static uploaded/generated image assets
├── src/
│   ├── main.tsx                      # React 19 root mount (StrictMode + App)
│   ├── App.tsx                       # Root state hub, tab switcher, modal orchestration, rollover/Udhaar/alert logic
│   ├── index.css                     # Tailwind CSS v4 entry, Pistachio & Fig tokens (Light/Dark), Liquid Glass CSS
│   ├── types.ts                      # Shared TypeScript interfaces, union types, and EXPENSE_CATEGORIES constant
│   ├── components/
│   │   ├── AffordabilityBar.tsx      # Live "What-If Affordability Check" + 24h Impulse Cool-Off Vault
│   │   ├── AiDropTab.tsx             # 4-mode expense capture: Text/Voice, Receipt Scan, Order/SMS Paste, Manual
│   │   ├── BottomNav.tsx             # Floating 5-slot glass dock with elevated Scan & Pay orb & quest badge
│   │   ├── BurnRateSparkline.tsx     # Interactive dual-line SVG pacing chart (Ideal vs. Actual daily spend)
│   │   ├── CardIcon.tsx              # Maps CardIconKey union to lucide-react icons
│   │   ├── CoverTransferModal.tsx    # Reallocates budget between Salary Cards
│   │   ├── DashboardTab.tsx          # Main dashboard: Hero Salary, Carousel, Udhaar, Quick Actions, Spends Feed
│   │   ├── HardwarePrimitives.tsx    # ScrollReveal, AnimatedINR, SegmentedDotBar, ThemeHardwareSwitch, MechanicalNeedImpulseToggle
│   │   ├── HeaderBar.tsx             # Sticky 2-row responsive top bar (brand, streak, bell, Roast CTA, theme, settings)
│   │   ├── LowBalanceIslandAlert.tsx # Floating Dynamic Island personal bestie alert toast with Cover Card CTA
│   │   ├── NotificationsDrawer.tsx   # Slide-over history drawer for low-balance bestie nudges
│   │   ├── OnboardingWizardModal.tsx # 3-step salary, card selection (2–6), and ₹ allocation wizard
│   │   ├── PWAInstallButton.tsx      # Native install CTA, iOS Safari guide modal, and OfflineIndicator banner
│   │   ├── QuestsTab.tsx             # Active/completed quests, check-in steppers, XP claim, AI quest generator
│   │   ├── RoastCardTab.tsx          # 9:16 Money Vibe Story Card preview, PNG download, clipboard share
│   │   ├── SalaryCardCarousel.tsx    # Single-card swipe stage with peeking cards, rubber-band drag & dot pagination
│   │   ├── ScanPayModal.tsx          # UPI QR camera/gallery/paste scanner, 3-layer auto-router, split bill & handoff
│   │   ├── SettingsModal.tsx         # Profile edit, PWA install, push alerts opt-in, JSON export/import, demo reset
│   │   ├── StatementImportModal.tsx  # Bank CSV/TXT/PDF upload, AI narration parser & subscription leak detector
│   │   ├── SummaryTab.tsx            # KPI strip, card health list, category dot bars, Need vs. Impulse & top spends
│   │   ├── SwipeableTransactionRow.tsx # Touch swipe-left transaction row (Need/Impulse toggle, inline Split/Udhaar, Delete)
│   │   └── ToastBanner.tsx           # Bottom floating status toast with optional 5s Undo action & countdown bar
│   ├── hooks/
│   │   ├── usePWAInstall.ts          # `usePWAInstall` (beforeinstallprompt/iOS) & `useOnlineStatus`
│   │   └── useTheme.ts               # `useTheme` (Light/Dark persistence, `.dark` toggle, theme-color sync)
│   ├── services/
│   │   └── geminiService.ts          # Typed fetch wrapper for all 7 `/api/ai/*` endpoints + `GeminiServiceError`
│   └── utils/
│       ├── analytics.ts              # Category breakdown, Need vs. Impulse metrics, projected monthly spend
│       ├── cardExport.ts             # HTML5 Canvas 1080x1920 PNG generator & shareable text formatter
│       ├── finance.ts                # INR formatting, budget stats, card balances, burn rate, Udhaar, levels, rollover, backup validation, demo seed
│       ├── finance.test.ts           # Node test suite for finance, rollover idempotency, Udhaar & burn-rate invariants
│       ├── liquidGlass.ts            # `liquidTapProps()` pointer-coordinate specular highlight & haptic trigger
│       ├── lowBalanceAlerts.ts       # Threshold evaluator, monthly cooldown map, local roast bank, push & history helpers
│       ├── lowBalanceAlerts.test.ts  # Node test suite for alert thresholds, cooldowns & fallback nudges
│       ├── storage.ts                # Safe `localStorage` load/save/clear + v1->v2 migration
│       ├── upi.ts                    # UPI URI/VPA parser, ISO 18245 MCC map, 3-layer auto-router, `upi://pay` builder
│       └── upi.test.ts               # Node test suite for UPI parsing & 3-layer card routing
├── .env.example                      # Documents `GEMINI_API_KEY`
├── index.html                        # SPA entry, Google Fonts, OG/SEO metadata, FOUC-prevention theme script
├── metadata.json                     # AI Studio applet metadata (`MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`)
├── package.json                      # Dependencies and npm scripts (`dev`, `start`, `build`, `preview`, `clean`, `lint`)
├── server.ts                         # Express 4 API factory (`createApiApp`), 8 `/api/*` routes, Vite dev / static prod bootstrap
├── server.test.ts                    # Node integration tests for `/api/health`, validation, 404 JSON & low-balance nudge
├── tsconfig.json                     # TypeScript compiler configuration
├── vercel.json                       # Vercel build output, 30s function duration, `/api/*` -> `api/index.ts` rewrites
└── vite.config.ts                    # Vite + React + Tailwind v4 + `vite-plugin-pwa` (Workbox & Web Share Target)
```

---

## 2. Component Hierarchy & Responsibilities

### 2.1 Component Tree
```text
App
├── LowBalanceIslandAlert
├── OfflineIndicator (from PWAInstallButton.tsx)
├── HeaderBar
│   └── ThemeHardwareSwitch (from HardwarePrimitives.tsx)
├── <main> (activeTab switch)
│   ├── DashboardTab
│   │   ├── ScrollReveal + AnimatedINR + SegmentedDotBar
│   │   ├── BurnRateSparkline
│   │   ├── SalaryCardCarousel
│   │   │   └── CardIcon + AnimatedINR + SegmentedDotBar
│   │   ├── AffordabilityBar
│   │   └── SwipeableTransactionRow (× N)
│   ├── SummaryTab
│   │   └── ScrollReveal + CardIcon + SegmentedDotBar
│   ├── AiDropTab
│   │   └── MechanicalNeedImpulseToggle
│   ├── QuestsTab
│   │   └── SegmentedDotBar
│   └── RoastCardTab
│       └── SegmentedDotBar
├── BottomNav
├── ToastBanner
├── SettingsModal
│   ├── PWAInstallButton
│   └── ThemeHardwareSwitch
├── OnboardingWizardModal
│   └── CardIcon + SegmentedDotBar
├── ScanPayModal
│   └── MechanicalNeedImpulseToggle
├── CoverTransferModal
├── StatementImportModal
└── NotificationsDrawer
```

### 2.2 Major Component Specifications (Exact Props & State)

| Component | Key Props | Internal State / Refs | Core Responsibility |
|---|---|---|---|
| `App` | None | `state: AppState`, `activeTab: TabId`, `isSettingsOpen`, `isOnboardingOpen`, `isScanPayOpen`, `scanPayCardId`, `coverTargetCardId`, `isStatementImportOpen`, `isNotificationsOpen`, `sharedReceiptFile`, `sharedTextPayload`, `isAnalyzingAi`, `aiError`, `toast`, `activeAlert`, `alertHistory`, `pushAlertsEnabled`, `pendingUndoRef` | Central state owner, persistence sync, Share Target consumption, undoable delete, Payday Rollover, Udhaar settlement, and low-balance alert orchestration. |
| `HeaderBar` | `profile`, `levelInfo`, `activeTab`, `theme`, `unreadAlertsCount`, `onToggleTheme`, `onOpenRoast`, `onOpenSettings`, `onOpenNotifications`, `onGoHome` | None (pure presentational) | Two-row 360px-safe sticky header: Brand wordmark + streak badge + Notification bell (with unread badge) + Roast toggle + Theme switch + Settings gear; Row 2 shows `name · Level N`. |
| `BottomNav` | `activeTab`, `onSelectTab`, `onOpenScanPay`, `readyQuestsCount` | None | Fixed floating 5-column glass dock (`w-[calc(100%-24px)] max-w-[400px]`) with elevated Scan & Pay orb and ready-quest badge count. |
| `DashboardTab` | `profile`, `cards`, `cardBalances`, `transactions`, `allTransactions`, `stats`, `coolOffItems`, `onDeleteTransaction`, `onToggleTransactionImpulse`, `onUpdateTransactionSplit`, `onSettleUdhaar`, `onFreezeImpulse`, `onResolveCoolOff`, `onNavigateAiDrop`, `onOpenCardSetup`, `onOpenScanPayForCard`, `onOpenCoverTransfer`, `onOpenStatementImport`, `onSimulatePaydayRollover`, `unspentRolloverPreview` | `filterMode: 'all' \| 'impulse'`, `udhaarExpanded: boolean` | Renders Hero Remaining Salary + BurnRateSparkline, SalaryCardCarousel + Rollover/Edit actions, collapsible Udhaar tracker, quick shortcuts, AffordabilityBar, and filterable SwipeableTransactionRow feed. |
| `SalaryCardCarousel` | `cardBalances`, `onOpenScanPayForCard`, `onOpenCoverTransfer` | `activeIndex`, `dragOffsetPx`, `isDragging`, pointer refs (`pointerStartXRef`, `pointerStartYRef`, `isHorizontalSwipeRef`, `didDragMoveRef`) | Single-card 84% stage with peeking neighbors, horizontal drag (`48px` threshold, `0.28` edge rubber-band damping), keyboard arrows, per-card Pay / Cover / Top up buttons, and dot pagination. |
| `BurnRateSparkline` | `pacing: BurnRatePacing` | `selectedDay: number \| null` | Renders 300×56 SVG dual-line chart (ideal dashed linear path vs. actual cumulative curve + area fill); pointer/touch scrubbing dynamically inspects daily spend and variance. |
| `AffordabilityBar` | `profile`, `cardBalances`, `stats`, `coolOffItems`, `onFreezeImpulse`, `onResolveCoolOff` | `query`, `checkedQuery`, `isLoading`, `error`, `result`, `nowMs` (30s interval timer when cool-off items exist) | Runs `/api/ai/affordability-check`, displays verdict badge/explanation, offers 24h Cool-Off freeze when `Tight`/`No` or amount `> ₹1,500`, and manages Cool-Off countdown items. |
| `SwipeableTransactionRow` | `tx`, `cardName?`, `sourceLabel`, `onDelete`, `onToggleImpulse`, `onUpdateSplit` | `offsetX`, `isDragging`, `isSplitOpen`, `owedInput`, `splitError`, pointer drag refs | Supports 148px left swipe reveal for Need/Impulse toggle & inline Udhaar Split editor while keeping Delete button directly accessible. |
| `ScanPayModal` | `isOpen`, `preselectedCardId?`, `cards`, `cardBalances`, `merchantMemory`, `onClose`, `onCompletePayment` | `inputMode` (`paste\|camera\|upload`), `rawInput`, `parsedQr`, `selectedCardId`, `resolvedCategory`, `routeBadge`, `routeReason`, `isClassifying`, `amountInput`, `isImpulse`, `isSplitBill`, `splitOwedInput`, `error`, `cameraActive`, `launchedReceipt` | Handles live camera/gallery/paste QR decoding, 3-layer routing, optional Udhaar split, deduction, desktop QR generation (`qrcode`), and mobile `upi://pay` launch. |
| `AiDropTab` | `cards`, `sharedReceiptFile?`, `sharedTextPayload?`, `onConsumeSharedReceipt?`, `onConsumeSharedText?`, `onAddExpenses`, `onOpenStatementImport` | `mode` (`ai-text\|ai-receipt\|order-paste\|manual`), `textInput`, `orderInput`, `isListening`, `speechSupported`, `isLoading`, `error`, `drafts`, `receiptPreviewUrl`, `isDragging`, manual form states (`manualTitle`, `manualAmount`, `manualCategory`, `manualCardId`, `manualImpulse`, `manualSplit`, `manualSplitOwed`) | 4-mode expense capture with Web Speech API (`en-IN`), drag-and-drop image upload, incoming Web Share Target auto-processing, draft editing table, and manual entry validation. |
| `StatementImportModal` | `isOpen`, `cards`, `onClose`, `onConfirmImport` | `isParsing`, `error`, `drafts`, `subscriptions`, `sourceLabel`, `fileInputRef` | Reads `.csv`/`.txt` via `readAsText` or `.pdf` via `readAsDataURL`, calls `/api/ai/parse-statement`, highlights recurring subscription leaks, and bulk-imports checked rows. |
| `SummaryTab` | `profile`, `stats`, `cardBalances`, `transactions` | None (computes via `useMemo`) | Renders 4 KPI cards, Salary Card health breakdown, category dot-bar breakdown (`calculateCategoryBreakdown`), Need vs. Impulse comparison (`calculateNeedVsImpulse`), and Top Spends. |
| `QuestsTab` | `quests`, `suggestedQuests`, `isGeneratingAi`, `aiError`, `onGenerateAiQuests`, `onAcceptSuggestedQuest`, `onUpdateQuestProgress`, `onClaimQuest` | None | Displays active/completed quests, `+/-` check-in controls, claim XP button, and AI-suggested quest cards deduplicated by lowercased title. |
| `RoastCardTab` | `profile`, `stats`, `levelInfo`, `analysis`, `existingQuests`, `theme`, `isRefreshing`, `aiError`, `onRefreshAnalysis`, `onAcceptSuggestedQuest`, `onNotify` | `copied: boolean` | Displays 9:16 Money Vibe Story Card, triggers AI refresh, copies formatted WhatsApp text, exports 1080×1920 PNG, and allows accepting roast-derived quests. |
| `OnboardingWizardModal` | `isOpen`, `isFirstVisit`, `initialProfile`, `initialCards`, `onClose`, `onSkipLoadDemo`, `onComplete` | `step: 1 \| 2 \| 3`, `name`, `salaryInput`, `savingsInput`, `cardCount`, `draftCards` (6 slots), `error` | 3-step onboarding/reconfiguration wizard with Smart % Split, Equal Split, and strict allocation reconciliation (`allocated + savings <= salary`). |
| `CoverTransferModal` | `isOpen`, `targetCardId`, `cardBalances`, `onClose`, `onTransfer` | `fromCardId`, `amount`, `error` | Transfers positive remaining budget allocation from an eligible source card to the target card with presets (`₹250`, `₹500`, `₹1,000`). |
| `SettingsModal` | `isOpen`, `profile`, `appState`, `theme`, `pushAlertsEnabled`, `onToggleTheme`, `onTogglePushAlerts`, `onClose`, `onSaveProfile`, `onOpenCardSetup`, `onImportState`, `onResetDemo` | `name`, `monthlyAllowance`, `savingsGoal`, `error`, `importNotice`, `fileInputRef` | Profile editing, PWA install button, push alert toggle, JSON backup export/import, and demo reset. |
| `LowBalanceIslandAlert` | `alert: LowBalanceAlertItem \| null`, `onDismiss`, `onCoverCard` | None | Top floating Dynamic Island alert displaying emoji, vibeTag, AI/fallback title & message, remaining ₹, and Cover Card action. |
| `NotificationsDrawer` | `isOpen`, `alerts`, `onClose`, `onCoverCard`, `onClearHistory` | None | Right-anchored sheet listing past low-balance alerts with timestamps, card remaining balances, and direct Cover Card triggers. |
| `HardwarePrimitives` | `ScrollReveal`, `AnimatedINR`, `SegmentedDotBar`, `ThemeHardwareSwitch`, `MechanicalNeedImpulseToggle` | `isVisible` (`IntersectionObserver`), `displayValue` (`requestAnimationFrame` cubic-out 420ms ticker) | Shared design-system micro-interactions respecting `prefers-reduced-motion`. |

---

## 3. Data Models, TypeScript Interfaces & Storage Keys

### 3.1 Core Domain Types (`src/types.ts`)
```ts
export type ExpenseCategory =
  | 'Food & Dining'
  | 'Transport'
  | 'Shopping'
  | 'Entertainment'
  | 'Essentials'
  | 'Education'
  | 'Health'
  | 'Subscriptions';

export type TransactionSource =
  | 'manual'
  | 'ai-text'
  | 'ai-receipt'
  | 'upi-scan-pay'
  | 'order-paste'
  | 'bank-statement';

export type TabId = 'dashboard' | 'summary' | 'ai-drop' | 'quests' | 'roast';
export type CardIconKey = 'groceries' | 'food' | 'travel' | 'shopping' | 'hangouts' | 'bills' | 'wallet';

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
  status: 'healthy' | 'warning' | 'danger';
}

export interface Transaction {
  id: string;
  title: string;
  amount: number;                 // Net personal share in INR
  category: ExpenseCategory;
  cardId?: string;
  vpa?: string;
  isImpulse: boolean;
  timestamp: string;              // ISO 8601
  source: TransactionSource;
  splitOwed?: number;             // Friend's receivable (Udhaar)
  splitSettled?: boolean;
}

export interface UserProfile {
  name: string;
  monthlyAllowance: number;
  savingsGoal: number;
  savingsVault: number;
  xp: number;
  streakDays: number;
  onboarded: boolean;
  rolledOverByMonth?: Record<string, Record<string, number>>;
}

export interface Quest {
  id: string;
  title: string;
  description: string;
  xpReward: number;
  progress: number;
  target: number;
  completed: boolean;
  targetCategory: ExpenseCategory | 'Any';
  isAiGenerated?: boolean;
}

export interface CoolOffItem {
  id: string;
  title: string;
  amount: number;
  verdict: 'Yes' | 'Tight' | 'No';
  recommendedCardName?: string;
  createdAt: string;
  expiresAt: string;              // +24 hours ISO
}

export interface LowBalanceAlertItem {
  id: string;
  cardId: string;
  cardName: string;
  remainingBalance: number;
  allocatedBudget: number;
  percentLeft: number;
  tier: '20pct' | '5pct';
  title: string;
  message: string;
  emoji: string;
  vibeTag: string;
  createdAt: string;
  read: boolean;
  source: 'ai' | 'fallback';
}

export interface AppState {
  profile: UserProfile;
  cards: SalaryCard[];
  merchantMemory: Record<string, string>; // normalized lowercase VPA -> cardId
  transactions: Transaction[];
  quests: Quest[];
  aiAnalysis: AiFinancialAnalysis | null;
  coolOffItems?: CoolOffItem[];
}
```

### 3.2 Complete Browser Storage Key Registry
| Key | Storage | Owner Module | Schema / Format |
|---|---|---|---|
| `brokenomore_state_v2` | `localStorage` | `src/utils/storage.ts` | `AppState` JSON |
| `coinquest_ai_state_v1` | `localStorage` | `src/utils/storage.ts` | Legacy `AppState` (auto-migrated if v2 missing) |
| `brokenomore_theme` | `localStorage` | `src/hooks/useTheme.ts`, `index.html` | `'light' \| 'dark'` |
| `brokenomore_alerted_cycles` | `localStorage` | `src/utils/lowBalanceAlerts.ts` | `Record<"${cardId}_${YYYY-MM}_${tier}", true>` |
| `brokenomore_nudge_history_v1` | `localStorage` | `src/utils/lowBalanceAlerts.ts` | `LowBalanceAlertItem[]` (max 25) |
| `brokenomore_push_alerts_enabled` | `localStorage` | `src/utils/lowBalanceAlerts.ts` | `'true' \| 'false'` |
| `brokenomore-share-target-v1` | `CacheStorage` | `public/share-target-sw.js`, `src/App.tsx` | `/shared-receipt-payload`, `/shared-text-payload` |

---

## 4. Core Algorithms, Business Logic & Helper Functions

### 4.1 Monthly Budget Stats & Status (`src/utils/finance.ts` — `calculateBudgetStats`)
1. Filters transactions to current calendar month (`YYYY-MM`) via `getCurrentMonthTransactions`.
2. Computes `totalSpent = sum(tx.amount)` (using net personal share when split), `spendableBudget = max(0, monthlyAllowance - savingsGoal)`, and `remainingSalary = max(0, monthlyAllowance - totalSpent)`.
3. Computes `remainingSpendable = max(0, spendableBudget - totalSpent)` and `remainingDaysInMonth = max(1, daysInMonth - currentDay + 1)`.
4. `safeToSpendDaily = floor(remainingSpendable / remainingDaysInMonth)`.
5. `budgetUsedPercent`: if `spendableBudget <= 0`, `100` when `totalSpent > 0` else `0`; otherwise `min(100, max(0, round((totalSpent / spendableBudget) * 100)))`.
6. **Status Thresholds:**
   - `Broke Alert`: `budgetUsedPercent >= 90` OR `remainingSpendable <= 0`
   - `Watch Out`: `budgetUsedPercent >= 70`
   - `Chill Mode`: `< 70%`
7. Also computes `impulseCount`, `impulseTotal`, `impulseRatioPercent`, and `topCategory`.

### 4.2 Salary Card Balances & Idempotent Payday Rollover (`src/utils/finance.ts`)
- **Card Balance (`calculateCardBalances`):**
  1. Maps every current-month transaction to its `cardId` (or falls back to the first card whose `categories` includes `tx.category`, or `cards[0]`).
  2. For each card:
     - `swept = max(0, round(sweptByCard[card.id] ?? 0))` (from `profile.rolledOverByMonth[YYYY-MM]`).
     - `effectiveUsed = spent + swept`.
     - `remaining = allocatedAmount - effectiveUsed`.
     - `percentUsed = allocatedAmount > 0 ? min(100, max(0, round((effectiveUsed / allocatedAmount) * 100))) : 100`.
     - Status: `danger` if `remaining <= 0` or `percentUsed >= 90` (unless `remaining === 0 && swept > 0` with `spent < allocatedAmount`, which stays `healthy` to reflect intentional vaulting); `warning` if `percentUsed >= 75`; else `healthy`.
- **Idempotent Rollover (`executePaydayRollover`):**
  1. Computes `positiveUnspent = max(0, cb.remaining)` for each card and `totalSwept = sum(positiveUnspent)`.
  2. If `totalSwept <= 0`, returns `sweptAmount: 0` with unchanged state (preventing double sweeps).
  3. Otherwise increments `profile.savingsVault += totalSwept`, `profile.xp += 300`, `profile.streakDays += 1`, and adds each card's swept value into `profile.rolledOverByMonth[monthKey][card.id]`.

### 4.3 Dual-Line Burn-Rate Pacing (`src/utils/finance.ts` — `calculateBurnRatePacing`)
1. Determines `daysInMonth` and `currentDay` for the active month.
2. Buckets current-month transactions into `dailySpend[day]`.
3. Iterates `day = 1..daysInMonth`:
   - `ideal = round((spendableBudget / daysInMonth) * day)`
   - For `day <= currentDay`: accumulates `runningActual += dailySpend[day]`, sets `actual = runningActual`; for future days sets `actual = null`.
4. Computes `variance = actualSoFar - idealSoFar` and sets `status = variance <= 0 ? 'On Track' : 'Ahead of Pace'`.

### 4.4 Udhaar (Split Bill) Accounting Invariants (`src/utils/finance.ts` & `src/App.tsx`)
- When a bill of total `T` has friend share `O` (`0 < O < T`):
  - `tx.amount` stores **net personal share** `T - O` (so card budgets and burn-rate reflect only the user's true spend).
  - `tx.splitOwed` stores `O`, with `tx.splitSettled = false`.
- **Updating split later (`handleUpdateTransactionSplit`):** Reconstructs `originalTotal = tx.amount + (tx.splitOwed ?? 0)`, sets new `amount = originalTotal - newOwed`, resets `splitSettled = false`.
- **Settling Udhaar (`handleSettleUdhaar`):** Sets `splitSettled = true` and awards `+15 XP` without altering `tx.amount` or double-crediting the Salary Card.

### 4.5 3-Layer UPI Auto-Router (`src/utils/upi.ts`)
1. **URI/VPA Parsing (`parseUpiUri`):**
   - If raw string matches `/^upi:\/\/pay/i`, parses `URLSearchParams` (`pa`, `pn`, `mc`, `am`, `tn`).
   - Else searches for a VPA regex `/([a-z0-9._-]+@[a-z0-9]+)/i` and derives a title-cased `payeeName` from the VPA prefix.
2. **Routing Resolution (`resolveAutoCardRoute`):**
   - **Layer 1 (`vpa-memory`, 0ms):** Looks up `normalizeVpa(vpa)` in `merchantMemory`. If matched to an existing `SalaryCard`, returns immediately.
   - **Layer 2 (`mcc-code`, 0ms):** Strips non-digits from `mcc` (4 digits) and looks up `MCC_CATEGORY_MAP` (covers groceries `5411`, restaurants/fast food `5812`/`5814`, taxis/metro/fuel `4121`/`4111`/`5541`, apparel/electronics `5651`/`5732`, movies/bars `7832`/`5813`, utilities `4900`, pharmacies `5912`, telecom/OTT `4814`/`4899`). Matches category to a user card via `findMatchingCardForCategory`.
   - **Layer 3 (`needs-ai`):** Signals `ScanPayModal` to invoke `POST /api/ai/classify-merchant` and match the returned category/card name.
3. **Learning Loop:** Upon payment confirmation, `App.tsx` saves `merchantMemory[normalizeVpa(vpa)] = cardId` so subsequent payments to that merchant route in 0ms via Layer 1.

### 4.6 Low-Balance Alert Triggering & Cooldown (`src/utils/lowBalanceAlerts.ts`)
1. `evaluateLowBalanceCandidate(balance)`:
   - Ignores cards with `allocatedAmount <= 0` or cards zeroed solely by Payday Rollover (`swept > 0 && remaining === 0`).
   - `percentLeft = round((max(0, remaining) / allocatedAmount) * 100)`.
   - Returns tier `'5pct'` if `remaining <= 0 || percentLeft < 5`; else `'20pct'` if `percentLeft < 20 || remaining < 300`; else `null`.
2. **Cooldown Key:** `${cardId}_${YYYY-MM}_${tier}` checked against `localStorage['brokenomore_alerted_cycles']`.
3. **Fallback Generator (`generateFallbackLowBalanceNudge`):** Inspects concatenated recent transaction titles for keyword patterns (`coffee|starbucks|third wave|chai`, `swiggy|zomato|biryani|pizza`, `uber|ola|rapido|auto`, `myntra|zara|nykaa|amazon`, `blinkit|zepto|instamart`, `spotify|netflix|prime`) before falling back to category-specific or general witty messages, guaranteeing instant delivery offline.

### 4.7 Gamification XP & Level Progression (`src/utils/finance.ts`)
- **Level Thresholds (`LEVEL_TIERS`):**
  - Lvl 1: `Broke Fresher` (`0 XP`)
  - Lvl 2: `Budget Rookie` (`250 XP`)
  - Lvl 3: `Smart Spender` (`650 XP`)
  - Lvl 4: `Money Boss` (`1,200 XP`)
  - Lvl 5: `Wealth Legend` (`2,000 XP`)
- **XP Awards:** Manual `+10`, Udhaar Settle `+15`, UPI Scan & Pay `+20`, AI Text / Order Paste `+25`, Receipt Scan `+40`, Cool-Off Skip `+50`, Bank Statement Import `+100`, Custom/Default Quest Claim `+100–400` (`+1` streak), Payday Rollover `+300` (`+1` streak).

### 4.8 Story Card Canvas Export (`src/utils/cardExport.ts`)
- `downloadRoastCardPng()` creates an offscreen `1080×1920` `<canvas>`, selects Milanese Light or Midnight Fig Dark palettes based on `theme`, renders rounded Bento modules (`drawRoundedRect`), wraps multi-line text (`wrapText`), draws a 20-capsule Impulse Meter, exports a PNG data URL, and triggers a browser download (`brokenomore-vibe-YYYY-MM-DD.png`).

---

## 5. API / Service Layer & Error/Edge-Case Handling

### 5.1 Backend Endpoints (`server.ts` & `api/index.ts`)
All routes are mounted under `/api` inside `createApiApp()` with `express.json({ limit: '18mb' })`.

| Method & Route | Request Body | Response JSON Schema | Validation & Limits |
|---|---|---|---|
| `GET /api/health` | — | `{ status: 'ok', ok: true, app: 'BrokeNoMore', model: 'gemini-2.5-flash', aiConfigured: boolean }` | Always HTTP 200 |
| `POST /api/ai/parse-expenses` | `{ text: string, cardNames?: string[], mode?: 'natural' \| 'order-paste' }` | `{ expenses: Array<{ title, amount, category, isImpulse, suggestedCardName? }> }` | Rejects empty text (`400`); slices text to 4,000 chars |
| `POST /api/ai/scan-receipt` | `{ imageBase64: string, mimeType: string, cardNames?: string[] }` | `{ expenses: Array<{ title, amount, category, isImpulse, suggestedCardName? }> }` | Strips data-URL prefix; allowlists `image/png`, `image/jpeg`, `image/webp` (`400`) |
| `POST /api/ai/classify-merchant` | `{ payeeName?: string, vpa?: string, cardNames?: string[] }` | `{ category, suggestedCardName, isImpulse, reason }` | Requires `payeeName` or `vpa` (`400`) |
| `POST /api/ai/parse-statement` | `{ contentText?: string, fileBase64?: string, mimeType?: string, cardNames?: string[] }` | `{ transactions: Array<{ date, merchant, rawNarration, amount, category, suggestedCardName?, isImpulse }>, subscriptions: Array<{ merchant, monthlyAmount, yearlyAmount, occurrences }> }` | Accepts CSV/TXT (capped 24,000 chars) or PDF base64 (`application/pdf` only); filters `amount > 0` |
| `POST /api/ai/affordability-check` | `{ query: string, profile: { monthlyAllowance, savingsGoal, savingsVault }, cardBalances: Array<{ name, allocatedAmount, spent, remaining }>, stats: { totalSpent, remainingSalary, safeToSpendDaily, remainingDaysInMonth, statusMode } }` | `{ verdict: 'Yes'\|'Tight'\|'No', headline, explanation, recommendedCardName, impactSummary }` | Rejects empty query (`400`) |
| `POST /api/ai/analyze-finances` | `{ profile: { name, monthlyAllowance, savingsGoal, streakDays, xp }, stats: { totalSpent, remainingSalary, safeToSpendDaily, impulseRatioPercent, topCategory, statusMode }, transactions: Array<{ title, amount, category, isImpulse, timestamp }> }` | `{ personaTitle, roastSummary, actionableTip, customQuests: Array<{ title, description, xpReward, target, targetCategory }> }` | Uses last 35 transactions; clamps quest `xpReward` (`100–400`) and `target` (`1–14`) |
| `POST /api/ai/low-balance-nudge` | `{ categoryName: string, remainingBalance: number, allocatedBudget: number, percentLeft?: number, userName?: string, recentCategoryTransactions?: Array<{ title, amount, timestamp? }> }` | `{ title, message, emoji, vibeTag }` | Requires `categoryName` (`400`); slices last 8 transactions; enforces `title <= 32` chars and `message <= 115` chars |

### 5.2 Client Service Layer (`src/services/geminiService.ts`)
- Central `postJson<T>(url, payload)` helper sends `POST` with `Content-Type: application/json`, catches network errors (throwing `GeminiServiceError(..., 'NETWORK_ERROR', true)`), parses JSON safely (guarding against accidental HTML responses), and throws `GeminiServiceError(message, code, retryable)` for non-2xx HTTP statuses.
- Exposes 7 strongly typed async functions: `parseNaturalLanguageExpenses`, `scanReceiptImage`, `classifyMerchantWithAi`, `parseBankStatementWithAi`, `checkAffordabilityWithAi`, `analyzeFinancesWithAi`, and `generateLowBalanceNudgeWithAi`.

### 5.3 Error & Edge-Case Handling Matrix
| Failure / Edge Case | Handling Strategy |
|---|---|
| Missing `GEMINI_API_KEY` on server | `getAiClient()` throws `MISSING_API_KEY` → HTTP `503` with actionable setup hint |
| Gemini rate limit / quota exceeded | `classifyGeminiError()` matches `429` / `resource_exhausted` / `quota` → HTTP `429` (`retryable: true`); Low-balance alerts silently fall back to local roast bank |
| Invalid or restricted API key | `classifyGeminiError()` matches `403` / `api key` / `unauthenticated` → HTTP `403` (`retryable: false`) |
| Malformed JSON body or >18MB upload | Express error middleware returns structured JSON `400 BAD_JSON` or `413 PAYLOAD_TOO_LARGE` |
| Unknown `/api/*` path | `/api` catch-all middleware returns JSON `404 NOT_FOUND` instead of SPA `index.html` |
| Corrupt `localStorage` or old v1 schema | `loadAppState()` safely catches `JSON.parse` errors, migrates `coinquest_ai_state_v1`, fills default cards/vault/coolOffItems, or re-seeds demo state |
| Invalid JSON backup import | `validateBackupPayload()` rejects malformed structures, invalid categories/sources, or non-finite amounts before mutating state |
| Duplicate Payday Rollover clicks | `profile.rolledOverByMonth[YYYY-MM]` tracks per-card swept balances; subsequent clicks compute `unspentRolloverPreview === 0` and show informational toast |
| Accidental transaction delete | `handleDeleteTransaction` snapshots deleted transaction in `pendingUndoRef` and shows a 5-second Undo Toast (`handleUndoDeleteTransaction`) |
| Camera denied / unsupported QR scanner | `ScanPayModal` catches camera/scanner exceptions, clears active stream, and guides user to Gallery upload or UPI ID paste |
| Web Speech API unsupported | `AiDropTab` detects `SpeechRecognition ?? webkitSpeechRecognition` and disables/hides live mic errors gracefully |
| Reduced motion preference | `HardwarePrimitives` (`ScrollReveal`, `AnimatedINR`) and `src/index.css` disable animations when `prefers-reduced-motion: reduce` is active |
