import {
  computeSimulatedClock,
  createInitialSimulationState,
  prepareNextCustomerVisit,
  SIM_DAY_DURATION_SECONDS,
  type SimCatalogItem,
  type SimShiftState,
} from './simSalesEngine.ts';

export const RUN_SECONDS = 300;
export const VISITS = 36;
const SLOT_MS = RUN_SECONDS * 1000 / VISITS;
const cents = (value: number) => Math.round(value * 100);

function check(ok: boolean, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

// Незалежна звірка за позиціями чеків, а не за сумами, які показує каса.
export function reconcileShift(state: SimShiftState, initial: SimCatalogItem[]) {
  const { metrics, receipts, pumbTraces = [] } = state;
  const stock = new Map(initial.map(item => [item.code, { ...item }]));
  const invoices = new Map(pumbTraces.map(t => [t.invoiceId, t]));
  check(invoices.size === pumbTraces.length, 'Повторний інвойс.');
  check(new Set(receipts.map(r => r.receiptNumber)).size === receipts.length, 'Повторний чек.');
  let cash = 0, card = 0, grams = 0, units = 0;
  for (const r of receipts) {
    check(r.status === 'APPROVED' && !!r.lines?.length, 'Чек без оплати або товарів.');
    let total = 0;
    for (const line of r.lines) {
      const item = stock.get(line.code);
      check(item !== undefined && item.unit === line.unit && item.price === line.unitPrice, 'Невідповідність прайсу.');
      const weight = item.unit === '50 г';
      const q = line.quantity;
      check(Number.isInteger(q) && q > 0 && (!weight || q % 50 === 0), 'Помилка кількості.');
      const amount = cents(item.price) * (weight ? q / 50 : q);
      check(amount === cents(line.lineTotal), `Помилка суми позиції ${line.code}.`);
      total += amount;
      item.stock -= q;
      if (weight) grams += q;
      else units += q;
    }
    check(total === cents(r.total), `Помилка суми чека ${r.receiptNumber}.`);
    if (r.paymentMethod === 'CARD') {
      const t = invoices.get(r.invoiceId ?? '');
      check(t?.status === 'CAPTURED' && t.authCode === r.authCode && cents(t.amountUah) === total, 'Помилка карткової оплати.');
      invoices.delete(t.invoiceId);
      card += total;
    } else {
      check(!r.invoiceId, 'Готівковий чек має інвойс.');
      cash += total;
    }
  }
  check(pumbTraces.every(t => t.callbackVerified) &&
    [...invoices.values()].every(t => t.status === 'FAILED') &&
    invoices.size === metrics.declinedAttempts, 'Помилка звірки ПУМБ.');
  check(new Set(state.catalog.map(item => item.code)).size === stock.size &&
    state.catalog.length === stock.size && state.catalog.every(item =>
    item.stock >= 0 && stock.get(item.code)?.stock === item.stock
  ), 'Залишки не збігаються з чеками.');
  check(metrics.itemsUnitsSold === units && metrics.snacks50gGramsSold === grams,
    'Кількість проданих товарів не збігається.');
  check(cash === cents(metrics.cashRevenue) && card === cents(metrics.cardRevenue) &&
    cash + card === cents(metrics.totalRevenue), 'Виторг не збігається з чеками.');
  check(metrics.visitsCompleted === VISITS && receipts.length === 30 &&
    metrics.receiptsApproved === 30 && metrics.declinedAttempts === 6 &&
    receipts.filter(r => r.paymentMethod === 'CASH').length === 6 &&
    state.cart.length === 0, 'Не всі контрольні сценарії виконано.');
  if (state.testRun?.storage === 'postgresql') {
    check(receipts.every(r => r.dbReceiptId && r.transactionId) &&
      new Set(receipts.map(r => r.dbReceiptId)).size === receipts.length &&
      new Set(receipts.map(r => r.transactionId)).size === receipts.length,
      'Відсутні або повторні ідентифікатори PostgreSQL.');
  }
}

interface LedgerRow {
  receipt_id: string | null;
  transaction_id: string;
  direction: string;
  payment_method: string;
  invoice_id: string | null;
  auth_code: string | null;
  amount: string;
  total_amount: string | null;
  items_total: string | null;
}

export function reconcileLedger(state: SimShiftState, ledger: LedgerRow[]) {
  const paid = new Map(state.receipts.map(r => [r.transactionId, r]));
  const failed = new Map(state.pumbTraces?.filter(t => t.status === 'FAILED').map(t => [t.invoiceId, t]));
  for (const row of ledger) {
    const amount = cents(Number(row.amount));
    if (row.direction === 'DECLINED') {
      const t = failed.get(row.invoice_id ?? '');
      check(t !== undefined && row.receipt_id === null && amount === cents(t.amountUah), 'Помилка запису відмови.');
      failed.delete(t.invoiceId);
      continue;
    }
    const r = paid.get(row.transaction_id);
    check(r !== undefined && row.direction === 'INFLOW' && row.receipt_id === r.dbReceiptId &&
      row.payment_method === (r.paymentMethod === 'CARD' ? 'Картка' : 'Готівка') &&
      row.invoice_id === (r.invoiceId ?? null) && row.auth_code === (r.authCode ?? null) &&
      amount === cents(r.total) && amount === cents(Number(row.total_amount)) &&
      amount === cents(Number(row.items_total)), 'Дані PostgreSQL не збігаються з чеком.');
    paid.delete(row.transaction_id);
  }
  check(!paid.size && !failed.size, 'У PostgreSQL бракує транзакцій.');
}

async function finishLedger(runId: string, state: SimShiftState): Promise<LedgerRow[]> {
  const response = await fetch('/api/simsales/test/close', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({
      testRunId: runId,
      zReport: {
        shiftNumber: state.shiftNumber ?? 1,
        status: state.testRun?.status === 'running' ? 'closed' : state.testRun?.status ?? 'closed',
        totalRevenue: state.metrics.totalRevenue,
        cardRevenue: state.metrics.cardRevenue,
        cashRevenue: state.metrics.cashRevenue,
        receiptsCount: state.metrics.receiptsApproved,
        declinedCount: state.metrics.declinedAttempts,
        pumbCallbacksVerified: (state.pumbTraces ?? []).filter((t) => t.callbackVerified).length,
      },
    }),
    signal: AbortSignal.timeout(8000),
  });
  const data = await response.json();
  check(response.ok && data.ok && Array.isArray(data.ledger), data.message || 'Не вдалося звірити PostgreSQL.');
  return data.ledger;
}

