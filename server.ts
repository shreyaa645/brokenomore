import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_CATEGORIES = [
  'Food & Delivery',
  'Chai & Coffee',
  'Auto & Metro',
  'Shopping & Skincare',
  'Hangouts',
  'Subscriptions',
  'Essentials',
] as const;

type AllowedCategory = (typeof ALLOWED_CATEGORIES)[number];

const MODEL_NAME = 'gemini-2.5-flash';

function normalizeCategory(raw: unknown): AllowedCategory {
  if (typeof raw === 'string') {
    const exact = ALLOWED_CATEGORIES.find(
      (cat) => cat.toLowerCase() === raw.trim().toLowerCase()
    );
    if (exact) return exact;
  }
  return 'Essentials';
}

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

function classifyGeminiError(err: unknown): { status: number; message: string; code: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      message:
        'Gemini rate limit reached right now. Wait a few seconds and try again, or check your quota in Settings > Secrets.',
    };
  }
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('403') ||
    lower.includes('invalid api key')
  ) {
    return {
      status: 403,
      code: 'INVALID_API_KEY',
      message:
        'Your Gemini API key was rejected. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 502,
      code: 'MODEL_UNAVAILABLE',
      message: 'The configured Gemini model could not be reached. Please try again shortly.',
    };
  }
  return {
    status: 500,
    code: 'GEMINI_ERROR',
    message: 'Could not complete the AI request right now. Please try again in a moment.',
  };
}

