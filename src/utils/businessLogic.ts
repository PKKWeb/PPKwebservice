import type {
  ClassHomeStats,
  Client,
  CrmTask,
  DashboardPeriod,
  EmployeeClassDefinition,
  EmployeeClassId,
  FinanceOperation,
  Lead,
  NavScreenId,
  Order,
  OrderStage,
  PosCartItem,
  PosReceipt,
  Product,
  RetailOutlet,
  SparklineDataPoint,
  StoreTransfer,
  StoreTransferStage,
  UserProfile,
  WarehouseReceipt,
  WarehouseShipment,
  WorkLocation,
} from '../types/crm.ts';
import {
  EMPLOYEE_CLASSES,
  EMPLOYEE_CLASS_ORDER,
  SEED_EMPLOYEES,
} from '../data/employeesData.ts';
import {
  addDaysIso,
  diffDaysInclusive,
  formatDateRangeUk,
  formatDateUkFromIso,
  formatShortUkFromIso,
  formatTodayShortUk,
  getBucketColumnsForRange,
  getPeriodBounds,
  getPeriodBucketColumns,
  getTodayIso,
  isIsoInRange,
  normalizeDateRange,
  parseFlexibleDateToIso,
  type DateRangeIso,
} from './dateUtils.ts';
import { formatCurrencyUk, formatNumberUk, formatQtyUk } from './formatters.ts';

export const RETAIL_OUTLETS: RetailOutlet[] = [
  'Точка «Центр»',
  'Точка «Таїрова»',
  'Точка «Привоз»',
];

export const WORK_LOCATIONS: WorkLocation[] = [
  'Точка «Центр»',
  'Точка «Таїрова»',
  'Точка «Привоз»',
  'Головний склад',
  'Офіс · Усі точки',
];

export const STANDARD_MAIN_NAV_ORDER: NavScreenId[] = [
  'home',
  'orders',
  'transfers',
  'chats',
  'clients',
  'products',
  'warehouse',
  'pos',
  'discounts',
  'finance',
  'vault',
  'staff',
  'tasks',
  'assistant',
];

export const CASHIER_MAIN_NAV_ORDER: NavScreenId[] = [
  'pos',
  'home',
  'transfers',
  'products',
  'chats',
  'vault',
  'tasks',
  'assistant',
  'orders',
  'clients',
  'warehouse',
  'finance',
  'staff',
];

export function getOrderedMainNavIds(
  classId: EmployeeClassId,
  allowedScreens: NavScreenId[]
): NavScreenId[] {
  const order = classId === 'cashier' ? CASHIER_MAIN_NAV_ORDER : STANDARD_MAIN_NAV_ORDER;
  return order.filter((id) => id === 'home' || allowedScreens.includes(id));
}

export function getDefaultScreenForUser(
  user: Pick<UserProfile, 'classId'>,
  customClasses: Record<EmployeeClassId, EmployeeClassDefinition> = EMPLOYEE_CLASSES
): NavScreenId {
  if (user.classId === 'cashier' && canAccessScreen('cashier', 'pos', customClasses)) {
    return 'pos';
  }
  return 'home';
}

export function resolvePosOutletForUser(
  user: Pick<UserProfile, 'classId' | 'assignedOutlet'>,
  requestedOutlet: RetailOutlet
): RetailOutlet {
  if (user.classId === 'cashier' && user.assignedOutlet) {
    return user.assignedOutlet;
  }
  return requestedOutlet;
}

export function getProductStockForOutlet(product: Product, outlet: RetailOutlet): number {
  if (outlet === 'Точка «Центр»') return product.stockCenter;
  if (outlet === 'Точка «Привоз»') return product.stockPrivoz;
  return product.stockTairova;
}

export function canAssignTaskToLocation(
  user: Pick<UserProfile, 'classId' | 'assignedOutlet'>,
  targetLocation: WorkLocation
): boolean {
  if (user.classId === 'cashier') {
    return Boolean(user.assignedOutlet && targetLocation === user.assignedOutlet);
  }
  return true;
}

export function filterTasksForUserLocation(
  tasks: CrmTask[],
  user: Pick<UserProfile, 'classId' | 'employeeId' | 'assignedOutlet'>,
  locationFilter: string = 'Усі локації'
): CrmTask[] {
  if (user.classId === 'cashier' && user.assignedOutlet) {
    return tasks.filter(
      (t) => t.location === user.assignedOutlet || t.assigneeEmployeeId === user.employeeId
    );
  }
  if (!locationFilter || locationFilter === 'Усі локації') {
    return tasks;
  }
  return tasks.filter((t) => t.location === locationFilter);
}

export interface DashboardMetrics {
  periodLabel: string;
  comparisonChip: string;
  revenue: number;
  revenueDelta: string;
  ordersCount: number;
  ordersDelta: string;
  ordersPrevCount: number;
  netProfit: number;
  profitDelta: string;
  marginText: string;
  avgCheck: number;
  avgCheckDelta: string;
  avgCheckPrev: number;
  paymentsReceived: number;
  paymentsDelta: string;
  receivables: number;
  debtOrdersCount: number;
  newClients: number;
  returningClients: number;
  clientsDelta: string;
  totalActiveClients: number;
  leadConversionPct: number;
  leadsToOrdersText: string;
  leadsInWorkText: string;
  transfersTotal: number;
  transfersActive: number;
  transfersReceived: number;
  weeklyBars: { label: string; value: number; isCurrent?: boolean }[];
  avgWeeklyRevenue: number;
  bestWeekAmount: number;
  bestWeekLabel: string;
}

export interface DashboardMetricsContext {
  orders?: Order[];
  posReceipts?: PosReceipt[];
  leads?: Lead[];
  transfers?: StoreTransfer[];
  financeOps?: FinanceOperation[];
  products?: Product[];
  customDateRange?: DateRangeIso | null;
  now?: Date;
}

function getComparisonChipForPeriod(period: DashboardPeriod): string {
  switch (period) {
    case 'today':
      return 'за сьогодні';
    case 'week':
      return 'за 7 днів';
    case 'month':
      return 'за місяць';
    case 'quarter':
      return 'за квартал';
    case 'year':
      return 'за рік';
  }
}

function getPeriodDateRange(
  period: DashboardPeriod,
  now: Date
): { fromIso: string; toIso: string; label: string } {
  const b = getPeriodBounds(period, now);
  return {
    fromIso: b.fromIso,
    toIso: b.toIso,
    label: `Період: ${formatShortUkFromIso(b.fromIso)} – ${formatShortUkFromIso(b.toIso)} · реальні операції`,
  };
}

function estimateOrderCogs(order: Order, products: Product[]): number {
  if (!order.lines || order.lines.length === 0) return 0;
  return order.lines.reduce((sum, line) => {
    const prod = products.find((p) => p.id === line.productId || p.code1C === line.productId);
    const unitCost = prod?.costPrice ?? 0;
    return sum + unitCost * line.qty;
  }, 0);
}

function estimateReceiptCogs(receipt: PosReceipt, products: Product[]): number {
  return receipt.items.reduce((sum, item) => {
    const prod = products.find(
      (p) => p.id === item.productId || p.code1C === item.productId || p.name === item.name
    );
    const unitCost = prod?.costPrice ?? 0;
    return sum + unitCost * item.qty;
  }, 0);
}

function getResolvedDateRange(
  period: DashboardPeriod,
  now: Date,
  customDateRange?: DateRangeIso | null
): { fromIso: string; toIso: string; label: string; comparisonChip: string; isSingleDay: boolean } {
  if (customDateRange?.fromIso && customDateRange?.toIso) {
    const norm = normalizeDateRange(customDateRange.fromIso, customDateRange.toIso);
    const days = diffDaysInclusive(norm.fromIso, norm.toIso);
    const isSingleDay = days === 1;
    return {
      fromIso: norm.fromIso,
      toIso: norm.toIso,
      label: isSingleDay
        ? `Дата: ${formatDateUkFromIso(norm.fromIso)} · реальні операції`
        : `Період: ${formatDateRangeUk(norm.fromIso, norm.toIso)} (${days} дн.) · реальні операції`,
      comparisonChip: isSingleDay ? `за ${formatShortUkFromIso(norm.fromIso)}` : `за ${days} дн.`,
      isSingleDay,
    };
  }
  const base = getPeriodDateRange(period, now);
  return {
    ...base,
    comparisonChip: getComparisonChipForPeriod(period),
    isSingleDay: base.fromIso === base.toIso,
  };
}

