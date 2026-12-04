# BrokeNoMore — High-Level Design (HLD)

## 1. System Architecture Overview

BrokeNoMore follows a **local-first, stateless-BFF (Backend-for-Frontend) SPA/PWA architecture**. All user financial data is owned and persisted exclusively in the browser (`localStorage` + Cache Storage), while a lightweight Express server exposes stateless `/api/*` endpoints that securely invoke Google Gemini (`gemini-2.5-flash`) using a server-side `GEMINI_API_KEY` without exposing secrets to the browser.

In local development, Express mounts Vite's middleware directly on port `3000`. In production on Vercel, static assets are served from `dist/` and all `/api/*` requests are routed to a single Vercel Serverless Function (`api/index.ts`) wrapping the same Express app.

```text
+-----------------------------------------------------------------------------------+
|                              USER DEVICE / BROWSER                                |
|                                                                                   |
|  +-----------------------------------------------------------------------------+  |
|  |  React 19 SPA (Vite + Tailwind CSS v4, max-w-[430px] Mobile Shell)          |  |
|  |                                                                             |  |
|  |  [App.tsx Root State Hub]                                                   |  |
|  |    |-- UI Tabs: DashboardTab | SummaryTab | AiDropTab | QuestsTab | Roast   |  |
|  |    |-- Modals:  ScanPay | Onboarding | CoverTransfer | StatementImport |    |  |
|  |    |            Settings | NotificationsDrawer                              |  |
|  |    |-- Overlays: LowBalanceIslandAlert | ToastBanner | OfflineIndicator     |  |
|  |    |-- Hooks:   useTheme | usePWAInstall | useOnlineStatus                  |  |
|  |    '-- Domain Utils: finance | upi | analytics | lowBalanceAlerts |         |  |
|  |                      cardExport | liquidGlass | storage                     |  |
|  +--------------------------+-------------------------+------------------------+  |
|                             |                         |                           |
|                             v                         v                           |
|  +-----------------------------------+   +-------------------------------------+  |
|  | Browser Storage & Web APIs        |   | PWA Service Worker (Workbox +       |  |
|  | - localStorage (state, theme,     |   | public/share-target-sw.js)          |  |
|  |   nudge history, cooldowns, push) |   | - Precaches dist/ shell & fonts     |  |
|  | - Web Speech API (en-IN)          |   | - Intercepts POST /share-target     |  |
|  | - BarcodeDetector / html5-qrcode  |   | - Stashes payloads in Cache Storage |  |
|  | - HTML5 Canvas (1080x1920 PNG)    |   |   ('brokenomore-share-target-v1')   |  |
|  | - Notification API / upi://pay    |   +-------------------------------------+  |
|  +-----------------------------------+                                            |
+---------------------------------------+-------------------------------------------+
                                        | HTTPS JSON (fetch via src/services/geminiService.ts)
                                        v
+-----------------------------------------------------------------------------------+
|                        DEPLOYMENT / RUNTIME LAYER                                 |
|                                                                                   |
|  Local Dev (npm run dev):               Vercel Production (vercel.json):          |
|  tsx server.ts (port 3000)              /api/(.*) -> api/index.ts (30s timeout)   |
|  Express API + Vite middlewareMode      /(.*)     -> dist/index.html (CDN SPA)    |
|                                                                                   |
|  +-----------------------------------------------------------------------------+  |
|  | Express 4 API App (createApiApp() in server.ts, 18MB JSON limit)            |  |
|  |                                                                             |  |
|  |  GET  /api/health                  -> Health & AI config check              |  |
|  |  POST /api/ai/parse-expenses       -> Hinglish text / order-SMS extraction  |  |
|  |  POST /api/ai/scan-receipt         -> Multimodal receipt/UPI screenshot OCR |  |
|  |  POST /api/ai/classify-merchant    -> Layer-3 UPI VPA/payee routing         |  |
|  |  POST /api/ai/parse-statement      -> CSV/TXT/PDF bank statement + leaks    |  |
|  |  POST /api/ai/affordability-check  -> Live What-If affordability verdict     |  |
|  |  POST /api/ai/analyze-finances     -> Roast archetype + 2 custom quests     |  |
|  |  POST /api/ai/low-balance-nudge    -> Personal Bestie low-balance alert     |  |
|  +-------------------------------------+---------------------------------------+  |
+----------------------------------------+------------------------------------------+
                                         | @google/genai SDK (process.env.GEMINI_API_KEY)
                                         v
+-----------------------------------------------------------------------------------+
|                     GOOGLE GEMINI API (gemini-2.5-flash)                          |
|  Strict JSON Schema structured outputs (responseMimeType: "application/json")     |
+-----------------------------------------------------------------------------------+
```

