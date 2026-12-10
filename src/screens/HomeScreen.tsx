import React from 'react';
import {
  Calendar,
  BarChart2,
  CreditCard,
  FileText,
  Receipt,
  Check,
  AlertTriangle,
  Users,
  Target,
  ArrowUpRight,
} from 'lucide-react';
import type { DashboardPeriod, NavScreenId, Order, Product } from '../types/crm';
import { getDashboardMetricsForPeriod } from '../utils/businessLogic';
import { formatCurrencyUk, formatQtyUk } from '../utils/formatters';
import { Sparkline, WeeklyBarChart } from '../components/Charts';
import { MobileHeaderButton } from '../components/Sidebar';

interface HomeScreenProps {
  period: DashboardPeriod;
  onChangePeriod: (p: DashboardPeriod) => void;
  orders: Order[];
  products: Product[];
  onNavigate: (screen: NavScreenId) => void;
  onCreateShipmentFromLowStock: () => void;
  onOpenMobileMenu: () => void;
  userName?: string;
}

const PERIOD_OPTIONS: { id: DashboardPeriod; label: string }[] = [
  { id: 'today', label: 'Сьогодні' },
  { id: 'week', label: 'Тиждень' },
  { id: 'month', label: 'Місяць' },
  { id: 'quarter', label: 'Квартал' },
  { id: 'year', label: 'Рік' },
];

