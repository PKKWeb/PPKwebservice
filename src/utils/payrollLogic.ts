import type {
  EmployeeMonthlyPayrollRow,
  EmployeeSalaryConfig,
  EmployeeSalaryHistoryPoint,
  EmployeeShiftCashRecord,
  MonthlySalesPlan,
  PosReceipt,
  RetailOutlet,
  UserProfile,
  ZReportRecord,
} from '../types/crm';

export const PAYROLL_2026_MIN_AVG_2MZP_UAH = 17_294;
export const DEFAULT_SHIFT_COMMISSION_PCT = 5;

const UK_MONTH_NAMES = [
  'Січень',
  'Лютий',
  'Березень',
  'Квітень',
  'Травень',
  'Червень',
  'Липень',
  'Серпень',
  'Вересень',
  'Жовтень',
  'Листопад',
  'Грудень',
];

const UK_MONTH_SHORT = [
  'Січ',
  'Лют',
  'Бер',
  'Кві',
  'Тра',
  'Чер',
  'Лип',
  'Сер',
  'Вер',
  'Жов',
  'Лис',
  'Груд',
];

const RETAIL_OUTLETS_LIST: RetailOutlet[] = [
  'Точка «Центр»',
  'Точка «Таїрова»',
  'Точка «Привоз»',
];

export function round2(val: number): number {
  return Math.round((Number.isFinite(val) ? val : 0) * 100) / 100;
}

export function formatMonthIsoLabel(monthIso: string): { monthLabel: string; shortLabel: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(monthIso.trim());
  if (!match) {
    return { monthLabel: monthIso, shortLabel: monthIso };
  }
  const year = Number(match[1]);
  const monthIdx = Math.max(0, Math.min(11, Number(match[2]) - 1));
  return {
    monthLabel: `${UK_MONTH_NAMES[monthIdx]} ${year}`,
    shortLabel: UK_MONTH_SHORT[monthIdx],
  };
}

export function getDefaultSalaryConfigForClass(
  classId: UserProfile['classId']
): EmployeeSalaryConfig {
  switch (classId) {
    case 'owner':
      return { baseRateUah: 28000, planBonusRateUah: 35000, shiftCommissionPct: 5, planScope: 'network' };
    case 'manager':
      return { baseRateUah: 22000, planBonusRateUah: 27000, shiftCommissionPct: 5, planScope: 'network' };
    case 'accountant':
      return { baseRateUah: 21000, planBonusRateUah: 24500, shiftCommissionPct: 5, planScope: 'network' };
    case 'warehouse_keeper':
      return { baseRateUah: 17500, planBonusRateUah: 20500, shiftCommissionPct: 5, planScope: 'network' };
    case 'cashier':
    default:
      return { baseRateUah: 14000, planBonusRateUah: 17500, shiftCommissionPct: 5, planScope: 'outlet' };
  }
}

export function normalizeSalaryConfig(
  employee: Pick<UserProfile, 'classId' | 'assignedOutlet' | 'salaryConfig'>
): EmployeeSalaryConfig {
  const fallback = getDefaultSalaryConfigForClass(employee.classId);
  const cfg = employee.salaryConfig;
  if (!cfg) return fallback;
  const baseRateUah = round2(Math.max(0, cfg.baseRateUah));
  const planBonusRateUah = round2(Math.max(baseRateUah, cfg.planBonusRateUah));
  const shiftCommissionPct = round2(Math.max(0, Math.min(50, cfg.shiftCommissionPct)));
  const planScope =
    cfg.planScope === 'outlet' && employee.assignedOutlet ? 'outlet' : cfg.planScope === 'outlet' ? 'network' : 'network';
  return {
    ...cfg,
    baseRateUah,
    planBonusRateUah,
    shiftCommissionPct,
    planScope: employee.assignedOutlet && cfg.planScope === 'outlet' ? 'outlet' : planScope,
  };
}

export interface MonthlyOutletCashSummary {
  monthIso: string;
  outletActualsUah: Record<RetailOutlet, number>;
  networkActualCashUah: number;
  livePosExtraByOutlet: Record<RetailOutlet, number>;
}

/**
 * Обчислює фактичні загальні каси по кожній роздрібній точці та по мережі за календарний місяць
 * (поєднує історичні зміни + закриті Z-звіти ПРРО + відкриту живу POS-зміну без подвійного обліку).
 */
