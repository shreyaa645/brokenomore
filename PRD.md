# BrokeNoMore — Product Requirements Document (PRD)

## 1. Project Overview & Problem Statement

### 1.1 Overview
**BrokeNoMore** is a mobile-first, installable Progressive Web App (PWA) for personal finance, salary envelope budgeting, and UPI expense tracking tailored to Indian consumers (INR `₹`). It combines digital envelope budgeting ("Salary Cards"), a 3-layer UPI QR auto-router, AI-assisted expense ingestion and coaching powered by Google Gemini (`gemini-2.5-flash`), and gamified savings habits (XP, levels, streaks, quests, and shareable 9:16 Money Vibe Roast Cards).

### 1.2 Problem Statement
Young Indian professionals and students transact predominantly via UPI apps (Google Pay, PhonePe, Paytm) and quick-commerce platforms (Swiggy, Zomato, Blinkit, Zepto, Uber). Standard banking apps and expense trackers create three recurring friction points:
1. **Fragmented mental accounting:** A single bank balance makes it hard to know how much can safely be spent on food, travel, or shopping without breaking rent or monthly savings goals.
2. **High logging friction:** Manually entering every chai, auto ride, or grocery order leads to abandonment within days.
3. **Lack of real-time, contextual feedback:** Users rarely see whether their current daily spend pace is ahead of budget, whether a friend still owes them split-bill money (*Udhaar*), or when an individual spending category is running dangerously low before an impulse purchase happens.

### 1.3 Product Solution
BrokeNoMore solves these gaps with a local-first React + Express application that:
- Splits monthly salary or pocket money into 2–6 dedicated **Salary Cards** (digital envelopes) after ring-fencing a monthly savings target.
- Routes UPI payments (`Scan & Pay`) to the right Salary Card automatically via a 3-layer engine (saved VPA memory → ISO 18245 Merchant Category Code → Gemini AI inference) and hands off payment via `upi://pay` deep links and scannable QR codes.
- Minimizes entry friction via **AI Quick Drop** (Hinglish text/voice dictation, SMS/Swiggy/Zomato order-text paste, receipt/UPI screenshot vision scan, and Android/PWA Web Share Target capture) and **Bank Statement Importer** (CSV/TXT/PDF parsing with subscription leak detection).
- Keeps users engaged with live **Burn-Rate Sparklines**, **What-If Affordability Checks** with a **24h Impulse Cool-Off Vault**, **Udhaar (Split Bill) tracking**, **Payday Rollover** to a Savings Vault, **AI Personal Bestie Low-Balance Alerts**, **Savings Quests**, and a downloadable **Money Vibe Report** PNG card.

---

## 2. Target Users & Core Use Cases

### 2.1 Target Personas
- **Early-Career Salaried Professionals (India):** Earning ₹30,000–₹1,00,000+/month, paying daily merchants via UPI, struggling with late-night food delivery, coffee habits, and silent OTT/cloud subscription drains.
- **College Students & Interns:** Managing fixed monthly pocket money or stipends (e.g., ₹10,000–₹25,000/month), splitting group outings (*Udhaar*) with friends, and needing clear daily safe-to-spend guardrails.

