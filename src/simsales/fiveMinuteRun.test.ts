import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApiApp } from '../../api/index.ts';
import { DEFAULT_MAX_BYTES } from '../../security/validation.ts';
import {
  applyCashierTools, buildShiftReport, createInitialSimulationState,
  DEFAULT_SIM_CATALOG, executeDeterministicSimTurn, startNextShift,
} from './simSalesEngine.ts';
import { isValidSimShiftId } from '../../db/simTestRun.ts';
import { reconcileLedger, reconcileShift, runFiveMinutes } from './fiveMinuteRun.ts';

// Прискорюємо лише очікування. Запити проходять через Express, POS та підписаний callback.
test('five minutes through the application API, repeat run, stop and safety guards', async t => {
  const previous = { mode: process.env.PUMB_API_MODE, db: process.env.SIMSALES_TEST_DB };
  process.env.PUMB_API_MODE = 'test';
  process.env.SIMSALES_TEST_DB = '0';
  let aiCalls = 0;
  const server = createApiApp({ aiClientProvider: () => { aiCalls++; return null; } })
    .listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
    if (previous.mode === undefined) delete process.env.PUMB_API_MODE;
    else process.env.PUMB_API_MODE = previous.mode;
    if (previous.db === undefined) delete process.env.SIMSALES_TEST_DB;
    else process.env.SIMSALES_TEST_DB = previous.db;
  });
  await once(server, 'listening');
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const origin = `http://127.0.0.1:${addr.port}`;
  const send = globalThis.fetch;
  let requests = 0;
  t.mock.method(globalThis, 'fetch', (path: string, init: RequestInit) => {
    assert.equal(path, '/api/simsales/visit/turn');
    assert.ok(Buffer.byteLength(String(init.body)) < DEFAULT_MAX_BYTES);
    requests++;
    return send(origin + path, { ...init, headers: { ...init.headers, Origin: origin } });
  });

  let ms = 0;
  const timer = { now: () => ms, wait: async (n: number) => { ms += Math.ceil(n); } };
  const signal = new AbortController().signal;
  const run = () => runFiveMinutes(DEFAULT_SIM_CATALOG, 1, signal, () => {}, timer);
  const first = await run();
  assert.equal(first.testRun?.status, 'passed', first.testRun?.message);
  assert.equal(ms, 300000);
  assert.equal(requests, 60);
  assert.equal(first.clock, '22:00');
  assert.equal(first.shiftStatus, 'closed');
  assert.equal(first.testRun?.storage, 'memory');
  assert.deepEqual(first.metrics, {
    totalRevenue: 6261.42, cardRevenue: 5959.68, cashRevenue: 301.74,
    receiptsApproved: 30, declinedAttempts: 6, visitsCompleted: 36,
    snacks50gGramsSold: 4500, itemsUnitsSold: 60,
  });
  const report = buildShiftReport(first);
  assert.equal(report.pumbCallbacksVerified, 30);
  assert.equal(report.testRun?.elapsedSeconds, 300);
  assert.equal(report.receipts.flatMap(r => r.lines).length, 66);
  assert.equal(startNextShift(first, []).archivedReports[0].closedAtIso, first.closedAtIso);

  const second = await run();
  assert.equal(second.testRun?.status, 'passed');
  assert.deepEqual(second.metrics, first.metrics);
  assert.notEqual(second.shiftId, first.shiftId);
  assert.notEqual(second.receipts[0].receiptNumber, first.receipts[0].receiptNumber);
  assert.notEqual(second.pumbTraces?.[0].invoiceId, first.pumbTraces?.[0].invoiceId);

  const stopped = new AbortController();
  const partial = await runFiveMinutes(DEFAULT_SIM_CATALOG, 2, stopped.signal, s => {
    if (s.metrics.visitsCompleted === 1) stopped.abort();
  }, { now: timer.now, wait: async n => { stopped.signal.throwIfAborted(); ms += Math.ceil(n); } });
  assert.equal(partial.testRun?.status, 'stopped');
  assert.equal(partial.receipts.length, 1);
  assert.equal(requests, 121);
  assert.equal(aiCalls, 0);

  const verify = () => reconcileShift(first, DEFAULT_SIM_CATALOG);
  first.receipts[0].lines![0].lineTotal += 0.01;
  assert.throws(verify, /суми позиції/);
  const invalid = structuredClone(second);
  invalid.catalog[0].stock--;
  assert.throws(() => reconcileShift(invalid, DEFAULT_SIM_CATALOG), /Залишки/);
  invalid.catalog[0].stock++;
  invalid.pumbTraces![0].callbackVerified = false;
  assert.throws(() => reconcileShift(invalid, DEFAULT_SIM_CATALOG), /ПУМБ/);
  assert.throws(() => reconcileLedger(second, []), /бракує/);

  const request = (path: string, body: object) => send(origin + path, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest' }, body: JSON.stringify(body),
  });
  const testRunId = crypto.randomUUID();
  assert.equal((await request('/api/simsales/test/close', { testRunId })).status, 409);
  assert.equal((await request('/api/simsales/test/close', { testRunId: 'a'.repeat(36) })).status, 400);
  process.env.PUMB_API_MODE = 'production';
  const guarded = await run();
  assert.equal(guarded.testRun?.status, 'failed');
  assert.equal(guarded.receipts.length, 0);
  assert.equal(aiCalls, 0);
});