export function getDashboardMetricsForPeriod(
  period: DashboardPeriod,
  ctx: DashboardMetricsContext = {}
): DashboardMetrics {
  const now = ctx.now ?? new Date();
  const range = getResolvedDateRange(period, now, ctx.customDateRange);
  const comparisonChip = range.comparisonChip;
  const bucketColumns = ctx.customDateRange
    ? getBucketColumnsForRange(range.fromIso, range.toIso)
    : getPeriodBucketColumns(period === 'year' ? 'quarter' : period, now);

  const orders = (ctx.orders ?? []).filter((o) => {
    if (o.stage === 'cancelled' || o.stage === 'defect') return false;
    const iso = o.isoDate ?? parseFlexibleDateToIso(o.date, now);
    return isIsoInRange(iso, range.fromIso, range.toIso);
  });

  const posReceipts = (ctx.posReceipts ?? []).filter((r) => {
    const iso = r.isoDate ?? parseFlexibleDateToIso(r.date, now);
    return isIsoInRange(iso, range.fromIso, range.toIso);
  });

  const leads = (ctx.leads ?? []).filter((l) => {
    const iso = l.isoDate ?? parseFlexibleDateToIso(l.date, now);
    return isIsoInRange(iso, range.fromIso, range.toIso);
  });

  const transfers = (ctx.transfers ?? []).filter((tr) => {
    const iso = tr.isoDate ?? parseFlexibleDateToIso(tr.date, now);
    return isIsoInRange(iso, range.fromIso, range.toIso);
  });

  const financeOps = (ctx.financeOps ?? []).filter((op) => {
    if (op.terminalStatus === 'DECLINED') return false;
    const iso = op.isoDate ?? parseFlexibleDateToIso(op.date, now);
    return isIsoInRange(iso, range.fromIso, range.toIso);
  });

  const products = ctx.products ?? [];

  const ordersRev = orders.reduce((s, o) => s + o.amount, 0);
  const receiptsRev = posReceipts.reduce((s, r) => s + r.total, 0);
  const revenue = Math.round((ordersRev + receiptsRev) * 100) / 100;

  const totalDocsCount = orders.length + posReceipts.length;
  const cogs =
    orders.reduce((s, o) => s + estimateOrderCogs(o, products), 0) +
    posReceipts.reduce((s, r) => s + estimateReceiptCogs(r, products), 0);

  const operatingOutflows = financeOps
    .filter((op) => op.type === 'Витрата' || op.amount < 0)
    .reduce((s, op) => s + Math.abs(op.amount), 0);

  const netProfit = Math.round((revenue - cogs - operatingOutflows) * 100) / 100;
  const marginPct = revenue > 0 ? Math.round((netProfit / revenue) * 1000) / 10 : 0;
  const avgCheck = totalDocsCount > 0 ? Math.round((revenue / totalDocsCount) * 100) / 100 : 0;

  const paidOrdersAmount = orders
    .filter((o) => o.paymentStatus === 'paid')
    .reduce((s, o) => s + o.amount, 0);
  const paymentsReceived = Math.round((paidOrdersAmount + receiptsRev) * 100) / 100;

  const debtOrders = orders.filter((o) => o.debtAmount > 0);
  const receivables = Math.round(debtOrders.reduce((s, o) => s + o.debtAmount, 0) * 100) / 100;

  const uniqueClientIds = new Set(orders.map((o) => o.clientId).filter(Boolean));
  const newClients = uniqueClientIds.size;
  const returningClients = Math.max(0, orders.length - newClients);

  const wonLeads = leads.filter((l) => l.stage === 'won').length;
  const lostLeads = leads.filter((l) => l.stage === 'lost').length;
  const inWorkLeads = leads.filter((l) => l.stage !== 'won' && l.stage !== 'lost').length;
  const leadConversionPct = leads.length > 0 ? Math.round((wonLeads / leads.length) * 100) : 0;

  const transfersTotal = transfers.length;
  const transfersReceived = transfers.filter((tr) => tr.stage === 'received').length;
  const transfersActive = transfersTotal - transfersReceived;

  const weeklyBars = bucketColumns.map((col, idx) => {
    const colOrdersRev = orders
      .filter((o) => isIsoInRange(o.isoDate ?? parseFlexibleDateToIso(o.date, now), col.fromIso, col.toIso))
      .reduce((s, o) => s + o.amount, 0);
    const colReceiptsRev = posReceipts
      .filter((r) => isIsoInRange(r.isoDate ?? parseFlexibleDateToIso(r.date, now), col.fromIso, col.toIso))
      .reduce((s, r) => s + r.total, 0);
    // When a single day is selected, bucket columns share that date; place total in the active last column
    const val =
      range.isSingleDay
        ? idx === bucketColumns.length - 1
          ? revenue
          : 0
        : Math.round((colOrdersRev + colReceiptsRev) * 100) / 100;
    return {
      label: col.label,
      value: val,
      isCurrent: idx === bucketColumns.length - 1,
    };
  });

  const avgWeeklyRevenue =
    weeklyBars.length > 0
      ? Math.round((weeklyBars.reduce((s, b) => s + b.value, 0) / weeklyBars.length) * 100) / 100
      : 0;
  const bestBar = weeklyBars.reduce(
    (best, cur) => (cur.value > best.value ? cur : best),
    weeklyBars[0] ?? { label: '—', value: 0 }
  );

  return {
    periodLabel: range.label,
    comparisonChip,
    revenue,
    revenueDelta: revenue > 0 ? `${totalDocsCount} опер. у періоді` : 'немає продажів',
    ordersCount: totalDocsCount,
    ordersDelta: `${orders.length} зам. · ${posReceipts.length} чек.`,
    ordersPrevCount: 0,
    netProfit,
    profitDelta: revenue > 0 ? `маржа ${marginPct.toFixed(1).replace('.', ',')}%` : 'без операцій',
    marginText: `маржа ${marginPct.toFixed(1).replace('.', ',')}%`,
    avgCheck,
    avgCheckDelta: totalDocsCount > 0 ? 'за реальними чеками' : 'немає чеків',
    avgCheckPrev: 0,
    paymentsReceived,
    paymentsDelta: paymentsReceived > 0 ? 'підтверджено оплатами' : '0 надходжень',
    receivables,
    debtOrdersCount: debtOrders.length,
    newClients,
    returningClients,
    clientsDelta: totalDocsCount > 0 ? `${uniqueClientIds.size} у замовленнях` : '0 клієнтів',
    totalActiveClients: uniqueClientIds.size,
    leadConversionPct,
    leadsToOrdersText: `${leads.length} лідів → ${wonLeads} замовлень`,
    leadsInWorkText: `у роботі ${inWorkLeads} · відмов ${lostLeads}`,
    transfersTotal,
    transfersActive,
    transfersReceived,
    weeklyBars,
    avgWeeklyRevenue,
    bestWeekAmount: bestBar?.value ?? 0,
    bestWeekLabel: bestBar && bestBar.value > 0 ? `пік: ${bestBar.label}` : 'пік: —',
  };
}

export function getStoreTransferStageLabel(stage: StoreTransferStage): string {
  const map: Record<StoreTransferStage, string> = {
    requested: 'Запит точки',
    packing: 'Збір на точці',
    in_transit: 'У дорозі',
    received: 'Прийнято точкою',
  };
  return map[stage];
}

export function validateStoreTransfer(input: {
  fromOutlet: string;
  toOutlet: string;
  items: Array<{ productId: string; qty: number }>;
}): { ok: true } | { ok: false; error: string } {
  const validRetail = RETAIL_OUTLETS as readonly string[];
  if (!validRetail.includes(input.fromOutlet) || !validRetail.includes(input.toOutlet)) {
    return {
      ok: false,
      error: 'Переміщення можливе лише між роздрібними точками (Центр, Таїрова, Привоз) без головного складу.',
    };
  }
  if (input.fromOutlet === input.toOutlet) {
    return {
      ok: false,
      error: 'Точка-відправник та точка-отримувач мають відрізнятися.',
    };
  }
  if (!input.items || input.items.length === 0) {
    return {
      ok: false,
      error: 'Додайте принаймні одну позицію для переміщення.',
    };
  }
  const invalidQty = input.items.some((item) => !Number.isFinite(item.qty) || item.qty <= 0);
  if (invalidQty) {
    return {
      ok: false,
      error: 'Кількість товару має бути більшою за 0.',
    };
  }
  return { ok: true };
}

function setOutletStock(product: Product, outlet: RetailOutlet, nextValue: number): Product {
  const safeVal = Math.max(0, Math.round(nextValue * 100) / 100);
  if (outlet === 'Точка «Центр»') return { ...product, stockCenter: safeVal };
  if (outlet === 'Точка «Таїрова»') return { ...product, stockTairova: safeVal };
  return { ...product, stockPrivoz: safeVal };
}

/**
 * Pure inter-store stock transfer: moves quantities strictly from `fromOutlet` to `toOutlet`.
 * Never touches `stockWarehouse` and is idempotent when `transfer.stockApplied === true`.
 */
export function applyStoreTransferStock(
  products: Product[],
  transfer: StoreTransfer
): Product[] {
  if (transfer.stockApplied) return products;
  const check = validateStoreTransfer(transfer);
  if (!check.ok) return products;

  const qtyByProduct = new Map<string, number>();
  for (const item of transfer.items) {
    qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) ?? 0) + item.qty);
  }

  return products.map((product) => {
    const moveQty = qtyByProduct.get(product.id);
    if (!moveQty || moveQty <= 0) return product;
    const currentFrom = getProductStockForOutlet(product, transfer.fromOutlet);
    const actualMoved = Math.min(currentFrom, moveQty);
    const currentTo = getProductStockForOutlet(product, transfer.toOutlet);
    const afterSub = setOutletStock(product, transfer.fromOutlet, currentFrom - actualMoved);
    return setOutletStock(afterSub, transfer.toOutlet, currentTo + actualMoved);
  });
}

export function getOrderProgressForStage(stage: OrderStage): number {
  const map: Record<OrderStage, number> = {
    new: 9,
    invoice: 18,
    awaiting_payment: 27,
    picking: 36,
    shipped_outlet: 45,
    shipped_np: 55,
    shipped_courier: 64,
    ready_warehouse: 78,
    ready_pickup: 86,
    delivered: 100,
    defect: 0,
    cancelled: 0,
  };
  return map[stage] ?? 9;
}