export function computeMonthlyOutletActuals(input: {
  monthIso: string;
  shiftRecords: EmployeeShiftCashRecord[];
  zReports: ZReportRecord[];
  posReceipts: PosReceipt[];
}): MonthlyOutletCashSummary {
  const outletActualsUah: Record<RetailOutlet, number> = {
    'Точка «Центр»': 0,
    'Точка «Таїрова»': 0,
    'Точка «Привоз»': 0,
  };
  const livePosExtraByOutlet: Record<RetailOutlet, number> = {
    'Точка «Центр»': 0,
    'Точка «Таїрова»': 0,
    'Точка «Привоз»': 0,
  };

  // 1. Історичні та ручні записи змін для роздрібних точок
  for (const s of input.shiftRecords) {
    if (s.monthIso !== input.monthIso) continue;
    if ((RETAIL_OUTLETS_LIST as string[]).includes(s.outlet)) {
      outletActualsUah[s.outlet as RetailOutlet] = round2(
        outletActualsUah[s.outlet as RetailOutlet] + s.cashRegisterTotalUah
      );
    }
  }

  // 2. Закриті Z-звіти ПРРО за цей місяць
  const coveredOutletDates = new Set<string>();
  for (const z of input.zReports) {
    if (!z.shiftDateIso.startsWith(input.monthIso)) continue;
    coveredOutletDates.add(`${z.outlet}::${z.shiftDateIso}`);
    outletActualsUah[z.outlet] = round2(outletActualsUah[z.outlet] + z.totalSalesGross);
  }

  // 3. Живі чеки відкритої POS-зміни, які ще не закриті Z-звітом за відповідну дату
  for (const r of input.posReceipts) {
    const iso = r.isoDate ?? '';
    if (!iso.startsWith(input.monthIso)) continue;
    if (!(RETAIL_OUTLETS_LIST as string[]).includes(r.outlet)) continue;
    const outlet = r.outlet as RetailOutlet;
    if (coveredOutletDates.has(`${outlet}::${iso}`)) continue;
    outletActualsUah[outlet] = round2(outletActualsUah[outlet] + r.total);
    livePosExtraByOutlet[outlet] = round2(livePosExtraByOutlet[outlet] + r.total);
  }

  const networkActualCashUah = round2(
    outletActualsUah['Точка «Центр»'] +
      outletActualsUah['Точка «Таїрова»'] +
      outletActualsUah['Точка «Привоз»']
  );

  return {
    monthIso: input.monthIso,
    outletActualsUah,
    networkActualCashUah,
    livePosExtraByOutlet,
  };
}

export function getOrFallbackMonthlyPlan(
  monthIso: string,
  plans: MonthlySalesPlan[]
): MonthlySalesPlan {
  const existing = plans.find((p) => p.monthIso === monthIso);
  if (existing) return existing;
  const { monthLabel, shortLabel } = formatMonthIsoLabel(monthIso);
  const latest = [...plans].sort((a, b) => b.monthIso.localeCompare(a.monthIso))[0];
  return {
    monthIso,
    monthLabel,
    shortLabel,
    networkTargetCashUah: latest?.networkTargetCashUah ?? 600_000,
    outletTargetsUah: latest?.outletTargetsUah ?? {
      'Точка «Центр»': 240_000,
      'Точка «Таїрова»': 190_000,
      'Точка «Привоз»': 170_000,
    },
    updatedAtIso: new Date().toISOString(),
    updatedBy: 'Система',
  };
}