export function createApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '18mb' }));

  const apiRouter = express.Router();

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
    });
  });

  // 1. Natural Language Multi-Expense & Order Snippet Parser
  apiRouter.post('/ai/parse-expenses', async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const mode = req.body?.mode === 'order-paste' ? 'order-paste' : 'quick-drop';

    if (!text) {
      res.status(400).json({ error: 'Please enter an expense note or order snippet to parse.', code: 'BAD_INPUT' });
      return;
    }
    if (text.length > 4000) {
      res.status(400).json({ error: 'Input is too long. Keep it under 4000 characters.', code: 'BAD_INPUT' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is missing. Add GEMINI_API_KEY in Settings > Secrets to use AI Drop.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const systemInstruction =
      mode === 'order-paste'
        ? 'You are BrokeNoMore AI. The user pasted an Indian app order confirmation or email invoice snippet (e.g., Blinkit, Zepto, Swiggy, Zomato, Amazon, Myntra, Nykaa). Extract the single consolidated order (or distinct orders if multiple invoices were pasted) with clean merchant + key items as the title, the final paid total in INR (ignore item subtotals if a Grand Total/Paid amount is present), the closest category from the exact enum, and whether it is an impulse spend.'
        : 'You are BrokeNoMore AI, an Indian Gen-Z personal finance parser. Extract every individual expense into clean structured JSON. Always use concise, clear merchant/item titles (e.g., "Starbucks Iced Latte", "College Auto", "Lip Tint"). Choose the closest category from the exact enum. Mark isImpulse true for unplanned splurges, cravings, aesthetic shopping, skincare/makeup impulse buys, late-night delivery cravings, or explicit mentions of impulse buying; false for commute, essentials, bills, and regular meals.';

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Extract structured INR expenses from this text: """${text}"""`,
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
                    title: {
                      type: Type.STRING,
                      description: 'Short clean title of the item, order, or merchant.',
                    },
                    amount: {
                      type: Type.NUMBER,
                      description: 'Positive numeric amount in Indian Rupees (INR).',
                    },
                    category: {
                      type: Type.STRING,
                      enum: [...ALLOWED_CATEGORIES],
                      description: 'Expense category.',
                    },
                    isImpulse: {
                      type: Type.BOOLEAN,
                      description: 'True if this appears to be an impulse purchase or craving.',
                    },
                  },
                  required: ['title', 'amount', 'category', 'isImpulse'],
                },
              },
            },
            required: ['transactions'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as { transactions?: unknown[] };
      const items = Array.isArray(parsed.transactions) ? parsed.transactions : [];

      const sanitized = items
        .map((item) => {
          const obj = item as Record<string, unknown>;
          const title = typeof obj.title === 'string' ? obj.title.trim() : '';
          const amount = typeof obj.amount === 'number' ? Math.round(obj.amount) : Number(obj.amount);
          if (!title || !Number.isFinite(amount) || amount <= 0) return null;
          return {
            title: title.slice(0, 80),
            amount: Math.round(amount),
            category: normalizeCategory(obj.category),
            isImpulse: Boolean(obj.isImpulse),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (sanitized.length === 0) {
        res.status(422).json({
          error: 'Could not spot any clear ₹ amounts in that text. Try including prices like "₹320 Swiggy".',
          code: 'NO_EXPENSES_FOUND',
        });
        return;
      }

      res.json({ transactions: sanitized });
    } catch (err) {
      const info = classifyGeminiError(err);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  // 2. Multimodal UPI / Receipt Vision Scanner
  apiRouter.post('/ai/scan-receipt', async (req, res) => {
    const rawBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : 'image/jpeg';

    if (!rawBase64) {
      res.status(400).json({ error: 'Please upload a receipt or UPI screenshot first.', code: 'BAD_INPUT' });
      return;
    }

    const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',')[1] : rawBase64;
    const allowedMimes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    const safeMime = allowedMimes.includes(mimeType.toLowerCase())
      ? mimeType.toLowerCase() === 'image/jpg'
        ? 'image/jpeg'
        : mimeType.toLowerCase()
      : 'image/jpeg';

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is missing. Add GEMINI_API_KEY in Settings > Secrets to scan receipts.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: cleanBase64,
              },
            },
            {
              text: 'Extract the single main payment from this Indian UPI payment screenshot (GPay, PhonePe, Paytm, BHIM) or cafe/shopping receipt. Return merchant/payee name as title, final total amount paid in INR as a positive number, the closest category, and whether it looks like an impulse purchase.',
            },
          ],
        },
        config: {
          systemInstruction:
            'You are BrokeNoMore AI Vision. Accurately read Indian UPI screenshots and printed/digital receipts. Prefer the final total paid amount (ignore subtotal or savings lines). Clean up messy merchant strings into readable titles.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description: 'Merchant, cafe, app, or payee name.',
              },
              amount: {
                type: Type.NUMBER,
                description: 'Total paid amount in INR.',
              },
              category: {
                type: Type.STRING,
                enum: [...ALLOWED_CATEGORIES],
                description: 'Closest spending category.',
              },
              isImpulse: {
                type: Type.BOOLEAN,
                description: 'Whether this spend appears to be an impulse buy or treat.',
              },
            },
            required: ['title', 'amount', 'category', 'isImpulse'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const obj = JSON.parse(rawText) as Record<string, unknown>;
      const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 80) : 'UPI Payment';
      const amount = typeof obj.amount === 'number' ? Math.round(obj.amount) : Number(obj.amount);

      if (!Number.isFinite(amount) || amount <= 0) {
        res.status(422).json({
          error: 'Could not read a valid ₹ total from this image. Try a clearer screenshot or log manually.',
          code: 'UNREADABLE_RECEIPT',
        });
        return;
      }

      res.json({
        transaction: {
          title,
          amount: Math.round(amount),
          category: normalizeCategory(obj.category),
          isImpulse: Boolean(obj.isImpulse),
        },
      });
    } catch (err) {
      const info = classifyGeminiError(err);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  // 3. Layer-3 UPI Merchant Classifier for Scan & Pay Auto-Router
  apiRouter.post('/ai/classify-merchant', async (req, res) => {
    const payeeName = typeof req.body?.payeeName === 'string' ? req.body.payeeName.trim() : '';
    const vpa = typeof req.body?.vpa === 'string' ? req.body.vpa.trim() : '';
    const cardNames = Array.isArray(req.body?.cardNames)
      ? req.body.cardNames.filter((c: unknown): c is string => typeof c === 'string')
      : [];

    if (!vpa && !payeeName) {
      res.status(400).json({ error: 'Provide a merchant name or UPI VPA to classify.', code: 'BAD_INPUT' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is missing. Add GEMINI_API_KEY in Settings > Secrets for AI merchant routing.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: JSON.stringify({
          payeeName,
          vpa,
          availableSalaryCards: cardNames,
        }),
        config: {
          systemInstruction:
            'You are BrokeNoMore UPI Router. Infer the likely Indian expense category and best matching Salary Card for an uncategorized local/personal UPI payee using clues in their name and VPA (e.g., "ramesh.chai@okicici" -> Chai & Coffee / Food & Dining, "auto.raju@ybl" -> Auto & Metro / Travel & Commute, "sharma.kirana@okaxis" -> Essentials / Essentials & Groceries). Always pick suggestedCardName from availableSalaryCards when provided.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              category: {
                type: Type.STRING,
                enum: [...ALLOWED_CATEGORIES],
              },
              suggestedCardName: {
                type: Type.STRING,
                description: 'Best matching card name from availableSalaryCards.',
              },
              isImpulse: {
                type: Type.BOOLEAN,
              },
              reason: {
                type: Type.STRING,
                description: 'Short 1-line explanation of why this card was selected.',
              },
            },
            required: ['category', 'suggestedCardName', 'isImpulse', 'reason'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as Record<string, unknown>;

      res.json({
        classification: {
          category: normalizeCategory(parsed.category),
          suggestedCardName:
            typeof parsed.suggestedCardName === 'string' && parsed.suggestedCardName.trim()
              ? parsed.suggestedCardName.trim()
              : cardNames[0] ?? 'Essentials & Groceries',
          isImpulse: Boolean(parsed.isImpulse),
          reason:
            typeof parsed.reason === 'string' && parsed.reason.trim()
              ? parsed.reason.trim()
              : 'Matched from UPI handle and merchant name.',
        },
      });
    } catch (err) {
      const info = classifyGeminiError(err);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  // 4. AI Bank Statement Auto-Importer & Subscription Leak Detector
  apiRouter.post('/ai/parse-statement', async (req, res) => {
    const contentText = typeof req.body?.contentText === 'string' ? req.body.contentText.trim() : '';
    const rawBase64 = typeof req.body?.fileBase64 === 'string' ? req.body.fileBase64.trim() : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : 'application/pdf';
    const cardNames = Array.isArray(req.body?.cardNames)
      ? req.body.cardNames.filter((c: unknown): c is string => typeof c === 'string')
      : [];

    if (!contentText && !rawBase64) {
      res.status(400).json({ error: 'Upload a CSV, TXT, or PDF bank statement to parse.', code: 'BAD_INPUT' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is missing. Add GEMINI_API_KEY in Settings > Secrets to import bank statements.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const promptText = `Parse all DEBIT / withdrawal expense entries from this Indian bank statement (ignore salary credits/deposits).
Available user Salary Cards: ${JSON.stringify(cardNames)}.
Rules:
1. Clean messy UPI/NEFT/SI bank narrations into readable merchant names (e.g., "UPI/DR/432819/BLINKIT/HDFC" -> "Blinkit", "SI/AUTODEBIT/SPOTIFY INDIA" -> "Spotify India").
2. Keep rawNarration concise, extract ISO date YYYY-MM-DD (default to current month if missing), positive INR amount, closest category, best suggestedCardName from the available Salary Cards, and isImpulse boolean.
3. Also detect all recurring subscriptions & auto-debits (e.g., Spotify, Netflix, iCloud, Prime, Gym, WiFi) into the subscriptions array with monthlyAmount and yearlyAmount (monthlyAmount * 12).`;

    try {
      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
      if (rawBase64) {
        const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',')[1] : rawBase64;
        parts.push({
          inlineData: {
            mimeType: mimeType || 'application/pdf',
            data: cleanBase64,
          },
        });
        parts.push({ text: promptText });
      } else {
        parts.push({
          text: `${promptText}\n\nBank Statement Data:\n${contentText.slice(0, 24000)}`,
        });
      }

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: { parts },
        config: {
          systemInstruction:
            'You are BrokeNoMore Bank Statement Analyzer for Indian bank accounts (HDFC, ICICI, SBI, Axis, Kotak). Extract every debit cleanly and accurately identify recurring subscription leaks.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              transactions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    date: { type: Type.STRING, description: 'ISO date YYYY-MM-DD' },
                    merchant: { type: Type.STRING, description: 'Clean merchant name' },
                    rawNarration: { type: Type.STRING, description: 'Original narration snippet' },
                    amount: { type: Type.NUMBER, description: 'Positive debit amount in INR' },
                    category: { type: Type.STRING, enum: [...ALLOWED_CATEGORIES] },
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
                    category: { type: Type.STRING, enum: [...ALLOWED_CATEGORIES] },
                    note: { type: Type.STRING },
                  },
                  required: ['merchant', 'monthlyAmount', 'yearlyAmount', 'category', 'note'],
                },
              },
            },
            required: ['transactions', 'subscriptions'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        transactions?: Array<Record<string, unknown>>;
        subscriptions?: Array<Record<string, unknown>>;
      };

      const transactions = (Array.isArray(parsed.transactions) ? parsed.transactions : [])
        .map((t) => {
          const amount = Math.round(Number(t.amount));
          const merchant = typeof t.merchant === 'string' ? t.merchant.trim() : '';
          if (!merchant || !Number.isFinite(amount) || amount <= 0) return null;
          return {
            date:
              typeof t.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.date.trim())
                ? t.date.trim()
                : new Date().toISOString().slice(0, 10),
            merchant: merchant.slice(0, 80),
            rawNarration: typeof t.rawNarration === 'string' ? t.rawNarration.slice(0, 120) : merchant,
            amount,
            category: normalizeCategory(t.category),
            suggestedCardName:
              typeof t.suggestedCardName === 'string' && t.suggestedCardName.trim()
                ? t.suggestedCardName.trim()
                : cardNames[0] ?? 'Essentials & Groceries',
            isImpulse: Boolean(t.isImpulse),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const subscriptions = (Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [])
        .map((s) => {
          const monthlyAmount = Math.round(Number(s.monthlyAmount));
          const merchant = typeof s.merchant === 'string' ? s.merchant.trim() : '';
          if (!merchant || !Number.isFinite(monthlyAmount) || monthlyAmount <= 0) return null;
          const yearlyAmount = Math.round(Number(s.yearlyAmount) || monthlyAmount * 12);
          return {
            merchant: merchant.slice(0, 60),
            monthlyAmount,
            yearlyAmount,
            category: normalizeCategory(s.category),
            note: typeof s.note === 'string' ? s.note.trim().slice(0, 100) : 'Recurring auto-debit',
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (transactions.length === 0) {
        res.status(422).json({
          error: 'No valid debit transactions were found in that statement. Check the file format and try again.',
          code: 'NO_DEBITS_FOUND',
        });
        return;
      }

      res.json({ statement: { transactions, subscriptions } });
    } catch (err) {
      const info = classifyGeminiError(err);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  // 5. "What-If" Affordability Simulator
  apiRouter.post('/ai/affordability-check', async (req, res) => {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    const profile = req.body?.profile;
    const cardBalances = Array.isArray(req.body?.cardBalances) ? req.body.cardBalances : [];
    const stats = req.body?.stats;

    if (!query || !profile || !stats) {
      res.status(400).json({ error: 'Ask a specific affordability question like "Can I afford ₹3,500 concert tickets?"', code: 'BAD_INPUT' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is missing. Add GEMINI_API_KEY in Settings > Secrets to run Affordability Checks.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: JSON.stringify({
          question: query,
          monthlySalaryINR: profile.monthlyAllowance,
          savingsGoalINR: profile.savingsGoal,
          savingsVaultINR: profile.savingsVault ?? 0,
          remainingBudgetINR: stats.remainingBudget,
          remainingDaysInMonth: stats.remainingDaysInMonth,
          safeToSpendDailyINR: stats.safeToSpendDaily,
          salaryCards: cardBalances.map((cb: Record<string, unknown>) => ({
            cardName: (cb.card as Record<string, unknown>)?.name,
            allocatedINR: (cb.card as Record<string, unknown>)?.allocatedAmount,
            spentINR: cb.spent,
            remainingINR: cb.remaining,
          })),
        }),
        config: {
          systemInstruction:
            'You are BrokeNoMore Affordability Advisor for Indian Gen-Z earners. Evaluate whether the user can afford the requested purchase right now based on their live Salary Card balances, days remaining in the month, and savings goal. Return verdict as strictly "Yes", "Tight", or "No", a short punchy headline, a clear 2-sentence explanation with exact ₹ math, the best recommendedCardName from their salaryCards to absorb the spend (or cover from), and a concise 1-line impactSummary (e.g., "Drops Hangouts card to ₹400 left for 8 days").',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              verdict: {
                type: Type.STRING,
                enum: ['Yes', 'Tight', 'No'],
              },
              headline: { type: Type.STRING },
              explanation: { type: Type.STRING },
              recommendedCardName: { type: Type.STRING },
              impactSummary: { type: Type.STRING },
            },
            required: ['verdict', 'headline', 'explanation', 'recommendedCardName', 'impactSummary'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const rawVerdict = parsed.verdict;
      const verdict =
        rawVerdict === 'Yes' || rawVerdict === 'Tight' || rawVerdict === 'No'
          ? rawVerdict
          : 'Tight';

      res.json({
        result: {
          verdict,
          headline:
            typeof parsed.headline === 'string' && parsed.headline.trim()
              ? parsed.headline.trim()
              : 'Doable with a small tweak',
          explanation:
            typeof parsed.explanation === 'string' && parsed.explanation.trim()
              ? parsed.explanation.trim()
              : 'Check your remaining card balances before confirming this purchase.',
          recommendedCardName:
            typeof parsed.recommendedCardName === 'string' && parsed.recommendedCardName.trim()
              ? parsed.recommendedCardName.trim()
              : 'Hangouts & Fun',
          impactSummary:
            typeof parsed.impactSummary === 'string' && parsed.impactSummary.trim()
              ? parsed.impactSummary.trim()
              : 'Keep an eye on your daily safe-to-spend buffer.',
        },
      });
    } catch (err) {
      const info = classifyGeminiError(err);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  // 6. AI Financial Coach, Roast Card & Custom Quests
  apiRouter.post('/ai/analyze-finances', async (req, res) => {
    const profile = req.body?.profile;
    const transactions = Array.isArray(req.body?.transactions) ? req.body.transactions : [];
    const stats = req.body?.stats;

    if (!profile || !stats) {
      res.status(400).json({ error: 'Missing profile or spending summary for AI analysis.', code: 'BAD_INPUT' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is missing. Add GEMINI_API_KEY in Settings > Secrets to generate your live AI Roast & Quests.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const compactTx = transactions.slice(0, 35).map((t: Record<string, unknown>) => ({
      title: t.title,
      amount: t.amount,
      category: t.category,
      isImpulse: t.isImpulse,
    }));

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: JSON.stringify({
          userName: profile.name,
          monthlySalaryINR: profile.monthlyAllowance,
          savingsGoalINR: profile.savingsGoal,
          totalSpentINR: stats.totalSpent,
          remainingBudgetINR: stats.remainingBudget,
          safeToSpendDailyINR: stats.safeToSpendDaily,
          impulseRatioPercent: stats.impulseRatioPercent,
          topCategory: stats.topCategory,
          categoryTotalsINR: stats.categoryTotals,
          recentTransactions: compactTx,
        }),
        config: {
          systemInstruction:
            'You are BrokeNoMore AI, a sharp, warm, witty Gen-Z Indian personal finance coach. Analyze the user’s real INR spending history and remaining budget. Return: (1) personaTitle: a punchy 2-4 word archetype title (e.g., "Certified Iced Coffee Investor", "Midnight Zomato Loyalist", "Mindful Minimalist"); (2) roastSummary: exactly 2 candid, playful, specific sentences referencing their real top spending leak or merchants without being cruel; (3) actionableTip: 1 concrete money-saving tweak with exact ₹ math tailored to their numbers; (4) customQuests: exactly 2 realistic savings challenges targeting their highest impulse or top spending category, each with a clear title including estimated ₹ saved, short description, xpReward between 150 and 300, targetCategory from the allowed enum, and target count between 2 and 5.',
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
                    targetCategory: {
                      type: Type.STRING,
                      enum: [...ALLOWED_CATEGORIES],
                    },
                    target: { type: Type.INTEGER },
                  },
                  required: ['title', 'description', 'xpReward', 'targetCategory', 'target'],
                },
              },
            },
            required: ['personaTitle', 'roastSummary', 'actionableTip', 'customQuests'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        personaTitle?: string;
        roastSummary?: string;
        actionableTip?: string;
        customQuests?: Array<Record<string, unknown>>;
      };

      const customQuests = (Array.isArray(parsed.customQuests) ? parsed.customQuests : [])
        .slice(0, 2)
        .map((q) => ({
          title: typeof q.title === 'string' && q.title.trim() ? q.title.trim() : 'No-Impulse 3-Day Sprint',
          description:
            typeof q.description === 'string' && q.description.trim()
              ? q.description.trim()
              : 'Skip unplanned spends for 3 consecutive days.',
          xpReward: Math.max(100, Math.min(400, Math.round(Number(q.xpReward) || 200))),
          targetCategory: normalizeCategory(q.targetCategory),
          target: Math.max(1, Math.min(7, Math.round(Number(q.target) || 3))),
        }));

      res.json({
        analysis: {
          personaTitle: parsed.personaTitle?.trim() || 'Smart Budget Explorer',
          roastSummary:
            parsed.roastSummary?.trim() ||
            'Your UPI pin gets more cardio than most gym memberships. A few tiny tweaks will keep your savings goal intact.',
          actionableTip:
            parsed.actionableTip?.trim() ||
            'Cap unplanned treats to 2 per week to protect at least ₹1,200 toward your monthly goal.',
          customQuests,
          generatedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      const info = classifyGeminiError(err);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  // 7. AI Personal Bestie Low-Balance Alert Nudge Generator
  apiRouter.post('/ai/low-balance-nudge', async (req, res) => {
    const categoryName =
      typeof req.body?.categoryName === 'string' ? req.body.categoryName.trim().slice(0, 64) : '';
    const remainingBalance = Math.round(Number(req.body?.remainingBalance));
    const allocatedBudget = Math.round(Number(req.body?.allocatedBudget));
    const percentLeft = Math.max(0, Math.min(100, Math.round(Number(req.body?.percentLeft))));
    const userName =
      typeof req.body?.userName === 'string' ? req.body.userName.trim().slice(0, 32) : '';
    const recentRaw = Array.isArray(req.body?.recentCategoryTransactions)
      ? req.body.recentCategoryTransactions
      : [];

    if (
      !categoryName ||
      !Number.isFinite(remainingBalance) ||
      !Number.isFinite(allocatedBudget) ||
      allocatedBudget <= 0
    ) {
      res.status(400).json({
        error: 'Valid categoryName, remainingBalance, and allocatedBudget are required.',
        code: 'BAD_INPUT',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const recentClean = recentRaw
      .slice(0, 8)
      .map((item: unknown) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        const title =
          typeof obj.title === 'string' ? obj.title.trim().slice(0, 60) : 'Expense';
        const amount = Math.max(0, Math.round(Number(obj.amount) || 0));
        return `${title} (₹${amount})`;
      })
      .filter(Boolean);

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Salary Envelope Card: "${categoryName}"
User First Name: ${userName || 'Bestie'}
Remaining Balance: ₹${Math.max(0, remainingBalance)} out of ₹${allocatedBudget} (${percentLeft}% left)
Recent spends in this card: ${recentClean.length > 0 ? recentClean.join(', ') : 'None yet'}

Write ONE witty, personalized low-balance bestie nudge referencing their actual recent purchases above.`,
        config: {
          systemInstruction: `You are BrokeNoMore's witty, observant Gen-Z Indian financial bestie.
You just noticed one of the user's Salary Envelope Cards dropped critically low.
Rules:
1. Reference their EXACT repeated habits or merchants from the recent spends list (e.g. if Starbucks/Third Wave/coffee shows up: "Don't buy more coffee bestie, sleep is free and you only have ₹180 left 😭"; if Zomato/Swiggy: "Delete Zomato for the next 6 days, Maggi era starts now 💀").
2. Keep "title" strictly under 32 characters (punchy, playful).
3. Keep "message" strictly under 115 characters (warm, witty, empathetic, NEVER toxic, mean, or shaming).
4. Return a single fitting emoji in "emoji" (e.g. "☕", "🍜", "🚨", "💅", "🛺").
5. Return a crisp 2-word vibeTag (e.g. "Maggi Era", "Coffee Freeze", "Wallet SOS", "Cart Pause").
6. Always use Indian Rupees (₹).`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Short punchy alert title under 32 chars.' },
              message: {
                type: Type.STRING,
                description: 'Witty, empathetic bestie nudge under 115 chars.',
              },
              emoji: { type: Type.STRING, description: 'Single expressive emoji.' },
              vibeTag: { type: Type.STRING, description: 'Short 2-word vibe label.' },
            },
            required: ['title', 'message', 'emoji', 'vibeTag'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        title?: string;
        message?: string;
        emoji?: string;
        vibeTag?: string;
      };

      const title = (typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim()
        : `${categoryName} Low!`
      ).slice(0, 32);
      const message = (typeof parsed.message === 'string' && parsed.message.trim()
        ? parsed.message.trim()
        : `Only ₹${Math.max(0, remainingBalance)} left on ${categoryName} — pause non-essentials bestie!`
      ).slice(0, 115);
      const emoji =
        typeof parsed.emoji === 'string' && parsed.emoji.trim() ? parsed.emoji.trim().slice(0, 4) : '🚨';
      const vibeTag = (typeof parsed.vibeTag === 'string' && parsed.vibeTag.trim()
        ? parsed.vibeTag.trim()
        : 'Wallet SOS'
      ).slice(0, 20);

      res.json({
        nudge: { title, message, emoji, vibeTag },
      });
    } catch (err) {
      const info = classifyGeminiError(err);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  // Structured JSON 404 for unmatched /api/* endpoints (never return SPA HTML)
  apiRouter.use((_req, res) => {
    res.status(404).json({ error: 'API route not found.', code: 'NOT_FOUND' });
  });

  app.use('/api', apiRouter);

  // Structured JSON error handler for malformed request bodies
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
          error: status === 413 ? 'Uploaded file or payload is too large.' : 'Invalid JSON request payload.',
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