export function getOrderStageLabel(stage: OrderStage): string {
  const map: Record<OrderStage, string> = {
    new: 'Новий',
    invoice: 'Чек передзамовлення',
    awaiting_payment: 'Очікуємо оплату',
    picking: 'Комплектація на складі',
    shipped_outlet: 'Передано на точку видачі',
    shipped_np: 'Відправлено Новою Поштою',
    shipped_courier: 'Відправлено нашим кур’єром',
    ready_warehouse: 'Готово · на складі',
    ready_pickup: 'Готово · самовивіз',
    delivered: 'Доставлено',
    defect: 'Брак',
    cancelled: 'Скасовано',
  };
  return map[stage];
}

export function calculatePosCartTotal(items: PosCartItem[]): number {
  const raw = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  return Math.round(raw * 100) / 100;
}

export function canCompleteShipment(shipment: WarehouseShipment): boolean {
  return shipment.items.length > 0 && shipment.items.every((item) => item.checked);
}

export function applyShipmentStockTransfer(
  products: Product[],
  shipment: WarehouseShipment
): { updatedProducts: Product[]; updatedShipment: WarehouseShipment } {
  if (!canCompleteShipment(shipment)) {
    throw new Error('Усі позиції у заявці мають бути відмічені перед відвантаженням.');
  }

  const updatedProducts = products.map((product) => {
    const matched = shipment.items.find((item) => item.productId === product.id);
    if (!matched) return product;

    const nextWarehouse = Math.max(0, Math.round((product.stockWarehouse - matched.qty) * 100) / 100);
    let nextCenter = product.stockCenter;
    let nextPrivoz = product.stockPrivoz;
    let nextTairova = product.stockTairova;

    if (shipment.outlet === 'Точка «Центр»') {
      nextCenter = Math.round((product.stockCenter + matched.qty) * 100) / 100;
    } else if (shipment.outlet === 'Точка «Привоз»') {
      nextPrivoz = Math.round((product.stockPrivoz + matched.qty) * 100) / 100;
    } else if (shipment.outlet === 'Точка «Таїрова»') {
      nextTairova = Math.round((product.stockTairova + matched.qty) * 100) / 100;
    }

    return {
      ...product,
      stockWarehouse: nextWarehouse,
      stockCenter: nextCenter,
      stockPrivoz: nextPrivoz,
      stockTairova: nextTairova,
    };
  });

  const updatedShipment: WarehouseShipment = {
    ...shipment,
    stage: 'shipped',
  };

  return { updatedProducts, updatedShipment };
}

export function createOrderFromLeadData(
  lead: Lead,
  existingClients: Client[],
  nextOrderNumber: number
): Order {
  const matchedClient = existingClients.find(
    (c) =>
      c.name.toLowerCase().includes(lead.clientName.toLowerCase()) ||
      lead.clientName.toLowerCase().includes(c.name.toLowerCase())
  );

  const todayIso = getTodayIso();
  return {
    id: `ord-${Date.now()}`,
    number: `№${nextOrderNumber}`,
    date: formatTodayShortUk(),
    isoDate: todayIso,
    readinessDate: formatDateUkFromIso(addDaysIso(todayIso, 3)),
    clientId: matchedClient?.id ?? 'cl-new',
    clientName: matchedClient?.name ?? lead.clientName,
    stage: 'new',
    progress: 9,
    amount: lead.estimatedAmount,
    debtAmount: lead.estimatedAmount,
    paymentStatus: 'unpaid',
    source: lead.channel,
    deliveryMethod: 'Кур’єр',
    city: matchedClient?.city ?? 'Одеса',
    address: matchedClient?.address ?? 'вул. Дерибасівська, 14',
    recipient: matchedClient?.contactName ?? lead.clientName,
    phone: lead.phone,
    tags: ['З ліда'],
    highlighted: true,
    lines: [
      {
        productId: 'prod-1',
        productName: 'Львівське світле (розлив)',
        qty: 5,
        unit: 'л',
        price: 62,
      },
    ],
    comments: [
      {
        id: `c-${Date.now()}`,
        author: lead.clientName,
        isClientRequest: true,
        text: lead.need,
        timestamp: 'Щойно',
      },
    ],
    warehouseSteps: {
      checkCount: 1,
      pickCount: 0,
      packingDone: false,
    },
  };
}

export function exportReceiptsTo1CCsv(receipts: PosReceipt[]): string {
  const header = 'Дата;Час;НомерЧеку;Точка;Товар;Кількість;Одиниця;Ціна;Сума;Оплата';
  const rows: string[] = [header];
  for (const r of receipts) {
    for (const item of r.items) {
      const lineTotal = (item.price * item.qty).toFixed(2).replace('.', ',');
      const priceStr = item.price.toFixed(2).replace('.', ',');
      const qtyStr = String(item.qty).replace('.', ',');
      rows.push(
        `${r.date};${r.time};${r.number};${r.outlet};"${item.name}";${qtyStr};${item.unit};${priceStr};${lineTotal};${r.paymentMethod}`
      );
    }
  }
  return '\uFEFF' + rows.join('\n');
}

export function resolveLoginUser(rawLogin: string): {
  displayName: string;
  initial: string;
} {
  const trimmed = rawLogin.trim();
  if (!trimmed) {
    return { displayName: 'Даніїл', initial: 'Д' };
  }

  const base = trimmed.includes('@') ? trimmed.split('@')[0] : trimmed;
  const firstToken = base
    .split(/[\s._-]+/)
    .map((part) => part.trim())
    .find((part) => part.length > 0);

  if (!firstToken) {
    return { displayName: 'Даніїл', initial: 'Д' };
  }

  const displayName =
    firstToken.charAt(0).toLocaleUpperCase('uk-UA') + firstToken.slice(1);
  const initial = displayName.charAt(0).toLocaleUpperCase('uk-UA');
  return { displayName, initial };
}

export const DEFAULT_USER_PROFILE: UserProfile = {
  ...SEED_EMPLOYEES[0],
};

export function extractDisplayAndInitial(fullName: string): {
  displayName: string;
  initial: string;
} {
  const trimmed = fullName.trim();
  if (!trimmed) {
    return { displayName: 'Даніїл', initial: 'Д' };
  }
  const firstWord = trimmed.split(/\s+/)[0] || trimmed;
  const displayName =
    firstWord.charAt(0).toLocaleUpperCase('uk-UA') + firstWord.slice(1);
  const initial = displayName.charAt(0).toLocaleUpperCase('uk-UA');
  return { displayName, initial };
}

export function buildUserProfileFromLogin(
  rawLogin: string,
  savedProfile?: UserProfile | null,
  employeesRoster: UserProfile[] = SEED_EMPLOYEES
): UserProfile {
  const base = savedProfile ? { ...DEFAULT_USER_PROFILE, ...savedProfile } : DEFAULT_USER_PROFILE;
  const trimmed = rawLogin.trim();
  if (!trimmed) {
    return base;
  }

  const lower = trimmed.toLowerCase();
  const resolved = resolveLoginUser(trimmed);
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);

  // Check employee roster first (email, telegram handle, displayName, or fullName)
  const rosterMatch = employeesRoster.find(
    (emp) =>
      emp.email.toLowerCase() === lower ||
      emp.telegram.toLowerCase() === lower ||
      emp.displayName.toLowerCase() === lower ||
      emp.fullName.toLowerCase() === lower ||
      emp.displayName.toLowerCase() === resolved.displayName.toLowerCase()
  );
  if (rosterMatch) {
    if (savedProfile && savedProfile.employeeId === rosterMatch.employeeId) {
      return { ...rosterMatch, ...savedProfile };
    }
    return { ...rosterMatch };
  }

  // If logging in with the same displayName/email as savedProfile, keep rich saved details
  if (
    savedProfile &&
    (savedProfile.email.toLowerCase() === lower ||
      savedProfile.displayName.toLowerCase() === resolved.displayName.toLowerCase())
  ) {
    return { ...DEFAULT_USER_PROFILE, ...savedProfile };
  }

  return {
    ...DEFAULT_USER_PROFILE,
    fullName: resolved.displayName,
    displayName: resolved.displayName,
    initial: resolved.initial,
    email: isEmail ? trimmed : `${resolved.displayName.toLowerCase()}@pinta.ua`,
  };
}

export interface UserProfileDraft {
  fullName: string;
  position: string;
  department: string;
  email: string;
  phone: string;
  telegram: string;
  city: string;
  birthDate: string;
  workSchedule: string;
  primaryOutlet: string;
  shiftStatus: UserProfile['shiftStatus'];
}

export function validateUserProfileDraft(
  draft: UserProfileDraft
): { valid: true; normalized: UserProfileDraft } | { valid: false; errors: Partial<Record<keyof UserProfileDraft, string>> } {
  const errors: Partial<Record<keyof UserProfileDraft, string>> = {};
  const fullName = draft.fullName.trim();
  const position = draft.position.trim();
  const email = draft.email.trim();
  const phone = draft.phone.trim();

  if (fullName.length < 2) {
    errors.fullName = 'Вкажіть ім’я та прізвище (мінімум 2 символи)';
  }
  if (position.length < 2) {
    errors.position = 'Вкажіть посаду співробітника';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Вкажіть коректну електронну пошту';
  }
  if (!phone) {
    errors.phone = 'Вкажіть контактний телефон';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    normalized: {
      ...draft,
      fullName,
      position,
      department: draft.department.trim() || DEFAULT_USER_PROFILE.department,
      email,
      phone,
      telegram: draft.telegram.trim(),
      city: draft.city.trim() || 'Одеса',
      birthDate: draft.birthDate.trim(),
      workSchedule: draft.workSchedule.trim() || DEFAULT_USER_PROFILE.workSchedule,
      primaryOutlet: draft.primaryOutlet.trim() || DEFAULT_USER_PROFILE.primaryOutlet,
    },
  };
}

