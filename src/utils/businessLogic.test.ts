import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCurrencyUk, formatNumberUk, formatQtyUk } from './formatters';
import {
  applyShipmentStockTransfer,
  buildUserProfileFromLogin,
  calculatePosCartTotal,
  canAccessScreen,
  canAssignTaskToLocation,
  canCompleteShipment,
  createOrderFromLeadData,
  DEFAULT_USER_PROFILE,
  exportReceiptsTo1CCsv,
  extractDisplayAndInitial,
  filterTasksForUserLocation,
  getAllClassesSummaryStats,
  getClassHomeStats,
  getDashboardMetricsForPeriod,
  getDefaultScreenForUser,
  getLocationComparisonStats,
  getOrderedMainNavIds,
  resolveLoginUser,
  resolvePosOutletForUser,
  validateUserProfileDraft,
} from './businessLogic';
import { EMPLOYEE_CLASSES, SEED_EMPLOYEES } from '../data/employeesData';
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

test('POS cart calculation handles fractional litres, kg, and 50g snack portions accurately', () => {
  const total = calculatePosCartTotal([
    { productId: 'p1', name: 'Львівське світле (розлив)', unit: 'л', price: 62, qty: 1.5 },
    { productId: 'p2', name: 'Вобла в’ялена', unit: 'кг', price: 640, qty: 0.5 },
  ]);
  assert.equal(total, 413);

  assert.equal(formatQtyUk(10, '50 г'), '500 г');
  assert.equal(formatQtyUk(1, '50 г'), '50 г');

  const snack50gTotal = calculatePosCartTotal([
    { productId: 'prod-1', name: 'Львівське світле (розлив)', unit: 'л', price: 62, qty: 1.5 },
    { productId: 'prod-8', name: 'Вобла в’ялена', unit: '50 г', price: 32, qty: 10 },
  ]);
  assert.equal(snack50gTotal, 413);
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
    clientName: 'Артем Коваль',
    phone: '+380 67 718 14 63',
    need: 'Розлив Львівське світле 10 л, вобла 1,5 кг',
    stage: 'new',
    tasksCount: 1,
    estimatedAmount: 1580,
  };

  const order = createOrderFromLeadData(lead, [], 1965);
  assert.equal(order.number, '№1965');
  assert.equal(order.source, 'Viber');
  assert.equal(order.amount, 1580);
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
  assert.deepEqual(resolveLoginUser('оксана'), { displayName: 'Оксана', initial: 'О' });
  assert.deepEqual(resolveLoginUser('taras.koval@pinta.ua'), { displayName: 'Taras', initial: 'T' });
});

test('User profile login mapping resolves roster employees and custom emails accurately', () => {
  const defaultProf = buildUserProfileFromLogin('');
  assert.equal(defaultProf.email, DEFAULT_USER_PROFILE.email);
  assert.equal(defaultProf.fullName, 'Даніїл Коваленко');
  assert.equal(defaultProf.classId, 'owner');
  assert.equal(defaultProf.telegramThreadId, 'tg-emp-1');

  const maksymProf = buildUserProfileFromLogin('maksym.boiko@pinta.ua');
  assert.equal(maksymProf.displayName, 'Максим');
  assert.equal(maksymProf.classId, 'warehouse_keeper');
  assert.equal(maksymProf.telegram, '@maksym_sklad_pinta');

  const tairovaCashier = buildUserProfileFromLogin('tetiana.moroz@pinta.ua');
  assert.equal(tairovaCashier.classId, 'cashier');
  assert.equal(tairovaCashier.assignedOutlet, 'Точка «Таїрова»');

  const customEmailProf = buildUserProfileFromLogin('taras.koval@pinta.ua');
  assert.equal(customEmailProf.displayName, 'Taras');
  assert.equal(customEmailProf.email, 'taras.koval@pinta.ua');

  assert.deepEqual(extractDisplayAndInitial('Оксана Коваль'), {
    displayName: 'Оксана',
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
    fullName: '  Оксана Коваль ',
    position: ' Касир роздрібної точки ',
    department: 'Роздрібна мережа',
    email: ' oksana@pinta.ua ',
    phone: '+380 67 111 22 33',
    telegram: '@oksana_pinta',
    city: 'Одеса',
    birthDate: '21.08.1995',
    workSchedule: 'Пн–Пт · 09:00–18:00',
    primaryOutlet: 'Точка «Центр»',
    shiftStatus: 'На зміні',
  });
  assert.equal(goodValidation.valid, true);
  if (goodValidation.valid) {
    assert.equal(goodValidation.normalized.fullName, 'Оксана Коваль');
    assert.equal(goodValidation.normalized.email, 'oksana@pinta.ua');
  }
});

