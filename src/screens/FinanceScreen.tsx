import React, { useMemo, useState } from 'react';
import {
  BarChart2,
  CreditCard,
  Percent,
  Wallet,
  FileText,
  Receipt,
  Calendar,
  ArrowUpRight,
  Download,
  Check,
  Filter,
  Send,
  Activity,
  Scale,
  ShieldCheck,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import type {
  BeerTechLossAct,
  EmployeeClassId,
  ErpActivityLogEntry,
  FinanceOperation,
  FopEntityConfig,
  OneCExchangeLogEntry,
  Order,
  PayrollMonthlyCompliance,
  PosReceipt,
  PrimaryInventoryDocument496,
  Product,
  StoreTransfer,
  TradeLocationRegistry,
  ZReportRecord,
} from '../types/crm';
import { parse1CImportContent } from '../utils/bankStatementParser';
import { computeFinanceAnalytics } from '../utils/businessLogic';
import {
  computeFop3TaxSummary,
  exportForm496Csv,
  generateExciseAnnex5Xml,
  generateFop3DeclarationXml,
  runLegislativeComplianceAudit,
} from '../utils/fop3Accounting';
import {
  formatDateRangeUk,
  formatDateUkFromIso,
  formatShortUkFromIso,
  formatTimeUk,
  formatTodayShortUk,
  getPeriodBounds,
  getTodayIso,
  normalizeDateRange,
  type CalendarRangePreset,
  type DateRangeIso,
} from '../utils/dateUtils';
import { formatCurrencyUk, formatQtyUk } from '../utils/formatters';
import { FinanceDailyChart } from '../components/Charts';
import { MobileHeaderButton } from '../components/Sidebar';
import {
  DateRangeCalendarPopover,
  type CalendarDayStats,
} from '../components/DateRangeCalendarPopover';
import { ZReportsReconciliationTab } from '../components/fop3/ZReportsReconciliationTab';
import { TaxComplianceAuditTab } from '../components/fop3/TaxComplianceAuditTab';
import { Form496RegistryTab } from '../components/fop3/Form496RegistryTab';
import { useConfirm } from '../components/ConfirmDialog';

interface FinanceScreenProps {
  userClassId: EmployeeClassId;
  orders: Order[];
  posReceipts: PosReceipt[];
  operations: FinanceOperation[];
  transfers: StoreTransfer[];
  products: Product[];
  activityLogs: ErpActivityLogEntry[];
  fopConfig: FopEntityConfig;
  zReports: ZReportRecord[];
  locations: TradeLocationRegistry[];
  payrolls: PayrollMonthlyCompliance[];
  form496Docs: PrimaryInventoryDocument496[];
  techLossActs: BeerTechLossAct[];
  onUpdateFopConfig: (patch: Partial<FopEntityConfig>) => Promise<void> | void;
  onReconcileZReport: (
    zId: string,
    payload: {
      bankNetCreditedAmount: number;
      acquiringFeeAmount: number;
      bankStatementDateIso: string;
    }
  ) => Promise<void> | void;
  onApproveTechLoss: (actId: string) => Promise<void> | void;
  onVerifyForm496Doc?: (docId: string, docNumber: string) => Promise<void> | void;
  onExport1C: () => void;
  oneCLogs?: OneCExchangeLogEntry[];
  onImport1COperations?: (ops: FinanceOperation[], fileName: string, skipped: number) => void;
  onOpenMobileMenu: () => void;
  sharedDateRange?: DateRangeIso | null;
  onChangeSharedDateRange?: (range: DateRangeIso | null) => void;
  calendarEventsByIso?: Map<string, CalendarDayStats>;
}

const PRESET_TABS: { id: CalendarRangePreset; label: string }[] = [
  { id: 'today', label: 'Сьогодні' },
  { id: 'yesterday', label: 'Вчора' },
  { id: 'week', label: 'Тиждень' },
  { id: 'month', label: 'Місяць' },
  { id: 'quarter', label: 'Квартал' },
  { id: 'year', label: 'Рік' },
];

export const FinanceScreen: React.FC<FinanceScreenProps> = ({
  userClassId,
  orders,
  posReceipts,
  operations,
  transfers,
  products,
  activityLogs,
  fopConfig,
  zReports,
  locations,
  payrolls,
  form496Docs,
  techLossActs,
  onUpdateFopConfig,
  onReconcileZReport,
  onApproveTechLoss,
  onVerifyForm496Doc,
  onExport1C,
  oneCLogs = [],
  onImport1COperations,
  onOpenMobileMenu,
  sharedDateRange = null,
  onChangeSharedDateRange,
  calendarEventsByIso,
}) => {
  const confirm = useConfirm();
  const [subView, setSubView] = useState<
    'analytics' | 'zreports' | 'taxes' | 'form496' | 'transactions' | 'receipts' | 'logs'
  >('analytics');
  const [preset, setPreset] = useState<CalendarRangePreset | 'custom'>(
    sharedDateRange ? 'custom' : 'month'
  );
  const initialBounds = useMemo(() => getPeriodBounds('month'), []);
  const [fromIso, setFromIso] = useState(sharedDateRange?.fromIso ?? initialBounds.fromIso);
  const [toIso, setToIso] = useState(sharedDateRange?.toIso ?? initialBounds.toIso);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const financeCalTriggerRef = React.useRef<HTMLButtonElement>(null);
  const [opTypeFilter, setOpTypeFilter] = useState<'Усі' | 'Дохід' | 'Витрата' | 'Відхилено'>('Усі');
  const [exportFormat, setExportFormat] = useState('CSV (UTF-8)');
  const [exportPeriod, setExportPeriod] = useState<'range' | 'today'>('range');
  const [oneCImportOpen, setOneCImportOpen] = useState(false);
  const [oneCImportRaw, setOneCImportRaw] = useState('');
  const [oneCImportFileName, setOneCImportFileName] = useState('');

  React.useEffect(() => {
    if (!sharedDateRange) return;
    const norm = normalizeDateRange(sharedDateRange.fromIso, sharedDateRange.toIso);
    setFromIso(norm.fromIso);
    setToIso(norm.toIso);
    setPreset('custom');
  }, [sharedDateRange?.fromIso, sharedDateRange?.toIso]);

  const safeFromIso = fromIso <= toIso ? fromIso : toIso;
  const safeToIso = fromIso <= toIso ? toIso : fromIso;

  const report = useMemo(
    () =>
      computeFinanceAnalytics({
        orders,
        posReceipts,
        operations,
        transfers,
        products,
        fromIso: safeFromIso,
        toIso: safeToIso,
      }),
    [orders, posReceipts, operations, transfers, products, safeFromIso, safeToIso]
  );

  const fop3Summary = useMemo(
    () =>
      computeFop3TaxSummary({
        fopConfig,
        zReports,
        orders,
        products,
        locations,
        payrolls,
        techLossActs,
      }),
    [fopConfig, zReports, orders, products, locations, payrolls, techLossActs]
  );

  const auditReport = useMemo(
    () =>
      runLegislativeComplianceAudit({
        fopConfig,
        products,
        zReports,
        locations,
        payrolls,
        transfers,
        form496Docs,
        techLossActs,
        orders,
      }),
    [fopConfig, products, zReports, locations, payrolls, transfers, form496Docs, techLossActs, orders]
  );

  const handleDownloadXml = (kind: 'excise' | 'ep') => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const quarter = (Math.floor(now.getMonth() / 3) + 1) as 1 | 2 | 3 | 4;
    const xml =
      kind === 'excise'
        ? generateExciseAnnex5Xml({
            fopConfig,
            periodMonth: month,
            periodYear: year,
            katottgRows: fop3Summary.katottgBreakdown,
          })
        : generateFop3DeclarationXml({
            fopConfig,
            quarter,
            year,
            summary: fop3Summary,
          });
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      kind === 'excise'
        ? `F0209510-excise-annex5-${year}-${String(month).padStart(2, '0')}.xml`
        : `F0103309-fop3-q${quarter}-${year}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportForm496 = () => {
    const csv = exportForm496Csv(form496Docs);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pinta-form496-inventory-${getTodayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredOps = useMemo(
    () =>
      operations.filter((op) => {
        if (opTypeFilter === 'Усі') return true;
        if (opTypeFilter === 'Відхилено') return op.terminalStatus === 'DECLINED';
        return op.type === opTypeFilter && op.terminalStatus !== 'DECLINED';
      }),
    [operations, opTypeFilter]
  );

  const handleSelectPreset = (nextPreset: CalendarRangePreset) => {
    const bounds = getPeriodBounds(nextPreset);
    setPreset(nextPreset);
    setFromIso(bounds.fromIso);
    setToIso(bounds.toIso);
    onChangeSharedDateRange?.(null);
  };

  const handleDownloadOps1C = async () => {
    const pendingOps = filteredOps.filter((o) => !o.exported1C).length;
    const ok = await confirm({
      title: 'Вивантажити транзакції у 1С?',
      message:
        'Буде сформовано CSV-файл, а всі операції у списку отримають позначку «Вивантажено в 1С».',
      details: [
        `Період: ${formatDateRangeUk(safeFromIso, safeToIso)}`,
        `Операцій у файлі: ${filteredOps.length}`,
        `Ще не вивантажено: ${pendingOps}`,
      ],
      confirmLabel: 'Вивантажити в 1С',
      cancelLabel: 'Скасувати',
      tone: 'warning',
    });
    if (!ok) return;

    const header =
      'TransactionID;ReceiptID;Дата;Документ;Покупець / Постачальник;Тип;Спосіб;Статус_Термінала;Сума;В_1С';
    const lines = filteredOps.map(
      (o) =>
        `${o.transactionId ?? o.id};${o.receiptId ?? ''};${o.date};${o.document};"${o.counterparty}";${o.type};${o.method};${o.terminalStatus ?? 'MANUAL'};${o.amount
          .toFixed(2)
          .replace('.', ',')};${o.exported1C ? 'Так' : 'Ні'}`
    );
    const blob = new Blob(['\uFEFF' + [header, ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pinta-transactions-${safeFromIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onExport1C();
  };

  const parsed1CImport = useMemo(
    () =>
      oneCImportRaw.trim()
        ? parse1CImportContent(oneCImportRaw, oneCImportFileName || 'import.csv')
        : { operations: [], skipped: 0 },
    [oneCImportRaw, oneCImportFileName]
  );

  const handleOneCFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOneCImportFileName(file.name);
    const text = await file.text();
    setOneCImportRaw(text);
    e.target.value = '';
  };

  const handleConfirmOneCImport = async () => {
    if (!onImport1COperations || parsed1CImport.operations.length === 0) return;
    const totalSum = parsed1CImport.operations.reduce((s, op) => s + op.amount, 0);
    const ok = await confirm({
      title: 'Імпортувати операції з 1С?',
      message: `У журнал фінансових операцій буде додано ${parsed1CImport.operations.length} записів із файлу обміну.`,
      details: [
        `Файл: ${oneCImportFileName || 'вставлений текст'}`,
        `Загальна сума: ${formatCurrencyUk(totalSum, 2)}`,
        `Пропущено рядків: ${parsed1CImport.skipped}`,
      ],
      confirmLabel: 'Імпортувати',
      tone: 'primary',
    });
    if (!ok) return;
    onImport1COperations(
      parsed1CImport.operations,
      oneCImportFileName || '1c-manual-import.csv',
      parsed1CImport.skipped
    );
    setOneCImportOpen(false);
    setOneCImportRaw('');
    setOneCImportFileName('');
  };

  const formatLogTimestamp = (iso: string): string => {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return `${formatDateUkFromIso(iso.slice(0, 10))} · ${formatTimeUk(dt)}`;
  };

  const docsCount = report.ordersCount + report.receiptsCount;
  const costRows = [
    {
      label: 'Собівартість (пиво, закуски)',
      amt: report.cogs,
      pct: report.revenue > 0 ? Math.round((report.cogs / report.revenue) * 1000) / 10 : 0,
    },
    {
      label: `Податки ФОП-3 (${fopConfig.singleTaxRate}% ЄП + 1% ВЗ)`,
      amt: report.taxAmount,
      pct: report.revenue > 0 ? Math.round((report.taxAmount / report.revenue) * 1000) / 10 : 0,
    },
    {
      label: 'Інші витрати',
      amt: report.otherExpenses,
      pct: report.revenue > 0 ? Math.round((report.otherExpenses / report.revenue) * 1000) / 10 : 0,
    },
  ];
  const clientRevTotal = report.newClientsRevenue + report.returningClientsRevenue;
  const newClientRevShare =
    clientRevTotal > 0 ? Math.round((report.newClientsRevenue / clientRevTotal) * 100) : 0;

  return (
    <div className="space-y-4 pb-24">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <h1 className="text-[28px] md:text-[36px] font-bold tracking-[-0.02em] leading-none text-[#12141A] dark:text-white whitespace-nowrap">
            {subView === 'analytics'
              ? 'Фінанси'
              : subView === 'zreports'
              ? 'Z-звіти та IBAN'
              : subView === 'taxes'
              ? 'Податки й Аудит 2026'
              : subView === 'form496'
              ? 'Реєстр № 496'
              : subView === 'transactions'
              ? 'Транзакції'
              : subView === 'receipts'
              ? 'Чеки та квитанції'
              : 'Журнал подій (логи)'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="glass-card rounded-full p-1 flex items-center overflow-x-auto no-scrollbar max-w-full">
            {[
              { id: 'analytics', label: 'Аналітика' },
              {
                id: 'zreports',
                label: `Z-звіти (${zReports.length})`,
              },
              {
                id: 'taxes',
                label: `Податки й Аудит (${auditReport.complianceScorePct}%)`,
              },
              { id: 'form496', label: 'Реєстр № 496' },
              { id: 'transactions', label: `Транзакції (${operations.length})` },
              { id: 'receipts', label: `Чеки (${posReceipts.length})` },
              { id: 'logs', label: `Логи (${activityLogs.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={`finance-tab-${tab.id}`}
                onClick={() => setSubView(tab.id as typeof subView)}
                className={`px-3 h-8 rounded-full text-[12.5px] font-medium inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  subView === tab.id
                    ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                    : 'text-[#5D6475] dark:text-[#B5BDCE]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {subView === 'analytics' ? (
            <div className="px-4 py-2 rounded-[16px] bg-[#FDE8E6] dark:bg-[#3A1B1E] border border-[#D93829]/25 dark:border-[#D93829]/45 text-[#12141A] dark:text-white flex items-center gap-2.5 shrink-0">
              <span className="w-7 h-7 rounded-[8px] bg-white/75 dark:bg-[#D93829]/25 flex items-center justify-center shrink-0 text-[#D93829] dark:text-[#FF8C82]">
                <Wallet className="w-4 h-4" />
              </span>
              <div className="leading-tight">
                <div className="text-[11px] text-[#6C788C] dark:text-[#E5B8B5]">Післяплата зараз</div>
                <div className="text-[13.5px] font-bold tabular-nums whitespace-nowrap">
                  {formatCurrencyUk(report.receivables, 2)}
                </div>
              </div>
            </div>
          ) : subView === 'zreports' || subView === 'taxes' || subView === 'form496' ? null : (
            <div className="flex items-center gap-2">
              {subView === 'transactions' && (
                <button
                  type="button"
                  onClick={() =>
                    setOpTypeFilter(
                      opTypeFilter === 'Усі'
                        ? 'Дохід'
                        : opTypeFilter === 'Дохід'
                        ? 'Витрата'
                        : opTypeFilter === 'Витрата'
                        ? 'Відхилено'
                        : 'Усі'
                    )
                  }
                  className="glass-card h-10 px-4 rounded-full text-[13px] font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Filter className="w-3.5 h-3.5 shrink-0" />
                  Фільтр: {opTypeFilter}
                </button>
              )}
              <button
                type="button"
                onClick={handleDownloadOps1C}
                className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                Вивантажити в 1С
              </button>
            </div>
          )}
        </div>
      </div>

      {subView === 'analytics' && (
        <>
          {/* Real Calendar Period Bar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="glass-card rounded-full p-1 flex items-center overflow-x-auto no-scrollbar">
              {PRESET_TABS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectPreset(p.id)}
                  className={`px-3 h-8 rounded-full text-[12.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    preset === p.id
                      ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                      : 'text-[#5D6475] dark:text-[#B5BDCE]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <button
                ref={financeCalTriggerRef}
                type="button"
                data-testid="finance-calendar-trigger"
                aria-expanded={calendarOpen}
                onClick={() => setCalendarOpen((v) => !v)}
                className={`glass-card rounded-full h-10 px-3.5 flex items-center gap-2 text-[12.5px] cursor-pointer hover:bg-white/90 dark:hover:bg-white/15 transition-colors ${
                  calendarOpen || preset === 'custom'
                    ? 'ring-1 ring-[#004B9B]/50 dark:ring-[#66B2FF]/50'
                    : ''
                }`}
              >
                <Calendar
                  className={`w-3.5 h-3.5 shrink-0 ${
                    calendarOpen || preset === 'custom'
                      ? 'text-[#004B9B] dark:text-[#66B2FF]'
                      : 'text-[#8A91A3] dark:text-[#A8B7CE]'
                  }`}
                />
                <span className="font-medium text-[#12141A] dark:text-white tabular-nums whitespace-nowrap">
                  {formatDateRangeUk(safeFromIso, safeToIso)}
                </span>
              </button>

              <DateRangeCalendarPopover
                open={calendarOpen}
                onClose={() => setCalendarOpen(false)}
                triggerRef={financeCalTriggerRef}
                align="left"
                value={{ fromIso: safeFromIso, toIso: safeToIso }}
                eventsByIso={calendarEventsByIso}
                ariaLabel="Календар фінансової аналітики"
                showTasksShortcut={false}
                showPresets={true}
                showRevenue={true}
                onReset={() => handleSelectPreset('month')}
                resetLabel="Місяць"
                onChange={(nextRange, matchedPreset) => {
                  const norm = normalizeDateRange(nextRange.fromIso, nextRange.toIso);
                  setFromIso(norm.fromIso);
                  setToIso(norm.toIso);
                  if (matchedPreset) {
                    setPreset(matchedPreset);
                    onChangeSharedDateRange?.(null);
                  } else {
                    setPreset('custom');
                    onChangeSharedDateRange?.(norm);
                  }
                }}
              />
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full glass-card text-[12px] text-[#5D6475] dark:text-[#C5D2E6]">
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span>
              Період: {formatDateUkFromIso(safeFromIso)} – {formatDateUkFromIso(safeToIso)} ({report.daysCount}{' '}
              дн.) · Документів: {docsCount}
            </span>
          </div>

          {/* 6 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
            <div className="hero-kpi-card rounded-[20px] p-4 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 text-[12.5px] text-[#4B5263] dark:text-[#D5DFEE] min-w-0">
                <span className="w-6 h-6 rounded-[8px] bg-white/60 dark:bg-white/15 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
                  <BarChart2 className="w-3.5 h-3.5" />
                </span>
                <span className="truncate">Виручка</span>
              </div>
              <div
                data-testid="finance-kpi-revenue"
                className="text-[clamp(18px,1.35vw,21px)] font-bold tabular-nums text-[#12141A] dark:text-white whitespace-nowrap truncate"
              >
                {formatCurrencyUk(report.revenue, 2)}
              </div>
              <div className="text-[11px] text-[#6C788C] dark:text-[#B8C5D9] truncate">
                {report.ordersCount} замовл. · {report.receiptsCount} чеків
              </div>
            </div>

            <div className="profit-kpi-card rounded-[20px] p-4 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 text-[12.5px] text-[#2F6A42] dark:text-[#86EFAC] min-w-0">
                <span className="w-6 h-6 rounded-[8px] bg-white/60 dark:bg-white/15 flex items-center justify-center shrink-0">
                  <CreditCard className="w-3.5 h-3.5" />
                </span>
                <span className="truncate">Прибуток</span>
              </div>
              <div className="text-[clamp(18px,1.35vw,21px)] font-bold tabular-nums text-[#12141A] dark:text-white whitespace-nowrap truncate">
                {formatCurrencyUk(report.profit, 2)}
              </div>
              <div className="text-[11px] text-[#5D6475] dark:text-[#B8C5D9] truncate">
                після собівартості й 6%
              </div>
            </div>

            <div className="glass-card rounded-[20px] p-4 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE] min-w-0">
                <span className="w-6 h-6 rounded-[8px] bg-white/75 dark:bg-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
                  <Percent className="w-3.5 h-3.5" />
                </span>
                <span className="truncate">Маржа</span>
              </div>
              <div className="text-[clamp(18px,1.35vw,21px)] font-bold tabular-nums text-[#12141A] dark:text-white whitespace-nowrap truncate">
                {String(report.marginPct).replace('.', ',')}%
              </div>
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">
                зі 100 грн лишається {Math.round(report.marginPct)} грн
              </div>
            </div>

            <div className="glass-card rounded-[20px] p-4 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE] min-w-0">
                <span className="w-6 h-6 rounded-[8px] bg-white/75 dark:bg-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
                  <Wallet className="w-3.5 h-3.5" />
                </span>
                <span className="truncate">Усі витрати</span>
              </div>
              <div className="text-[clamp(18px,1.35vw,21px)] font-bold tabular-nums text-[#12141A] dark:text-white whitespace-nowrap truncate">
                {formatCurrencyUk(report.totalExpenses, 2)}
              </div>
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">
                собівартість + податки + витрати
              </div>
            </div>

            <div className="glass-card rounded-[20px] p-4 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE] min-w-0">
                <span className="w-6 h-6 rounded-[8px] bg-white/75 dark:bg-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
                  <FileText className="w-3.5 h-3.5" />
                </span>
                <span className="truncate">Замовлень та чеків</span>
              </div>
              <div className="text-[clamp(18px,1.35vw,21px)] font-bold tabular-nums text-[#12141A] dark:text-white whitespace-nowrap truncate">
                {docsCount}
              </div>
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">
                відхилено терміналом: {report.declinedCount}
              </div>
            </div>

            <div className="glass-card rounded-[20px] p-4 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE] min-w-0">
                <span className="w-6 h-6 rounded-[8px] bg-white/75 dark:bg-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
                  <Receipt className="w-3.5 h-3.5" />
                </span>
                <span className="truncate">Середній чек</span>
              </div>
              <div className="text-[clamp(18px,1.35vw,21px)] font-bold tabular-nums text-[#12141A] dark:text-white whitespace-nowrap truncate">
                {formatCurrencyUk(report.avgCheck, 2)}
              </div>
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">
                виручка ÷ документи
              </div>
            </div>
          </div>

          {/* Dual-Contour FOP-3 2026 Summary Strip */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* Contour 1: Tax (PKU) */}
            <div className="glass-card rounded-[24px] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#004B9B] dark:text-[#7CD4F8]">
                    Контур 1 · Податковий облік (ПКУ 2026)
                  </div>
                  <div className="text-[14.5px] font-bold text-[#12141A] dark:text-white mt-0.5">
                    {fop3Summary.taxSystemLabel}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSubView('taxes')}
                  className="h-8 px-3 rounded-[10px] bg-[#004B9B]/10 hover:bg-[#004B9B]/15 text-[#004B9B] dark:text-[#7CD4F8] text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Аудит {auditReport.complianceScorePct}%
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[12px] tabular-nums">
                <div className="rounded-[12px] bg-white/75 dark:bg-white/5 p-2.5">
                  <div className="text-[#6C788C] dark:text-[#A8B7CE]">ЄП ({fopConfig.singleTaxRate}%)</div>
                  <div className="text-[15px] font-bold text-[#12141A] dark:text-white">
                    {formatCurrencyUk(fop3Summary.singleTaxAmountUah, 2)}
                  </div>
                </div>
                <div className="rounded-[12px] bg-white/75 dark:bg-white/5 p-2.5">
                  <div className="text-[#6C788C] dark:text-[#A8B7CE]">ВЗ ФОП (1%)</div>
                  <div className="text-[15px] font-bold text-[#12141A] dark:text-white">
                    {formatCurrencyUk(fop3Summary.militaryLevyAmountUah, 2)}
                  </div>
                </div>
                <div className="rounded-[12px] bg-white/75 dark:bg-white/5 p-2.5">
                  <div className="text-[#6C788C] dark:text-[#A8B7CE]">Акциз 5%</div>
                  <div className="text-[15px] font-bold text-[#004B9B] dark:text-[#7CD4F8]">
                    {formatCurrencyUk(fop3Summary.retailExcise5AmountUah, 2)}
                  </div>
                </div>
                <div className="rounded-[12px] bg-white/75 dark:bg-white/5 p-2.5">
                  <div className="text-[#6C788C] dark:text-[#A8B7CE]">Ліміт 2026</div>
                  <div className="text-[15px] font-bold text-[#16A34A] dark:text-[#6EE091]">
                    {String(fop3Summary.annualLimitUsagePct).replace('.', ',')}%
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#5D6475] dark:text-[#B8C5D9] pt-1">
                <span className="tabular-nums">
                  Z-звітів: <strong>{fop3Summary.zReportsTotalCount}</strong> · Очікують IBAN:{' '}
                  <strong>{fop3Summary.zReportsPendingCount}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setSubView('zreports')}
                  className="font-semibold text-[#004B9B] dark:text-[#7CD4F8] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Scale className="w-3.5 h-3.5" />
                  Відкрити Z-звіти →
                </button>
              </div>
            </div>

            {/* Contour 2: Management P&L */}
            <div className="glass-card rounded-[24px] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#16A34A] dark:text-[#6EE091]">
                    Контур 2 · Управлінський P&amp;L (без транзитних податків)
                  </div>
                  <div className="text-[14.5px] font-bold text-[#12141A] dark:text-white mt-0.5">
                    {userClassId === 'manager'
                      ? 'Операційний P&L магазинів (без дивідендів власника)'
                      : 'Чиста економіка мережі після акцизу, еквайрингу та техвтрат'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSubView('form496')}
                  className="h-8 px-3 rounded-[10px] bg-black/5 dark:bg-white/10 text-[#12141A] dark:text-white text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Реєстр № 496
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[12px] tabular-nums">
                <div className="rounded-[12px] bg-white/75 dark:bg-white/5 p-2.5">
                  <div className="text-[#6C788C] dark:text-[#A8B7CE]">Чиста виручка</div>
                  <div className="text-[15px] font-bold text-[#12141A] dark:text-white">
                    {formatCurrencyUk(fop3Summary.managementNetRevenueUah, 0)}
                  </div>
                </div>
                <div className="rounded-[12px] bg-white/75 dark:bg-white/5 p-2.5">
                  <div className="text-[#6C788C] dark:text-[#A8B7CE]">Еквайринг</div>
                  <div className="text-[15px] font-bold text-[#12141A] dark:text-white">
                    {formatCurrencyUk(fop3Summary.acquiringFeesTotalUah, 2)}
                  </div>
                </div>
                <div className="rounded-[12px] bg-white/75 dark:bg-white/5 p-2.5">
                  <div className="text-[#6C788C] dark:text-[#A8B7CE]">Техвтрати пива</div>
                  <div className="text-[15px] font-bold text-[#D97706] dark:text-[#FCD36A]">
                    {formatCurrencyUk(fop3Summary.techLossCostUah, 2)}
                  </div>
                </div>
                <div className="rounded-[12px] bg-white/75 dark:bg-white/5 p-2.5">
                  <div className="text-[#6C788C] dark:text-[#A8B7CE]">P&amp;L Маржа</div>
                  <div className="text-[15px] font-bold text-[#16A34A] dark:text-[#6EE091]">
                    {String(fop3Summary.managementMarginPct).replace('.', ',')}%
                  </div>
                </div>
              </div>

              <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9]">
                Управлінська виручка очищена від 5% роздрібного акцизу ({formatCurrencyUk(fop3Summary.retailExcise5AmountUah, 2)}){fop3Summary.vatAmountUah > 0 ? ` та ПДВ (${formatCurrencyUk(fop3Summary.vatAmountUah, 2)})` : ''}.
              </div>
            </div>
          </div>

          {/* Card Висновки */}
          <div className="glass-card rounded-[24px] p-5 space-y-3">
            <div className="flex items-baseline gap-2">
              <h2 className="text-[16px] font-bold text-[#12141A] dark:text-white">Висновки</h2>
              <span className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                розраховано з реальних записів за період
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 text-[13px]">
              {report.conclusions.map((text, idx) => (
                <div
                  key={idx}
                  className="rounded-[12px] bg-white/65 dark:bg-white/5 px-3.5 py-2.5 text-[#12141A] dark:text-white"
                >
                  {text}
                </div>
              ))}
            </div>
          </div>

          {/* Card Динаміка по днях */}
          <div className="glass-card rounded-[24px] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <h2 className="text-[16px] font-bold text-[#12141A] dark:text-white">
                  Динаміка по днях
                </h2>
                <span className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  {formatShortUkFromIso(safeFromIso)} – {formatShortUkFromIso(safeToIso)}
                </span>
              </div>

              <div className="flex items-center gap-4 text-[12px] text-[#5D6475] dark:text-[#C5D2E6]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#1FA4DC]" />
                  Виручка
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-[#E5A924]" />
                  Прибуток
                </span>
              </div>
            </div>

            <FinanceDailyChart days={report.dailySeries} />
          </div>

          {/* Row of 3 Cards: Куди пішли гроші / Оплати / Клієнти */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="glass-card rounded-[24px] p-5 space-y-3">
              <div className="flex items-baseline gap-2">
                <h3 className="text-[15px] font-bold text-[#12141A] dark:text-white">Куди пішли гроші</h3>
                <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  частка від {formatCurrencyUk(report.revenue, 2)}
                </span>
              </div>

              <div className="space-y-2.5 text-[12.5px]">
                {costRows.map((row) => (
                  <div key={row.label} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[#4B5263] dark:text-[#D5DFEE]">{row.label}</span>
                      <span className="tabular-nums font-semibold text-[#12141A] dark:text-white">
                        {formatCurrencyUk(row.amt, 2)}{' '}
                        <span className="text-[#8A91A3] dark:text-[#A8B7CE] font-normal ml-1">
                          {row.pct.toFixed(1).replace('.', ',')}%
                        </span>
                      </span>
                    </div>
                    <div className="h-[5px] rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                      {row.pct > 0 && (
                        <div
                          style={{ width: `${Math.min(100, Math.max(3, row.pct))}%` }}
                          className="h-full rounded-full bg-[#1FA4DC]"
                        />
                      )}
                    </div>
                  </div>
                ))}

                <div className="pt-2 border-t border-black/6 dark:border-white/10 flex items-center justify-between font-bold text-[13.5px] text-[#12141A] dark:text-white">
                  <span>Лишилось прибутку</span>
                  <span className="tabular-nums">
                    {formatCurrencyUk(report.profit, 2)} · {String(report.marginPct).replace('.', ',')}%
                  </span>
                </div>
              </div>
            </div>

            <div className="glass-card rounded-[24px] p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-baseline gap-2">
                  <h3 className="text-[15px] font-bold text-[#12141A] dark:text-white">Оплати</h3>
                  <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">чеки та замовлення</span>
                </div>
                <ArrowUpRight className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE]" />
              </div>

              <div className="h-2.5 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden flex">
                {report.paidPct > 0 && (
                  <div style={{ width: `${Math.min(100, report.paidPct)}%` }} className="h-full bg-[#1FA4DC]" />
                )}
                {report.receivables > 0 && <div className="h-full flex-1 bg-[#D93829]" />}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-[14px] bg-white/80 dark:bg-white/10 p-3">
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">● Оплачено</div>
                  <div className="text-[18px] font-bold text-[#12141A] dark:text-white tabular-nums mt-0.5">
                    {formatCurrencyUk(report.paidAmount, 2)}
                  </div>
                  <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">
                    {String(report.paidPct).replace('.', ',')}%
                  </div>
                </div>
                <div className="rounded-[14px] bg-[#FDE8E6] dark:bg-[#3A1B1E] border border-[#D93829]/15 dark:border-[#D93829]/40 p-3 text-[#12141A] dark:text-white">
                  <div className="text-[11.5px] text-[#D93829] dark:text-[#FF8C82] font-semibold">● Післяплата</div>
                  <div className="text-[18px] font-bold tabular-nums mt-0.5">
                    {formatCurrencyUk(report.receivables, 2)}
                  </div>
                  <div className="text-[11px] text-[#6C788C] dark:text-[#E5B8B5]">
                    {report.debtOrdersCount} зам.
                  </div>
                </div>
              </div>

              <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9]">
                <strong className="text-[#12141A] dark:text-white">{report.paidCount}</strong> оплачено повністю ·{' '}
                <strong className="text-[#12141A] dark:text-white">{report.partialCount}</strong> частково ·{' '}
                <strong className="text-[#12141A] dark:text-white">{report.unpaidCount}</strong> без оплати
              </div>

              <div className="rounded-[14px] bg-[#DFF2FC]/80 dark:bg-[#1FA4DC]/20 border border-[#1FA4DC]/20 dark:border-[#1FA4DC]/35 p-3 text-[12px] text-[#12141A] dark:text-white">
                <div className="font-semibold tabular-nums">
                  Готівка: {formatCurrencyUk(report.cashInRegisters, 2)} · Картка:{' '}
                  {formatCurrencyUk(report.cardTotal, 2)}
                </div>
                <div className="text-[11px] text-[#5D6475] dark:text-[#C5D2E6] mt-0.5">
                  Невивантажено в 1С: {report.unexported1CCount} чек. · Відхилено терміналом:{' '}
                  {report.declinedCount}
                </div>
              </div>
            </div>

            <div className="glass-card rounded-[24px] p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-baseline gap-2">
                  <h3 className="text-[15px] font-bold text-[#12141A] dark:text-white">Клієнти</h3>
                  <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">за замовленнями</span>
                </div>
                <ArrowUpRight className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE]" />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-[14px] bg-white/80 dark:bg-white/10 p-3">
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">● Нові</div>
                  <div className="text-[22px] font-bold text-[#12141A] dark:text-white tabular-nums">
                    {report.newClientsCount}
                  </div>
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                    {formatCurrencyUk(report.newClientsRevenue, 2)}
                  </div>
                </div>
                <div className="rounded-[14px] bg-white/80 dark:bg-white/10 p-3">
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">● Повторні</div>
                  <div className="text-[22px] font-bold text-[#12141A] dark:text-white tabular-nums">
                    {report.returningClientsCount}
                  </div>
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                    {formatCurrencyUk(report.returningClientsRevenue, 2)}
                  </div>
                </div>
              </div>

              <div className="h-2 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden flex">
                {clientRevTotal > 0 && (
                  <>
                    <div style={{ width: `${newClientRevShare}%` }} className="h-full bg-[#E5A924]" />
                    <div className="h-full flex-1 bg-[#004B9B] dark:bg-[#1FA4DC]" />
                  </>
                )}
              </div>

              <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">
                Розраховується автоматично за реальними замовленнями періоду.
              </div>
            </div>
          </div>

          {/* Row of 3 Ranking Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="glass-card rounded-[24px] p-5 space-y-3">
              <div className="flex items-baseline gap-2">
                <h3 className="text-[15px] font-bold text-[#12141A] dark:text-white">Що замовляють</h3>
                <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">за видом товару</span>
              </div>
              {report.categoriesBreakdown.map((r, idx) => (
                <div key={r.name} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="flex items-center gap-2 font-semibold text-[#12141A] dark:text-white min-w-0">
                      <span className="w-5 h-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[11px] leading-none flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="truncate">{r.name}</span>
                    </span>
                    <span className="tabular-nums font-semibold text-[#12141A] dark:text-white shrink-0">
                      {formatCurrencyUk(r.amount)}{' '}
                      <span className="text-[#8A91A3] dark:text-[#A8B7CE] font-normal">
                        {String(r.pct).replace('.', ',')}%
                      </span>
                    </span>
                  </div>
                  <div className="h-[5px] rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                    {r.pct > 0 && (
                      <div
                        style={{ width: `${r.pct}%` }}
                        className="h-full rounded-full bg-[#12141A] dark:bg-white"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="glass-card rounded-[24px] p-5 space-y-3">
              <div className="flex items-baseline gap-2">
                <h3 className="text-[15px] font-bold text-[#12141A] dark:text-white">Звідки замовлення</h3>
                <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">канал · частка виручки</span>
              </div>
              {report.channelsBreakdown.length === 0 ? (
                <div className="py-6 text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  Поки немає продажів за обраний період
                </div>
              ) : (
                report.channelsBreakdown.map((r, idx) => (
                  <div key={r.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="flex items-center gap-2 font-semibold text-[#12141A] dark:text-white min-w-0">
                        <span className="w-5 h-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[11px] leading-none flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="truncate">{r.name}</span>
                      </span>
                      <span className="tabular-nums font-semibold text-[#12141A] dark:text-white shrink-0">
                        {formatCurrencyUk(r.amount)}{' '}
                        <span className="text-[#8A91A3] dark:text-[#A8B7CE] font-normal">
                          {String(r.pct).replace('.', ',')}%
                        </span>
                      </span>
                    </div>
                    <div className="h-[5px] rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                      {r.pct > 0 && (
                        <div
                          style={{ width: `${r.pct}%` }}
                          className="h-full rounded-full bg-[#12141A] dark:bg-white"
                        />
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="glass-card rounded-[24px] p-5 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-baseline gap-2">
                  <h3 className="text-[15px] font-bold text-[#12141A] dark:text-white">Переміщення між точками</h3>
                </div>
                <ArrowUpRight className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE]" />
              </div>
              <div className="flex items-baseline gap-2 pt-1">
                <span className="text-[32px] font-bold text-[#12141A] dark:text-white tabular-nums">
                  {report.transfersCompletionPct}%
                </span>
                <span className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  прийнято точками
                </span>
              </div>
              <div className="text-[13px] text-[#5D6475] dark:text-[#B8C5D9] space-y-1 pt-2">
                <div className="flex justify-between">
                  <span>Усього переміщень</span>
                  <span className="font-semibold text-[#12141A] dark:text-white tabular-nums">
                    {report.transfersTotal}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Прийнято магазинами</span>
                  <span className="font-semibold text-[#12141A] dark:text-white tabular-nums">
                    {report.transfersReceived}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {subView === 'zreports' && (
        <ZReportsReconciliationTab
          zReports={zReports}
          fopConfig={fopConfig}
          userClassId={userClassId}
          onReconcileZReport={onReconcileZReport}
        />
      )}

      {subView === 'taxes' && (
        <TaxComplianceAuditTab
          userClassId={userClassId}
          fopConfig={fopConfig}
          summary={fop3Summary}
          auditReport={auditReport}
          locations={locations}
          payrolls={payrolls}
          onUpdateFopConfig={onUpdateFopConfig}
          onDownloadXml={handleDownloadXml}
        />
      )}

      {subView === 'form496' && (
        <Form496RegistryTab
          userClassId={userClassId}
          form496Docs={form496Docs}
          transfers={transfers}
          techLossActs={techLossActs}
          onApproveTechLoss={onApproveTechLoss}
          onVerifyForm496Doc={onVerifyForm496Doc}
          onExportForm496={handleExportForm496}
        />
      )}

      {subView === 'transactions' && (
        <div className="space-y-4">
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="glass-card rounded-[24px] p-5 space-y-1.5">
              <div className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">Післяплата</div>
              <div className="text-[28px] font-semibold text-[#12141A] dark:text-white tabular-nums">
                {formatCurrencyUk(report.receivables, 2)}
              </div>
            </div>
            <div className="glass-card rounded-[24px] p-5 space-y-1.5">
              <div className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">Оплачено карткою</div>
              <div className="text-[28px] font-semibold text-[#12141A] dark:text-white tabular-nums">
                {formatCurrencyUk(report.cardTotal, 2)}
              </div>
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#FDE8E6] dark:bg-[#3A1B1E] text-[#D93829] dark:text-[#FF8C82] text-[11.5px] font-semibold">
                відхилено: {report.declinedCount}
              </span>
            </div>
            <div className="glass-card rounded-[24px] p-5 space-y-1.5">
              <div className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">Готівка в касах</div>
              <div className="text-[28px] font-semibold text-[#12141A] dark:text-white tabular-nums">
                {formatCurrencyUk(report.cashInRegisters, 2)}
              </div>
            </div>
            <div className="glass-card rounded-[24px] p-5 space-y-1.5">
              <div className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">Невивантажено в 1С</div>
              <div className="text-[28px] font-semibold text-[#12141A] dark:text-white tabular-nums">
                {report.unexported1CCount} чеків
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Transactions Table */}
            <div className="lg:col-span-9 glass-card rounded-[24px] p-4 overflow-x-auto">
              {filteredOps.length === 0 ? (
                <div className="py-12 text-center text-[13.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  Транзакцій поки немає. Проведіть продаж у POS-касі або симуляції `/simsales`.
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] border-b border-black/5 dark:border-white/10">
                      <th className="py-3 px-3 font-medium">Дата</th>
                      <th className="py-3 px-3 font-medium">ID транзакції</th>
                      <th className="py-3 px-3 font-medium">Чек (PK→FK)</th>
                      <th className="py-3 px-3 font-medium">Контрагент / Точка</th>
                      <th className="py-3 px-3 font-medium">Термінал</th>
                      <th className="py-3 px-3 font-medium text-right">Сума</th>
                      <th className="py-3 px-3 font-medium text-center">В 1С</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 dark:divide-white/10 text-[13px] text-[#12141A] dark:text-white">
                    {filteredOps.map((op) => (
                      <tr key={op.id} className="h-[58px] hover:bg-white/40 dark:hover:bg-white/5">
                        <td className="px-3 tabular-nums text-[#8A91A3] dark:text-[#A8B7CE]">
                          {op.date}
                        </td>
                        <td className="px-3">
                          <div className="font-mono text-[12px] font-semibold">
                            {op.transactionId ?? op.id}
                          </div>
                          <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">
                            {op.document}
                          </div>
                        </td>
                        <td className="px-3 font-mono text-[12px]">
                          {op.receiptId ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/20 text-[#004B9B] dark:text-[#8CD9FA] font-semibold">
                              {op.receiptId}
                            </span>
                          ) : (
                            <span className="text-[#8A91A3] dark:text-[#A8B7CE]">— (без чеку)</span>
                          )}
                        </td>
                        <td className="px-3">
                          <div>{op.counterparty}</div>
                          <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">
                            {op.method}
                            {op.invoiceId ? ` · ${op.invoiceId}` : ''}
                            {op.authCode ? ` · auth ${op.authCode}` : ''}
                          </div>
                        </td>
                        <td className="px-3">
                          {op.terminalStatus === 'DECLINED' ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#D93829]/15 text-[#D93829] dark:text-[#FF8C82]">
                              ВІДХИЛЕНО
                            </span>
                          ) : op.terminalStatus === 'APPROVED' ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091]">
                              СХВАЛЕНО
                            </span>
                          ) : op.terminalStatus === 'CASH' ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#DFF2FC] dark:bg-[#1FA4DC]/20 text-[#004B9B] dark:text-[#8CD9FA]">
                              ГОТІВКА
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-black/5 dark:bg-white/10 text-[#5D6475] dark:text-[#C5D2E6]">
                              {op.type}
                            </span>
                          )}
                        </td>
                        <td
                          className={`px-3 text-right font-bold tabular-nums ${
                            op.terminalStatus === 'DECLINED'
                              ? 'text-[#D93829] dark:text-[#FF8C82] line-through'
                              : op.amount > 0
                              ? 'text-[#2C7B45] dark:text-[#6EE091]'
                              : 'text-[#D93829] dark:text-[#FF8C82]'
                          }`}
                        >
                          {op.terminalStatus !== 'DECLINED' && op.amount > 0 ? '+' : ''}
                          {formatCurrencyUk(op.amount, 2)}
                        </td>
                        <td className="px-3 text-center">
                          {op.exported1C ? (
                            <Check className="w-4 h-4 text-[#3F9B5B] dark:text-[#6EE091] mx-auto" />
                          ) : (
                            <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">Ні</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Right Side Panel: Вивантаження в 1С */}
            <div className="lg:col-span-3 glass-card rounded-[24px] p-5 space-y-4">
              <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">Вивантаження в 1С</h3>

              <div className="space-y-1">
                <label className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]" htmlFor="exp-format">
                  Формат файлу
                </label>
                <select
                  id="exp-format"
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value)}
                  className="w-full h-10 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white"
                >
                  <option value="CSV (UTF-8)" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                    CSV (UTF-8)
                  </option>
                  <option
                    value="XML (CommerceML 2)"
                    className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white"
                  >
                    XML (CommerceML 2)
                  </option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]" htmlFor="exp-period">
                  Період
                </label>
                <select
                  id="exp-period"
                  value={exportPeriod}
                  onChange={(e) => setExportPeriod(e.target.value as 'range' | 'today')}
                  className="w-full h-10 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white"
                >
                  <option value="range" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                    {formatDateUkFromIso(safeFromIso)} – {formatDateUkFromIso(safeToIso)}
                  </option>
                  <option value="today" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                    За сьогодні ({formatTodayShortUk()})
                  </option>
                </select>
              </div>

              <button
                type="button"
                onClick={handleDownloadOps1C}
                className="w-full h-11 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13.5px] font-medium flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Вивантажити в 1С
              </button>

              <div className="rounded-[14px] bg-[#DFF2FC]/80 dark:bg-[#1FA4DC]/20 border border-[#1FA4DC]/20 dark:border-[#1FA4DC]/35 p-3 flex items-center gap-2 text-[12px] text-[#004B9B] dark:text-[#8CD9FA]">
                <Send className="w-4 h-4 shrink-0" />
                Файловий обмін (CSV/JSON), без прямого API 1С
              </div>

              {onImport1COperations && (
                <button
                  type="button"
                  data-testid="open-1c-import-btn"
                  onClick={() => setOneCImportOpen(true)}
                  className="w-full h-10 rounded-full bg-white dark:bg-white/10 border border-black/12 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Імпорт з 1С (CSV / JSON)
                </button>
              )}

              {oneCLogs.length > 0 && (
                <div className="pt-2 border-t border-black/6 dark:border-white/10 space-y-1.5">
                  <div className="text-[11.5px] font-semibold text-[#6C788C] dark:text-[#A8B7CE] uppercase tracking-wider">
                    Журнал обміну 1С
                  </div>
                  <div className="space-y-1.5 max-h-[160px] overflow-y-auto">
                    {oneCLogs.slice(0, 5).map((log) => (
                      <div
                        key={log.id}
                        className="rounded-[10px] bg-[#F4F7FB] dark:bg-white/5 px-2.5 py-1.5 text-[11.5px]"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`font-semibold ${
                              log.direction === 'import'
                                ? 'text-[#004B9B] dark:text-[#7CD4F8]'
                                : 'text-[#15803D] dark:text-[#6EE091]'
                            }`}
                          >
                            {log.direction === 'import' ? 'Імпорт' : 'Експорт'} · {log.recordsCount} зап.
                          </span>
                          <span className="tabular-nums text-[#8A91A3] dark:text-[#A8B7CE]">
                            {formatCurrencyUk(log.totalAmountUah, 0)}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-[#8A91A3] dark:text-[#9AA8BE] truncate">
                          {log.fileName}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subView === 'receipts' && (
        <div className="glass-card rounded-[24px] p-5 overflow-x-auto space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[17px] font-bold text-[#12141A] dark:text-white">
                Окремий реєстр фіскальних чеків
              </h2>
              <p className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                Містить лише підтверджені продажі зі зв’язком 1:1 до транзакції. Відхилені спроби картки сюди не потрапляють.
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-white/80 dark:bg-white/10 text-[12.5px] font-semibold text-[#12141A] dark:text-white tabular-nums">
              Усього: {posReceipts.length}
            </span>
          </div>

          {posReceipts.length === 0 ? (
            <div className="py-12 text-center text-[13.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
              Чеки поки відсутні. Проведіть продаж у модулі «Каса» або у симуляторі `/simsales`.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] border-b border-black/5 dark:border-white/10">
                  <th className="py-3 px-3 font-medium">Чек (PK)</th>
                  <th className="py-3 px-3 font-medium">Транзакція (FK)</th>
                  <th className="py-3 px-3 font-medium">Дата / Час</th>
                  <th className="py-3 px-3 font-medium">Точка / Джерело</th>
                  <th className="py-3 px-3 font-medium">Позиції</th>
                  <th className="py-3 px-3 font-medium">Оплата</th>
                  <th className="py-3 px-3 font-medium text-right">Сума</th>
                  <th className="py-3 px-3 font-medium text-center">1С</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5 dark:divide-white/10 text-[13px] text-[#12141A] dark:text-white">
                {posReceipts.map((r) => (
                  <tr key={r.id} className="min-h-[58px] hover:bg-white/40 dark:hover:bg-white/5">
                    <td className="py-2.5 px-3">
                      <div className="font-semibold tabular-nums">Чек №{r.number}</div>
                      <div className="font-mono text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">
                        {r.receiptId ?? r.id}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[12px] text-[#004B9B] dark:text-[#8CD9FA]">
                      {r.transactionId ?? '—'}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums text-[#5D6475] dark:text-[#B8C5D9]">
                      {r.date} · {r.time}
                    </td>
                    <td className="py-2.5 px-3">
                      <div>{r.outlet}</div>
                      <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">
                        {r.source === 'simsales' ? 'Симулятор /simsales' : 'POS-каса'}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-[12px] text-[#5D6475] dark:text-[#B8C5D9] max-w-[260px]">
                      {r.items
                        .map((it) => `${it.name} (${formatQtyUk(it.qty, it.unit)})`)
                        .join(', ')}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${
                          r.paymentMethod === 'Картка'
                            ? 'bg-[#DFF2FC] dark:bg-[#1FA4DC]/20 text-[#004B9B] dark:text-[#8CD9FA]'
                            : r.paymentMethod === 'Комбінована'
                              ? 'bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FCD36A]'
                              : 'bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091]'
                        }`}
                      >
                        {r.paymentMethod}
                      </span>
                      {r.isReturn && (
                        <span className="ml-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#DC2626]/12 text-[#DC2626] dark:text-[#FF8C82]">
                          Повернення
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold tabular-nums">
                      {formatCurrencyUk(r.total, 2)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {r.exportedTo1C ? (
                        <Check className="w-4 h-4 text-[#3F9B5B] dark:text-[#6EE091] mx-auto" />
                      ) : (
                        <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">Ні</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {subView === 'logs' && (
        <div className="glass-card rounded-[24px] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-[10px] bg-white/80 dark:bg-white/10 inline-flex items-center justify-center text-[#12141A] dark:text-white">
                <Activity className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-[17px] font-bold text-[#12141A] dark:text-white">
                  Хронологічний журнал подій
                </h2>
                <p className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  Кожна дія у POS, симуляції, замовленнях, складі та експорті фіксується хронологічно.
                </p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-white/80 dark:bg-white/10 text-[12.5px] font-semibold text-[#12141A] dark:text-white tabular-nums">
              Подій: {activityLogs.length}
            </span>
          </div>

          {activityLogs.length === 0 ? (
            <div className="py-12 text-center text-[13.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
              Журнал подій порожній. Кожна наступна операція автоматично з’явиться тут.
            </div>
          ) : (
            <div className="divide-y divide-black/5 dark:divide-white/10">
              {activityLogs.map((log) => (
                <div
                  key={log.logId}
                  className="py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/20 text-[#004B9B] dark:text-[#8CD9FA] font-mono text-[11px] font-semibold">
                        {log.eventType}
                      </span>
                      <span className="font-semibold text-[#12141A] dark:text-white">
                        {log.summary}
                      </span>
                    </div>
                    <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] flex flex-wrap items-center gap-2">
                      <span>{log.actorId || log.actorType}</span>
                      {log.outletId && <span>· {log.outletId}</span>}
                      {log.receiptId && <span className="font-mono">· Чек {log.receiptId}</span>}
                      {log.transactionId && (
                        <span className="font-mono">· Тр. {log.transactionId}</span>
                      )}
                    </div>
                  </div>
                  <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums shrink-0">
                    {formatLogTimestamp(log.createdAtIso)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {oneCImportOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[#12141A]/45 dark:bg-black/65 backdrop-blur-sm"
            onClick={() => setOneCImportOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              data-testid="one-c-import-modal"
              className="glass-card w-full max-w-[680px] max-h-[90vh] overflow-y-auto rounded-[24px] p-6 space-y-4 shadow-2xl bg-white dark:bg-[#162235]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11.5px] font-semibold text-[#004B9B] dark:text-[#7CD4F8] uppercase tracking-wider">
                    Двосторонній файловий обмін 1С
                  </div>
                  <h3 className="text-[19px] font-bold text-[#12141A] dark:text-white mt-0.5">
                    Імпорт операцій з 1С (CSV / JSON)
                  </h3>
                  <p className="text-[12.5px] text-[#6C788C] dark:text-[#A8B7CE]">
                    Підтримуються CSV (колонки: Дата;Документ;Контрагент;Тип;Оплата;Сума) та JSON-масиви операцій.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOneCImportOpen(false)}
                  aria-label="Закрити імпорт з 1С"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="h-10 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer">
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Обрати файл (.csv / .json)
                  <input
                    type="file"
                    accept=".csv,.json,.txt"
                    onChange={(e) => void handleOneCFileChange(e)}
                    className="hidden"
                  />
                </label>
                {oneCImportFileName && (
                  <span className="text-[12px] font-mono text-[#6C788C] dark:text-[#A8B7CE]">
                    {oneCImportFileName}
                  </span>
                )}
              </div>

              <textarea
                rows={5}
                value={oneCImportRaw}
                onChange={(e) => setOneCImportRaw(e.target.value)}
                placeholder={'Дата;Документ;Контрагент;Тип;Оплата;Сума\n2026-12-22;ПН-104;Броварня Правда;Витрата;Рахунок;14500,00'}
                className="w-full p-3 rounded-[12px] bg-[#F4F7FB] dark:bg-white/5 border border-black/10 dark:border-white/15 font-mono text-[12px] text-[#12141A] dark:text-white focus:outline-none"
              />

              {oneCImportRaw.trim() && (
                <div className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9] space-y-2">
                  <div>
                    Готово до імпорту: <strong>{parsed1CImport.operations.length}</strong> операцій · Сума:{' '}
                    <strong className="tabular-nums">
                      {formatCurrencyUk(
                        parsed1CImport.operations.reduce((s, o) => s + o.amount, 0),
                        2
                      )}
                    </strong>
                    {parsed1CImport.skipped > 0 && (
                      <span className="ml-2 text-[#D97706]">Пропущено: {parsed1CImport.skipped}</span>
                    )}
                  </div>
                  {parsed1CImport.operations.length > 0 && (
                    <div className="rounded-[12px] border border-black/8 dark:border-white/10 max-h-[180px] overflow-y-auto divide-y divide-black/6 dark:divide-white/10">
                      {parsed1CImport.operations.slice(0, 10).map((op) => (
                        <div key={op.id} className="px-3 py-2 flex items-center justify-between gap-2 text-[12px]">
                          <div className="truncate">
                            <span className="font-semibold text-[#12141A] dark:text-white">{op.document}</span>{' '}
                            · {op.counterparty} ({op.type})
                          </div>
                          <span className="tabular-nums font-semibold shrink-0 text-[#12141A] dark:text-white">
                            {formatCurrencyUk(op.amount, 2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setOneCImportOpen(false)}
                  className="h-10 px-4 rounded-full bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="button"
                  disabled={parsed1CImport.operations.length === 0}
                  data-testid="confirm-1c-import-btn"
                  onClick={() => void handleConfirmOneCImport()}
                  className="h-10 px-5 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  Імпортувати ({parsed1CImport.operations.length})
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
