import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildXReportSummary,
  enqueueOfflineItem,
  getReceiptPaymentSplit,
  markOfflineAttemptFailed,
  removeOfflineItem,
} from './posOfflineQueue.ts';
import {
  matchStatementRowsToZReports,
  parse1CImportContent,
  parseBankStatementCsv,
} from './bankStatementParser.ts';
import { DEFAULT_FOP_ENTITY_CONFIG } from '../data/fop3SeedData.ts';
import type { PosReceipt, Product, ZReportRecord } from '../types/crm.ts';

const sampleProduct: Product = {
  id: 'p-beer',
  name: 'Хмільний Бриз',
  category: 'Пиво розливне',
  unit: 'л',
  packDescription: 'кег 30 л',
  packSize: 30,
  price: 100,
  costPrice: 50,
  code1C: 'BR-01',
  barcode: '482000000001',
  uktzedCode: '2203000100',
  isExcise: true,
  zone: 'A1',
  minStock: 10,
  stockWarehouse: 100,
  stockCenter: 30,
  stockPrivoz: 30,
  stockTairova: 30,
};

test('getReceiptPaymentSplit handles cash, card, split, and return receipts accurately', () => {
  const base: PosReceipt = {
    id: 'r1',
    number: 1,
    outlet: 'Точка «Центр»',
    date: '22.12',
    time: '12:00',
    items: [{ productId: 'p-beer', name: 'Хмільний Бриз', unit: 'л', price: 100, qty: 3 }],
    total: 300,
    paymentMethod: 'Комбінована',
    splitCashAmount: 120,
    splitCardAmount: 180,
    exportedTo1C: false,
    offlineSaved: true,
  };
  assert.deepEqual(getReceiptPaymentSplit(base), { cashAmount: 120, cardAmount: 180 });
  assert.deepEqual(getReceiptPaymentSplit({ ...base, isReturn: true }), {
    cashAmount: -120,
    cardAmount: -180,
  });
});

test('buildXReportSummary computes net sales, split count, returns, and drawer cash', () => {
  const saleSplit: PosReceipt = {
    id: 'r1',
    number: 1,
    outlet: 'Точка «Центр»',
    date: '22.12',
    time: '10:00',
    items: [{ productId: 'p-beer', name: 'Хмільний Бриз', unit: 'л', price: 100, qty: 5 }],
    total: 500,
    paymentMethod: 'Комбінована',
    splitCashAmount: 200,
    splitCardAmount: 300,
    exportedTo1C: false,
    offlineSaved: true,
    syncStatus: 'pending',
  };
  const refundCash: PosReceipt = {
    id: 'r2',
    number: 2,
    outlet: 'Точка «Центр»',
    date: '22.12',
    time: '11:00',
    items: [{ productId: 'p-beer', name: 'Хмільний Бриз', unit: 'л', price: 100, qty: 1 }],
    total: 100,
    paymentMethod: 'Готівка',
    isReturn: true,
    exportedTo1C: false,
    offlineSaved: true,
  };

  const summary = buildXReportSummary({
    outlet: 'Точка «Центр»',
    receipts: [saleSplit, refundCash],
    products: [sampleProduct],
    fopConfig: DEFAULT_FOP_ENTITY_CONFIG,
    serviceInCash: 1000,
    serviceOutCash: 50,
  });

  assert.equal(summary.salesCount, 1);
  assert.equal(summary.splitSalesCount, 1);
  assert.equal(summary.returnsCount, 1);
  assert.equal(summary.cashSalesGross, 200);
  assert.equal(summary.cardSalesGross, 300);
  assert.equal(summary.returnsCashGross, 100);
  assert.equal(summary.netSalesGross, 400);
  assert.equal(summary.expectedCashInDrawer, 1050);
  assert.equal(summary.pendingSyncCount, 1);
});

test('offline queue enqueue, retry failure mark, and remove work deterministically', () => {
  const item = {
    id: 'q1',
    receiptId: 'rc-1',
    outlet: 'Точка «Центр»' as const,
    items: [],
    paymentMethod: 'Готівка' as const,
    total: 150,
    createdAtIso: '2026-12-22T10:00:00Z',
  };
  let queue = enqueueOfflineItem([], item);
  queue = enqueueOfflineItem(queue, item);
  assert.equal(queue.length, 1);

  queue = markOfflineAttemptFailed(queue, 'rc-1', 'Offline');
  assert.equal(queue[0].attempts, 1);
  assert.equal(queue[0].lastError, 'Offline');

  queue = removeOfflineItem(queue, 'rc-1');
  assert.equal(queue.length, 0);
});

test('parseBankStatementCsv detects PUMB/IBAN statements and matches Z-reports accurately', () => {
  const csv = [
    'Дата;Сума;Комісія еквайрингу;Призначення платежу',
    '22.12.2026;987,00;13,00;ПУМБ еквайринг точка Центр',
    '21.12.2026;490,00;10,00;ПУМБ еквайринг точка Таїрова',
  ].join('\n');

  const parsed = parseBankStatementCsv(csv, 1.3);
  assert.equal(parsed.format, 'pumb');
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].amountUah, 987);
  assert.equal(parsed.rows[0].feeUah, 13);

  const zReports: ZReportRecord[] = [
    {
      id: 'z1',
      outlet: 'Точка «Центр»',
      fopRnokpp: '1234567890',
      katottgCode: 'UA51100270010076757',
      prroFiscalNumber: '4000001',
      fiscalZNumber: 'Z-101',
      shiftDateIso: '2026-12-22',
      openedAtIso: '2026-12-22T09:00:00Z',
      closedAtIso: '2026-12-22T22:00:00Z',
      closedByEmployeeId: 'emp-1',
      closedByName: 'Олена',
      receiptsCount: 10,
      returnsCount: 0,
      cashSalesGross: 500,
      cardTerminalGross: 1000,
      totalSalesGross: 1500,
      returnsCashGross: 0,
      returnsCardGross: 0,
      totalReturnsGross: 0,
      exciseSalesGross: 1000,
      exciseBaseAmount: 952.38,
      exciseTax5Amount: 47.62,
      nonExciseSalesGross: 500,
      singleTaxIncomeBase: 1500,
      vatAmount: 0,
      serviceInCash: 0,
      serviceOutCash: 0,
      offlineModeUsed: false,
      offlineHoursInShift: 0,
      reconciliationStatus: 'pending',
      payloadSha256: 'abc',
      retentionUntilIso: '2031-12-22',
      immutable: true,
    },
  ];

  const matches = matchStatementRowsToZReports(parsed.rows, zReports);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].status, 'matched');
  assert.equal(matches[0].statementRow?.amountUah, 987);
});

test('parse1CImportContent parses JSON and CSV 1C exchange files', () => {
  const jsonRes = parse1CImportContent(
    JSON.stringify([{ document: 'ПН-01', counterparty: 'ТОВ Бровар', amount: 4200, type: 'Витрата', method: 'Рахунок' }]),
    'exchange.json'
  );
  assert.equal(jsonRes.operations.length, 1);
  assert.equal(jsonRes.operations[0].type, 'Витрата');
  assert.equal(jsonRes.operations[0].amount, 4200);

  const csvRes = parse1CImportContent(
    'Дата;Документ;Контрагент;Тип;Оплата;Сума\n22.12.2026;ПП-77;ФОП Іваненко;Дохід;Картка;1550,50',
    'ops.csv'
  );
  assert.equal(csvRes.operations.length, 1);
  assert.equal(csvRes.operations[0].method, 'Картка');
  assert.equal(csvRes.operations[0].amount, 1550.5);
});
