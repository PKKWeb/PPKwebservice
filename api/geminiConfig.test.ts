import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApiApp } from './index.ts';
import {
  clearRejectedGeminiKeysForTest,
  isGeminiAuthFailure,
  isGeminiAuthRejected,
  isUsableGeminiApiKey,
  markGeminiAuthRejected,
  resolveApiKey,
} from './geminiConfig.ts';
import { createInitialSimulationState } from '../src/simsales/simSalesEngine.ts';

test('isUsableGeminiApiKey rejects placeholders, empty values, and AQ. OAuth tokens', () => {
  assert.equal(isUsableGeminiApiKey(undefined), false);
  assert.equal(isUsableGeminiApiKey(null), false);
  assert.equal(isUsableGeminiApiKey(''), false);
  assert.equal(isUsableGeminiApiKey('   '), false);
  assert.equal(isUsableGeminiApiKey('__AISTUDIO_SECRET_GEMINI_KEY__'), false);
  assert.equal(isUsableGeminiApiKey('AQ.Ab8RN6MockPreviewTokenWithoutApiKeyAccess'), false);
  assert.equal(isUsableGeminiApiKey('AIzaSyDummyValidLookingApiKeyFormat123456'), true);
});

test('isGeminiAuthFailure detects 401/403 and ACCESS_TOKEN_TYPE_UNSUPPORTED messages', () => {
  assert.equal(isGeminiAuthFailure({ status: 401, message: 'Unauthorized' }), true);
  assert.equal(isGeminiAuthFailure({ status: 403, message: 'Forbidden' }), true);
  assert.equal(
    isGeminiAuthFailure(
      new Error(
        '{"error":{"code":401,"message":"API key not valid. Please pass a valid API key.","status":"UNAUTHENTICATED","details":[{"reason":"ACCESS_TOKEN_TYPE_UNSUPPORTED"}]}}'
      )
    ),
    true
  );
  assert.equal(isGeminiAuthFailure({ status: 429, message: 'RESOURCE_EXHAUSTED' }), false);
  assert.equal(isGeminiAuthFailure(new Error('Network timeout')), false);
});

test('resolveApiKey skips rejected keys and ignores unsupported .env tokens', () => {
  const originalKey = process.env.GEMINI_API_KEY;
  clearRejectedGeminiKeysForTest();

  try {
    process.env.GEMINI_API_KEY = '__AISTUDIO_SECRET_PLACEHOLDER__';
    // Even if .env exists in workspace with an AQ. token, resolveApiKey must return null
    const resolvedFromWorkspace = resolveApiKey();
    assert.equal(resolvedFromWorkspace, null);

    const syntheticKey = 'AIzaSyUnitTestSyntheticKey999999';
    process.env.GEMINI_API_KEY = syntheticKey;
    assert.equal(resolveApiKey(), syntheticKey);
    assert.equal(isGeminiAuthRejected(syntheticKey), false);

    markGeminiAuthRejected(syntheticKey);
    assert.equal(isGeminiAuthRejected(syntheticKey), true);
    assert.equal(resolveApiKey(), null);

    clearRejectedGeminiKeysForTest();
    assert.equal(isGeminiAuthRejected(syntheticKey), false);
    assert.equal(resolveApiKey(), syntheticKey);
  } finally {
    clearRejectedGeminiKeysForTest();
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }
  }
});

test('/api/simsales/visit/turn short-circuits on 401 auth failure without retrying or spamming logs', async () => {
  let modelCallCount = 0;
  const warnedMessages: string[] = [];
  const origWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    warnedMessages.push(args.map((a) => String(a)).join(' '));
  };

  const authFailingMockAi = {
    models: {
      generateContent: async () => {
        modelCallCount += 1;
        const err = new Error(
          '{"error":{"code":401,"message":"API key not valid. Please pass a valid API key.","status":"UNAUTHENTICATED","details":[{"reason":"ACCESS_TOKEN_TYPE_UNSUPPORTED"}]}}'
        ) as Error & { status?: number };
        err.status = 401;
        throw err;
      },
    },
  };

  const app = createApiApp({
    aiClientProvider: () => authFailingMockAi as never,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const state = createInitialSimulationState();
    const res = await fetch(`${baseUrl}/api/simsales/visit/turn`, {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ state }),
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      ok: boolean;
      engineMode: string;
      fallbackReason: string | null;
      newTurns: unknown[];
    };
    assert.equal(body.ok, true);
    assert.equal(body.engineMode, 'deterministic');
    assert.equal(body.fallbackReason, 'auth_unavailable');
    assert.equal(body.newTurns.length, 2);
    // Short-circuits after the first 401 rather than retrying gemini-3.5-flash-lite
    assert.equal(modelCallCount, 1);
    assert.equal(
      warnedMessages.filter((m) => m.includes('simsales-gemini')).length,
      0
    );

    // When allowFallback=false, explicit 503 GEMINI_CONFIG_ERROR is returned
    const strictRes = await fetch(`${baseUrl}/api/simsales/visit/turn`, {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ state, allowFallback: false }),
    });
    assert.equal(strictRes.status, 503);
    const strictBody = (await strictRes.json()) as { ok: boolean; error?: string };
    assert.equal(strictBody.ok, false);
    assert.equal(strictBody.error, 'GEMINI_CONFIG_ERROR');
  } finally {
    console.warn = origWarn;
    clearRejectedGeminiKeysForTest();
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

test('/api/simsales/visit/turn returns fallbackReason=auth_unavailable when no API key is configured', async () => {
  const app = createApiApp({
    aiClientProvider: () => null,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const res = await fetch(`${baseUrl}/api/simsales/visit/turn`, {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ state: createInitialSimulationState() }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      ok: boolean;
      engineMode: string;
      fallbackReason: string | null;
    };
    assert.equal(body.ok, true);
    assert.equal(body.engineMode, 'deterministic');
    assert.equal(body.fallbackReason, 'auth_unavailable');
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});
