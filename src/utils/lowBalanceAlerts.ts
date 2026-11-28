import type {
  LowBalanceAlertItem,
  LowBalanceNudgeRequest,
  LowBalanceNudgeResponse,
  LowBalanceThresholdTier,
  SalaryCardBalance,
  Transaction,
} from '../types';
import { formatINR } from './finance';

export const ALERTED_CYCLES_STORAGE_KEY = 'brokenomore_alerted_cycles';
export const ALERT_HISTORY_STORAGE_KEY = 'brokenomore_nudge_history_v1';
export const PUSH_OPT_IN_STORAGE_KEY = 'brokenomore_push_alerts_enabled';

export interface LowBalanceTriggerCandidate {
  cardId: string;
  cardName: string;
  remainingBalance: number;
  allocatedBudget: number;
  percentLeft: number;
  tier: LowBalanceThresholdTier;
  cooldownKey: string;
}

export function buildCooldownKey(
  cardId: string,
  cycleMonthKey: string,
  tier: LowBalanceThresholdTier
): string {
  return `${cardId}_${cycleMonthKey}_${tier}`;
}

export function getLowBalanceTier(
  remainingBalance: number,
  allocatedBudget: number
): { tier: LowBalanceThresholdTier; percentLeft: number } | null {
  if (!Number.isFinite(allocatedBudget) || allocatedBudget <= 0) return null;
  const safeRemaining = Math.max(0, Math.round(remainingBalance));
  const percentLeft = Math.max(
    0,
    Math.min(100, Math.round((safeRemaining / allocatedBudget) * 100))
  );

  // Critical tier: <= 5% left or <= ₹100 remaining
  if (percentLeft <= 5 || safeRemaining <= 100) {
    return { tier: '5pct', percentLeft };
  }

  // Warning tier: < 20% left or <= ₹300 remaining
  if (percentLeft < 20 || safeRemaining <= 300) {
    return { tier: '20pct', percentLeft };
  }

  return null;
}

/**
 * Pure threshold & anti-spam cooldown evaluator.
 * Fires once per card per cycle when crossing 20% (or <= ₹300) and once when crossing 5% (or <= ₹100).
 */
export function evaluateLowBalanceTriggers(
  cardBalances: SalaryCardBalance[],
  alertedCycles: Record<string, boolean>,
  cycleMonthKey: string,
  affectedCardIds?: Set<string>
): {
  triggers: LowBalanceTriggerCandidate[];
  nextAlertedCycles: Record<string, boolean>;
} {
  const nextAlertedCycles: Record<string, boolean> = { ...alertedCycles };
  const triggers: LowBalanceTriggerCandidate[] = [];

  for (const cb of cardBalances) {
    if (affectedCardIds && affectedCardIds.size > 0 && !affectedCardIds.has(cb.card.id)) {
      continue;
    }

    const evaluation = getLowBalanceTier(cb.remaining, cb.card.allocatedAmount);
    if (!evaluation) continue;

    const { tier, percentLeft } = evaluation;
    const key = buildCooldownKey(cb.card.id, cycleMonthKey, tier);
    if (nextAlertedCycles[key]) {
      continue;
    }

    // Mark current tier as alerted (and if jumping straight into 5pct, also mark 20pct so we don't double-fire)
    nextAlertedCycles[key] = true;
    if (tier === '5pct') {
      nextAlertedCycles[buildCooldownKey(cb.card.id, cycleMonthKey, '20pct')] = true;
    }

    triggers.push({
      cardId: cb.card.id,
      cardName: cb.card.name,
      remainingBalance: Math.max(0, Math.round(cb.remaining)),
      allocatedBudget: Math.round(cb.card.allocatedAmount),
      percentLeft,
      tier,
      cooldownKey: key,
    });
  }

  // Prioritize the most urgent card first (lowest percentLeft / remaining)
  triggers.sort((a, b) => a.percentLeft - b.percentLeft || a.remainingBalance - b.remainingBalance);

  return { triggers, nextAlertedCycles };
}

/**
 * Resets a card's cooldown flags for the active cycle when topped up via Card-to-Card Cover.
 */
export function clearCardAlertCooldown(
  alertedCycles: Record<string, boolean>,
  cardId: string,
  cycleMonthKey: string
): Record<string, boolean> {
  const next = { ...alertedCycles };
  delete next[buildCooldownKey(cardId, cycleMonthKey, '20pct')];
  delete next[buildCooldownKey(cardId, cycleMonthKey, '5pct')];
  return next;
}

export function getRecentCardTransactions(
  transactions: Transaction[],
  cardId: string,
  limit = 6
): Array<{ title: string; amount: number }> {
  return transactions
    .filter((tx) => tx.cardId === cardId)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, limit)
    .map((tx) => ({ title: tx.title, amount: tx.amount }));
}

function clamp(text: string, maxLen: number): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Fast, witty client-side fallback bank keyed by actual spending habits & card categories
 * so low-balance alerts work seamlessly offline or if Gemini is rate-limited.
 */
