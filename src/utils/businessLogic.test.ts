import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCurrencyUk, formatNumberUk, formatQtyUk } from './formatters';
import {
  applyShipmentStockTransfer,
  buildUserProfileFromLogin,
  calculatePosCartTotal,
  canAccessScreen,
  canCompleteShipment,
  createOrderFromLeadData,
  DEFAULT_USER_PROFILE,
  exportReceiptsTo1CCsv,
  extractDisplayAndInitial,
  getAllClassesSummaryStats,
  getClassHomeStats,
  getDashboardMetricsForPeriod,
  resolveLoginUser,
  validateUserProfileDraft,
} from './businessLogic';
import { SEED_ORDERS, SEED_POS_RECEIPTS, SEED_PRODUCTS, SEED_TASKS } from '../data/seedData';
import type { Lead, PosReceipt, Product, WarehouseShipment } from '../types/crm';

test('Ukrainian number and currency formatting uses thin space and comma decimal', () => {
  assert.equal(formatCurrencyUk(1810635), '1\u2009810\u2009635 грн');
  assert.equal(formatCurrencyUk(36742.5, 2), '36\u2009742,50 грн');
  assert.equal(formatNumberUk(1246.67, 2), '1\u2009246,67');
  assert.equal(formatQtyUk(0.8, 'кг'), '0,8 кг');
});

test('Dashboard period selector returns accurate Ukrainian beer metrics', () => {
  const quarter = getDashboardMetricsForPeriod('quarter');
  assert.equal(quarter.revenue, 1810635);
  assert.equal(quarter.ordersCount, 65);
  assert.equal(quarter.weeklyBars.length, 11);

  const month = getDashboardMetricsForPeriod('month');
  assert.equal(month.revenue, 456617);
  assert.equal(month.netProfit, 150318);
});

test('POS cart calculation handles fractional litres and kg accurately', () => {
  const total = calculatePosCartTotal([
    { productId: 'p1', name: 'Львівське світле (розлив)', unit: 'л', price: 62, qty: 1.5 },
    { productId: 'p2', name: 'Вобла в’ялена', unit: 'кг', price: 640, qty: 0.5 },
  ]);
  assert.equal(total, 413);
});

test('Warehouse shipment transfer requires all items ticked and moves stock from warehouse to outlet', () => {
  const products: Product[] = [
    {
      id: 'p-1',
      name: 'Чернігівське Біле (розлив)',
      category: 'Пиво розливне',
      unit: 'л',
      packDescription: 'Кега 30 л',
      packSize: 30,
      price: 68,
      costPrice: 41,
      code1C: 'ПВ-002',
      barcode: '482000112202',
      zone: 'Холодна зона A',
      minStock: 30,
      stockWarehouse: 420,
      stockCenter: 30,
      stockPrivoz: 25,
      stockTairova: 15,
    },
  ];

  const incompleteShipment: WarehouseShipment = {
    id: 'sh-1',
    number: '№202',
    outlet: 'Точка «Таїрова»',
    outletShort: 'Таїрова',
    stage: 'picking',
    summary: 'Чернігівське Біле 90 л',
    totalMetric: '90 л',
    items: [
      {
        id: 'i-1',
        productId: 'p-1',
        productName: 'Чернігівське Біле (розлив)',
        location: 'Холодна зона A',
        packingInstruction: '3 кеги по 30 л',
        qty: 90,
        unit: 'л',
        checked: false,
      },
    ],
  };

  assert.equal(canCompleteShipment(incompleteShipment), false);
  assert.throws(() => applyShipmentStockTransfer(products, incompleteShipment));

  const readyShipment: WarehouseShipment = {
    ...incompleteShipment,
    items: [{ ...incompleteShipment.items[0], checked: true }],
  };

  assert.equal(canCompleteShipment(readyShipment), true);
  const result = applyShipmentStockTransfer(products, readyShipment);
  assert.equal(result.updatedProducts[0].stockWarehouse, 330);
  assert.equal(result.updatedProducts[0].stockTairova, 105);
  assert.equal(result.updatedShipment.stage, 'shipped');
});

