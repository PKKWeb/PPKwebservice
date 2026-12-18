import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildZReportFromReceipts,
  calculateFiscalReceiptBreakdown,
  computeFop3TaxSummary,
  countConsecutivePayrollViolations,
  exportForm496Csv,
  generateExciseAnnex5Xml,
  generateFop3DeclarationXml,
  reconcileZReportWithBank,
  runLegislativeComplianceAudit,
  validateFop3SaleCompliance,
  validateTransferLegalCompliance,
} from './fop3Accounting';
import {
  DEFAULT_FOP_ENTITY_CONFIG,
  SEED_BEER_TECH_LOSS_ACTS,
  SEED_FORM496_DOCS,
  SEED_PAYROLL_MONTHS,
  SEED_TRADE_LOCATIONS,
  SEED_Z_REPORTS,
} from '../data/fop3SeedData';
import type { PosCartItem, PosReceipt, Product } from '../types/crm';

const TEST_PRODUCTS: Product[] = [
  {
    id: 'p-beer',
    name: 'Крафтовий IPA (розлив)',
    category: 'Пиво розливне',
    unit: 'л',
    packDescription: 'Кега 30 л',
    packSize: 30,
    price: 100,
    costPrice: 58,
    code1C: 'ПВ-003',
    barcode: '482000112203',
    uktzedCode: '2203000900',
    isExcise: true,
    taxCategory: 'excise_beer',
    zone: 'A',
    minStock: 10,
    stockWarehouse: 100,
    stockCenter: 20,
    stockPrivoz: 20,
    stockTairova: 20,
  },
  {
    id: 'p-snack',
    name: 'Вобла в’ялена',
    category: 'Риба',
    unit: '50 г',
    packDescription: '5 кг',
    packSize: 100,
    price: 50,
    costPrice: 28,
    code1C: 'СН-101',
    barcode: '482000991101',
    uktzedCode: '0305598500',
    isExcise: false,
    taxCategory: 'non_excise_snacks',
    zone: 'C',
    minStock: 20,
    stockWarehouse: 100,
    stockCenter: 20,
    stockPrivoz: 20,
    stockTairova: 20,
  },
  {
    id: 'p-vodka',
    name: 'Міцний алкоголь (тест)',
    category: 'Пиво пляшкове',
    unit: 'шт',
    packDescription: 'Ящик',
    packSize: 12,
    price: 250,
    costPrice: 150,
    code1C: 'АЛ-999',
    barcode: '482000999999',
    uktzedCode: '2208601100',
    isExcise: true,
    taxCategory: 'prohibited_strong_alcohol',
    zone: 'X',
    minStock: 5,
    stockWarehouse: 0,
    stockCenter: 0,
    stockPrivoz: 0,
    stockTairova: 0,
  },
];

test('Variant A (5% EP + 1% VZ + 5% retail excise, non-VAT) matches exact 2026 Ukrainian tax formula', () => {
  // Exact example from ACCOUNTING_ARCHITECTURE_FOP3.md §4.1:
  // 100 грн пиво + 50 грн снеки = 150 грн -> акциз 4,76, ЄП 5% = 7,50 (з акцизом!), ВЗ 1% = 1,50, всього 13,76
  const cart: PosCartItem[] = [
    { productId: 'p-beer', name: 'Крафтовий IPA (розлив)', unit: 'л', price: 100, qty: 1 },
    { productId: 'p-snack', name: 'Вобла в’ялена', unit: '50 г', price: 50, qty: 1 },
  ];
  const bd = calculateFiscalReceiptBreakdown(cart, TEST_PRODUCTS, DEFAULT_FOP_ENTITY_CONFIG);
  assert.equal(bd.totalGross, 150);
  assert.equal(bd.exciseSalesGross, 100);
  assert.equal(bd.exciseTax5Amount, 4.76);
  assert.equal(bd.exciseBaseAmount, 95.24);
  assert.equal(bd.nonExciseSalesGross, 50);
  assert.equal(bd.vatAmount, 0);
  assert.equal(bd.singleTaxIncomeBase, 150);
  assert.equal(bd.singleTaxAmount, 7.5);
  assert.equal(bd.militaryLevyAmount, 1.5);
  assert.equal(bd.totalTaxLoadAmount, 13.76);
});

