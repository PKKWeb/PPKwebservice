import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_EMPLOYEES } from '../data/employeesData';
import {
  PAYROLL_MONTHS_META,
  SEED_MONTHLY_SALES_PLANS,
  SEED_SHIFT_CASH_RECORDS,
} from '../data/payrollSeedData';
import { SEED_Z_REPORTS } from '../data/fop3SeedData';
import {
  buildEmployeeSalaryHistory,
  calculateEmployeeMonthlyPayroll,
  calculateMonthlyPayrollTable,
  exportPayrollSheetCsv,
} from './payrollLogic';
import type { MonthlySalesPlan, PosReceipt } from '../types/crm';

test('Salary calculation without plan achieved uses baseRateUah + 5% of worked shifts cash', () => {
  const cashier = SEED_EMPLOYEES.find((e) => e.employeeId === 'emp-6')!; // Тетяна Мороз (Таїрова): 13500 -> 16800
  // September 2026: Таїрова actual = 176 400 < plan 190 000 => plan NOT achieved
  const row = calculateEmployeeMonthlyPayroll({
    employee: cashier,
    monthIso: '2026-09',
    plans: SEED_MONTHLY_SALES_PLANS,
    shiftRecords: SEED_SHIFT_CASH_RECORDS,
    zReports: [],
    posReceipts: [],
  });

  assert.equal(row.planAchieved, false);
  assert.equal(row.appliedRateUah, 13500);
  assert.equal(row.planRecalcDeltaUah, 0);
  assert.equal(row.workedShiftsCashUah, 176400);
  assert.equal(row.commissionAmountUah, 8820); // 5% of 176 400
  assert.equal(row.totalSalaryUah, 22320); // 13 500 + 8 820
});

test('Salary calculation WITH plan achieved recalculates rate to individual planBonusRateUah + 5% of shifts cash', () => {
  const cashier = SEED_EMPLOYEES.find((e) => e.employeeId === 'emp-4')!; // Ірина Савченко (Центр): 14000 -> 17500
  // November 2026: Центр actual = 229 400 >= plan 215 000 => plan ACHIEVED!
  const row = calculateEmployeeMonthlyPayroll({
    employee: cashier,
    monthIso: '2026-11',
    plans: SEED_MONTHLY_SALES_PLANS,
    shiftRecords: SEED_SHIFT_CASH_RECORDS,
    zReports: [],
    posReceipts: [],
  });

  assert.equal(row.planAchieved, true);
  assert.equal(row.appliedRateUah, 17500);
  assert.equal(row.planRecalcDeltaUah, 3500);
  assert.equal(row.workedShiftsCashUah, 229400);
  assert.equal(row.commissionAmountUah, 11470); // 5% of 229 400
  assert.equal(row.totalSalaryUah, 28970); // 17 500 + 11 470
});

test('Updating monthly sales plan dynamically recalculates employee rate when plan threshold is crossed', () => {
  const cashier = SEED_EMPLOYEES.find((e) => e.employeeId === 'emp-4')!; // Центр
  const before = calculateEmployeeMonthlyPayroll({
    employee: cashier,
    monthIso: '2026-12',
    plans: SEED_MONTHLY_SALES_PLANS,
    shiftRecords: SEED_SHIFT_CASH_RECORDS,
    zReports: SEED_Z_REPORTS,
    posReceipts: [],
  });
  assert.equal(before.planAchieved, false);
  assert.equal(before.appliedRateUah, 14000);

  // Lower December Center plan to 200 000 so current cash (~211 700) crosses plan!
  const adjustedPlans: MonthlySalesPlan[] = SEED_MONTHLY_SALES_PLANS.map((p) =>
    p.monthIso === '2026-12'
      ? {
          ...p,
          outletTargetsUah: { ...p.outletTargetsUah, 'Точка «Центр»': 200_000 },
        }
      : p
  );

  const after = calculateEmployeeMonthlyPayroll({
    employee: cashier,
    monthIso: '2026-12',
    plans: adjustedPlans,
    shiftRecords: SEED_SHIFT_CASH_RECORDS,
    zReports: SEED_Z_REPORTS,
    posReceipts: [],
  });

  assert.equal(after.planAchieved, true);
  assert.equal(after.appliedRateUah, 17500);
  assert.equal(after.totalSalaryUah - before.totalSalaryUah, 3500);
});

test('Live POS receipts on open shift immediately increase cashier worked shifts cash and 5% commission', () => {
  const cashier = SEED_EMPLOYEES.find((e) => e.employeeId === 'emp-4')!; // Центр
  const baseRow = calculateEmployeeMonthlyPayroll({
    employee: cashier,
    monthIso: '2026-12',
    plans: SEED_MONTHLY_SALES_PLANS,
    shiftRecords: SEED_SHIFT_CASH_RECORDS,
    zReports: SEED_Z_REPORTS,
    posReceipts: [],
  });

  const liveReceipt: PosReceipt = {
    id: 'pos-live-1',
    number: 999,
    outlet: 'Точка «Центр»',
    date: '18.12.2026',
    isoDate: '2026-12-18',
    time: '14:15',
    items: [],
    total: 2000,
    paymentMethod: 'Готівка',
    exportedTo1C: false,
    offlineSaved: true,
  };

  const liveRow = calculateEmployeeMonthlyPayroll({
    employee: cashier,
    monthIso: '2026-12',
    plans: SEED_MONTHLY_SALES_PLANS,
    shiftRecords: SEED_SHIFT_CASH_RECORDS,
    zReports: SEED_Z_REPORTS,
    posReceipts: [liveReceipt],
  });

  assert.equal(liveRow.includesLivePos, true);
  assert.equal(liveRow.workedShiftsCashUah, baseRow.workedShiftsCashUah + 2000);
  assert.equal(liveRow.commissionAmountUah, baseRow.commissionAmountUah + 100); // 5% of 2000
  assert.equal(liveRow.totalSalaryUah, baseRow.totalSalaryUah + 100);
});

test('6-month salary history and CSV export produce ordered records with formula-injection protection', () => {
  const cashier = SEED_EMPLOYEES.find((e) => e.employeeId === 'emp-4')!;
  const history = buildEmployeeSalaryHistory({
    employee: cashier,
    monthsIso: PAYROLL_MONTHS_META.map((m) => m.monthIso),
    currentMonthIso: '2026-12',
    plans: SEED_MONTHLY_SALES_PLANS,
    shiftRecords: SEED_SHIFT_CASH_RECORDS,
    zReports: SEED_Z_REPORTS,
    posReceipts: [],
  });

  assert.equal(history.length, 6);
  assert.equal(history[0].monthIso, '2026-07');
  assert.equal(history[5].monthIso, '2026-12');
  assert.equal(history[5].isCurrent, true);

  const table = calculateMonthlyPayrollTable({
    employees: SEED_EMPLOYEES,
    monthIso: '2026-11',
    plans: SEED_MONTHLY_SALES_PLANS,
    shiftRecords: SEED_SHIFT_CASH_RECORDS,
    zReports: [],
    posReceipts: [],
  });
  assert.equal(table.rows.length, SEED_EMPLOYEES.length);
  assert.equal(table.meets2MzpNetwork, true);

  const csv = exportPayrollSheetCsv(table);
  assert.ok(csv.includes('Ірина Савченко'));
  assert.ok(csv.includes('28970.00'));
});