export function getEmployeeClassDef(
  classId: EmployeeClassId,
  customClasses: Record<EmployeeClassId, EmployeeClassDefinition> = EMPLOYEE_CLASSES
): EmployeeClassDefinition {
  return customClasses[classId] ?? EMPLOYEE_CLASSES.owner;
}

export function canAccessScreen(
  classId: EmployeeClassId,
  screen: NavScreenId,
  customClasses: Record<EmployeeClassId, EmployeeClassDefinition> = EMPLOYEE_CLASSES
): boolean {
  if (screen === 'home') return true;
  const def = getEmployeeClassDef(classId, customClasses);
  return def.allowedScreens.includes(screen);
}

interface OutletProfileConfig {
  kasaTitle: string;
  color: string;
}

const OUTLET_STAT_CONFIG: Record<RetailOutlet, OutletProfileConfig> = {
  'Точка «Центр»': {
    kasaTitle: 'Каса №1',
    color: '#1FA4DC',
  },
  'Точка «Таїрова»': {
    kasaTitle: 'Каса №2',
    color: '#12141A',
  },
  'Точка «Привоз»': {
    kasaTitle: 'Каса №3',
    color: '#3F9B5B',
  },
};

export interface ClassStatsContext {
  orders: Order[];
  products: Product[];
  tasks: CrmTask[];
  posReceipts: PosReceipt[];
  shipments?: WarehouseShipment[];
  leads?: Lead[];
  transfers?: StoreTransfer[];
  financeOps?: FinanceOperation[];
  receipts?: WarehouseReceipt[];
  userOutlet?: RetailOutlet;
  selectedLocation?: string;
  customDateRange?: DateRangeIso | null;
  now?: Date;
}

function distributeTotalAcrossBars(
  total: number,
  bars: { label: string; value: number }[]
): number[] {
  if (bars.length === 0) return [];
  const safeTotal = Math.max(0, Math.round(total));
  if (safeTotal === 0) return bars.map(() => 0);
  const sumWeights = bars.reduce((s, b) => s + Math.max(0, b.value), 0);
  if (sumWeights <= 0) {
    return bars.map((_, i) => (i === bars.length - 1 ? safeTotal : 0));
  }
  const raw = bars.map((b) => (Math.max(0, b.value) / sumWeights) * safeTotal);
  const floored = raw.map((v) => Math.floor(v));
  let remainder = safeTotal - floored.reduce((s, v) => s + v, 0);
  const rankedIndices = raw
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac);
  for (let i = 0; i < rankedIndices.length && remainder > 0; i += 1) {
    floored[rankedIndices[i].idx] += 1;
    remainder -= 1;
  }
  return floored;
}

function buildSparklineFromValues(
  bars: { label: string }[],
  values: number[],
  formatter: (val: number) => string
): { sparkline: number[]; sparklinePoints: SparklineDataPoint[] } {
  const sparkline = values.map((v) => Number(v.toFixed(2)));
  const sparklinePoints = bars.map((b, idx) => {
    const val = sparkline[idx] ?? 0;
    return {
      label: b.label,
      value: val,
      formattedValue: formatter(val),
    };
  });
  return { sparkline, sparklinePoints };
}

function buildRetailOutletStats(
  outlet: RetailOutlet,
  period: DashboardPeriod,
  context: ClassStatsContext,
  classId: EmployeeClassId = 'cashier'
): ClassHomeStats {
  const now = context.now ?? new Date();
  const range = getResolvedDateRange(period, now, context.customDateRange);
  const bucketColumns = context.customDateRange
    ? getBucketColumnsForRange(range.fromIso, range.toIso)
    : getPeriodBucketColumns(period === 'year' ? 'quarter' : period, now);
  const cfg = OUTLET_STAT_CONFIG[outlet];

  const allInPeriodReceipts = context.posReceipts.filter((r) => {
    const iso = r.isoDate ?? parseFlexibleDateToIso(r.date, now);
    return isIsoInRange(iso, range.fromIso, range.toIso);
  });
  const outletReceipts = allInPeriodReceipts.filter((r) => r.outlet === outlet);
  const outletRevenue = Math.round(outletReceipts.reduce((s, r) => s + r.total, 0) * 100) / 100;
  const outletChecks = outletReceipts.length;
  const outletAvgCheck = outletChecks > 0 ? Math.round((outletRevenue / outletChecks) * 100) / 100 : 0;

  const outletLitres =
    Math.round(
      outletReceipts.reduce(
        (s, r) => s + r.items.filter((i) => i.unit === 'л').reduce((q, i) => q + i.qty, 0),
        0
      ) * 10
    ) / 10;

  const cashVolume = outletReceipts.reduce((s, r) => {
    if (r.paymentMethod === 'Готівка') return s + Math.abs(r.total);
    if (r.paymentMethod === 'Комбінована') return s + Math.max(0, r.splitCashAmount ?? 0);
    return s;
  }, 0);
  const cardVolume = outletReceipts.reduce((s, r) => {
    if (r.paymentMethod === 'Картка') return s + Math.abs(r.total);
    if (r.paymentMethod === 'Комбінована') {
      return s + Math.max(0, r.splitCardAmount ?? Math.max(0, Math.abs(r.total) - (r.splitCashAmount ?? 0)));
    }
    return s;
  }, 0);
  const paymentVolTotal = cashVolume + cardVolume;
  const cardPct = paymentVolTotal > 0 ? Math.round((cardVolume / paymentVolTotal) * 100) : 0;
  const cashPct = paymentVolTotal > 0 ? 100 - cardPct : 0;

  const outletOffline = outletReceipts.filter((r) => r.offlineSaved).length;
  const outletPending1C = outletReceipts.filter((r) => !r.exportedTo1C).length;
  const outletLowStock = context.products.filter(
    (p) => getProductStockForOutlet(p, outlet) <= Math.min(p.minStock, 20)
  ).length;
  const outletOpenTasks = context.tasks.filter(
    (t) => !t.completed && t.location === outlet
  ).length;
  const outletOverdueTasks = context.tasks.filter(
    (t) => !t.completed && t.isOverdue && t.location === outlet
  ).length;

  const outletBars = bucketColumns.map((col, idx) => {
    const colRev =
      range.isSingleDay
        ? idx === bucketColumns.length - 1
          ? outletRevenue
          : 0
        : outletReceipts
            .filter((r) => isIsoInRange(r.isoDate ?? parseFlexibleDateToIso(r.date, now), col.fromIso, col.toIso))
            .reduce((s, r) => s + r.total, 0);
    return {
      label: col.label,
      value: Math.round(colRev * 100) / 100,
      isCurrent: idx === bucketColumns.length - 1,
    };
  });

  const outletRevSeries = buildSparklineFromValues(
    outletBars,
    outletBars.map((b) => b.value),
    (v) => formatCurrencyUk(v)
  );
  const outletCheckCounts = bucketColumns.map((col, idx) => {
    if (period === 'today') return idx === bucketColumns.length - 1 ? outletChecks : 0;
    return outletReceipts.filter((r) =>
      isIsoInRange(r.isoDate ?? parseFlexibleDateToIso(r.date, now), col.fromIso, col.toIso)
    ).length;
  });
  const outletChecksSeries = buildSparklineFromValues(
    outletBars,
    outletCheckCounts,
    (v) => `${formatNumberUk(v)} чек.`
  );

  const networkTotal = allInPeriodReceipts.reduce((s, r) => s + r.total, 0);
  const outletNetworkPct = networkTotal > 0 ? Math.round((outletRevenue / networkTotal) * 100) : 0;

  return {
    classId,
    activeLocation: outlet,
    sectionTitle: `Каса POS · ${outlet}`,
    sectionSubtitle: `${cfg.kasaTitle} · продажі, чеки та задачі саме цієї локації`,
    periodLabel: range.label,
    chartTitle: `Виторг локації: ${outlet}`,
    chartTargetScreen: classId === 'cashier' ? 'pos' : 'finance',
    chartSummary: [
      { label: 'виторг точки', valueText: formatCurrencyUk(outletRevenue) },
      { label: 'пробито чеків', valueText: formatNumberUk(outletChecks) },
      { label: 'середній чек', valueText: formatCurrencyUk(outletAvgCheck) },
    ],
    chartBars: outletBars,
    kpis: [
      {
        id: 'pos_rev',
        label: `Виторг (${outlet.replace('Точка ', '')})`,
        valueText: formatCurrencyUk(outletRevenue),
        deltaText: `${outletChecks} чеків у періоді`,
        subText: outletRevenue > 0 ? 'реальний виторг з бази та каси' : 'ще немає продажів на точці',
        isHero: true,
        ...outletRevSeries,
      },
      {
        id: 'pos_avg',
        label: 'Середній чек точки',
        valueText: formatCurrencyUk(outletAvgCheck),
        deltaText: outletChecks > 0 ? `${outletChecks} чек.` : '0 чеків',
        subText: `${cfg.kasaTitle} · пиво + снеки`,
      },
      {
        id: 'pos_receipts',
        label: 'Чеки локації',
        valueText: formatNumberUk(outletChecks),
        deltaText: outletChecks > 0 ? 'підтверджено' : 'очікує продажів',
        subText: `вивантажено в 1С: ${outletChecks - outletPending1C}`,
        ...outletChecksSeries,
      },
      {
        id: 'pay_split',
        label: 'Картка / Готівка',
        valueText: `${cardPct}% / ${cashPct}%`,
        deltaText: `${outletReceipts.length} чеків у журналі`,
        subText: `оплата по ${outlet.replace('Точка ', '')}`,
      },
      {
        id: 'offline_q',
        label: 'Офлайн-чеків локації',
        valueText: `${outletOffline} чек.`,
        subText: `${outletPending1C} очікують вивантаження в 1С`,
        tone: outletPending1C > 0 ? 'warning' : 'success',
      },
      {
        id: 'litres_sold',
        label: 'Налито на точці',
        valueText: formatQtyUk(outletLitres, 'л'),
        subText: outletLitres > 0 ? 'за проведеними чеками' : 'продажів розливу ще не було',
      },
      {
        id: 'outlet_low',
        label: 'Закінчується на точці',
        valueText: `${outletLowStock} поз.`,
        subText: `нижче мінімуму на ${outlet.replace('Точка ', '')}`,
        tone: outletLowStock > 0 ? 'warning' : 'success',
      },
      {
        id: 'outlet_tasks',
        label: 'Задачі локації',
        valueText: `${outletOpenTasks} відкр.`,
        subText:
          outletOverdueTasks > 0
            ? `${outletOverdueTasks} прострочена`
            : 'усі в графіку',
        tone: outletOverdueTasks > 0 ? 'warning' : 'success',
      },
    ],
    panelTitle: 'Частка локацій мережі',
    panelSubtitle: `активна: ${outlet}`,
    panelTargetScreen: classId === 'cashier' ? 'pos' : 'finance',
    panelSummaryText: `${formatCurrencyUk(outletRevenue)} — ${outletNetworkPct}% роздробу мережі`,
    breakdown: RETAIL_OUTLETS.map((ro) => {
      const roCfg = OUTLET_STAT_CONFIG[ro];
      const roRev = allInPeriodReceipts
        .filter((r) => r.outlet === ro)
        .reduce((s, r) => s + r.total, 0);
      const roPct = networkTotal > 0 ? Math.round((roRev / networkTotal) * 100) : 0;
      return {
        label: `${ro} (${roCfg.kasaTitle})${ro === outlet ? ' · ваша' : ''}`,
        subLabel: `${roPct}% роздрібного потоку`,
        amountText: formatCurrencyUk(roRev),
        pct: roPct,
        color: roCfg.color,
      };
    }),
  };
}