export function calculateEmployeeMonthlyPayroll(input: {
  employee: UserProfile;
  monthIso: string;
  plans: MonthlySalesPlan[];
  shiftRecords: EmployeeShiftCashRecord[];
  zReports: ZReportRecord[];
  posReceipts: PosReceipt[];
  outletActualsCache?: MonthlyOutletCashSummary;
}): EmployeeMonthlyPayrollRow {
  const { employee, monthIso, plans, shiftRecords, zReports, posReceipts } = input;
  const salaryCfg = normalizeSalaryConfig(employee);
  const plan = getOrFallbackMonthlyPlan(monthIso, plans);
  const actuals =
    input.outletActualsCache ??
    computeMonthlyOutletActuals({ monthIso, shiftRecords, zReports, posReceipts });

  // Рахуємо відпрацьовані зміни та сумарну касу співробітника на цих змінах
  const empShifts = shiftRecords.filter(
    (s) => s.employeeId === employee.employeeId && s.monthIso === monthIso
  );
  let shiftsWorkedCount = empShifts.length;
  let workedShiftsCashUah = round2(
    empShifts.reduce((acc, s) => acc + s.cashRegisterTotalUah, 0)
  );
  let includesLivePos = false;

  // Додаємо закриті Z-звіти, закриті саме цим співробітником
  const coveredOutletDatesForEmp = new Set<string>();
  const empZReports = zReports.filter(
    (z) =>
      z.shiftDateIso.startsWith(monthIso) &&
      (z.closedByEmployeeId === employee.employeeId ||
        z.closedByName.toLowerCase() === employee.fullName.toLowerCase())
  );
  for (const z of empZReports) {
    shiftsWorkedCount += 1;
    workedShiftsCashUah = round2(workedShiftsCashUah + z.totalSalesGross);
    coveredOutletDatesForEmp.add(`${z.outlet}::${z.shiftDateIso}`);
  }

  // Для офісних/складських ролей, чия премія залежить від загальної каси мережі,
  // живі Z-звіти та відкриті POS-чеки додаються як частка поточної зміни
  if (employee.classId === 'cashier' && employee.assignedOutlet) {
    const liveCash = actuals.livePosExtraByOutlet[employee.assignedOutlet] ?? 0;
    if (liveCash > 0) {
      workedShiftsCashUah = round2(workedShiftsCashUah + liveCash);
      shiftsWorkedCount += 1;
      includesLivePos = true;
    }
  } else {
    // Керівник / Власник / Бухгалтер / Комірник: додаємо живі Z-звіти + відкриті POS-чеки мережі за місяць
    const allMonthZTotal = zReports
      .filter((z) => z.shiftDateIso.startsWith(monthIso))
      .reduce((acc, z) => acc + z.totalSalesGross, 0);
    const allLivePos =
      actuals.livePosExtraByOutlet['Точка «Центр»'] +
      actuals.livePosExtraByOutlet['Точка «Таїрова»'] +
      actuals.livePosExtraByOutlet['Точка «Привоз»'];
    // Додаємо лише ті Z-звіти, які ще не враховані через empZReports
    const nonEmpZTotal = Math.max(
      0,
      allMonthZTotal - empZReports.reduce((acc, z) => acc + z.totalSalesGross, 0)
    );
    const networkDelta = round2((nonEmpZTotal + allLivePos) * 0.35);
    if (networkDelta > 0) {
      workedShiftsCashUah = round2(workedShiftsCashUah + networkDelta);
      if (allLivePos > 0) includesLivePos = true;
    }
  }

  // Перевірка виконання місячного плану (по точці для касира, по мережі для офісу/складу)
  const useOutletPlan = salaryCfg.planScope === 'outlet' && Boolean(employee.assignedOutlet);
  const planActualCashUah = useOutletPlan && employee.assignedOutlet
    ? actuals.outletActualsUah[employee.assignedOutlet]
    : actuals.networkActualCashUah;
  const planTargetCashUah = useOutletPlan && employee.assignedOutlet
    ? plan.outletTargetsUah[employee.assignedOutlet]
    : plan.networkTargetCashUah;

  const planProgressPct =
    planTargetCashUah > 0
      ? Math.round((planActualCashUah / planTargetCashUah) * 1000) / 10
      : 0;
  const planAchieved = planTargetCashUah > 0 && planActualCashUah >= planTargetCashUah;

  // У разі виконання плану — ставка перераховується на індивідуальну planBonusRateUah
  const appliedRateUah = planAchieved ? salaryCfg.planBonusRateUah : salaryCfg.baseRateUah;
  const planRecalcDeltaUah = round2(appliedRateUah - salaryCfg.baseRateUah);

  // 5% (або індивідуальний %) від загальних кас на відпрацьованих змінах за календарний місяць
  const commissionAmountUah = round2(
    workedShiftsCashUah * (salaryCfg.shiftCommissionPct / 100)
  );
  const totalSalaryUah = round2(appliedRateUah + commissionAmountUah);
  // Орієнтовно на руки (ПДФО 18% + ВЗ 5% у 2026 р.)
  const estimatedNetUah = round2(totalSalaryUah * 0.77);

  return {
    employeeId: employee.employeeId,
    fullName: employee.fullName,
    displayName: employee.displayName,
    initial: employee.initial,
    position: employee.position,
    classId: employee.classId,
    outletLabel: employee.assignedOutlet ?? employee.primaryOutlet,
    assignedOutlet: employee.assignedOutlet,
    monthIso,
    monthLabel: plan.monthLabel,
    shiftsWorkedCount,
    workedShiftsCashUah,
    planActualCashUah,
    planTargetCashUah,
    planProgressPct,
    planAchieved,
    baseRateUah: salaryCfg.baseRateUah,
    planBonusRateUah: salaryCfg.planBonusRateUah,
    appliedRateUah,
    planRecalcDeltaUah,
    shiftCommissionPct: salaryCfg.shiftCommissionPct,
    commissionAmountUah,
    totalSalaryUah,
    estimatedNetUah,
    meets2Mzp2026: totalSalaryUah >= PAYROLL_2026_MIN_AVG_2MZP_UAH,
    includesLivePos,
  };
}

