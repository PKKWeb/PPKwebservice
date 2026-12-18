import type {
  EmployeeShiftCashRecord,
  MonthlySalesPlan,
  RetailOutlet,
} from '../types/crm';

export const PAYROLL_MONTHS_META: Array<{
  monthIso: string;
  monthLabel: string;
  shortLabel: string;
}> = [
  { monthIso: '2026-07', monthLabel: 'Липень 2026', shortLabel: 'Лип' },
  { monthIso: '2026-08', monthLabel: 'Серпень 2026', shortLabel: 'Сер' },
  { monthIso: '2026-09', monthLabel: 'Вересень 2026', shortLabel: 'Вер' },
  { monthIso: '2026-10', monthLabel: 'Жовтень 2026', shortLabel: 'Жов' },
  { monthIso: '2026-11', monthLabel: 'Листопад 2026', shortLabel: 'Лис' },
  { monthIso: '2026-12', monthLabel: 'Грудень 2026', shortLabel: 'Груд' },
];

export const SEED_MONTHLY_SALES_PLANS: MonthlySalesPlan[] = [
  {
    monthIso: '2026-07',
    monthLabel: 'Липень 2026',
    shortLabel: 'Лип',
    networkTargetCashUah: 680_000,
    outletTargetsUah: {
      'Точка «Центр»': 270_000,
      'Точка «Таїрова»': 210_000,
      'Точка «Привоз»': 200_000,
    },
    updatedAtIso: '2026-06-30T17:00:00.000Z',
    updatedBy: 'Даніїл Коваленко',
    note: 'Літній пік сезону по розливному пиву та сидру',
  },
  {
    monthIso: '2026-08',
    monthLabel: 'Серпень 2026',
    shortLabel: 'Сер',
    networkTargetCashUah: 710_000,
    outletTargetsUah: {
      'Точка «Центр»': 285_000,
      'Точка «Таїрова»': 220_000,
      'Точка «Привоз»': 205_000,
    },
    updatedAtIso: '2026-07-31T17:30:00.000Z',
    updatedBy: 'Даніїл Коваленко',
    note: 'Серпневий туристичний пік в Одесі',
  },
  {
    monthIso: '2026-09',
    monthLabel: 'Вересень 2026',
    shortLabel: 'Вер',
    networkTargetCashUah: 615_000,
    outletTargetsUah: {
      'Точка «Центр»': 245_000,
      'Точка «Таїрова»': 190_000,
      'Точка «Привоз»': 180_000,
    },
    updatedAtIso: '2026-08-31T18:00:00.000Z',
    updatedBy: 'Олексій Мельник',
    note: 'Оксамитовий сезон + крафтові релізи',
  },
  {
    monthIso: '2026-10',
    monthLabel: 'Жовтень 2026',
    shortLabel: 'Жов',
    networkTargetCashUah: 560_000,
    outletTargetsUah: {
      'Точка «Центр»': 225_000,
      'Точка «Таїрова»': 175_000,
      'Точка «Привоз»': 160_000,
    },
    updatedAtIso: '2026-09-30T17:15:00.000Z',
    updatedBy: 'Олексій Мельник',
    note: 'Осінній план мережі',
  },
  {
    monthIso: '2026-11',
    monthLabel: 'Листопад 2026',
    shortLabel: 'Лис',
    networkTargetCashUah: 540_000,
    outletTargetsUah: {
      'Точка «Центр»': 215_000,
      'Точка «Таїрова»': 170_000,
      'Точка «Привоз»': 155_000,
    },
    updatedAtIso: '2026-10-31T18:00:00.000Z',
    updatedBy: 'Даніїл Коваленко',
    note: 'Передсвяткова підготовка, акції на снеки',
  },
  {
    monthIso: '2026-12',
    monthLabel: 'Грудень 2026',
    shortLabel: 'Груд',
    networkTargetCashUah: 620_000,
    outletTargetsUah: {
      'Точка «Центр»': 250_000,
      'Точка «Таїрова»': 195_000,
      'Точка «Привоз»': 175_000,
    },
    updatedAtIso: '2026-11-30T18:10:00.000Z',
    updatedBy: 'Даніїл Коваленко',
    note: 'Святковий грудневий план по всіх 3 точках',
  },
];

