# BrokeNoMore — Product Requirements Document (PRD)

## 1. Project Overview & Problem Statement

### 1.1 Overview
**BrokeNoMore** is a full-stack, mobile-first Progressive Web App (PWA) for personal finance, salary envelope budgeting, UPI auto-routing, statistical cash-flow forecasting, and AI-powered expense intelligence built for Indian young adults and students (INR `₹`). It combines an Apple Liquid Glass tactile mobile UI with an Express.js + MongoDB/Mongoose backend and a Retrieval-Augmented Generation (RAG) pipeline backed by Google Gemini 2.5 Flash (`gemini-2.5-flash`) with deterministic rule-based fallbacks.

### 1.2 Problem Statement
Young salaried professionals and college students in India execute the vast majority of daily spending via UPI apps (Google Pay, PhonePe, Paytm) and quick-commerce apps (Swiggy, Zomato, Blinkit, Zepto, Uber). Traditional banking apps and spreadsheets fail them across four areas:
1. **Mental Accounting Breakdown:** Pooling rent, groceries, dining, travel, and savings into one checking account causes unintentional overspending before payday.
2. **Split-Bill (*Udhaar*) Distortion:** Paying group bills inflates personal spend metrics and makes friend receivables easy to forget.
3. **Zero Forward-Looking Guardrails:** Static ledgers show past totals rather than projecting whether a hypothetical purchase pushes an envelope into end-of-cycle deficit at the user's actual daily burn rate.
4. **High Logging Friction & Hidden Drains:** Manual entry leads to drop-off, while abnormal single-category spikes and recurring auto-debit subscriptions silently drain monthly cash flow.

---

## 2. Target Users & User Stories

### 2.1 Target Personas
- **Early-Career Salaried Professionals (India, ₹30,000–₹1,20,000/month):** High daily UPI velocity, frequent food/coffee/commute transactions, multiple OTT/SaaS auto-debits, aiming to protect a monthly savings target.
- **College Students & Interns (₹10,000–₹30,000/month):** Fixed pocket money or stipend, frequent friend bill splits (*Udhaar*), sensitive to mid-month cash crunches.

### 2.2 Core User Stories

#### Salary Envelopes ("Salary Cards")
- **US-01:** As a user, I can configure my monthly salary, ring-fenced savings target, and 2–6 dedicated Salary Envelopes via a 3-step onboarding wizard with Smart % Split or Equal Split so every rupee has a clear purpose.
- **US-02:** As a user, I can swipe a tactile single-card carousel (`SalaryCardCarousel`), inspect each envelope's remaining balance and LED utilization bar, reallocate funds between envelopes (`CoverTransferModal`), and sweep unspent positive balances to my Savings Vault on payday (`Payday Rollover`) without double-sweeping in the same cycle.
- **US-03:** As a user, I can tap **Scan & Pay** to decode merchant UPI QRs (camera, gallery, or paste) and auto-route payments to the right Salary Envelope via a 3-layer router (VPA memory → ISO 18245 MCC code → Gemini AI) before handing off to `upi://pay`.

#### Udhaar (Split-Bill) Tracking
- **US-04:** As a user, when paying a shared bill via Scan & Pay, AI Quick Drop, or swiping left on any transaction row (`SwipeableTransactionRow`), I can specify the friend's share (`splitOwed`) so my envelope only deducts my true net personal share (`total - splitOwed`).
- **US-05:** As a user, I can view all pending friend receivables in the collapsible **Udhaar Tracker** on the Dashboard and mark them settled (`+15 XP`) once reimbursed without distorting my envelope balances.

#### What-If Affordability & Statistical Cash-Flow Forecasting
- **US-06:** As a user, I can ask natural-language affordability questions (*"Can I afford ₹3,500 concert tickets right now?"*) in `AffordabilityBar` and immediately see both an AI verdict (`Yes` / `Tight` / `No`) and a live **Statistical Cash-Flow Forecast** displaying my daily burn rate, remaining days until payday, target envelope end-of-cycle balance before vs. after purchase, and safe daily spend impact.
- **US-07:** As a user, when a purchase verdict is `Tight`, `No`, or above ₹1,500, I can freeze it in the **24-Hour Impulse Cool-Off Vault** and earn `+50 XP` if I skip it.

#### AI Alerts, Parsing & Anomaly Detection
- **US-08:** As a user, whenever a Salary Envelope drops below 20% or ₹300 (or critically below 5%/₹0), I receive a witty, non-spammy **AI Personal Bestie Low-Balance Alert** (`LowBalanceIslandAlert` + `NotificationsDrawer`) grounded in my recent purchases in that envelope, with a one-tap `Cover Card` action.
- **US-09:** As a user, I can log expenses via Hinglish text/voice (`en-IN`), receipt/UPI screenshot vision scan, order/SMS paste, Web Share Target, or CSV/TXT/PDF bank statement upload (`StatementImportModal`)—with automated data-cleaning that strips malformed dates/amounts and deduplicates entries before insertion.
- **US-10:** As a user, I can inspect multi-timeframe spending distributions, a **Rolling-Average Anomaly Detector** flagging transactions exceeding `2×` their rolling category average, and a **Recurring Subscription-Leak Detector** surfacing identical-amount charges across billing cycles inside `SummaryTab`.
- **US-11:** As a user, I can build savings habits through **Savings Quests**, streaks, XP levels (Lvl 1–5), and a downloadable 1080×1920 **Money Vibe Roast Card** (`RoastCardTab`).

---

## 3. Functional Requirements

