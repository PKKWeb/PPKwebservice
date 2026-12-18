import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Target,
  TrendingUp,
  Wallet,
  Calendar,
} from 'lucide-react';
import type {
  EmployeeShiftCashRecord,
  MonthlySalesPlan,
  PosReceipt,
  RetailOutlet,
  UserProfile,
  ZReportRecord,
} from '../types/crm';
import {
  buildEmployeeSalaryHistory,
  formatMonthIsoLabel,
  normalizeSalaryConfig,
} from '../utils/payrollLogic';

interface PersonalSalaryCardProps {
  employee: UserProfile;
  currentMonthIso: string;
  plans: MonthlySalesPlan[];
  shiftRecords: EmployeeShiftCashRecord[];
  zReports: ZReportRecord[];
  posReceipts: PosReceipt[];
  outletActualsByMonthOverride?: Record<string, Record<RetailOutlet, number>>;
  canOpenStaffModule?: boolean;
  onOpenStaffModule?: () => void;
}

const fmtMoney = (val: number): string =>
  `${Math.round(val).toLocaleString('uk-UA')} ₴`;

export const PersonalSalaryCard: React.FC<PersonalSalaryCardProps> = ({
  employee,
  currentMonthIso,
  plans,
  shiftRecords,
  zReports,
  posReceipts,
  outletActualsByMonthOverride,
  canOpenStaffModule = false,
  onOpenStaffModule,
}) => {
  const monthsIso = useMemo(() => {
    const set = new Set<string>([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      currentMonthIso,
    ]);
    for (const p of plans) {
      if (p.monthIso <= currentMonthIso) set.add(p.monthIso);
    }
    return [...set].sort((a, b) => a.localeCompare(b)).slice(-6);
  }, [plans, currentMonthIso]);

  const history = useMemo(
    () =>
      buildEmployeeSalaryHistory({
        employee,
        monthsIso,
        currentMonthIso,
        plans,
        shiftRecords,
        zReports,
        posReceipts,
        outletActualsByMonthOverride,
      }),
    [
      employee,
      monthsIso,
      currentMonthIso,
      plans,
      shiftRecords,
      zReports,
      posReceipts,
      outletActualsByMonthOverride,
    ]
  );

  const currentPoint =
    history.find((h) => h.isCurrent) ?? history[history.length - 1];
  const [selectedMonthIso, setSelectedMonthIso] = useState<string>(currentMonthIso);
  const inspectedPoint =
    history.find((h) => h.monthIso === selectedMonthIso) ?? currentPoint;

  const salaryCfg = normalizeSalaryConfig(employee);
  const maxTotal = Math.max(
    1,
    ...history.map((h) => h.totalSalaryUah),
    salaryCfg.planBonusRateUah * 1.2
  );

  const planScopeLabel =
    salaryCfg.planScope === 'outlet' && employee.assignedOutlet
      ? employee.assignedOutlet
      : 'Загальний план мережі';

  const remainingToPlan = Math.max(
    0,
    (currentPoint?.planTargetCashUah ?? 0) - (currentPoint?.planActualCashUah ?? 0)
  );
  const bonusDeltaPreview = Math.max(
    0,
    salaryCfg.planBonusRateUah - salaryCfg.baseRateUah
  );
  const currentMonthTitle = formatMonthIsoLabel(currentMonthIso).monthLabel;

  if (!currentPoint || !inspectedPoint) return null;

  return (
    <section
      data-testid="home-personal-salary-card"
      className="bg-white/80 dark:bg-[#101A2C]/85 backdrop-blur-md border border-[#E4E7EE]/90 dark:border-white/10 rounded-[20px] p-5 sm:p-6 shadow-[0_8px_30px_rgba(18,20,26,0.04)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.28)]"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#EEF0F5] dark:border-white/10">
        <div>
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#0071BE] dark:text-[#65C4F2]" />
            <h2 className="text-[15px] font-semibold text-[#12141A] dark:text-[#F2F6FC]">
              Моя зарплата · {currentMonthTitle}
            </h2>
          </div>
          <p className="text-[12.5px] text-[#667085] dark:text-[#9AA8BF] mt-0.5">
            Формула: Ставка ({fmtMoney(salaryCfg.baseRateUah)} → {fmtMoney(salaryCfg.planBonusRateUah)} при плані) + {salaryCfg.shiftCommissionPct}% від загальних кас на відпрацьованих змінах
          </p>
        </div>

        <div className="flex items-center gap-3">
          {currentPoint.planAchieved ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
              <CheckCircle2 className="w-3.5 h-3.5" />
              План виконано · Ставку перераховано
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold bg-[#0071BE]/10 text-[#005A99] dark:text-[#7CD0F7] border border-[#0071BE]/20">
              <Target className="w-3.5 h-3.5" />
              План: {currentPoint.planProgressPct.toFixed(1)}%
            </span>
          )}
          {canOpenStaffModule && onOpenStaffModule && (
            <button
              type="button"
              onClick={onOpenStaffModule}
              className="text-[12.5px] font-medium text-[#0071BE] dark:text-[#65C4F2] hover:underline whitespace-nowrap"
            >
              Розділ «Персонал» →
            </button>
          )}
        </div>
      </div>

      {/* Main Grid: Left = Live Current Earnings, Right = 6-Month Bar Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-5">
        {/* Left: Current Month Live Breakdown */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4">
          <div>
            <p className="text-[11.5px] uppercase tracking-wider font-medium text-[#7B8498] dark:text-[#93A3BC]">
              Поточно зароблено за {currentMonthTitle}
            </p>
            <div className="flex items-baseline gap-3 mt-1">
              <span
                data-testid="home-salary-current-total"
                className="text-[32px] leading-none font-bold tracking-tight tabular-nums text-[#12141A] dark:text-white"
              >
                {fmtMoney(currentPoint.totalSalaryUah)}
              </span>
              <span className="text-[12.5px] tabular-nums text-[#667085] dark:text-[#9AA8BF]">
                ~на руки {fmtMoney(currentPoint.totalSalaryUah * 0.77)}
              </span>
            </div>
          </div>

          {/* 3-line transparent breakdown */}
          <div className="divide-y divide-[#EEF0F5] dark:divide-white/10 text-[13px] border-t border-b border-[#EEF0F5] dark:border-white/10">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-[#5D6475] dark:text-[#B4C1D6]">
                {currentPoint.planAchieved ? 'Перерахована ставка (план)' : 'Базова ставка'}
              </span>
              <span className="font-semibold tabular-nums text-[#12141A] dark:text-white">
                {fmtMoney(currentPoint.appliedRateUah)}
                {currentPoint.planRecalcDeltaUah > 0 && (
                  <span className="ml-1.5 text-[11.5px] font-semibold text-emerald-600 dark:text-emerald-400">
                    (+{fmtMoney(currentPoint.planRecalcDeltaUah)})
                  </span>
                )}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-[#5D6475] dark:text-[#B4C1D6]">
                {salaryCfg.shiftCommissionPct}% від кас ({currentPoint.shiftsWorkedCount} змін · {fmtMoney(currentPoint.workedShiftsCashUah)})
              </span>
              <span className="font-semibold tabular-nums text-[#0071BE] dark:text-[#65C4F2]">
                +{fmtMoney(currentPoint.commissionAmountUah)}
              </span>
            </div>

            <div className="py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[12.5px]">
                <span className="text-[#5D6475] dark:text-[#B4C1D6] truncate">
                  {planScopeLabel}
                </span>
                <span className="tabular-nums font-medium text-[#12141A] dark:text-[#E6EEF9]">
                  {fmtMoney(currentPoint.planActualCashUah)} / {fmtMoney(currentPoint.planTargetCashUah)}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#EAF0F7] dark:bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    currentPoint.planAchieved
                      ? 'bg-emerald-500'
                      : 'bg-gradient-to-r from-[#0071BE] to-[#1FA4DC]'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(4, currentPoint.planProgressPct))}%` }}
                />
              </div>
              <p className="text-[11.5px] text-[#7B8498] dark:text-[#93A3BC]">
                {currentPoint.planAchieved
                  ? `План виконано на ${currentPoint.planProgressPct.toFixed(1)}% — застосовано підвищену ставку ${fmtMoney(salaryCfg.planBonusRateUah)}.`
                  : `До виконання плану залишилось ${fmtMoney(remainingToPlan)} · перерахунок додасть +${fmtMoney(bonusDeltaPreview)} до ставки.`}
              </p>
            </div>
          </div>
        </div>

        {/* Right: Interactive 6-Month Salary History Bar Chart */}
        <div
          data-testid="home-salary-chart"
          className="lg:col-span-7 flex flex-col justify-between bg-[#F7F9FC] dark:bg-[#0B1322]/75 border border-[#E8ECF4] dark:border-white/10 rounded-[16px] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-[#0071BE] dark:text-[#65C4F2]" />
              <span className="text-[13px] font-semibold text-[#12141A] dark:text-white">
                Графік зарплати за останні {history.length} міс.
              </span>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#667085] dark:text-[#9AA8BF]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#0071BE]" />
                Ставка
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#38BDF8]" />
                {salaryCfg.shiftCommissionPct}% від кас
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                План виконано
              </span>
            </div>
          </div>

          {/* Stacked Bar Chart */}
          <div className="grid grid-cols-6 gap-2 sm:gap-3 items-end h-[156px] pt-5 pb-1">
            {history.map((pt) => {
              const totalHeightPct = Math.max(12, Math.round((pt.totalSalaryUah / maxTotal) * 100));
              const rateSharePct =
                pt.totalSalaryUah > 0
                  ? Math.round((pt.appliedRateUah / pt.totalSalaryUah) * 100)
                  : 100;
              const isSelected = pt.monthIso === inspectedPoint.monthIso;

              return (
                <button
                  key={pt.monthIso}
                  type="button"
                  data-testid={`home-salary-bar-${pt.monthIso}`}
                  onClick={() => setSelectedMonthIso(pt.monthIso)}
                  className={`group flex flex-col items-center h-full justify-end rounded-xl px-1 py-1 transition-colors focus:outline-none ${
                    isSelected
                      ? 'bg-[#0071BE]/10 dark:bg-[#1FA4DC]/15 ring-1 ring-[#0071BE]/30'
                      : 'hover:bg-white/80 dark:hover:bg-white/5'
                  }`}
                  title={`${pt.monthLabel}: ${fmtMoney(pt.totalSalaryUah)}`}
                >
                  <span className="text-[10.5px] font-semibold tabular-nums text-[#344054] dark:text-[#DCE6F5] mb-1 whitespace-nowrap">
                    {(pt.totalSalaryUah / 1000).toFixed(1)}к
                  </span>

                  <div className="w-full max-w-[38px] flex-1 flex items-end justify-center">
                    <div
                      className="w-full rounded-t-lg overflow-hidden flex flex-col justify-end transition-all duration-300 shadow-xs"
                      style={{ height: `${totalHeightPct}%` }}
                    >
                      {/* Top segment: 5% Commission */}
                      <div
                        className="w-full bg-[#38BDF8] dark:bg-[#38BDF8]/90"
                        style={{ height: `${Math.max(8, 100 - rateSharePct)}%` }}
                      />
                      {/* Bottom segment: Applied Rate */}
                      <div
                        className={`w-full ${
                          pt.planAchieved
                            ? 'bg-[#0071BE] dark:bg-[#0D8AE0]'
                            : 'bg-[#64748B] dark:bg-[#52627A]'
                        }`}
                        style={{ height: `${Math.min(92, rateSharePct)}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-1.5 flex items-center gap-1">
                    <span
                      className={`text-[11px] font-medium ${
                        pt.isCurrent
                          ? 'text-[#0071BE] dark:text-[#65C4F2] font-semibold'
                          : 'text-[#667085] dark:text-[#9AA8BF]'
                      }`}
                    >
                      {pt.shortLabel}
                    </span>
                    {pt.planAchieved && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                        title="План виконано"
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Month Inspection Bar */}
          <div className="mt-3 pt-2.5 border-t border-[#E4E8F0] dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="flex items-center gap-1.5 text-[#344054] dark:text-[#DCE6F5] font-medium">
              <Calendar className="w-3.5 h-3.5 text-[#0071BE] dark:text-[#65C4F2]" />
              <span>{inspectedPoint.monthLabel}</span>
              <span className="text-[#8A94A6]">·</span>
              <span className="tabular-nums text-[#667085] dark:text-[#9AA8BF]">
                {inspectedPoint.shiftsWorkedCount} змін · каса {fmtMoney(inspectedPoint.workedShiftsCashUah)}
              </span>
            </div>
            <div className="flex items-center gap-2 tabular-nums">
              <span className="text-[#5D6475] dark:text-[#A8B7CE]">
                Ставка {fmtMoney(inspectedPoint.appliedRateUah)} + {fmtMoney(inspectedPoint.commissionAmountUah)} =
              </span>
              <span className="font-bold text-[#12141A] dark:text-white">
                {fmtMoney(inspectedPoint.totalSalaryUah)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