interface MonthlyCashBlueprint {
  monthIso: string;
  outlets: Record<RetailOutlet, { shifts: number; cashTotal: number; receipts: number }>;
  officeShifts: {
    owner: { shifts: number; cashTotal: number };
    manager: { shifts: number; cashTotal: number };
    warehouse: { shifts: number; cashTotal: number };
    accountant: { shifts: number; cashTotal: number };
  };
}

// Реалістична 6-місячна історія відпрацьованих змін та загальних кас по місяцях:
// - Липень, Серпень, Жовтень, Листопад: план виконано (ставка перерахована на підвищену)
// - Вересень: невелике недовиконання на Таїрова / мережі (базова ставка)
// - Грудень (поточний місяць, станом на 18.12): проміжний факт + живі Z-звіти та POS чеки
const MONTHLY_SHIFT_BLUEPRINTS: MonthlyCashBlueprint[] = [
  {
    monthIso: '2026-07',
    outlets: {
      'Точка «Центр»': { shifts: 16, cashTotal: 292_400, receipts: 940 },
      'Точка «Таїрова»': { shifts: 15, cashTotal: 221_800, receipts: 710 },
      'Точка «Привоз»': { shifts: 16, cashTotal: 208_500, receipts: 685 },
    },
    officeShifts: {
      owner: { shifts: 22, cashTotal: 210_000 },
      manager: { shifts: 22, cashTotal: 196_000 },
      warehouse: { shifts: 22, cashTotal: 145_000 },
      accountant: { shifts: 21, cashTotal: 112_000 },
    },
  },
  {
    monthIso: '2026-08',
    outlets: {
      'Точка «Центр»': { shifts: 16, cashTotal: 308_200, receipts: 980 },
      'Точка «Таїрова»': { shifts: 16, cashTotal: 234_600, receipts: 755 },
      'Точка «Привоз»': { shifts: 15, cashTotal: 214_000, receipts: 695 },
    },
    officeShifts: {
      owner: { shifts: 21, cashTotal: 224_000 },
      manager: { shifts: 22, cashTotal: 208_000 },
      warehouse: { shifts: 22, cashTotal: 154_000 },
      accountant: { shifts: 21, cashTotal: 118_000 },
    },
  },
  {
    monthIso: '2026-09',
    outlets: {
      'Точка «Центр»': { shifts: 15, cashTotal: 251_000, receipts: 810 },
      'Точка «Таїрова»': { shifts: 15, cashTotal: 176_400, receipts: 590 },
      'Точка «Привоз»': { shifts: 15, cashTotal: 172_200, receipts: 565 },
    },
    officeShifts: {
      owner: { shifts: 22, cashTotal: 178_000 },
      manager: { shifts: 21, cashTotal: 164_000 },
      warehouse: { shifts: 21, cashTotal: 126_000 },
      accountant: { shifts: 20, cashTotal: 96_000 },
    },
  },
  {
    monthIso: '2026-10',
    outlets: {
      'Точка «Центр»': { shifts: 16, cashTotal: 238_500, receipts: 775 },
      'Точка «Таїрова»': { shifts: 15, cashTotal: 184_200, receipts: 615 },
      'Точка «Привоз»': { shifts: 16, cashTotal: 169_800, receipts: 560 },
    },
    officeShifts: {
      owner: { shifts: 22, cashTotal: 186_000 },
      manager: { shifts: 22, cashTotal: 174_000 },
      warehouse: { shifts: 21, cashTotal: 132_000 },
      accountant: { shifts: 21, cashTotal: 102_000 },
    },
  },
  {
    monthIso: '2026-11',
    outlets: {
      'Точка «Центр»': { shifts: 15, cashTotal: 229_400, receipts: 740 },
      'Точка «Таїрова»': { shifts: 15, cashTotal: 178_600, receipts: 585 },
      'Точка «Привоз»': { shifts: 15, cashTotal: 164_500, receipts: 540 },
    },
    officeShifts: {
      owner: { shifts: 21, cashTotal: 182_000 },
      manager: { shifts: 21, cashTotal: 168_000 },
      warehouse: { shifts: 21, cashTotal: 128_000 },
      accountant: { shifts: 20, cashTotal: 98_000 },
    },
  },
  {
    // Грудень 2026 (до 15.12 включно; Z-звіти за 16–18.12 та живі POS-чеки додаються автоматично!)
    monthIso: '2026-12',
    outlets: {
      'Точка «Центр»': { shifts: 8, cashTotal: 168_000, receipts: 540 },
      'Точка «Таїрова»': { shifts: 8, cashTotal: 136_000, receipts: 445 },
      'Точка «Привоз»': { shifts: 8, cashTotal: 128_000, receipts: 418 },
    },
    officeShifts: {
      owner: { shifts: 13, cashTotal: 146_000 },
      manager: { shifts: 13, cashTotal: 138_000 },
      warehouse: { shifts: 13, cashTotal: 104_000 },
      accountant: { shifts: 12, cashTotal: 84_000 },
    },
  },
];

