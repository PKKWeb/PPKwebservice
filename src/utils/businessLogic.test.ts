import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCurrencyUk, formatNumberUk, formatQtyUk } from './formatters';
import {
  applyShipmentStockTransfer,
  applyStoreTransferStock,
  buildUserProfileFromLogin,
  calculatePosCartTotal,
  canAccessScreen,
  canAssignTaskToLocation,
  canCompleteShipment,
  computeFinanceAnalytics,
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
  RETAIL_OUTLETS,
  resolveLoginUser,
  resolvePosOutletForUser,
  validateStoreTransfer,
  validateUserProfileDraft,
} from './businessLogic';
import { EMPLOYEE_CLASSES, SEED_EMPLOYEES } from '../data/employeesData';
import {
  SEED_FINANCE_OPS,
  SEED_ORDERS,
  SEED_POS_RECEIPTS,
  SEED_PRODUCTS,
  SEED_RECEIPTS,
  SEED_SHIPMENTS,
  SEED_STORE_TRANSFERS,
  SEED_TASKS,
} from '../data/seedData';
import { getTodayIso } from './dateUtils';
import type {
  CrmTask,
  FinanceOperation,
  Lead,
  Order,
  PosReceipt,
  Product,
  StoreTransfer,
  WarehouseShipment,
} from '../types/crm';

test('Ukrainian number and currency formatting uses thin space and comma decimal', () => {
  assert.equal(formatCurrencyUk(1810635), '1\u2009810\u2009635 грн');
  assert.equal(formatCurrencyUk(36742.5, 2), '36\u2009742,50 грн');
  assert.equal(formatNumberUk(1246.67, 2), '1\u2009246,67');
  assert.equal(formatQtyUk(0.8, 'кг'), '0,8 кг');
});

test('Kanban boards are populated with valid demo data while POS/finance ledger seeds stay clean', () => {
  assert.equal(SEED_POS_RECEIPTS.length, 0);
  assert.equal(SEED_FINANCE_OPS.length, 0);
  assert.equal(SEED_RECEIPTS.length, 0);

  assert.ok(SEED_ORDERS.length >= 8);
  assert.ok(SEED_STORE_TRANSFERS.length >= 6);
  assert.ok(SEED_SHIPMENTS.length >= 4);
  assert.ok(SEED_TASKS.length >= 8);

  // Every seeded inter-store transfer strictly moves between two different retail shops (no warehouse)
  for (const tr of SEED_STORE_TRANSFERS) {
    assert.ok(RETAIL_OUTLETS.includes(tr.fromOutlet));
    assert.ok(RETAIL_OUTLETS.includes(tr.toOutlet));
    assert.notEqual(tr.fromOutlet, tr.toOutlet);
    assert.ok(tr.items.length > 0);
  }

  // Pure dashboard metrics with empty context remain strictly zero
  const quarter = getDashboardMetricsForPeriod('quarter');
  assert.equal(quarter.revenue, 0);
  assert.equal(quarter.ordersCount, 0);
  assert.equal(quarter.netProfit, 0);
  assert.equal(quarter.weeklyBars.length, 11);
  assert.ok(quarter.weeklyBars.every((b) => b.value === 0));

  const zeroHome = getClassHomeStats('owner', 'quarter', {
    orders: [],
    products: SEED_PRODUCTS,
    tasks: [],
    posReceipts: [],
    transfers: [],
  });
  assert.equal(zeroHome.kpis[0].valueText, '0 грн');
});