test('Employee classes enforce distinct screen access permissions and cashier tab order', () => {
  assert.equal(canAccessScreen('owner', 'finance'), true);
  assert.equal(canAccessScreen('owner', 'settings'), true);
  assert.equal(canAccessScreen('owner', 'leads'), true);
  assert.equal(canAccessScreen('owner', 'chats'), true);
  assert.equal(canAccessScreen('owner', 'assistant'), true);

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

  // Cashiers must have Каса ('pos') as 1st tab and Головна ('home') as 2nd tab
  const cashierNav = getOrderedMainNavIds('cashier', EMPLOYEE_CLASSES.cashier.allowedScreens);
  assert.equal(cashierNav[0], 'pos');
  assert.equal(cashierNav[1], 'home');

  const ownerNav = getOrderedMainNavIds('owner', EMPLOYEE_CLASSES.owner.allowedScreens);
  assert.equal(ownerNav[0], 'home');

  const cashier = SEED_EMPLOYEES.find((e) => e.employeeId === 'emp-6')!;
  assert.equal(getDefaultScreenForUser(cashier), 'pos');
  assert.equal(getDefaultScreenForUser(DEFAULT_USER_PROFILE), 'home');
});

test('Cashiers have one account per location and cannot record sales for other locations', () => {
  const cashiers = SEED_EMPLOYEES.filter((e) => e.classId === 'cashier');
  assert.equal(cashiers.length, 3);
  const assignedOutlets = cashiers.map((c) => c.assignedOutlet);
  assert.deepEqual(assignedOutlets, ['Точка «Центр»', 'Точка «Таїрова»', 'Точка «Привоз»']);

  const tairovaCashier = cashiers.find((c) => c.assignedOutlet === 'Точка «Таїрова»')!;
  const privozCashier = cashiers.find((c) => c.assignedOutlet === 'Точка «Привоз»')!;

  // Attempting to record a sale for Центр while logged in as Таїрова enforces Таїрова
  assert.equal(resolvePosOutletForUser(tairovaCashier, 'Точка «Центр»'), 'Точка «Таїрова»');
  assert.equal(resolvePosOutletForUser(privozCashier, 'Точка «Таїрова»'), 'Точка «Привоз»');

  // Owner can choose any outlet
  assert.equal(resolvePosOutletForUser(DEFAULT_USER_PROFILE, 'Точка «Привоз»'), 'Точка «Привоз»');
});

test('Statistics and tasks vary strictly by location and respect assignment permissions', () => {
  const ctx = {
    orders: SEED_ORDERS,
    products: SEED_PRODUCTS,
    tasks: SEED_TASKS,
    posReceipts: SEED_POS_RECEIPTS,
  };

  const centerStats = getClassHomeStats('cashier', 'quarter', {
    ...ctx,
    userOutlet: 'Точка «Центр»',
  });
  const tairovaStats = getClassHomeStats('cashier', 'quarter', {
    ...ctx,
    userOutlet: 'Точка «Таїрова»',
  });
  const privozStats = getClassHomeStats('cashier', 'quarter', {
    ...ctx,
    userOutlet: 'Точка «Привоз»',
  });

  assert.equal(centerStats.activeLocation, 'Точка «Центр»');
  assert.equal(tairovaStats.activeLocation, 'Точка «Таїрова»');
  assert.equal(privozStats.activeLocation, 'Точка «Привоз»');
  assert.notEqual(centerStats.kpis[0].valueText, tairovaStats.kpis[0].valueText);
  assert.notEqual(tairovaStats.kpis[0].valueText, privozStats.kpis[0].valueText);

  const locStats = getLocationComparisonStats('quarter', ctx);
  assert.equal(locStats.length, 4);
  assert.notEqual(locStats[0].headlineMetric, locStats[1].headlineMetric);

  // Tasks vary by location
  const tairovaCashier = SEED_EMPLOYEES.find((e) => e.assignedOutlet === 'Точка «Таїрова»')!;
  const privozCashier = SEED_EMPLOYEES.find((e) => e.assignedOutlet === 'Точка «Привоз»')!;

  const tairovaTasks = filterTasksForUserLocation(SEED_TASKS, tairovaCashier);
  const privozTasks = filterTasksForUserLocation(SEED_TASKS, privozCashier);

  assert.ok(tairovaTasks.length > 0);
  assert.ok(privozTasks.length > 0);
  assert.ok(tairovaTasks.every((t) => t.location === 'Точка «Таїрова»'));
  assert.ok(privozTasks.every((t) => t.location === 'Точка «Привоз»'));

  // Assignment rules: supervisor can assign anywhere; cashier only to own outlet
  assert.equal(canAssignTaskToLocation(DEFAULT_USER_PROFILE, 'Точка «Таїрова»'), true);
  assert.equal(canAssignTaskToLocation(DEFAULT_USER_PROFILE, 'Точка «Привоз»'), true);
  assert.equal(canAssignTaskToLocation(tairovaCashier, 'Точка «Таїрова»'), true);
  assert.equal(canAssignTaskToLocation(tairovaCashier, 'Точка «Центр»'), false);
});