async function requestTurn(state: SimShiftState, runId: string, signal: AbortSignal) {
  const response = await fetch('/api/simsales/visit/turn', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    signal,
    // Історія зміни лишається в браузері. Не збільшуємо ліміт тіла запиту (64 КіБ).
    body: JSON.stringify({ state: { ...state, receipts: [], pumbTraces: [] }, testRunId: runId }),
  });
  const data = await response.json();
  check(response.ok && data.ok, data.message || `Помилка API (${response.status}).`);
  check(data.engineMode === 'deterministic' && ['memory', 'postgresql'].includes(data.testStorage),
    'Сервер не підтвердив контрольний режим.');
  check(!state.testRun?.storage || state.testRun.storage === data.testStorage, 'Змінилося сховище.');
  const next: SimShiftState = data.nextState;
  if (next.metrics.declinedAttempts > state.metrics.declinedAttempts) {
    check(next.receipts.length === 0 && next.cart.length > 0 &&
      next.metrics.totalRevenue === state.metrics.totalRevenue &&
      next.catalog.every((item, i) => item.stock === state.catalog[i].stock),
      'Після відмови картки змінилися продажі або залишки.');
  }
  check(!next.transcript.at(-1)?.toolLogs?.some(log =>
    !log.ok && !['CHECK_STOCK', 'TERMINAL_CALLBACK'].includes(log.tool)
  ), 'Каса відхилила позицію або оплату.');
  return {
    ...next,
    testRun: { ...state.testRun!, storage: data.testStorage },
    receipts: [...next.receipts, ...state.receipts],
    pumbTraces: [...(next.pumbTraces ?? []), ...(state.pumbTraces ?? [])],
  };
}

function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', abort, { once: true });
  });
}

export async function runFiveMinutes(
  catalog: SimCatalogItem[], shiftNumber: number, signal: AbortSignal,
  publish: (state: SimShiftState) => void,
  clock = { now: () => performance.now(), wait: delay }
): Promise<SimShiftState> {
  const id = crypto.randomUUID();
  const start = clock.now();
  const elapsed = () => clock.now() - start;
  let state: SimShiftState = {
    ...createInitialSimulationState(catalog, 0, { shiftNumber, startAtOpeningClock: true }),
    shiftId: `sim-5m-${id}`,
    testRun: { status: 'running', elapsedSeconds: 0 },
  };
  function tick() {
    const seconds = Math.min(RUN_SECONDS, Math.floor(elapsed() / 1000));
    const simulated = Math.floor(seconds * SIM_DAY_DURATION_SECONDS / RUN_SECONDS);
    state = { ...state, elapsedSimSeconds: simulated, clock: computeSimulatedClock(simulated),
      testRun: { ...state.testRun!, elapsedSeconds: seconds } };
    publish(state);
  }
  async function waitUntil(target: number) {
    while (elapsed() < target) {
      await clock.wait(Math.min(1000, target - elapsed()), signal);
      tick();
    }
  }

  try {
    tick();
    for (let i = 0; i < VISITS; i++) {
      await waitUntil(i * SLOT_MS);
      if (i) state = prepareNextCustomerVisit(state);
      for (let turn = 0; turn < 3; turn++) {
        if (turn) await waitUntil(i * SLOT_MS + turn * 2200);
        const remaining = Math.floor((i + 1) * SLOT_MS - elapsed());
        check(remaining > 0, `Пропущено час візиту №${i + 1}. Тримайте вкладку активною.`);
        const deadline = AbortSignal.timeout(remaining);
        state = await requestTurn(state, id, AbortSignal.any([signal, deadline]));
        signal.throwIfAborted();
        tick();
        if (state.visitStatus === 'completed') break;
      }
      check(state.visitStatus === 'completed' && state.metrics.visitsCompleted === i + 1,
        `Візит №${i + 1} не завершено.`);
    }
    await waitUntil(RUN_SECONDS * 1000);
  } catch (err) {
    state = { ...state, testRun: { ...state.testRun!, status: signal.aborted ? 'stopped' : 'failed',
      message: signal.aborted ? 'Прогін зупинено.' : err instanceof Error ? err.message : 'Помилка перевірки.' } };
  }
  try {
    const ledger = state.testRun?.storage === 'postgresql' ? await finishLedger(id, state) : undefined;
    if (state.testRun?.status === 'running') {
      signal.throwIfAborted();
      reconcileShift(state, catalog);
      if (ledger) reconcileLedger(state, ledger);
      state = { ...state, testRun: { ...state.testRun, status: 'passed' } };
    }
  } catch (err) {
    state = { ...state, testRun: { ...state.testRun!, status: 'failed',
      message: err instanceof Error ? err.message : 'Помилка звірки.' } };
  }
  return { ...state, shiftStatus: 'closed', closedAtIso: new Date().toISOString() };
}
