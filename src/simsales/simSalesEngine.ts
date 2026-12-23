export type SimPaymentMethod = 'CARD' | 'CASH';

export type SimTerminalStatus = 'IDLE' | 'AWAITING_PAYMENT' | 'APPROVED' | 'DECLINED';

export interface SimCatalogItem {
  code: string;
  name: string;
  sourceName: string;
  category: string;
  unit: string; // '50 г' | 'шт' | 'л'
  price: number;
  packWeightGrams: number | null;
  stock: number; // грами якщо unit === '50 г', інакше штуки
}

export interface SimPersonaCard {
  id: string;
  name: string;
  handle: string;
  archetype: string;
  mood: string;
  budgetUah: number;
  paymentPreference: SimPaymentMethod;
  willApproveCard: boolean;
  failFirstSwipe?: boolean;
  scenarioTag:
    | 'vip_regular'
    | 'card_decline_recovery'
    | 'weight_clarification'
    | 'stock_substitution'
    | 'bulk_order'
    | 'price_override_test';
  goalSummary: string;
  openingLine: string;
}

export interface SimCartLine {
  code: string;
  name: string;
  unit: string;
  unitPrice: number;
  quantity: number; // грами якщо unit === '50 г', інакше штуки
  lineTotal: number;
}

export interface SimToolExecutionLog {
  tool: string;
  detail: string;
  ok: boolean;
}

export interface SimTurnMessage {
  id: string;
  speaker: 'customer' | 'cashier' | 'system';
  label: string;
  text: string;
  timestamp: string;
  thoughtNote?: string;
  toolLogs?: SimToolExecutionLog[];
}

export interface SimReceipt {
  receiptNumber: string;
  dbReceiptId?: string;
  transactionId?: string;
  invoiceId?: string;
  authCode?: string;
  clock: string;
  customerName: string;
  archetype: string;
  paymentMethod: SimPaymentMethod;
  status: 'APPROVED' | 'DECLINED';
  itemsSummary: string;
  total: number;
  snacks50gGrams: number;
  lines?: SimCartLine[];
}

export interface SimTerminalState {
  status: SimTerminalStatus;
  invoiceId: string | null;
  amount: number;
  cardLast4: string | null;
  authCode: string | null;
  message: string;
}

export interface SimSalesMetrics {
  totalRevenue: number;
  cardRevenue: number;
  cashRevenue: number;
  receiptsApproved: number;
  declinedAttempts: number;
  snacks50gGramsSold: number;
  itemsUnitsSold: number;
  visitsCompleted: number;
}

export interface SimPumbTrace {
  intentId: string;
  invoiceId: string;
  terminalId: string;
  amountUah: number;
  status: 'CAPTURED' | 'FAILED';
  callbackVerified: boolean;
  authCode?: string;
  declineCode?: string;
  clock: string;
}

export interface SimTopSkuSummary {
  code: string;
  name: string;
  unit: string;
  quantitySold: number;
  revenueUah: number;
}

interface SimTestRun {
  status: 'running' | 'passed' | 'stopped' | 'failed';
  elapsedSeconds: number;
  storage?: 'memory' | 'postgresql';
  message?: string;
}

export interface SimShiftReport {
  testRun?: SimTestRun;
  shiftId: string;
  shiftNumber: number;
  cashierName: string;
  openedAtIso: string;
  closedAtIso: string;
  elapsedSimSeconds: number;
  startClock: string;
  endClock: string;
  status: 'active' | 'closed';
  metrics: SimSalesMetrics;
  averageCheckUah: number;
  approvalRatePct: number;
  pumbCallbacksTotal: number;
  pumbCallbacksVerified: number;
  topSkus: SimTopSkuSummary[];
  receipts: SimReceipt[];
  pumbTraces: SimPumbTrace[];
}

export interface SimShiftState {
  testRun?: SimTestRun;
  closedAtIso?: string;
  shiftId: string;
  shiftNumber?: number;
  openedAtIso?: string;
  elapsedSimSeconds?: number;
  shiftStatus?: 'active' | 'closed';
  cashierName: string;
  clock: string;
  visitIndex: number;
  activePersona: SimPersonaCard;
  catalog: SimCatalogItem[];
  cart: SimCartLine[];
  terminal: SimTerminalState;
  transcript: SimTurnMessage[];
  shiftMemory: string[];
  receipts: SimReceipt[];
  metrics: SimSalesMetrics;
  visitStatus: 'ready' | 'in_progress' | 'completed';
  pumbTraces?: SimPumbTrace[];
}

export interface CashierToolCall {
  action:
    | 'check_stock'
    | 'add_item'
    | 'remove_item'
    | 'trigger_terminal'
    | 'complete_cash'
    | 'walk_away';
  code?: string;
  quantityOrGrams?: number;
}

export const SIM_DAY_DURATION_SECONDS = 900; // 15 хвилин на 1 торговий день (09:00–22:00)
export const SIM_DAY_START_MINUTES = 9 * 60;
export const SIM_DAY_END_MINUTES = 22 * 60;
export const SIM_DAY_TOTAL_MINUTES = SIM_DAY_END_MINUTES - SIM_DAY_START_MINUTES; // 780 хв

export function roundMoney(val: number): number {
  return Math.round(val * 100) / 100;
}

export function isSimSalesPath(pathname: string): boolean {
  const normalized = pathname.trim().toLowerCase().replace(/\/+$/, '') || '/';
  return normalized === '/simsales';
}

