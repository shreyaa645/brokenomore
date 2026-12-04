# BrokeNoMore — High-Level Design (HLD)

## 1. System Architecture Overview

BrokeNoMore implements a **hybrid local-first + cloud-backed full-stack architecture** combining a **React 19 + Vite + Tailwind CSS v4** PWA client, an **Express.js** REST API server, **MongoDB / Mongoose** persistence & aggregation pipelines, and a **Retrieval-Augmented Generation (RAG)** pipeline powered by **Google Gemini 2.5 Flash** (`gemini-2.5-flash`) with strict runtime JSON schema guardrails and deterministic rule-based fallbacks.

```text
+--------------------------------------------------------------------------------------+
|                            CLIENT LAYER (React 19 PWA)                               |
|  max-w-[430px] Apple Liquid Glass Mobile Shell (Light Chalk / Dark Midnight Fig)     |
|                                                                                      |
|  [App.tsx Root State Hub]                                                            |
|   |-- Tabs: DashboardTab | SummaryTab (Anomaly & Leak Radar) | AiDropTab |           |
|   |         QuestsTab | RoastCardTab                                                 |
|   |-- Widgets: SalaryCardCarousel | BurnRateSparkline | AffordabilityBar (Cash-Flow) |
|   |-- Modals: ScanPayModal | OnboardingWizard | CoverTransfer | StatementImport |    |
|   |           SettingsModal | NotificationsDrawer | LowBalanceIslandAlert            |
|   |-- Storage: localStorage (state, theme, alert cooldowns) + Workbox CacheStorage   |
|   '-- Auth Token: In-memory Bearer JWT only (src/services/geminiService.ts)          |
+-----------------------------------------+--------------------------------------------+
                                          | HTTPS JSON (Authorization: Bearer <JWT>)
                                          v
+--------------------------------------------------------------------------------------+
|                    VERCEL / EXPRESS.JS SERVER LAYER (server.ts)                      |
|  Vercel Rewrites (vercel.json):                                                      |
|    /api/(.*)  --->  api/index.ts (Serverless Express Handler, maxDuration: 30s)      |
|    /(.*)      --->  dist/index.html (Static SPA CDN)                                 |
|                                                                                      |
|  +---------------------------+    +-----------------------------------------------+  |
|  | Auth & Finance Routes     |    | Hardened GenAI Routes (/api/ai/*)             |  |
|  | /api/auth/register|login  |    | 1. optionalAuth -> extract userId             |  |
|  | /api/auth/me (JWT)        |    | 2. RAG Context Pipeline (ragContext.ts)       |  |
|  | /api/envelopes (CRUD)     |    |    -> Queries MongoDB Envelopes, Recent Txs,  |  |
|  | /api/transactions (CRUD)  |    |       and Pending Udhaar (or client payload)  |  |
|  | /api/udhaar (CRUD/Settle) |    | 3. Gemini 2.5 Flash (18s timeout + schema)    |  |
|  | /api/analytics/           |    | 4. Runtime JSON Schema Validator              |  |
|  |   distributions ($facet)  |    |    (aiGuardrails.ts + statement sanitizer)    |  |
|  |   anomalies (2x & leaks)  |    | 5. Deterministic Rule-Based Fallback Engine   |  |
|  |   cash-flow-forecast      |    |    (ruleFallbacks.ts) on error/timeout/badJSON|  |
|  +-------------+-------------+    +----------------------+------------------------+  |
|                |                                         |                           |
+----------------+-----------------------------------------+---------------------------+
                 | Mongoose (Cached Pool)                  | @google/genai SDK
                 v                                         v
+---------------------------------------+   +------------------------------------------+
|     MongoDB (Mongoose ODM)            |   |    Google Gemini API (gemini-2.5-flash)  |
|  Collections:                         |   |  - Structured JSON responseSchema        |
|   - users (scrypt hash, profile, XP)  |   |  - Multimodal vision (receipts & PDFs)   |
|   - envelopes (salary card budgets)   |   |  - Server-side process.env.GEMINI_API_KEY|
|   - transactions (indexed, deduped)   |   +------------------------------------------+
|   - udhaars (split bill receivables)  |
+---------------------------------------+
```

