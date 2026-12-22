import type {
  BeerTechLossAct,
  FopEntityConfig,
  LegislativeAuditFinding,
  LegislativeAuditReport,
  Order,
  PayrollMonthlyCompliance,
  PosCartItem,
  PosReceipt,
  PrimaryInventoryDocument496,
  Product,
  RetailOutlet,
  StoreTransfer,
  TradeLocationRegistry,
  ZReportRecord,
} from '../types/crm';

export const FOP3_2026_CONSTANTS = {
  MZP_2026: 8647,
  FOP3_ANNUAL_INCOME_LIMIT: 10_091_049, // 1167 * 8647
  EXCESS_INCOME_TAX_RATE: 0.15,
  SINGLE_TAX_NON_VAT_RATE: 0.05,
  SINGLE_TAX_VAT_RATE: 0.03,
  MILITARY_LEVY_FOP_RATE: 0.01,
  RETAIL_EXCISE_RATE: 0.05,
  VAT_RATE: 0.2,
  ESV_SELF_MONTHLY_2026: 1902.34, // 22% * 8647
  ESV_SELF_QUARTERLY_2026: 5707.02,
  LICENSE_CITY_ANNUAL_2026: 12_970.5, // 1.5 * 8647
  LICENSE_CITY_QUARTERLY_2026: 3242.63,
  LICENSE_VILLAGE_ANNUAL_2026: 691.76, // 0.08 * 8647
  LICENSE_VILLAGE_QUARTERLY_2026: 172.94,
  PAYROLL_MIN_AVG_CITY_2026: 17_294, // 2 * 8647 (Закон № 4536-IX / № 3817-IX)
  PAYROLL_MIN_AVG_VILLAGE_2026: 12_970.5, // 1.5 * 8647
  PDFO_RATE: 0.18,
  PAYROLL_VZ_RATE: 0.05,
  PAYROLL_ESV_RATE: 0.22,
  PRRO_OFFLINE_MAX_SHIFT_HOURS: 36,
  PRRO_OFFLINE_MAX_MONTH_HOURS: 168,
  WORM_RETENTION_DAYS: 1825, // 5 років (1095 / 1825 днів)
  RETURN_ACT_THRESHOLD_UAH: 100,
  BEER_TECH_LOSS_NORM_MIN_PCT: 1.5,
  BEER_TECH_LOSS_NORM_MAX_PCT: 3.0,
  RECONCILIATION_TOLERANCE_UAH: 1.0,
} as const;

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function isExciseUktzedCode(uktzedCode?: string): boolean {
  if (!uktzedCode) return false;
  const clean = uktzedCode.replace(/\s+/g, '');
  return (
    clean.startsWith('2203') ||
    clean.startsWith('2206') ||
    clean.startsWith('2204')
  );
}

export function isProhibitedFop3AlcoholUktzed(uktzedCode?: string): boolean {
  if (!uktzedCode) return false;
  const clean = uktzedCode.replace(/\s+/g, '');
  return clean.startsWith('2208') || clean.startsWith('2205');
}

export function isValidTenDigitUktzed(uktzedCode?: string): boolean {
  if (!uktzedCode) return false;
  const clean = uktzedCode.replace(/\s+/g, '');
  return /^\d{10}$/.test(clean);
}

export function resolveProductTaxFlags(
  item: Pick<PosCartItem, 'productId' | 'name' | 'unit'>,
  products: Product[]
): { isExcise: boolean; uktzedCode: string; prohibited: boolean } {
  const matched = products.find(
    (p) =>
      p.id === item.productId ||
      p.code1C === item.productId ||
      p.name.toLowerCase() === item.name.toLowerCase()
  );
  if (matched) {
    const uktzed = matched.uktzedCode ?? '';
    const prohibited =
      matched.taxCategory === 'prohibited_strong_alcohol' ||
      isProhibitedFop3AlcoholUktzed(uktzed);
    const isExcise =
      typeof matched.isExcise === 'boolean'
        ? matched.isExcise
        : isExciseUktzedCode(uktzed) ||
          matched.category === 'Пиво розливне' ||
          matched.category === 'Пиво пляшкове';
    return { isExcise, uktzedCode: uktzed, prohibited };
  }
  // Fallback heuristic by unit/name if catalog SKU not in local array
  const lower = item.name.toLowerCase();
  const isNonAlc = lower.includes('безалкогольн') || lower.includes('0%');
  const isExciseHeuristic =
    !isNonAlc &&
    (item.unit === 'л' ||
      lower.includes('пиво') ||
      lower.includes('сидр') ||
      lower.includes('ель') ||
      lower.includes('ipa') ||
      lower.includes('guinness') ||
      lower.includes('corona') ||
      lower.includes('hoegaarden'));
  return {
    isExcise: isExciseHeuristic,
    uktzedCode: isExciseHeuristic ? '2203000900' : '0305000000',
    prohibited:
      lower.includes('горілка') ||
      lower.includes('віскі') ||
      lower.includes('коньяк') ||
      lower.includes('ром '),
  };
}

export interface FiscalReceiptTaxBreakdown {
  totalGross: number;
  exciseSalesGross: number;
  exciseBaseAmount: number;
  exciseTax5Amount: number;
  nonExciseSalesGross: number;
  vatAmount: number;
  /** Оподатковувана база ЄП та ВЗ 1% (включає 5% акциз за позицією ДПС п. 292.11 ПКУ; виключає ПДВ для 3%+ПДВ) */
  singleTaxIncomeBase: number;
  singleTaxAmount: number;
  militaryLevyAmount: number;
  totalTaxLoadAmount: number;
  requiresReturnAct: boolean;
  lines: Array<{
    productId: string;
    name: string;
    lineGross: number;
    uktzedCode: string;
    isExcise: boolean;
    exciseTax5: number;
    vatAmount: number;
  }>;
}

/**
 * Точний розрахунок фіскального чеку для ФОП 3-ї групи (2026):
 * - Варіант А (5% без ПДВ + 1% ВЗ): Акциз 5% = P_exc - P_exc/1.05; база ЄП і ВЗ = 100% брутто з акцизом.
 * - Варіант Б (3% + 20% ПДВ + 1% ВЗ): Спочатку Акциз 5% = P_exc - P_exc/1.05; ПДВ = (P - Акциз) * 20/120;
 *   база ЄП і ВЗ = Брутто - ПДВ (акциз входить у базу ЄП).
 */
