import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDmCashOpPayload,
  buildDmOpenShiftPayload,
  buildDmReturnReceiptPayload,
  buildDmSaleReceiptPayload,
  buildDmStatusPayload,
  buildDmTerminalPayPayload,
  buildDmTerminalRefundPayload,
  buildDmXReportPayload,
  buildDmZReportPayload,
  classifyDmFetchError,
  createDefaultVchasnoOutletConfig,
  dmCashOperation,
  dmCheckShiftStatus,
  dmCloseShiftZReport,
  dmFiscalizeReturnReceipt,
  dmFiscalizeSaleReceipt,
  dmOpenShift,
  dmPayOnTerminal,
  dmRunXReport,
  extractDmPrintStatus,
  formatDmDeviceError,
  normalizeVchasnoBaseUrl,
  parseDmDevicesResponse,
  resetEmulatorStateForTest,
  resolveDmExecuteUrl,
  toKopecks,
} from './vchasnoDeviceManager.ts';
import type { PosCartItem, Product } from '../types/crm.ts';

const SAMPLE_PRODUCTS: Product[] = [
  {
    id: 'p-beer',
    name: 'Пиво Світле 1 л',
    category: 'Пиво розливне',
    unit: 'л',
    packDescription: 'Кега 30 л',
    packSize: 30,
    price: 80,
    costPrice: 40,
    code1C: 'BEER-1',
    barcode: '4820000000011',
    uktzedCode: '2203000100',
    isExcise: true,
    zone: 'A1',
    minStock: 10,
    stockWarehouse: 100,
    stockCenter: 50,
    stockTairova: 50,
    stockPrivoz: 50,
  },
  {
    id: 'p-snack',
    name: 'Арахіс солоний',
    category: 'Горіхи та сухарики',
    unit: '50 г',
    packDescription: 'Пакет 1 кг',
    packSize: 20,
    price: 35,
    costPrice: 15,
    code1C: 'SNK-1',
    barcode: '4820000000028',
    isExcise: false,
    zone: 'B2',
    minStock: 10,
    stockWarehouse: 200,
    stockCenter: 100,
    stockTairova: 100,
    stockPrivoz: 100,
  },
];

const SAMPLE_ITEMS: PosCartItem[] = [
  { productId: 'p-beer', name: 'Пиво Світле 1 л', unit: 'л', price: 80, qty: 1 },
  { productId: 'p-snack', name: 'Арахіс солоний', unit: '50 г', price: 35, qty: 2 },
];

test('normalizeVchasnoBaseUrl validates http/https URLs and rejects unsafe schemes', () => {
  assert.deepEqual(normalizeVchasnoBaseUrl('http://localhost:3939/'), {
    ok: true,
    url: 'http://localhost:3939',
  });
  assert.deepEqual(normalizeVchasnoBaseUrl('https://192.168.1.50:3939///'), {
    ok: true,
    url: 'https://192.168.1.50:3939',
  });
  assert.equal(normalizeVchasnoBaseUrl('javascript:alert(1)').ok, false);
  assert.equal(normalizeVchasnoBaseUrl('not-a-url').ok, false);
  assert.equal(normalizeVchasnoBaseUrl('').ok, false);
  assert.equal(toKopecks(150.55), 15055);
});