export function getClassHomeStats(
  classId: EmployeeClassId,
  period: DashboardPeriod,
  context: ClassStatsContext
): ClassHomeStats {
  const m = getDashboardMetricsForPeriod(period, {
    orders: context.orders,
    posReceipts: context.posReceipts,
    leads: context.leads,
    transfers: context.transfers,
    financeOps: context.financeOps,
    products: context.products,
    customDateRange: context.customDateRange,
    now: context.now,
  });

  const liveActiveOrders = context.orders.filter(
    (o) => o.stage !== 'delivered' && o.stage !== 'cancelled' && o.stage !== 'defect'
  );
  const liveDebtOrders = context.orders.filter((o) => o.debtAmount > 0 && o.stage !== 'cancelled');
  const liveReceivables = liveDebtOrders.reduce((s, o) => s + o.debtAmount, 0);

  const liveLowStock = context.products.filter(
    (p) => p.stockCenter <= p.minStock || p.stockWarehouse <= p.minStock || p.stockTairova <= 1
  );
  const totalWarehouseLitres = context.products
    .filter((p) => p.unit === 'л')
    .reduce((s, p) => s + p.stockWarehouse, 0);
  const totalWarehouseKg =
    Math.round(
      context.products
        .filter((p) => p.unit === 'кг' || p.unit === '50 г')
        .reduce((s, p) => s + (p.unit === '50 г' ? p.stockWarehouse * 0.05 : p.stockWarehouse), 0) * 10
    ) / 10;
  const totalBottledUnits = context.products
    .filter((p) => p.unit === 'шт')
    .reduce((s, p) => s + p.stockWarehouse, 0);

  const pending1CReceipts = context.posReceipts.filter((r) => !r.exportedTo1C).length;

  if (classId === 'owner' || classId === 'manager') {
    const selectedLoc = context.selectedLocation;
    if (selectedLoc && (RETAIL_OUTLETS as string[]).includes(selectedLoc)) {
      return buildRetailOutletStats(selectedLoc as RetailOutlet, period, context, classId);
    }

    if (selectedLoc === 'Головний склад') {
      const warehouseBase = getClassHomeStats('warehouse_keeper', period, context);
      return {
        ...warehouseBase,
        classId,
        activeLocation: 'Головний склад',
        sectionTitle: classId === 'manager' ? 'Операції · Головний склад' : 'Бізнес · Головний склад',
        sectionSubtitle: 'залишки по зонах, відвантаження кег та задачі складу',
      };
    }

    const ownerRevSeries = buildSparklineFromValues(
      m.weeklyBars,
      m.weeklyBars.map((b) => b.value),
      (v) => formatCurrencyUk(v)
    );
    const ownerOrderCounts = distributeTotalAcrossBars(m.ordersCount, m.weeklyBars);
    const ownerOrdersSeries = buildSparklineFromValues(
      m.weeklyBars,
      ownerOrderCounts,
      (v) => `${formatNumberUk(v)} опер.`
    );

    const activeTotalAmount = liveActiveOrders.reduce((s, o) => s + o.amount, 0);
    const newOrders = liveActiveOrders.filter((o) => o.stage === 'new');
    const invoiceOrders = liveActiveOrders.filter(
      (o) => o.stage === 'invoice' || o.stage === 'awaiting_payment'
    );
    const inWorkOrders = liveActiveOrders.filter(
      (o) =>
        o.stage !== 'new' &&
        o.stage !== 'invoice' &&
        o.stage !== 'awaiting_payment'
    );
    const sumAmt = (arr: Order[]) => arr.reduce((s, o) => s + o.amount, 0);
    const pctAmt = (amt: number) => (activeTotalAmount > 0 ? Math.round((amt / activeTotalAmount) * 100) : 0);

    const isManager = classId === 'manager';

    return {
      classId,
      activeLocation: 'Усі локації',
      sectionTitle: isManager ? 'Операційне управління' : 'Бізнес',
      sectionSubtitle: isManager
        ? 'замовлення, переміщення точок, операційний P&L · без дивідендів власника'
        : 'замовлення, гроші, податковий контур ФОП · усі локації',
      periodLabel: m.periodLabel,
      chartTitle: 'Виручка по періодах',
      chartTargetScreen: 'finance',
      chartSummary: [
        { label: 'за період', valueText: formatCurrencyUk(m.revenue) },
        { label: 'у середньому за інтервал', valueText: formatCurrencyUk(m.avgWeeklyRevenue) },
        { label: m.bestWeekLabel, valueText: formatCurrencyUk(m.bestWeekAmount) },
      ],
      chartBars: m.weeklyBars,
      kpis: [
        {
          id: 'revenue',
          label: 'Виручка мережі',
          valueText: formatCurrencyUk(m.revenue),
          deltaText: m.revenueDelta,
          subText: `${m.ordersCount} операцій періоду`,
          isHero: true,
          ...ownerRevSeries,
        },
        {
          id: 'profit',
          label: isManager ? 'Операційний P&L' : 'Чистий прибуток',
          valueText: formatCurrencyUk(m.netProfit),
          deltaText: m.profitDelta,
          subText: isManager ? 'без дивідендів власника' : m.marginText,
        },
        {
          id: 'orders',
          label: 'Продажі / Чеки',
          valueText: String(m.ordersCount),
          deltaText: m.ordersDelta,
          subText: `за період`,
          ...ownerOrdersSeries,
        },
        {
          id: 'avg_check',
          label: 'Середній чек',
          valueText: formatCurrencyUk(m.avgCheck),
          deltaText: m.avgCheckDelta,
          subText: m.ordersCount > 0 ? 'на 1 оплачений документ' : 'немає проведених документів',
        },
        {
          id: 'payments',
          label: 'Отримано оплат',
          valueText: formatCurrencyUk(m.paymentsReceived),
          deltaText: m.paymentsDelta,
          subText: 'гроші, що надійшли цього періоду',
        },
        {
          id: 'receivables',
          label: 'Післяплата',
          valueText: formatCurrencyUk(liveReceivables),
          subText: `${liveDebtOrders.length} замовлень при отриманні`,
          tone: liveReceivables > 0 ? 'warning' : 'success',
        },
        {
          id: 'clients',
          label: 'Клієнти',
          valueText: `${m.newClients} актив. / ${m.returningClients} повт.`,
          deltaText: m.clientsDelta,
          subText: `усього ${m.totalActiveClients} клієнтів із замовленнями`,
        },
        {
          id: 'transfers',
          label: 'Переміщення точок',
          valueText: `${(context.transfers ?? []).filter((t) => t.stage !== 'received').length} актив.`,
          deltaText: `${(context.transfers ?? []).filter((t) => t.stage === 'received').length} прийнято`,
          subText: 'між магазинами без складу',
        },
      ],
      panelTitle: 'Воронка',
      panelSubtitle: 'відкриті зараз',
      panelTargetScreen: 'orders',
      panelSummaryText: `${liveActiveOrders.length} замовлень на ${formatCurrencyUk(activeTotalAmount)}`,
      breakdown: [
        {
          label: 'Нові',
          subLabel: `${newOrders.length} замовлень`,
          amountText: formatCurrencyUk(sumAmt(newOrders)),
          pct: pctAmt(sumAmt(newOrders)),
          color: '#1FA4DC',
        },
        {
          label: 'Чек / оплата',
          subLabel: `${invoiceOrders.length} замовлень`,
          amountText: formatCurrencyUk(sumAmt(invoiceOrders)),
          pct: pctAmt(sumAmt(invoiceOrders)),
          color: '#D93829',
        },
        {
          label: 'У роботі',
          subLabel: `${inWorkOrders.length} замовлень`,
          amountText: formatCurrencyUk(sumAmt(inWorkOrders)),
          pct: pctAmt(sumAmt(inWorkOrders)),
          color: '#E5A924',
        },
      ],
    };
  }

  if (classId === 'warehouse_keeper') {
    const shipments = context.shipments ?? [];
    const shippedShipments = shipments.filter((s) => s.stage === 'shipped' || s.stage === 'accepted');
    const shippedLitres = shippedShipments.reduce(
      (sum, sh) =>
        sum + sh.items.filter((i) => i.unit === 'л').reduce((q, i) => q + i.qty, 0),
      0
    );
    const shippedKegs = Math.round(shippedLitres / 30);
    const snacksKg =
      Math.round(
        shippedShipments.reduce(
          (sum, sh) =>
            sum +
            sh.items
              .filter((i) => i.unit === 'кг' || i.unit === '50 г')
              .reduce((q, i) => q + (i.unit === '50 г' ? i.qty * 0.05 : i.qty), 0),
          0
        ) * 10
      ) / 10;
    const pendingShipments = shipments.filter((s) => s.stage === 'new' || s.stage === 'picking').length;
    const receiptsCount = (context.receipts ?? []).length;

    const whBars = m.weeklyBars.map((b, idx) => ({
      ...b,
      value: idx === m.weeklyBars.length - 1 ? shippedLitres : 0,
    }));
    const whLitresSeries = buildSparklineFromValues(
      whBars,
      whBars.map((b) => b.value),
      (v) => formatQtyUk(v, 'л')
    );
    const totalShipments = shipments.length;
    const onTimePct = totalShipments > 0 ? Math.round((shippedShipments.length / totalShipments) * 100) : 0;

    return {
      classId: 'warehouse_keeper',
      activeLocation: 'Головний склад',
      sectionTitle: 'Склад і логістика',
      sectionSubtitle: 'кеги 30 л, залишки по зонах та комплектація рейсів',
      periodLabel: m.periodLabel,
      chartTitle: 'Відвантажено кег (у літрах)',
      chartTargetScreen: 'warehouse',
      chartSummary: [
        { label: 'відвантажено пива', valueText: formatQtyUk(shippedLitres, 'л') },
        { label: 'кег по 30 л', valueText: `${shippedKegs} шт` },
        { label: 'заявок на збірці', valueText: `${pendingShipments}` },
      ],
      chartBars: whBars,
      kpis: [
        {
          id: 'shipped_l',
          label: 'Відвантажено розливу',
          valueText: formatQtyUk(shippedLitres, 'л'),
          deltaText: `${shippedShipments.length} рейсів`,
          subText: `${shippedKegs} кег по 30 л скомплектовано`,
          isHero: true,
          ...whLitresSeries,
        },
        {
          id: 'warehouse_stock',
          label: 'Залишок розливу зараз',
          valueText: formatQtyUk(totalWarehouseLitres, 'л'),
          deltaText: 'Холодна зона A',
          subText: `${Math.round(totalWarehouseLitres / 30)} повних кег у камері`,
          tone: 'accent',
        },
        {
          id: 'on_time',
          label: 'Виконано рейсів',
          valueText: `${onTimePct}%`,
          deltaText: `${shippedShipments.length} з ${totalShipments}`,
          subText: 'доставка на власні роздрібні точки',
        },
        {
          id: 'low_stock',
          label: 'Критичні позиції',
          valueText: `${liveLowStock.length} поз.`,
          subText: 'нижче мінімуму на складі / точках',
          tone: liveLowStock.length > 0 ? 'warning' : 'success',
        },
        {
          id: 'snacks_stock',
          label: 'Снеки на складі',
          valueText: formatQtyUk(totalWarehouseKg, 'кг'),
          subText: `відвантажено ${formatQtyUk(snacksKg, 'кг')} за період`,
        },
        {
          id: 'picking_queue',
          label: 'Черга комплектації',
          valueText: `${pendingShipments}`,
          subText: pendingShipments > 0 ? 'активні заявки на збірці' : 'черга порожня',
        },
        {
          id: 'pick_speed',
          label: 'Пляшкове на складі',
          valueText: `${totalBottledUnits} шт`,
          deltaText: 'Стелаж B',
          subText: 'актуальний складський залишок',
          tone: 'success',
        },
        {
          id: 'suppliers_in',
          label: 'Прихід від заводів',
          valueText: `${receiptsCount} накл.`,
          subText: 'проведених накладних на склад',
        },
      ],
      panelTitle: 'Завантаження зон зберігання',
      panelSubtitle: 'актуальні залишки',
      panelTargetScreen: 'warehouse',
      panelSummaryText: `${formatQtyUk(totalWarehouseLitres, 'л')} пива · ${formatQtyUk(
        totalWarehouseKg,
        'кг'
      )} снеків`,
      breakdown: [
        {
          label: 'Холодна зона A (Кеги 30 л)',
          subLabel: 'температура +4°C · норма',
          amountText: formatQtyUk(totalWarehouseLitres, 'л'),
          pct: totalWarehouseLitres > 0 ? 75 : 0,
          color: '#1FA4DC',
        },
        {
          label: 'Стелаж B (Пляшкове)',
          subLabel: 'у ящиках на головному складі',
          amountText: `${totalBottledUnits} шт`,
          pct: totalBottledUnits > 0 ? 60 : 0,
          color: '#004B9B',
        },
        {
          label: 'Стелаж C/D (Риба та снеки)',
          subLabel: 'вагові позиції 50 г / кг',
          amountText: formatQtyUk(totalWarehouseKg, 'кг'),
          pct: totalWarehouseKg > 0 ? 45 : 0,
          color: '#E5A924',
        },
      ],
    };
  }

  if (classId === 'cashier') {
    const outlet: RetailOutlet = context.userOutlet ?? 'Точка «Центр»';
    return buildRetailOutletStats(outlet, period, context, 'cashier');
  }

  // accountant
  const taxAmount = Math.round(m.revenue * 0.06 * 100) / 100;
  const costOfGoods = Math.round((m.revenue - m.netProfit) * 100) / 100;
  const exportedCount = context.posReceipts.filter((r) => r.exportedTo1C).length;
  const exportPct =
    context.posReceipts.length > 0
      ? Math.round((exportedCount / context.posReceipts.length) * 100)
      : 0;
  const marginPct = m.revenue > 0 ? Math.round((m.netProfit / m.revenue) * 1000) / 10 : 0;
  const cogsPct = m.revenue > 0 ? Math.round((costOfGoods / m.revenue) * 1000) / 10 : 0;
  const declinedCount = (context.financeOps ?? []).filter(
    (op) => op.terminalStatus === 'DECLINED'
  ).length;
  const totalDocs = context.orders.length + context.posReceipts.length + (context.financeOps?.length ?? 0);

  const accPayValues = distributeTotalAcrossBars(m.paymentsReceived, m.weeklyBars);
  const accPaySeries = buildSparklineFromValues(
    m.weeklyBars,
    accPayValues,
    (v) => formatCurrencyUk(v)
  );
  const accTaxValues = distributeTotalAcrossBars(taxAmount, m.weeklyBars);
  const accTaxSeries = buildSparklineFromValues(
    m.weeklyBars,
    accTaxValues,
    (v) => formatCurrencyUk(v)
  );

  return {
    classId: 'accountant',
    activeLocation: 'Офіс · Усі точки',
    sectionTitle: 'Бухгалтерія ФОП 3-ї групи (2026)',
    sectionSubtitle: 'Z-звіти ПРРО, 5% ЄП + 1% ВЗ + 5% акциз, 2 МЗП та Реєстр № 496',
    periodLabel: m.periodLabel,
    chartTitle: 'Грошові надходження по періодах',
    chartTargetScreen: 'finance',
    chartSummary: [
      { label: 'надійшло на рахунок', valueText: formatCurrencyUk(m.paymentsReceived) },
      { label: 'післяплата зараз', valueText: formatCurrencyUk(liveReceivables) },
      { label: 'ЄП 5% + ВЗ 1%', valueText: formatCurrencyUk(taxAmount) },
    ],
    chartBars: m.weeklyBars,
    kpis: [
      {
        id: 'acc_payments',
        label: 'Оплати на рахунок і касу',
        valueText: formatCurrencyUk(m.paymentsReceived),
        deltaText: m.paymentsDelta,
        subText: 'касовий метод (100% брутто без вирахування еквайрингу)',
        isHero: true,
        ...accPaySeries,
      },
      {
        id: 'acc_debt',
        label: 'Оплата при отриманні',
        valueText: formatCurrencyUk(liveReceivables),
        subText: `${liveDebtOrders.length} замовлень очікують звірки`,
        tone: liveReceivables > 0 ? 'warning' : 'success',
      },
      {
        id: 'acc_tax',
        label: 'ЄП 5% + ВЗ 1% (без акцизу)',
        valueText: formatCurrencyUk(taxAmount),
        deltaText: 'від брутто-бази',
        subText: `база ${formatCurrencyUk(m.revenue)} (+ 5% акциз на пиво у Фінансах)`,
        ...accTaxSeries,
      },
      {
        id: 'acc_margin',
        label: 'Рентабельність (маржа)',
        valueText: `${marginPct.toFixed(1).replace('.', ',')}%`,
        deltaText: m.revenue > 0 ? 'за фактом продажів' : '0 операцій',
        subText: `прибуток ${formatCurrencyUk(m.netProfit)}`,
        tone: m.revenue > 0 ? 'success' : 'default',
      },
      {
        id: 'acc_1c',
        label: 'Вивантажено в 1С',
        valueText: `${exportPct}%`,
        subText: `${pending1CReceipts} чеків очікують експорту CSV`,
      },
      {
        id: 'acc_cogs',
        label: 'Витрати і собівартість',
        valueText: formatCurrencyUk(costOfGoods),
        subText: `${cogsPct.toFixed(1).replace('.', ',')}% від обороту`,
      },
      {
        id: 'acc_docs',
        label: 'Первинні документи',
        valueText: `${totalDocs} док.`,
        subText: 'чеки, замовлення та фіноперації',
      },
      {
        id: 'acc_errors',
        label: 'Відмови терміналу',
        valueText: `${declinedCount} подій`,
        subText: declinedCount > 0 ? 'перевірте транзакції карток' : 'відмов терміналу немає',
        tone: declinedCount > 0 ? 'warning' : 'success',
      },
    ],
    panelTitle: 'Розподіл фінансового потоку',
    panelSubtitle: 'куди пішли кошти періоду',
    panelTargetScreen: 'finance',
    panelSummaryText: `Обіг ${formatCurrencyUk(m.revenue)} · чистий залишок ${marginPct.toFixed(1).replace('.', ',')}%`,
    breakdown: [
      {
        label: 'Закупівля пива та снеків',
        subLabel: `${cogsPct.toFixed(1).replace('.', ',')}% від виручки`,
        amountText: formatCurrencyUk(costOfGoods),
        pct: Math.min(100, Math.round(cogsPct)),
        color: '#E5A924',
      },
      {
        label: 'Чистий прибуток компанії',
        subLabel: `${marginPct.toFixed(1).replace('.', ',')}% маржа після витрат`,
        amountText: formatCurrencyUk(m.netProfit),
        pct: Math.max(0, Math.min(100, Math.round(marginPct))),
        color: '#1FA4DC',
      },
      {
        label: 'Податок ФОП 6%',
        subLabel: 'єдиний податок від обороту',
        amountText: formatCurrencyUk(taxAmount),
        pct: m.revenue > 0 ? 6 : 0,
        color: '#D93829',
      },
    ],
  };
}