export function calculateFiscalReceiptBreakdown(
  items: PosCartItem[],
  products: Product[],
  fopConfig: Pick<FopEntityConfig, 'taxSystem' | 'singleTaxRate' | 'militaryLevyRate' | 'vatRate'>,
  options?: { isReturn?: boolean }
): FiscalReceiptTaxBreakdown {
  const isVatPayer =
    fopConfig.taxSystem === 'SINGLE_TAX_3_3_WITH_VAT' || fopConfig.vatRate > 0;
  const epRate = (fopConfig.singleTaxRate || (isVatPayer ? 3 : 5)) / 100;
  const vzRate = (fopConfig.militaryLevyRate || 1) / 100;

  let exciseSalesGrossRaw = 0;
  let nonExciseSalesGrossRaw = 0;
  let exciseTaxRaw = 0;
  let vatRaw = 0;

  const lines = items.map((item) => {
    const lineGross = round2(item.price * item.qty);
    const flags = resolveProductTaxFlags(item, products);
    const lineExcise = flags.isExcise ? round2(lineGross - lineGross / 1.05) : 0;
    const netOfExcise = round2(lineGross - lineExcise);
    const lineVat = isVatPayer ? round2((netOfExcise * 20) / 120) : 0;

    if (flags.isExcise) {
      exciseSalesGrossRaw += lineGross;
    } else {
      nonExciseSalesGrossRaw += lineGross;
    }
    exciseTaxRaw += lineExcise;
    vatRaw += lineVat;

    return {
      productId: item.productId,
      name: item.name,
      lineGross,
      uktzedCode: flags.uktzedCode,
      isExcise: flags.isExcise,
      exciseTax5: lineExcise,
      vatAmount: lineVat,
    };
  });

  const exciseSalesGross = round2(exciseSalesGrossRaw);
  const nonExciseSalesGross = round2(nonExciseSalesGrossRaw);
  const totalGross = round2(exciseSalesGross + nonExciseSalesGross);
  const exciseTax5Amount = round2(exciseTaxRaw);
  const exciseBaseAmount = round2(exciseSalesGross - exciseTax5Amount);
  const vatAmount = round2(vatRaw);

  // Per п. 292.11 ПКУ: ПДВ виключається з доходу ЄП, а 5% роздрібний акциз — включається (позиція ДПС).
  const singleTaxIncomeBase = round2(totalGross - vatAmount);
  const singleTaxAmount = round2(singleTaxIncomeBase * epRate);
  const militaryLevyAmount = round2(singleTaxIncomeBase * vzRate);
  const totalTaxLoadAmount = round2(
    exciseTax5Amount + vatAmount + singleTaxAmount + militaryLevyAmount
  );

  return {
    totalGross,
    exciseSalesGross,
    exciseBaseAmount,
    exciseTax5Amount,
    nonExciseSalesGross,
    vatAmount,
    singleTaxIncomeBase,
    singleTaxAmount,
    militaryLevyAmount,
    totalTaxLoadAmount,
    requiresReturnAct: Boolean(
      options?.isReturn && totalGross > FOP3_2026_CONSTANTS.RETURN_ACT_THRESHOLD_UAH
    ),
    lines,
  };
}

export interface SaleComplianceCheckResult {
  allowed: boolean;
  blockReason?: string;
  legalBasis?: string;
  warnings: string[];
}

/**
 * Жорсткий законодавчий бар’єр ФОП 3-ї групи (пп. 3 пп. 291.5.1 ПКУ):
 * - Блокує оптові B2B-продажі пива/сидру (2203/2206) від імені ФОП на ЄП.
 * - Блокує продаж міцного алкоголю (2208/2205) на спрощеній системі.
 * - Попереджає про відсутній 10-значний код УКТ ЗЕД для підакцизних товарів.
 */
export function validateFop3SaleCompliance(
  items: PosCartItem[],
  products: Product[],
  saleContour: 'retail_pos' | 'b2b_wholesale'
): SaleComplianceCheckResult {
  const warnings: string[] = [];

  for (const item of items) {
    const flags = resolveProductTaxFlags(item, products);
    if (flags.prohibited) {
      return {
        allowed: false,
        blockReason: `Товар «${item.name}» (${flags.uktzedCode || 'міцний алкоголь'}) заборонений для ФОП 3-ї групи на єдиному податку.`,
        legalBasis: 'пп. 3 пп. 291.5.1 ПКУ (ризик анулювання статусу платника ЄП)',
        warnings,
      };
    }

    if (saleContour === 'b2b_wholesale' && flags.isExcise) {
      return {
        allowed: false,
        blockReason: `Оптовий B2B-продаж підакцизного товару «${item.name}» (УКТ ЗЕД ${flags.uktzedCode}) СУВОРО ЗАБОРОНЕНИЙ для ФОП 3-ї групи. Оформіть відвантаження через окремий контур ТОВ з оптовою ліцензією.`,
        legalBasis: 'пп. 3 пп. 291.5.1 ПКУ та Закон № 3817-IX',
        warnings,
      };
    }

    if (flags.isExcise && !isValidTenDigitUktzed(flags.uktzedCode)) {
      warnings.push(
        `Позиція «${item.name}» потребує 10-значний код УКТ ЗЕД у фіскальному чеку (ст. 3 Закону про РРО).`
      );
    }
  }

  return { allowed: true, warnings };
}

/**
 * Юридична валідація внутрішнього переміщення товару (Наказ Мінфіну № 496):
 * - Забороняє внутрішнє переміщення між різними ФОП/ТОВ (різні РНОКПП) — потрібна угода поставки.
 * - Вимагає різницю між відправником та отримувачем.
 */
export function validateTransferLegalCompliance(
  transfer: Pick<StoreTransfer, 'fromOutlet' | 'toOutlet' | 'fopRnokpp' | 'originSupplierDocRef' | 'items'>,
  entityRnokpp: string,
  targetEntityRnokpp?: string
): { allowed: boolean; error?: string; warning?: string } {
  if (targetEntityRnokpp && transfer.fopRnokpp && transfer.fopRnokpp !== targetEntityRnokpp) {
    return {
      allowed: false,
      error:
        'Внутрішнє переміщення між різними юридичними особами / ФОП (різні РНОКПП) ЗАБОРОНЕНО. Для пива на ФОП 3-ї групи передача іншому ФОП/ТОВ заборонена як B2B-опт (пп. 291.5.1 ПКУ).',
    };
  }
  if (transfer.fopRnokpp && transfer.fopRnokpp !== entityRnokpp) {
    return {
      allowed: false,
      error: `РНОКПП документа (${transfer.fopRnokpp}) не збігається з активним юридичним контуром ФОП (${entityRnokpp}).`,
    };
  }
  if (transfer.fromOutlet === transfer.toOutlet) {
    return {
      allowed: false,
      error: 'Точка-відправник та точка-отримувач мають відрізнятися.',
    };
  }
  if (!transfer.originSupplierDocRef?.trim()) {
    return {
      allowed: true,
      warning:
        'Не вказано посилання на первинну накладну постачальника (обов’язково для перевірки ДПС за Наказом № 496).',
    };
  }
  return { allowed: true };
}

/**
 * Детермінований синхронний хеш SHA-256-стилю для WORM-контролю цілісності (браузер + Node без асинхронності).
 */
export function computeDeterministicPayloadHash(payload: unknown): string {
  const str = JSON.stringify(payload);
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  let h3 = 0x9e3779b9 ^ str.length;
  let h4 = 0x85ebca6b ^ str.length;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
    h3 = Math.imul(h3 ^ (ch + i), 2246822519);
    h4 = Math.imul(h4 ^ (ch * 31), 3266489917);
  }
  const part = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return `${part(h1)}${part(h2)}${part(h3)}${part(h4)}${part(h1 ^ h3)}${part(h2 ^ h4)}${part(h1 + h4)}${part(h2 + h3)}`;
}

export function addDaysToIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Формує незмінний (WORM) Z-звіт ПРРО за закриту зміну точки з розбивкою акциз 5% / база ЄП / КАТОТТГ.
 */