test('bulk order uses the current catalog price in the reply and receipt', () => {
  const state = createInitialSimulationState(undefined, 4);
  state.catalog.find(p => p.code === 'PN-0951')!.price = 34.75;
  const turn = executeDeterministicSimTurn(state);
  const { nextState } = applyCashierTools(state, turn.toolCalls);
  assert.equal(nextState.receipts[0].total, 439.92);
  assert.match(turn.cashierReply, /439\.92 грн/);
  assert.match(turn.cashierReply, /34\.75 грн/);
});

test('isValidSimShiftId strictly allows only simsales shift IDs', () => {
  const uuid = crypto.randomUUID();
  assert.equal(isValidSimShiftId(`sim-5m-${uuid}`), true);
  assert.equal(isValidSimShiftId('shift-simsales-default'), true);
  assert.equal(isValidSimShiftId('shift-simsales-1'), true);
  assert.equal(isValidSimShiftId('shift-simsales-42'), true);

  assert.equal(isValidSimShiftId('shift-pos-default'), false);
  assert.equal(isValidSimShiftId('shift-erp-default'), false);
  assert.equal(isValidSimShiftId('sim-5m-not-a-uuid'), false);
  assert.equal(isValidSimShiftId("shift-simsales-1' OR '1'='1"), false);
  assert.equal(isValidSimShiftId('../shift-simsales-1'), false);
  assert.equal(isValidSimShiftId(''), false);
});

test('simsales db-status, shift/close, and rollback API validation guards', async t => {
  const previousDb = process.env.SIMSALES_TEST_DB;
  process.env.SIMSALES_TEST_DB = '0';
  const server = createApiApp({ aiClientProvider: () => null }).listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
    if (previousDb === undefined) delete process.env.SIMSALES_TEST_DB;
    else process.env.SIMSALES_TEST_DB = previousDb;
  });
  await once(server, 'listening');
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const origin = `http://127.0.0.1:${addr.port}`;
  const headers = {
    Origin: origin,
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };

  const statusRes = await fetch(`${origin}/api/simsales/db-status`, { headers: { Origin: origin } });
  assert.equal(statusRes.status, 200);
  const statusJson = await statusRes.json();
  assert.deepEqual(statusJson, {
    ok: true,
    connected: false,
    counts: {
      shifts: 0,
      receipts: 0,
      transactions: 0,
      transfers: 0,
      zReports: 0,
      activityLogs: 0,
    },
  });

  const badShiftRollback = await fetch(`${origin}/api/simsales/rollback`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode: 'run', shiftIds: ['shift-pos-default'] }),
  });
  assert.equal(badShiftRollback.status, 400);

  const extraFieldRollback = await fetch(`${origin}/api/simsales/rollback`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode: 'all_simsales', unexpected: true }),
  });
  assert.equal(extraFieldRollback.status, 400);

  const okRollback = await fetch(`${origin}/api/simsales/rollback`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode: 'all_simsales' }),
  });
  assert.equal(okRollback.status, 200);
  const rollbackJson = await okRollback.json();
  assert.deepEqual(rollbackJson, {
    ok: true,
    connected: false,
    deleted: {
      shifts: 0,
      receipts: 0,
      transactions: 0,
      transfers: 0,
      zReports: 0,
      activityLogs: 0,
    },
  });

  const sampleZReport = {
    shiftNumber: 1,
    status: 'closed',
    totalRevenue: 120.5,
    cardRevenue: 100,
    cashRevenue: 20.5,
    receiptsCount: 2,
    declinedCount: 0,
    pumbCallbacksVerified: 1,
  };
  const badClose = await fetch(`${origin}/api/simsales/shift/close`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ shiftId: 'shift-pos-default', zReport: sampleZReport }),
  });
  assert.equal(badClose.status, 400);

  const okClose = await fetch(`${origin}/api/simsales/shift/close`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ shiftId: 'shift-simsales-1', zReport: sampleZReport }),
  });
  assert.equal(okClose.status, 200);
  assert.deepEqual(await okClose.json(), { ok: true, persisted: false });
});
