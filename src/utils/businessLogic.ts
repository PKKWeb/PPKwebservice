import type {
  DashboardPeriod,
  Order,
  OrderStage,
  PosCartItem,
  PosReceipt,
  Product,
  WarehouseShipment,
  Lead,
  Client,
} from '../types/crm';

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
  const matchedClient = existingClients.find((c) =>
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