test('Lead to order creation preserves channel and estimate', () => {
  const lead: Lead = {
    id: 'l-1',
    channel: 'Viber',
    date: '08.12',
    clientName: 'Бар «Хмільна гавань»',
    phone: '+380 67 718 14 63',
    need: 'Розлив Львівське світле 120 л, вобла 6 кг',
    stage: 'new',
    tasksCount: 1,
    estimatedAmount: 11280,
  };

  const order = createOrderFromLeadData(lead, [], 1965);
  assert.equal(order.number, '№1965');
  assert.equal(order.source, 'Viber');
  assert.equal(order.amount, 11280);
  assert.equal(order.stage, 'new');
});

test('1C CSV export formats Ukrainian headers and semicolon columns', () => {
  const receipts: PosReceipt[] = [
    {
      id: 'rec-1',
      number: 148,
      outlet: 'Точка «Центр»',
      date: '08.12.2026',
      time: '15:40',
      items: [{ productId: 'p1', name: 'Львівське світле (розлив)', unit: 'л', price: 62, qty: 1.5 }],
      total: 93,
      paymentMethod: 'Готівка',
      exportedTo1C: false,
      offlineSaved: true,
    },
  ];
  const csv = exportReceiptsTo1CCsv(receipts);
  assert.ok(csv.includes('Дата;Час;НомерЧеку;Точка;Товар'));
  assert.ok(csv.includes('148;Точка «Центр»;"Львівське світле (розлив)";1,5;л;62,00;93,00;Готівка'));
});

test('Login user resolution supports empty submission and parses custom names or emails', () => {
  assert.deepEqual(resolveLoginUser(''), { displayName: 'Даніїл', initial: 'Д' });
  assert.deepEqual(resolveLoginUser('   '), { displayName: 'Даніїл', initial: 'Д' });
  assert.deepEqual(resolveLoginUser('олена'), { displayName: 'Олена', initial: 'О' });
  assert.deepEqual(resolveLoginUser('taras.koval@pinta.ua'), { displayName: 'Taras', initial: 'T' });
});

test('User profile login mapping resolves roster employees and custom emails accurately', () => {
  const defaultProf = buildUserProfileFromLogin('');
  assert.equal(defaultProf.email, DEFAULT_USER_PROFILE.email);
  assert.equal(defaultProf.fullName, 'Даніїл Коваленко');
  assert.equal(defaultProf.classId, 'owner');
  assert.equal(defaultProf.telegramThreadId, 'tg-emp-1');

  const olenaProf = buildUserProfileFromLogin('olena.melnyk@pinta.ua');
  assert.equal(olenaProf.displayName, 'Олена');
  assert.equal(olenaProf.classId, 'sales_manager');
  assert.equal(olenaProf.telegram, '@olena_sales_pinta');

  const customEmailProf = buildUserProfileFromLogin('taras.koval@pinta.ua');
  assert.equal(customEmailProf.displayName, 'Taras');
  assert.equal(customEmailProf.email, 'taras.koval@pinta.ua');

  assert.deepEqual(extractDisplayAndInitial('Олена Мельник'), {
    displayName: 'Олена',
    initial: 'О',
  });

  const badValidation = validateUserProfileDraft({
    fullName: 'А',
    position: '',
    department: '',
    email: 'invalid-email',
    phone: '',
    telegram: '',
    city: '',
    birthDate: '',
    workSchedule: '',
    primaryOutlet: '',
    shiftStatus: 'На зміні',
  });
  assert.equal(badValidation.valid, false);
  if (!badValidation.valid) {
    assert.ok(badValidation.errors.fullName);
    assert.ok(badValidation.errors.position);
    assert.ok(badValidation.errors.email);
    assert.ok(badValidation.errors.phone);
  }

  const goodValidation = validateUserProfileDraft({
    fullName: '  Олена Мельник ',
    position: ' Старший менеджер B2B ',
    department: 'Продажі',
    email: ' olena@pinta.ua ',
    phone: '+380 67 111 22 33',
    telegram: '@olena_pinta',
    city: 'Одеса',
    birthDate: '21.08.1995',
    workSchedule: 'Пн–Пт · 09:00–18:00',
    primaryOutlet: 'Точка «Центр»',
    shiftStatus: 'На зміні',
  });
  assert.equal(goodValidation.valid, true);
  if (goodValidation.valid) {
    assert.equal(goodValidation.normalized.fullName, 'Олена Мельник');
    assert.equal(goodValidation.normalized.email, 'olena@pinta.ua');
  }
});