---

## 2. Tech Stack & External Dependencies

All packages below are taken directly from `/package.json`.

### 2.1 Runtime Dependencies
| Package | Version | Purpose in Codebase |
|---|---|---|
| `react` / `react-dom` | `^19.0.1` | Core UI rendering and component state management |
| `express` | `^4.21.2` | Backend HTTP server and `/api/*` REST router (`server.ts`, `api/index.ts`) |
| `@google/genai` | `^2.4.0` | Official Google GenAI TypeScript SDK (`GoogleGenAI`, `Type` schemas) calling `gemini-2.5-flash` |
| `html5-qrcode` | `^2.3.8` | Live rear-camera UPI QR scanning and fallback gallery QR image decoding (dynamically imported) |
| `qrcode` | `^1.5.4` | Generates scannable PNG data-URL `upi://pay` QR codes for desktop checkout handoff |
| `lucide-react` | `^0.546.0` | Crisp stroke icon library used across navigation, cards, modals, and status pills |
| `motion` | `^12.23.24` | Installed motion dependency in `package.json` (UI currently uses CSS transitions/keyframes, `requestAnimationFrame`, and `IntersectionObserver` in `HardwarePrimitives.tsx` and `index.css`) |
| `dotenv` | `^17.2.3` | Loads `.env` variables (`GEMINI_API_KEY`, `PORT`) on server startup (`import 'dotenv/config'`) |

### 2.2 Build, Styling & Development Tooling
| Package | Version | Purpose in Codebase |
|---|---|---|
| `vite` | `^8.3.0` | Frontend bundler, dev middleware (`middlewareMode: true`), and production static build |
| `@vitejs/plugin-react` | `^6.1.1` | React Fast Refresh / JSX compilation in Vite |
| `tailwindcss` / `@tailwindcss/vite` | `^4.3.3` | Utility-first styling (`@import "tailwindcss";` + custom `@variant dark` and CSS variables in `src/index.css`) |
| `vite-plugin-pwa` | `^2.0.0` | Generates PWA manifest, registers Workbox Service Worker, and imports `/public/share-target-sw.js` |
| `typescript` | `^7.0.2` | Static typing across client, server, and tests (`npm run lint` runs `tsc --noEmit`) |
| `tsx` | `^4.21.0` | TypeScript runtime for local full-stack dev (`tsx server.ts`) and Node test runner |
| `@types/express`, `@types/node`, `@types/qrcode` | `^4.17.21` / `^22.14.0` / `^1.5.6` | Type definitions |
| `autoprefixer`, `esbuild` | `^10.4.21` / `^0.25.0` | CSS prefixing / JS bundling support |

### 2.3 External Fonts & Browser APIs
- **Google Fonts:** `Space Grotesk`, `IBM Plex Sans`, and `IBM Plex Mono` loaded in `index.html` and cached via Workbox `CacheFirst` rules.
- **Native Browser APIs:** `localStorage`, `CacheStorage`, `ServiceWorker`, `BeforeInstallPromptEvent`, `Notification`, `SpeechRecognition`/`webkitSpeechRecognition`, `BarcodeDetector`, `navigator.clipboard`, `navigator.vibrate`, `IntersectionObserver`, `HTMLCanvasElement`, and `upi://pay` protocol deep links.

---

## 3. Client-Side Data Flow & State Management

BrokeNoMore intentionally avoids Redux, Zustand, or React Router in favor of a **single centralized root state container in `src/App.tsx`** with unidirectional data flow.

### 3.1 Root State Architecture
1. **Primary Financial State (`state: AppState`):**
   - Initialized synchronously via `useState<AppState>(() => loadAppState())`.
   - Automatically persisted to `localStorage['brokenomore_state_v2']` via `useEffect(() => saveAppState(state), [state])`.
   - Contains: `profile`, `cards`, `merchantMemory`, `transactions`, `quests`, `aiAnalysis`, and `coolOffItems`.