test('Variant B (3% EP + 20% VAT + 1% VZ + 5% retail excise) excludes VAT from EP base while retaining 5% excise', () => {
  const cart: PosCartItem[] = [
    { productId: 'p-beer', name: 'Крафтовий IPA (розлив)', unit: 'л', price: 100, qty: 1 },
    { productId: 'p-snack', name: 'Вобла в’ялена', unit: '50 г', price: 50, qty: 1 },
  ];
  const vatConfig = {
    ...DEFAULT_FOP_ENTITY_CONFIG,
    taxSystem: 'SINGLE_TAX_3_3_WITH_VAT' as const,
    vatRate: 20,
    singleTaxRate: 3,
  };
  const bd = calculateFiscalReceiptBreakdown(cart, TEST_PRODUCTS, vatConfig);
  assert.equal(bd.exciseTax5Amount, 4.76);
  assert.equal(bd.vatAmount, 24.2); // 15.87 + 8.33
  assert.equal(bd.singleTaxIncomeBase, 125.8); // 150 - 24.20 (includes 4.76 excise per DPS)
  assert.equal(bd.singleTaxAmount, 3.77);
  assert.equal(bd.militaryLevyAmount, 1.26);
});

test('Legislative guard blocks B2B wholesale excise sales and strong alcohol (2208) on FOP-3', () => {
  const beerCart: PosCartItem[] = [
    { productId: 'p-beer', name: 'Крафтовий IPA (розлив)', unit: 'л', price: 100, qty: 30 },
  ];
  const retailRes = validateFop3SaleCompliance(beerCart, TEST_PRODUCTS, 'retail_pos');
  assert.equal(retailRes.allowed, true);

  const b2bRes = validateFop3SaleCompliance(beerCart, TEST_PRODUCTS, 'b2b_wholesale');
  assert.equal(b2bRes.allowed, false);
  assert.match(b2bRes.blockReason ?? '', /СУВОРО ЗАБОРОНЕНИЙ/i);

  const strongCart: PosCartItem[] = [
    { productId: 'p-vodka', name: 'Міцний алкоголь (тест)', unit: 'шт', price: 250, qty: 1 },
  ];
  const strongRes = validateFop3SaleCompliance(strongCart, TEST_PRODUCTS, 'retail_pos');
  assert.equal(strongRes.allowed, false);
});

test('Transfer legal validator blocks cross-FOP RNOKPP internal transfer and warns on missing supplier doc ref', () => {
  const crossEntity = validateTransferLegalCompliance(
    {
      fromOutlet: 'Точка «Центр»',
      toOutlet: 'Точка «Таїрова»',
      fopRnokpp: '3374210895',
      originSupplierDocRef: 'ВН-2026/0425',
      items: [],
    },
    '3374210895',
    '9999999999'
  );
  assert.equal(crossEntity.allowed, false);

  const missingOrigin = validateTransferLegalCompliance(
    {
      fromOutlet: 'Точка «Центр»',
      toOutlet: 'Точка «Таїрова»',
      fopRnokpp: '3374210895',
      items: [],
    },
    '3374210895'
  );
  assert.equal(missingOrigin.allowed, true);
  assert.ok(missingOrigin.warning);
});