test('Employee classes enforce distinct screen access permissions', () => {
  assert.equal(canAccessScreen('owner', 'finance'), true);
  assert.equal(canAccessScreen('owner', 'settings'), true);

  assert.equal(canAccessScreen('sales_manager', 'leads'), true);
  assert.equal(canAccessScreen('sales_manager', 'chats'), true);
  assert.equal(canAccessScreen('sales_manager', 'assistant'), true);
  assert.equal(canAccessScreen('sales_manager', 'finance'), false);
  assert.equal(canAccessScreen('sales_manager', 'warehouse'), false);
  assert.equal(canAccessScreen('sales_manager', 'pos'), false);

  assert.equal(canAccessScreen('warehouse_keeper', 'warehouse'), true);
  assert.equal(canAccessScreen('warehouse_keeper', 'finance'), false);
  assert.equal(canAccessScreen('warehouse_keeper', 'leads'), false);

  assert.equal(canAccessScreen('cashier', 'pos'), true);
  assert.equal(canAccessScreen('cashier', 'orders'), false);
  assert.equal(canAccessScreen('cashier', 'finance'), false);

  assert.equal(canAccessScreen('accountant', 'finance'), true);
  assert.equal(canAccessScreen('accountant', 'errors'), true);
  assert.equal(canAccessScreen('accountant', 'pos'), false);
  assert.equal(canAccessScreen('accountant', 'leads'), false);
});

test('Each employee class computes distinct Home statistics and chart navigation targets', () => {
  const ctx = {
    orders: SEED_ORDERS,
    products: SEED_PRODUCTS,
    tasks: SEED_TASKS,
    posReceipts: SEED_POS_RECEIPTS,
  };

  const ownerStats = getClassHomeStats('owner', 'quarter', ctx);
  const salesStats = getClassHomeStats('sales_manager', 'quarter', ctx);
  const warehouseStats = getClassHomeStats('warehouse_keeper', 'quarter', ctx);
  const cashierStats = getClassHomeStats('cashier', 'quarter', ctx);
  const accountantStats = getClassHomeStats('accountant', 'quarter', ctx);

  assert.equal(ownerStats.kpis[0].valueText, '1\u2009810\u2009635 грн');
  assert.equal(salesStats.kpis[0].label, 'Мої продажі B2B');
  assert.equal(warehouseStats.kpis[0].label, 'Відвантажено розливу');
  assert.equal(cashierStats.kpis[0].label, 'Виторг зміни та мережі');
  assert.equal(accountantStats.kpis[0].label, 'Оплати на рахунок і касу');

  // Every class chart & panel target must stay inside its allowed screens
  for (const s of [ownerStats, salesStats, warehouseStats, cashierStats, accountantStats]) {
    assert.equal(s.kpis.length, 8);
    assert.equal(canAccessScreen(s.classId, s.chartTargetScreen), true);
    assert.equal(canAccessScreen(s.classId, s.panelTargetScreen), true);
  }

  // Month scaling produces different primary metrics than quarter
  const salesMonth = getClassHomeStats('sales_manager', 'month', ctx);
  assert.notEqual(salesMonth.kpis[0].valueText, salesStats.kpis[0].valueText);

  // All-classes summary builds rows for every class
  const summary = getAllClassesSummaryStats('quarter', ctx);
  assert.equal(summary.length, 5);
});