function buildSeedShiftRecords(): EmployeeShiftCashRecord[] {
  const records: EmployeeShiftCashRecord[] = [];

  for (const bp of MONTHLY_SHIFT_BLUEPRINTS) {
    const pushSplitShifts = (
      employeeId: string,
      outlet: EmployeeShiftCashRecord['outlet'],
      shiftsCount: number,
      totalCash: number,
      totalReceipts: number
    ) => {
      const perShiftCash = Math.round((totalCash / shiftsCount) * 100) / 100;
      const perShiftReceipts = Math.max(1, Math.round(totalReceipts / shiftsCount));
      let acc = 0;

      for (let i = 0; i < shiftsCount; i++) {
        const dayNum = Math.min(28, 1 + Math.floor((i * (bp.monthIso === '2026-12' ? 14 : 27)) / Math.max(1, shiftsCount - 1)));
        const isLast = i === shiftsCount - 1;
        const cashVal = isLast ? Math.round((totalCash - acc) * 100) / 100 : perShiftCash;
        acc += cashVal;

        records.push({
          id: `shift-${bp.monthIso}-${employeeId}-${i + 1}`,
          employeeId,
          outlet,
          monthIso: bp.monthIso,
          shiftDateIso: `${bp.monthIso}-${String(dayNum).padStart(2, '0')}`,
          cashRegisterTotalUah: cashVal,
          receiptsCount: perShiftReceipts,
          source: 'historical',
        });
      }
    };

    pushSplitShifts('emp-4', 'Точка «Центр»', bp.outlets['Точка «Центр»'].shifts, bp.outlets['Точка «Центр»'].cashTotal, bp.outlets['Точка «Центр»'].receipts);
    pushSplitShifts('emp-6', 'Точка «Таїрова»', bp.outlets['Точка «Таїрова»'].shifts, bp.outlets['Точка «Таїрова»'].cashTotal, bp.outlets['Точка «Таїрова»'].receipts);
    pushSplitShifts('emp-7', 'Точка «Привоз»', bp.outlets['Точка «Привоз»'].shifts, bp.outlets['Точка «Привоз»'].cashTotal, bp.outlets['Точка «Привоз»'].receipts);

    pushSplitShifts('emp-1', 'Офіс · Усі точки', bp.officeShifts.owner.shifts, bp.officeShifts.owner.cashTotal, 0);
    pushSplitShifts('emp-2', 'Офіс · Усі точки', bp.officeShifts.manager.shifts, bp.officeShifts.manager.cashTotal, 0);
    pushSplitShifts('emp-3', 'Головний склад', bp.officeShifts.warehouse.shifts, bp.officeShifts.warehouse.cashTotal, 0);
    pushSplitShifts('emp-5', 'Офіс · Усі точки', bp.officeShifts.accountant.shifts, bp.officeShifts.accountant.cashTotal, 0);
  }

  return records;
}

export const SEED_SHIFT_CASH_RECORDS: EmployeeShiftCashRecord[] = buildSeedShiftRecords();
