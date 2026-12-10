import type {
  ClassHomeStats,
  Client,
  CrmTask,
  DashboardPeriod,
  EmployeeClassDefinition,
  EmployeeClassId,
  Lead,
  NavScreenId,
  Order,
  OrderStage,
  PosCartItem,
  PosReceipt,
  Product,
  UserProfile,
  WarehouseShipment,
} from '../types/crm';
import {
  EMPLOYEE_CLASSES,
  EMPLOYEE_CLASS_ORDER,
  SEED_EMPLOYEES,
} from '../data/employeesData';
import { formatCurrencyUk, formatNumberUk, formatQtyUk } from './formatters';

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
  weeklyBars: { label: string; value: number; isCurrent?: boolean }[];
  avgWeeklyRevenue: number;
  bestWeekAmount: number;
  bestWeekLabel: string;
}

const PERIOD_BASE_DATA: Record<DashboardPeriod, DashboardMetrics> = {
  today: {
    periodLabel: 'Період: 08.12 · порівнюємо з 07.12',
    comparisonChip: 'до вчора',
    revenue: 68420,
    revenueDelta: '↑ 14% до вчора',
    ordersCount: 4,
    ordersDelta: '↑ 33% до вчора',
    ordersPrevCount: 3,
    netProfit: 23190,
    profitDelta: '↑ 19% до вчора',
    marginText: 'маржа 33,9% · була 31,4%',
    avgCheck: 17105,
    avgCheckDelta: '↓ 14% до вчора',
    avgCheckPrev: 19980,
    paymentsReceived: 84200,
    paymentsDelta: '↑ 22% до вчора',
    receivables: 205708,
    debtOrdersCount: 37,
    newClients: 1,
    returningClients: 3,
    clientsDelta: '↑ 33% до вчора',
    totalActiveClients: 4,
    leadConversionPct: 44,
    leadsToOrdersText: '9 лідів → 4 замовлення',
    leadsInWorkText: 'ще в роботі 4 · відмов 1',
    weeklyBars: [
      { label: '09:00', value: 12400 },
      { label: '10:00', value: 18900 },
      { label: '11:00', value: 9200 },
      { label: '12:00', value: 24500 },
      { label: '13:00', value: 14100 },
      { label: '14:00', value: 21800 },
      { label: '15:00', value: 34200, isCurrent: true },
    ],
    avgWeeklyRevenue: 19300,
    bestWeekAmount: 34200,
    bestWeekLabel: 'найкраща: 15:00 – 16:00',
  },
  week: {
    periodLabel: 'Період: 02.12 – 08.12 · порівнюємо з 25.11 – 01.12',
    comparisonChip: 'до мин. тижня',
    revenue: 424338,
    revenueDelta: '↑ 21% до мин. тижня',
    ordersCount: 14,
    ordersDelta: '↑ 17% до мин. тижня',
    ordersPrevCount: 12,
    netProfit: 143850,
    profitDelta: '↑ 24% до мин. тижня',
    marginText: 'маржа 33,9% · була 31,2%',
    avgCheck: 30310,
    avgCheckDelta: '↑ 4% до мин. тижня',
    avgCheckPrev: 29140,
    paymentsReceived: 389100,
    paymentsDelta: '↑ 18% до мин. тижня',
    receivables: 205708,
    debtOrdersCount: 37,
    newClients: 4,
    returningClients: 8,
    clientsDelta: '↑ 20% до мин. тижня',
    totalActiveClients: 12,
    leadConversionPct: 43,
    leadsToOrdersText: '14 лідів → 6 замовлень',
    leadsInWorkText: 'ще в роботі 7 · відмов 1',
    weeklyBars: [
      { label: 'Пн', value: 48200 },
      { label: 'Вт', value: 62400 },
      { label: 'Ср', value: 54900 },
      { label: 'Чт', value: 78100 },
      { label: 'Пт', value: 94200 },
      { label: 'Сб', value: 51300 },
      { label: 'Нд', value: 35238, isCurrent: true },
    ],
    avgWeeklyRevenue: 60620,
    bestWeekAmount: 94200,
    bestWeekLabel: 'найкращий: п’ятниця',
  },
  month: {
    periodLabel: 'Період: 01.12 – 08.12 · порівнюємо з 01.11 – 08.11',
    comparisonChip: 'до мин. місяця',
    revenue: 456617,
    revenueDelta: '↑ 89% до мин. місяця',
    ordersCount: 12,
    ordersDelta: '↑ 50% до мин. місяця',
    ordersPrevCount: 8,
    netProfit: 150318,
    profitDelta: '↑ 96% до мин. місяця',
    marginText: 'маржа 32,9% · була 31,8%',
    avgCheck: 38051,
    avgCheckDelta: '↑ 26% до мин. місяця',
    avgCheckPrev: 30207,
    paymentsReceived: 334606,
    paymentsDelta: '↑ 38% до мин. місяця',
    receivables: 172380,
    debtOrdersCount: 4,
    newClients: 5,
    returningClients: 7,
    clientsDelta: '↑ 33% до мин. місяця',
    totalActiveClients: 12,
    leadConversionPct: 41,
    leadsToOrdersText: '9 лідів → 4 замовлення',
    leadsInWorkText: 'ще в роботі 4 · відмов 1',
    weeklyBars: [
      { label: '1 груд', value: 42000 },
      { label: '2 груд', value: 31000 },
      { label: '3 груд', value: 58000 },
      { label: '4 груд', value: 118000 },
      { label: '5 груд', value: 39000 },
      { label: '6 груд', value: 125003 },
      { label: '7 груд', value: 102000 },
      { label: '8 груд', value: 64000, isCurrent: true },
    ],
    avgWeeklyRevenue: 57077,
    bestWeekAmount: 125003,
    bestWeekLabel: 'найкращий: 6 груд',
  },
  quarter: {
    periodLabel: 'Період: 01.10 – 08.12 · порівнюємо з 01.07 – 07.09',
    comparisonChip: 'до мин. кварталу',
    revenue: 1810635,
    revenueDelta: '↑ 18% до мин. кварталу',
    ordersCount: 65,
    ordersDelta: '↑ 31% до мин. кварталу',
    ordersPrevCount: 50,
    netProfit: 614675,
    profitDelta: '↑ 29% до мин. кварталу',
    marginText: 'маржа 33,9% · була 22,2%',
    avgCheck: 27856,
    avgCheckDelta: '↑ 12% до мин. кварталу',
    avgCheckPrev: 30558,
    paymentsReceived: 2381301,
    paymentsDelta: '↑ 45% до мин. кварталу',
    receivables: 205708,
    debtOrdersCount: 37,
    newClients: 25,
    returningClients: 10,
    clientsDelta: '↑ 25% до мин. кварталу',
    totalActiveClients: 35,
    leadConversionPct: 41,
    leadsToOrdersText: '17 лідів → 7 замовлень',
    leadsInWorkText: 'ще в роботі 9 · відмов 1',
    weeklyBars: [
      { label: '29 вер', value: 85000 },
      { label: '6 жов', value: 112000 },
      { label: '13 жов', value: 148000 },
      { label: '20 жов', value: 162000 },
      { label: '27 жов', value: 124000 },
      { label: '3 лис', value: 215000 },
      { label: '10 лис', value: 195000 },
      { label: '17 лис', value: 158000 },
      { label: '24 лис', value: 187000 },
      { label: '30 лис', value: 424338 },
      { label: '7 гру', value: 205000, isCurrent: true },
    ],
    avgWeeklyRevenue: 164603,
    bestWeekAmount: 424338,
    bestWeekLabel: 'найкращий: 30 лист – 6 груд',
  },
  year: {
    periodLabel: 'Період: 01.01 – 08.12 · порівнюємо з 2025 роком',
    comparisonChip: 'до мин. року',
    revenue: 6840920,
    revenueDelta: '↑ 34% до мин. року',
    ordersCount: 248,
    ordersDelta: '↑ 28% до мин. року',
    ordersPrevCount: 194,
    netProfit: 2291708,
    profitDelta: '↑ 41% до мин. року',
    marginText: 'маржа 33,5% · була 27,8%',
    avgCheck: 27584,
    avgCheckDelta: '↑ 5% до мин. року',
    avgCheckPrev: 26310,
    paymentsReceived: 6512400,
    paymentsDelta: '↑ 39% до мин. року',
    receivables: 205708,
    debtOrdersCount: 37,
    newClients: 64,
    returningClients: 42,
    clientsDelta: '↑ 31% до мин. року',
    totalActiveClients: 106,
    leadConversionPct: 44,
    leadsToOrdersText: '112 лідів → 49 замовлень',
    leadsInWorkText: 'ще в роботі 17 · відмов 8',
    weeklyBars: [
      { label: 'Лют', value: 380000 },
      { label: 'Бер', value: 440000 },
      { label: 'Кві', value: 520000 },
      { label: 'Тра', value: 640000 },
      { label: 'Чер', value: 780000 },
      { label: 'Лип', value: 890000 },
      { label: 'Сер', value: 840000 },
      { label: 'Вер', value: 690000 },
      { label: 'Жов', value: 620000 },
      { label: 'Лис', value: 710000 },
      { label: 'Гру', value: 330920, isCurrent: true },
    ],
    avgWeeklyRevenue: 570076,
    bestWeekAmount: 890000,
    bestWeekLabel: 'найкращий: липень',
  },
};