test('Device Manager JSON payload builders cover tasks 0,1,2,3,4,10,11,18 and terminal pay/refund', () => {
  const cfg = {
    ...createDefaultVchasnoOutletConfig('Точка «Центр»'),
    merchantId: '7777778',
    defaultTaxGroup: 1,
    exciseTaxGroup: 2,
  };

  assert.equal(buildDmStatusPayload(cfg, 't-18').fiscal.task, 18);
  assert.equal(buildDmOpenShiftPayload(cfg, 'Ірина', 't-0').fiscal.task, 0);
  assert.equal(buildDmXReportPayload(cfg, 't-10').fiscal.task, 10);
  assert.equal(buildDmZReportPayload(cfg, 'Ірина', 't-11').fiscal.task, 11);
  assert.equal(
    buildDmCashOpPayload({ cfg, cashierName: 'Ірина', operationType: 'cash_in', amountUah: 500, tag: 't-3' }).fiscal.task,
    3
  );
  assert.equal(
    buildDmCashOpPayload({ cfg, cashierName: 'Ірина', operationType: 'cash_out', amountUah: 200, tag: 't-4' }).fiscal.task,
    4
  );

  const termPay = buildDmTerminalPayPayload({ cfg, amountUah: 150, tag: 'tp-1' });
  assert.equal(termPay.type, 3);
  assert.equal(termPay.pay.task, 6);
  assert.equal(termPay.pay.sum, 15000);
  assert.equal(termPay.pay.merch, '7777778');

  const termRefund = buildDmTerminalRefundPayload({
    cfg,
    amountUah: 150,
    rrn: '123456789012',
    isSameDayCancel: false,
    tag: 'tr-1',
  });
  assert.equal(termRefund.pay.task, 8);
  assert.equal(termRefund.pay.rrn, '123456789012');

  const sale = buildDmSaleReceiptPayload({
    cfg,
    cashierName: 'Ірина',
    items: SAMPLE_ITEMS,
    products: SAMPLE_PRODUCTS,
    totalAmount: 150,
    paymentMethod: 'Комбінована',
    splitCashAmount: 50,
    splitCardAmount: 100,
    tag: 'sale-tag-fixed',
    terminalPay: {
      ok: true,
      resCode: 0,
      rrn: '123456789012',
      authCode: 'AB1234',
      cardMask: '411122******3333',
      paySystem: 'VISA',
      terminalId: 'T123',
      bankName: 'ПриватБанк',
      amountUah: 100,
      tag: 'tp-1',
      mode: 'live',
    },
  });
  assert.equal(sale.tag, 'sale-tag-fixed');
  assert.equal(sale.fiscal.task, 1);
  assert.equal(sale.fiscal.receipt.rows[0].taxgrp, 2); // excise beer
  assert.equal(sale.fiscal.receipt.rows[1].taxgrp, 1); // non-excise snack
  assert.equal(sale.fiscal.receipt.pays.length, 2);
  assert.equal(sale.fiscal.receipt.pays[0].type, 0);
  assert.equal(sale.fiscal.receipt.pays[1].type, 2);
  assert.equal(sale.fiscal.receipt.pays[1].rrn, '123456789012');

  const ret = buildDmReturnReceiptPayload({
    cfg,
    cashierName: 'Ірина',
    items: SAMPLE_ITEMS,
    products: SAMPLE_PRODUCTS,
    totalAmount: 150,
    refundMethod: 'Картка',
    originalFiscalNumber: 'FN-999',
    tag: 'ret-1',
  });
  assert.equal(ret.fiscal.task, 2);
  assert.equal(ret.fiscal.receipt.ret_id, 'FN-999');
});

test('classifyDmFetchError distinguishes Mixed Content, unreachable network, and abort', () => {
  const mixed = classifyDmFetchError(new TypeError('Failed to fetch'), 'http://192.168.1.10:3939', 'https:');
  assert.equal(mixed.kind, 'cors_or_mixed_content');

  const localHttps = classifyDmFetchError(new TypeError('Failed to fetch'), 'http://localhost:3939', 'https:');
  assert.equal(localHttps.kind, 'cors_or_mixed_content');

  const offline = classifyDmFetchError(new TypeError('Failed to fetch'), 'http://localhost:3939', 'http:');
  assert.equal(offline.kind, 'network_unreachable');

  const abortErr = new Error('aborted');
  abortErr.name = 'AbortError';
  assert.equal(classifyDmFetchError(abortErr, 'http://localhost:3939', 'http:').kind, 'aborted');
});

test('Emulator runs full shift lifecycle: status -> open -> cashIn -> card/decline -> sale -> return -> cashOut -> X -> Z', async () => {
  const outlet = 'Точка «Центр»' as const;
  resetEmulatorStateForTest(outlet);
  const cfg = {
    ...createDefaultVchasnoOutletConfig(outlet),
    enabled: true,
    mode: 'emulator' as const,
    emulatorScenario: 'approve' as const,
  };

  const st0 = await dmCheckShiftStatus(cfg, { emulatorDelayMs: 0 });
  assert.equal(st0.ok, true);
  assert.equal(st0.shiftOpen, true);

  const zFirst = await dmCloseShiftZReport(cfg, 'Ірина', 'z-0', { emulatorDelayMs: 0 });
  assert.equal(zFirst.ok, true);
  const stClosed = await dmCheckShiftStatus(cfg, { emulatorDelayMs: 0 });
  assert.equal(stClosed.shiftOpen, false);

  const opened = await dmOpenShift(cfg, 'Ірина', { emulatorDelayMs: 0 });
  assert.equal(opened.ok, true);
  assert.equal(opened.shiftOpen, true);

  const cin = await dmCashOperation({
    cfg,
    cashierName: 'Ірина',
    operationType: 'cash_in',
    amountUah: 1000,
    options: { emulatorDelayMs: 0 },
  });
  assert.equal(cin.ok, true);

  // Decline scenario
  const declined = await dmPayOnTerminal(
    { ...cfg, emulatorScenario: 'decline' },
    150,
    'tp-dec',
    { emulatorDelayMs: 0 }
  );
  assert.equal(declined.ok, false);
  assert.equal(declined.errorKind, 'terminal_declined');

  // Approved card pay + fiscal sale
  const approved = await dmPayOnTerminal(cfg, 150, 'tp-ok', { emulatorDelayMs: 0 });
  assert.equal(approved.ok, true);
  assert.match(approved.rrn ?? '', /^\d{12}$/);

  const fiscalSale = await dmFiscalizeSaleReceipt({
    cfg,
    cashierName: 'Ірина',
    items: SAMPLE_ITEMS,
    products: SAMPLE_PRODUCTS,
    totalAmount: 150,
    paymentMethod: 'Картка',
    terminalPay: approved,
    tag: 'sale-1',
    options: { emulatorDelayMs: 0 },
  });
  assert.equal(fiscalSale.ok, true);
  assert.ok(fiscalSale.fiscalNumber);

  // Return + cash out
  const fiscalRet = await dmFiscalizeReturnReceipt({
    cfg,
    cashierName: 'Ірина',
    items: [SAMPLE_ITEMS[1]],
    products: SAMPLE_PRODUCTS,
    totalAmount: 70,
    refundMethod: 'Готівка',
    originalFiscalNumber: fiscalSale.fiscalNumber,
    options: { emulatorDelayMs: 0 },
  });
  assert.equal(fiscalRet.ok, true);

  const cout = await dmCashOperation({
    cfg,
    cashierName: 'Ірина',
    operationType: 'cash_out',
    amountUah: 200,
    options: { emulatorDelayMs: 0 },
  });
  assert.equal(cout.ok, true);

  // X-report math: 1000 in - 70 cash return - 200 out = 730 drawer; 150 card sales
  const xRep = await dmRunXReport(cfg, { emulatorDelayMs: 0 });
  assert.equal(xRep.ok, true);
  assert.equal(xRep.salesCount, 1);
  assert.equal(xRep.returnsCount, 1);
  assert.equal(xRep.cardSalesGross, 150);
  assert.equal(xRep.returnsCashGross, 70);
  assert.equal(xRep.cashInDrawer, 730);
  assert.equal(xRep.printed, true);
  assert.equal(fiscalSale.printed, true);
  assert.equal(approved.printed, true);
  assert.equal(cout.printed, true);
});

