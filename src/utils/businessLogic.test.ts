import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCurrencyUk, formatNumberUk, formatQtyUk } from './formatters';
import {
  applyShipmentStockTransfer,
  calculatePosCartTotal,
  canCompleteShipment,
  createOrderFromLeadData,
  exportReceiptsTo1CCsv,
  getDashboardMetricsForPeriod,
  resolveLoginUser,
} from './businessLogic';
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
