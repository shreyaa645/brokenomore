import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import { isMongoConfigured, isMongoConnected } from './server/db/connection.ts';
import { ALLOWED_EXPENSE_CATEGORIES } from './server/db/models.ts';
import {
  hasNoSqlOperator,
  optionalAuth,
  type AuthenticatedRequest,
} from './server/middleware/auth.ts';
import { createAuthRouter } from './server/routes/authRoutes.ts';
import { createFinanceRouter } from './server/routes/financeRoutes.ts';
import {
  safeJsonParse,
  validateAffordabilityResponse,
  validateAnalysisResponse,
  validateLowBalanceNudgeResponse,
  validateMerchantClassificationResponse,
  validateParsedExpensesResponse,
  validateReceiptResponse,
  validateStatementResponse,
  withTimeout,
} from './server/services/aiGuardrails.ts';
import {
  computeCashFlowProjection,
  extractHypotheticalAmount,
} from './server/services/analyticsEngine.ts';
import {
  retrieveUserRagContext,
  type ClientFallbackContextInput,
} from './server/services/ragContext.ts';
import {
  fallbackAffordabilityCheck,
  fallbackAnalyzeFinances,
  fallbackClassifyMerchant,
  fallbackLowBalanceNudge,
  fallbackParseExpenses,
  fallbackParseStatement,
} from './server/services/ruleFallbacks.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MODEL_NAME = 'gemini-2.5-flash';
const AI_TIMEOUT_MS = 18_000;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function createApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '18mb' }));

  const apiRouter = express.Router();

  // Health Check
  apiRouter.get('/health', (_req, res) => {
    const hasKey = Boolean(
      process.env.GEMINI_API_KEY?.trim() &&
        process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY'
    );
    res.status(200).json({
      status: 'ok',
      ok: true,
      app: 'BrokeNoMore',
      model: MODEL_NAME,
      aiConfigured: hasKey,
      mongoConfigured: isMongoConfigured(),
      mongoConnected: isMongoConnected(),
    });
  });

  // Mount JWT Auth & MongoDB CRUD / Aggregation / Anomaly Routes
  apiRouter.use('/auth', createAuthRouter());
  apiRouter.use('/', createFinanceRouter());

  // ---------------------------------------------------------------------------
  // 1. Natural Language Multi-Expense & Order Snippet Parser (RAG + Fallback)
  // ---------------------------------------------------------------------------
  apiRouter.post('/ai/parse-expenses', optionalAuth, async (req, res) => {
    if (hasNoSqlOperator(req.body)) {
      res.status(400).json({ error: 'Invalid input payload.', code: 'BAD_INPUT' });
      return;
    }

    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const mode = req.body?.mode === 'order-paste' ? 'order-paste' : 'quick-drop';

    if (!text) {
      res
        .status(400)
        .json({ error: 'Please enter an expense note or order snippet to parse.', code: 'BAD_INPUT' });
      return;
    }
    if (text.length > 4000) {
      res
        .status(400)
        .json({ error: 'Input is too long. Keep it under 4000 characters.', code: 'BAD_INPUT' });
      return;
    }

    const authReq = req as AuthenticatedRequest;
    const rag = await retrieveUserRagContext({
      userId: authReq.authUser?.userId,
      fallback: req.body as ClientFallbackContextInput,
    });

    const ai = getGeminiClient();
    const systemInstruction =
      mode === 'order-paste'
        ? 'You are BrokeNoMore AI. The user pasted an Indian app order confirmation or SMS/email invoice snippet (Blinkit, Zepto, Swiggy, Zomato, Amazon, Myntra, Nykaa). Use the provided RAG envelope & transaction context to extract clean merchant titles, final paid INR amounts (ignoring subtotals), closest category from the exact enum, and impulse flag.'
        : 'You are BrokeNoMore AI, an Indian Gen-Z personal finance parser. Use the user RAG context to extract every individual expense into strict JSON. Use concise merchant/item titles, exact category enum values, positive numeric INR amounts, and realistic impulse flags.';

    if (ai) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: MODEL_NAME,
            contents: `User Financial Context:\n${rag.promptContextText}\n\nExtract structured INR expenses from this text: """${text}"""`,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  transactions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        amount: { type: Type.NUMBER },
                        category: { type: Type.STRING, enum: [...ALLOWED_EXPENSE_CATEGORIES] },
                        isImpulse: { type: Type.BOOLEAN },
                      },
                      required: ['title', 'amount', 'category', 'isImpulse'],
                    },
                  },
                },
                required: ['transactions'],
              },
            },
          }),
          AI_TIMEOUT_MS,
          'parse-expenses'
        );

        const parsed = safeJsonParse(response.text);
        const transactions = validateParsedExpensesResponse(parsed);
        res.json({ transactions, source: 'gemini', contextSource: rag.source });
        return;
      } catch {
        // Fall through to deterministic regex parser
      }
    }

    const fallbackItems = fallbackParseExpenses(text);
    res.json({
      transactions: fallbackItems,
      source: 'fallback',
      contextSource: rag.source,
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Vision Receipt / UPI Screenshot Scanner (RAG + Guardrails + Fallback)
  // ---------------------------------------------------------------------------
  apiRouter.post('/ai/scan-receipt', optionalAuth, async (req, res) => {
    if (hasNoSqlOperator(req.body)) {
      res.status(400).json({ error: 'Invalid receipt payload.', code: 'BAD_INPUT' });
      return;
    }

    const rawBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : '';
    const ocrHint = typeof req.body?.ocrText === 'string' ? req.body.ocrText.trim() : '';

    if (!rawBase64 || !mimeType) {
      res.status(400).json({ error: 'Receipt image data and mimeType are required.', code: 'BAD_INPUT' });
      return;
    }

    const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
    const normalizedMime = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
    if (!allowedMimes.has(normalizedMime)) {
      res.status(400).json({ error: 'Unsupported image format. Please upload PNG, JPG, or WEBP.', code: 'BAD_INPUT' });
      return;
    }

    const base64Data = rawBase64.includes(',') ? rawBase64.split(',')[1] : rawBase64;
    if (!base64Data || base64Data.length < 32) {
      res.status(400).json({ error: 'Invalid or corrupted image payload.', code: 'BAD_INPUT' });
      return;
    }

    const authReq = req as AuthenticatedRequest;
    const rag = await retrieveUserRagContext({
      userId: authReq.authUser?.userId,
      fallback: req.body as ClientFallbackContextInput,
    });

    const ai = getGeminiClient();
    if (ai) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: MODEL_NAME,
            contents: {
              parts: [
                {
                  inlineData: {
                    data: base64Data,
                    mimeType: normalizedMime,
                  },
                },
                {
                  text: `User Financial Context:\n${rag.promptContextText}\n\nInspect this receipt or Indian UPI payment screenshot (GPay, PhonePe, Paytm, Swiggy, Zomato, Blinkit, cafe bill). Extract the merchant/item title, final paid amount in INR, best matching category enum, and whether it is likely an impulse spend.`,
                },
              ],
            },
            config: {
              systemInstruction:
                'You are BrokeNoMore Vision Parser for Indian receipts and UPI screenshots. Extract the final paid total in INR accurately (never phone numbers, timestamps, or UTR IDs). Return strict JSON.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  amount: { type: Type.NUMBER },
                  category: { type: Type.STRING, enum: [...ALLOWED_EXPENSE_CATEGORIES] },
                  isImpulse: { type: Type.BOOLEAN },
                },
                required: ['title', 'amount', 'category', 'isImpulse'],
              },
            },
          }),
          AI_TIMEOUT_MS,
          'scan-receipt'
        );

        const parsed = safeJsonParse(response.text);
        const transaction = validateReceiptResponse(parsed);
        res.json({ transaction, source: 'gemini', contextSource: rag.source });
        return;
      } catch {
        // Fall through to deterministic fallback if OCR hint exists
      }
    }

    if (ocrHint) {
      const regexItems = fallbackParseExpenses(ocrHint);
      if (regexItems.length > 0) {
        res.json({
          transaction: regexItems[0],
          source: 'fallback',
          contextSource: rag.source,
        });
        return;
      }
    }

    res.json({
      transaction: {
        title: 'UPI Receipt Scan (Review Amount)',
        amount: 250,
        category: 'Essentials',
        isImpulse: false,
      },
      source: 'fallback',
      contextSource: rag.source,
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Layer-3 UPI Merchant Auto-Router Classifier (RAG + Fallback)
  // ---------------------------------------------------------------------------
  apiRouter.post('/ai/classify-merchant', optionalAuth, async (req, res) => {
    if (hasNoSqlOperator(req.body)) {
      res.status(400).json({ error: 'Invalid merchant payload.', code: 'BAD_INPUT' });
      return;
    }

    const payeeName = typeof req.body?.payeeName === 'string' ? req.body.payeeName.trim() : '';
    const vpa = typeof req.body?.vpa === 'string' ? req.body.vpa.trim() : '';
    const cardNames: string[] = Array.isArray(req.body?.cardNames)
      ? req.body.cardNames.filter((n: unknown): n is string => typeof n === 'string' && n.trim().length > 0)
      : [];

    if (!payeeName && !vpa) {
      res.status(400).json({ error: 'Provide a merchant payee name or UPI VPA to classify.', code: 'BAD_INPUT' });
      return;
    }

    const authReq = req as AuthenticatedRequest;
    const rag = await retrieveUserRagContext({
      userId: authReq.authUser?.userId,
      fallback: { cardNames },
    });

    const effectiveCardNames =
      cardNames.length > 0 ? cardNames : rag.envelopes.map((e) => e.name);
    const fallbackCardName = effectiveCardNames[0] ?? 'Essentials';

    const ai = getGeminiClient();
    if (ai) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: MODEL_NAME,
            contents: `User Financial Context:\n${rag.promptContextText}\n\nMerchant Payee Name: "${payeeName}"\nUPI VPA: "${vpa}"\nUser's Salary Cards: ${JSON.stringify(effectiveCardNames)}\n\nInfer the exact category, pick the closest matching card from the user's Salary Cards list, decide if it is typically an impulse spend, and explain why in under 12 words.`,
            config: {
              systemInstruction:
                'You are BrokeNoMore UPI Auto-Router for Indian merchants (tea stalls, kiranas, autos, cafes, salons, restaurants, ecommerce). Match the merchant cleanly to one of the exact category enum values and one of the user Salary Card names.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  category: { type: Type.STRING, enum: [...ALLOWED_EXPENSE_CATEGORIES] },
                  suggestedCardName: { type: Type.STRING },
                  isImpulse: { type: Type.BOOLEAN },
                  reason: { type: Type.STRING },
                },
                required: ['category', 'suggestedCardName', 'isImpulse', 'reason'],
              },
            },
          }),
          AI_TIMEOUT_MS,
          'classify-merchant'
        );

        const parsed = safeJsonParse(response.text);
        const classification = validateMerchantClassificationResponse(parsed, fallbackCardName);
        res.json({ classification, source: 'gemini', contextSource: rag.source });
        return;
      } catch {
        // Fall through to deterministic heuristic classifier
      }
    }

    const fallback = fallbackClassifyMerchant(payeeName, vpa, effectiveCardNames);
    res.json({ classification: fallback, source: 'fallback', contextSource: rag.source });
  });

  // ---------------------------------------------------------------------------
  // 4. Bank Statement Parser (RAG + Data-Cleaning Guardrails + Dedupe + Fallback)
  // ---------------------------------------------------------------------------
  apiRouter.post('/ai/parse-statement', optionalAuth, async (req, res) => {
    if (hasNoSqlOperator(req.body)) {
      res.status(400).json({ error: 'Invalid statement payload.', code: 'BAD_INPUT' });
      return;
    }

    const contentText = typeof req.body?.contentText === 'string' ? req.body.contentText.trim() : '';
    const rawBase64 = typeof req.body?.fileBase64 === 'string' ? req.body.fileBase64.trim() : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : '';
    const cardNames: string[] = Array.isArray(req.body?.cardNames)
      ? req.body.cardNames.filter((n: unknown): n is string => typeof n === 'string' && n.trim().length > 0)
      : [];

    if (!contentText && !rawBase64) {
      res
        .status(400)
        .json({ error: 'Upload a CSV, TXT, or PDF bank statement to analyze.', code: 'BAD_INPUT' });
      return;
    }

    const authReq = req as AuthenticatedRequest;
    const rag = await retrieveUserRagContext({
      userId: authReq.authUser?.userId,
      fallback: { cardNames },
    });

    const effectiveCardNames =
      cardNames.length > 0 ? cardNames : rag.envelopes.map((e) => e.name);
    const fallbackCardName = effectiveCardNames[0] ?? 'Essentials';

    const ai = getGeminiClient();
    const systemInstruction =
      'You are BrokeNoMore Bank Statement Analyzer for Indian banks (HDFC, ICICI, SBI, Axis, Kotak). Parse ONLY outgoing debit/withdrawal expense rows (ignore salary credits, refunds, and incoming transfers). Clean messy UPI/POS narrations into crisp merchant names (e.g., "UPI/ZOMATO/..." -> "Zomato"). Map every debit to the closest category enum and user Salary Card name, format dates strictly as YYYY-MM-DD, and flag recurring subscriptions/auto-debits with monthlyAmount and yearlyAmount.';

    if (ai) {
      try {
        const contents =
          rawBase64 && mimeType === 'application/pdf'
            ? {
                parts: [
                  {
                    inlineData: {
                      data: rawBase64.includes(',') ? rawBase64.split(',')[1] : rawBase64,
                      mimeType: 'application/pdf',
                    },
                  },
                  {
                    text: `User Context:\n${rag.promptContextText}\n\nUser Salary Cards: ${JSON.stringify(effectiveCardNames)}. Parse all debit expenses and detect recurring subscriptions from this Indian bank statement PDF.`,
                  },
                ],
              }
            : `User Context:\n${rag.promptContextText}\n\nUser Salary Cards: ${JSON.stringify(effectiveCardNames)}\n\nBank Statement Data:\n"""${contentText.slice(0, 24000)}"""`;

        const response = await withTimeout(
          ai.models.generateContent({
            model: MODEL_NAME,
            contents,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  transactions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        date: { type: Type.STRING },
                        merchant: { type: Type.STRING },
                        rawNarration: { type: Type.STRING },
                        amount: { type: Type.NUMBER },
                        category: { type: Type.STRING, enum: [...ALLOWED_EXPENSE_CATEGORIES] },
                        suggestedCardName: { type: Type.STRING },
                        isImpulse: { type: Type.BOOLEAN },
                      },
                      required: [
                        'date',
                        'merchant',
                        'rawNarration',
                        'amount',
                        'category',
                        'suggestedCardName',
                        'isImpulse',
                      ],
                    },
                  },
                  subscriptions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        merchant: { type: Type.STRING },
                        monthlyAmount: { type: Type.NUMBER },
                        yearlyAmount: { type: Type.NUMBER },
                        category: { type: Type.STRING, enum: [...ALLOWED_EXPENSE_CATEGORIES] },
                        note: { type: Type.STRING },
                      },
                      required: ['merchant', 'monthlyAmount', 'yearlyAmount', 'category', 'note'],
                    },
                  },
                },
                required: ['transactions', 'subscriptions'],
              },
            },
          }),
          AI_TIMEOUT_MS,
          'parse-statement'
        );

        const parsed = safeJsonParse(response.text);
        const validated = validateStatementResponse(parsed, fallbackCardName);
        res.json({
          statement: validated,
          source: 'gemini',
          contextSource: rag.source,
        });
        return;
      } catch {
        // Fall through to deterministic CSV/text statement parser
      }
    }

    const fallbackStatement = fallbackParseStatement(contentText, effectiveCardNames);
    res.json({
      statement: fallbackStatement,
      source: 'fallback',
      contextSource: rag.source,
    });
  });

  // ---------------------------------------------------------------------------
  // 5. What-If Affordability Check + Statistical Cash-Flow Forecasting (RAG + Fallback)
  // ---------------------------------------------------------------------------
  apiRouter.post('/ai/affordability-check', optionalAuth, async (req, res) => {
    if (hasNoSqlOperator(req.body)) {
      res.status(400).json({ error: 'Invalid affordability payload.', code: 'BAD_INPUT' });
      return;
    }

    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query) {
      res.status(400).json({ error: 'Ask a "Can I afford ₹..." question first.', code: 'BAD_INPUT' });
      return;
    }

    const authReq = req as AuthenticatedRequest;
    const rag = await retrieveUserRagContext({
      userId: authReq.authUser?.userId,
      fallback: req.body as ClientFallbackContextInput,
    });

    const purchaseAmount = extractHypotheticalAmount(query);
    const cashFlowProjection = computeCashFlowProjection({
      purchaseAmount,
      totalMonthSpent: rag.metrics.totalMonthSpent,
      spendableBudget: rag.metrics.spendableBudget,
      remainingDaysUntilPayday: rag.metrics.remainingDaysUntilPayday,
      elapsedDaysInCycle: Math.max(1, new Date().getDate()),
      envelopes: rag.envelopes,
      query,
    });

    const ai = getGeminiClient();
    if (ai) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: MODEL_NAME,
            contents: `User question: "${query}"\n\nRAG Financial Context:\n${rag.promptContextText}\n\nStatistical Cash-Flow Projection:\n${JSON.stringify(cashFlowProjection, null, 2)}`,
            config: {
              systemInstruction:
                'You are BrokeNoMore What-If Affordability Advisor for Indian young adults. Ground your verdict strictly in the provided RAG envelopes, pending Udhaar receivables, daily burn rate, days until payday, and projected end-of-cycle envelope balance before & after the purchase. Return verdict "Yes", "Tight", or "No", a short headline (<= 45 chars), a 1-2 sentence explanation with exact ₹ figures, recommendedCardName, and concise impactSummary.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  verdict: { type: Type.STRING, enum: ['Yes', 'Tight', 'No'] },
                  headline: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  recommendedCardName: { type: Type.STRING },
                  impactSummary: { type: Type.STRING },
                },
                required: ['verdict', 'headline', 'explanation', 'recommendedCardName', 'impactSummary'],
              },
            },
          }),
          AI_TIMEOUT_MS,
          'affordability-check'
        );

        const parsed = safeJsonParse(response.text);
        const validated = validateAffordabilityResponse(parsed, cashFlowProjection.targetEnvelopeName);
        res.json({
          result: {
            ...validated,
            cashFlowProjection,
          },
          source: 'gemini',
          contextSource: rag.source,
        });
        return;
      } catch {
        // Fall through to deterministic cash-flow affordability advisor
      }
    }

    const fallback = fallbackAffordabilityCheck(query, rag);
    res.json({
      result: fallback,
      source: 'fallback',
      contextSource: rag.source,
    });
  });

  // ---------------------------------------------------------------------------
  // 6. Personalized Financial Roast Card & Custom Quest Generator (RAG + Fallback)
  // ---------------------------------------------------------------------------
  apiRouter.post('/ai/analyze-finances', optionalAuth, async (req, res) => {
    if (hasNoSqlOperator(req.body)) {
      res.status(400).json({ error: 'Invalid analysis payload.', code: 'BAD_INPUT' });
      return;
    }

    const authReq = req as AuthenticatedRequest;
    const rag = await retrieveUserRagContext({
      userId: authReq.authUser?.userId,
      fallback: req.body as ClientFallbackContextInput,
    });

    const ai = getGeminiClient();
    if (ai) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: MODEL_NAME,
            contents: `Analyze this user's live RAG financial context and return a witty, encouraging Spending Archetype, 2-sentence roast grounded in real ₹ figures, actionable tip, and 2 custom savings quests:\n\n${rag.promptContextText}`,
            config: {
              systemInstruction:
                'You are BrokeNoMore AI Coach for Gen-Z in India. Be clever, warm, relatable, and grounded in exact INR amounts from the RAG context. Never shame or lecture. Return strict JSON matching the schema.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  personaTitle: { type: Type.STRING },
                  roastSummary: { type: Type.STRING },
                  actionableTip: { type: Type.STRING },
                  customQuests: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        description: { type: Type.STRING },
                        xpReward: { type: Type.INTEGER },
                        targetCategory: { type: Type.STRING, enum: [...ALLOWED_EXPENSE_CATEGORIES] },
                        target: { type: Type.INTEGER },
                      },
                      required: ['title', 'description', 'xpReward', 'targetCategory', 'target'],
                    },
                  },
                },
                required: ['personaTitle', 'roastSummary', 'actionableTip', 'customQuests'],
              },
            },
          }),
          AI_TIMEOUT_MS,
          'analyze-finances'
        );

        const parsed = safeJsonParse(response.text);
        const analysis = validateAnalysisResponse(parsed);
        res.json({ analysis, source: 'gemini', contextSource: rag.source });
        return;
      } catch {
        // Fall through to deterministic roast + quests generator
      }
    }

    const fallback = fallbackAnalyzeFinances(rag);
    res.json({ analysis: fallback, source: 'fallback', contextSource: rag.source });
  });

  // ---------------------------------------------------------------------------
  // 7. AI Personal Bestie Low-Balance Alert Nudge (RAG + Fallback)
  // ---------------------------------------------------------------------------
  apiRouter.post('/ai/low-balance-nudge', optionalAuth, async (req, res) => {
    if (hasNoSqlOperator(req.body)) {
      res.status(400).json({ error: 'Invalid low-balance payload.', code: 'BAD_INPUT' });
      return;
    }

    const categoryName =
      typeof req.body?.categoryName === 'string' ? req.body.categoryName.trim() : '';
    const remainingBalance = Number(req.body?.remainingBalance);
    const allocatedBudget = Number(req.body?.allocatedBudget);
    const percentLeft = Number(req.body?.percentLeft);
    const userName = typeof req.body?.userName === 'string' ? req.body.userName.trim() : '';
    const recentCategoryTransactions = Array.isArray(req.body?.recentCategoryTransactions)
      ? req.body.recentCategoryTransactions
          .slice(0, 8)
          .map((t: Record<string, unknown>) => ({
            title: String(t?.title ?? 'Purchase').slice(0, 60),
            amount: Math.round(Number(t?.amount) || 0),
          }))
          .filter((t: { amount: number }) => t.amount > 0)
      : [];

    if (!categoryName || !Number.isFinite(remainingBalance) || !Number.isFinite(allocatedBudget) || allocatedBudget <= 0) {
      res.status(400).json({
        error: 'categoryName, remainingBalance, and allocatedBudget (> 0) are required.',
        code: 'BAD_INPUT',
      });
      return;
    }

    const safePercentLeft = Number.isFinite(percentLeft)
      ? Math.max(0, Math.min(100, Math.round(percentLeft)))
      : Math.max(0, Math.min(100, Math.round((Math.max(0, remainingBalance) / allocatedBudget) * 100)));

    const authReq = req as AuthenticatedRequest;
    const rag = await retrieveUserRagContext({
      userId: authReq.authUser?.userId,
      categoryHint: categoryName,
      fallback: {
        userName,
        recentCategoryTransactions,
      },
    });

    const mergedRecent =
      rag.source === 'mongodb' && rag.categoryTransactions.length > 0
        ? rag.categoryTransactions.slice(0, 8).map((t) => ({ title: t.title, amount: t.amount }))
        : recentCategoryTransactions;

    const ai = getGeminiClient();
    if (ai) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: MODEL_NAME,
            contents: `Envelope Category: "${categoryName}"\nUser Name: "${userName || rag.user.name}"\nRemaining Balance: ₹${Math.round(remainingBalance)} / ₹${Math.round(allocatedBudget)} (${safePercentLeft}% left)\nPending Udhaar Receivables: ₹${rag.udhaar.totalOwed}\nRecent Spending in this Envelope: ${JSON.stringify(mergedRecent)}`,
            config: {
              systemInstruction:
                'You are BrokeNoMore Personal Bestie, a witty, observant Gen-Z best friend in India who sees the user’s exact recent purchases. Craft a punchy, loving low-balance nudge referencing their actual repeated merchants/habits. Strict limits: title <= 32 characters, message <= 115 characters, emoji = 1 emoji, vibeTag <= 24 chars. Playful and empathetic, never toxic.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  message: { type: Type.STRING },
                  emoji: { type: Type.STRING },
                  vibeTag: { type: Type.STRING },
                },
                required: ['title', 'message', 'emoji', 'vibeTag'],
              },
            },
          }),
          AI_TIMEOUT_MS,
          'low-balance-nudge'
        );

        const parsed = safeJsonParse(response.text);
        const nudge = validateLowBalanceNudgeResponse(parsed);
        res.json({ nudge, source: 'gemini', contextSource: rag.source });
        return;
      } catch {
        // Fall through to deterministic pattern-aware bestie nudge
      }
    }

    const fallback = fallbackLowBalanceNudge(
      {
        categoryName,
        remainingBalance,
        allocatedBudget,
        percentLeft: safePercentLeft,
        userName: userName || rag.user.name,
        recentCategoryTransactions: mergedRecent,
      },
      rag
    );
    res.json({ nudge: fallback, source: 'fallback', contextSource: rag.source });
  });

  // Catch-all for unknown /api/* routes so Vercel/Express never return SPA HTML
  apiRouter.use((_req, res) => {
    res.status(404).json({
      error: 'API route not found.',
      code: 'NOT_FOUND',
    });
  });

  app.use('/api', apiRouter);

  // Express error handler for malformed JSON or oversized payloads on /api/*
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith('/api')) {
        const status =
          typeof (err as { status?: unknown })?.status === 'number'
            ? (err as { status: number }).status
            : 400;
        res.status(status).json({
          error:
            status === 413
              ? 'Uploaded file or payload is too large.'
              : 'Invalid JSON request payload.',
          code: status === 413 ? 'PAYLOAD_TOO_LARGE' : 'BAD_JSON',
        });
        return;
      }
      next(err);
    }
  );

  return app;
}

export const app = createApiApp();
export default app;

export async function startServer(): Promise<http.Server> {
  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production';

  if (!process.env.VERCEL && !isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // When HMR/WS is disabled in middlewareMode, Vite 8's default /@vite/client
    // still attempts to open a WebSocket to port 24678. Serve a lightweight
    // no-WebSocket shim that preserves CSS injection and import.meta.hot stubs.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`BrokeNoMore server running on http://0.0.0.0:${port}`);
  });
  return httpServer;
}

const isDirectRun =
  !process.env.VERCEL &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Failed to start BrokeNoMore server:', err);
    process.exit(1);
  });
}