### 2.2 Core Use Cases
| ID | Use Case | Primary Workflow |
|---|---|---|
| UC-01 | Configure monthly salary, savings target, and category envelopes | 3-step `OnboardingWizardModal` (Income → 2–6 Cards → Smart/Equal/Custom ₹ allocation) |
| UC-02 | Pay a UPI merchant while deducting from the right budget envelope | `ScanPayModal` (Camera / Gallery / Paste UPI ID) → 3-layer auto-route → Optional split bill → Deduct & launch `upi://pay` |
| UC-03 | Log expenses effortlessly from Hinglish speech, SMS, or receipts | `AiDropTab` (Text & Voice, Receipt Scan, Order/SMS Paste, Manual Entry) or OS Share Sheet via Web Share Target |
| UC-04 | Bulk-import historical bank debits and catch silent subscriptions | `StatementImportModal` (CSV/TXT/PDF upload or sample HDFC CSV) → AI cleanup & leak summary → Bulk deduct |
| UC-05 | Check if an upcoming purchase breaks the budget | `AffordabilityBar` ("Can I afford ₹...?") → `Yes` / `Tight` / `No` verdict → Optional 24h Impulse Cool-Off Freeze |
| UC-06 | Monitor daily pacing, card balances, and split receivables | `DashboardTab` (Remaining Salary, Burn-Rate Sparkline, Salary Card Carousel, Udhaar Tracker, Swipeable Transaction Rows) |
| UC-07 | Rebalance envelopes mid-month or sweep unspent funds on payday | `CoverTransferModal` (card-to-card transfer) and `Payday Rollover` (idempotent monthly sweep into Savings Vault) |
| UC-08 | Receive contextual low-balance warnings before overspending | `LowBalanceIslandAlert` + `NotificationsDrawer` (triggered automatically when any card drops below 20% or ₹300) |
| UC-09 | Analyze trends, build habits, and share monthly money vibes | `SummaryTab` (category & card breakdowns), `QuestsTab` (AI & default quests), `RoastCardTab` (9:16 PNG export & copy text) |
| UC-10 | Back up, restore, or reset local data | `SettingsModal` (JSON export/import with schema validation, demo reload, theme switch, push alert preference) |

---

## 3. Implemented Features & User Flows

All views run inside a single-page mobile-first shell (`max-w-[430px]`) with a sticky `HeaderBar` and a floating 5-slot `BottomNav` dock (`Dashboard`, `Summary`, center elevated `Scan & Pay` orb, `AI Drop`, `Quests`), plus the `Roast` view accessible from the top header.

### 3.1 Onboarding & Salary Card Setup (`OnboardingWizardModal`)
- **Trigger:** Accessible anytime via Dashboard `Edit` button or `SettingsModal` (`Edit Salary & Cards`). First-visit state seeds a ₹50,000 demo profile (`Aarav`) with 5 Salary Cards (`Groceries & Essentials`, `Food & Dining`, `Travel & Commute`, `Shopping`, `Hangouts & Fun`) and 12 realistic current-month transactions so the app is immediately explorable.
- **Flow:**
  1. **Step 1 (Income & Savings):** Enter name, monthly salary/pocket money (minimum ₹1,000, quick presets ₹15k/₹30k/₹50k/₹80k), and savings target (strictly less than salary).
  2. **Step 2 (Choose Cards):** Select 2–6 cards, rename them, and assign one of 7 category icons (`groceries`, `food`, `travel`, `shopping`, `hangouts`, `bills`, `wallet`).
  3. **Step 3 (Allocate ₹):** Live reconciliation bar showing Total Salary, Savings Goal, Allocated total, and Buffer. Includes **Smart % Split** (weighted by `CARD_TEMPLATES.defaultShare` rounded to ₹100) and **Equal Split** helpers. Enforces `Allocated + Savings <= Salary` and every card `> ₹0`.
  4. **Shortcut:** `Skip / Load Demo Salary (₹50,000)` resets/loads the seeded demo profile immediately.

### 3.2 Dashboard (`DashboardTab`)
1. **Hero Remaining Salary Card:**
   - Displays animated `Remaining Total Salary` (`AnimatedINR`), `Safe-to-Spend/day`, remaining days in the current calendar month, budget status pill (`Chill Mode`, `Watch Out`, or `Broke Alert`), 22-segment LED progress bar (`SegmentedDotBar`), and sub-metrics (`Spent (Mo)`, `Savings Goal`, `Savings Vault`).
   - **Burn-Rate Sparkline (`BurnRateSparkline`):** Interactive dual-line SVG comparing cumulative ideal daily pace (dashed line) vs. actual cumulative spend up to today (solid curve + gradient area). Dragging/scrubbing horizontally inspects exact day-by-day totals and variance (`₹X under pace` or `₹X over pace`).