| Area | Requirement | Implementation Reference |
|---|---|---|
| **Envelope Budgeting** | Support 2–6 custom Salary Envelopes, strict `allocated + savings <= salary` validation, card-to-card transfers, and idempotent monthly Payday Rollover. | `OnboardingWizardModal.tsx`, `SalaryCardCarousel.tsx`, `CoverTransferModal.tsx`, `src/utils/finance.ts` |
| **UPI Auto-Router** | 3-layer resolution: Layer 1 VPA memory (`0ms`), Layer 2 ISO 18245 MCC map (`0ms`), Layer 3 Gemini classification + rule fallback; `upi://pay` deep link & desktop QR handoff. | `ScanPayModal.tsx`, `src/utils/upi.ts`, `POST /api/ai/classify-merchant` |
| **RAG + Gemini 2.5 Flash Guardrails** | Retrieve live recent transactions, active envelopes, and Udhaar balances from MongoDB (or structured client context) prior to Gemini calls; enforce runtime JSON schema validation, 18s timeouts, and deterministic rule-based fallbacks. | `server/services/ragContext.ts`, `server/services/aiGuardrails.ts`, `server/services/ruleFallbacks.ts`, `server.ts` |
| **MongoDB CRUD & Aggregation** | JWT-authenticated `User`, `Envelope`, `Transaction`, and `Udhaar` persistence plus `$facet` aggregation endpoint computing daily, weekly, monthly distributions and envelope utilization. | `server/db/models.ts`, `server/routes/authRoutes.ts`, `server/routes/financeRoutes.ts`, `server/services/analyticsEngine.ts` |
| **Data-Cleaning Guardrails** | Validate/normalize ISO dates, reject non-positive/NaN amounts and empty merchants, and reject duplicate `(date, normalizedMerchant, amount)` entries using SHA-256 `dedupeHash`. | `server/services/aiGuardrails.ts`, `StatementImportModal.tsx`, `POST /api/transactions` |
| **Cash-Flow Forecasting** | Compute daily burn rate, days remaining until payday, projected end-of-cycle balance before/after purchase, and safe daily spend delta. | `server/services/analyticsEngine.ts`, `src/utils/analytics.ts`, `AffordabilityBar.tsx` |
| **Anomaly & Leak Detection** | Flag transactions exceeding `2×` rolling category average and cluster identical-amount/merchant charges across cycles as recurring subscription leaks. | `server/services/analyticsEngine.ts`, `src/utils/analytics.ts`, `SummaryTab.tsx`, `POST /api/analytics/anomalies` |
| **Gamification & Export** | 5-tier XP level system, streaks, default + AI custom quests, 9:16 HTML5 Canvas PNG Roast Card export, and validated JSON backup/restore. | `QuestsTab.tsx`, `RoastCardTab.tsx`, `SettingsModal.tsx`, `src/utils/cardExport.ts` |

---

## 4. Non-Functional Requirements

1. **Mobile-First Ergonomics & Theme Fidelity:** Single-column mobile viewport (`max-w-[430px]`), Light (*Milanese Chalk & Pistachio*) and Dark (*Midnight Fig & Fresh Pistachio*) theme switching with FOUC prevention, Apple Liquid Glass thumb-tracking specular tap physics (`liquidTapProps`), `@media (hover: hover)` isolation, and `prefers-reduced-motion` compliance.
2. **Fault Tolerance & Graceful Degradation:** Zero UI crashes on Gemini API errors, rate limits, timeouts (18s guard), malformed JSON, or unconfigured `MONGODB_URI`. Every `/api/ai/*` endpoint falls back deterministically to rule-based computation, and local-first `localStorage` keeps the app usable offline as an installable PWA.
3. **Security & Data Integrity:** Server-side `GEMINI_API_KEY` and `MONGODB_URI` isolation, `scrypt` password hashing with timing-safe verification, HS256 JWT Bearer authentication held strictly in JS memory on the client, strict `userId` ownership filters on every MongoDB query/aggregation, and NoSQL operator (`$` / `.`) rejection.
4. **Deployment Performance:** Stateless Express app wrapped cleanly in `api/index.ts` for Vercel serverless cold starts with cached Mongoose connection pooling and Vite static asset CDN serving.

---

## 5. Success Metrics & Current Scope

### 5.1 Product & Engineering Success Metrics
- **AI Reliability Rate:** 100% structured JSON response availability across all 7 `/api/ai/*` routes (via Gemini 2.5 Flash + schema validation + deterministic fallbacks).
- **Statement Import Hygiene:** 0 duplicate or malformed-date/negative-amount rows committed to state/database (`validationAudit` surfaced to user).
- **UPI Routing Speed:** Sub-1ms envelope resolution for repeat merchants (Layer 1 VPA memory) and MCC-tagged QRs (Layer 2).
- **Budget Adherence Signals:** Reduction in impulse spend ratio (`stats.impulseRatioPercent`), increase in Cool-Off Vault skips (`+50 XP`), and positive Payday Rollover sweeps into `savingsVault`.
- **Anomaly & Leak Coverage:** Automated detection of 100% of single-category transactions exceeding `2×` their rolling average and recurring identical-amount monthly subscriptions.

### 5.2 Current Scope & Limitations
- **Hybrid Local + Cloud Persistence:** Local-first browser `localStorage` operates immediately with seeded demo data; full MongoDB CRUD, JWT account sync, and MongoDB `$facet` aggregations activate automatically when `MONGODB_URI` is configured in server environment secrets.
- **UPI Payment Verification:** `Scan & Pay` initiates standard `upi://pay` deep links and desktop QRs after recording the envelope deduction locally; direct NPCI/bank settlement webhooks are outside current scope.
- **Browser API Capabilities:** Voice dictation relies on Web Speech API (`en-IN`), live QR scanning requires camera permissions over HTTPS, and Web Share Target requires PWA installation on supported mobile OS browsers.