test('Each employee class computes distinct Home statistics and chart navigation targets', () => {
  const ctx = {
    orders: SEED_ORDERS,
    products: SEED_PRODUCTS,
    tasks: SEED_TASKS,
    posReceipts: SEED_POS_RECEIPTS,
  };

  const ownerStats = getClassHomeStats('owner', 'quarter', ctx);
  const warehouseStats = getClassHomeStats('warehouse_keeper', 'quarter', ctx);
  const cashierStats = getClassHomeStats('cashier', 'quarter', {
    ...ctx,
    userOutlet: 'Точка «Центр»',
  });
  const accountantStats = getClassHomeStats('accountant', 'quarter', ctx);

  assert.equal(ownerStats.kpis[0].valueText, '1\u2009810\u2009635 грн');
  assert.equal(warehouseStats.kpis[0].label, 'Відвантажено розливу');
  assert.ok(cashierStats.kpis[0].label.includes('Виторг'));
  assert.equal(accountantStats.kpis[0].label, 'Оплати на рахунок і касу');

  // Every class chart & panel target must stay inside its allowed screens
  for (const s of [ownerStats, warehouseStats, cashierStats, accountantStats]) {
    assert.equal(s.kpis.length, 8);
    assert.equal(canAccessScreen(s.classId, s.chartTargetScreen), true);
    assert.equal(canAccessScreen(s.classId, s.panelTargetScreen), true);
  }

  // Month scaling produces different primary metrics than quarter
  const warehouseMonth = getClassHomeStats('warehouse_keeper', 'month', ctx);
  assert.notEqual(warehouseMonth.kpis[0].valueText, warehouseStats.kpis[0].valueText);

  // All-classes summary builds rows for every class
  const summary = getAllClassesSummaryStats('quarter', ctx);
  assert.equal(summary.length, 4);
});

test('KPI sparklines reflect real period bars, count totals, and live outlet POS receipts', () => {
  const ctx = {
    orders: SEED_ORDERS,
    products: SEED_PRODUCTS,
    tasks: SEED_TASKS,
    posReceipts: SEED_POS_RECEIPTS,
  };

  const quarterOwner = getClassHomeStats('owner', 'quarter', ctx);
  const weekOwner = getClassHomeStats('owner', 'week', ctx);

  // KPI 0 sparkline matches chartBars exactly
  assert.deepEqual(
    quarterOwner.kpis[0].sparkline,
    quarterOwner.chartBars.map((b) => b.value)
  );
  assert.equal(
    quarterOwner.kpis[0].sparklinePoints?.[0].label,
    quarterOwner.chartBars[0].label
  );

  // KPI 2 (Замовлень) distributed points sum to exact period order count (65)
  const quarterOrdersSum = (quarterOwner.kpis[2].sparkline ?? []).reduce((a, b) => a + b, 0);
  assert.equal(quarterOrdersSum, 65);
  const weekOrdersSum = (weekOwner.kpis[2].sparkline ?? []).reduce((a, b) => a + b, 0);
  assert.equal(weekOrdersSum, 14);

  // Adding a POS receipt at Таїрова updates Таїрова KPI 0 sparkline final point and check sum
  const baseTairova = getClassHomeStats('cashier', 'quarter', {
    ...ctx,
    userOutlet: 'Точка «Таїрова»',
  });
  const newReceipt: PosReceipt = {
    id: 'rec-extra-test',
    number: 999,
    outlet: 'Точка «Таїрова»',
    date: '08.12.2026',
    time: '16:10',
    items: [{ productId: 'p1', name: 'Львівське світле (розлив)', unit: 'л', price: 62, qty: 10 }],
    total: 620,
    paymentMethod: 'Картка',
    exportedTo1C: false,
    offlineSaved: true,
  };
  const updatedTairova = getClassHomeStats('cashier', 'quarter', {
    ...ctx,
    posReceipts: [newReceipt, ...SEED_POS_RECEIPTS],
    userOutlet: 'Точка «Таїрова»',
  });

  const baseLastRev = baseTairova.kpis[0].sparkline!.at(-1)!;
  const updatedLastRev = updatedTairova.kpis[0].sparkline!.at(-1)!;
  assert.equal(updatedLastRev - baseLastRev, 620);

  const baseChecksSum = baseTairova.kpis[2].sparkline!.reduce((a, b) => a + b, 0);
  const updatedChecksSum = updatedTairova.kpis[2].sparkline!.reduce((a, b) => a + b, 0);
  assert.equal(updatedChecksSum - baseChecksSum, 1);
});

