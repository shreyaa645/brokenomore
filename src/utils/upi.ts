import type { ExpenseCategory, ParsedUpiQr, SalaryCard } from '../types';

const MCC_CATEGORY_MAP: Record<string, ExpenseCategory> = {
  // Food & Restaurants
  '5812': 'Food & Delivery',
  '5814': 'Food & Delivery',
  '5811': 'Food & Delivery',
  // Chai, Coffee & Bakeries
  '5813': 'Chai & Coffee',
  '5462': 'Chai & Coffee',
  '5441': 'Chai & Coffee',
  // Groceries & Supermarkets
  '5411': 'Essentials',
  '5422': 'Essentials',
  '5499': 'Essentials',
  '5912': 'Essentials',
  // Transit, Auto, Cabs & Fuel
  '4111': 'Auto & Metro',
  '4121': 'Auto & Metro',
  '4131': 'Auto & Metro',
  '4789': 'Auto & Metro',
  '5541': 'Auto & Metro',
  '5542': 'Auto & Metro',
  // Shopping, Apparel & Skincare
  '5651': 'Shopping & Skincare',
  '5691': 'Shopping & Skincare',
  '5621': 'Shopping & Skincare',
  '5661': 'Shopping & Skincare',
  '5977': 'Shopping & Skincare',
  '5311': 'Shopping & Skincare',
  // Hangouts & Entertainment
  '7832': 'Hangouts',
  '7922': 'Hangouts',
  '7933': 'Hangouts',
  '7999': 'Hangouts',
  // Subscriptions, Telecom & Utilities
  '4814': 'Subscriptions',
  '4899': 'Subscriptions',
  '4900': 'Subscriptions',
  '5815': 'Subscriptions',
  '5816': 'Subscriptions',
  '5817': 'Subscriptions',
  '5818': 'Subscriptions',
};

const VPA_REGEX = /^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/;

function prettyNameFromVpa(vpa: string): string {
  const handle = vpa.split('@')[0] ?? vpa;
  const cleaned = handle
    .replace(/[._-]+/g, ' ')
    .replace(/\d+/g, '')
    .trim();
  if (!cleaned) return vpa;
  return cleaned
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export function parseUpiUri(input: string): ParsedUpiQr | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Bare UPI ID (e.g., ramesh.chai@okicici)
  if (!trimmed.includes('://') && VPA_REGEX.test(trimmed)) {
    const vpa = trimmed.toLowerCase();
    return {
      raw: trimmed,
      vpa,
      payeeName: prettyNameFromVpa(vpa),
    };
  }

  // Standard NPCI UPI QR string (upi://pay?pa=...&pn=...&mc=...&am=...)
  const normalized = trimmed.startsWith('upi://')
    ? trimmed
    : trimmed.toLowerCase().includes('pa=')
      ? `upi://pay?${trimmed.replace(/^\?/, '')}`
      : '';

  if (!normalized) return null;

  try {
    const queryIdx = normalized.indexOf('?');
    if (queryIdx === -1) return null;
    const params = new URLSearchParams(normalized.slice(queryIdx + 1));
    const pa = (params.get('pa') ?? '').trim().toLowerCase();
    if (!pa || !VPA_REGEX.test(pa)) return null;

    const pnRaw = (params.get('pn') ?? '').trim();
    const payeeName = pnRaw ? decodeURIComponent(pnRaw.replace(/\+/g, ' ')) : prettyNameFromVpa(pa);
    const mcRaw = (params.get('mc') ?? '').trim();
    const mcc = /^\d{4}$/.test(mcRaw) && mcRaw !== '0000' ? mcRaw : undefined;

    const amRaw = (params.get('am') ?? '').trim();
    const parsedAm = amRaw ? Number(amRaw) : NaN;
    const amount = Number.isFinite(parsedAm) && parsedAm > 0 ? Math.round(parsedAm) : undefined;

    const tnRaw = (params.get('tn') ?? '').trim();
    const note = tnRaw ? decodeURIComponent(tnRaw.replace(/\+/g, ' ')) : undefined;

    return {
      raw: trimmed,
      vpa: pa,
      payeeName,
      mcc,
      amount,
      note,
    };
  } catch {
    return null;
  }
}