2. **Salary Card Carousel (`SalaryCardCarousel`):**
   - Single-card centered swipe stage (`84%` width, `max-w-[310px]`) with peeking adjacent cards, pointer drag + elastic rubber-band resistance at edges, keyboard ArrowLeft/ArrowRight navigation, and pill-dot pagination.
   - Each card displays its serial tag (`CARD 01 OF 05`), remaining balance, quick specular glass `Pay` CTA (opens Scan & Pay preselected to that card), 18-segment fuel gauge, spent/vaulted summary, and contextual `Top up` or `Cover` CTA (opens `CoverTransferModal`).
   - **Payday Rollover:** `Rollover` button sweeps positive unspent balances from all Salary Cards into `profile.savingsVault`, awards `+300 XP` and `+1` streak day, and records per-card swept amounts in `profile.rolledOverByMonth[YYYY-MM]` so a second click in the same month cannot double-sweep already-vaulted money.
3. **Udhaar / Split-with-Friends Receivable Tracker:**
   - Conditionally rendered whenever one or more transactions have unsettled `splitOwed > 0`.
   - Collapsible list showing total `Udhaar Owed: ₹X`, pending bill count, each item's `Owed back` vs. `Your share`, and a `Mark Settled` button (`+15 XP`, marks `splitSettled: true`, leaves net personal card spend unchanged).
4. **Smart Import Shortcuts & What-If Affordability (`AffordabilityBar`):**
   - Quick buttons for `Import Statement` (`CSV · PDF · +100 XP`) and `AI Quick Drop` (`Voice · SMS · Receipt`).
   - **What-If Affordability Check:** Accepts natural-language purchase questions (e.g., *"Can I afford ₹3,500 concert tickets right now?"*) and calls `POST /api/ai/affordability-check` with live profile, card balances, and budget stats to return a structured verdict (`Yes` / `Tight` / `No`), headline, 1–2 sentence explanation, recommended card, and impact summary.
   - **24h Impulse Cool-Off Vault:** Offered when verdict is `Tight`/`No` or extracted query amount exceeds ₹1,500. Freezing adds a 24-hour countdown card (`CoolOffItem`). Resolving as **Skipped it! (+50 XP)** awards `+50 XP`; **Bought anyway** removes it without penalty.
5. **This Month's Spends (`SwipeableTransactionRow`):**
   - Toggle filter between `All (N)` and `Impulse (N)`.
   - Each row supports horizontal left-swipe (`148px` reveal) to expose quick glass action pills for **Need/Impulse toggle** and **Split / Udhaar** inline editor, while preserving a visible delete icon button.
   - Deleting a transaction triggers a 5-second undoable `ToastBanner` with an animated countdown bar so accidental deletes can be reversed cleanly.

### 3.3 Global UPI Scan & Pay (`ScanPayModal`)
- **Entry Points:** Elevated center `Scan & Pay` orb in `BottomNav` or per-card `Pay` button inside `SalaryCardCarousel`.
- **Input Methods:**
  1. **UPI / QR Paste:** Accepts full `upi://pay?...` strings or raw VPAs (e.g., `ramesh.chai@okicici`), plus 3 built-in sample QR chips testing each routing layer.
  2. **Camera:** Live rear-camera scanner powered by `html5-qrcode` (lazy-imported on demand).
  3. **Gallery Upload:** Decodes QR images using browser-native `BarcodeDetector` when available, falling back to `html5-qrcode.scanFile`.
- **3-Layer Auto-Router:**
  - **Layer 1 (`vpa-memory`, 0ms):** Looks up normalized VPA in `state.merchantMemory`.
  - **Layer 2 (`mcc-code`, 0ms):** Maps ISO 18245 `mc` parameter to an `ExpenseCategory` via `MCC_CATEGORY_MAP`, then matches a user Salary Card.
  - **Layer 3 (`needs-ai`):** Calls `POST /api/ai/classify-merchant` with payee name, VPA, and user's card names; defaults gracefully to `Essentials`/first card on error.