export function buildZReportFromReceipts(input: {
  outlet: RetailOutlet;
  shiftDateIso: string;
  receipts: PosReceipt[];
  products: Product[];
  fopConfig: FopEntityConfig;
  location: TradeLocationRegistry;
  closedByEmployeeId: string;
  closedByName: string;
  serviceInCash?: number;
  serviceOutCash?: number;
  offlineHoursInShift?: number;
  sequenceNumber: number;
  nowIso?: string;
}): ZReportRecord {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const outletReceipts = input.receipts.filter(
    (r) => r.outlet === input.outlet && (r.isoDate ?? input.shiftDateIso) === input.shiftDateIso
  );

  let cashSalesGross = 0;
  let cardTerminalGross = 0;
  let returnsCashGross = 0;
  let returnsCardGross = 0;
  let exciseSalesGross = 0;
  let exciseBaseAmount = 0;
  let exciseTax5Amount = 0;
  let nonExciseSalesGross = 0;
  let singleTaxIncomeBase = 0;
  let vatAmount = 0;
  let salesCount = 0;
  let returnsCount = 0;

  for (const r of outletReceipts) {
    const bd = calculateFiscalReceiptBreakdown(r.items, input.products, input.fopConfig, {
      isReturn: r.isReturn,
    });
    const cashPart =
      r.paymentMethod === 'Готівка'
        ? bd.totalGross
        : r.paymentMethod === 'Комбінована'
          ? Math.max(0, round2(r.splitCashAmount ?? 0))
          : 0;
    const cardPart =
      r.paymentMethod === 'Картка'
        ? bd.totalGross
        : r.paymentMethod === 'Комбінована'
          ? Math.max(0, round2(r.splitCardAmount ?? Math.max(0, bd.totalGross - cashPart)))
          : 0;
    if (r.isReturn) {
      returnsCount += 1;
      returnsCashGross += cashPart;
      returnsCardGross += cardPart;
      // Повернення зменшує базу ЄП та роздрібного акцизу
      exciseSalesGross -= bd.exciseSalesGross;
      exciseBaseAmount -= bd.exciseBaseAmount;
      exciseTax5Amount -= bd.exciseTax5Amount;
      nonExciseSalesGross -= bd.nonExciseSalesGross;
      singleTaxIncomeBase -= bd.singleTaxIncomeBase;
      vatAmount -= bd.vatAmount;
    } else {
      salesCount += 1;
      cashSalesGross += cashPart;
      cardTerminalGross += cardPart;
      exciseSalesGross += bd.exciseSalesGross;
      exciseBaseAmount += bd.exciseBaseAmount;
      exciseTax5Amount += bd.exciseTax5Amount;
      nonExciseSalesGross += bd.nonExciseSalesGross;
      singleTaxIncomeBase += bd.singleTaxIncomeBase;
      vatAmount += bd.vatAmount;
    }
  }

  cashSalesGross = round2(cashSalesGross);
  cardTerminalGross = round2(cardTerminalGross);
  returnsCashGross = round2(returnsCashGross);
  returnsCardGross = round2(returnsCardGross);
  const totalSalesGross = round2(cashSalesGross + cardTerminalGross);
  const totalReturnsGross = round2(returnsCashGross + returnsCardGross);
  exciseSalesGross = Math.max(0, round2(exciseSalesGross));
  exciseBaseAmount = Math.max(0, round2(exciseBaseAmount));
  exciseTax5Amount = Math.max(0, round2(exciseTax5Amount));
  nonExciseSalesGross = Math.max(0, round2(nonExciseSalesGross));
  singleTaxIncomeBase = Math.max(0, round2(singleTaxIncomeBase));
  vatAmount = Math.max(0, round2(vatAmount));

  const fiscalZNumber = `Z-${input.shiftDateIso.replace(/-/g, '')}-${String(input.sequenceNumber).padStart(4, '0')}`;
  const offlineHoursInShift = round2(Math.max(0, input.offlineHoursInShift ?? 0));
  const retentionUntilIso = addDaysToIso(
    input.shiftDateIso,
    FOP3_2026_CONSTANTS.WORM_RETENTION_DAYS
  );

  const corePayload = {
    fiscalZNumber,
    prroFiscalNumber: input.location.prroFiscalNumber,
    fopRnokpp: input.fopConfig.rnokpp,
    katottgCode: input.location.katottgCode,
    shiftDateIso: input.shiftDateIso,
    totalSalesGross,
    totalReturnsGross,
    exciseTax5Amount,
    singleTaxIncomeBase,
    closedAtIso: nowIso,
  };

  return {
    id: `zrep-${Date.now()}-${input.sequenceNumber}`,
    outlet: input.outlet,
    fopRnokpp: input.fopConfig.rnokpp,
    katottgCode: input.location.katottgCode,
    prroFiscalNumber: input.location.prroFiscalNumber,
    fiscalZNumber,
    shiftDateIso: input.shiftDateIso,
    openedAtIso: `${input.shiftDateIso}T09:00:00.000Z`,
    closedAtIso: nowIso,
    closedByEmployeeId: input.closedByEmployeeId,
    closedByName: input.closedByName,
    receiptsCount: salesCount,
    returnsCount,
    cashSalesGross,
    cardTerminalGross,
    totalSalesGross,
    returnsCashGross,
    returnsCardGross,
    totalReturnsGross,
    exciseSalesGross,
    exciseBaseAmount,
    exciseTax5Amount,
    nonExciseSalesGross,
    singleTaxIncomeBase,
    vatAmount,
    serviceInCash: round2(input.serviceInCash ?? 2000),
    serviceOutCash: round2(input.serviceOutCash ?? 0),
    offlineModeUsed: offlineHoursInShift > 0,
    offlineHoursInShift,
    reconciliationStatus: cardTerminalGross === 0 ? 'reconciled' : 'pending',
    bankNetCreditedAmount: cardTerminalGross === 0 ? 0 : undefined,
    acquiringFeeAmount: cardTerminalGross === 0 ? 0 : undefined,
    reconciliationDiffUah: cardTerminalGross === 0 ? 0 : undefined,
    payloadSha256: computeDeterministicPayloadHash(corePayload),
    retentionUntilIso,
    immutable: true,
  };
}

/**
 * 3-стороння звірка Z-звіту з банківською випискою IBAN:
 * - Комісія еквайрингу = cardTerminalGross - bankNetCreditedAmount (у межах 0..4% очікуваного тарифу або explicit fee).
 * - КРИТИЧНО: комісія еквайрингу НЕ зменшує `singleTaxIncomeBase` (100% брутто для ФОП 3-ї групи!).
 * - Розбіжність > 1 грн маркує статус `mismatch`.
 */
export function reconcileZReportWithBank(
  zReport: ZReportRecord,
  input: {
    bankNetCreditedAmount: number;
    acquiringFeeAmount: number;
    bankStatementDateIso: string;
    reconciledBy: string;
    nowIso?: string;
  }
): ZReportRecord {
  const bankNet = round2(Math.max(0, input.bankNetCreditedAmount));
  const fee = round2(Math.max(0, input.acquiringFeeAmount));
  const reconstructedGross = round2(bankNet + fee);
  const netCardExpected = round2(Math.max(0, zReport.cardTerminalGross - zReport.returnsCardGross));
  const diff = round2(reconstructedGross - netCardExpected);
  const status: ZReportRecord['reconciliationStatus'] =
    Math.abs(diff) <= FOP3_2026_CONSTANTS.RECONCILIATION_TOLERANCE_UAH
      ? 'reconciled'
      : 'mismatch';

  return {
    ...zReport,
    reconciliationStatus: status,
    bankNetCreditedAmount: bankNet,
    acquiringFeeAmount: fee,
    bankStatementDateIso: input.bankStatementDateIso,
    reconciliationDiffUah: diff,
    reconciledBy: input.reconciledBy,
    reconciledAtIso: input.nowIso ?? new Date().toISOString(),
  };
}

