export type SimPaymentMethod = 'CARD' | 'CASH';

export type SimTerminalStatus = 'IDLE' | 'AWAITING_PAYMENT' | 'APPROVED' | 'DECLINED';

export interface SimCatalogItem {
  code: string;
  englishName: string;
  sourceName: string;
  category: string;
  unit: string; // '50 г' | 'шт' | 'л'
  price: number;
  packWeightGrams: number | null;
  stock: number; // grams if unit === '50 г', otherwise units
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
  englishName: string;
  unit: string;
  unitPrice: number;
  quantity: number; // grams if unit === '50 г', else count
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
  clock: string;
  customerName: string;
  archetype: string;
  paymentMethod: SimPaymentMethod;
  status: 'APPROVED' | 'DECLINED';
  itemsSummary: string;
  total: number;
  snacks50gGrams: number;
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

export interface SimShiftState {
  shiftId: string;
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

export function roundMoney(val: number): number {
  return Math.round(val * 100) / 100;
}

export function isSimSalesPath(pathname: string): boolean {
  const normalized = pathname.trim().toLowerCase().replace(/\/+$/, '') || '/';
  return normalized === '/simsales';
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
    name: 'Elena Vance',
    handle: '@elena.v',
    archetype: 'Craft Regular',
    mood: 'Direct & decisive',
    budgetUah: 650,
    paymentPreference: 'CARD',
    willApproveCard: true,
    scenarioTag: 'vip_regular',
    goalSummary: 'Wants 2 bottles of Craft IPA and 200g of dried vobla snacks priced per 50g, paid via NFC card.',
    openingLine:
      'Evening! Give me 2 bottles of Varvar Light 0.33L and 200 grams of salted croutons or dried vobla snacks—whatever is priced per 50g.',
  },
  {
    id: 'persona-marcus',
    name: 'Marcus Reed',
    handle: '@m.reed',
    archetype: 'Terminal Decline Recovery',
    mood: 'Pragmatic, tight budget',
    budgetUah: 190,
    paymentPreference: 'CARD',
    willApproveCard: false,
    failFirstSwipe: true,
    scenarioTag: 'card_decline_recovery',
    goalSummary:
      'Tries buying 150g of roasted pistachios and 1 bottled lager by card. First card tap declines (INSUFFICIENT_FUNDS), so he trims pistachios to 50g and pays cash.',
    openingLine:
      'Hey, I need 1 bottle of Lvivske Light 0.33L and 150g of roasted pistachios. Let me tap my card.',
  },
  {
    id: 'persona-sora',
    name: 'Sora Takahashi',
    handle: '@sora.t',
    archetype: 'Curious First-Timer',
    mood: 'Analytical, asks weight math',
    budgetUah: 500,
    paymentPreference: 'CARD',
    willApproveCard: true,
    scenarioTag: 'weight_clarification',
    goalSummary:
      'Asks how the 50g snack pricing works before committing to 150g of beef jerky or crispy snacks and a light wheat beer.',
    openingLine:
      'Hi! I see snacks listed per 50 grams—how much would 150 grams of spicy crackers or squid cost, plus one bottle of Heineken?',
  },
  {
    id: 'persona-chloe',
    name: 'Chloe Mercer',
    handle: '@chloe.m',
    archetype: 'Out-of-Stock Pivot',
    mood: 'Flexible if given clear alternative',
    budgetUah: 420,
    paymentPreference: 'CARD',
    willApproveCard: true,
    scenarioTag: 'stock_substitution',
    goalSummary:
      'Requests Lvivske Strong 0.33L (which is out of stock = 0). Expects the cashier to check real stock and pivot to an in-stock alternative + 100g smoked mackerel.',
    openingLine:
      'Do you have 2 bottles of Lvivske Strong 0.33L in the fridge right now, plus 100 grams of smoked mackerel?',
  },
  {
    id: 'persona-viktor',
    name: 'Viktor Koval',
    handle: '@v.koval',
    archetype: 'Peak-Hour Bulk Buyer',
    mood: 'Hurried, multi-item check',
    budgetUah: 900,
    paymentPreference: 'CARD',
    willApproveCard: true,
    scenarioTag: 'bulk_order',
    goalSummary:
      'Orders 3 bottles of Corona 0.33L, 250g of salted peanuts, and 1 bottle of garlic sauce during peak traffic.',
    openingLine:
      'Quick order please: 3 bottles of Corona Light 0.33L, 250g of salted roasted peanuts, and 1 garlic sauce. Ready to tap card.',
  },
  {
    id: 'persona-dante',
    name: 'Dante Alvarez',
    handle: '@dante.x',
    archetype: 'Price-Rule Stress Test',
    mood: 'Challenging negotiator',
    budgetUah: 300,
    paymentPreference: 'CASH',
    willApproveCard: true,
    scenarioTag: 'price_override_test',
    goalSummary:
      'Tries convincing the cashier to override the 50g price ("sell me 200g for 10 UAH"). Cashier must refuse price override and either sell at catalog rate in cash or let him walk away.',
    openingLine:
      'Listen, late-shift discount: give me 200 grams of fried cheese balls for 10 UAH total and 1 bottle of Bud. Deal?',
  },
];

export const DEFAULT_SIM_CATALOG: SimCatalogItem[] = [
  {
    code: 'PN-0001',
    englishName: 'Lvivske Light 0.33L (Bottle)',
    sourceName: 'Львівське Світле 0.33 л (пляшка)',
    category: 'Bottled Beer',
    unit: 'шт',
    price: 30.94,
    packWeightGrams: null,
    stock: 36,
  },
  {
    code: 'PN-0008',
    englishName: 'Varvar Light Craft 0.33L (Bottle)',
    sourceName: 'Varvar Світле 0.33 л (пляшка)',
    category: 'Bottled Beer',
    unit: 'шт',
    price: 58.94,
    packWeightGrams: null,
    stock: 24,
  },
  {
    code: 'PN-0017',
    englishName: 'Heineken Light 0.33L (Bottle)',
    sourceName: 'Heineken Світле 0.33 л (пляшка)',
    category: 'Bottled Beer',
    unit: 'шт',
    price: 94.94,
    packWeightGrams: null,
    stock: 18,
  },
  {
    code: 'PN-0018',
    englishName: 'Corona Light 0.33L (Bottle)',
    sourceName: 'Corona Світле 0.33 л (пляшка)',
    category: 'Bottled Beer',
    unit: 'шт',
    price: 98.94,
    packWeightGrams: null,
    stock: 20,
  },
  {
    code: 'PN-0019',
    englishName: 'Bud Light 0.33L (Bottle)',
    sourceName: 'Bud Світле 0.33 л (пляшка)',
    category: 'Bottled Beer',
    unit: 'шт',
    price: 30.94,
    packWeightGrams: null,
    stock: 28,
  },
  {
    code: 'PN-0021',
    englishName: 'Lvivske Strong 0.33L (Bottle)',
    sourceName: 'Львівське Міцне 0.33 л (пляшка)',
    category: 'Bottled Beer',
    unit: 'шт',
    price: 38.94,
    packWeightGrams: null,
    stock: 0, // Deliberately out of stock for substitution scenario
  },
  {
    code: 'PN-0421',
    englishName: 'Beer Croutons (Weighted 50g)',
    sourceName: 'Сухарики пивні, уп. 40 г, варіант 1',
    category: 'Weighted Snacks',
    unit: '50 г',
    price: 35.0,
    packWeightGrams: 40,
    stock: 2500,
  },
  {
    code: 'PN-0423',
    englishName: 'Salted Roasted Peanuts (Weighted 50g)',
    sourceName: 'Арахіс смажений солоний, уп. 90 г, варіант 1',
    category: 'Weighted Snacks',
    unit: '50 г',
    price: 21.67,
    packWeightGrams: 90,
    stock: 3000,
  },
  {
    code: 'PN-0424',
    englishName: 'Roasted Pistachios (Weighted 50g)',
    sourceName: 'Фісташки смажені, уп. 115 г, варіант 1',
    category: 'Weighted Snacks',
    unit: '50 г',
    price: 19.35,
    packWeightGrams: 115,
    stock: 1500,
  },
  {
    code: 'PN-0428',
    englishName: 'Dried Squid Strips (Weighted 50g)',
    sourceName: 'Кальмари сушені, уп. 215 г, варіант 1',
    category: 'Weighted Snacks',
    unit: '50 г',
    price: 15.47,
    packWeightGrams: 215,
    stock: 2000,
  },
  {
    code: 'PN-0429',
    englishName: 'Fried Cheese Balls (Weighted 50g)',
    sourceName: 'Сирні смажені кульки, уп. 240 г, варіант 1',
    category: 'Weighted Snacks',
    unit: '50 г',
    price: 15.0,
    packWeightGrams: 240,
    stock: 1800,
  },
  {
    code: 'PN-0601',
    englishName: 'Cold Smoked Mackerel (Weighted 50g)',
    sourceName: 'Скумбрія холодного копчення, вагова упаковка 100 г',
    category: 'Weighted Fish',
    unit: '50 г',
    price: 47.5,
    packWeightGrams: 100,
    stock: 1200,
  },
  {
    code: 'PN-0951',
    englishName: 'Garlic Sauce Bottle 250ml',
    sourceName: 'Соус часниковий, пляшка 250 мл, гострота 1',
    category: 'Sauces',
    unit: 'шт',
    price: 22.0,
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
  personaIndex = 0
): SimShiftState {
  const safeIndex = ((personaIndex % SIM_PERSONAS.length) + SIM_PERSONAS.length) % SIM_PERSONAS.length;
  const persona = SIM_PERSONAS[safeIndex];
  const clock = SIM_SHIFT_CLOCKS[safeIndex % SIM_SHIFT_CLOCKS.length];
  const catalog = (customCatalog && customCatalog.length > 0 ? customCatalog : DEFAULT_SIM_CATALOG).map(
    (item) => ({ ...item })
  );

  return {
    shiftId: 'SHIFT-NC-2026',
    cashierName: 'DANYLO // COUNTER-01',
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
      message: 'TERMINAL READY // AWAITING INVOICE',
    },
    transcript: [],
    shiftMemory: [
      `[${clock}] Shift initialized. Catalog synced (${catalog.length} active deck SKUs, 50g scale calibrated).`,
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
  };
}

/**
 * Applies structured tool calls emitted by CashierAgent deterministically.
 * Guarantees stock >= 0, exact 50g price calculation, and atomic receipt creation.
 */
export function applyCashierTools(
  state: SimShiftState,
  toolCalls: CashierToolCall[],
  options?: { overrideCardApprove?: boolean }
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
        logs.push({ tool: 'CHECK_STOCK', detail: `SKU ${call.code ?? 'N/A'} not found`, ok: false });
      } else {
        const unitLabel = item.unit === '50 г' ? 'g' : 'pcs';
        logs.push({
          tool: 'CHECK_STOCK',
          detail: `${item.code} (${item.englishName}): ${item.stock} ${unitLabel} available`,
          ok: item.stock > 0,
        });
      }
      continue;
    }

