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
  RetailOutlet,
  SparklineDataPoint,
  UserProfile,
  WarehouseShipment,
  WorkLocation,
} from '../types/crm';
import {
  EMPLOYEE_CLASSES,
  EMPLOYEE_CLASS_ORDER,
  SEED_EMPLOYEES,
} from '../data/employeesData';
import { formatCurrencyUk, formatNumberUk, formatQtyUk } from './formatters';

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
  'leads',
  'chats',
  'clients',
  'products',
  'warehouse',
  'pos',
  'finance',
  'tasks',
  'assistant',
];

export const CASHIER_MAIN_NAV_ORDER: NavScreenId[] = [
  'pos',
  'home',
  'products',
  'chats',
  'tasks',
  'assistant',
  'orders',
  'leads',
  'clients',
  'warehouse',
  'finance',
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

const PERIOD_SCALE: Record<DashboardPeriod, number> = {
  today: 0.04,
  week: 0.24,
  month: 0.28,
  quarter: 1,
  year: 3.7,
};

interface OutletProfileConfig {
  share: number;
  seededSum: number;
  seededCount: number;
  cardPct: number;
  cashPct: number;
  deltaPct: string;
  avgSec: number;
  topBeer: string;
  snacksPct: string;
  kasaTitle: string;
  color: string;
}

const OUTLET_STAT_CONFIG: Record<RetailOutlet, OutletProfileConfig> = {
  'Точка «Центр»': {
    share: 0.44,
    seededSum: 1618,
    seededCount: 3,
    cardPct: 58,
    cashPct: 42,
    deltaPct: '↑ 17%',
    avgSec: 52,
    topBeer: 'Львівське світле',
    snacksPct: '64%',
    kasaTitle: 'Каса №1',
    color: '#1FA4DC',
  },
  'Точка «Таїрова»': {
    share: 0.33,
    seededSum: 1213,
    seededCount: 2,
    cardPct: 64,
    cashPct: 36,
    deltaPct: '↑ 14%',
    avgSec: 48,
    topBeer: 'Чернігівське Біле',
    snacksPct: '69%',
    kasaTitle: 'Каса №2',
    color: '#12141A',
  },
  'Точка «Привоз»': {
    share: 0.23,
    seededSum: 795,
    seededCount: 2,
    cardPct: 49,
    cashPct: 51,
    deltaPct: '↑ 11%',
    avgSec: 44,
    topBeer: 'Одеський Пільзнер',
    snacksPct: '57%',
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
  userOutlet?: RetailOutlet;
  selectedLocation?: string;
}

function distributeTotalAcrossBars(
  total: number,
  bars: { label: string; value: number }[]
): number[] {
  if (bars.length === 0) return [];
  const safeTotal = Math.max(0, Math.round(total));
  const sumWeights = bars.reduce((s, b) => s + Math.max(0, b.value), 0);
  if (sumWeights <= 0) {
    const base = Math.floor(safeTotal / bars.length);
    const rem = safeTotal - base * bars.length;
    return bars.map((_, i) => base + (i === bars.length - 1 ? rem : 0));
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
  const m = getDashboardMetricsForPeriod(period);
  const scale = PERIOD_SCALE[period];
  const cfg = OUTLET_STAT_CONFIG[outlet];

  const outletReceipts = context.posReceipts.filter((r) => r.outlet === outlet);
  const outletReceiptsSum = outletReceipts.reduce((s, r) => s + r.total, 0);
  const extraSum = Math.max(0, outletReceiptsSum - cfg.seededSum);
  const extraCount = outletReceipts.length - cfg.seededCount;

  const totalNetworkBase = 562235;
  const outletRevenue = Math.round(totalNetworkBase * cfg.share * scale) + extraSum;
  const outletChecks = Math.max(2, Math.round(1482 * cfg.share * scale) + extraCount);
  const outletAvgCheck = Math.round(outletRevenue / Math.max(1, outletChecks));
  const outletLitres = Math.round(5420 * cfg.share * scale);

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

  const outletBars = m.weeklyBars.map((b, idx) => {
    const baseVal = Math.round(b.value * 0.31 * cfg.share);
    const isLast = b.isCurrent || idx === m.weeklyBars.length - 1;
    return {
      ...b,
      value: isLast ? baseVal + extraSum : baseVal,
    };
  });
  const outletRevSeries = buildSparklineFromValues(
    outletBars,
    outletBars.map((b) => b.value),
    (v) => formatCurrencyUk(v)
  );
  const outletCheckCounts = distributeTotalAcrossBars(outletChecks, outletBars);
  const outletChecksSeries = buildSparklineFromValues(
    outletBars,
    outletCheckCounts,
    (v) => `${formatNumberUk(v)} чек.`
  );

  return {
    classId,
    activeLocation: outlet,
    sectionTitle: `Каса POS · ${outlet}`,
    sectionSubtitle: `${cfg.kasaTitle} · продажі, чеки та задачі саме цієї локації`,
    periodLabel: m.periodLabel,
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
        deltaText: `${cfg.deltaPct} ${m.comparisonChip}`,
        subText: `${formatNumberUk(outletChecks)} чеків на локації`,
        isHero: true,
        ...outletRevSeries,
      },
      {
        id: 'pos_avg',
        label: 'Середній чек точки',
        valueText: formatCurrencyUk(outletAvgCheck),
        deltaText: '↑ 8% до вчора',
        subText: `${cfg.kasaTitle} · пиво + снеки`,
      },
      {
        id: 'pos_receipts',
        label: 'Чеки локації',
        valueText: formatNumberUk(outletChecks),
        deltaText: `${cfg.deltaPct} ${m.comparisonChip}`,
        subText: `середній час чеку ${cfg.avgSec} сек`,
        ...outletChecksSeries,
      },
      {
        id: 'pay_split',
        label: 'Картка / Готівка',
        valueText: `${cfg.cardPct}% / ${cfg.cashPct}%`,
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
        subText: `лідер: ${cfg.topBeer}`,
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
            ? `${outletOverdueTasks} прострочена · снеки ${cfg.snacksPct}`
            : `усі в графіку · снеки ${cfg.snacksPct}`,
        tone: outletOverdueTasks > 0 ? 'warning' : 'success',
      },
    ],
    panelTitle: 'Частка локацій мережі',
    panelSubtitle: `активна: ${outlet}`,
    panelTargetScreen: classId === 'cashier' ? 'pos' : 'finance',
    panelSummaryText: `${formatCurrencyUk(outletRevenue)} — ${Math.round(
      cfg.share * 100
    )}% роздробу мережі`,
    breakdown: RETAIL_OUTLETS.map((ro) => {
      const roCfg = OUTLET_STAT_CONFIG[ro];
      const roRev =
        Math.round(totalNetworkBase * roCfg.share * scale) +
        Math.max(
          0,
          context.posReceipts
            .filter((r) => r.outlet === ro)
            .reduce((s, r) => s + r.total, 0) - roCfg.seededSum
        );
      return {
        label: `${ro} (${roCfg.kasaTitle})${ro === outlet ? ' · ваша' : ''}`,
        subLabel: `${Math.round(roCfg.share * 100)}% роздрібного потоку`,
        amountText: formatCurrencyUk(roRev),
        pct: Math.round(roCfg.share * 100),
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
  const totalWarehouseKg = Math.round(
    context.products
      .filter((p) => p.unit === 'кг' || p.unit === '50 г')
      .reduce((s, p) => s + (p.unit === '50 г' ? p.stockWarehouse * 0.05 : p.stockWarehouse), 0) * 10
  ) / 10;

  const pending1CReceipts = context.posReceipts.filter((r) => !r.exportedTo1C).length;
  const openTasks = context.tasks.filter((t) => !t.completed).length;

  if (classId === 'owner') {
    const selectedLoc = context.selectedLocation;
    if (selectedLoc && (RETAIL_OUTLETS as string[]).includes(selectedLoc)) {
      return buildRetailOutletStats(selectedLoc as RetailOutlet, period, context, 'owner');
    }

    if (selectedLoc === 'Головний склад') {
      const warehouseBase = getClassHomeStats('warehouse_keeper', period, context);
      return {
        ...warehouseBase,
        classId: 'owner',
        activeLocation: 'Головний склад',
        sectionTitle: 'Бізнес · Головний склад',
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
      (v) => `${formatNumberUk(v)} зам.`
    );

    return {
      classId: 'owner',
      activeLocation: 'Усі локації',
      sectionTitle: 'Бізнес',
      sectionSubtitle: 'замовлення, гроші, клієнти · усі локації',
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
          ...ownerRevSeries,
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
          ...ownerOrdersSeries,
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
          label: 'Післяплата',
          valueText: formatCurrencyUk(liveReceivables),
          subText: `${liveDebtOrders.length} замовлень при отриманні`,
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
          subLabel: 'післяплата 950 грн',
          amountText: '1 490 грн',
          pct: 12,
          color: '#1FA4DC',
        },
        {
          label: 'Чек / оплата',
          amountText: '0 грн',
          pct: 0,
          color: '#D93829',
        },
        {
          label: 'У роботі',
          subLabel: 'післяплата 3 020 грн',
          amountText: '6 084 грн',
          pct: 62,
          color: '#E5A924',
        },
      ],
    };
  }

  if (classId === 'warehouse_keeper') {
    const shippedLitres = Math.round(4860 * scale);
    const shippedKegs = Math.max(4, Math.round(shippedLitres / 30));
    const snacksKg = Math.round(640 * scale);
    const pendingShipments = (context.shipments ?? []).filter((s) => s.stage !== 'shipped').length;

    const whBars = m.weeklyBars.map((b) => ({
      ...b,
      value: Math.round(b.value / 35),
    }));
    const whLitresSeries = buildSparklineFromValues(
      whBars,
      whBars.map((b) => b.value),
      (v) => formatQtyUk(v, 'л')
    );
    const maxWhBar = Math.max(...whBars.map((b) => b.value), 1);
    const whSlaValues = whBars.map((b, idx) =>
      idx === whBars.length - 1
        ? 98.4
        : Number((95.4 + (b.value / maxWhBar) * 3.4).toFixed(1))
    );
    const whOnTimeSeries = buildSparklineFromValues(
      whBars,
      whSlaValues,
      (v) => `${v.toFixed(1).replace('.', ',')}%`
    );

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
        { label: 'заявок на збірці', valueText: `${Math.max(1, pendingShipments)} рейси` },
      ],
      chartBars: whBars,
      kpis: [
        {
          id: 'shipped_l',
          label: 'Відвантажено розливу',
          valueText: formatQtyUk(shippedLitres, 'л'),
          deltaText: `↑ 14% ${m.comparisonChip}`,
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
          label: 'Відправка вчасно',
          valueText: '98,4%',
          deltaText: '↑ 1,2% до норми',
          subText: 'доставка на власні роздрібні точки',
          ...whOnTimeSeries,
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
          subText: 'Точка «Таїрова» та Точка «Привоз»',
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
          color: '#1FA4DC',
        },
        {
          label: 'Стелаж B (Пляшкове 0,5 л)',
          subLabel: 'у ящиках по 12 пляшок',
          amountText: '768 шт',
          pct: 58,
          color: '#004B9B',
        },
        {
          label: 'Стелаж C/D (Риба та снеки)',
          subLabel: 'потребує фісташок (3 кг)',
          amountText: formatQtyUk(totalWarehouseKg, 'кг'),
          pct: 34,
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
  const taxAmount = Math.round(m.revenue * 0.06);
  const costOfGoods = Math.round(m.revenue * 0.618);
  const exportedCount = context.posReceipts.filter((r) => r.exportedTo1C).length;
  const exportPct = Math.round(
    (exportedCount / Math.max(1, context.posReceipts.length)) * 100
  );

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
    sectionTitle: 'Бухгалтерія, 1С та податки',
    sectionSubtitle: 'касова дисципліна, післяплата та фінансова звітність',
    periodLabel: m.periodLabel,
    chartTitle: 'Грошові надходження по періодах',
    chartTargetScreen: 'finance',
    chartSummary: [
      { label: 'надійшло на рахунок', valueText: formatCurrencyUk(m.paymentsReceived) },
      { label: 'післяплата зараз', valueText: formatCurrencyUk(liveReceivables) },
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
        ...accPaySeries,
      },
      {
        id: 'acc_debt',
        label: 'Оплата при отриманні',
        valueText: formatCurrencyUk(liveReceivables),
        subText: `${liveDebtOrders.length} замовлень очікують звірки`,
        tone: 'warning',
      },
      {
        id: 'acc_tax',
        label: 'Єдиний податок (6%)',
        valueText: formatCurrencyUk(taxAmount),
        deltaText: 'офіційний розрахунок',
        subText: `від оподатковуваної бази ${formatCurrencyUk(m.revenue)}`,
        ...accTaxSeries,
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
        color: '#E5A924',
      },
      {
        label: 'Чистий прибуток компанії',
        subLabel: '33,9% маржа після витрат',
        amountText: formatCurrencyUk(m.netProfit),
        pct: 34,
        color: '#1FA4DC',
      },
      {
        label: 'Податок ФОП 6% та логістика',
        subLabel: 'податок + доставка кур’єром',
        amountText: formatCurrencyUk(taxAmount),
        pct: 12,
        color: '#D93829',
      },
    ],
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
