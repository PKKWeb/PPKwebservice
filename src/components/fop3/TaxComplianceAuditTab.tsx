import React from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  Download,
  FileCode2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type {
  EmployeeClassId,
  FopEntityConfig,
  FopTaxSystem,
  LegislativeAuditReport,
  PayrollMonthlyCompliance,
  TradeLocationRegistry,
} from '../../types/crm';
import {
  countConsecutivePayrollViolations,
  FOP3_2026_CONSTANTS,
  type Fop3TaxAndManagementSummary,
} from '../../utils/fop3Accounting';
import { formatCurrencyUk } from '../../utils/formatters';
import { useConfirm } from '../ConfirmDialog';

interface TaxComplianceAuditTabProps {
  userClassId: EmployeeClassId;
  fopConfig: FopEntityConfig;
  summary: Fop3TaxAndManagementSummary;
  auditReport: LegislativeAuditReport;
  locations: TradeLocationRegistry[];
  payrolls: PayrollMonthlyCompliance[];
  onUpdateFopConfig: (patch: Partial<FopEntityConfig>) => Promise<void> | void;
  onDownloadXml: (kind: 'excise' | 'ep') => void;
}

export const TaxComplianceAuditTab: React.FC<TaxComplianceAuditTabProps> = ({
  userClassId,
  fopConfig,
  summary,
  auditReport,
  locations,
  payrolls,
  onUpdateFopConfig,
  onDownloadXml,
}) => {
  const confirm = useConfirm();
  const isOwner = userClassId === 'owner';
  const canFileTaxXml = userClassId === 'owner' || userClassId === 'accountant';
  const violationStreak = countConsecutivePayrollViolations(payrolls);

  const handleSelectTaxSystem = async (nextSystem: FopTaxSystem) => {
    if (!isOwner || fopConfig.taxSystem === nextSystem) return;
    const isVat = nextSystem === 'SINGLE_TAX_3_3_WITH_VAT';
    const ok = await confirm({
      title: 'Зміна системи оподаткування ФОП',
      message: isVat
        ? 'Перемкнути юридичний контур на Варіант Б (3% ЄП + 20% ПДВ)? Усі подальші розрахунки декларацій зміняться.'
        : 'Перемкнути юридичний контур на Варіант А (5% ЄП без ПДВ)? Усі подальші розрахунки декларацій зміняться.',
      details: [
        `Поточний режим: ${fopConfig.taxSystem === 'SINGLE_TAX_3_5_NO_VAT' ? '5% ЄП (без ПДВ)' : '3% ЄП + 20% ПДВ'}`,
        `Новий режим: ${isVat ? '3% ЄП + 20% ПДВ' : '5% ЄП (без ПДВ)'}`,
      ],
      confirmLabel: 'Змінити режим',
      tone: 'warning',
      requireAckCheckbox: true,
      ackLabel: 'Підтверджую зміну ставки єдиного податку / ПДВ для ФОП 3-ї групи',
    });
    if (!ok) return;
    if (isVat) {
      void onUpdateFopConfig({
        taxSystem: 'SINGLE_TAX_3_3_WITH_VAT',
        singleTaxRate: 3,
        vatRate: 20,
      });
    } else {
      void onUpdateFopConfig({
        taxSystem: 'SINGLE_TAX_3_5_NO_VAT',
        singleTaxRate: 5,
        vatRate: 0,
      });
    }
  };

  const limitBarColor =
    summary.annualLimitUsagePct >= 100
      ? 'bg-[#DC2626]'
      : summary.annualLimitUsagePct >= 85
      ? 'bg-[#D97706]'
      : 'bg-[#16A34A]';

  return (
    <div className="space-y-4">
      {/* 1. Legal Entity Contour & Annual Limit */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 glass-card rounded-[24px] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#004B9B] dark:text-[#7CD4F8]">
                Юридичний контур ФОП 3-ї групи (ПКУ 2026)
              </div>
              <h2 className="text-[18px] font-bold text-[#12141A] dark:text-white mt-0.5">
                {fopConfig.legalName}
              </h2>
              <div className="text-[12.5px] text-[#6C788C] dark:text-[#A8B7CE] font-mono tabular-nums mt-0.5">
                РНОКПП {fopConfig.rnokpp} · Еквайринг {fopConfig.acquiringFeeDefaultPct}% · МЗП 2026: 8 647 грн
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {fopConfig.kvedCodes.map((k) => (
                <span
                  key={k}
                  className="px-2 py-0.5 rounded-[8px] bg-black/5 dark:bg-white/10 font-mono text-[11.5px] font-semibold text-[#12141A] dark:text-white"
                >
                  КВЕД {k}
                </span>
              ))}
            </div>
          </div>

          {/* Tax System Toggle (Owner Editable / Accountant & Manager Read-only) */}
          <div className="rounded-[16px] bg-white/75 dark:bg-white/5 border border-black/8 dark:border-white/10 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[13px] font-semibold text-[#12141A] dark:text-white">
                Ставка єдиного податку та ПДВ
              </div>
              {!isOwner && (
                <span className="inline-flex items-center gap-1 text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
                  <Lock className="w-3 h-3" />
                  Змінює лише Власник
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!isOwner}
                data-testid="tax-system-5-btn"
                onClick={() => handleSelectTaxSystem('SINGLE_TAX_3_5_NO_VAT')}
                className={`p-3 rounded-[12px] border text-left transition-colors ${
                  fopConfig.taxSystem === 'SINGLE_TAX_3_5_NO_VAT'
                    ? 'border-[#004B9B] bg-[#EAF3FF] dark:bg-[#004B9B]/30 text-[#12141A] dark:text-white'
                    : 'border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/5 text-[#5D6475] dark:text-[#B8C5D9]'
                } ${isOwner ? 'cursor-pointer' : 'cursor-default opacity-85'}`}
              >
                <div className="text-[13px] font-bold">Варіант А · 5% ЄП (без ПДВ)</div>
                <div className="text-[11.5px] opacity-80 mt-0.5">
                  + 1% ВЗ (база = 100% з акцизом) + 5% акциз
                </div>
              </button>

              <button
                type="button"
                disabled={!isOwner}
                data-testid="tax-system-3-vat-btn"
                onClick={() => handleSelectTaxSystem('SINGLE_TAX_3_3_WITH_VAT')}
                className={`p-3 rounded-[12px] border text-left transition-colors ${
                  fopConfig.taxSystem === 'SINGLE_TAX_3_3_WITH_VAT'
                    ? 'border-[#004B9B] bg-[#EAF3FF] dark:bg-[#004B9B]/30 text-[#12141A] dark:text-white'
                    : 'border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/5 text-[#5D6475] dark:text-[#B8C5D9]'
                } ${isOwner ? 'cursor-pointer' : 'cursor-default opacity-85'}`}
              >
                <div className="text-[13px] font-bold">Варіант Б · 3% ЄП + 20% ПДВ</div>
                <div className="text-[11.5px] opacity-80 mt-0.5">
                  + 1% ВЗ (база без ПДВ, з акцизом) + 5% акциз
                </div>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-black/6 dark:border-white/10 text-[12.5px]">
              <span className="text-[#5D6475] dark:text-[#B8C5D9]">
                ЄСВ «за себе» (22% від МЗП 8 647 грн = 1 902,34 грн/міс):
              </span>
              {isOwner ? (
                <button
                  type="button"
                  data-testid="toggle-esv-exempt-btn"
                  onClick={async () => {
                    const nextExempt = !fopConfig.esvExempt;
                    const ok = await confirm({
                      title: 'Зміна статусу пільги з ЄСВ',
                      message: nextExempt
                        ? 'Активувати пільгу з ЄСВ «за себе» (0 грн/міс замість 1 902,34 грн/міс)?'
                        : 'Вимкнути пільгу та нараховувати ЄСВ «за себе» 1 902,34 грн/міс?',
                      confirmLabel: 'Підтвердити зміну',
                      tone: 'warning',
                    });
                    if (ok) void onUpdateFopConfig({ esvExempt: nextExempt });
                  }}
                  className="px-3 h-8 rounded-[10px] border border-black/12 dark:border-white/15 bg-white dark:bg-white/10 text-[12px] font-semibold text-[#12141A] dark:text-white cursor-pointer"
                >
                  {fopConfig.esvExempt ? 'Пільга активна (0 грн)' : 'Сплачується (1 902,34 грн/міс)'}
                </button>
              ) : (
                <span className="font-semibold text-[#12141A] dark:text-white tabular-nums">
                  {fopConfig.esvExempt ? 'Пільга (0 грн)' : '1 902,34 грн/міс'}
                </span>
              )}
            </div>
          </div>

          <div className="rounded-[12px] bg-[#FFF5D6]/80 dark:bg-[#E5A924]/15 border border-[#E5A924]/35 px-3.5 py-2.5 text-[12px] text-[#7A5400] dark:text-[#FCD36A]">
            <strong>Законодавчий бар’єр (пп. 3 пп. 291.5.1 ПКУ):</strong> контур ФОП 3-ї групи обслуговує{' '}
            <strong>лише роздріб</strong> пива (2203) і сидру (2206). Оптовий B2B-продаж алкоголю та міцний алкоголь (2208) заблоковані на рівні движка ERP.
          </div>
        </div>

        {/* Right 5 cols: Annual Income Limit + Calendar */}
        <div className="xl:col-span-5 glass-card rounded-[24px] p-5 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15px] font-bold text-[#12141A] dark:text-white">
                Ліміт річного доходу ФОП (2026)
              </h3>
              <span className="text-[13px] font-bold tabular-nums text-[#12141A] dark:text-white">
                {String(summary.annualLimitUsagePct).replace('.', ',')}%
              </span>
            </div>
            <div className="h-3 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
              <div
                style={{ width: `${Math.min(100, Math.max(2, summary.annualLimitUsagePct))}%` }}
                className={`h-full rounded-full ${limitBarColor}`}
              />
            </div>
            <div className="flex items-center justify-between text-[12px] text-[#6C788C] dark:text-[#A8B7CE] tabular-nums">
              <span>Накопичено: {formatCurrencyUk(summary.ytdIncomeUah, 2)}</span>
              <span>Ліміт: {formatCurrencyUk(summary.annualLimitUah, 0)}</span>
            </div>
            <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9] tabular-nums">
              Залишок ліміту:{' '}
              <strong className="text-[#12141A] dark:text-white">
                {formatCurrencyUk(summary.annualLimitRemainingUah, 2)}
              </strong>{' '}
              (1 167 × МЗП 8 647 грн)
            </div>
          </div>

          <div className="pt-3 border-t border-black/8 dark:border-white/10 space-y-2">
            <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#12141A] dark:text-white">
              <CalendarClock className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8]" />
              Податковий календар 2026
            </div>
            <ul className="space-y-1.5 text-[12px] text-[#4B5263] dark:text-[#C5D2E6]">
              <li className="flex justify-between gap-2">
                <span>Декларація акцизу 5% + Дод. 5</span>
                <span className="font-semibold tabular-nums whitespace-nowrap">щоміс. до 20-го</span>
              </li>
              <li className="flex justify-between gap-2">
                <span>Сплата роздрібного акцизу (КАТОТТГ)</span>
                <span className="font-semibold tabular-nums whitespace-nowrap">щоміс. до 30-го</span>
              </li>
              <li className="flex justify-between gap-2">
                <span>Об’єднаний звіт ЄСВ / ПДФО 18% / ВЗ 5%</span>
                <span className="font-semibold tabular-nums whitespace-nowrap">щоміс. до 20-го</span>
              </li>
              <li className="flex justify-between gap-2">
                <span>Декларація ЄП (5%/3%) + ВЗ 1% ФОП</span>
                <span className="font-semibold tabular-nums whitespace-nowrap">кварт. +40 / +50 дн.</span>
              </li>
              <li className="flex justify-between gap-2">
                <span>Алколіцензії (3 точки × 3 242,63 грн)</span>
                <span className="font-semibold tabular-nums whitespace-nowrap">
                  {formatCurrencyUk(summary.alcoholLicensesQuarterlyTotalUah, 2)}/кв
                </span>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* 2. Annex 5 Retail Excise by KATOTTG + XML Exports */}
      <div className="glass-card rounded-[24px] p-5 space-y-3.5 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">
              Додаток 5: Роздрібний акциз 5% за кодами КАТОТТГ (місцеві бюджети)
            </h3>
            <p className="text-[12.5px] text-[#6C788C] dark:text-[#A8B7CE]">
              Розрахунок податкових зобов’язань за Z-звітами та формування XML для Електронного кабінету ДПС.
            </p>
          </div>

          {canFileTaxXml ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="download-excise-xml-btn"
                onClick={() => onDownloadXml('excise')}
                className="h-9 px-3.5 rounded-[10px] bg-[#004B9B] hover:bg-[#063B7A] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                XML Акциз F0209510
              </button>
              <button
                type="button"
                data-testid="download-ep-xml-btn"
                onClick={() => onDownloadXml('ep')}
                className="h-9 px-3.5 rounded-[10px] bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                XML Декларація ЄП F0103309
              </button>
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[12px] text-[#6C788C] dark:text-[#A8B7CE]">
              <Lock className="w-3.5 h-3.5" />
              Формування XML декларацій доступне Бухгалтеру та Власнику
            </span>
          )}
        </div>

        <table className="w-full text-left border-collapse min-w-[720px]">
          <thead>
            <tr className="text-[11.5px] uppercase tracking-wider text-[#6C788C] dark:text-[#A8B7CE] border-b border-black/8 dark:border-white/10">
              <th className="py-2.5 px-3 font-semibold">Код КАТОТТГ (19 знаків)</th>
              <th className="py-2.5 px-3 font-semibold">Територіальна громада</th>
              <th className="py-2.5 px-3 font-semibold">Торгові точки</th>
              <th className="py-2.5 px-3 font-semibold text-right">Підакцизні (брутто)</th>
              <th className="py-2.5 px-3 font-semibold text-right">База (без акцизу)</th>
              <th className="py-2.5 px-3 font-semibold text-right">Акциз 5% до сплати</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/6 dark:divide-white/10 text-[13px] text-[#12141A] dark:text-white">
            {summary.katottgBreakdown.map((row) => (
              <tr key={row.katottgCode}>
                <td className="py-2.5 px-3 font-mono text-[12px] tabular-nums">{row.katottgCode}</td>
                <td className="py-2.5 px-3 font-medium">{row.communityName}</td>
                <td className="py-2.5 px-3 text-[#5D6475] dark:text-[#B8C5D9]">
                  {row.outlets.join(', ')}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums">
                  {formatCurrencyUk(row.exciseSalesGross, 2)}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums">
                  {formatCurrencyUk(row.exciseBaseAmount, 2)}
                </td>
                <td className="py-2.5 px-3 text-right font-bold tabular-nums text-[#004B9B] dark:text-[#7CD4F8]">
                  {formatCurrencyUk(row.exciseTax5Amount, 2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 3. Registry of 20-OPP, PRRO & Alcohol Licenses + 2 MZP Payroll Compliance */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 glass-card rounded-[24px] p-5 space-y-3 overflow-x-auto">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8]" />
            <h3 className="text-[15.5px] font-bold text-[#12141A] dark:text-white">
              Реєстр 20-ОПП, ПРРО (офлайн 36/168 год) та Алколіцензій
            </h3>
          </div>

          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr className="text-[11px] uppercase tracking-wider text-[#6C788C] dark:text-[#A8B7CE] border-b border-black/8 dark:border-white/10">
                <th className="py-2 px-2.5 font-semibold">Точка / 20-ОПП</th>
                <th className="py-2 px-2.5 font-semibold">ПРРО / Офлайн</th>
                <th className="py-2 px-2.5 font-semibold">Ліцензія / Платіж</th>
                <th className="py-2 px-2.5 font-semibold text-right">Статус</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/6 dark:divide-white/10 text-[12.5px] text-[#12141A] dark:text-white">
              {locations.map((loc) => {
                const offlinePct = Math.min(
                  100,
                  Math.round(
                    (loc.offlineHoursUsedMonth / FOP3_2026_CONSTANTS.PRRO_OFFLINE_MAX_MONTH_HOURS) *
                      100
                  )
                );
                return (
                  <tr key={loc.id}>
                    <td className="py-2.5 px-2.5 align-top">
                      <div className="font-semibold">{loc.outletName}</div>
                      <div className="text-[11px] text-[#6C788C] dark:text-[#A8B7CE] font-mono">
                        20-ОПП: {loc.form20OppId}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 align-top">
                      <div className="font-mono text-[11.5px] tabular-nums">
                        ФН {loc.prroFiscalNumber}
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <div className="w-20 h-1.5 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                          <div
                            style={{ width: `${Math.max(4, offlinePct)}%` }}
                            className={`h-full rounded-full ${
                              loc.offlineHoursUsedMonth >= 120 ? 'bg-[#D97706]' : 'bg-[#16A34A]'
                            }`}
                          />
                        </div>
                        <span className="text-[11px] text-[#6C788C] dark:text-[#A8B7CE] tabular-nums">
                          {loc.offlineHoursUsedMonth}/168 год
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 align-top tabular-nums">
                      <div className="font-mono text-[11.5px]">{loc.alcoholLicenseNumber}</div>
                      <div className="text-[11px] text-[#6C788C] dark:text-[#A8B7CE]">
                        {formatCurrencyUk(loc.alcoholLicenseQuarterlyFeeUah, 2)}/кв · до{' '}
                        {loc.alcoholLicenseNextPaymentDue}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 align-top text-right">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-[7px] text-[11px] font-semibold ${
                          loc.alcoholLicenseStatus === 'ACTIVE'
                            ? 'bg-[#16A34A]/12 text-[#15803D] dark:text-[#6EE091]'
                            : loc.alcoholLicenseStatus === 'PAYMENT_DUE'
                            ? 'bg-[#D97706]/12 text-[#B45309] dark:text-[#FCD36A]'
                            : 'bg-[#DC2626]/12 text-[#DC2626] dark:text-[#FF8C82]'
                        }`}
                      >
                        {loc.alcoholLicenseStatus === 'ACTIVE'
                          ? 'Чинна'
                          : loc.alcoholLicenseStatus === 'PAYMENT_DUE'
                          ? 'До сплати'
                          : 'Призупинена'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* 2 MZP Payroll Criterion */}
        <div className="xl:col-span-5 glass-card rounded-[24px] p-5 space-y-3 overflow-x-auto">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8]" />
              <h3 className="text-[15.5px] font-bold text-[#12141A] dark:text-white">
                Критерій 2 МЗП (Закон № 4536-IX)
              </h3>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-[8px] text-[11.5px] font-bold tabular-nums ${
                violationStreak >= 2
                  ? 'bg-[#DC2626]/15 text-[#DC2626] dark:text-[#FF8C82]'
                  : violationStreak === 1
                  ? 'bg-[#D97706]/15 text-[#B45309] dark:text-[#FCD36A]'
                  : 'bg-[#16A34A]/15 text-[#15803D] dark:text-[#6EE091]'
              }`}
            >
              Порушень: {violationStreak} / 3 міс.
            </span>
          </div>

          <p className="text-[12px] text-[#6C788C] dark:text-[#A8B7CE]">
            Поріг для міста у 2026 р.: <strong>17 294 грн</strong> (2 × 8 647 грн). 3 місяці нижче порогу = анулювання алколіцензії.
          </p>

          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-[11px] uppercase tracking-wider text-[#6C788C] dark:text-[#A8B7CE] border-b border-black/8 dark:border-white/10">
                <th className="py-2 px-2 font-semibold">Місяць</th>
                <th className="py-2 px-2 font-semibold text-right">Середня ЗП</th>
                <th className="py-2 px-2 font-semibold text-right">ПДФО/ВЗ/ЄСВ</th>
                <th className="py-2 px-2 font-semibold text-right">Норма</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/6 dark:divide-white/10 text-[12.5px] text-[#12141A] dark:text-white tabular-nums">
              {payrolls.map((p) => (
                <tr key={p.monthIso}>
                  <td className="py-2 px-2 font-medium">
                    {p.monthIso} ({p.employeesCount} ос.)
                  </td>
                  <td className="py-2 px-2 text-right font-bold">
                    {formatCurrencyUk(p.averageSalaryUah, 0)}
                  </td>
                  <td className="py-2 px-2 text-right text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
                    {formatCurrencyUk(p.pdfo18Uah + p.militaryLevy5Uah + p.esv22Uah, 0)}
                  </td>
                  <td className="py-2 px-2 text-right">
                    {p.compliant ? (
                      <span className="text-[#16A34A] dark:text-[#6EE091] font-semibold">≥ 2 МЗП</span>
                    ) : (
                      <span className="text-[#DC2626] dark:text-[#FF8C82] font-semibold">Нижче</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Automated Legislative Compliance Audit 2026 */}
      <div className="glass-card rounded-[24px] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-[12px] bg-[#004B9B]/12 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-[16.5px] font-bold text-[#12141A] dark:text-white">
                Автоматизований законодавчий аудит ERP (2026)
              </h3>
              <p className="text-[12px] text-[#6C788C] dark:text-[#A8B7CE]">
                Перевірка у реальному часі за нормами ПКУ, Закону № 3817-IX, № 4536-IX, Закону про РРО та Наказу Мінфіну № 496.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[12.5px] tabular-nums">
            <span
              data-testid="audit-compliance-score"
              className="px-3 py-1 rounded-[10px] bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] font-bold"
            >
              Комплаєнс: {auditReport.complianceScorePct}%
            </span>
            <span className="px-2.5 py-1 rounded-[10px] bg-[#DC2626]/12 text-[#DC2626] dark:text-[#FF8C82] font-semibold">
              Критично: {auditReport.criticalCount}
            </span>
            <span className="px-2.5 py-1 rounded-[10px] bg-[#D97706]/12 text-[#B45309] dark:text-[#FCD36A] font-semibold">
              Увага: {auditReport.warningCount}
            </span>
            <span className="px-2.5 py-1 rounded-[10px] bg-[#16A34A]/12 text-[#15803D] dark:text-[#6EE091] font-semibold">
              OK: {auditReport.passCount}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {auditReport.findings.map((f) => {
            const borderClass =
              f.severity === 'CRITICAL'
                ? 'border-[#DC2626]/35 bg-[#DC2626]/[0.05]'
                : f.severity === 'WARNING'
                ? 'border-[#D97706]/35 bg-[#D97706]/[0.05]'
                : 'border-[#16A34A]/25 bg-white/75 dark:bg-white/5';
            const icon =
              f.severity === 'CRITICAL' ? (
                <ShieldAlert className="w-4 h-4 text-[#DC2626] dark:text-[#FF8C82] shrink-0 mt-0.5" />
              ) : f.severity === 'WARNING' ? (
                <AlertTriangle className="w-4 h-4 text-[#D97706] dark:text-[#FCD36A] shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-[#6EE091] shrink-0 mt-0.5" />
              );

            return (
              <div
                key={f.id}
                data-testid={`audit-finding-${f.id}`}
                className={`rounded-[16px] border p-3.5 space-y-1.5 ${borderClass}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    {icon}
                    <div className="font-semibold text-[13.5px] text-[#12141A] dark:text-white leading-snug">
                      {f.title}
                    </div>
                  </div>
                  <span className="font-mono text-[10.5px] text-[#6C788C] dark:text-[#A8B7CE] shrink-0">
                    {f.code}
                  </span>
                </div>
                <p className="text-[12px] text-[#4B5263] dark:text-[#C5D2E6] leading-relaxed pl-6">
                  {f.details}
                </p>
                <div className="pl-6 pt-1 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <span className="font-semibold text-[#004B9B] dark:text-[#7CD4F8]">
                    Норма: {f.legalBasis}
                  </span>
                  <span className="text-[#6C788C] dark:text-[#A8B7CE]">{f.recommendation}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