- **Checkout & Handoff:**
  - User confirms or overrides the target Salary Card, enters amount in ₹, toggles `Need` vs. `Impulse`, and optionally enables **Split Bill with Friends (Udhaar)** (with `50/50` preset).
  - Deducts `netShare = total - splitOwed` from the selected Salary Card, records `splitOwed` if enabled, persists `vpa -> cardId` in `merchantMemory`, awards `+20 XP`, triggers low-balance alert checks, generates a scannable `upi://pay` QR image via `qrcode` (for desktop users), and automatically navigates to the `upi://pay` deep link on mobile user agents.

### 3.4 AI Quick Drop (`AiDropTab`)
Provides 4 sub-modes for fast expense logging (plus a direct link to `StatementImportModal`):
1. **Text & Voice (`ai-text`, +25 XP):** Accepts Hinglish/English multi-expense text (e.g., *"Paid 450 on Swiggy for biryani and 120 for Uber auto"*), live voice dictation via browser Web Speech API (`en-IN`), and one-tap Hinglish sample chips. Calls `POST /api/ai/parse-expenses` and renders editable draft rows (title, ₹ amount, category, Salary Card, Need/Impulse, Split Bill) before confirming.
2. **Receipt / UPI Scan (`ai-receipt`, +40 XP):** Drag-and-drop or file-picker upload for PNG/JPEG/WebP receipt or GPay/PhonePe/Paytm screenshots. Also auto-ingests images forwarded from the OS Share Sheet via `/share-target` Service Worker cache. Calls `POST /api/ai/scan-receipt`.
3. **Order / SMS Paste (`order-paste`, +25 XP):** Paste bank debit SMS alerts or Swiggy/Zomato/Blinkit/Zepto order confirmations (including incoming OS shared text via Web Share Target). Calls `POST /api/ai/parse-expenses` with `mode: 'order-paste'`.
4. **Manual (`manual`, +10 XP):** Offline-ready form with title, ₹ amount, category, Salary Card, Need/Impulse toggle, and optional Split Bill (Udhaar). Validated via `validateManualExpense`.

### 3.5 Bank Statement Importer (`StatementImportModal`)
- Accepts `.csv`, `.txt`, and `.pdf` bank statements (HDFC, ICICI, SBI, Axis, etc.) or loads a built-in 10-row sample HDFC CSV (`SAMPLE_INDIAN_BANK_STATEMENT`).
- Calls `POST /api/ai/parse-statement` to clean messy UPI narrations into readable merchant names, ignore credit/salary/refund rows, auto-map each debit to a user Salary Card, and surface **Silent Subscription Leaks** (merchant, monthly amount, annualized yearly drain).
- Users check/uncheck rows, reassign Salary Cards if desired, and bulk-confirm (`+100 XP`).

### 3.6 Summary & Analytics (`SummaryTab`)
- Displays 4 KPI summary cards (Total Spent, Avg Daily Spend, Impulse Share, Projected Month-End Spend).
- **Salary Card Balances:** Visual status breakdown across every Salary Card showing spent/allocated, remaining amount, and status badges.
- **Category Breakdown:** Sorted list of spending categories with proportional dot bars, transaction counts, and percentages.
- **Need vs. Impulse Split & Top Spending Drivers:** Compares essential vs. impulse rupee totals and highlights the top transactions of the month.

### 3.7 Savings Quests & Gamification (`QuestsTab`)
- **Level & XP System:** 5 progression tiers from **Lvl 1 Broke Fresher (0 XP)** to **Lvl 5 Wealth Legend (2,000+ XP)**, displayed in `HeaderBar` and `RoastCardTab`.
- **Quest Lifecycle:** Seeded with 3 default quests (`Zero-Impulse Food Streak`, `Daily Tracker Habit`, `Weekend Cap Challenge`). Users increment/decrement check-ins (`+` / `-`) and claim completed quests (`+XP` and `+1` streak day).
- **AI Custom Quests:** Clicking `Generate Personalized AI Quests` calls `POST /api/ai/analyze-finances` to generate 2 tailored challenges based on actual spending leaks; users can `Accept Quest` to add them to Active Quests.