---

## 2. Tech Stack & External Dependencies

| Layer | Technologies & Exact Packages (`package.json`) |
|---|---|
| **Frontend UI** | `react` (`^19.0.1`), `react-dom` (`^19.0.1`), `tailwindcss` / `@tailwindcss/vite` (`^4.3.3`), `lucide-react` (`^0.546.0`), `motion` (`^12.23.24`) |
| **UPI & QR** | `html5-qrcode` (`^2.3.8`, dynamically imported for camera/gallery scanning), `qrcode` (`^1.5.4`, desktop payment handoff QRs) |
| **PWA & Build** | `vite` (`^8.3.0`), `@vitejs/plugin-react` (`^6.1.1`), `vite-plugin-pwa` (`^2.0.0`, Workbox precaching + `public/share-target-sw.js`), `typescript` (`^7.0.2`), `tsx` (`^4.21.0`) |
| **Backend Server** | `express` (`^4.21.2`), `dotenv` (`^17.2.3`), Node `crypto` (`scryptSync`, `timingSafeEqual`, `sha256`, `randomBytes`) |
| **Database & Auth** | `mongoose` (`^9.x` / installed via `package.json`), `jsonwebtoken` (HS256 Bearer tokens) |
| **GenAI SDK** | `@google/genai` (`^2.4.0`) targeting `gemini-2.5-flash` with `User-Agent: aistudio-build` |

---

## 3. JWT Authentication & Security Flow

```text
Client (React Memory)                    Express Server (/api/auth/*)              MongoDB (users)
        |                                            |                                    |
        |-- POST /api/auth/register {name,email,pw}->|                                    |
        |                                            |-- Sanitize & block $ operators     |
        |                                            |-- scryptSync(pw, random16B salt)   |
        |                                            |-- Create User + 5 default Envelopes|
        |                                            |----------------------------------->|
        |<-- 201 { token (HS256 7d), user } ---------|                                    |
        |   (stored strictly in JS memory,           |                                    |
        |    never localStorage/sessionStorage)      |                                    |
        |                                            |                                    |
        |-- GET /api/analytics/distributions ------->|                                    |
        |   Authorization: Bearer <token>            |-- requireAuth: jwt.verify(HS256)   |
        |                                            |-- Scope $match { userId: oid } --->|
        |<-- 200 { distribution } -------------------|<-- $facet daily/weekly/monthly ----|
```

- **Secret Boundaries:** `GEMINI_API_KEY` and `MONGODB_URI` reside exclusively in server-side `process.env` (never prefixed with `VITE_`). `JWT_SECRET` reads from `process.env.JWT_SECRET` with a 256-bit `crypto.randomBytes(32)` in-memory fallback so no literal secret is ever hardcoded.
- **NoSQL Injection Defense:** All route handlers pass `req.body` through `hasNoSqlOperator()` (rejecting any `$` operator keys, `.` keys, or prototype-pollution keys) and coerce string/ObjectId parameters explicitly.
- **Resource Ownership:** Every protected query, mutation, and aggregation pipeline filters strictly by `{ userId: new mongoose.Types.ObjectId(req.authUser.userId) }`.

---

## 4. Retrieval-Augmented Transaction-Context (RAG) Pipeline

Every `/api/ai/*` endpoint runs through a 4-stage pipeline before returning a response:

