import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCashierTools,
  buildShiftReport,
  calculateSimLineTotal,
  computeDayProgressPct,
  computeSimulatedClock,
  createInitialSimulationState,
  executeDeterministicSimTurn,
  formatDurationClock,
  isSimSalesPath,
  prepareNextCustomerVisit,
  SIM_DAY_DURATION_SECONDS,
  startNextShift,
} from './simSalesEngine.ts';

test('isSimSalesPath matches only /simsales routes and never triggers on main CRM', () => {
  assert.equal(isSimSalesPath('/simsales'), true);
  assert.equal(isSimSalesPath('/simsales/'), true);
  assert.equal(isSimSalesPath('/SIMSALES'), true);
  assert.equal(isSimSalesPath('/'), false);
  assert.equal(isSimSalesPath('/pos'), false);
  assert.equal(isSimSalesPath('/simsales/extra'), false);
});

test('50g weighted pricing math computes exact fractions and rounds cleanly', () => {
  // Beer Croutons PN-0421: 35.00 UAH per 50g -> 200g = 140.00 UAH
  assert.equal(calculateSimLineTotal(35.0, '50 г', 200), 140);
  // Roasted Pistachios PN-0424: 19.35 UAH per 50g -> 150g = 58.05 UAH
  assert.equal(calculateSimLineTotal(19.35, '50 г', 150), 58.05);
  // Bottled beer PN-0008: 58.94 UAH / шт -> 2 bottles = 117.88 UAH
  assert.equal(calculateSimLineTotal(58.94, 'шт', 2), 117.88);
});

test('applyCashierTools enforces positive stock, atomic terminal decline vs cash recovery, and context isolation', () => {
  let state = createInitialSimulationState(undefined, 1); // Marcus Reed (willApproveCard: false)

  // Attempt to add out-of-stock PN-0021 (stock = 0)
  const stockBlocked = applyCashierTools(state, [
    { action: 'check_stock', code: 'PN-0021' },
    { action: 'add_item', code: 'PN-0021', quantityOrGrams: 1 },
  ]);
  assert.equal(stockBlocked.nextState.cart.length, 0);
  assert.equal(stockBlocked.logs[1].ok, false);

  // Add in-stock PN-0001 (1 bottle) and PN-0424 (150g pistachios @ 19.35 / 50g = 58.05)
  state = applyCashierTools(state, [
    { action: 'add_item', code: 'PN-0001', quantityOrGrams: 1 },
    { action: 'add_item', code: 'PN-0424', quantityOrGrams: 150 },
  ]).nextState;

  assert.equal(state.cart.length, 2);
  assert.equal(state.cart[1].lineTotal, 58.05);

  const stockBeforeDecline = state.catalog.find((c) => c.code === 'PN-0424')!.stock;

  // Card attempt declines (Marcus willApproveCard === false) -> NO stock deducted, NO receipt added
  const declinedRes = applyCashierTools(state, [{ action: 'trigger_terminal' }]);
  state = declinedRes.nextState;
  assert.equal(state.terminal.status, 'DECLINED');
  assert.equal(state.metrics.declinedAttempts, 1);
  assert.equal(state.metrics.receiptsApproved, 0);
  assert.equal(state.catalog.find((c) => c.code === 'PN-0424')!.stock, stockBeforeDecline);

  // Customer trims pistachios by 100g (leaving 50g) and settles in CASH
  state = applyCashierTools(state, [
    { action: 'remove_item', code: 'PN-0424', quantityOrGrams: 100 },
    { action: 'complete_cash' },
  ]).nextState;

  assert.equal(state.visitStatus, 'completed');
  assert.equal(state.metrics.receiptsApproved, 1);
  assert.equal(state.metrics.snacks50gGramsSold, 50);
  assert.equal(state.metrics.cashRevenue, 50.29); // 30.94 + 19.35
  assert.equal(state.metrics.totalRevenue, state.metrics.cashRevenue + state.metrics.cardRevenue);
  assert.equal(state.catalog.find((c) => c.code === 'PN-0424')!.stock, stockBeforeDecline - 50);

  // Prepare next visit -> customer transcript cleared, cashier shiftMemory & metrics preserved!
  const nextVisit = prepareNextCustomerVisit(state, 0);
  assert.equal(nextVisit.transcript.length, 0);
  assert.equal(nextVisit.cart.length, 0);
  assert.equal(nextVisit.metrics.receiptsApproved, 1);
  assert.ok(nextVisit.shiftMemory.some((m) => m.includes('NC-151')));
});

test('15-minute day clock maps 0..900s to 09:00..22:00 cleanly', () => {
  assert.equal(SIM_DAY_DURATION_SECONDS, 900);
  assert.equal(computeSimulatedClock(0), '09:00');
  assert.equal(computeSimulatedClock(450), '15:30');
  assert.equal(computeSimulatedClock(900), '22:00');
  assert.equal(computeSimulatedClock(1200), '22:00');
  assert.equal(computeDayProgressPct(450), 50);
  assert.equal(formatDurationClock(125), '02:05');
});

test('deterministic fallback turn + buildShiftReport + startNextShift complete full shift lifecycle', () => {

  let state = createInitialSimulationState(undefined, 0, {
    shiftNumber: 1,
    startAtOpeningClock: true,
  });
  assert.equal(state.clock, '09:00');
  assert.equal(state.shiftNumber, 1);

  // Elena's deterministic turn completes a card sale cleanly
  const turn = executeDeterministicSimTurn(state);
  const res = applyCashierTools(state, turn.toolCalls);
  state = res.nextState;
  state.elapsedSimSeconds = 300;

  assert.equal(state.visitStatus, 'completed');
  assert.equal(state.metrics.receiptsApproved, 1);
  assert.equal(state.metrics.cardRevenue, 257.88);
  assert.equal(state.metrics.snacks50gGramsSold, 200);

  const report = buildShiftReport(state);
  assert.equal(report.shiftNumber, 1);
  assert.equal(report.metrics.totalRevenue, 257.88);
  assert.ok(report.topSkus.length >= 2);
  assert.equal(report.topSkus[0].code, 'PN-0421'); // 140.00 > 117.88

  const { nextState, archivedReports } = startNextShift(state, []);
  assert.equal(archivedReports.length, 1);
  assert.equal(archivedReports[0].status, 'closed');
  assert.equal(archivedReports[0].metrics.totalRevenue, 257.88);

  assert.equal(nextState.shiftNumber, 2);
  assert.equal(nextState.clock, '09:00');
  assert.equal(nextState.elapsedSimSeconds, 0);
  assert.equal(nextState.metrics.totalRevenue, 0);
  assert.equal(nextState.receipts.length, 0);
});