### 3.8 Money Vibe Report / Roast Card (`RoastCardTab`)
- Displays a live 9:16 Milanese Studio Story Card preview containing user name, level, AI-generated **Spending Archetype**, 3-metric strip (`Streak`, `Impulse %`, `Safe / Day`), dot-matrix Impulse Meter, **The Reality Check** roast summary, and **Smart Money Tweak**.
- Actions: `Refresh AI Analysis`, `Copy Summary` (formatted text for WhatsApp/Stories via Clipboard API), `Download Card` (client-side HTML5 Canvas 1080×1920 PNG render matching the active Light/Dark theme via `downloadRoastCardPng`), and quick-accept buttons for AI-suggested quests.

### 3.9 AI Personal Bestie Low-Balance Alerts (`LowBalanceIslandAlert` & `NotificationsDrawer`)
- **Trigger Policy:** Automatically evaluates affected Salary Cards whenever an expense is logged, scanned, or bulk-imported. Fires when a card's remaining balance drops below `20%` of allocated budget OR below `₹300` (tier `20pct`), and fires a second urgent alert if it crosses below `5%` or `₹0` (tier `5pct`).
- **Anti-Spam Cooldown:** Tracks `cardId_YYYY-MM_tier` in `localStorage['brokenomore_alerted_cycles']` so each card/tier alerts at most once per calendar month.
- **Message Generation:** Calls `POST /api/ai/low-balance-nudge` with the last 8 transactions in that category so Gemini crafts a specific, witty bestie nudge (≤ 32 char title, ≤ 115 char message). Immediately falls back to a deterministic category/keyword-aware client roast bank (`generateFallbackLowBalanceNudge`) if offline or rate-limited.
- **Presentation & Actions:** Renders a floating Dynamic Island toast (`LowBalanceIslandAlert`) with `Cover Card` (opens `CoverTransferModal`) and `Dismiss` actions, logs alerts into the persistent `NotificationsDrawer` (max 25 items, unread badge on the header Bell icon), and optionally dispatches native browser push notifications when the user enables them in `SettingsModal`.

### 3.10 Cover Transfer & Settings (`CoverTransferModal`, `SettingsModal`, `HeaderBar`)
- **Cover Transfer (`CoverTransferModal`):** Reallocates budget (`allocatedAmount`) from any card with positive remaining funds to a depleted or negative card while keeping total allocated salary constant.
- **Theme Switch (`ThemeHardwareSwitch`):** Toggles Light (*Milanese Chalk, Leaf Green & Fig*) and Dark (*Aubergine, Midnight Fig & Fresh Pistachio*) modes with FOUC prevention via an inline `<head>` script.
- **Settings (`SettingsModal`):** Profile editor (name, salary, savings goal), PWA install trigger (`PWAInstallButton` with native `beforeinstallprompt` + iOS Safari guide), native push alert opt-in toggle, JSON backup download (`brokenomore-backup-YYYY-MM-DD.json`), validated JSON backup restore (`validateBackupPayload`), Salary Card wizard shortcut, and demo data reset.

---

## 4. Non-Functional Requirements

### 4.1 Responsiveness & Mobile-First Ergonomics
- **Viewport Shell:** Constrained to `max-w-[430px] mx-auto min-h-[100dvh] overflow-x-hidden` to deliver a native mobile app feel across 360px–430px phones and centered desktop browsers.
- **Touch & Gesture Physics:** Implements thumb-tracking specular glass taps (`liquidTapProps` setting `--tap-x`/`--tap-y` radial highlights and optional `navigator.vibrate`), `@media (hover: hover)` isolation so hover styles never stick on touchscreens, safe-area inset handling (`env(safe-area-inset-bottom)`), `pb-32` bottom clearance above the floating dock, and `prefers-reduced-motion` support in CSS and `HardwarePrimitives`.
- **Accessibility:** Semantic landmarks (`<header>`, `<main>`, `<nav>`), ARIA roles (`dialog`, `tablist`, `progressbar`, `switch`, `status`, `alert`), keyboard swipe support (`ArrowLeft`/`ArrowRight` on carousel), and `sr-only` labels on inputs.