export interface FinanceAnalyticsReport {
  fromIso: string;
  toIso: string;
  daysCount: number;
  revenue: number;
  profit: number;
  marginPct: number;
  totalExpenses: number;
  cogs: number;
  taxAmount: number;
  otherExpenses: number;
  ordersCount: number;
  receiptsCount: number;
  avgCheck: number;
  paidAmount: number;
  paidPct: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
  receivables: number;
  debtOrdersCount: number;
  creditorsAmount: number;
  cashInRegisters: number;
  cardTotal: number;
  unexported1CCount: number;
  declinedCount: number;
  newClientsCount: number;
  returningClientsCount: number;
  newClientsRevenue: number;
  returningClientsRevenue: number;
  leadsTotal: number;
  leadsWon: number;
  leadsConversionPct: number;
  transfersTotal: number;
  transfersReceived: number;
  transfersCompletionPct: number;
  dailySeries: Array<{ day: string; revenue: number; profit: number; prevMonth: number }>;
  categoriesBreakdown: Array<{ name: string; amount: number; pct: number }>;
  channelsBreakdown: Array<{ name: string; amount: number; pct: number }>;
  conclusions: string[];
}

export function computeFinanceAnalytics(input: {
  orders: Order[];
  posReceipts: PosReceipt[];
  operations: FinanceOperation[];
  leads?: Lead[];
  transfers?: StoreTransfer[];
  products?: Product[];
  fromIso: string;
  toIso: string;
  now?: Date;
}): FinanceAnalyticsReport {
  const now = input.now ?? new Date();
  const products = input.products ?? [];

  const ordersInRange = input.orders.filter((o) => {
    if (o.stage === 'cancelled' || o.stage === 'defect') return false;
    const iso = o.isoDate ?? parseFlexibleDateToIso(o.date, now);
    return isIsoInRange(iso, input.fromIso, input.toIso);
  });

  const receiptsInRange = input.posReceipts.filter((r) => {
    const iso = r.isoDate ?? parseFlexibleDateToIso(r.date, now);
    return isIsoInRange(iso, input.fromIso, input.toIso);
  });

  const opsInRange = input.operations.filter((op) => {
    const iso = op.isoDate ?? parseFlexibleDateToIso(op.date, now);
    return isIsoInRange(iso, input.fromIso, input.toIso);
  });

  const leadsInRange = (input.leads ?? []).filter((l) => {
    const iso = l.isoDate ?? parseFlexibleDateToIso(l.date, now);
    return isIsoInRange(iso, input.fromIso, input.toIso);
  });

  const transfersInRange = (input.transfers ?? []).filter((tr) => {
    const iso = tr.isoDate ?? parseFlexibleDateToIso(tr.date, now);
    return isIsoInRange(iso, input.fromIso, input.toIso);
  });

  const revenueFromOrders = ordersInRange.reduce((s, o) => s + o.amount, 0);
  const revenueFromReceipts = receiptsInRange.reduce((s, r) => s + r.total, 0);
  const revenue = Math.round((revenueFromOrders + revenueFromReceipts) * 100) / 100;

  const cogs =
    Math.round(
      (ordersInRange.reduce((s, o) => s + estimateOrderCogs(o, products), 0) +
        receiptsInRange.reduce((s, r) => s + estimateReceiptCogs(r, products), 0)) *
        100
    ) / 100;

  const taxAmount = Math.round(revenue * 0.06 * 100) / 100;
  const otherExpenses =
    Math.round(
      opsInRange
        .filter((op) => (op.type === 'Витрата' || op.amount < 0) && op.terminalStatus !== 'DECLINED')
        .reduce((s, op) => s + Math.abs(op.amount), 0) * 100
    ) / 100;
  const totalExpenses = Math.round((cogs + taxAmount + otherExpenses) * 100) / 100;
  const profit = Math.round((revenue - totalExpenses) * 100) / 100;
  const marginPct = revenue > 0 ? Math.round((profit / revenue) * 1000) / 10 : 0;

  const docsCount = ordersInRange.length + receiptsInRange.length;
  const avgCheck = docsCount > 0 ? Math.round((revenue / docsCount) * 100) / 100 : 0;

  const paidOrders = ordersInRange.filter((o) => o.paymentStatus === 'paid');
  const debtOrders = ordersInRange.filter((o) => o.paymentStatus === 'debt' || o.debtAmount > 0);
  const unpaidOrders = ordersInRange.filter((o) => o.paymentStatus === 'unpaid' && o.debtAmount === 0);

  const paidAmount =
    Math.round(
      (paidOrders.reduce((s, o) => s + o.amount, 0) + revenueFromReceipts) * 100
    ) / 100;
  const receivables = Math.round(debtOrders.reduce((s, o) => s + o.debtAmount, 0) * 100) / 100;
  const paidPct = revenue > 0 ? Math.round((paidAmount / revenue) * 1000) / 10 : 0;

  const cashInRegisters =
    Math.round(
      receiptsInRange.reduce((s, r) => {
        if (r.paymentMethod === 'Готівка') return s + r.total;
        if (r.paymentMethod === 'Комбінована') {
          const sign = r.total < 0 ? -1 : 1;
          return s + sign * Math.max(0, r.splitCashAmount ?? 0);
        }
        return s;
      }, 0) * 100
    ) / 100;
  const cardTotal =
    Math.round(
      receiptsInRange.reduce((s, r) => {
        if (r.paymentMethod === 'Картка') return s + r.total;
        if (r.paymentMethod === 'Комбінована') {
          const sign = r.total < 0 ? -1 : 1;
          const cashPart = Math.max(0, r.splitCashAmount ?? 0);
          return s + sign * Math.max(0, r.splitCardAmount ?? Math.max(0, Math.abs(r.total) - cashPart));
        }
        return s;
      }, 0) * 100
    ) / 100;

  const unexported1CCount = receiptsInRange.filter((r) => !r.exportedTo1C).length;
  const declinedCount = opsInRange.filter((op) => op.terminalStatus === 'DECLINED').length;

  const clientTotals = new Map<string, { count: number; total: number }>();
  for (const ord of ordersInRange) {
    const prev = clientTotals.get(ord.clientId) ?? { count: 0, total: 0 };
    clientTotals.set(ord.clientId, { count: prev.count + 1, total: prev.total + ord.amount });
  }
  let newClientsCount = 0;
  let returningClientsCount = 0;
  let newClientsRevenue = 0;
  let returningClientsRevenue = 0;
  for (const val of clientTotals.values()) {
    if (val.count === 1) {
      newClientsCount += 1;
      newClientsRevenue += val.total;
    } else {
      returningClientsCount += 1;
      returningClientsRevenue += val.total;
    }
  }

  // Daily series spanning [fromIso .. toIso] (max 14 last points if wider range)
  const dayList: string[] = [];
  let cursor = input.fromIso;
  let guard = 0;
  while (cursor <= input.toIso && guard < 366) {
    dayList.push(cursor);
    cursor = addDaysIso(cursor, 1);
    guard += 1;
  }
  const visibleDays = dayList.length > 14 ? dayList.slice(-14) : dayList;
  const dailySeries = visibleDays.map((dayIso) => {
    const dayOrdRev = ordersInRange
      .filter((o) => (o.isoDate ?? parseFlexibleDateToIso(o.date, now)) === dayIso)
      .reduce((s, o) => s + o.amount, 0);
    const dayRecRev = receiptsInRange
      .filter((r) => (r.isoDate ?? parseFlexibleDateToIso(r.date, now)) === dayIso)
      .reduce((s, r) => s + r.total, 0);
    const dayRev = Math.round((dayOrdRev + dayRecRev) * 100) / 100;
    const dayCogs =
      ordersInRange
        .filter((o) => (o.isoDate ?? parseFlexibleDateToIso(o.date, now)) === dayIso)
        .reduce((s, o) => s + estimateOrderCogs(o, products), 0) +
      receiptsInRange
        .filter((r) => (r.isoDate ?? parseFlexibleDateToIso(r.date, now)) === dayIso)
        .reduce((s, r) => s + estimateReceiptCogs(r, products), 0);
    const dayProfit = Math.round((dayRev - dayCogs - dayRev * 0.06) * 100) / 100;
    return {
      day: formatShortUkFromIso(dayIso),
      revenue: dayRev,
      profit: Math.max(0, dayProfit),
      prevMonth: 0,
    };
  });

  // Categories breakdown
  const catBuckets = { draft: 0, bottled: 0, snacks: 0 };
  for (const r of receiptsInRange) {
    for (const item of r.items) {
      const lineTotal = item.price * item.qty;
      if (item.unit === 'л') catBuckets.draft += lineTotal;
      else if (item.unit === 'шт') catBuckets.bottled += lineTotal;
      else catBuckets.snacks += lineTotal;
    }
  }
  for (const o of ordersInRange) {
    for (const line of o.lines) {
      const lineTotal = line.price * line.qty;
      if (line.unit === 'л') catBuckets.draft += lineTotal;
      else if (line.unit === 'шт') catBuckets.bottled += lineTotal;
      else catBuckets.snacks += lineTotal;
    }
  }
  const catSum = catBuckets.draft + catBuckets.bottled + catBuckets.snacks;
  const categoriesBreakdown = [
    {
      name: 'Пиво розливне',
      amount: Math.round(catBuckets.draft * 100) / 100,
      pct: catSum > 0 ? Math.round((catBuckets.draft / catSum) * 1000) / 10 : 0,
    },
    {
      name: 'Пляшкове',
      amount: Math.round(catBuckets.bottled * 100) / 100,
      pct: catSum > 0 ? Math.round((catBuckets.bottled / catSum) * 1000) / 10 : 0,
    },
    {
      name: 'Снеки',
      amount: Math.round(catBuckets.snacks * 100) / 100,
      pct: catSum > 0 ? Math.round((catBuckets.snacks / catSum) * 1000) / 10 : 0,
    },
  ];

  // Channels breakdown
  const channelMap = new Map<string, number>();
  for (const r of receiptsInRange) {
    const label = r.source === 'simsales' ? 'Симулятор /simsales' : `Каса (${r.outlet})`;
    channelMap.set(label, (channelMap.get(label) ?? 0) + r.total);
  }
  for (const o of ordersInRange) {
    channelMap.set(o.source, (channelMap.get(o.source) ?? 0) + o.amount);
  }
  const channelsBreakdown = Array.from(channelMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name, amount]) => ({
      name,
      amount: Math.round(amount * 100) / 100,
      pct: revenue > 0 ? Math.round((amount / revenue) * 1000) / 10 : 0,
    }));

  const leadsTotal = leadsInRange.length;
  const leadsWon = leadsInRange.filter((l) => l.stage === 'won').length;
  const leadsConversionPct = leadsTotal > 0 ? Math.round((leadsWon / leadsTotal) * 100) : 0;

  const transfersTotal = transfersInRange.length;
  const transfersReceived = transfersInRange.filter((t) => t.stage === 'received').length;
  const transfersCompletionPct =
    transfersTotal > 0 ? Math.round((transfersReceived / transfersTotal) * 100) : 0;

  const conclusions: string[] =
    docsCount === 0 && opsInRange.length === 0
      ? [
          `За період ${formatDateUkFromIso(input.fromIso)} – ${formatDateUkFromIso(input.toIso)} проведених чеків та замовлень ще немає (0 грн).`,
          'Створіть перший продаж у розділі «Каса» або запустіть симуляцію зміни на /simsales — дані автоматично запишуться у PostgreSQL.',
          `Відхилених спроб терміналу: ${declinedCount}. Невивантажених чеків у 1С: ${unexported1CCount}.`,
        ]
      : [
          `Виручка за обраний період: ${formatCurrencyUk(revenue, 2)} (${receiptsInRange.length} чеків, ${ordersInRange.length} замовлень).`,
          `Розрахунковий прибуток: ${formatCurrencyUk(profit, 2)} (маржа ${marginPct.toFixed(1).replace('.', ',')}%).`,
          `Готівка в касах: ${formatCurrencyUk(cashInRegisters, 2)} · Оплати карткою: ${formatCurrencyUk(cardTotal, 2)}.`,
          `Єдиний податок (6%): ${formatCurrencyUk(taxAmount, 2)} · Післяплата: ${formatCurrencyUk(receivables, 2)}.`,
          `Невивантажено в 1С: ${unexported1CCount} чеків · Відмов терміналу: ${declinedCount}.`,
        ];

  return {
    fromIso: input.fromIso,
    toIso: input.toIso,
    daysCount: dayList.length,
    revenue,
    profit,
    marginPct,
    totalExpenses,
    cogs,
    taxAmount,
    otherExpenses,
    ordersCount: docsCount,
    receiptsCount: receiptsInRange.length,
    avgCheck,
    paidAmount,
    paidPct,
    paidCount: paidOrders.length + receiptsInRange.length,
    partialCount: 0,
    unpaidCount: unpaidOrders.length + debtOrders.length,
    receivables,
    debtOrdersCount: debtOrders.length,
    creditorsAmount: otherExpenses,
    cashInRegisters,
    cardTotal,
    unexported1CCount,
    declinedCount,
    newClientsCount,
    returningClientsCount,
    newClientsRevenue: Math.round(newClientsRevenue * 100) / 100,
    returningClientsRevenue: Math.round(returningClientsRevenue * 100) / 100,
    leadsTotal,
    leadsWon,
    leadsConversionPct,
    transfersTotal,
    transfersReceived,
    transfersCompletionPct,
    dailySeries,
    categoriesBreakdown,
    channelsBreakdown,
    conclusions,
  };
}