export function buildFallbackLowBalanceNudge(
  input: LowBalanceNudgeRequest
): LowBalanceNudgeResponse {
  const remText = formatINR(Math.max(0, input.remainingBalance));
  const combinedHistory = input.recentCategoryTransactions
    .map((t) => t.title.toLowerCase())
    .join(' ');
  const catLower = input.categoryName.toLowerCase();
  const bestie = input.userName?.trim() ? input.userName.trim() : 'bestie';

  // Pattern 1: Coffee / Cafe habit
  if (/(coffee|latte|starbucks|third wave|blue tokai|chai|cappuccino|brew)/i.test(combinedHistory)) {
    return {
      title: clamp('Coffee Freeze Activated', 32),
      message: clamp(
        `Skip the iced latte ${bestie}, sleep is free & ${input.categoryName} only has ${remText} left 😭`,
        115
      ),
      emoji: '☕',
      vibeTag: 'Coffee Freeze',
    };
  }

  // Pattern 2: Food delivery apps
  if (/(zomato|swiggy|biryani|pizza|burger|fries|dominos|kfc)/i.test(combinedHistory)) {
    return {
      title: clamp('Maggi Era Starts Now', 32),
      message: clamp(
        `Mute Zomato & Swiggy ${bestie} — only ${remText} left on ${input.categoryName} 💀`,
        115
      ),
      emoji: '🍜',
      vibeTag: 'Maggi Era',
    };
  }

  // Pattern 3: Quick commerce / groceries
  if (/(blinkit|zepto|instamart|bigbasket|grocer|milk|protein)/i.test(combinedHistory)) {
    return {
      title: clamp('10-Min Cart Warning', 32),
      message: clamp(
        `Close Blinkit ${bestie}, check the fridge first — ${remText} left in ${input.categoryName} 🧺`,
        115
      ),
      emoji: '🥬',
      vibeTag: 'Fridge Check',
    };
  }

  // Pattern 4: Commute / Uber / Auto
  if (
    /(uber|ola|rapido|auto|metro|cab|petrol|flight|train)/i.test(combinedHistory) ||
    catLower.includes('travel') ||
    catLower.includes('commute')
  ) {
    return {
      title: clamp('Metro Arc Unlocked', 32),
      message: clamp(
        `No surge-price cabs ${bestie}, ${input.categoryName} is running on fumes with ${remText} left 🚇`,
        115
      ),
      emoji: '🛺',
      vibeTag: 'Metro Arc',
    };
  }

  // Pattern 5: Shopping / Skincare / Fashion
  if (
    /(nykaa|zudio|myntra|zara|hm|amazon|flipkart|sneaker|lip|shirt|skincare)/i.test(
      combinedHistory
    ) ||
    catLower.includes('shop') ||
    catLower.includes('skin')
  ) {
    return {
      title: clamp('Step Away From Cart', 32),
      message: clamp(
        `Wishlist it & walk away ${bestie} — only ${remText} left in ${input.categoryName} 🛍️`,
        115
      ),
      emoji: '💅',
      vibeTag: 'Cart Pause',
    };
  }

  // Pattern 6: Hangouts & Fun
  if (catLower.includes('hangout') || catLower.includes('fun') || /(bowling|movie|club|bar|dinner)/i.test(combinedHistory)) {
    return {
      title: clamp('House Party Era Only', 32),
      message: clamp(
        `Tell the group chat it's chai-at-home week ${bestie} — ${remText} left on ${input.categoryName} 🏠`,
        115
      ),
      emoji: '🪩',
      vibeTag: 'Chill Night',
    };
  }

  // Pattern 7: Bills & Subscriptions
  if (catLower.includes('bill') || catLower.includes('sub') || /(spotify|netflix|icloud|wifi|prime)/i.test(combinedHistory)) {
    return {
      title: clamp('Sub Leak Alert', 32),
      message: clamp(
        `Auto-debits are lurking ${bestie} — ${input.categoryName} is down to ${remText} (${input.percentLeft}%) 🧾`,
        115
      ),
      emoji: '📡',
      vibeTag: 'Audit Subs',
    };
  }

  // Pattern 8: Food general
  if (catLower.includes('food') || catLower.includes('dining')) {
    return {
      title: clamp('Home Cooking Arc', 32),
      message: clamp(
        `Chef mode ON ${bestie} — ${input.categoryName} only has ${remText} (${input.percentLeft}%) left 🍳`,
        115
      ),
      emoji: '🍳',
      vibeTag: 'Chef Mode',
    };
  }

  // Default warm Gen-Z bestie nudge
  return {
    title: clamp(`${input.categoryName} Low!`, 32),
    message: clamp(
      `Gentle heads-up ${bestie}: only ${remText} (${input.percentLeft}%) left on ${input.categoryName}. Cover it?`,
      115
    ),
    emoji: '🚨',
    vibeTag: 'Wallet SOS',
  };
}

export function loadAlertedCycles(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(ALERTED_CYCLES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof k === 'string' && v === true) clean[k] = true;
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveAlertedCycles(map: Record<string, boolean>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ALERTED_CYCLES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadAlertHistory(): LowBalanceAlertItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ALERT_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is LowBalanceAlertItem =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as LowBalanceAlertItem).id === 'string' &&
            typeof (item as LowBalanceAlertItem).message === 'string'
        )
      )
      .slice(0, 25);
  } catch {
    return [];
  }
}

export function saveAlertHistory(items: LowBalanceAlertItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ALERT_HISTORY_STORAGE_KEY, JSON.stringify(items.slice(0, 25)));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadPushOptIn(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(PUSH_OPT_IN_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function savePushOptIn(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PUSH_OPT_IN_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage issues
  }
}

/**
 * Dispatches a native browser / PWA notification via ServiceWorkerRegistration.showNotification
 * ONLY if the user has opted in and Notification.permission === 'granted'.
 */
export async function dispatchNativeLowBalancePush(
  alert: LowBalanceAlertItem,
  pushEnabled: boolean
): Promise<boolean> {
  if (typeof window === 'undefined' || !pushEnabled) return false;
  if (!('Notification' in window) || window.Notification.permission !== 'granted') {
    return false;
  }

  const title = `${alert.emoji} ${alert.title}`;
  const options: NotificationOptions = {
    body: `${alert.message} (${formatINR(alert.remainingBalance)} left)`,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: `brokenomore-low-${alert.cardId}-${alert.tier}`,
    data: { cardId: alert.cardId },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
    new window.Notification(title, options);
    return true;
  } catch {
    return false;
  }
}