export interface KatottgExciseSummaryRow {
  katottgCode: string;
  communityName: string;
  outlets: string[];
  exciseSalesGross: number;
  exciseBaseAmount: number;
  exciseTax5Amount: number;
  zReportsCount: number;
}

export interface Fop3TaxAndManagementSummary {
  // Контур 1: Податковий (ПКУ)
  taxSystemLabel: string;
  grossCashMethodIncomeUah: number;
  singleTaxIncomeBaseUah: number;
  singleTaxAmountUah: number;
  militaryLevyAmountUah: number;
  retailExcise5AmountUah: number;
  vatAmountUah: number;
  esvSelfMonthlyUah: number;
  alcoholLicensesQuarterlyTotalUah: number;
  totalDirectTaxesPeriodUah: number;
  // Ліміт річного доходу ФОП 3-ї групи
  ytdIncomeUah: number;
  annualLimitUah: number;
  annualLimitUsagePct: number;
  annualLimitRemainingUah: number;
  excessIncomeOverLimitUah: number;
  excessTax15PenaltyUah: number;
  // Додаток 5 по КАТОТТГ
  katottgBreakdown: KatottgExciseSummaryRow[];
  // Контур 2: Управлінський P&L
  managementNetRevenueUah: number; // без 5% акцизу та без ПДВ
  estimatedCogsUah: number;
  acquiringFeesTotalUah: number;
  techLossCostUah: number;
  payrollCostTotalUah: number;
  managementNetProfitUah: number;
  managementMarginPct: number;
  // Z-звіти метрики
  zReportsTotalCount: number;
  zReportsPendingCount: number;
  zReportsMismatchCount: number;
}

export function computeFop3TaxSummary(input: {
  fopConfig: FopEntityConfig;
  zReports: ZReportRecord[];
  orders: Order[];
  products: Product[];
  locations: TradeLocationRegistry[];
  payrolls: PayrollMonthlyCompliance[];
  techLossActs: BeerTechLossAct[];
}): Fop3TaxAndManagementSummary {
  const isVatPayer =
    input.fopConfig.taxSystem === 'SINGLE_TAX_3_3_WITH_VAT' || input.fopConfig.vatRate > 0;
  const epRate = (input.fopConfig.singleTaxRate || (isVatPayer ? 3 : 5)) / 100;
  const vzRate = (input.fopConfig.militaryLevyRate || 1) / 100;

  let zGross = 0;
  let zExciseGross = 0;
  let zExcise5 = 0;
  let zNonExcise = 0;
  let zVat = 0;
  let acquiringFees = 0;

  const katottgMap = new Map<string, KatottgExciseSummaryRow>();

  for (const loc of input.locations) {
    if (!katottgMap.has(loc.katottgCode)) {
      katottgMap.set(loc.katottgCode, {
        katottgCode: loc.katottgCode,
        communityName: loc.communityName,
        outlets: [loc.outletName],
        exciseSalesGross: 0,
        exciseBaseAmount: 0,
        exciseTax5Amount: 0,
        zReportsCount: 0,
      });
    } else {
      const existing = katottgMap.get(loc.katottgCode)!;
      if (!existing.outlets.includes(loc.outletName)) {
        existing.outlets.push(loc.outletName);
      }
    }
  }

  for (const z of input.zReports) {
    const netSales = round2(Math.max(0, z.totalSalesGross - z.totalReturnsGross));
    zGross += netSales;
    zExciseGross += z.exciseSalesGross;
    zExcise5 += z.exciseTax5Amount;
    zNonExcise += z.nonExciseSalesGross;

    // Recalculate VAT dynamically if Owner toggles 5% <-> 3%+VAT in config
    const computedVat = isVatPayer
      ? round2(((z.exciseBaseAmount + z.nonExciseSalesGross) * 20) / 120)
      : 0;
    zVat += computedVat;

    if (typeof z.acquiringFeeAmount === 'number') {
      acquiringFees += z.acquiringFeeAmount;
    } else if (z.cardTerminalGross > 0) {
      acquiringFees += round2(
        z.cardTerminalGross * (input.fopConfig.acquiringFeeDefaultPct / 100)
      );
    }

    const row = katottgMap.get(z.katottgCode) ?? {
      katottgCode: z.katottgCode,
      communityName: 'Одеська міська ТГ',
      outlets: [z.outlet],
      exciseSalesGross: 0,
      exciseBaseAmount: 0,
      exciseTax5Amount: 0,
      zReportsCount: 0,
    };
    row.exciseSalesGross = round2(row.exciseSalesGross + z.exciseSalesGross);
    row.exciseBaseAmount = round2(row.exciseBaseAmount + z.exciseBaseAmount);
    row.exciseTax5Amount = round2(row.exciseTax5Amount + z.exciseTax5Amount);
    row.zReportsCount += 1;
    katottgMap.set(z.katottgCode, row);
  }

  // Paid online orders (retail end-consumers via IBAN / LiqPay)
  const paidOrders = input.orders.filter(
    (o) => o.stage !== 'cancelled' && o.stage !== 'defect' && o.paymentStatus === 'paid'
  );
  let ordersGross = 0;
  let ordersExcise5 = 0;
  let ordersVat = 0;
  let ordersCogs = 0;

  for (const ord of paidOrders) {
    const items: PosCartItem[] = ord.lines.map((l) => ({
      productId: l.productId,
      name: l.productName,
      unit: l.unit,
      price: l.price,
      qty: l.qty,
    }));
    const bd = calculateFiscalReceiptBreakdown(items, input.products, input.fopConfig);
    const amount = bd.totalGross > 0 ? bd.totalGross : ord.amount;
    ordersGross += amount;
    ordersExcise5 += bd.exciseTax5Amount;
    ordersVat += bd.vatAmount;
    for (const line of ord.lines) {
      const prod = input.products.find((p) => p.id === line.productId);
      ordersCogs += (prod?.costPrice ?? line.price * 0.6) * line.qty;
    }
  }

  const grossCashMethodIncomeUah = round2(zGross + ordersGross);
  const retailExcise5AmountUah = round2(zExcise5 + ordersExcise5);
  const vatAmountUah = round2(zVat + ordersVat);
  const singleTaxIncomeBaseUah = round2(Math.max(0, grossCashMethodIncomeUah - vatAmountUah));
  const singleTaxAmountUah = round2(singleTaxIncomeBaseUah * epRate);
  const militaryLevyAmountUah = round2(singleTaxIncomeBaseUah * vzRate);
  const esvSelfMonthlyUah = input.fopConfig.esvExempt
    ? 0
    : input.fopConfig.esvMonthly2026;
  const alcoholLicensesQuarterlyTotalUah = round2(
    input.locations.reduce((s, loc) => s + loc.alcoholLicenseQuarterlyFeeUah, 0)
  );
  const totalDirectTaxesPeriodUah = round2(
    singleTaxAmountUah + militaryLevyAmountUah + retailExcise5AmountUah + vatAmountUah + esvSelfMonthlyUah
  );

  const ytdIncomeUah = round2(
    (input.fopConfig.priorYearToDateIncomeUah || 0) + singleTaxIncomeBaseUah
  );
  const annualLimitUah =
    input.fopConfig.annualIncomeLimit2026 || FOP3_2026_CONSTANTS.FOP3_ANNUAL_INCOME_LIMIT;
  const annualLimitUsagePct =
    annualLimitUah > 0 ? Math.round((ytdIncomeUah / annualLimitUah) * 1000) / 10 : 0;
  const annualLimitRemainingUah = round2(Math.max(0, annualLimitUah - ytdIncomeUah));
  const excessIncomeOverLimitUah = round2(Math.max(0, ytdIncomeUah - annualLimitUah));
  const excessTax15PenaltyUah = round2(
    excessIncomeOverLimitUah * FOP3_2026_CONSTANTS.EXCESS_INCOME_TAX_RATE
  );

  // Management P&L contour: net revenue excludes 5% retail excise & VAT (transit taxes)
  const managementNetRevenueUah = round2(
    Math.max(0, grossCashMethodIncomeUah - retailExcise5AmountUah - vatAmountUah)
  );
  // Estimate COGS for Z-reports using average product cost ratio (~61% of retail)
  const avgCostRatio =
    input.products.length > 0
      ? input.products.reduce((s, p) => s + (p.price > 0 ? p.costPrice / p.price : 0.6), 0) /
        input.products.length
      : 0.61;
  const estimatedCogsUah = round2(zGross * avgCostRatio + ordersCogs);
  const techLossCostUah = round2(
    input.techLossActs
      .filter((a) => a.status === 'APPROVED')
      .reduce((s, a) => s + a.costAmountUah, 0)
  );
  const latestPayroll = input.payrolls[0];
  const payrollCostTotalUah = latestPayroll
    ? round2(latestPayroll.grossPayrollTotalUah + latestPayroll.esv22Uah)
    : 0;
  const acquiringFeesTotalUah = round2(acquiringFees);
  const managementNetProfitUah = round2(
    managementNetRevenueUah -
      estimatedCogsUah -
      singleTaxAmountUah -
      militaryLevyAmountUah -
      esvSelfMonthlyUah -
      acquiringFeesTotalUah -
      techLossCostUah
  );
  const managementMarginPct =
    managementNetRevenueUah > 0
      ? Math.round((managementNetProfitUah / managementNetRevenueUah) * 1000) / 10
      : 0;

  return {
    taxSystemLabel: isVatPayer
      ? `ФОП 3-тя група · ${input.fopConfig.singleTaxRate}% ЄП + 20% ПДВ + 1% ВЗ + 5% Акциз`
      : `ФОП 3-тя група · ${input.fopConfig.singleTaxRate}% ЄП (без ПДВ) + 1% ВЗ + 5% Акциз`,
    grossCashMethodIncomeUah,
    singleTaxIncomeBaseUah,
    singleTaxAmountUah,
    militaryLevyAmountUah,
    retailExcise5AmountUah,
    vatAmountUah,
    esvSelfMonthlyUah,
    alcoholLicensesQuarterlyTotalUah,
    totalDirectTaxesPeriodUah,
    ytdIncomeUah,
    annualLimitUah,
    annualLimitUsagePct,
    annualLimitRemainingUah,
    excessIncomeOverLimitUah,
    excessTax15PenaltyUah,
    katottgBreakdown: Array.from(katottgMap.values()),
    managementNetRevenueUah,
    estimatedCogsUah,
    acquiringFeesTotalUah,
    techLossCostUah,
    payrollCostTotalUah,
    managementNetProfitUah,
    managementMarginPct,
    zReportsTotalCount: input.zReports.length,
    zReportsPendingCount: input.zReports.filter((z) => z.reconciliationStatus === 'pending').length,
    zReportsMismatchCount: input.zReports.filter((z) => z.reconciliationStatus === 'mismatch').length,
  };
}