### 4.2 Client-Side Performance & Offline Readiness
- **Zero-Latency Local Reads/Writes:** All balances, stats, sparklines, and filters compute synchronously in memory (`useMemo`) against `localStorage`-persisted state.
- **On-Demand Heavy Modules:** `html5-qrcode` is dynamically imported (`await import('html5-qrcode')`) only when the user activates Camera or Gallery QR scanning.
- **PWA & Caching:** Configured via `vite-plugin-pwa` with Workbox precaching (`**/*.{js,css,html,ico,png,svg,woff2}`), CacheFirst Google Fonts runtime caching (365 days), and offline status banner (`OfflineIndicator`). Manual expense logging, card transfers, rollover, Udhaar settlement, and fallback low-balance nudges work offline.

### 4.3 Data Persistence & Privacy
- **Local-First Storage:** All financial transactions, salary figures, card allocations, merchant VPA memory, and alert history live solely in the user's browser `localStorage` (and ephemeral Cache Storage for Web Share Target payloads).
- **Stateless AI Proxy:** The Express backend holds zero databases and stores zero user records; it proxies request payloads to Google Gemini using the server-side `GEMINI_API_KEY` environment variable and returns structured JSON.

### 4.4 Error Handling & Resilience
- **Structured Backend Errors:** Every `/api/*` failure returns consistent JSON `{ error, code, retryable }` with HTTP codes `400` (`BAD_REQUEST` / `BAD_JSON`), `403` (`INVALID_API_KEY`), `404` (`NOT_FOUND`), `413` (`PAYLOAD_TOO_LARGE` > 18MB), `429` (`RATE_LIMITED`), `502` (`MODEL_UNAVAILABLE`), `503` (`MISSING_API_KEY`), and `500` (`GEMINI_ERROR`).
- **Client Resilience:** Corrupt or legacy `localStorage` payloads fall back safely via migration and sanitization (`loadAppState`), backup imports validate full schema integrity (`validateBackupPayload`), and AI failures display contextual inline alerts or deterministic fallbacks (e.g., Layer-3 UPI defaults to `Essentials`; low-balance nudges fall back to local roast bank).

---

## 5. Current Scope & Limitations

1. **Client-Side Local Storage Only (No Cloud Sync or User Auth):** There is no backend database, user authentication, or cross-device synchronization. Clearing browser site data deletes financial records unless the user exports a JSON backup from Settings.
2. **No Direct Bank / NPCI Integration:** UPI `Scan & Pay` hands off payment via standard `upi://pay` deep links (and desktop QR codes) after logging the deduction locally; the app cannot verify whether the user completed or cancelled the transfer inside GPay/PhonePe/Paytm.
3. **AI Features Require Network & Server API Key:** Natural-language parsing, receipt vision scanning, bank statement parsing, Layer-3 merchant classification, affordability checks, roast analysis, and AI-generated bestie nudges require connectivity to `/api/ai/*` and a valid server-side `GEMINI_API_KEY`.
4. **Single-Currency & Single-Month Focus:** All monetary calculations assume Indian Rupees (`INR`, integer-rounded via `en-IN` formatting). Dashboard stats, card balances, and burn-rate sparklines scope strictly to the current calendar month (`YYYY-MM`), although older transactions remain stored in state and Udhaar receivables track across all transactions.
5. **Browser API Dependencies:** Voice dictation depends on `SpeechRecognition` / `webkitSpeechRecognition` (primarily Chromium-based browsers), live QR camera scanning requires camera permissions over HTTPS, Web Share Target requires installing the PWA on supported platforms (Android Chrome), and native push notifications require browser `Notification` permission and an open/active window context (no Web Push VAPID server).
6. **Legacy Metadata Naming:** `metadata.json` currently retains the original project identifier `"name": "CoinQuest AI"` (while `index.html`, `vite.config.ts` PWA manifest, and UI copy consistently present **BrokeNoMore**).