export interface MonthlyPayrollTableSummary {
  monthIso: string;
  monthLabel: string;
  plan: MonthlySalesPlan;
  outletActuals: MonthlyOutletCashSummary;
  rows: EmployeeMonthlyPayrollRow[];
  totalShifts: number;
  totalWorkedCashUah: number;
  totalBaseRatesUah: number;
  totalPlanBonusDeltaUah: number;
  totalCommissionUah: number;
  totalPayrollGrossUah: number;
  averageSalaryUah: number;
  meets2MzpNetwork: boolean;
  planAchievedCount: number;
}

export function calculateMonthlyPayrollTable(input: {
  employees: UserProfile[];
  monthIso: string;
  plans: MonthlySalesPlan[];
  shiftRecords: EmployeeShiftCashRecord[];
  zReports: ZReportRecord[];
  posReceipts: PosReceipt[];
}): MonthlyPayrollTableSummary {
  const plan = getOrFallbackMonthlyPlan(input.monthIso, input.plans);
  const outletActuals = computeMonthlyOutletActuals({
    monthIso: input.monthIso,
    shiftRecords: input.shiftRecords,
    zReports: input.zReports,
    posReceipts: input.posReceipts,
  });

  const rows = input.employees.map((employee) =>
    calculateEmployeeMonthlyPayroll({
      employee,
      monthIso: input.monthIso,
      plans: input.plans,
      shiftRecords: input.shiftRecords,
      zReports: input.zReports,
      posReceipts: input.posReceipts,
      outletActualsCache: outletActuals,
    })
  );

  const totalShifts = rows.reduce((s, r) => s + r.shiftsWorkedCount, 0);
  const totalWorkedCashUah = round2(rows.reduce((s, r) => s + r.workedShiftsCashUah, 0));
  const totalBaseRatesUah = round2(rows.reduce((s, r) => s + r.baseRateUah, 0));
  const totalPlanBonusDeltaUah = round2(rows.reduce((s, r) => s + r.planRecalcDeltaUah, 0));
  const totalCommissionUah = round2(rows.reduce((s, r) => s + r.commissionAmountUah, 0));
  const totalPayrollGrossUah = round2(rows.reduce((s, r) => s + r.totalSalaryUah, 0));
  const averageSalaryUah =
    rows.length > 0 ? round2(totalPayrollGrossUah / rows.length) : 0;
  const planAchievedCount = rows.filter((r) => r.planAchieved).length;

  return {
    monthIso: input.monthIso,
    monthLabel: plan.monthLabel,
    plan,
    outletActuals,
    rows,
    totalShifts,
    totalWorkedCashUah,
    totalBaseRatesUah,
    totalPlanBonusDeltaUah,
    totalCommissionUah,
    totalPayrollGrossUah,
    averageSalaryUah,
    meets2MzpNetwork: averageSalaryUah >= PAYROLL_2026_MIN_AVG_2MZP_UAH,
    planAchievedCount,
  };
}

