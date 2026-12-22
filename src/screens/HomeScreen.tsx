import React from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart2,
  Calendar,
  Check,
  CreditCard,
  FileText,
  Lock,
  MapPin,
  Receipt,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type {
  CrmTask,
  DashboardPeriod,
  EmployeeClassDefinition,
  EmployeeClassId,
  EmployeeShiftCashRecord,
  FinanceOperation,
  MonthlySalesPlan,
  NavScreenId,
  Order,
  PosReceipt,
  Product,
  RetailOutlet,
  StoreTransfer,
  UserProfile,
  WarehouseReceipt,
  WarehouseShipment,
  ZReportRecord,
} from '../types/crm';
import {
  canAccessScreen,
  computeFinanceAnalytics,
  filterTasksForUserLocation,
  getAllClassesSummaryStats,
  getClassHomeStats,
  getLocationComparisonStats,
  getProductStockForOutlet,
  RETAIL_OUTLETS,
} from '../utils/businessLogic';
import {
  diffDaysInclusive,
  formatDateUkFromIso,
  formatShortDateRangeUk,
  formatTimeUk,
  formatWeekdayShortDateUk,
  getPeriodBounds,
  normalizeDateRange,
  type DateRangeIso,
} from '../utils/dateUtils';
import { formatCurrencyUk, formatQtyUk } from '../utils/formatters';
import { Sparkline, WeeklyBarChart } from '../components/Charts';
import { MobileHeaderButton } from '../components/Sidebar';
import { PersonalSalaryCard } from '../components/PersonalSalaryCard';
import {
  DateRangeCalendarPopover,
  type CalendarDayStats,
} from '../components/DateRangeCalendarPopover';

interface HomeScreenProps {
  period: DashboardPeriod;
  onChangePeriod: (p: DashboardPeriod) => void;
  userProfile: UserProfile;
  classDefinition: EmployeeClassDefinition;
  allClasses: Record<EmployeeClassId, EmployeeClassDefinition>;
  orders: Order[];
  products: Product[];
  tasks: CrmTask[];
  posReceipts: PosReceipt[];
  shipments: WarehouseShipment[];
  transfers: StoreTransfer[];
  financeOps?: FinanceOperation[];
  warehouseReceipts?: WarehouseReceipt[];
  monthlyPlans?: MonthlySalesPlan[];
  shiftRecords?: EmployeeShiftCashRecord[];
  zReports?: ZReportRecord[];
  outletActualsByMonthOverride?: Record<string, Record<RetailOutlet, number>>;
  currentMonthIso?: string;
  onNavigate: (screen: NavScreenId) => void;
  onOpenMyTelegramChat: () => void;
  onOpenProfile: () => void;
  customDateRange?: DateRangeIso | null;
  onChangeCustomDateRange?: (range: DateRangeIso | null) => void;
  calendarEventsByIso?: Map<string, CalendarDayStats>;
  onCreateShipmentFromLowStock: (outlet: WarehouseShipment['outlet']) => void;
  onOpenMobileMenu: () => void;
}

const PERIOD_OPTIONS: { id: DashboardPeriod; label: string }[] = [
  { id: 'today', label: 'Сьогодні' },
  { id: 'week', label: 'Тиждень' },
  { id: 'month', label: 'Місяць' },
  { id: 'quarter', label: 'Квартал' },
  { id: 'year', label: 'Рік' },
];

const KPI_ICONS = [
  BarChart2,
  CreditCard,
  FileText,
  Receipt,
  Check,
  AlertTriangle,
  Users,
  ArrowLeftRight,
];