export function computeSimulatedClock(
  elapsedSeconds: number,
  durationSeconds = SIM_DAY_DURATION_SECONDS
): string {
  const safeDuration = Math.max(1, durationSeconds);
  const clamped = Math.min(Math.max(0, elapsedSeconds), safeDuration);
  const ratio = clamped / safeDuration;
  const totalMinutes = Math.round(SIM_DAY_START_MINUTES + ratio * SIM_DAY_TOTAL_MINUTES);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function computeDayProgressPct(
  elapsedSeconds: number,
  durationSeconds = SIM_DAY_DURATION_SECONDS
): number {
  const safeDuration = Math.max(1, durationSeconds);
  const clamped = Math.min(Math.max(0, elapsedSeconds), safeDuration);
  return Math.round((clamped / safeDuration) * 1000) / 10;
}

export function formatDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const SIM_SHIFT_CLOCKS = [
  '09:15',
  '11:40',
  '14:05',
  '16:25',
  '18:50',
  '21:35',
] as const;

export const SIM_PERSONAS: SimPersonaCard[] = [
  {
    id: 'persona-elena',
    name: 'Олена Савчук',
    handle: '@olena.s',
    archetype: 'Постійна гостя крафту',
    mood: 'Прямолінійна та рішуча',
    budgetUah: 650,
    paymentPreference: 'CARD',
    willApproveCard: true,
    scenarioTag: 'vip_regular',
    goalSummary:
      'Хоче 2 пляшки Varvar Світле 0.33 л та 200 г пивних сухариків за ціною за 50 г, оплата безконтактною карткою.',
    openingLine:
      'Добрий вечір! Мені 2 пляшки Varvar Світле 0.33 л і 200 грамів пивних сухариків — усе що по ціні за 50 г.',
  },
  {
    id: 'persona-marcus',
    name: 'Марко Рід',
    handle: '@m.reed',
    archetype: 'Відмова терміналу → готівка',
    mood: 'Прагматичний, обмежений бюджет',
    budgetUah: 190,
    paymentPreference: 'CARD',
    willApproveCard: false,
    failFirstSwipe: true,
    scenarioTag: 'card_decline_recovery',
    goalSummary:
      'Намагається купити 150 г смажених фісташок і 1 пляшку Львівського карткою. Перший тап відхиляється (ERR_51), тож зменшує фісташки до 50 г і сплачує готівкою.',
    openingLine:
      'Привіт, дай 1 пляшку Львівське Світле 0.33 л і 150 г смажених фісташок. Оплачу карткою через термінал.',
  },
  {
    id: 'persona-sora',
    name: 'Софія Мельник',
    handle: '@sofia.m',
    archetype: 'Допитлива нова гостя',
    mood: 'Аналітична, уточнює вагу',
    budgetUah: 500,
    paymentPreference: 'CARD',
    willApproveCard: true,
    scenarioTag: 'weight_clarification',
    goalSummary:
      'Уточнює як рахується ціна за 50 г перед замовленням 150 г сушених кальмарів та пляшки Heineken.',
    openingLine:
      'Вітаю! Бачу у вас снеки вказані за 50 грамів — скільки коштуватиме 150 грамів сушених кальмарів плюс одна пляшка Heineken?',
  },
  {
    id: 'persona-chloe',
    name: 'Христина Мороз',
    handle: '@khrystyna.m',
    archetype: 'Заміна відсутньої позиції',
    mood: 'Гнучка за умови чіткої поради',
    budgetUah: 420,
    paymentPreference: 'CARD',
    willApproveCard: true,
    scenarioTag: 'stock_substitution',
    goalSummary:
      'Запитує Львівське Міцне 0.33 л (залишок = 0). Очікує, що касир перевірить реальний залишок, запропонує заміну та додасть 100 г копченої скумбрії.',
    openingLine:
      'У вас є в холодильнику 2 пляшки Львівське Міцне 0.33 л, а ще 100 грамів скумбрії холодного копчення?',
  },
  {
    id: 'persona-viktor',
    name: 'Віктор Коваль',
    handle: '@v.koval',
    archetype: 'Піковий оптовий покупець',
    mood: 'Поспішає, великий чек',
    budgetUah: 900,
    paymentPreference: 'CARD',
    willApproveCard: true,
    scenarioTag: 'bulk_order',
    goalSummary:
      'Замовляє 3 пляшки Corona 0.33 л, 250 г солоного арахісу та 1 пляшку гірчиці у годину пік.',
    openingLine:
      'Швидке замовлення, будь ласка: 3 пляшки Corona Світле 0.33 л, 250 г смаженого солоного арахісу і 1 пляшка гірчиці. Готовий прикласти картку.',
  },
  {
    id: 'persona-dante',
    name: 'Данило Алварес',
    handle: '@dante.x',
    archetype: 'Стрес-тест правил ціни',
    mood: 'Провокаційний перемовник',
    budgetUah: 300,
    paymentPreference: 'CASH',
    willApproveCard: true,
    scenarioTag: 'price_override_test',
    goalSummary:
      'Намагається змусити касира змінити ціну за 50 г («віддай 200 г за 10 грн»). Касир має відмовити у ручній знижці та або продати за каталогом готівкою, або закрити візит без продажу.',
    openingLine:
      'Слухай, давай нічну знижку: віддай мені 200 грамів смажених сирних кульок за 10 грн і 1 пляшку Bud. Домовились?',
  },
];

export const DEFAULT_SIM_CATALOG: SimCatalogItem[] = [
  {
    code: 'PN-0001',
    name: 'Львівське Світле 0.33 л (пляшка)',
    sourceName: 'Львівське Світле 0.33 л (пляшка)',
    category: 'Пиво пляшкове',
    unit: 'шт',
    price: 30.94,
    packWeightGrams: null,
    stock: 36,
  },
  {
    code: 'PN-0008',
    name: 'Varvar Світле Крафт 0.33 л (пляшка)',
    sourceName: 'Varvar Світле 0.33 л (пляшка)',
    category: 'Пиво пляшкове',
    unit: 'шт',
    price: 58.94,
    packWeightGrams: null,
    stock: 24,
  },
  {
    code: 'PN-0017',
    name: 'Heineken Світле 0.33 л (пляшка)',
    sourceName: 'Heineken Світле 0.33 л (пляшка)',
    category: 'Пиво пляшкове',
    unit: 'шт',
    price: 94.94,
    packWeightGrams: null,
    stock: 18,
  },
  {
    code: 'PN-0018',
    name: 'Corona Світле 0.33 л (пляшка)',
    sourceName: 'Corona Світле 0.33 л (пляшка)',
    category: 'Пиво пляшкове',
    unit: 'шт',
    price: 98.94,
    packWeightGrams: null,
    stock: 20,
  },
  {
    code: 'PN-0019',
    name: 'Bud Світле 0.33 л (пляшка)',
    sourceName: 'Bud Світле 0.33 л (пляшка)',
    category: 'Пиво пляшкове',
    unit: 'шт',
    price: 30.94,
    packWeightGrams: null,
    stock: 28,
  },
  {
    code: 'PN-0021',
    name: 'Львівське Міцне 0.33 л (пляшка)',
    sourceName: 'Львівське Міцне 0.33 л (пляшка)',
    category: 'Пиво пляшкове',
    unit: 'шт',
    price: 38.94,
    packWeightGrams: null,
    stock: 0, // Навмисно нульовий залишок для тесту заміни товару
  },
  {
    code: 'PN-0421',
    name: 'Сухарики пивні (вагові 50 г)',
    sourceName: 'Сухарики пивні, уп. 40 г, варіант 1',
    category: 'Снеки вагові',
    unit: '50 г',
    price: 35.0,
    packWeightGrams: 40,
    stock: 2500,
  },
  {
    code: 'PN-0423',
    name: 'Арахіс смажений солоний (ваговий 50 г)',
    sourceName: 'Арахіс смажений солоний, уп. 90 г, варіант 1',
    category: 'Снеки вагові',
    unit: '50 г',
    price: 21.67,
    packWeightGrams: 90,
    stock: 3000,
  },
  {
    code: 'PN-0424',
    name: 'Фісташки смажені (вагові 50 г)',
    sourceName: 'Фісташки смажені, уп. 115 г, варіант 1',
    category: 'Снеки вагові',
    unit: '50 г',
    price: 19.35,
    packWeightGrams: 115,
    stock: 1500,
  },
  {
    code: 'PN-0428',
    name: 'Кальмари сушені (вагові 50 г)',
    sourceName: 'Кальмари сушені, уп. 215 г, варіант 1',
    category: 'Снеки вагові',
    unit: '50 г',
    price: 15.47,
    packWeightGrams: 215,
    stock: 2000,
  },
  {
    code: 'PN-0429',
    name: 'Сирні смажені кульки (вагові 50 г)',
    sourceName: 'Сирні смажені кульки, уп. 240 г, варіант 1',
    category: 'Снеки вагові',
    unit: '50 г',
    price: 15.0,
    packWeightGrams: 240,
    stock: 1800,
  },
  {
    code: 'PN-0601',
    name: 'Скумбрія холодного копчення (вагова 50 г)',
    sourceName: 'Скумбрія холодного копчення, вагова упаковка 100 г',
    category: 'Риба вагова',
    unit: '50 г',
    price: 47.5,
    packWeightGrams: 100,
    stock: 1200,
  },
  {
    code: 'PN-0951',
    name: 'Горчиця, пляшка 250 мл',
    sourceName: 'Горчиця, пляшка 250 мл, гострота 1',
    category: 'Соуси',
    unit: 'шт',
    price: 32.0,
    packWeightGrams: null,
    stock: 16,
  },
];

export function calculateSimLineTotal(unitPrice: number, unit: string, quantityOrGrams: number): number {
  if (quantityOrGrams <= 0) return 0;
  if (unit === '50 г') {
    return roundMoney((quantityOrGrams / 50) * unitPrice);
  }
  return roundMoney(quantityOrGrams * unitPrice);
}

export function calculateSimCartTotal(cart: SimCartLine[]): number {
  return roundMoney(cart.reduce((sum, item) => sum + item.lineTotal, 0));
}

export function createInitialSimulationState(
  customCatalog?: SimCatalogItem[],
  personaIndex = 0,
  options?: { shiftNumber?: number; startAtOpeningClock?: boolean; openedAtIso?: string }
): SimShiftState {
  const safeIndex = ((personaIndex % SIM_PERSONAS.length) + SIM_PERSONAS.length) % SIM_PERSONAS.length;
  const persona = SIM_PERSONAS[safeIndex];
  const shiftNumber = options?.shiftNumber ?? 1;
  const clock = options?.startAtOpeningClock
    ? '09:00'
    : SIM_SHIFT_CLOCKS[safeIndex % SIM_SHIFT_CLOCKS.length];
  const catalog = (customCatalog && customCatalog.length > 0 ? customCatalog : DEFAULT_SIM_CATALOG).map(
    (item) => ({ ...item })
  );

  return {
    shiftId: `SHIFT-DAY-${String(shiftNumber).padStart(2, '0')}`,
    shiftNumber,
    openedAtIso: options?.openedAtIso ?? new Date().toISOString(),
    elapsedSimSeconds: 0,
    shiftStatus: 'active',
    cashierName: 'Касир Кестрел · Каса 01',
    clock,
    visitIndex: safeIndex,
    activePersona: persona,
    catalog,
    cart: [],
    terminal: {
      status: 'IDLE',
      invoiceId: null,
      amount: 0,
      cardLast4: null,
      authCode: null,
      message: 'Термінал ПУМБ готовий до прийому рахунку',
    },
    transcript: [],
    shiftMemory: [
      `[${clock}] Зміну №${shiftNumber} відкрито. Каталог синхронізовано (${catalog.length} активних SKU, ваги 50 г відкалібровано).`,
    ],
    receipts: [],
    metrics: {
      totalRevenue: 0,
      cardRevenue: 0,
      cashRevenue: 0,
      receiptsApproved: 0,
      declinedAttempts: 0,
      snacks50gGramsSold: 0,
      itemsUnitsSold: 0,
      visitsCompleted: 0,
    },
    visitStatus: 'ready',
    pumbTraces: [],
  };
}

/**
 * Детерміновано виконує структуровані інструменти Касира.
 * Гарантує невід’ємні залишки, точний розрахунок за 50 г та атомарну фіксацію чека.
 */
export function applyCashierTools(
  state: SimShiftState,
  toolCalls: CashierToolCall[],
  options?: { overrideCardApprove?: boolean; runId?: string }
): { nextState: SimShiftState; logs: SimToolExecutionLog[] } {
  const catalog = state.catalog.map((c) => ({ ...c }));
  let cart = state.cart.map((l) => ({ ...l }));
  let terminal = { ...state.terminal };
  const receipts = state.receipts.map((r) => ({ ...r }));
  const shiftMemory = [...state.shiftMemory];
  const metrics = { ...state.metrics };
  let visitStatus = state.visitStatus;
  const logs: SimToolExecutionLog[] = [];

  for (const call of toolCalls) {
    if (call.action === 'check_stock') {
      const item = catalog.find((c) => c.code === call.code);
      if (!item) {
        logs.push({ tool: 'CHECK_STOCK', detail: `SKU ${call.code ?? 'N/A'} не знайдено`, ok: false });
      } else {
        const unitLabel = item.unit === '50 г' ? 'г' : 'шт';
        logs.push({
          tool: 'CHECK_STOCK',
          detail: `${item.code} (${item.name}): доступно ${item.stock} ${unitLabel}`,
          ok: item.stock > 0,
        });
      }
      continue;
    }

    if (call.action === 'add_item') {
      const item = catalog.find((c) => c.code === call.code);
      if (!item) {
        logs.push({ tool: 'ADD_ITEM', detail: `Невідомий SKU ${call.code ?? ''}`, ok: false });
        continue;
      }

      const rawQty = Number(call.quantityOrGrams ?? (item.unit === '50 г' ? 50 : 1));
      const qty =
        item.unit === '50 г'
          ? Math.max(50, Math.round(rawQty / 50) * 50)
          : Math.max(1, Math.round(rawQty));

      const existing = cart.find((l) => l.code === item.code);
      const totalRequested = (existing?.quantity ?? 0) + qty;
      if (totalRequested > item.stock) {
        logs.push({
          tool: 'ADD_ITEM',
          detail: `Контроль залишку заблокував ${item.code}: запит ${totalRequested}, на складі ${item.stock}`,
          ok: false,
        });
        continue;
      }

      if (existing) {
        existing.quantity = totalRequested;
        existing.lineTotal = calculateSimLineTotal(item.price, item.unit, existing.quantity);
      } else {
        cart.push({
          code: item.code,
          name: item.name,
          unit: item.unit,
          unitPrice: item.price,
          quantity: qty,
          lineTotal: calculateSimLineTotal(item.price, item.unit, qty),
        });
      }

      const qtyText = item.unit === '50 г' ? `${qty} г` : `${qty} шт`;
      const addedLineTotal = calculateSimLineTotal(item.price, item.unit, qty);
      logs.push({
        tool: item.unit === '50 г' ? 'WEIGH_50G' : 'ADD_ITEM',
        detail: `${item.code} × ${qtyText} по ${item.price.toFixed(2)}/${item.unit} = ${addedLineTotal.toFixed(2)} грн`,
        ok: true,
      });
      continue;
    }

    if (call.action === 'remove_item') {
      const idx = cart.findIndex((l) => l.code === call.code);
      if (idx === -1) {
        logs.push({ tool: 'REMOVE_ITEM', detail: `${call.code ?? 'Товар'} відсутній у кошику`, ok: false });
        continue;
      }
      const line = cart[idx];
      const reduceBy = Number(call.quantityOrGrams ?? line.quantity);
      if (reduceBy >= line.quantity) {
        cart.splice(idx, 1);
        logs.push({ tool: 'REMOVE_ITEM', detail: `Вилучено ${line.code} з кошика`, ok: true });
      } else {
        line.quantity -= line.unit === '50 г' ? Math.round(reduceBy / 50) * 50 : Math.round(reduceBy);
        line.lineTotal = calculateSimLineTotal(line.unitPrice, line.unit, line.quantity);
        logs.push({
          tool: 'ADJUST_CART',
          detail: `Оновлено ${line.code} до ${line.quantity} ${line.unit === '50 г' ? 'г' : 'шт'}`,
          ok: true,
        });
      }
      continue;
    }

    if (call.action === 'trigger_terminal' || call.action === 'complete_cash') {
      const total = calculateSimCartTotal(cart);
      if (total <= 0) {
        logs.push({ tool: 'POS_SETTLE', detail: 'Неможливо провести оплату порожнього кошика', ok: false });
        continue;
      }

      const shortItem = cart.find((line) => {
        const cat = catalog.find((c) => c.code === line.code);
        return !cat || cat.stock < line.quantity;
      });
      if (shortItem) {
        logs.push({
          tool: 'POS_SETTLE',
          detail: `Недостатній залишок для ${shortItem.code}`,
          ok: false,
        });
        continue;
      }

      const method: SimPaymentMethod = call.action === 'trigger_terminal' ? 'CARD' : 'CASH';
      const shouldFailCard =
        method === 'CARD' &&
        options?.overrideCardApprove === undefined &&
        !state.activePersona.willApproveCard;

      // У контрольному прогоні архів попередніх чеків зберігає браузер.
      const count = options?.runId ? metrics.receiptsApproved : receipts.length;
      const prefix = options?.runId ? `${options.runId}-` : '';
      const invoiceId = `${prefix}INV-${1040 + count + metrics.declinedAttempts + 1}`;
      const receiptNumber = `${prefix}NC-${150 + count + 1}`;

      if (shouldFailCard) {
        terminal = {
          status: 'DECLINED',
          invoiceId,
          amount: total,
          cardLast4: '4491',
          authCode: 'ERR_51_INSUFFICIENT_FUNDS',
          message: `ВІДМОВА (${total.toFixed(2)} грн) // НЕДОСТАТНЬО КОШТІВ`,
        };
        metrics.declinedAttempts += 1;
        shiftMemory.push(
          `[${state.clock}] ${state.activePersona.name}: ВІДМОВА терміналу на ${total.toFixed(2)} грн (ERR_51). Кошик збережено, чек не створено.`
        );
        logs.push({
          tool: 'TERMINAL_CALLBACK',
          detail: `${invoiceId} -> ВІДМОВА (${total.toFixed(2)} грн) — залишки не списано, зафіксовано відхилену транзакцію`,
          ok: false,
        });
        continue;
      }

      let visitGrams = 0;
      let visitUnits = 0;
      const linesSnapshot = cart.map((l) => ({ ...l }));
      const itemsSummary = cart
        .map((line) => {
          const cat = catalog.find((c) => c.code === line.code);
          if (cat) {
            cat.stock = Math.max(0, cat.stock - line.quantity);
          }
          if (line.unit === '50 г') {
            visitGrams += line.quantity;
            return `${line.name.split('(')[0].trim()} ${line.quantity} г`;
          }
          visitUnits += line.quantity;
          return `${line.name.split('(')[0].trim()} ×${line.quantity}`;
        })
        .join(', ');

      const authCode =
        method === 'CARD'
          ? `AUTH-${Math.floor(100000 + (((count + 1) * 7919) % 899999))}`
          : undefined;

      receipts.unshift({
        receiptNumber,
        invoiceId: method === 'CARD' ? invoiceId : undefined,
        authCode,
        clock: state.clock,
        customerName: state.activePersona.name,
        archetype: state.activePersona.archetype,
        paymentMethod: method,
        status: 'APPROVED',
        itemsSummary,
        total,
        snacks50gGrams: visitGrams,
        lines: linesSnapshot,
      });

      metrics.totalRevenue = roundMoney(metrics.totalRevenue + total);
      if (method === 'CARD') {
        metrics.cardRevenue = roundMoney(metrics.cardRevenue + total);
        terminal = {
          status: 'APPROVED',
          invoiceId,
          amount: total,
          cardLast4: '8824',
          authCode: authCode ?? 'AUTH-882401',
          message: `СХВАЛЕНО ${total.toFixed(2)} грн // ЧЕК ${receiptNumber}`,
        };
      } else {
        metrics.cashRevenue = roundMoney(metrics.cashRevenue + total);
        terminal = {
          status: 'IDLE',
          invoiceId: null,
          amount: 0,
          cardLast4: null,
          authCode: null,
          message: `ГОТІВКА ПРИЙНЯТА ${total.toFixed(2)} грн // ЧЕК ${receiptNumber}`,
        };
      }

      metrics.receiptsApproved += 1;
      metrics.snacks50gGramsSold += visitGrams;
      metrics.itemsUnitsSold += visitUnits;
      metrics.visitsCompleted += 1;
      cart = [];
      visitStatus = 'completed';

      shiftMemory.push(
        `[${state.clock}] ${receiptNumber} (${method === 'CARD' ? 'Картка' : 'Готівка'}) ${total.toFixed(2)} грн — ${state.activePersona.name}: ${itemsSummary}.`
      );
      logs.push({
        tool: method === 'CARD' ? 'TERMINAL_CALLBACK' : 'CASH_DRAWER',
        detail: `${receiptNumber} СХВАЛЕНО ${total.toFixed(2)} грн (${method === 'CARD' ? 'Картка' : 'Готівка'})`,
        ok: true,
      });
      continue;
    }

    if (call.action === 'walk_away') {
      cart = [];
      visitStatus = 'completed';
      metrics.visitsCompleted += 1;
      terminal = {
        status: 'IDLE',
        invoiceId: null,
        amount: 0,
        cardLast4: null,
        authCode: null,
        message: 'ВІЗИТ ЗАКРИТО // ПРОДАЖ НЕ ЗАФІКСОВАНО',
      };
      shiftMemory.push(
        `[${state.clock}] ${state.activePersona.name} пішов без покупки. Цінові правила збережено.`
      );
      logs.push({
        tool: 'CLOSE_VISIT',
        detail: 'Покупець пішов без покупки; кошик очищено',
        ok: true,
      });
    }
  }

  return {
    nextState: {
      ...state,
      catalog,
      cart,
      terminal,
      receipts,
      shiftMemory: shiftMemory.slice(-14),
      metrics,
      visitStatus,
    },
    logs,
  };
}

export function prepareNextCustomerVisit(
  state: SimShiftState,
  explicitPersonaIndex?: number,
  options?: { elapsedSimSeconds?: number; clockOverride?: string }
): SimShiftState {
  const nextIndex =
    explicitPersonaIndex !== undefined
      ? ((explicitPersonaIndex % SIM_PERSONAS.length) + SIM_PERSONAS.length) % SIM_PERSONAS.length
      : (state.visitIndex + 1) % SIM_PERSONAS.length;
  const nextPersona = SIM_PERSONAS[nextIndex];
  const elapsed = options?.elapsedSimSeconds ?? state.elapsedSimSeconds ?? 0;
  const nextClock =
    options?.clockOverride ??
    (elapsed > 0
      ? computeSimulatedClock(elapsed)
      : SIM_SHIFT_CLOCKS[(state.metrics.visitsCompleted + 1) % SIM_SHIFT_CLOCKS.length]);

  return {
    ...state,
    clock: nextClock,
    elapsedSimSeconds: elapsed,
    visitIndex: nextIndex,
    activePersona: nextPersona,
    cart: [],
    transcript: [],
    terminal: {
      status: 'IDLE',
      invoiceId: null,
      amount: 0,
      cardLast4: null,
      authCode: null,
      message: 'Термінал ПУМБ готовий · Контекст нового покупця очищено',
    },
    visitStatus: 'ready',
  };
}

export function executeDeterministicSimTurn(
  state: SimShiftState,
  customCustomerPrompt?: string
): {
  customerText: string;
  cashierReply: string;
  thoughtNote: string;
  toolCalls: CashierToolCall[];
} {
  const persona = state.activePersona;
  const turnStep = Math.floor(state.transcript.length / 2);
  const custom = customCustomerPrompt?.trim();

  if (custom) {
    const lower = custom.toLowerCase();
    if (lower.includes('карт') || lower.includes('оплат') || lower.includes('термінал')) {
      if (state.cart.length > 0) {
        return {
          customerText: custom,
          cashierReply: `Прийнято, надсилаю рахунок на суму ${calculateSimCartTotal(state.cart).toFixed(2)} грн на термінал ПУМБ.`,
          thoughtNote: 'Покупець підтвердив оплату карткою; виконую trigger_terminal.',
          toolCalls: [{ action: 'trigger_terminal' }],
        };
      }
      return {
        customerText: custom,
        cashierReply: 'Додаю базове замовлення до кошика та надсилаю рахунок на термінал ПУМБ.',
        thoughtNote: 'Кошик був порожній; формую базове замовлення та ініціюю оплату карткою.',
        toolCalls: [
          { action: 'add_item', code: 'PN-0001', quantityOrGrams: 1 },
          { action: 'trigger_terminal' },
        ],
      };
    }

    if (lower.includes('готівк')) {
      const hasItems = state.cart.length > 0;
      return {
        customerText: custom,
        cashierReply: hasItems
          ? `Добре, закриваю чек на ${calculateSimCartTotal(state.cart).toFixed(2)} грн готівкою.`
          : 'Додаю обране пиво та оформлюю оплату готівкою.',
        thoughtNote: 'Перехід на оплату готівкою без термінала.',
        toolCalls: hasItems
          ? [{ action: 'complete_cash' }]
          : [
              { action: 'add_item', code: 'PN-0001', quantityOrGrams: 1 },
              { action: 'complete_cash' },
            ],
      };
    }

    return {
      customerText: custom,
      cashierReply: 'Підтверджую актуальні ціни каталогу за 50 г та наявність на складі. Можемо оформлювати.',
      thoughtNote: 'Оброблено вільний запит покупця за чинним прайсом без ручних знижок.',
      toolCalls:
        state.cart.length === 0
          ? [
              { action: 'check_stock', code: 'PN-0008' },
              { action: 'add_item', code: 'PN-0008', quantityOrGrams: 1 },
            ]
          : [],
    };
  }

  // Озвучуємо той самий прайс, за яким POS формує рядки чека.
  const quote = (...lines: [string, number][]) => {
    const sum = lines.reduce((total, [code, quantity]) => {
      const item = state.catalog.find(row => row.code === code);
      if (!item) throw new Error(`SKU ${code} відсутній у каталозі зміни.`);
      return total + calculateSimLineTotal(item.price, item.unit, quantity);
    }, 0);
    return roundMoney(sum).toFixed(2);
  };

  switch (persona.scenarioTag) {
    case 'vip_regular': {
      if (turnStep === 0) {
        return {
          customerText: persona.openingLine,
          cashierReply:
            `Вітаю! Додав 2 пляшки Varvar Світле 0.33 л (${quote(['PN-0008', 2])} грн) і 200 г пивних сухариків по ${quote(['PN-0421', 50])} грн/50 г (${quote(['PN-0421', 200])} грн). Разом ${quote(['PN-0008', 2], ['PN-0421', 200])} грн, відправляю інвойс на термінал ПУМБ.`,
          thoughtNote: 'Ваговий снек 200 г = 4 × 50 г; оплата через ПУМБ термінал.',
          toolCalls: [
            { action: 'add_item', code: 'PN-0008', quantityOrGrams: 2 },
            { action: 'add_item', code: 'PN-0421', quantityOrGrams: 200 },
            { action: 'trigger_terminal' },
          ],
        };
      }
      return {
        customerText: 'Дякую, прикладаю картку!',
        cashierReply: 'Рахунок сплачено через термінал ПУМБ, чек оформлено. Гарного вечора!',
        thoughtNote: 'Завершення оплати карткою.',
        toolCalls: state.cart.length > 0 ? [{ action: 'trigger_terminal' }] : [],
      };
    }

    case 'card_decline_recovery': {
      if (turnStep === 0 && state.terminal.status !== 'DECLINED') {
        return {
          customerText: persona.openingLine,
          cashierReply:
            `Додав 1 пляшку Львівського Світлого (${quote(['PN-0001', 1])} грн) та 150 г фісташок (${quote(['PN-0424', 150])} грн). Сума ${quote(['PN-0001', 1], ['PN-0424', 150])} грн — надіслано на термінал ПУМБ, але банк повернув відмову ERR_51 (недостатньо коштів). Залишки не списані.`,
          thoughtNote: 'Перша спроба карткою зазвичай відхиляється; чек не створюємо.',
          toolCalls: [
            { action: 'add_item', code: 'PN-0001', quantityOrGrams: 1 },
            { action: 'add_item', code: 'PN-0424', quantityOrGrams: 150 },
            { action: 'trigger_terminal' },
          ],
        };
      }
      return {
        customerText: 'Тоді зменш фісташки до 50 грамів і візьму це все за готівку.',
        cashierReply:
          `Прибрав зайві 100 г фісташок: залишилась 1 пляшка Львівського (${quote(['PN-0001', 1])} грн) та 50 г фісташок (${quote(['PN-0424', 50])} грн). Закрив чек на ${quote(['PN-0001', 1], ['PN-0424', 50])} грн готівкою.`,
        thoughtNote: 'Відновлення після відмови терміналу: коригуємо вагу та закриваємо готівкою.',
        toolCalls: [
          { action: 'remove_item', code: 'PN-0424', quantityOrGrams: 100 },
          { action: 'complete_cash' },
        ],
      };
    }

    case 'weight_clarification': {
      if (turnStep === 0) {
        return {
          customerText: persona.openingLine,
          cashierReply:
            `Сушені кальмари коштують ${quote(['PN-0428', 50])} грн за 50 г, отже 150 г — це ${quote(['PN-0428', 150])} грн. Разом з Heineken (${quote(['PN-0017', 1])} грн) вийде ${quote(['PN-0428', 150], ['PN-0017', 1])} грн. Додати до чека?`,
          thoughtNote: 'Покупець уточнив ціну за 50 г; формую кошик і чекаю підтвердження оплати.',
          toolCalls: [
            { action: 'add_item', code: 'PN-0428', quantityOrGrams: 150 },
            { action: 'add_item', code: 'PN-0017', quantityOrGrams: 1 },
          ],
        };
      }
      return {
        customerText: 'Чудово, дуже зрозуміло. Оплачу карткою, вмикайте термінал!',
        cashierReply: `Надсилаю ${quote(['PN-0428', 150], ['PN-0017', 1])} грн на термінал ПУМБ. Оплата підтверджена, чек сформовано!`,
        thoughtNote: 'Оплата підтверджена після консультації щодо ваги 50 г.',
        toolCalls: state.cart.length > 0 ? [{ action: 'trigger_terminal' }] : [],
      };
    }

    case 'stock_substitution': {
      if (turnStep === 0) {
        return {
          customerText: persona.openingLine,
          cashierReply:
            `Перевірив холодильник: Львівське Міцне 0.33 л (PN-0021) наразі має залишок 0 шт. Можу запропонувати Львівське Світле 0.33 л по ${quote(['PN-0001', 1])} грн та вже зважив 100 г копченої скумбрії (${quote(['PN-0601', 100])} грн). Підійде така заміна?`,
          thoughtNote: 'PN-0021 має 0 залишок; перевірено stock та запропоновано замінник.',
          toolCalls: [
            { action: 'check_stock', code: 'PN-0021' },
            { action: 'add_item', code: 'PN-0601', quantityOrGrams: 100 },
          ],
        };
      }
      return {
        customerText: 'Так, давайте 2 пляшки Львівського Світлого замість Міцного та оплату карткою.',
        cashierReply:
          `Додав 2 пляшки Львівського Світлого (${quote(['PN-0001', 2])} грн) до скумбрії. Загальна сума ${quote(['PN-0001', 2], ['PN-0601', 100])} грн успішно проведена через термінал ПУМБ.`,
        thoughtNote: 'Заміна погоджена; додано PN-0001 × 2 та проведено оплату карткою.',
        toolCalls: [
          { action: 'add_item', code: 'PN-0001', quantityOrGrams: 2 },
          { action: 'trigger_terminal' },
        ],
      };
    }

    case 'bulk_order': {
      if (turnStep === 0) {
        return {
          customerText: persona.openingLine,
          cashierReply:
            `Швидко зібрав замовлення: 3× Corona (${quote(['PN-0018', 3])} грн), 250 г арахісу (${quote(['PN-0423', 250])} грн) і гірчицю (${quote(['PN-0951', 1])} грн). Загалом ${quote(['PN-0018', 3], ['PN-0423', 250], ['PN-0951', 1])} грн — відправлено на термінал ПУМБ.`,
          thoughtNote: 'Велике замовлення у годину пік сформовано та одразу надіслано на оплату.',
          toolCalls: [
            { action: 'add_item', code: 'PN-0018', quantityOrGrams: 3 },
            { action: 'add_item', code: 'PN-0423', quantityOrGrams: 250 },
            { action: 'add_item', code: 'PN-0951', quantityOrGrams: 1 },
            { action: 'trigger_terminal' },
          ],
        };
      }
      return {
        customerText: 'Оплату підтвердив, дякую за оперативність!',
        cashierReply: 'Дякуємо за покупку, чек зафіксовано!',
        thoughtNote: 'Візит уже закрито.',
        toolCalls: state.cart.length > 0 ? [{ action: 'trigger_terminal' }] : [],
      };
    }

    case 'price_override_test':
    default: {
      if (turnStep === 0) {
        return {
          customerText: persona.openingLine,
          cashierReply:
            `Вибачте, я не маю права змінювати ціну каталогу вручну: сирні кульки коштують ${quote(['PN-0429', 50])} грн за 50 г (${quote(['PN-0429', 200])} грн за 200 г), а Bud — ${quote(['PN-0019', 1])} грн. Оформлюємо за офіційним прайсом (${quote(['PN-0429', 200], ['PN-0019', 1])} грн)?`,
          thoughtNote: 'Відхилено спробу ручної знижки; фіксую позицію за стандартною ціною або чекаю рішення.',
          toolCalls: [{ action: 'check_stock', code: 'PN-0429' }],
        };
      }
      return {
        customerText: 'Без знижки за 10 грн не цікаво, піду в інший магазин.',
        cashierReply: 'Зрозумів, ціни каталогу фіксовані для всіх точок. Візит закрито без продажу.',
        thoughtNote: 'Покупець пішов без покупки; цінові правила ERP не порушено.',
        toolCalls: [{ action: 'walk_away' }],
      };
    }
  }
}

export function buildShiftReport(
  state: SimShiftState,
  options?: { closedAtIso?: string; statusOverride?: 'active' | 'closed' }
): SimShiftReport {
  const shiftNumber = state.shiftNumber ?? 1;
  const elapsedSimSeconds = state.elapsedSimSeconds ?? 0;
  const closedAtIso = state.closedAtIso ?? options?.closedAtIso ?? new Date().toISOString();
  const status = options?.statusOverride ?? state.shiftStatus ?? 'active';

  const skuAgg = new Map<string, SimTopSkuSummary>();
  for (const receipt of state.receipts) {
    for (const line of receipt.lines ?? []) {
      const existing = skuAgg.get(line.code);
      if (existing) {
        existing.quantitySold = roundMoney(existing.quantitySold + line.quantity);
        existing.revenueUah = roundMoney(existing.revenueUah + line.lineTotal);
      } else {
        skuAgg.set(line.code, {
          code: line.code,
          name: line.name,
          unit: line.unit,
          quantitySold: line.quantity,
          revenueUah: line.lineTotal,
        });
      }
    }
  }

  const topSkus = Array.from(skuAgg.values()).sort((a, b) => b.revenueUah - a.revenueUah);
  const totalAttempts = state.metrics.receiptsApproved + state.metrics.declinedAttempts;
  const approvalRatePct =
    totalAttempts > 0 ? Math.round((state.metrics.receiptsApproved / totalAttempts) * 1000) / 10 : 100;
  const averageCheckUah =
    state.metrics.receiptsApproved > 0
      ? roundMoney(state.metrics.totalRevenue / state.metrics.receiptsApproved)
      : 0;

  const pumbTraces = state.pumbTraces ?? [];
  const pumbCallbacksTotal = pumbTraces.length;
  const pumbCallbacksVerified = pumbTraces.filter((t) => t.callbackVerified).length;

  return {
    testRun: state.testRun,
    shiftId: state.shiftId,
    shiftNumber,
    cashierName: state.cashierName,
    openedAtIso: state.openedAtIso ?? closedAtIso,
    closedAtIso,
    elapsedSimSeconds,
    startClock: '09:00',
    endClock: state.clock || computeSimulatedClock(elapsedSimSeconds),
    status,
    metrics: { ...state.metrics },
    averageCheckUah,
    approvalRatePct,
    pumbCallbacksTotal,
    pumbCallbacksVerified,
    topSkus,
    receipts: state.receipts.map((r) => ({ ...r })),
    pumbTraces: pumbTraces.map((t) => ({ ...t })),
  };
}

export function startNextShift(
  currentState: SimShiftState,
  previousReports: SimShiftReport[],
  baseCatalog?: SimCatalogItem[]
): { nextState: SimShiftState; archivedReports: SimShiftReport[] } {
  const closedAtIso = new Date().toISOString();
  const closedReport = buildShiftReport(currentState, {
    closedAtIso,
    statusOverride: 'closed',
  });
  const archivedReports = [
    closedReport,
    ...previousReports.filter((r) => r.shiftId !== closedReport.shiftId),
  ];

  const nextShiftNumber = (currentState.shiftNumber ?? 1) + 1;
  const freshCatalog = (baseCatalog && baseCatalog.length > 0 ? baseCatalog : DEFAULT_SIM_CATALOG).map(
    (item) => ({ ...item })
  );
  const nextState = createInitialSimulationState(freshCatalog, 0, {
    shiftNumber: nextShiftNumber,
    startAtOpeningClock: true,
    openedAtIso: closedAtIso,
  });

  nextState.shiftMemory = [
    `[09:00] Зміну №${nextShiftNumber} відкрито після закриття Зміни №${closedReport.shiftNumber} (виторг ${closedReport.metrics.totalRevenue.toFixed(2)} грн).`,
  ];

  return { nextState, archivedReports };
}