export function mapMccToCategory(mcc?: string): ExpenseCategory | null {
  if (!mcc) return null;
  return MCC_CATEGORY_MAP[mcc.trim()] ?? null;
}

export function findMatchingCardForCategory(
  cards: SalaryCard[],
  category: ExpenseCategory,
  preferredCardName?: string
): SalaryCard | null {
  if (cards.length === 0) return null;

  if (preferredCardName) {
    const normalizedPref = preferredCardName.trim().toLowerCase();
    const exactName = cards.find((c) => c.name.trim().toLowerCase() === normalizedPref);
    if (exactName) return exactName;
    const partialName = cards.find(
      (c) =>
        c.name.toLowerCase().includes(normalizedPref) ||
        normalizedPref.includes(c.name.toLowerCase())
    );
    if (partialName) return partialName;
  }

  const directCategoryMatch = cards.find((c) => c.categories.includes(category));
  if (directCategoryMatch) return directCategoryMatch;

  // Keyword fallback on card names
  const keywordMap: Record<ExpenseCategory, string[]> = {
    'Food & Delivery': ['food', 'dining', 'eat', 'meal', 'zomato'],
    'Chai & Coffee': ['food', 'dining', 'chai', 'coffee', 'cafe', 'fun', 'hangout'],
    'Auto & Metro': ['travel', 'commute', 'transport', 'auto', 'metro', 'cab'],
    'Shopping & Skincare': ['shop', 'skincare', 'style', 'fashion', 'personal'],
    Hangouts: ['hangout', 'fun', 'social', 'party', 'weekend', 'entertainment'],
    Subscriptions: ['bill', 'sub', 'utility', 'rent', 'essential'],
    Essentials: ['essential', 'grocer', 'home', 'need', 'bill'],
  };

  const keywords = keywordMap[category] ?? [];
  for (const card of cards) {
    const lowerName = card.name.toLowerCase();
    if (keywords.some((kw) => lowerName.includes(kw))) {
      return card;
    }
  }

  return cards[0];
}

export interface AutoRouteResult {
  card: SalaryCard | null;
  category: ExpenseCategory;
  layer: 'vpa-memory' | 'mcc-code' | 'needs-ai';
  label: string;
}

export function resolveAutoCardRoute(params: {
  vpa: string;
  mcc?: string;
  cards: SalaryCard[];
  merchantMemory: Record<string, string>;
}): AutoRouteResult {
  const { vpa, mcc, cards, merchantMemory } = params;
  const normalizedVpa = vpa.trim().toLowerCase();

  // Layer 1: VPA Memory (0ms instant match)
  const rememberedCardId = merchantMemory[normalizedVpa];
  if (rememberedCardId) {
    const card = cards.find((c) => c.id === rememberedCardId) ?? null;
    if (card) {
      return {
        card,
        category: card.categories[0] ?? 'Essentials',
        layer: 'vpa-memory',
        label: 'Layer 1 · VPA Memory (0ms)',
      };
    }
  }

  // Layer 2: ISO 18245 MCC Code deterministic mapping
  const mccCategory = mapMccToCategory(mcc);
  if (mccCategory) {
    const matchedCard = findMatchingCardForCategory(cards, mccCategory);
    return {
      card: matchedCard,
      category: mccCategory,
      layer: 'mcc-code',
      label: `Layer 2 · MCC ${mcc} (${mccCategory})`,
    };
  }

  // Layer 3: Needs Gemini AI inference
  return {
    card: cards[0] ?? null,
    category: 'Essentials',
    layer: 'needs-ai',
    label: 'Layer 3 · AI Smart Inference',
  };
}

export function buildUpiDeepLink(params: {
  vpa: string;
  payeeName: string;
  amount: number;
  note?: string;
}): string {
  const query = new URLSearchParams();
  query.set('pa', params.vpa.trim());
  query.set('pn', params.payeeName.trim());
  if (params.amount > 0) {
    query.set('am', String(Math.round(params.amount)));
  }
  query.set('cu', 'INR');
  if (params.note?.trim()) {
    query.set('tn', params.note.trim().slice(0, 60));
  }
  return `upi://pay?${query.toString()}`;
}
