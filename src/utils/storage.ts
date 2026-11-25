import type { AppState, CoolOffItem } from '../types';
import { createDefaultCards, createRichMultiMonthDemoState } from './finance';
import { findMatchingCardForCategory } from './upi';

const STORAGE_KEY = 'brokenomore_state_v2';
const LEGACY_KEY = 'coinquest_ai_state_v1';

function sanitizeCoolOffItems(raw: unknown): CoolOffItem[] {
  if (!Array.isArray(raw)) return [];
  const clean: CoolOffItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
    const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : '';
    const amount = Math.round(Number(obj.amount));
    if (!id || !title || !Number.isFinite(amount) || amount <= 0) continue;
    const verdict =
      obj.verdict === 'Yes' || obj.verdict === 'Tight' || obj.verdict === 'No'
        ? obj.verdict
        : 'Tight';
    clean.push({
      id,
      title: title.slice(0, 80),
      amount,
      verdict,
      recommendedCardName:
        typeof obj.recommendedCardName === 'string' ? obj.recommendedCardName.slice(0, 60) : 'Hangouts & Fun',
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
      expiresAt:
        typeof obj.expiresAt === 'string'
          ? obj.expiresAt
          : new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    });
  }
  return clean;
}

function sanitizeRolledOverByMonth(
  raw: unknown
): Record<string, Record<string, number>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, Record<string, number>> = {};
  for (const [monthKey, cardMap] of Object.entries(raw as Record<string, unknown>)) {
    if (!cardMap || typeof cardMap !== 'object' || Array.isArray(cardMap)) continue;
    const cleanCards: Record<string, number> = {};
    for (const [cardId, val] of Object.entries(cardMap as Record<string, unknown>)) {
      const num = Number(val);
      if (Number.isFinite(num) && num > 0) {
        cleanCards[cardId] = Math.round(num);
      }
    }
    if (Object.keys(cleanCards).length > 0) {
      result[monthKey] = cleanCards;
    }
  }
  return result;
}

export function loadAppState(): AppState {
  try {
    const rawV2 = window.localStorage.getItem(STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<AppState>;
      if (parsed && parsed.profile && Array.isArray(parsed.transactions) && Array.isArray(parsed.quests)) {
        const allowance = Number.isFinite(parsed.profile.monthlyAllowance)
          ? parsed.profile.monthlyAllowance
          : 50000;
        const goal = Number.isFinite(parsed.profile.savingsGoal)
          ? parsed.profile.savingsGoal
          : 10000;
        const cards =
          Array.isArray(parsed.cards) && parsed.cards.length > 0
            ? parsed.cards
            : createDefaultCards(Math.max(2000, allowance - goal));

        return {
          profile: {
            name:
              typeof parsed.profile.name === 'string' && parsed.profile.name.trim()
                ? parsed.profile.name
                : 'Aarav',
            monthlyAllowance: allowance,
            savingsGoal: goal,
            savingsVault: Number.isFinite(parsed.profile.savingsVault)
              ? parsed.profile.savingsVault
              : 0,
            xp: Number.isFinite(parsed.profile.xp) ? parsed.profile.xp : 0,
            level: Number.isFinite(parsed.profile.level) ? parsed.profile.level : 1,
            streakDays: Number.isFinite(parsed.profile.streakDays) ? parsed.profile.streakDays : 1,
            hasCompletedOnboarding:
              typeof parsed.profile.hasCompletedOnboarding === 'boolean'
                ? parsed.profile.hasCompletedOnboarding
                : true,
            rolledOverByMonth: sanitizeRolledOverByMonth(parsed.profile.rolledOverByMonth),
          },
          cards,
          merchantMemory:
            parsed.merchantMemory && typeof parsed.merchantMemory === 'object'
              ? parsed.merchantMemory
              : {},
          transactions: parsed.transactions,
          quests: parsed.quests,
          aiAnalysis: parsed.aiAnalysis ?? null,
          coolOffItems: sanitizeCoolOffItems(parsed.coolOffItems),
        };
      }
    }

    // Migrate seamlessly from legacy CoinQuest AI state if present
    const rawLegacy = window.localStorage.getItem(LEGACY_KEY);
    if (rawLegacy) {
      const legacy = JSON.parse(rawLegacy) as Partial<AppState>;
      if (legacy && legacy.profile && Array.isArray(legacy.transactions)) {
        const allowance = Number.isFinite(legacy.profile.monthlyAllowance)
          ? legacy.profile.monthlyAllowance
          : 10000;
        const goal = Number.isFinite(legacy.profile.savingsGoal)
          ? legacy.profile.savingsGoal
          : 2500;
        const migratedCards = createDefaultCards(Math.max(2000, allowance - goal));
        const migratedTxs = legacy.transactions.map((tx) => ({
          ...tx,
          cardId: tx.cardId ?? findMatchingCardForCategory(migratedCards, tx.category)?.id,
        }));

        const migrated: AppState = {
          profile: {
            name: legacy.profile.name || 'Aarav',
            monthlyAllowance: allowance,
            savingsGoal: goal,
            savingsVault: 0,
            xp: legacy.profile.xp ?? 0,
            level: legacy.profile.level ?? 1,
            streakDays: legacy.profile.streakDays ?? 1,
            hasCompletedOnboarding: true,
          },
          cards: migratedCards,
          merchantMemory: {},
          transactions: migratedTxs,
          quests: Array.isArray(legacy.quests) ? legacy.quests : [],
          aiAnalysis: legacy.aiAnalysis ?? null,
          coolOffItems: [],
        };
        saveAppState(migrated);
        return migrated;
      }
    }

    // First-time visit: load rich multi-month data and show onboarding questionnaire unless skipped
    const skipOnboarding =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1';
    return createRichMultiMonthDemoState(new Date(), skipOnboarding);
  } catch {
    return createRichMultiMonthDemoState(new Date(), true);
  }
}

export function saveAppState(state: AppState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}