export const HomeScreen: React.FC<HomeScreenProps> = ({
  period,
  onChangePeriod,
  userProfile,
  classDefinition,
  allClasses,
  orders,
  products,
  tasks,
  posReceipts,
  shipments,
  transfers,
  financeOps = [],
  warehouseReceipts = [],
  monthlyPlans = [],
  shiftRecords = [],
  zReports = [],
  outletActualsByMonthOverride,
  currentMonthIso = '2026-12',
  onNavigate,
  onOpenMyTelegramChat,
  onOpenProfile,
  customDateRange = null,
  onChangeCustomDateRange,
  calendarEventsByIso,
  onCreateShipmentFromLowStock,
  onOpenMobileMenu,
}) => {
  const [selectedLocation, setSelectedLocation] = React.useState<string>('Усі локації');
  const [hoveredPointByKpi, setHoveredPointByKpi] = React.useState<Record<string, number | null>>({});
  const [pinnedPointByKpi, setPinnedPointByKpi] = React.useState<Record<string, number | null>>({});
  const [clockNow, setClockNow] = React.useState<Date>(() => new Date());
  const [calendarOpen, setCalendarOpen] = React.useState(false);
  const calendarTriggerRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    const timer = window.setInterval(() => setClockNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  React.useEffect(() => {
    setHoveredPointByKpi({});
    setPinnedPointByKpi({});
  }, [period, customDateRange, selectedLocation, userProfile.employeeId]);

  const statsContext = {
    orders,
    products,
    tasks,
    posReceipts,
    shipments,
    transfers,
    financeOps,
    receipts: warehouseReceipts,
    userOutlet: userProfile.assignedOutlet,
    selectedLocation: userProfile.classId === 'owner' ? selectedLocation : undefined,
    customDateRange,
    now: clockNow,
  };
  const stats = getClassHomeStats(userProfile.classId, period, statsContext);
  const allClassSummaries = getAllClassesSummaryStats(period, statsContext, allClasses);
  const locationComparisons = getLocationComparisonStats(period, statsContext);

  const isOutletScoped =
    userProfile.classId === 'cashier' ||
    (userProfile.classId === 'owner' && (RETAIL_OUTLETS as string[]).includes(selectedLocation));

  const activeRetailOutlet: RetailOutlet =
    userProfile.classId === 'cashier' && userProfile.assignedOutlet
      ? userProfile.assignedOutlet
      : (RETAIL_OUTLETS as string[]).includes(selectedLocation)
      ? (selectedLocation as RetailOutlet)
      : 'Точка «Центр»';

  const lowStockProducts = isOutletScoped
    ? [...products]
        .sort(
          (a, b) =>
            getProductStockForOutlet(a, activeRetailOutlet) -
            getProductStockForOutlet(b, activeRetailOutlet)
        )
        .slice(0, 5)
    : products
        .filter((p) => p.stockCenter <= p.minStock || p.stockWarehouse <= p.minStock || p.stockTairova <= 1)
        .slice(0, 5);

  const defaultBounds = getPeriodBounds(period, clockNow);
  const activeRange: DateRangeIso = customDateRange
    ? normalizeDateRange(customDateRange.fromIso, customDateRange.toIso)
    : { fromIso: defaultBounds.fromIso, toIso: defaultBounds.toIso };
  const activeRangeDays = diffDaysInclusive(activeRange.fromIso, activeRange.toIso);
  const periodFinance = computeFinanceAnalytics({
    orders,
    posReceipts,
    operations: financeOps,
    transfers,
    products,
    fromIso: activeRange.fromIso,
    toIso: activeRange.toIso,
    now: clockNow,
  });
  const CATEGORY_COLORS = ['#E5A924', '#004B9B', '#D93829'];
  const categoriesSold = periodFinance.categoriesBreakdown.map((c, idx) => ({
    name: c.name,
    amount: c.amount,
    pct: c.pct,
    color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
  }));

  const debtOrders = orders.filter((o) => o.debtAmount > 0).slice(0, 4);
  const openTasksList = filterTasksForUserLocation(
    tasks,
    userProfile,
    userProfile.classId === 'owner' ? selectedLocation : 'Усі локації'
  )
    .filter((t) => !t.completed)
    .slice(0, 4);
  const canWarehouse = canAccessScreen(userProfile.classId, 'warehouse', allClasses);

  return (
    <div className="space-y-5 pb-16">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="space-y-2.5 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <MobileHeaderButton onOpen={onOpenMobileMenu} />
            <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-[1.1] truncate">
              <span className="text-[#12141A] dark:text-white">Доброго дня, </span>
              <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{userProfile.displayName}</span>
            </h1>
          </div>

          {/* Employee Class, Access, Telegram & Assistant Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full glass-card text-[12px] text-[#5D6475] dark:text-[#B5BDCE]">
              <Calendar className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" strokeWidth={1.6} />
              <span>{stats.periodLabel}</span>
            </div>

            <button
              type="button"
              onClick={onOpenProfile}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full glass-card hover:bg-white/90 dark:hover:bg-white/15 text-[12px] font-semibold text-[#12141A] dark:text-white cursor-pointer transition-colors"
            >
              <span
                style={{ backgroundColor: classDefinition.badgeColor }}
                className="w-2 h-2 rounded-full shrink-0"
              />
              <span>Клас: {classDefinition.shortName}</span>
              <span className="text-[#8A91A3] dark:text-[#A8B7CE] font-normal">
                · {classDefinition.allowedScreens.length} модулів
              </span>
            </button>

            <div
              data-testid="home-active-location-pill"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-card text-[12px] font-semibold text-[#12141A] dark:text-white"
            >
              <MapPin className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8] shrink-0" strokeWidth={1.7} />
              <span>Локація: {stats.activeLocation}</span>
            </div>

            <button
              type="button"
              onClick={onOpenMyTelegramChat}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-card hover:bg-white/90 dark:hover:bg-white/15 text-[12px] font-medium text-[#004B9B] dark:text-[#7CD4F8] cursor-pointer transition-colors"
            >
              <Send className="w-3.5 h-3.5 shrink-0" strokeWidth={1.7} />
              <span>Telegram</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFF5D6] dark:bg-[#E5A924]/20 text-[#7A5400] dark:text-[#F4C44E] border border-[#E5A924]/30 text-[12px] font-semibold hover:opacity-90 cursor-pointer transition-opacity"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" strokeWidth={1.7} />
              <span>Мій асистент</span>
            </button>
          </div>
        </div>

        {/* Top-right controls */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="relative">
            <button
              ref={calendarTriggerRef}
              type="button"
              data-testid="home-calendar-trigger"
              aria-expanded={calendarOpen}
              onClick={() => setCalendarOpen((v) => !v)}
              className={`glass-card rounded-full px-3.5 py-1.5 flex items-center gap-2.5 cursor-pointer hover:bg-white/90 dark:hover:bg-white/15 transition-colors ${
                calendarOpen || customDateRange
                  ? 'ring-1 ring-[#004B9B]/50 dark:ring-[#66B2FF]/50'
                  : ''
              }`}
            >
              <Calendar
                className={`w-4 h-4 shrink-0 ${
                  calendarOpen || customDateRange
                    ? 'text-[#004B9B] dark:text-[#66B2FF]'
                    : 'text-[#12141A] dark:text-white'
                }`}
                strokeWidth={1.6}
              />
              <div className="flex flex-col leading-tight text-left">
                <span className="text-[10px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  {customDateRange
                    ? activeRangeDays === 1
                      ? 'Обрана дата'
                      : `Період (${activeRangeDays} дн.)`
                    : 'Сьогодні'}
                </span>
                <span className="text-[12.5px] font-semibold text-[#12141A] dark:text-white tabular-nums whitespace-nowrap">
                  {customDateRange
                    ? activeRangeDays === 1
                      ? formatDateUkFromIso(activeRange.fromIso)
                      : formatShortDateRangeUk(activeRange.fromIso, activeRange.toIso)
                    : `${formatWeekdayShortDateUk(clockNow)} · ${formatTimeUk(clockNow)}`}
                </span>
              </div>
            </button>

            <DateRangeCalendarPopover
              open={calendarOpen}
              onClose={() => setCalendarOpen(false)}
              triggerRef={calendarTriggerRef}
              align="right"
              value={activeRange}
              now={clockNow}
              eventsByIso={calendarEventsByIso}
              ariaLabel="Календар статистики головної сторінки"
              showTasksShortcut={false}
              showPresets={true}
              showRevenue={true}
              onReset={
                customDateRange
                  ? () => {
                      onChangeCustomDateRange?.(null);
                    }
                  : undefined
              }
              resetLabel="Скинути"
              onChange={(nextRange, matchedPreset) => {
                if (
                  matchedPreset &&
                  (matchedPreset === 'today' ||
                    matchedPreset === 'week' ||
                    matchedPreset === 'month')
                ) {
                  onChangeCustomDateRange?.(null);
                  onChangePeriod(matchedPreset);
                  return;
                }
                onChangeCustomDateRange?.(nextRange);
              }}
            />
          </div>

          <div
            role="tablist"
            aria-label="Період аналітики"
            className="glass-card rounded-full p-1 flex items-center gap-0.5 overflow-x-auto no-scrollbar"
          >
            {PERIOD_OPTIONS.map((opt) => {
              const active = !customDateRange && period === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    onChangeCustomDateRange?.(null);
                    onChangePeriod(opt.id);
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] shadow-xs'
                      : 'text-[#4B5263] dark:text-[#B5BDCE] hover:text-[#12141A] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Section Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 pt-1">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-[10px] bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] flex items-center justify-center shrink-0">
            <BarChart2 className="w-4 h-4" strokeWidth={1.7} />
          </span>
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-[18px] font-bold text-[#12141A] dark:text-white">
              {stats.sectionTitle}
            </h2>
            <span className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">{stats.sectionSubtitle}</span>
          </div>
        </div>

        {userProfile.classId === 'owner' ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                'Усі локації',
                'Точка «Центр»',
                'Точка «Таїрова»',
                'Точка «Привоз»',
                'Головний склад',
              ] as const
            ).map((loc) => {
              const active = selectedLocation === loc;
              const short = loc.startsWith('Точка «')
                ? loc.replace('Точка «', '').replace('»', '')
                : loc === 'Головний склад'
                ? 'Склад'
                : loc;
              return (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setSelectedLocation(loc)}
                  className={`h-8 px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                      : 'glass-card text-[#4B5263] dark:text-[#B5BDCE] hover:bg-white/90 dark:hover:bg-white/15'
                  }`}
                >
                  {short}
                </button>
              );
            })}
          </div>
        ) : (
          <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">
            {userProfile.position.includes(stats.activeLocation)
              ? userProfile.position
              : `${userProfile.position} · ${stats.activeLocation}`}
          </span>
        )}
      </div>

      {/* 8 KPI Cards (2 rows of 4) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {stats.kpis.map((kpi, idx) => {
          const Icon = KPI_ICONS[idx % KPI_ICONS.length];
          const isHero = Boolean(kpi.isHero);
          const iconColorClass =
            kpi.tone === 'warning'
              ? 'text-[#D93829]'
              : kpi.tone === 'success'
              ? 'text-[#3F9B5B]'
              : 'text-[#004B9B] dark:text-white';

          const hoveredIdx = hoveredPointByKpi[kpi.id] ?? null;
          const pinnedIdx = pinnedPointByKpi[kpi.id] ?? null;
          const activePointIdx = hoveredIdx ?? pinnedIdx;
          const isPinned = pinnedIdx !== null;
          const activePoint =
            activePointIdx !== null ? kpi.sparklinePoints?.[activePointIdx] ?? null : null;

          return (
            <div
              key={kpi.id}
              className={`${
                isHero ? 'hero-kpi-card' : 'glass-card'
              } rounded-[24px] p-5 flex flex-col justify-between min-h-[160px] min-w-0 overflow-hidden`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 ${
                    isHero
                      ? 'bg-white/60 dark:bg-white/15 text-[#12141A] dark:text-white'
                      : `bg-white/80 dark:bg-white/10 border border-black/5 dark:border-white/10 ${iconColorClass}`
                  }`}
                >
                  <Icon className="w-4 h-4" strokeWidth={1.5} />
                </span>
                <span
                  className={`text-[13px] font-medium truncate ${
                    isHero ? 'text-[#4B5263] dark:text-[#D5DFEE]' : 'text-[#8A91A3] dark:text-[#A8B7CE]'
                  }`}
                >
                  {kpi.label}
                </span>
              </div>

              <div className="flex items-end justify-between gap-2 my-2 min-w-0">
                <div
                  data-testid={`kpi-value-${kpi.id}`}
                  className="text-[clamp(20px,1.55vw,26px)] font-semibold tracking-tight text-[#12141A] dark:text-white tabular-nums leading-tight min-w-0 truncate"
                >
                  {activePoint ? activePoint.formattedValue : kpi.valueText}
                </div>
                {kpi.sparkline && (
                  <Sparkline
                    points={kpi.sparkline}
                    series={kpi.sparklinePoints}
                    strokeColor={isHero ? '#1FA4DC' : '#1FA4DC'}
                    className="w-[82px] 2xl:w-[90px] h-[32px]"
                    ariaLabel={`${kpi.label} — інтерактивний графік`}
                    testId={`kpi-sparkline-${kpi.id}`}
                    activeIndex={hoveredIdx}
                    pinnedIndex={pinnedIdx}
                    onHoverIndexChange={(nextIdx) =>
                      setHoveredPointByKpi((prev) => ({ ...prev, [kpi.id]: nextIdx }))
                    }
                    onTogglePinIndex={(targetIdx) =>
                      setPinnedPointByKpi((prev) => ({
                        ...prev,
                        [kpi.id]: prev[kpi.id] === targetIdx ? null : targetIdx,
                      }))
                    }
                  />
                )}
              </div>

              <div className="space-y-1.5 min-w-0">
                {activePoint ? (
                  isPinned ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPinnedPointByKpi((prev) => ({ ...prev, [kpi.id]: null }))
                      }
                      title="Скинути закріплену точку графіка"
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-0.5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[11.5px] font-semibold tabular-nums whitespace-nowrap max-w-full truncate cursor-pointer"
                    >
                      <span>{activePoint.label} · закріплено</span>
                      <span aria-hidden="true">×</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full bg-[#DFF2FC] text-[#004B9B] dark:bg-[#1FA4DC]/20 dark:text-[#7CD4F8] text-[11.5px] font-semibold tabular-nums whitespace-nowrap max-w-full truncate">
                      Період: {activePoint.label}
                    </span>
                  )
                ) : kpi.deltaText ? (
                  <span
                    className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold tabular-nums whitespace-nowrap max-w-full truncate ${
                      isHero
                        ? 'bg-[#FFF5D6] text-[#7A5400] dark:bg-[#E5A924]/25 dark:text-[#F4C44E]'
                        : 'bg-[#DFF2FC] text-[#004B9B] dark:bg-[#1FA4DC]/20 dark:text-[#7CD4F8]'
                    }`}
                  >
                    {kpi.deltaText}
                  </span>
                ) : (
                  <div className="h-[22px]" />
                )}
                <div
                  className={`text-[12px] truncate ${
                    isHero ? 'text-[#5D6475] dark:text-[#C5D2E6]' : 'text-[#8A91A3] dark:text-[#A8B7CE]'
                  }`}
                >
                  {activePoint ? `Разом: ${kpi.valueText}` : kpi.subText}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Row 3: Class Chart (8 cols) + Class Breakdown Panel (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 glass-card rounded-[24px] p-6 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
              <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">
                {stats.chartTitle}
              </h3>
              <span className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">{stats.periodLabel}</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(stats.chartTargetScreen)}
              aria-label={`Відкрити ${stats.chartTitle}`}
              className="w-8 h-8 rounded-full hover:bg-white/70 dark:hover:bg-white/10 inline-flex items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-baseline gap-6 sm:gap-8 mb-3">
            {stats.chartSummary.map((item, idx) => (
              <div key={item.label}>
                <div
                  className={`${
                    idx === 0 ? 'text-[22px] sm:text-[24px] font-bold' : 'text-[18px] sm:text-[20px] font-semibold'
                  } text-[#12141A] dark:text-white tabular-nums`}
                >
                  {item.valueText}
                </div>
                <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">{item.label}</div>
              </div>
            ))}
          </div>

          <WeeklyBarChart
            bars={stats.chartBars}
            unit={userProfile.classId === 'warehouse_keeper' ? 'litres' : 'currency'}
          />
        </div>

        <div className="lg:col-span-4 glass-card rounded-[24px] p-6 flex flex-col justify-between min-w-0 overflow-hidden">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex flex-wrap items-baseline gap-2 min-w-0">
                <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">
                  {stats.panelTitle}
                </h3>
                <span className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">{stats.panelSubtitle}</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(stats.panelTargetScreen)}
                aria-label={`Відкрити ${stats.panelTitle}`}
                className="w-8 h-8 rounded-full hover:bg-white/70 dark:hover:bg-white/10 inline-flex items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>

            <div className="text-[13.5px] font-semibold text-[#12141A] dark:text-white mb-5 tabular-nums">
              {stats.panelSummaryText}
            </div>

            <div className="space-y-4">
              {stats.breakdown.map((row) => (
                <div key={row.label} className="space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="flex items-center gap-2 font-semibold text-[#12141A] dark:text-white min-w-0">
                      <span
                        style={{ backgroundColor: row.color }}
                        className="w-2 h-2 rounded-full shrink-0"
                      />
                      <span className="truncate">{row.label}</span>
                    </span>
                    <span className="tabular-nums text-[#12141A] dark:text-white font-semibold shrink-0">
                      {row.amountText}
                    </span>
                  </div>
                  <div className="h-[6px] rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                    {row.pct > 0 && (
                      <div
                        style={{ width: `${row.pct}%`, backgroundColor: row.color }}
                        className="h-full rounded-full"
                      />
                    )}
                  </div>
                  {row.subLabel && (
                    <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">{row.subLabel}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Row 4: Owner Class Matrix OR Employee Class Rights Card + Contextual Operational List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {userProfile.classId === 'owner' ? (
          <div className="lg:col-span-6 glass-card rounded-[24px] p-6 min-w-0 overflow-hidden">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">
                  Статистика за класами команди
                </h3>
                <span className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  окремі показники та права кожного класу
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="h-8 px-3 rounded-full bg-white/80 dark:bg-white/10 border border-black/8 dark:border-white/15 text-[12px] font-medium text-[#12141A] dark:text-white inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer shrink-0 hover:bg-white dark:hover:bg-white/15"
              >
                <span>Керувати правами</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-black/5 dark:divide-white/10">
              {allClassSummaries.map((row) => (
                <div
                  key={row.classId}
                  className="py-2.5 flex items-center justify-between gap-3 text-[13px] min-w-0"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      style={{ backgroundColor: row.badgeColor }}
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-[#12141A] dark:text-white truncate">
                        {row.className}
                      </div>
                      <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">
                        {row.headlineLabel} · {row.allowedModulesCount} модулів
                      </div>
                    </div>
                  </div>
                  <div className="font-bold text-[#12141A] dark:text-white tabular-nums shrink-0">
                    {row.headlineMetric}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="lg:col-span-6 glass-card rounded-[24px] p-6 space-y-4 min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white truncate">
                  Мій клас та права доступу
                </h3>
                <p className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">
                  {classDefinition.name} · {classDefinition.accessSummary}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenProfile}
                className="h-8 px-3 rounded-full bg-white/80 dark:bg-white/10 border border-black/8 dark:border-white/15 text-[12px] font-medium text-[#12141A] dark:text-white hover:bg-white dark:hover:bg-white/15 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#3F9B5B]" />
                <span>Мій профіль</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px]">
              <div className="rounded-[16px] bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 p-3.5 space-y-2 min-w-0">
                <div className="flex items-center gap-1.5 font-semibold text-[#2C7B45] dark:text-[#6EE091]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Дозволено класу</span>
                </div>
                <ul className="space-y-1.5 text-[#2B303C] dark:text-[#D1D6E3]">
                  {classDefinition.permissions.map((perm) => (
                    <li key={perm} className="flex items-start gap-1.5">
                      <Check className="w-3.5 h-3.5 text-[#3F9B5B] shrink-0 mt-0.5" />
                      <span>{perm}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-[16px] bg-white/65 dark:bg-white/5 border border-black/5 dark:border-white/10 p-3.5 space-y-2 min-w-0">
                <div className="flex items-center gap-1.5 font-semibold text-[#8A91A3] dark:text-[#A8B7CE]">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Обмежений доступ</span>
                </div>
                <ul className="space-y-1.5 text-[#5D6475] dark:text-[#B5C4DA]">
                  {classDefinition.restrictedAreas.map((area) => (
                    <li key={area} className="flex items-start gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#8A91A3] dark:bg-[#A8B7CE] shrink-0 mt-1.5" />
                      <span>{area}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* Right bottom panel: Low stock / warehouse or class operational postpayment */}
        {userProfile.classId === 'accountant' ? (
          <div className="lg:col-span-6 glass-card rounded-[24px] p-6 min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">
                  Оплата при отриманні
                </h3>
                <span className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  замовлення із самовивозом або кур’єрською післяплатою
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="px-4 h-9 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-medium inline-flex items-center justify-center hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
              >
                Відкрити Фінанси
              </button>
            </div>
            <div className="divide-y divide-black/5 dark:divide-white/10">
              {debtOrders.length === 0 ? (
                <div className="py-6 text-center text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  Замовлень із післяплатою немає
                </div>
              ) : (
                debtOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="py-3 flex items-center justify-between gap-3 text-[13px] min-w-0"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#12141A] dark:text-white truncate">
                        {ord.number} · {ord.clientName}
                      </div>
                      <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">Дата: {ord.date}</div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FFE9A8] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A] text-[12px] font-semibold tabular-nums shrink-0">
                      {formatCurrencyUk(ord.debtAmount, 2)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <div className="lg:col-span-6 glass-card rounded-[24px] p-6 min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">
                  {isOutletScoped
                    ? `Залишки на точці (${activeRetailOutlet.replace('Точка «', '').replace('»', '')})`
                    : 'Закінчується на складі'}
                </h3>
                <span className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  {isOutletScoped
                    ? `позиції з найменшим залишком саме на ${activeRetailOutlet}`
                    : 'позиції нижче мінімуму на точках та складі'}
                </span>
              </div>
              {canWarehouse ? (
                <button
                  type="button"
                  onClick={() => onCreateShipmentFromLowStock(activeRetailOutlet)}
                  className="px-4 h-9 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-medium inline-flex items-center justify-center hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                >
                  Створити відвантаження
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('tasks')}
                  className="px-4 h-9 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Задачі локації ({openTasksList.length})</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="divide-y divide-black/5 dark:divide-white/10">
              {lowStockProducts.length === 0 ? (
                <div className="py-6 text-center text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  Позицій із критичним залишком немає
                </div>
              ) : (
                lowStockProducts.map((item) => {
                  const outletQty = getProductStockForOutlet(item, activeRetailOutlet);
                  const outletShort = activeRetailOutlet.replace('Точка «', '').replace('»', '');
                  return (
                    <div
                      key={item.id}
                      className="h-[48px] flex items-center justify-between gap-3 text-[13.5px]"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[#12141A] dark:text-white truncate">
                          {item.name}
                        </div>
                        <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">{item.zone}</div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 tabular-nums">
                        <span className="text-[#8A91A3] dark:text-[#A8B7CE] text-[12px]">
                          Склад: {formatQtyUk(item.stockWarehouse, item.unit)}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#FFE9A8] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A] text-[11.5px] font-semibold">
                          {outletShort}: {formatQtyUk(outletQty, item.unit)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Owner: Location-specific Stats & Tasks Overview + Sold by Category */}
      {userProfile.classId === 'owner' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 glass-card rounded-[24px] p-6 min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">
                  Статистика та задачі по локаціях
                </h3>
                <span className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  натисніть на локацію, щоб переглянути її показники вище
                </span>
              </div>
              {selectedLocation !== 'Усі локації' && (
                <button
                  type="button"
                  onClick={() => setSelectedLocation('Усі локації')}
                  className="h-8 px-3 rounded-full bg-white/80 dark:bg-white/10 border border-black/8 dark:border-white/15 text-[#12141A] dark:text-white hover:bg-white dark:hover:bg-white/15 text-[12px] font-medium cursor-pointer"
                >
                  Скинути до всієї мережі
                </button>
              )}
            </div>

            <div className="divide-y divide-black/5 dark:divide-white/10">
              {locationComparisons.map((locRow) => {
                const isSelected = selectedLocation === locRow.location;
                return (
                  <button
                    key={locRow.location}
                    type="button"
                    onClick={() =>
                      setSelectedLocation(isSelected ? 'Усі локації' : locRow.location)
                    }
                    className={`w-full py-2.5 px-2.5 rounded-[14px] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#DFF2FC]/80 dark:bg-[#1FA4DC]/20'
                        : 'hover:bg-white/60 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        style={{ backgroundColor: locRow.badgeColor }}
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#12141A] dark:text-white truncate">
                          {locRow.label}
                        </div>
                        <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">
                          {locRow.responsibleName} · {locRow.secondaryText}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="px-2 py-0.5 rounded-full bg-white/80 dark:bg-white/10 text-[11px] font-medium text-[#5D6475] dark:text-[#D1D6E3] tabular-nums">
                        {locRow.openTasksCount} задач
                      </span>
                      <span className="font-bold text-[13.5px] text-[#12141A] dark:text-white tabular-nums">
                        {locRow.headlineMetric}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 glass-card rounded-[24px] p-6 min-w-0 overflow-hidden flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">
                  Продано за категоріями
                </h3>
                <span className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE]">розливне, пляшкове, снеки</span>
              </div>

              <div className="space-y-4">
                {categoriesSold.map((cat, idx) => (
                  <div key={cat.name} className="space-y-1.5 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="flex items-center gap-2 font-medium text-[#12141A] dark:text-white min-w-0">
                        <span className="w-5 h-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[11px] font-semibold leading-none inline-flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="truncate">{cat.name}</span>
                      </span>
                      <span className="tabular-nums font-semibold text-[#12141A] dark:text-white shrink-0">
                        {cat.pct}%
                      </span>
                    </div>
                    <div className="h-[6px] rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                      {cat.pct > 0 && (
                        <div
                          style={{ width: `${cat.pct}%`, backgroundColor: cat.color }}
                          className="h-full rounded-full"
                        />
                      )}
                    </div>
                    <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                      {formatCurrencyUk(cat.amount)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Personal Current-Month Salary & 6-Month History Chart (visible to every employee) */}
      <PersonalSalaryCard
        employee={userProfile}
        currentMonthIso={currentMonthIso}
        plans={monthlyPlans}
        shiftRecords={shiftRecords}
        zReports={zReports}
        posReceipts={posReceipts}
        outletActualsByMonthOverride={outletActualsByMonthOverride}
        canOpenStaffModule={canAccessScreen(userProfile.classId, 'staff', allClasses)}
        onOpenStaffModule={() => onNavigate('staff')}
      />
    </div>
  );
};