export function getDashboardMetricsForPeriod(period: DashboardPeriod): DashboardMetrics {
  return PERIOD_BASE_DATA[period];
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
    invoice: 'Виставлення рахунку (PDF)',
    awaiting_payment: 'Очікуємо оплату',
    picking: 'Комплектація на складі',
    shipped_outlet: 'Відвантажено на точку',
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

  return {
    id: `ord-${Date.now()}`,
    number: `№${nextOrderNumber}`,
    date: '08.12',
    readinessDate: '11.12.2026',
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
        qty: 90,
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

const PERIOD_SCALE: Record<DashboardPeriod, number> = {
  today: 0.04,
  week: 0.24,
  month: 0.28,
  quarter: 1,
  year: 3.7,
};

export interface ClassStatsContext {
  orders: Order[];
  products: Product[];
  tasks: CrmTask[];
  posReceipts: PosReceipt[];
  shipments?: WarehouseShipment[];
  leads?: Lead[];
}

export function getClassHomeStats(
  classId: EmployeeClassId,
  period: DashboardPeriod,
  context: ClassStatsContext
): ClassHomeStats {
  const m = getDashboardMetricsForPeriod(period);
  const scale = PERIOD_SCALE[period];

  const liveActiveOrders = context.orders.filter(
    (o) => o.stage !== 'delivered' && o.stage !== 'cancelled'
  );
  const liveDebtOrders = context.orders.filter((o) => o.debtAmount > 0);
  const liveReceivables = liveDebtOrders.reduce((s, o) => s + o.debtAmount, 0);

  const liveLowStock = context.products.filter(
    (p) => p.stockCenter <= p.minStock || p.stockWarehouse <= p.minStock || p.stockTairova <= 1
  );
  const totalWarehouseLitres = context.products
    .filter((p) => p.unit === 'л')
    .reduce((s, p) => s + p.stockWarehouse, 0);
  const totalWarehouseKg = context.products
    .filter((p) => p.unit === 'кг')
    .reduce((s, p) => s + p.stockWarehouse, 0);

  const pending1CReceipts = context.posReceipts.filter((r) => !r.exportedTo1C).length;
  const offlineReceipts = context.posReceipts.filter((r) => r.offlineSaved).length;
  const posLiveExtra = context.posReceipts.reduce((s, r) => s + r.total, 0);
  const openTasks = context.tasks.filter((t) => !t.completed).length;

  if (classId === 'owner') {
    return {
      classId: 'owner',
      sectionTitle: 'Бізнес',
      sectionSubtitle: 'замовлення, гроші, клієнти',
      periodLabel: m.periodLabel,
      chartTitle: 'Виручка по тижнях',
      chartTargetScreen: 'finance',
      chartSummary: [
        { label: 'за період', valueText: formatCurrencyUk(m.revenue) },
        { label: 'у середньому за тиждень', valueText: formatCurrencyUk(m.avgWeeklyRevenue) },
        { label: m.bestWeekLabel, valueText: formatCurrencyUk(m.bestWeekAmount) },
      ],
      chartBars: m.weeklyBars,
      kpis: [
        {
          id: 'revenue',
          label: 'Виручка',
          valueText: formatCurrencyUk(m.revenue),
          deltaText: m.revenueDelta,
          subText: `${m.ordersCount} замовлень періоду`,
          isHero: true,
          sparkline: [28, 34, 31, 42, 39, 55, 48],
        },
        {
          id: 'profit',
          label: 'Чистий прибуток',
          valueText: formatCurrencyUk(m.netProfit),
          deltaText: m.profitDelta,
          subText: m.marginText,
        },
        {
          id: 'orders',
          label: 'Замовлень',
          valueText: String(m.ordersCount),
          deltaText: m.ordersDelta,
          subText: `мин. період: ${m.ordersPrevCount}`,
          sparkline: [12, 19, 15, 22, 27, 25, 21],
        },
        {
          id: 'avg_check',
          label: 'Середній чек',
          valueText: formatCurrencyUk(m.avgCheck),
          deltaText: m.avgCheckDelta,
          subText: `мин. період: ${formatCurrencyUk(m.avgCheckPrev)}`,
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
          label: 'Дебіторка',
          valueText: formatCurrencyUk(m.receivables),
          subText: `${m.debtOrdersCount} замовлень періоду з боргом`,
          tone: 'warning',
        },
        {
          id: 'clients',
          label: 'Клієнти',
          valueText: `${m.newClients} нових / ${m.returningClients} повт.`,
          deltaText: m.clientsDelta,
          subText: `усього ${m.totalActiveClients} клієнтів із замовленнями`,
        },
        {
          id: 'leads',
          label: 'Ліди → замовлення',
          valueText: `${m.leadConversionPct}%`,
          subText: `${m.leadsToOrdersText} · ${m.leadsInWorkText}`,
        },
      ],
      panelTitle: 'Воронка',
      panelSubtitle: 'відкриті зараз',
      panelTargetScreen: 'orders',
      panelSummaryText: `${liveActiveOrders.length} замовлень на ${formatCurrencyUk(
        liveActiveOrders.reduce((s, o) => s + o.amount, 0)
      )}`,
      breakdown: [
        {
          label: 'Нові',
          subLabel: 'дебіторка 36 743 грн',
          amountText: '36 743 грн',
          pct: 12,
          color: '#8F94E8',
        },
        {
          label: 'Рахунок / оплата',
          amountText: '0 грн',
          pct: 0,
          color: '#E0642B',
        },
        {
          label: 'У роботі',
          subLabel: 'дебіторка 134 392 грн',
          amountText: '279 098 грн',
          pct: 62,
          color: '#12141A',
        },
      ],
    };
  }

  if (classId === 'sales_manager') {
    const b2bRevenue = Math.round(1248400 * scale);
    const b2bOrders = Math.max(3, Math.round(42 * scale));
    const b2bAvg = Math.round(b2bRevenue / b2bOrders);
    const commission = Math.round(b2bRevenue * 0.05);
    const activeLeadsCount = (context.leads ?? []).filter(
      (l) => l.stage !== 'won' && l.stage !== 'lost'
    ).length;

    return {
      classId: 'sales_manager',
      sectionTitle: 'Продажі B2B',
      sectionSubtitle: 'угоди з барами, ліди та комерційні пропозиції',
      periodLabel: m.periodLabel,
      chartTitle: 'B2B продажі за періодом',
      chartTargetScreen: 'orders',
      chartSummary: [
        { label: 'B2B виручка', valueText: formatCurrencyUk(b2bRevenue) },
        { label: 'бонус 5%', valueText: formatCurrencyUk(commission) },
        { label: 'активних лідів', valueText: `${activeLeadsCount} шт` },
      ],
      chartBars: m.weeklyBars.map((b) => ({
        ...b,
        value: Math.round(b.value * 0.69),
      })),
      kpis: [
        {
          id: 'b2b_rev',
          label: 'Мої продажі B2B',
          valueText: formatCurrencyUk(b2bRevenue),
          deltaText: `↑ 24% ${m.comparisonChip}`,
          subText: `${b2bOrders} оптових відвантажень HoReCa`,
          isHero: true,
          sparkline: [22, 29, 34, 38, 41, 49, 53],
        },
        {
          id: 'commission',
          label: 'Очікувана премія (5%)',
          valueText: formatCurrencyUk(commission),
          deltaText: `↑ 19% ${m.comparisonChip}`,
          subText: 'нараховується з оплачених замовлень',
          tone: 'success',
        },
        {
          id: 'b2b_orders',
          label: 'Угод HoReCa',
          valueText: String(b2bOrders),
          deltaText: `↑ 16% ${m.comparisonChip}`,
          subText: `${liveActiveOrders.length} активних замовлень в роботі`,
          sparkline: [10, 14, 18, 16, 21, 24, 26],
        },
        {
          id: 'b2b_avg',
          label: 'Середній чек B2B',
          valueText: formatCurrencyUk(b2bAvg),
          deltaText: `↑ 7% ${m.comparisonChip}`,
          subText: 'середня партія 6–8 кег + снеки',
        },
        {
          id: 'conversion',
          label: 'Конверсія лідів',
          valueText: '46%',
          deltaText: '↑ 5 в.п.',
          subText: `${activeLeadsCount} відкритих лідів у роботі`,
        },
        {
          id: 'repeat_rate',
          label: 'Повторні паби',
          valueText: '74%',
          deltaText: '↑ 8%',
          subText: 'заклади, що замовляють щотижня',
        },
        {
          id: 'b2b_debt',
          label: 'Нагадати про оплату',
          valueText: formatCurrencyUk(liveReceivables),
          subText: `${liveDebtOrders.length} закладів з відстрочкою`,
          tone: 'warning',
        },
        {
          id: 'tg_chats',
          label: 'Діалоги Telegram',
          valueText: `${Math.max(12, Math.round(128 * scale))}`,
          subText: `${openTasks} задач на відповідь сьогодні`,
        },
      ],
      panelTitle: 'Канали залучення B2B',
      panelSubtitle: 'конверсія месенджерів',
      panelTargetScreen: 'leads',
      panelSummaryText: `${activeLeadsCount} активних лідів · 46% у замовлення`,
      breakdown: [
        {
          label: 'Telegram HoReCa',
          subLabel: '48% усіх заявок',
          amountText: formatCurrencyUk(Math.round(b2bRevenue * 0.48)),
          pct: 48,
          color: '#8F94E8',
        },
        {
          label: 'Instagram та Viber',
          subLabel: '34% нових барів',
          amountText: formatCurrencyUk(Math.round(b2bRevenue * 0.34)),
          pct: 34,
          color: '#E0642B',
        },
        {
          label: 'Прямі дзвінки і сайт',
          subLabel: '18% замовлень',
          amountText: formatCurrencyUk(Math.round(b2bRevenue * 0.18)),
          pct: 18,
          color: '#12141A',
        },
      ],
    };
  }

  if (classId === 'warehouse_keeper') {
    const shippedLitres = Math.round(4860 * scale);
    const shippedKegs = Math.max(4, Math.round(shippedLitres / 30));
    const snacksKg = Math.round(640 * scale);
    const pendingShipments = (context.shipments ?? []).filter((s) => s.stage !== 'shipped').length;

    return {
      classId: 'warehouse_keeper',
      sectionTitle: 'Склад і логістика',
      sectionSubtitle: 'кеги 30 л, залишки по зонах та комплектація рейсів',
      periodLabel: m.periodLabel,
      chartTitle: 'Відвантажено кег (у літрах)',
      chartTargetScreen: 'warehouse',
      chartSummary: [
        { label: 'відвантажено пива', valueText: formatQtyUk(shippedLitres, 'л') },
        { label: 'кег по 30 л', valueText: `${shippedKegs} шт` },
        { label: 'заявок на збірці', valueText: `${Math.max(1, pendingShipments)} рейси` },
      ],
      chartBars: m.weeklyBars.map((b) => ({
        ...b,
        value: Math.round(b.value / 35),
      })),
      kpis: [
        {
          id: 'shipped_l',
          label: 'Відвантажено розливу',
          valueText: formatQtyUk(shippedLitres, 'л'),
          deltaText: `↑ 14% ${m.comparisonChip}`,
          subText: `${shippedKegs} кег по 30 л скомплектовано`,
          isHero: true,
          sparkline: [320, 390, 410, 460, 520, 580, 610],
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
          label: 'Відправка вчасно',
          valueText: '98,4%',
          deltaText: '↑ 1,2% до норми',
          subText: 'рейси до барів і власних точок',
          sparkline: [95, 96, 97, 97, 98, 98, 99],
        },
        {
          id: 'low_stock',
          label: 'Критичні позиції',
          valueText: `${liveLowStock.length} поз.`,
          subText: 'нижче мінімуму на складі / точках',
          tone: 'warning',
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
          valueText: `${Math.max(1, pendingShipments)} рейси`,
          subText: 'Точка «Таїрова» та B2B кур’єр',
        },
        {
          id: 'pick_speed',
          label: 'Час збірки рейсу',
          valueText: '24 хв',
          deltaText: '↓ 6 хв швидше',
          subText: 'стандарт холодної зони ≤ 30 хв',
          tone: 'success',
        },
        {
          id: 'suppliers_in',
          label: 'Прихід від заводів',
          valueText: `${Math.max(2, Math.round(18 * scale))} накл.`,
          subText: 'основна поставка: Львів, Чернігів',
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
          pct: 76,
          color: '#8F94E8',
        },
        {
          label: 'Стелаж B (Пляшкове 0,5 л)',
          subLabel: 'у ящиках по 12 пляшок',
          amountText: '768 шт',
          pct: 58,
          color: '#12141A',
        },
        {
          label: 'Стелаж C/D (Риба та снеки)',
          subLabel: 'потребує фісташок (3 кг)',
          amountText: formatQtyUk(totalWarehouseKg, 'кг'),
          pct: 34,
          color: '#E0642B',
        },
      ],
    };
  }

  if (classId === 'cashier') {
    const posRevenue = Math.round(562235 * scale) + Math.max(0, posLiveExtra - 2736);
    const receiptsCount = Math.max(12, Math.round(1482 * scale) + (context.posReceipts.length - 5));
    const avgPosCheck = Math.round(posRevenue / Math.max(1, receiptsCount));
    const centerLow = context.products.filter((p) => p.stockCenter <= p.minStock).length;

    return {
      classId: 'cashier',
      sectionTitle: 'Каса POS · Точка «Центр»',
      sectionSubtitle: 'роздрібний продаж, офлайн-чеки та залишки точки',
      periodLabel: m.periodLabel,
      chartTitle: 'Виторг роздрібних кас',
      chartTargetScreen: 'pos',
      chartSummary: [
        { label: 'роздрібний виторг', valueText: formatCurrencyUk(posRevenue) },
        { label: 'пробито чеків', valueText: formatNumberUk(receiptsCount) },
        { label: 'середній чек', valueText: formatCurrencyUk(avgPosCheck) },
      ],
      chartBars: m.weeklyBars.map((b) => ({
        ...b,
        value: Math.round(b.value * 0.31),
      })),
      kpis: [
        {
          id: 'pos_rev',
          label: 'Виторг зміни та мережі',
          valueText: formatCurrencyUk(posRevenue),
          deltaText: `↑ 15% ${m.comparisonChip}`,
          subText: `${formatNumberUk(receiptsCount)} роздрібних чеків`,
          isHero: true,
          sparkline: [14, 19, 17, 25, 31, 29, 34],
        },
        {
          id: 'pos_avg',
          label: 'Середній чек POS',
          valueText: formatCurrencyUk(avgPosCheck),
          deltaText: '↑ 9% до вчора',
          subText: '1,8 л пива + 0,25 кг снеків у чеку',
        },
        {
          id: 'pos_receipts',
          label: 'Чеки за період',
          valueText: formatNumberUk(receiptsCount),
          deltaText: `↑ 11% ${m.comparisonChip}`,
          subText: 'середній час обслуговування 52 сек',
          sparkline: [32, 38, 35, 44, 51, 47, 54],
        },
        {
          id: 'pay_split',
          label: 'Картка / Готівка',
          valueText: '58% / 42%',
          deltaText: 'безготівка +4%',
          subText: 'термінал ПриватБанк активний',
        },
        {
          id: 'offline_q',
          label: 'Офлайн-чеків у базі',
          valueText: `${offlineReceipts} чек.`,
          subText: `${pending1CReceipts} очікують вивантаження в 1С`,
          tone: pending1CReceipts > 0 ? 'warning' : 'success',
        },
        {
          id: 'litres_sold',
          label: 'Налито розливного',
          valueText: formatQtyUk(Math.round(5420 * scale), 'л'),
          subText: 'лідер точки: Львівське світле',
        },
        {
          id: 'outlet_low',
          label: 'Закінчується на точці',
          valueText: `${centerLow} поз.`,
          subText: 'передано запит складу в Telegram',
          tone: 'warning',
        },
        {
          id: 'snacks_attach',
          label: 'Снеки в кожному чеку',
          valueText: '64%',
          deltaText: '↑ 6% до плану',
          subText: 'вобла, фісташки, джерки яловичі',
          tone: 'success',
        },
      ],
      panelTitle: 'Виторг по власних точках',
      panelSubtitle: 'розподіл роздробу',
      panelTargetScreen: 'pos',
      panelSummaryText: `${formatCurrencyUk(posRevenue)} по 3 точках мережі`,
      breakdown: [
        {
          label: 'Точка «Центр» (Каса №1)',
          subLabel: '44% роздрібного потоку',
          amountText: formatCurrencyUk(Math.round(posRevenue * 0.44)),
          pct: 44,
          color: '#8F94E8',
        },
        {
          label: 'Точка «Таїрова» (Каса №2)',
          subLabel: '33% роздрібного потоку',
          amountText: formatCurrencyUk(Math.round(posRevenue * 0.33)),
          pct: 33,
          color: '#12141A',
        },
        {
          label: 'Точка «Привоз» (Каса №3)',
          subLabel: '23% роздрібного потоку',
          amountText: formatCurrencyUk(Math.round(posRevenue * 0.23)),
          pct: 23,
          color: '#3F9B5B',
        },
      ],
    };
  }

  // accountant
  const taxAmount = Math.round(m.revenue * 0.06);
  const costOfGoods = Math.round(m.revenue * 0.618);
  const exportedCount = context.posReceipts.filter((r) => r.exportedTo1C).length;
  const exportPct = Math.round(
    (exportedCount / Math.max(1, context.posReceipts.length)) * 100
  );

  return {
    classId: 'accountant',
    sectionTitle: 'Бухгалтерія, 1С та податки',
    sectionSubtitle: 'платіжна дисципліна, дебіторка та фінансова звітність',
    periodLabel: m.periodLabel,
    chartTitle: 'Грошові надходження по періодах',
    chartTargetScreen: 'finance',
    chartSummary: [
      { label: 'надійшло на рахунок', valueText: formatCurrencyUk(m.paymentsReceived) },
      { label: 'дебіторка зараз', valueText: formatCurrencyUk(liveReceivables) },
      { label: 'податок ФОП 6%', valueText: formatCurrencyUk(taxAmount) },
    ],
    chartBars: m.weeklyBars,
    kpis: [
      {
        id: 'acc_payments',
        label: 'Оплати на рахунок і касу',
        valueText: formatCurrencyUk(m.paymentsReceived),
        deltaText: m.paymentsDelta,
        subText: 'усі підтверджені банківські та POS платежі',
        isHero: true,
        sparkline: [42, 48, 44, 59, 63, 72, 68],
      },
      {
        id: 'acc_debt',
        label: 'Дебіторка до стягнення',
        valueText: formatCurrencyUk(liveReceivables),
        subText: `${liveDebtOrders.length} контрагентів потребують звірки`,
        tone: 'warning',
      },
      {
        id: 'acc_tax',
        label: 'Єдиний податок (6%)',
        valueText: formatCurrencyUk(taxAmount),
        deltaText: 'офіційний розрахунок',
        subText: `від оподатковуваної бази ${formatCurrencyUk(m.revenue)}`,
      },
      {
        id: 'acc_margin',
        label: 'Рентабельність (маржа)',
        valueText: '33,9%',
        deltaText: '↑ 1,1 в.п.',
        subText: `прибуток ${formatCurrencyUk(m.netProfit)}`,
        tone: 'success',
      },
      {
        id: 'acc_1c',
        label: 'Вивантажено в 1С',
        valueText: `${exportPct}%`,
        subText: `${pending1CReceipts} чеків очікують експорту CSV`,
      },
      {
        id: 'acc_cogs',
        label: 'Собівартість закупки',
        valueText: formatCurrencyUk(costOfGoods),
        subText: '61,8% від обороту (пиво + снеки)',
      },
      {
        id: 'acc_docs',
        label: 'Первинні документи',
        valueText: `${Math.max(8, Math.round(64 * scale))} актів`,
        subText: 'видаткові та податкові накладні звірено',
      },
      {
        id: 'acc_errors',
        label: 'Помилки обміну 1С',
        valueText: '2 події',
        subText: 'перевірте журнал синхронізації',
        tone: 'warning',
      },
    ],
    panelTitle: 'Розподіл фінансового потоку',
    panelSubtitle: 'куди пішли кошти періоду',
    panelTargetScreen: 'finance',
    panelSummaryText: `Обіг ${formatCurrencyUk(m.revenue)} · чистий залишок 33,9%`,
    breakdown: [
      {
        label: 'Закупівля пива та снеків',
        subLabel: '61,8% від виручки',
        amountText: formatCurrencyUk(costOfGoods),
        pct: 62,
        color: '#8F94E8',
      },
      {
        label: 'Чистий прибуток компанії',
        subLabel: '33,9% маржа після витрат',
        amountText: formatCurrencyUk(m.netProfit),
        pct: 34,
        color: '#3F9B5B',
      },
      {
        label: 'Податок ФОП 6% та логістика',
        subLabel: 'податок + доставка кур’єром',
        amountText: formatCurrencyUk(taxAmount),
        pct: 12,
        color: '#E0642B',
      },
    ],
  };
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