2. **Derived Computations (`useMemo`):**
   - `currentMonthTxs` ← `getCurrentMonthTransactions(state.transactions)`
   - `stats` ← `calculateBudgetStats(state.profile, currentMonthTxs)`
   - `cardBalances` ← `calculateCardBalances(state.cards, currentMonthTxs, currentMonthRollovers)`
   - `levelInfo` ← `calculateLevelInfo(state.profile.xp)`
   - `unspentRolloverPreview` ← `calculateUnspentRolloverTotal(cardBalances)`
   - `readyQuestsCount` ← active quests where `progress >= target`
   - `unreadAlertsCount` ← alerts in `alertHistory` where `!read`
3. **Ephemeral UI & Navigation State:**
   - `activeTab: TabId` (`'dashboard' | 'summary' | 'ai-drop' | 'quests' | 'roast'`)
   - Modal visibility toggles (`isSettingsOpen`, `isOnboardingOpen`, `isScanPayOpen`, `isStatementImportOpen`, `isNotificationsOpen`, `coverTargetCardId`, `scanPayCardId`)
   - Async AI loading/error state (`isAnalyzingAi`, `aiError`), incoming share payloads (`sharedReceiptFile`, `sharedTextPayload`), active toast (`toast: ToastMessage | null`), and active low-balance Dynamic Island alert (`activeAlert: LowBalanceAlertItem | null`).
4. **Independent Specialized Hooks:**
   - `useTheme()` manages `light | dark` mode, DOM `.dark` class, `<meta name="theme-color">`, and `localStorage['brokenomore_theme']`.
   - `usePWAInstall()` & `useOnlineStatus()` manage installability prompts, iOS detection, and online/offline listeners.

### 3.2 Unidirectional Mutation Flow
```text
User Action (Component)
   │
   ▼
Callback Prop -> Handler in App.tsx (e.g., handleCompleteScanPay, handleAddExpenses)
   │
   ├── 1. Pure domain update (setState(prev => ...)) -> syncs to localStorage
   ├── 2. Toast feedback (showToast with optional 5s Undo callback)
   └── 3. Side-effect trigger (checkAndTriggerLowBalanceAlerts)
            │
            ├── Evaluates thresholds (<20% or <₹300; <5% or <=₹0)
            ├── Checks monthly cooldown map (localStorage)
            ├── Calls /api/ai/low-balance-nudge (or instant local fallback)
            └── Updates alertHistory + displays LowBalanceIslandAlert + optional Push
```

---

## 4. Persistence & Storage Strategy

BrokeNoMore uses **zero server-side databases**. All persistence is client-side:

| Storage Mechanism | Key / Cache Name | Data Stored | Lifecycle & Limits |
|---|---|---|---|
| `localStorage` | `brokenomore_state_v2` | Serialized `AppState` JSON (profile, cards, merchant VPA memory, transactions, quests, AI analysis, cool-off items) | Persists across reloads/sessions. Auto-migrated from legacy key `coinquest_ai_state_v1` on first load. Exportable/restorable via Settings JSON backup. |
| `localStorage` | `coinquest_ai_state_v1` | Legacy v1 app state (read-only fallback) | Migrated into `brokenomore_state_v2` by `loadAppState()` if v2 is absent; cleared on full storage reset. |
| `localStorage` | `brokenomore_theme` | `'light'` or `'dark'` | Read synchronously by inline script in `index.html` before React mounts to eliminate theme flash (FOUC). |
| `localStorage` | `brokenomore_alerted_cycles` | JSON map `{ "${cardId}_${YYYY-MM}_${20pct|5pct}": true }` | Prevents duplicate low-balance alerts for the same card & severity tier within the same calendar month. |
| `localStorage` | `brokenomore_nudge_history_v1` | JSON array of `LowBalanceAlertItem[]` (capped at 25 newest entries) | Powers `NotificationsDrawer` and HeaderBell unread badge. |
| `localStorage` | `brokenomore_push_alerts_enabled` | `'true'` or `'false'` | User opt-in flag for native browser `Notification` dispatch alongside in-app Dynamic Island alerts. |
| `CacheStorage` | `brokenomore-share-target-v1` | Ephemeral `/shared-receipt-payload` (binary image) or `/shared-text-payload` (text) | Written by `/public/share-target-sw.js` during `POST /share-target`, read once on mount by `App.tsx`, and immediately deleted after consumption. |
| `CacheStorage` (Workbox) | Precache + `google-fonts-cache` + `gstatic-fonts-cache` | Static app shell (`js/css/html/svg/png/woff2`) and Google Fonts | Auto-updated via `registerType: 'autoUpdate'`; fonts cached `CacheFirst` up to 365 days. |