test('Auto-print routing selects /dm/execute-prn?dev_id=... vs /dm/execute and encodes printer name', () => {
  const cfg = {
    ...createDefaultVchasnoOutletConfig('Точка «Центр»'),
    autoPrintEnabled: true,
    printerDeviceName: 'Soft Printer #1',
  };

  assert.deepEqual(resolveDmExecuteUrl('http://localhost:3939', cfg, 'receipts'), {
    url: 'http://localhost:3939/dm/execute-prn?dev_id=Soft%20Printer%20%231',
    willPrint: true,
  });

  assert.deepEqual(
    resolveDmExecuteUrl('http://localhost:3939/', { ...cfg, printerDeviceName: '' }, 'terminalSlips'),
    {
      url: 'http://localhost:3939/dm/execute-prn',
      willPrint: true,
    }
  );

  assert.deepEqual(
    resolveDmExecuteUrl('http://localhost:3939', { ...cfg, autoPrintEnabled: false }, 'receipts'),
    {
      url: 'http://localhost:3939/dm/execute',
      willPrint: false,
    }
  );

  assert.deepEqual(
    resolveDmExecuteUrl(
      'http://localhost:3939',
      { ...cfg, printDocs: { ...cfg.printDocs, reports: false } },
      'reports'
    ),
    {
      url: 'http://localhost:3939/dm/execute',
      willPrint: false,
    }
  );

  assert.deepEqual(resolveDmExecuteUrl('http://localhost:3939', cfg), {
    url: 'http://localhost:3939/dm/execute',
    willPrint: false,
  });
});

test('Print status parsing handles isprint: 0/1, busy code 1105, and /dm/api/v3/devices payload', () => {
  const notPrinted = extractDmPrintStatus({ res: 0, info: { isprint: 0 } }, true);
  assert.equal(notPrinted.printed, false);
  assert.match(notPrinted.printWarning ?? '', /isprint: 0/);

  assert.deepEqual(extractDmPrintStatus({ res: 0, info: { isprint: 1 } }, true), { printed: true });
  assert.deepEqual(extractDmPrintStatus({ res: 0, info: { isprint: 0 } }, false), {});

  assert.match(formatDmDeviceError(1105, 'busy'), /1105/);
  assert.equal(formatDmDeviceError(99, 'Інша помилка'), 'Інша помилка');

  const devices = parseDmDevicesResponse({
    status: 0,
    devices: [
      { dev_id: 'id-1', dev_name: 'SoftPrinter', type: 'printer', active: 1 },
      { dev_id: 'id-2', dev_name: 'Test Terminal', type: 'terminal', active: 1 },
      { dev_id: 'id-3', dev_name: 'PRRO_Center', type: 'fiscal', active: 0 },
    ],
  });
  assert.equal(devices.length, 3);
  assert.deepEqual(
    devices.map((d) => ({ name: d.name, type: d.type, active: d.active })),
    [
      { name: 'SoftPrinter', type: 'printer', active: true },
      { name: 'Test Terminal', type: 'terminal', active: true },
      { name: 'PRRO_Center', type: 'prro', active: false },
    ]
  );
});