export interface LocationSummaryRow {
  location: WorkLocation;
  label: string;
  responsibleName: string;
  headlineMetric: string;
  secondaryText: string;
  openTasksCount: number;
  lowStockCount: number;
  badgeColor: string;
}

export function getLocationComparisonStats(
  period: DashboardPeriod,
  context: ClassStatsContext
): LocationSummaryRow[] {
  const retailRows: LocationSummaryRow[] = RETAIL_OUTLETS.map((outlet) => {
    const stats = buildRetailOutletStats(outlet, period, context, 'cashier');
    const cashier = SEED_EMPLOYEES.find(
      (e) => e.classId === 'cashier' && e.assignedOutlet === outlet
    );
    const openTasksCount = context.tasks.filter(
      (t) => !t.completed && t.location === outlet
    ).length;
    const lowStockCount = context.products.filter(
      (p) => getProductStockForOutlet(p, outlet) <= Math.min(p.minStock, 20)
    ).length;
    const cfg = OUTLET_STAT_CONFIG[outlet];

    return {
      location: outlet,
      label: `${outlet} (${cfg.kasaTitle})`,
      responsibleName: cashier?.fullName ?? 'Касир',
      headlineMetric: stats.kpis[0].valueText,
      secondaryText: `${stats.kpis[2].valueText} чеків · ${stats.kpis[3].valueText}`,
      openTasksCount,
      lowStockCount,
      badgeColor: cfg.color,
    };
  });

  const warehouseLitres = context.products
    .filter((p) => p.unit === 'л')
    .reduce((s, p) => s + p.stockWarehouse, 0);
  const warehouseLow = context.products.filter((p) => p.stockWarehouse <= p.minStock).length;
  const warehouseTasks = context.tasks.filter(
    (t) => !t.completed && t.location === 'Головний склад'
  ).length;

  return [
    ...retailRows,
    {
      location: 'Головний склад',
      label: 'Головний склад (Холодна зона A)',
      responsibleName: 'Максим Бойко',
      headlineMetric: formatQtyUk(warehouseLitres, 'л'),
      secondaryText: `${Math.round(warehouseLitres / 30)} кег · крит. позицій: ${warehouseLow}`,
      openTasksCount: warehouseTasks,
      lowStockCount: warehouseLow,
      badgeColor: '#E5A924',
    },
  ];
}

export interface ClassSummaryRow {
  classId: EmployeeClassId;
  className: string;
  shortName: string;
  badgeColor: string;
  headlineMetric: string;
  headlineLabel: string;
  allowedModulesCount: number;
}

export function getAllClassesSummaryStats(
  period: DashboardPeriod,
  context: ClassStatsContext,
  customClasses: Record<EmployeeClassId, EmployeeClassDefinition> = EMPLOYEE_CLASSES
): ClassSummaryRow[] {
  return EMPLOYEE_CLASS_ORDER.map((classId) => {
    const def = getEmployeeClassDef(classId, customClasses);
    const stats = getClassHomeStats(classId, period, context);
    const hero = stats.kpis[0];
    return {
      classId,
      className: def.name,
      shortName: def.shortName,
      badgeColor: def.badgeColor,
      headlineMetric: hero?.valueText ?? '—',
      headlineLabel: hero?.label ?? def.shortName,
      allowedModulesCount: def.allowedScreens.length,
    };
  });
}