---

## 5. External Integrations & Deployment Architecture

### 5.1 Google Gemini API Integration
- **SDK & Model:** `@google/genai` (`GoogleGenAI`) targeting `MODEL_NAME = 'gemini-2.5-flash'`.
- **Security Boundary:** `GEMINI_API_KEY` is read strictly on the server via `process.env.GEMINI_API_KEY` (never exposed as `VITE_*`). All 7 AI endpoints enforce strict JSON Schema (`responseMimeType: 'application/json'` + `responseSchema`) so responses conform deterministically to TypeScript types.
- **Input Sanitization & Guardrails:**
  - Request body capped at `18mb` for PDF/receipt base64 payloads.
  - Text parsing truncated to `4,000` chars; statement CSV/TXT truncated to `24,000` chars; financial analysis slices last `35` transactions; low-balance nudge slices last `8` transactions in that category.
  - MIME types strictly allowlisted (`image/png`, `image/jpeg`, `image/webp` for receipts; `application/pdf` for PDF statements).
  - Centralized `classifyGeminiError()` translates quota (`429`), auth (`403`), model (`502`), and missing-key (`503`) failures into clean user-facing JSON errors.

### 5.2 UPI Ecosystem Integration (Client-Side)
- **Inbound:** Parses standard NPCI `upi://pay?pa=...&pn=...&mc=...&am=...` QR payloads or bare VPAs via camera (`html5-qrcode`), image upload (`BarcodeDetector` / `html5-qrcode`), or manual paste.
- **Outbound:** Generates standards-compliant `upi://pay` deep links (`pa`, `pn`, `am`, `cu=INR`, `tn`) and desktop-scannable QR PNG data URLs (`qrcode`) so users complete actual money transfers inside Google Pay, PhonePe, or Paytm.

### 5.3 Deployment Architecture (Local vs. Vercel vs. Standalone Node)
- **Local Development (`npm run dev` -> `tsx server.ts`):**
  - Condition: `!process.env.VERCEL && process.env.NODE_ENV !== 'production'`.
  - Runs Express on `0.0.0.0:3000` with Vite mounted via `createViteServer({ server: { middlewareMode: true, hmr: false }, appType: 'spa' })`.
- **Vercel Production (`vercel.json` + `api/index.ts`):**
  - Build command: `npm run build` (`vite build` outputs static bundle + PWA assets to `dist/`).
  - Serverless function: `api/index.ts` re-exports the default Express `app` from `../server` with `maxDuration: 30` seconds.
  - Rewrites order:
    1. `/api/(.*)` → `/api/index.ts` (guarantees JSON responses for `/api/health` and `/api/ai/*`, never SPA HTML)
    2. `/((?!api(?:/|$)).*)` → `/index.html` (SPA client fallback)
  - Note: In `server.ts`, Vite middleware and `app.listen()` are skipped when `process.env.VERCEL` is set, preventing cold-start crashes.
- **Standalone Production Node (`NODE_ENV=production` without `VERCEL`):**
  - `server.ts` serves static files from `dist/` and falls back to `dist/index.html` for non-API routes on `process.env.PORT || 3000`.

### 5.4 PWA & Web Share Target Flow
- `vite-plugin-pwa` generates the Web App Manifest (`standalone` display, `portrait-primary`, theme `#FAF8F5`, maskable & standard icons, `share_target` pointing to `POST /share-target` with `multipart/form-data` accepting `image/*` files and `title`/`text`/`url`).
- Workbox injects `importScripts: ['/share-target-sw.js']`. When a user shares a GPay/PhonePe screenshot or Swiggy SMS into the installed BrokeNoMore PWA, `share-target-sw.js` intercepts the `POST`, caches the payload in `brokenomore-share-target-v1`, and redirects (`303`) to `/?share_target=receipt` or `/?share_target=text`, which `App.tsx` consumes on load and routes straight into `AiDropTab`.