export const HomeScreen: React.FC<HomeScreenProps> = ({
  period,
  onChangePeriod,
  products,
  onNavigate,
  onCreateShipmentFromLowStock,
  onOpenMobileMenu,
  userName = 'Даніїл',
}) => {
  const m = getDashboardMetricsForPeriod(period);

  const lowStockProducts = products.filter(
    (p) => p.stockCenter <= p.minStock || p.stockWarehouse <= p.minStock || p.stockTairova <= 1
  ).slice(0, 5);

  const categoriesSold = [
    { name: 'Пиво розливне (кеги 30 л)', amount: 1122594, pct: 62, color: '#8F94E8' },
    { name: 'Пиво пляшкове (ящики по 12)', amount: 452658, pct: 25, color: '#12141A' },
    { name: 'Пивні снеки (риба, м’ясо, чипси)', amount: 235383, pct: 13, color: '#E0642B' },
  ];

  return (
    <div className="space-y-5 pb-16">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <MobileHeaderButton onOpen={onOpenMobileMenu} />
            <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-[1.1]">
              <span className="text-[#12141A] dark:text-white">Доброго дня, </span>
              <span className="text-[#8A91A3]">{userName}</span>
            </h1>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full glass-card text-[12px] text-[#5D6475] dark:text-[#B5BDCE]">
            <Calendar className="w-3.5 h-3.5 text-[#8A91A3]" strokeWidth={1.6} />
            <span>{m.periodLabel}</span>
          </div>
        </div>

        {/* Top-right controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="glass-card rounded-full px-3.5 py-1.5 flex items-center gap-2.5">
            <Calendar className="w-4 h-4 text-[#12141A] dark:text-white" strokeWidth={1.6} />
            <div className="flex flex-col leading-tight">
              <span className="text-[10px] text-[#8A91A3]">Сьогодні</span>
              <span className="text-[12.5px] font-semibold text-[#12141A] dark:text-white tabular-nums">
                вт, 08.12 · 15:56
              </span>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Період аналітики"
            className="glass-card rounded-full p-1 flex items-center gap-0.5 overflow-x-auto no-scrollbar"
          >
            {PERIOD_OPTIONS.map((opt) => {
              const active = period === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onChangePeriod(opt.id)}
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
      <div className="flex items-center gap-2.5 pt-1">
        <span className="w-8 h-8 rounded-[10px] bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] flex items-center justify-center shrink-0">
          <BarChart2 className="w-4 h-4" strokeWidth={1.7} />
        </span>
        <div className="flex items-baseline gap-2">
          <h2 className="text-[18px] font-bold text-[#12141A] dark:text-white">Бізнес</h2>
          <span className="text-[13px] text-[#8A91A3]">замовлення, гроші, клієнти</span>
        </div>
      </div>

      {/* Row 1: 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Виручка (Hero Gradient) */}
        <div className="hero-kpi-card rounded-[24px] p-5 flex flex-col justify-between min-h-[164px] min-w-0 overflow-hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-[10px] bg-white/60 dark:bg-white/15 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
              <BarChart2 className="w-4 h-4" strokeWidth={1.6} />
            </span>
            <span className="text-[13px] font-medium text-[#4B5263] dark:text-[#D1D6E3] truncate">
              Виручка
            </span>
          </div>

          <div className="flex items-end justify-between gap-2 my-2 min-w-0">
            <div className="text-[clamp(20px,1.55vw,25px)] font-semibold tracking-tight text-[#12141A] dark:text-white tabular-nums leading-none whitespace-nowrap min-w-0 truncate">
              {formatCurrencyUk(m.revenue)}
            </div>
            <Sparkline
              points={[28, 34, 31, 42, 39, 55, 48]}
              className="w-[56px] 2xl:w-[68px] h-[26px]"
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full bg-[#DADCF7] text-[#3B408C] text-[11.5px] font-semibold tabular-nums whitespace-nowrap max-w-full truncate">
              {m.revenueDelta}
            </span>
            <div className="text-[12px] text-[#5D6475] dark:text-[#B5BDCE] truncate">
              {m.ordersCount} замовлень{' '}
              {period === 'quarter'
                ? 'цього кварталу'
                : period === 'month'
                ? 'цього місяця'
                : 'цього періоду'}
            </div>
          </div>
        </div>

        {/* Card 2: Чистий прибуток */}
        <div className="glass-card rounded-[24px] p-5 flex flex-col justify-between min-h-[164px] min-w-0 overflow-hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-[10px] bg-white/80 dark:bg-white/10 border border-black/5 dark:border-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
              <CreditCard className="w-4 h-4" strokeWidth={1.5} />
            </span>
            <span className="text-[13px] font-medium text-[#8A91A3] truncate">Чистий прибуток</span>
          </div>

          <div className="text-[clamp(22px,1.85vw,30px)] font-semibold tracking-tight text-[#12141A] dark:text-white tabular-nums leading-none whitespace-nowrap my-2 min-w-0 truncate">
            {formatCurrencyUk(m.netProfit)}
          </div>

          <div className="space-y-1.5 min-w-0">
            <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full bg-[#DADCF7] text-[#3B408C] text-[11.5px] font-semibold tabular-nums whitespace-nowrap">
              {m.profitDelta}
            </span>
            <div className="text-[12px] text-[#8A91A3] truncate">{m.marginText}</div>
          </div>
        </div>

        {/* Card 3: Замовлень */}
        <div className="glass-card rounded-[24px] p-5 flex flex-col justify-between min-h-[164px] min-w-0 overflow-hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-[10px] bg-white/80 dark:bg-white/10 border border-black/5 dark:border-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
              <FileText className="w-4 h-4" strokeWidth={1.5} />
            </span>
            <span className="text-[13px] font-medium text-[#8A91A3] truncate">Замовлень</span>
          </div>

          <div className="flex items-end justify-between gap-2 my-2 min-w-0">
            <div className="text-[30px] xl:text-[34px] font-semibold tracking-tight text-[#12141A] dark:text-white tabular-nums leading-none">
              {m.ordersCount}
            </div>
            <Sparkline points={[12, 19, 15, 22, 27, 25, 21]} strokeColor="#8F94E8" />
          </div>

          <div className="space-y-1.5 min-w-0">
            <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full bg-[#DADCF7] text-[#3B408C] text-[11.5px] font-semibold tabular-nums whitespace-nowrap">
              {m.ordersDelta}
            </span>
            <div className="text-[12px] text-[#8A91A3] truncate">мин. період: {m.ordersPrevCount}</div>
          </div>
        </div>

        {/* Card 4: Середній чек */}
        <div className="glass-card rounded-[24px] p-5 flex flex-col justify-between min-h-[164px] min-w-0 overflow-hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-[10px] bg-white/80 dark:bg-white/10 border border-black/5 dark:border-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
              <Receipt className="w-4 h-4" strokeWidth={1.5} />
            </span>
            <span className="text-[13px] font-medium text-[#8A91A3] truncate">Середній чек</span>
          </div>

          <div className="text-[clamp(22px,1.85vw,30px)] font-semibold tracking-tight text-[#12141A] dark:text-white tabular-nums leading-none whitespace-nowrap my-2 min-w-0 truncate">
            {formatCurrencyUk(m.avgCheck)}
          </div>

          <div className="space-y-1.5 min-w-0">
            <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full bg-[#DADCF7] text-[#3B408C] text-[11.5px] font-semibold tabular-nums whitespace-nowrap">
              {m.avgCheckDelta}
            </span>
            <div className="text-[12px] text-[#8A91A3] tabular-nums truncate">
              мин. період: {formatCurrencyUk(m.avgCheckPrev)}
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 5: Отримано оплат */}
        <div className="glass-card rounded-[24px] p-5 flex flex-col justify-between min-h-[158px] min-w-0 overflow-hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-[10px] bg-white/80 dark:bg-white/10 border border-black/5 dark:border-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
              <Check className="w-4 h-4" strokeWidth={1.6} />
            </span>
            <span className="text-[13px] font-medium text-[#8A91A3] truncate">Отримано оплат</span>
          </div>

          <div className="text-[clamp(22px,1.85vw,30px)] font-semibold tracking-tight text-[#12141A] dark:text-white tabular-nums leading-none whitespace-nowrap my-2 min-w-0 truncate">
            {formatCurrencyUk(m.paymentsReceived)}
          </div>

          <div className="space-y-1.5 min-w-0">
            <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full bg-[#DADCF7] text-[#3B408C] text-[11.5px] font-semibold tabular-nums whitespace-nowrap">
              {m.paymentsDelta}
            </span>
            <div className="text-[12px] text-[#8A91A3] truncate">гроші, що надійшли цього періоду</div>
          </div>
        </div>

        {/* Card 6: Дебіторка */}
        <div className="glass-card rounded-[24px] p-5 flex flex-col justify-between min-h-[158px] min-w-0 overflow-hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-[10px] bg-white/80 dark:bg-white/10 border border-black/5 dark:border-white/10 flex items-center justify-center shrink-0 text-[#E0642B]">
              <AlertTriangle className="w-4 h-4" strokeWidth={1.6} />
            </span>
            <span className="text-[13px] font-medium text-[#8A91A3] truncate">Дебіторка</span>
          </div>

          <div className="text-[clamp(22px,1.85vw,30px)] font-semibold tracking-tight text-[#12141A] dark:text-white tabular-nums leading-none whitespace-nowrap my-2 min-w-0 truncate">
            {formatCurrencyUk(m.receivables)}
          </div>

          <div className="text-[12px] text-[#8A91A3] pt-4 truncate">
            {m.debtOrdersCount} замовлень періоду з боргом
          </div>
        </div>

        {/* Card 7: Клієнти */}
        <div className="glass-card rounded-[24px] p-5 flex flex-col justify-between min-h-[158px] min-w-0 overflow-hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-[10px] bg-white/80 dark:bg-white/10 border border-black/5 dark:border-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
              <Users className="w-4 h-4" strokeWidth={1.5} />
            </span>
            <span className="text-[13px] font-medium text-[#8A91A3] truncate">Клієнти</span>
          </div>

          <div className="space-y-2.5 my-2">
            <div className="flex items-baseline gap-1.5 text-[#12141A] dark:text-white tabular-nums">
              <span className="text-[30px] font-semibold leading-none">{m.newClients}</span>
              <span className="text-[12px] text-[#8A91A3] font-medium">нових</span>
              <span className="text-[24px] text-[#8A91A3] font-light">/</span>
              <span className="text-[30px] font-semibold leading-none">{m.returningClients}</span>
              <span className="text-[12px] text-[#8A91A3] font-medium">повт.</span>
            </div>

            {/* Two-color split bar */}
            <div className="h-[6px] w-full rounded-full bg-black/5 dark:bg-white/10 overflow-hidden flex">
              <div
                style={{
                  width: `${Math.round(
                    (m.newClients / Math.max(1, m.newClients + m.returningClients)) * 100
                  )}%`,
                }}
                className="h-full bg-[#8F94E8] rounded-l-full"
              />
              <div className="h-full flex-1 bg-[#12141A] dark:bg-white rounded-r-full" />
            </div>
          </div>

          <div className="space-y-1">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#DADCF7] text-[#3B408C] text-[11.5px] font-semibold tabular-nums">
              {m.clientsDelta}
            </span>
            <div className="text-[12px] text-[#8A91A3]">
              усього {m.totalActiveClients} клієнтів із замовленнями
            </div>
          </div>
        </div>

        {/* Card 8: Ліди → замовлення */}
        <div className="glass-card rounded-[24px] p-5 flex flex-col justify-between min-h-[158px] min-w-0 overflow-hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-[10px] bg-white/80 dark:bg-white/10 border border-black/5 dark:border-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
              <Target className="w-4 h-4" strokeWidth={1.5} />
            </span>
            <span className="text-[13px] font-medium text-[#8A91A3] truncate">Ліди → замовлення</span>
          </div>

          <div className="text-[32px] font-semibold tracking-tight text-[#12141A] dark:text-white tabular-nums leading-none my-2">
            {m.leadConversionPct}%
          </div>

          <div className="space-y-1 min-w-0">
            <div className="text-[12.5px] font-semibold text-[#12141A] dark:text-white truncate">
              {m.leadsToOrdersText}
            </div>
            <div className="text-[12px] text-[#8A91A3] truncate">{m.leadsInWorkText}</div>
          </div>
        </div>
      </div>

      {/* Row 3: Виручка по тижнях (8 cols) + Воронка (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Weekly Revenue */}
        <div className="lg:col-span-8 glass-card rounded-[24px] p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-baseline gap-2.5">
              <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">
                Виручка по тижнях
              </h3>
              <span className="text-[13px] text-[#8A91A3]">01.10 – 08.12</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              aria-label="Перейти до фінансової аналітики"
              className="w-8 h-8 rounded-full hover:bg-white/70 dark:hover:bg-white/10 flex items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white transition-colors cursor-pointer"
            >
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-baseline gap-8 mb-3">
            <div>
              <div className="text-[24px] font-bold text-[#12141A] dark:text-white tabular-nums">
                {formatCurrencyUk(m.revenue)}
              </div>
              <div className="text-[12px] text-[#8A91A3]">за період</div>
            </div>
            <div>
              <div className="text-[20px] font-semibold text-[#12141A] dark:text-white tabular-nums">
                {formatCurrencyUk(m.avgWeeklyRevenue)}
              </div>
              <div className="text-[12px] text-[#8A91A3]">у середньому за тиждень</div>
            </div>
            <div>
              <div className="text-[20px] font-semibold text-[#12141A] dark:text-white tabular-nums">
                {formatCurrencyUk(m.bestWeekAmount)}
              </div>
              <div className="text-[12px] text-[#8A91A3]">{m.bestWeekLabel}</div>
            </div>
          </div>

          <WeeklyBarChart bars={m.weeklyBars} />
        </div>

        {/* Воронка */}
        <div className="lg:col-span-4 glass-card rounded-[24px] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-baseline gap-2">
                <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">Воронка</h3>
                <span className="text-[13px] text-[#8A91A3]">відкриті зараз</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('orders')}
                aria-label="Відкрити замовлення"
                className="w-8 h-8 rounded-full hover:bg-white/70 dark:hover:bg-white/10 flex items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white transition-colors cursor-pointer"
              >
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>

            <div className="text-[14px] text-[#12141A] dark:text-white mb-5 tabular-nums">
              <span className="font-bold">11</span> замовлень на{' '}
              <span className="font-bold">476 490 грн</span>
            </div>

            <div className="space-y-4">
              {/* Row 1: Нові */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[13.5px]">
                  <span className="flex items-center gap-2 font-semibold text-[#12141A] dark:text-white">
                    <span className="w-2 h-2 rounded-full bg-[#8F94E8]" />
                    Нові
                  </span>
                  <span className="tabular-nums text-[#12141A] dark:text-white font-semibold">
                    <span className="text-[#8A91A3] font-normal mr-2">1</span>36 743 грн
                  </span>
                </div>
                <div className="h-[6px] rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                  <div className="h-full w-[12%] rounded-full bg-[#8F94E8]" />
                </div>
                <div className="text-[11.5px] text-[#E0642B] tabular-nums">
                  дебіторка 36 743 грн
                </div>
              </div>

              {/* Row 2: Рахунок / оплата */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[13.5px]">
                  <span className="flex items-center gap-2 font-semibold text-[#12141A] dark:text-white">
                    <span className="w-2 h-2 rounded-full bg-[#E0642B]" />
                    Рахунок / оплата
                  </span>
                  <span className="tabular-nums text-[#12141A] dark:text-white font-semibold">
                    <span className="text-[#8A91A3] font-normal mr-2">0</span>0 грн
                  </span>
                </div>
                <div className="h-[6px] rounded-full bg-black/5 dark:bg-white/10 overflow-hidden" />
              </div>

              {/* Row 3: У роботі */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[13.5px]">
                  <span className="flex items-center gap-2 font-semibold text-[#12141A] dark:text-white">
                    <span className="w-2 h-2 rounded-full bg-[#12141A] dark:bg-white" />
                    У роботі
                  </span>
                  <span className="tabular-nums text-[#12141A] dark:text-white font-semibold">
                    <span className="text-[#8A91A3] font-normal mr-2">5</span>279 098 грн
                  </span>
                </div>
                <div className="h-[6px] rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                  <div className="h-full w-[62%] rounded-full bg-[#12141A] dark:bg-white" />
                </div>
                <div className="text-[11.5px] text-[#E0642B] tabular-nums">
                  дебіторка 134 392 грн
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Below the fold: Продано за категоріями + Закінчується на складі */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 glass-card rounded-[24px] p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">
              Продано за категоріями
            </h3>
            <span className="text-[12.5px] text-[#8A91A3]">розливне, пляшкове, снеки</span>
          </div>

          <div className="space-y-4">
            {categoriesSold.map((cat, idx) => (
              <div key={cat.name} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[13.5px]">
                  <span className="flex items-center gap-2.5 font-medium text-[#12141A] dark:text-white min-w-0">
                    <span className="w-5 h-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[11px] font-semibold leading-none flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="truncate">{cat.name}</span>
                  </span>
                  <span className="tabular-nums font-semibold text-[#12141A] dark:text-white shrink-0">
                    {formatCurrencyUk(cat.amount)}{' '}
                    <span className="text-[#8A91A3] font-normal ml-1">{cat.pct}%</span>
                  </span>
                </div>
                <div className="h-[6px] rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                  <div
                    style={{ width: `${cat.pct}%`, backgroundColor: cat.color }}
                    className="h-full rounded-full"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 glass-card rounded-[24px] p-6 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">
                Закінчується на складі
              </h3>
              <span className="text-[12.5px] text-[#8A91A3]">
                позиції нижче мінімуму на точках та складі
              </span>
            </div>
            <button
              type="button"
              onClick={onCreateShipmentFromLowStock}
              className="px-4 h-9 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-medium inline-flex items-center justify-center hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
            >
              Створити відвантаження
            </button>
          </div>

          <div className="divide-y divide-black/5 dark:divide-white/10">
            {lowStockProducts.map((item) => (
              <div
                key={item.id}
                className="h-[48px] flex items-center justify-between gap-3 text-[13.5px]"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[#12141A] dark:text-white truncate">
                    {item.name}
                  </div>
                  <div className="text-[11.5px] text-[#8A91A3]">{item.zone}</div>
                </div>
                <div className="flex items-center gap-3 shrink-0 tabular-nums">
                  <span className="text-[#8A91A3] text-[12px]">
                    Склад: {formatQtyUk(item.stockWarehouse, item.unit)}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FFE9A8] text-[#7A5400] text-[11.5px] font-semibold">
                    Центр: {formatQtyUk(item.stockCenter, item.unit)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
