import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import vercelApiHandler from './api/index';

function startTestServer() {
  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    const server = http.createServer(vercelApiHandler);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('Vercel serverless entry point serves /api/health as JSON with status ok', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /application\/json/i);
    const body = (await res.json()) as { status?: string; ok?: boolean; app?: string };
    assert.equal(body.status, 'ok');
    assert.equal(body.ok, true);
    assert.equal(body.app, 'BrokeNoMore');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Unknown /api/* routes return structured JSON 404 instead of SPA HTML', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/non-existent-route`);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type') ?? '', /application\/json/i);
    const body = (await res.json()) as { code?: string; error?: string };
    assert.equal(body.code, 'NOT_FOUND');
    assert.ok(body.error);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('/api/ai/parse-expenses validates empty input and malformed JSON with JSON 400 responses', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const emptyRes = await fetch(`${baseUrl}/api/ai/parse-expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '   ' }),
    });
    assert.equal(emptyRes.status, 400);
    assert.match(emptyRes.headers.get('content-type') ?? '', /application\/json/i);
    const emptyBody = (await emptyRes.json()) as { code?: string };
    assert.equal(emptyBody.code, 'BAD_INPUT');

    const badJsonRes = await fetch(`${baseUrl}/api/ai/parse-expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(badJsonRes.status, 400);
    assert.match(badJsonRes.headers.get('content-type') ?? '', /application\/json/i);
    const badJsonBody = (await badJsonRes.json()) as { code?: string };
    assert.equal(badJsonBody.code, 'BAD_JSON');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('/api/ai/low-balance-nudge validates required budget fields with JSON 400', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/ai/low-balance-nudge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ categoryName: '', remainingBalance: 100, allocatedBudget: 0 }),
    });
    assert.equal(res.status, 400);
    assert.match(res.headers.get('content-type') ?? '', /application\/json/i);
    const body = (await res.json()) as { code?: string };
    assert.equal(body.code, 'BAD_INPUT');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