test('Inter-store transfers move stock strictly between retail outlets without touching main warehouse', () => {
  const products: Product[] = [
    {
      id: 'p-1',
      name: 'Крафтовий IPA (розлив)',
      category: 'Пиво розливне',
      unit: 'л',
      packDescription: 'Кега 30 л',
      packSize: 30,
      price: 96,
      costPrice: 58,
      code1C: 'ПВ-003',
      barcode: '482000112203',
      zone: 'Холодна зона A',
      minStock: 15,
      stockWarehouse: 240,
      stockCenter: 25,
      stockPrivoz: 30,
      stockTairova: 10,
    },
  ];

  // Validation rejects same outlet and warehouse as sender/receiver
  assert.equal(
    validateStoreTransfer({
      fromOutlet: 'Точка «Центр»',
      toOutlet: 'Точка «Центр»',
      items: [{ productId: 'p-1', qty: 5 }],
    }).ok,
    false
  );
  assert.equal(
    validateStoreTransfer({
      fromOutlet: 'Головний склад',
      toOutlet: 'Точка «Таїрова»',
      items: [{ productId: 'p-1', qty: 5 }],
    }).ok,
    false
  );

  const transfer: StoreTransfer = {
    id: 'tr-test',
    number: 'ПМ-999',
    date: getTodayIso(),
    isoDate: getTodayIso(),
    fromOutlet: 'Точка «Привоз»',
    toOutlet: 'Точка «Таїрова»',
    stage: 'in_transit',
    requestedBy: 'Тетяна Мороз',
    courier: 'Кур’єр Олег',
    items: [{ id: 'ti-1', productId: 'p-1', productName: 'Крафтовий IPA (розлив)', qty: 10, unit: 'л' }],
    stockApplied: false,
  };

  const afterMove = applyStoreTransferStock(products, transfer);
  assert.equal(afterMove[0].stockWarehouse, 240); // Warehouse untouched!
  assert.equal(afterMove[0].stockCenter, 25); // Unrelated shop untouched!
  assert.equal(afterMove[0].stockPrivoz, 20); // Subtracted 10
  assert.equal(afterMove[0].stockTairova, 20); // Added 10

  // Idempotent when stockApplied === true
  const afterSecondApply = applyStoreTransferStock(afterMove, { ...transfer, stockApplied: true });
  assert.equal(afterSecondApply[0].stockPrivoz, 20);
  assert.equal(afterSecondApply[0].stockTairova, 20);
});