test('Z-report builder creates immutable 5-year WORM record and 3-way reconciliation preserves 100% gross singleTaxIncomeBase', () => {
  const receipts: PosReceipt[] = [
    {
      id: 'r-1',
      number: 1,
      outlet: 'Точка «Центр»',
      date: '18.12.2026',
      isoDate: '2026-12-18',
      time: '12:00',
      items: [
        { productId: 'p-beer', name: 'Крафтовий IPA (розлив)', unit: 'л', price: 100, qty: 10 },
      ],
      total: 1000,
      paymentMethod: 'Картка',
      exportedTo1C: false,
      offlineSaved: true,
    },
  ];

  const z = buildZReportFromReceipts({
    outlet: 'Точка «Центр»',
    shiftDateIso: '2026-12-18',
    receipts,
    products: TEST_PRODUCTS,
    fopConfig: DEFAULT_FOP_ENTITY_CONFIG,
    location: SEED_TRADE_LOCATIONS[0],
    closedByEmployeeId: 'emp-4',
    closedByName: 'Ірина Савченко',
    sequenceNumber: 1,
  });

  assert.equal(z.immutable, true);
  assert.equal(z.cardTerminalGross, 1000);
  assert.equal(z.singleTaxIncomeBase, 1000);
  assert.equal(z.exciseTax5Amount, 47.62);
  assert.equal(z.retentionUntilIso, '2031-12-17');
  assert.equal(z.reconciliationStatus, 'pending');
  assert.equal(z.payloadSha256.length, 64);

  // Bank credits 985 UAH net + 15 UAH acquiring fee = 1000 UAH gross -> reconciled, singleTaxIncomeBase STILL 1000!
  const reconciled = reconcileZReportWithBank(z, {
    bankNetCreditedAmount: 985,
    acquiringFeeAmount: 15,
    bankStatementDateIso: '2026-12-19',
    reconciledBy: 'Наталія Кравчук',
  });
  assert.equal(reconciled.reconciliationStatus, 'reconciled');
  assert.equal(reconciled.reconciliationDiffUah, 0);
  assert.equal(reconciled.singleTaxIncomeBase, 1000);

  // Mismatch > 1 UAH flagged
  const mismatch = reconcileZReportWithBank(z, {
    bankNetCreditedAmount: 940,
    acquiringFeeAmount: 15,
    bankStatementDateIso: '2026-12-19',
    reconciledBy: 'Наталія Кравчук',
  });
  assert.equal(mismatch.reconciliationStatus, 'mismatch');
  assert.equal(mismatch.reconciliationDiffUah, -45);
});

test('Legislative compliance audit detects 2 MZP violation streak, missing UKTZED, and generates DPS XML & Form 496 CSV', () => {
  const nonCompliantPayrolls = SEED_PAYROLL_MONTHS.map((p, i) =>
    i < 2 ? { ...p, averageSalaryUah: 16_000, compliant: false } : p
  );
  assert.equal(countConsecutivePayrollViolations(nonCompliantPayrolls), 2);

  const report = runLegislativeComplianceAudit({
    fopConfig: DEFAULT_FOP_ENTITY_CONFIG,
    products: TEST_PRODUCTS, // contains prohibited p-vodka!
    zReports: SEED_Z_REPORTS,
    locations: SEED_TRADE_LOCATIONS,
    payrolls: nonCompliantPayrolls,
    transfers: [],
    form496Docs: SEED_FORM496_DOCS,
    techLossActs: SEED_BEER_TECH_LOSS_ACTS,
    orders: [],
  });

  assert.ok(report.criticalCount >= 2);
  assert.ok(report.findings.some((f) => f.code === 'LAW-4536-2MZP' && f.severity === 'CRITICAL'));
  assert.ok(report.findings.some((f) => f.code === 'PKU-291.5.1-STRONG' && f.severity === 'CRITICAL'));

  const summary = computeFop3TaxSummary({
    fopConfig: DEFAULT_FOP_ENTITY_CONFIG,
    zReports: SEED_Z_REPORTS,
    orders: [],
    products: TEST_PRODUCTS,
    locations: SEED_TRADE_LOCATIONS,
    payrolls: SEED_PAYROLL_MONTHS,
    techLossActs: SEED_BEER_TECH_LOSS_ACTS,
  });

  const exciseXml = generateExciseAnnex5Xml({
    fopConfig: DEFAULT_FOP_ENTITY_CONFIG,
    periodMonth: 4,
    periodYear: 2026,
    katottgRows: summary.katottgBreakdown,
  });
  assert.match(exciseXml, /<C_DOC>F02<\/C_DOC>/);
  assert.match(exciseXml, /UA51100270010076757/);

  const epXml = generateFop3DeclarationXml({
    fopConfig: DEFAULT_FOP_ENTITY_CONFIG,
    quarter: 2,
    year: 2026,
    summary,
  });
  assert.match(epXml, /<C_DOC>F01<\/C_DOC>/);
  assert.match(epXml, /10091049\.00/);

  const csv496 = exportForm496Csv(SEED_FORM496_DOCS);
  assert.match(csv496, /ВН-2026\/0418/);
});