1. **Stage 1 — Context Retrieval (`server/services/ragContext.ts`):**
   - `optionalAuth` inspects the `Authorization: Bearer` header.
   - If authenticated and `MONGODB_URI` is active, `retrieveUserRagContext()` executes a parallel `Promise.all` fetch against MongoDB (`UserModel`, active `EnvelopeModel`, last 30 `TransactionModel` docs + current-month totals, and unsettled `UdhaarModel` receivables).
   - It computes real-time envelope utilization %, daily burn rate, remaining days until payday, and pending Udhaar totals, formatting a structured `promptContextText` grounding block.
   - In local-first/unauthenticated mode, it normalizes the structured client payload into the exact same `RagContextBundle` shape so downstream stages behave identically.
2. **Stage 2 — Grounded Gemini 2.5 Flash Inference:**
   - Injects `rag.promptContextText` (and for affordability checks, the exact `CashFlowProjection` JSON) into `ai.models.generateContent({ model: 'gemini-2.5-flash', config: { responseMimeType: 'application/json', responseSchema } })`.
   - Wraps the call in `withTimeout(..., 18_000)` to guarantee responsiveness well inside Vercel's 30-second serverless limit.
3. **Stage 3 — Runtime JSON Schema Validation & Sanitization (`server/services/aiGuardrails.ts`):**
   - Strips markdown fences, parses JSON safely, and verifies required keys, finite positive numbers, allowed `ExpenseCategory` enums, and non-empty strings.
   - For bank statements, `sanitizeAndDedupeStatementTransactions()` rejects malformed/impossible calendar dates (e.g., Feb 31), non-positive amounts, and duplicate `(date, normalizedMerchant, amount)` rows via SHA-256 `dedupeHash`.
4. **Stage 4 — Deterministic Rule-Based Fallback (`server/services/ruleFallbacks.ts`):**
   - If Gemini errors, times out, returns malformed JSON, fails schema validation, or `GEMINI_API_KEY` is unconfigured, the route seamlessly executes deterministic math/regex fallbacks (rule-based low-balance nudges, exact cash-flow affordability verdicts, regex Hinglish/CSV parsers, and VPA/keyword merchant classifiers) and returns HTTP `200` with `source: 'fallback'`.

---

## 5. Persistence Strategy & Vercel Deployment Architecture

### 5.1 Dual-Mode Persistence
- **Cloud MongoDB (via Mongoose):** Activated when `MONGODB_URI` is provided; uses a cached global connection pool (`globalThis.__brokenomoreMongooseCache`) across warm Vercel serverless invocations.
- **Local-First Browser Storage (PWA Offline Ready):**
  - `localStorage['brokenomore_state_v2']`: Primary `AppState` (auto-migrated from `coinquest_ai_state_v1`).
  - `localStorage['brokenomore_theme']`: `'light' | 'dark'` (read pre-mount by `index.html` to prevent FOUC).
  - `localStorage['brokenomore_alerted_cycles']`, `brokenomore_nudge_history_v1`, `brokenomore_push_alerts_enabled`: Low-balance bestie alert cooldowns, history (cap 25), and push preference.
  - `CacheStorage['brokenomore-share-target-v1']`: Ephemeral receipt/text payloads captured by `public/share-target-sw.js` during `POST /share-target`.

### 5.2 Deployment Topology (`vercel.json`, `api/index.ts`, `server.ts`)
- **Vercel Production:**
  - `npm run build` outputs static bundle + Workbox SW + manifest to `dist/`.
  - `vercel.json` sets `api/index.ts` `maxDuration: 30` and enforces rewrite order:
    1. `/api/(.*)` → `/api/index.ts` (Express `app` exported synchronously; Vite middleware is never imported on Vercel because `process.env.VERCEL` is truthy).
    2. `/((?!api(?:/|$)).*)` → `/index.html` (SPA catch-all).
- **Local Development (`npm run dev`):**
  - `tsx server.ts` listens on `0.0.0.0:3000`, mounts Vite in `middlewareMode: true` (`hmr: false`, `ws: false`) alongside a lightweight no-WebSocket `/@vite/client` dev shim that preserves CSS injection without port-24678 WebSocket errors.