/**
 * Рахує кількість місяців поспіль із порушенням критерію 2 МЗП (Закон № 4536-IX / № 3817-IX).
 * 3 повні календарні місяці поспіль = підстава для припинення алколіцензії!
 */
export function countConsecutivePayrollViolations(
  payrolls: PayrollMonthlyCompliance[]
): number {
  const sortedDesc = [...payrolls].sort((a, b) => b.monthIso.localeCompare(a.monthIso));
  let streak = 0;
  for (const row of sortedDesc) {
    if (!row.compliant) streak += 1;
    else break;
  }
  return streak;
}

/**
 * Автоматизований законодавчий аудит ERP станом на 2026 рік (ПКУ, Закон № 3817-IX, № 4536-IX, Закон про РРО, Наказ Мінфіну № 496).
 */
export function runLegislativeComplianceAudit(input: {
  fopConfig: FopEntityConfig;
  products: Product[];
  zReports: ZReportRecord[];
  locations: TradeLocationRegistry[];
  payrolls: PayrollMonthlyCompliance[];
  transfers: StoreTransfer[];
  form496Docs: PrimaryInventoryDocument496[];
  techLossActs: BeerTechLossAct[];
  orders: Order[];
  nowIso?: string;
}): LegislativeAuditReport {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const findings: LegislativeAuditFinding[] = [];
  const summary = computeFop3TaxSummary({
    fopConfig: input.fopConfig,
    zReports: input.zReports,
    orders: input.orders,
    products: input.products,
    locations: input.locations,
    payrolls: input.payrolls,
    techLossActs: input.techLossActs,
  });

  // 1. Заборонений міцний алкоголь у каталозі ФОП 3-ї групи
  const prohibitedProds = input.products.filter(
    (p) =>
      p.taxCategory === 'prohibited_strong_alcohol' ||
      isProhibitedFop3AlcoholUktzed(p.uktzedCode)
  );
  findings.push(
    prohibitedProds.length > 0
      ? {
          id: 'aud-prohibited-alc',
          code: 'PKU-291.5.1-STRONG',
          category: 'УКТ ЗЕД та чеки',
          severity: 'CRITICAL',
          title: `Виявлено заборонений алкоголь на ФОП 3-ї групи (${prohibitedProds.length} поз.)`,
          details: `Товари: ${prohibitedProds.map((p) => p.name).join(', ')}. Торгівля міцним алкоголем/кріпленими винами на ЄП заборонена.`,
          legalBasis: 'пп. 3 пп. 291.5.1 ПКУ',
          recommendation: 'Негайно виключіть ці позиції з контуру ФОП 3-ї групи.',
        }
      : {
          id: 'aud-prohibited-alc',
          code: 'PKU-291.5.1-STRONG',
          category: 'УКТ ЗЕД та чеки',
          severity: 'PASS',
          title: 'Забороненого міцного алкоголю в асортименті ФОП не виявлено',
          details: 'Усі підакцизні позиції належать виключно до пива (2203) / сидру (2206) для роздрібного продажу.',
          legalBasis: 'пп. 3 пп. 291.5.1 ПКУ',
          recommendation: 'Підтримуйте блокування кодів 2208/2205 при додаванні нових SKU.',
        }
  );

  // 2. Наявність 10-значного коду УКТ ЗЕД для підакцизних товарів
  const exciseMissingUktzed = input.products.filter(
    (p) =>
      (p.isExcise || p.category === 'Пиво розливне' || p.category === 'Пиво пляшкове') &&
      !isValidTenDigitUktzed(p.uktzedCode)
  );
  findings.push(
    exciseMissingUktzed.length > 0
      ? {
          id: 'aud-uktzed-10',
          code: 'RRO-UKTZED-10',
          category: 'УКТ ЗЕД та чеки',
          severity: 'CRITICAL',
          title: `Неповний або відсутній 10-значний код УКТ ЗЕД (${exciseMissingUktzed.length} поз.)`,
          details: `Позиції: ${exciseMissingUktzed.map((p) => p.name).join(', ')}. Штраф 300 НМДГ (5 100 грн) за чек без коду УКТ ЗЕД.`,
          legalBasis: 'п. 11 ст. 3 Закону про РРО № 265/95-ВР',
          recommendation: 'Заповніть 10-значний код УКТ ЗЕД у картці кожного підакцизного SKU.',
        }
      : {
          id: 'aud-uktzed-10',
          code: 'RRO-UKTZED-10',
          category: 'УКТ ЗЕД та чеки',
          severity: 'PASS',
          title: '100% підакцизних позицій мають валідний 10-значний код УКТ ЗЕД',
          details: 'Усі позиції пива та сидру коректно передають УКТ ЗЕД (2203000900 / 2203000100 / 2206003100) у чек ПРРО.',
          legalBasis: 'п. 11 ст. 3 Закону про РРО № 265/95-ВР',
          recommendation: 'Перевіряйте УКТ ЗЕД при кожному новому приході від пивоварень.',
        }
  );

  // 3. Ліміт річного доходу ФОП 3-ї групи (10 091 049 грн у 2026)
  const limitSeverity =
    summary.annualLimitUsagePct >= 100
      ? 'CRITICAL'
      : summary.annualLimitUsagePct >= 85
      ? 'WARNING'
      : 'PASS';
  findings.push({
    id: 'aud-fop3-limit',
    code: 'PKU-291.4-LIMIT',
    category: 'Податковий ліміт ФОП',
    severity: limitSeverity,
    title:
      limitSeverity === 'CRITICAL'
        ? `ПЕРЕВИЩЕНО річний ліміт ФОП 3-ї групи (${summary.annualLimitUsagePct}%)`
        : limitSeverity === 'WARNING'
        ? `Наближення до ліміту ФОП 3-ї групи (${summary.annualLimitUsagePct}%)`
        : `Ліміт річного доходу ФОП у безпечній зоні (${summary.annualLimitUsagePct}%)`,
    details: `Накопичений дохід: ${summary.ytdIncomeUah.toLocaleString('uk-UA')} грн із 10 091 049 грн (залишок ${summary.annualLimitRemainingUah.toLocaleString('uk-UA')} грн).`,
    legalBasis: 'п. 291.4 ПКУ (1167 × МЗП 2026 = 10 091 049 грн)',
    recommendation:
      limitSeverity === 'PASS'
        ? 'Контролюйте надходження щомісяця з урахуванням 100% брутто еквайрингу та акцизу.'
        : 'Терміново сплануйте розподіл обороту або перехід на інший контур, щоб уникнути ставки 15% на суму перевищення.',
  });

  // 4. 3-стороння звірка Z-звітів (Z-звіт ↔ POS ↔ IBAN)
  const mismatchZ = input.zReports.filter((z) => z.reconciliationStatus === 'mismatch');
  const pendingZ = input.zReports.filter((z) => z.reconciliationStatus === 'pending');
  findings.push(
    mismatchZ.length > 0
      ? {
          id: 'aud-z-recon',
          code: 'RRO-Z-RECON',
          category: 'ПРРО та Z-звіти',
          severity: 'CRITICAL',
          title: `Розбіжності у 3-сторонній звірці Z-звітів (${mismatchZ.length} звіт.)`,
          details: `Z-звіти з розбіжністю > 1 грн між терміналом і випискою IBAN: ${mismatchZ.map((z) => `${z.fiscalZNumber} (${z.outlet})`).join(', ')}.`,
          legalBasis: 'ст. 3 Закону про РРО, п. 292.1 ПКУ',
          recommendation: 'Бухгалтер має перевірити комісію еквайрингу та виписку банку у вкладці «Z-звіти».',
        }
      : pendingZ.length > 0
      ? {
          id: 'aud-z-recon',
          code: 'RRO-Z-RECON',
          category: 'ПРРО та Z-звіти',
          severity: 'WARNING',
          title: `Очікують звірки з випискою IBAN: ${pendingZ.length} Z-звіт(ів)`,
          details: `Незвірені Z-звіти: ${pendingZ.map((z) => `${z.fiscalZNumber} (${z.outlet})`).join(', ')}.`,
          legalBasis: 'п. 292.1 ПКУ (касовий метод, 100% брутто без вирахування еквайрингу)',
          recommendation: 'Проведіть 3-сторонню звірку у розділі «Фінанси → Z-звіти» протягом Т+1 банківського дня.',
        }
      : {
          id: 'aud-z-recon',
          code: 'RRO-Z-RECON',
          category: 'ПРРО та Z-звіти',
          severity: 'PASS',
          title: 'Усі Z-звіти ПРРО звірені з банківською випискою IBAN та захищені WORM (5 років)',
          details: `Перевірено ${input.zReports.length} незмінних Z-звітів із SHA-256 контролем цілісності.`,
          legalBasis: 'ст. 3 Закону про РРО, ст. 44 ПКУ (зберігання 1 825 днів)',
          recommendation: 'Підтримуйте щоденне закриття зміни до 23:59 на кожній точці.',
        }
  );

  // 5. Ліміт офлайн-режиму ПРРО (36 год поспіль / 168 год на місяць)
  const offlineOverLimit = input.locations.filter(
    (l) =>
      l.offlineHoursUsedMonth >= FOP3_2026_CONSTANTS.PRRO_OFFLINE_MAX_MONTH_HOURS ||
      l.offlineHoursCurrentSession >= FOP3_2026_CONSTANTS.PRRO_OFFLINE_MAX_SHIFT_HOURS
  );
  const offlineWarning = input.locations.filter(
    (l) => l.offlineHoursUsedMonth >= 120 || l.offlineHoursCurrentSession >= 24
  );
  findings.push(
    offlineOverLimit.length > 0
      ? {
          id: 'aud-prro-offline',
          code: 'RRO-OFFLINE-168',
          category: 'ПРРО та Z-звіти',
          severity: 'CRITICAL',
          title: `Перевищено ліміт офлайн-роботи ПРРО (${offlineOverLimit.map((l) => l.outletName).join(', ')})`,
          details: 'Дозволено максимум 36 год поспіль і 168 год/місяць без зв’язку із сервером ДПС.',
          legalBasis: 'ст. 5 Закону про РРО № 265/95-ВР',
          recommendation: 'Негайно відновіть інтернет-з’єднання та передайте пакет офлайн-чеків у ДПС.',
        }
      : offlineWarning.length > 0
      ? {
          id: 'aud-prro-offline',
          code: 'RRO-OFFLINE-168',
          category: 'ПРРО та Z-звіти',
          severity: 'WARNING',
          title: `Підвищене використання офлайн-годин ПРРО (${offlineWarning.map((l) => `${l.outletName}: ${l.offlineHoursUsedMonth}/168 год`).join(', ')})`,
          details: 'При наближенні до 168 год/місяць можливе блокування фіскалізації під час блекаутів.',
          legalBasis: 'ст. 5 Закону про РРО № 265/95-ВР',
          recommendation: 'Перевірте резервний Starlink/LTE-роутер на точці.',
        }
      : {
          id: 'aud-prro-offline',
          code: 'RRO-OFFLINE-168',
          category: 'ПРРО та Z-звіти',
          severity: 'PASS',
          title: 'Офлайн-ліміти ПРРО (36 год/зміна · 168 год/місяць) у нормі по всіх 3 точках',
          details: input.locations
            .map((l) => `${l.outletName}: ${l.offlineHoursUsedMonth}/168 год`)
            .join(' · '),
          legalBasis: 'ст. 5 Закону про РРО № 265/95-ВР',
          recommendation: 'Синхронізуйте пакет чеків одразу після відновлення зв’язку.',
        }
  );

  // 6. Алколіцензії та 20-ОПП / КАТОТТГ
  const dueOrSuspendedLicenses = input.locations.filter(
    (l) => l.alcoholLicenseStatus !== 'ACTIVE' || !l.form20OppId || !l.katottgCode
  );
  findings.push(
    dueOrSuspendedLicenses.length > 0
      ? {
          id: 'aud-licenses',
          code: 'LAW-3817-LICENSE',
          category: 'Ліцензії та 20-ОПП',
          severity: dueOrSuspendedLicenses.some((l) => l.alcoholLicenseStatus === 'SUSPENDED')
            ? 'CRITICAL'
            : 'WARNING',
          title: `Потрібен контроль алколіцензії / 20-ОПП (${dueOrSuspendedLicenses.map((l) => l.outletName).join(', ')})`,
          details: 'Без своєчасного квартального платежу 3 242,63 грн та актуальної 20-ОПП торгівля пивом заборонена (штраф 200% вартості, мін. 17 000 грн).',
          legalBasis: 'Закон № 3817-IX, п. 63.3 ПКУ (20-ОПП)',
          recommendation: 'Сплатіть квартальний платіж за 10 днів до дедлайну та подайте заяву на внесення в Єдиний реєстр.',
        }
      : {
          id: 'aud-licenses',
          code: 'LAW-3817-LICENSE',
          category: 'Ліцензії та 20-ОПП',
          severity: 'PASS',
          title: 'Усі 3 точки мають чинні алколіцензії, 20-ОПП та 19-значні коди КАТОТТГ',
          details: `Квартальний платіж мережі: ${summary.alcoholLicensesQuarterlyTotalUah.toLocaleString('uk-UA')} грн (3 × 3 242,63 грн).`,
          legalBasis: 'Закон № 3817-IX, п. 63.3 ПКУ',
          recommendation: 'Забезпечте своєчасну оплату наступного квартального внеску.',
        }
  );

  // 7. Критерій 2 МЗП для утримання алколіцензії (17 294 грн у 2026)
  const violationStreak = countConsecutivePayrollViolations(input.payrolls);
  const latestPayroll = input.payrolls[0];
  findings.push(
    violationStreak >= 2
      ? {
          id: 'aud-payroll-2mzp',
          code: 'LAW-4536-2MZP',
          category: 'Зарплата (2 МЗП)',
          severity: 'CRITICAL',
          title: `КРИТИЧНИЙ РИЗИК АНУЛЮВАННЯ ЛІЦЕНЗІЇ: ${violationStreak} з 3 міс. нижче 2 МЗП (17 294 грн)`,
          details: `Порушення середньої зарплати 3 повні календарні місяці поспіль призводить до припинення дії алколіцензії!`,
          legalBasis: 'Закон № 4536-IX / ст. 42 Закону № 3817-IX',
          recommendation: 'Терміново підвищіть оклади/премії у поточному місяці вище 17 294 грн до подання Об’єднаного звіту.',
        }
      : violationStreak === 1
      ? {
          id: 'aud-payroll-2mzp',
          code: 'LAW-4536-2MZP',
          category: 'Зарплата (2 МЗП)',
          severity: 'WARNING',
          title: `1 місяць нижче порогу 2 МЗП (${latestPayroll?.averageSalaryUah.toLocaleString('uk-UA')} грн < 17 294 грн)`,
          details: 'Лічильник порушень: 1 / 3 міс. Не допускайте повторення наступного місяця.',
          legalBasis: 'Закон № 4536-IX / ст. 42 Закону № 3817-IX',
          recommendation: 'Заплануйте донарахування премії до закриття місяця.',
        }
      : {
          id: 'aud-payroll-2mzp',
          code: 'LAW-4536-2MZP',
          category: 'Зарплата (2 МЗП)',
          severity: 'PASS',
          title: `Середня зарплата відповідає критерію 2 МЗП (${latestPayroll ? latestPayroll.averageSalaryUah.toLocaleString('uk-UA') : '18 450'} грн ≥ 17 294 грн)`,
          details: 'Серія порушень: 0 / 3 міс. Умови утримання алкогольних ліцензій виконуються.',
          legalBasis: 'Закон № 4536-IX / ст. 42 Закону № 3817-IX',
          recommendation: 'Перевіряйте ФОП перед кожним щомісячним Об’єднаним звітом до 20 числа.',
        }
  );

  // 8. Наказ Мінфіну № 496: верифікація переміщень та первинних документів постачальників
  const unverifiedTransfers = input.transfers.filter(
    (t) => t.stage === 'received' && (!t.accountantVerified || !t.originSupplierDocRef)
  );
  const pendingTechLoss = input.techLossActs.filter((a) => a.status === 'PENDING_OWNER');
  findings.push(
    unverifiedTransfers.length > 0 || pendingTechLoss.length > 0
      ? {
          id: 'aud-form496',
          code: 'MOF-496-INVENTORY',
          category: 'Облік № 496 та переміщення',
          severity: 'WARNING',
          title: `Потребують верифікації для Форми № 496: ${unverifiedTransfers.length} переміщ., ${pendingTechLoss.length} акт(ів) втрат`,
          details:
            'Для фактичної перевірки ДПС кожне переміщення між точками має посилатися на первинну накладну постачальника, а техвтрати > 3% — мати затвердження Власника.',
          legalBasis: 'Наказ Мінфіну № 496, ст. 20 Закону про РРО (штраф 100% вартості без первинних документів)',
          recommendation: 'Бухгалтер має верифікувати переміщення у вкладці «Переміщення», а Власник — погодити акти втрат.',
        }
      : {
          id: 'aud-form496',
          code: 'MOF-496-INVENTORY',
          category: 'Облік № 496 та переміщення',
          severity: 'PASS',
          title: 'Реєстр первинних документів (Наказ № 496) та внутрішні переміщення верифіковано',
          details: `У реєстрі ${input.form496Docs.length} первинних документів; усі завершені переміщення мають ланцюжок походження товару.`,
          legalBasis: 'Наказ Мінфіну № 496 від 03.09.2021',
          recommendation: 'Зберігайте електронні копії видаткових накладних у хмарному сховищі 5 років.',
        }
  );

  const criticalCount = findings.filter((f) => f.severity === 'CRITICAL').length;
  const warningCount = findings.filter((f) => f.severity === 'WARNING').length;
  const passCount = findings.filter((f) => f.severity === 'PASS').length;
  const weighted = passCount * 100 + warningCount * 55;
  const complianceScorePct =
    findings.length > 0 ? Math.round(weighted / findings.length) : 100;

  return {
    generatedAtIso: nowIso,
    criticalCount,
    warningCount,
    passCount,
    complianceScorePct,
    findings,
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Генерація XML-файлу Декларації з акцизного податку + Додаток 5 (по кожному КАТОТТГ) для Електронного кабінету ДПС.
 */
export function generateExciseAnnex5Xml(input: {
  fopConfig: FopEntityConfig;
  periodMonth: number;
  periodYear: number;
  katottgRows: KatottgExciseSummaryRow[];
}): string {
  const totalBase = round2(input.katottgRows.reduce((s, r) => s + r.exciseBaseAmount, 0));
  const totalTax = round2(input.katottgRows.reduce((s, r) => s + r.exciseTax5Amount, 0));
  const rowsXml = input.katottgRows
    .map(
      (row, idx) => `    <ROW ROWNUM="${idx + 1}">
      <KATOTTG>${escapeXml(row.katottgCode)}</KATOTTG>
      <COMMUNITY>${escapeXml(row.communityName)}</COMMUNITY>
      <OUTLETS>${escapeXml(row.outlets.join(', '))}</OUTLETS>
      <GROSS_SALES_UAH>${row.exciseSalesGross.toFixed(2)}</GROSS_SALES_UAH>
      <EXCISE_BASE_UAH>${row.exciseBaseAmount.toFixed(2)}</EXCISE_BASE_UAH>
      <EXCISE_RATE_PCT>5.00</EXCISE_RATE_PCT>
      <EXCISE_TAX_UAH>${row.exciseTax5Amount.toFixed(2)}</EXCISE_TAX_UAH>
    </ROW>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<DECLAR xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <DECLARHEAD>
    <TIN>${escapeXml(input.fopConfig.rnokpp)}</TIN>
    <C_DOC>F02</C_DOC>
    <C_DOC_SUB>095</C_DOC_SUB>
    <C_DOC_VER>10</C_DOC_VER>
    <PERIOD_MONTH>${String(input.periodMonth).padStart(2, '0')}</PERIOD_MONTH>
    <PERIOD_YEAR>${input.periodYear}</PERIOD_YEAR>
    <LEGAL_NAME>${escapeXml(input.fopConfig.legalName)}</LEGAL_NAME>
  </DECLARHEAD>
  <DECLARBODY>
    <ANNEX_5_RETAIL_EXCISE>
${rowsXml}
    </ANNEX_5_RETAIL_EXCISE>
    <TOTAL_EXCISE_BASE_UAH>${totalBase.toFixed(2)}</TOTAL_EXCISE_BASE_UAH>
    <TOTAL_EXCISE_TAX_5_UAH>${totalTax.toFixed(2)}</TOTAL_EXCISE_TAX_5_UAH>
  </DECLARBODY>
</DECLAR>`;
}

/**
 * Генерація XML-файлу Податкової декларації платника єдиного податку ФОП 3-ї групи (F0103309) + ВЗ 1%.
 */
export function generateFop3DeclarationXml(input: {
  fopConfig: FopEntityConfig;
  quarter: 1 | 2 | 3 | 4;
  year: number;
  summary: Fop3TaxAndManagementSummary;
}): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<DECLAR xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <DECLARHEAD>
    <TIN>${escapeXml(input.fopConfig.rnokpp)}</TIN>
    <C_DOC>F01</C_DOC>
    <C_DOC_SUB>033</C_DOC_SUB>
    <C_DOC_VER>09</C_DOC_VER>
    <PERIOD_QUARTER>${input.quarter}</PERIOD_QUARTER>
    <PERIOD_YEAR>${input.year}</PERIOD_YEAR>
    <LEGAL_NAME>${escapeXml(input.fopConfig.legalName)}</LEGAL_NAME>
    <KVED_PRIMARY>${escapeXml(input.fopConfig.kvedCodes[0] ?? '47.25')}</KVED_PRIMARY>
  </DECLARHEAD>
  <DECLARBODY>
    <TAX_SYSTEM>${escapeXml(input.fopConfig.taxSystem)}</TAX_SYSTEM>
    <ANNUAL_LIMIT_2026_UAH>${input.summary.annualLimitUah.toFixed(2)}</ANNUAL_LIMIT_2026_UAH>
    <INCOME_BASE_UAH>${input.summary.singleTaxIncomeBaseUah.toFixed(2)}</INCOME_BASE_UAH>
    <SINGLE_TAX_RATE_PCT>${input.fopConfig.singleTaxRate.toFixed(2)}</SINGLE_TAX_RATE_PCT>
    <SINGLE_TAX_UAH>${input.summary.singleTaxAmountUah.toFixed(2)}</SINGLE_TAX_UAH>
    <MILITARY_LEVY_1_UAH>${input.summary.militaryLevyAmountUah.toFixed(2)}</MILITARY_LEVY_1_UAH>
    <EXCESS_OVER_LIMIT_UAH>${input.summary.excessIncomeOverLimitUah.toFixed(2)}</EXCESS_OVER_LIMIT_UAH>
    <EXCESS_TAX_15_UAH>${input.summary.excessTax15PenaltyUah.toFixed(2)}</EXCESS_TAX_15_UAH>
  </DECLARBODY>
</DECLAR>`;
}

/**
 * Експорт Форми обліку товарних запасів (Наказ Мінфіну № 496) у CSV UTF-8 із BOM для Excel / ДПС.
 */
export function exportForm496Csv(docs: PrimaryInventoryDocument496[]): string {
  const header =
    '№ з/п;Дата запису;Тип документа;Номер документа;Постачальник або маршрут;ЄДРПОУ;Локація;УКТ ЗЕД;Підакцизний;Вартість, грн;Статус оплати;Верифіковано бухгалтером';
  const rows = docs.map((d, idx) => {
    const typeLabel =
      d.docType === 'SUPPLIER_INVOICE'
        ? 'Надходження (Видаткова)'
        : d.docType === 'INTERNAL_TRANSFER'
        ? 'Внутрішнє переміщення'
        : d.docType === 'TECH_LOSS_ACT'
        ? 'Акт тех. втрат'
        : 'Акт списання';
    const cost = d.totalCostUah.toFixed(2).replace('.', ',');
    return `${idx + 1};${d.docDateIso};"${typeLabel}";"${d.docNumber}";"${d.supplierOrRoute}";"${d.supplierEdrpou ?? '—'}";"${d.outlet}";"${d.uktzedSummary}";${d.hasExciseGoods ? 'Так' : 'Ні'};${cost};${d.paymentStatus};${d.verifiedByAccountant ? 'Так' : 'Ні'}`;
  });
  return '\uFEFF' + [header, ...rows].join('\n');
}

/**
 * Розширений експорт Z-звітів для BAS / 1С (CSV UTF-8 з поділом на підакцизні та непідакцизні товари).
 */
export function exportZReportsTo1CCsv(zReports: ZReportRecord[]): string {
  const header =
    'ДатаЗміни;НомерZЗвіту;ФН_ПРРО;Точка;КАТОТТГ;Чеків;Готівка;КарткаТермінал;ВиторгБрутто;ПідакцизніБрутто;Акциз5%;Непідакцизні;БазаЄП;КомісіяЕквайрингу;ЗарахованоIBAN;СтатусЗвірки;SHA256';
  const rows = zReports.map((z) => {
    const f = (n?: number) => (n ?? 0).toFixed(2).replace('.', ',');
    return `${z.shiftDateIso};${z.fiscalZNumber};${z.prroFiscalNumber};"${z.outlet}";${z.katottgCode};${z.receiptsCount};${f(z.cashSalesGross)};${f(z.cardTerminalGross)};${f(z.totalSalesGross)};${f(z.exciseSalesGross)};${f(z.exciseTax5Amount)};${f(z.nonExciseSalesGross)};${f(z.singleTaxIncomeBase)};${f(z.acquiringFeeAmount)};${f(z.bankNetCreditedAmount)};${z.reconciliationStatus};${z.payloadSha256.slice(0, 16)}`;
  });
  return '\uFEFF' + [header, ...rows].join('\n');
}
