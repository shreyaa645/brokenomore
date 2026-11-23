import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUpiDeepLink,
  mapMccToCategory,
  parseUpiUri,
  resolveAutoCardRoute,
} from './upi';
import { createRichMultiMonthDemoState } from './finance';

test('parseUpiUri decodes NPCI UPI QR parameters and bare VPAs', () => {
  const qr = parseUpiUri(
    'upi://pay?pa=zomato.india@okicici&pn=Zomato%20Kitchen&mc=5812&am=349&tn=Lunch%20Order'
  );
  assert.ok(qr);
  assert.equal(qr.vpa, 'zomato.india@okicici');
  assert.equal(qr.payeeName, 'Zomato Kitchen');
  assert.equal(qr.mcc, '5812');
  assert.equal(qr.amount, 349);
  assert.equal(qr.note, 'Lunch Order');

  const bare = parseUpiUri('ramesh.chai@okicici');
  assert.ok(bare);
  assert.equal(bare.vpa, 'ramesh.chai@okicici');
  assert.equal(bare.payeeName, 'Ramesh Chai');
  assert.equal(bare.mcc, undefined);

  assert.equal(parseUpiUri('not-a-valid-upi'), null);
});

test('mapMccToCategory deterministically maps ISO 18245 merchant category codes', () => {
  assert.equal(mapMccToCategory('5812'), 'Food & Delivery');
  assert.equal(mapMccToCategory('5411'), 'Essentials');
  assert.equal(mapMccToCategory('4121'), 'Auto & Metro');
  assert.equal(mapMccToCategory('5977'), 'Shopping & Skincare');
  assert.equal(mapMccToCategory('9999'), null);
});

test('resolveAutoCardRoute runs Layer 1 VPA memory, Layer 2 MCC, and Layer 3 AI fallback in order', () => {
  const demo = createRichMultiMonthDemoState();

  // Layer 1: VPA Memory (0ms)
  const l1 = resolveAutoCardRoute({
    vpa: 'thirdwave@okhdfcbank',
    mcc: '5411', // Even if MCC differs, VPA memory wins
    cards: demo.cards,
    merchantMemory: demo.merchantMemory,
  });
  assert.equal(l1.layer, 'vpa-memory');
  assert.equal(l1.card?.id, 'card_food');

  // Layer 2: MCC Code Mapping
  const l2 = resolveAutoCardRoute({
    vpa: 'new.uber.cab@okaxis',
    mcc: '4121',
    cards: demo.cards,
    merchantMemory: demo.merchantMemory,
  });
  assert.equal(l2.layer, 'mcc-code');
  assert.equal(l2.card?.id, 'card_travel');

  // Layer 3: Needs Gemini AI inference
  const l3 = resolveAutoCardRoute({
    vpa: 'ramesh.chai@okicici',
    cards: demo.cards,
    merchantMemory: demo.merchantMemory,
  });
  assert.equal(l3.layer, 'needs-ai');
});

test('buildUpiDeepLink constructs standard NPCI upi://pay link with INR currency', () => {
  const url = buildUpiDeepLink({
    vpa: 'thirdwave@okhdfcbank',
    payeeName: 'Third Wave Coffee',
    amount: 245,
    note: 'Iced Latte',
  });
  assert.ok(url.startsWith('upi://pay?'));
  assert.ok(url.includes('pa=thirdwave%40okhdfcbank'));
  assert.ok(url.includes('am=245'));
  assert.ok(url.includes('cu=INR'));
});