test('computeFinanceAnalytics aggregates approved operations and excludes DECLINED terminal transactions from revenue', () => {
  const todayIso = getTodayIso();
  const posReceipts: PosReceipt[] = [
    {
      id: 'POSREC-1',
      receiptId: 'POSREC-1',
      number: 1,
      outlet: 'Точка «Центр»',
      date: todayIso,
      isoDate: todayIso,
      time: '12:00',
      items: [{ productId: 'prod-1', name: 'Львівське світле (розлив)', unit: 'л', price: 62, qty: 2 }],
      total: 124,
      paymentMethod: 'Картка',
      exportedTo1C: false,
      offlineSaved: true,
    },
  ];
  const ops: FinanceOperation[] = [
    {
      id: 'TX-1',
      transactionId: 'TX-1',
      receiptId: 'POSREC-1',
      terminalStatus: 'APPROVED',
      date: todayIso,
      isoDate: todayIso,
      document: 'Чек №1',
      counterparty: 'Роздріб · Точка «Центр»',
      type: 'Дохід',
      method: 'Картка',
      amount: 124,
      exported1C: false,
    },
    {
      id: 'TXD-1',
      transactionId: 'TXD-1',
      receiptId: null,
      terminalStatus: 'DECLINED',
      date: todayIso,
      isoDate: todayIso,
      document: 'Відмова INV-1',
      counterparty: 'Термінал',
      type: 'Дохід',
      method: 'Картка',
      amount: 350,
      exported1C: false,
    },
  ];

  const report = computeFinanceAnalytics({
    orders: [],
    posReceipts,
    operations: ops,
    leads: [],
    products: SEED_PRODUCTS,
    fromIso: todayIso,
    toIso: todayIso,
  });

  assert.equal(report.revenue, 124);
  assert.equal(report.receiptsCount, 1);
  assert.equal(report.cardTotal, 124);
  assert.equal(report.declinedCount, 1);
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
    number: '№1',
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

test('Lead to order creation preserves channel, estimate, and today ISO date', () => {
  const lead: Lead = {
    id: 'l-1',
    channel: 'Viber',
    date: '15.12',
    clientName: 'Артем Коваль',
    phone: '+380 67 718 14 63',
    need: 'Розлив Львівське світле 10 л, вобла 1,5 кг',
    stage: 'new',
    tasksCount: 1,
    estimatedAmount: 1580,
  };

  const order = createOrderFromLeadData(lead, [], 1);
  assert.equal(order.number, '№1');
  assert.equal(order.source, 'Viber');
  assert.equal(order.amount, 1580);
  assert.equal(order.stage, 'new');
  assert.equal(order.isoDate, getTodayIso());
});

test('1C CSV export formats Ukrainian headers and semicolon columns', () => {
  const receipts: PosReceipt[] = [
    {
      id: 'rec-1',
      number: 1,
      outlet: 'Точка «Центр»',
      date: '15.12.2026',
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
  assert.ok(csv.includes('1;Точка «Центр»;"Львівське світле (розлив)";1,5;л;62,00;93,00;Готівка'));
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
});

test('Employee classes enforce distinct screen access permissions and cashier tab order', () => {
  assert.equal(canAccessScreen('owner', 'finance'), true);
  assert.equal(canAccessScreen('owner', 'settings'), true);
  assert.equal(canAccessScreen('owner', 'transfers'), true);
  assert.equal(canAccessScreen('warehouse_keeper', 'finance'), false);
  assert.equal(canAccessScreen('warehouse_keeper', 'transfers'), true);
  assert.equal(canAccessScreen('cashier', 'pos'), true);
  assert.equal(canAccessScreen('cashier', 'transfers'), true);
  assert.equal(canAccessScreen('cashier', 'orders'), false);
  assert.equal(canAccessScreen('accountant', 'finance'), true);
  assert.equal(canAccessScreen('accountant', 'pos'), false);

  const cashierNav = getOrderedMainNavIds('cashier', EMPLOYEE_CLASSES.cashier.allowedScreens);
  assert.equal(cashierNav[0], 'pos');
  assert.equal(cashierNav[1], 'home');
  assert.equal(cashierNav[2], 'transfers');

  const cashier = SEED_EMPLOYEES.find((e) => e.employeeId === 'emp-6')!;
  assert.equal(getDefaultScreenForUser(cashier), 'pos');
  assert.equal(getDefaultScreenForUser(DEFAULT_USER_PROFILE), 'home');
});

test('Cashiers have one account per location and cannot record sales for other locations', () => {
  const cashiers = SEED_EMPLOYEES.filter((e) => e.classId === 'cashier');
  assert.equal(cashiers.length, 3);
  assert.deepEqual(
    cashiers.map((c) => c.assignedOutlet),
    ['Точка «Центр»', 'Точка «Таїрова»', 'Точка «Привоз»']
  );

  const tairovaCashier = cashiers.find((c) => c.assignedOutlet === 'Точка «Таїрова»')!;
  assert.equal(resolvePosOutletForUser(tairovaCashier, 'Точка «Центр»'), 'Точка «Таїрова»');
  assert.equal(resolvePosOutletForUser(DEFAULT_USER_PROFILE, 'Точка «Привоз»'), 'Точка «Привоз»');
});

test('Live sales, orders, and tasks vary strictly by location and update KPI sparklines dynamically', () => {
  const todayIso = getTodayIso();
  const sampleOrders: Order[] = [
    {
      id: 'ord-1',
      number: '№1',
      date: todayIso,
      isoDate: todayIso,
      readinessDate: todayIso,
      clientId: 'cl-1',
      clientName: 'Паб «Шкіпер»',
      stage: 'new',
      progress: 9,
      amount: 2400,
      debtAmount: 2400,
      paymentStatus: 'unpaid',
      source: 'Telegram',
      deliveryMethod: 'Кур’єр',
      city: 'Одеса',
      address: 'вул. Дерибасівська, 12',
      recipient: 'Андрій',
      phone: '+380 67 000 00 01',
      tags: [],
      highlighted: true,
      lines: [{ productId: 'prod-1', productName: 'Львівське світле (розлив)', qty: 20, unit: 'л', price: 62 }],
      comments: [],
      warehouseSteps: { checkCount: 1, pickCount: 0, packingDone: false },
    },
  ];
  const sampleReceipts: PosReceipt[] = [
    {
      id: 'pos-1',
      number: 1,
      outlet: 'Точка «Центр»',
      date: todayIso,
      isoDate: todayIso,
      time: '10:00',
      items: [{ productId: 'prod-1', name: 'Львівське світле (розлив)', unit: 'л', price: 62, qty: 5 }],
      total: 310,
      paymentMethod: 'Готівка',
      exportedTo1C: false,
      offlineSaved: true,
    },
    {
      id: 'pos-2',
      number: 2,
      outlet: 'Точка «Таїрова»',
      date: todayIso,
      isoDate: todayIso,
      time: '11:00',
      items: [{ productId: 'prod-8', name: 'Вобла в’ялена', unit: '50 г', price: 32, qty: 20 }],
      total: 640,
      paymentMethod: 'Картка',
      exportedTo1C: false,
      offlineSaved: true,
    },
  ];
  const sampleTasks: CrmTask[] = [
    {
      id: 't-1',
      title: 'Прийняти кеги',
      clientName: 'Точка «Таїрова»',
      tag: 'Поставка',
      dueLabel: 'Сьогодні · 12:00',
      dueDateIso: todayIso,
      dueTime: '12:00',
      isOverdue: false,
      isToday: true,
      isManual: true,
      priority: 'medium',
      completed: false,
      location: 'Точка «Таїрова»',
      assignedBy: 'Даніїл Коваленко',
      assignedByRole: 'Керівник',
      assigneeEmployeeId: 'emp-6',
    },
    {
      id: 't-2',
      title: 'Перевірити тиск СО2',
      clientName: 'Точка «Привоз»',
      tag: 'Сервіс',
      dueLabel: 'Сьогодні · 13:00',
      dueDateIso: todayIso,
      dueTime: '13:00',
      isOverdue: false,
      isToday: true,
      isManual: true,
      priority: 'high',
      completed: false,
      location: 'Точка «Привоз»',
      assignedBy: 'Даніїл Коваленко',
      assignedByRole: 'Керівник',
      assigneeEmployeeId: 'emp-7',
    },
  ];

  const ctx = {
    orders: sampleOrders,
    products: SEED_PRODUCTS,
    tasks: sampleTasks,
    posReceipts: sampleReceipts,
  };

  const centerStats = getClassHomeStats('cashier', 'quarter', {
    ...ctx,
    userOutlet: 'Точка «Центр»',
  });
  const tairovaStats = getClassHomeStats('cashier', 'quarter', {
    ...ctx,
    userOutlet: 'Точка «Таїрова»',
  });

  assert.equal(centerStats.kpis[0].valueText, '310 грн');
  assert.equal(tairovaStats.kpis[0].valueText, '640 грн');

  const locStats = getLocationComparisonStats('quarter', ctx);
  assert.equal(locStats.length, 4);

  const tairovaCashier = SEED_EMPLOYEES.find((e) => e.assignedOutlet === 'Точка «Таїрова»')!;
  const tairovaTasks = filterTasksForUserLocation(sampleTasks, tairovaCashier);
  assert.equal(tairovaTasks.length, 1);
  assert.equal(tairovaTasks[0].location, 'Точка «Таїрова»');

  assert.equal(canAssignTaskToLocation(DEFAULT_USER_PROFILE, 'Точка «Таїрова»'), true);
  assert.equal(canAssignTaskToLocation(tairovaCashier, 'Точка «Центр»'), false);

  const ownerStats = getClassHomeStats('owner', 'quarter', ctx);
  assert.equal(ownerStats.kpis[0].valueText, '3\u2009350 грн');
  assert.equal(getAllClassesSummaryStats('quarter', ctx).length, 5);
  for (const s of [ownerStats, centerStats, tairovaStats]) {
    assert.equal(s.kpis.length, 8);
    assert.equal(canAccessScreen(s.classId, s.chartTargetScreen), true);
  }
});