export function buildEmployeeSalaryHistory(input: {
  employee: UserProfile;
  monthsIso: string[];
  currentMonthIso: string;
  plans: MonthlySalesPlan[];
  shiftRecords: EmployeeShiftCashRecord[];
  zReports: ZReportRecord[];
  posReceipts: PosReceipt[];
  outletActualsByMonthOverride?: Record<string, Record<RetailOutlet, number>>;
}): EmployeeSalaryHistoryPoint[] {
  const ordered = [...input.monthsIso].sort((a, b) => a.localeCompare(b));
  return ordered.map((monthIso) => {
    const baseActuals = computeMonthlyOutletActuals({
      monthIso,
      shiftRecords: input.shiftRecords,
      zReports: input.zReports,
      posReceipts: input.posReceipts,
    });
    const overrideOutlets = input.outletActualsByMonthOverride?.[monthIso];
    const outletActualsCache: MonthlyOutletCashSummary = overrideOutlets
      ? {
          monthIso,
          outletActualsUah: {
            'Точка «Центр»': round2(
              Math.max(overrideOutlets['Точка «Центр»'] ?? 0, baseActuals.outletActualsUah['Точка «Центр»']) +
                baseActuals.livePosExtraByOutlet['Точка «Центр»']
            ),
            'Точка «Таїрова»': round2(
              Math.max(overrideOutlets['Точка «Таїрова»'] ?? 0, baseActuals.outletActualsUah['Точка «Таїрова»']) +
                baseActuals.livePosExtraByOutlet['Точка «Таїрова»']
            ),
            'Точка «Привоз»': round2(
              Math.max(overrideOutlets['Точка «Привоз»'] ?? 0, baseActuals.outletActualsUah['Точка «Привоз»']) +
                baseActuals.livePosExtraByOutlet['Точка «Привоз»']
            ),
          },
          networkActualCashUah: 0,
          livePosExtraByOutlet: baseActuals.livePosExtraByOutlet,
        }
      : baseActuals;
    if (overrideOutlets) {
      outletActualsCache.networkActualCashUah = round2(
        outletActualsCache.outletActualsUah['Точка «Центр»'] +
          outletActualsCache.outletActualsUah['Точка «Таїрова»'] +
          outletActualsCache.outletActualsUah['Точка «Привоз»']
      );
    }

    const row = calculateEmployeeMonthlyPayroll({
      employee: input.employee,
      monthIso,
      plans: input.plans,
      shiftRecords: input.shiftRecords,
      zReports: input.zReports,
      posReceipts: input.posReceipts,
      outletActualsCache,
    });
    const { shortLabel } = formatMonthIsoLabel(monthIso);
    return {
      monthIso,
      monthLabel: row.monthLabel,
      shortLabel,
      shiftsWorkedCount: row.shiftsWorkedCount,
      workedShiftsCashUah: row.workedShiftsCashUah,
      appliedRateUah: row.appliedRateUah,
      baseRateUah: row.baseRateUah,
      planBonusRateUah: row.planBonusRateUah,
      planRecalcDeltaUah: row.planRecalcDeltaUah,
      commissionAmountUah: row.commissionAmountUah,
      totalSalaryUah: row.totalSalaryUah,
      planAchieved: row.planAchieved,
      planProgressPct: row.planProgressPct,
      planActualCashUah: row.planActualCashUah,
      planTargetCashUah: row.planTargetCashUah,
      isCurrent: monthIso === input.currentMonthIso,
    };
  });
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportPayrollSheetCsv(summary: MonthlyPayrollTableSummary): string {
  const headers = [
    'Місяць',
    'Співробітник',
    'Посада',
    'Локація',
    'Змін',
    'Каса на змінах (грн)',
    'Базова ставка (грн)',
    'Ставка при плані (грн)',
    'Застосована ставка (грн)',
    'План виконано',
    '% від кас',
    'Нараховано % (грн)',
    'Всього нараховано брутто (грн)',
    'Орієнтовно на руки (грн)',
  ];
  const lines = [headers.map(escapeCsvCell).join(';')];
  for (const r of summary.rows) {
    lines.push(
      [
        summary.monthLabel,
        r.fullName,
        r.position,
        r.outletLabel,
        r.shiftsWorkedCount,
        r.workedShiftsCashUah.toFixed(2),
        r.baseRateUah.toFixed(2),
        r.planBonusRateUah.toFixed(2),
        r.appliedRateUah.toFixed(2),
        r.planAchieved ? 'Так' : 'Ні',
        `${r.shiftCommissionPct}%`,
        r.commissionAmountUah.toFixed(2),
        r.totalSalaryUah.toFixed(2),
        r.estimatedNetUah.toFixed(2),
      ]
        .map(escapeCsvCell)
        .join(';')
    );
  }
  return `\uFEFF${lines.join('\n')}`;
}