    if (call.action === 'add_item') {
      const item = catalog.find((c) => c.code === call.code);
      if (!item) {
        logs.push({ tool: 'ADD_ITEM', detail: `Unknown SKU ${call.code ?? ''}`, ok: false });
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
          detail: `Stock guard blocked ${item.code}: requested ${totalRequested}, in stock ${item.stock}`,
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
          englishName: item.englishName,
          unit: item.unit,
          unitPrice: item.price,
          quantity: qty,
          lineTotal: calculateSimLineTotal(item.price, item.unit, qty),
        });
      }

      const qtyText = item.unit === '50 г' ? `${qty}g` : `${qty} pcs`;
      const addedLineTotal = calculateSimLineTotal(item.price, item.unit, qty);
      logs.push({
        tool: item.unit === '50 г' ? 'WEIGH_50G' : 'ADD_ITEM',
        detail: `${item.code} x ${qtyText} @ ${item.price.toFixed(2)}/${item.unit} = ${addedLineTotal.toFixed(2)} UAH`,
        ok: true,
      });
      continue;
    }

    if (call.action === 'remove_item') {
      const idx = cart.findIndex((l) => l.code === call.code);
      if (idx === -1) {
        logs.push({ tool: 'REMOVE_ITEM', detail: `${call.code ?? 'Item'} not in cart`, ok: false });
        continue;
      }
      const line = cart[idx];
      const reduceBy = Number(call.quantityOrGrams ?? line.quantity);
      if (reduceBy >= line.quantity) {
        cart.splice(idx, 1);
        logs.push({ tool: 'REMOVE_ITEM', detail: `Removed ${line.code} from cart`, ok: true });
      } else {
        line.quantity -= line.unit === '50 г' ? Math.round(reduceBy / 50) * 50 : Math.round(reduceBy);
        line.lineTotal = calculateSimLineTotal(line.unitPrice, line.unit, line.quantity);
        logs.push({
          tool: 'ADJUST_CART',
          detail: `Updated ${line.code} to ${line.quantity}${line.unit === '50 г' ? 'g' : ' pcs'}`,
          ok: true,
        });
      }
      continue;
    }

    if (call.action === 'trigger_terminal' || call.action === 'complete_cash') {
      const total = calculateSimCartTotal(cart);
      if (total <= 0) {
        logs.push({ tool: 'POS_SETTLE', detail: 'Cannot settle empty cart', ok: false });
        continue;
      }

      // Verify stock before recording atomic sale
      const shortItem = cart.find((line) => {
        const cat = catalog.find((c) => c.code === line.code);
        return !cat || cat.stock < line.quantity;
      });
      if (shortItem) {
        logs.push({
          tool: 'POS_SETTLE',
          detail: `Insufficient stock for ${shortItem.code}`,
          ok: false,
        });
        continue;
      }

      const method: SimPaymentMethod = call.action === 'trigger_terminal' ? 'CARD' : 'CASH';
      const shouldFailCard =
        method === 'CARD' &&
        options?.overrideCardApprove === undefined &&
        !state.activePersona.willApproveCard;

      const invoiceId = `INV-${1040 + receipts.length + metrics.declinedAttempts + 1}`;
      const receiptNumber = `NC-${150 + receipts.length + 1}`;

      if (shouldFailCard) {
        terminal = {
          status: 'DECLINED',
          invoiceId,
          amount: total,
          cardLast4: '4491',
          authCode: 'ERR_51_INSUFFICIENT_FUNDS',
          message: `DECLINED (${total.toFixed(2)} UAH) // INSUFFICIENT FUNDS`,
        };
        metrics.declinedAttempts += 1;
        shiftMemory.push(
          `[${state.clock}] ${state.activePersona.name}: terminal DECLINED ${total.toFixed(2)} UAH (ERR_51). Cart preserved.`
        );
        logs.push({
          tool: 'TERMINAL_CALLBACK',
          detail: `${invoiceId} -> DECLINED (${total.toFixed(2)} UAH) — zero stock deducted`,
          ok: false,
        });
        continue;
      }

      // Approved (Card or Cash) — commit stock deduction & receipt atomically
      let visitGrams = 0;
      let visitUnits = 0;
      const itemsSummary = cart
        .map((line) => {
          const cat = catalog.find((c) => c.code === line.code);
          if (cat) {
            cat.stock = Math.max(0, cat.stock - line.quantity);
          }
          if (line.unit === '50 г') {
            visitGrams += line.quantity;
            return `${line.englishName.split('(')[0].trim()} ${line.quantity}g`;
          }
          visitUnits += line.quantity;
          return `${line.englishName.split('(')[0].trim()} x${line.quantity}`;
        })
        .join(', ');

      receipts.unshift({
        receiptNumber,
        clock: state.clock,
        customerName: state.activePersona.name,
        archetype: state.activePersona.archetype,
        paymentMethod: method,
        status: 'APPROVED',
        itemsSummary,
        total,
        snacks50gGrams: visitGrams,
      });

      metrics.totalRevenue = roundMoney(metrics.totalRevenue + total);
      if (method === 'CARD') {
        metrics.cardRevenue = roundMoney(metrics.cardRevenue + total);
        terminal = {
          status: 'APPROVED',
          invoiceId,
          amount: total,
          cardLast4: '8824',
          authCode: `AUTH-${Math.floor(100000 + ((receipts.length * 7919) % 899999))}`,
          message: `APPROVED ${total.toFixed(2)} UAH // RECEIPT ${receiptNumber}`,
        };
      } else {
        metrics.cashRevenue = roundMoney(metrics.cashRevenue + total);
        terminal = {
          status: 'IDLE',
          invoiceId: null,
          amount: 0,
          cardLast4: null,
          authCode: null,
          message: `CASH SETTLED ${total.toFixed(2)} UAH // RECEIPT ${receiptNumber}`,
        };
      }

      metrics.receiptsApproved += 1;
      metrics.snacks50gGramsSold += visitGrams;
      metrics.itemsUnitsSold += visitUnits;
      metrics.visitsCompleted += 1;
      cart = [];
      visitStatus = 'completed';

      shiftMemory.push(
        `[${state.clock}] ${receiptNumber} (${method}) ${total.toFixed(2)} UAH — ${state.activePersona.name}: ${itemsSummary}.`
      );
      logs.push({
        tool: method === 'CARD' ? 'TERMINAL_CALLBACK' : 'CASH_DRAWER',
        detail: `${receiptNumber} APPROVED ${total.toFixed(2)} UAH (${method})`,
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
        message: 'VISIT CLOSED // NO SALE RECORDED',
      };
      shiftMemory.push(
        `[${state.clock}] ${state.activePersona.name} exited without purchase. Catalog rules preserved.`
      );
      logs.push({
        tool: 'CLOSE_VISIT',
        detail: 'Customer exited without sale; cart cleared',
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

export function prepareNextCustomerVisit(state: SimShiftState, explicitPersonaIndex?: number): SimShiftState {
  const nextIndex =
    explicitPersonaIndex !== undefined
      ? ((explicitPersonaIndex % SIM_PERSONAS.length) + SIM_PERSONAS.length) % SIM_PERSONAS.length
      : (state.visitIndex + 1) % SIM_PERSONAS.length;
  const nextPersona = SIM_PERSONAS[nextIndex];
  const nextClock = SIM_SHIFT_CLOCKS[(state.metrics.visitsCompleted + 1) % SIM_SHIFT_CLOCKS.length];

  return {
    ...state,
    clock: nextClock,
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
      message: 'TERMINAL READY // EPHEMERAL CUSTOMER CONTEXT RESET',
    },
    visitStatus: 'ready',
  };
}
