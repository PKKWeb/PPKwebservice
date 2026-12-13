import React, { useState } from 'react';
import {
  BarChart2,
  CreditCard,
  Percent,
  Wallet,
  FileText,
  Receipt,
  Calendar,
  ArrowUpRight,
  AlertTriangle,
  Download,
  Check,
  Filter,
  Send,
} from 'lucide-react';
import type { FinanceOperation } from '../types/crm';
import { formatCurrencyUk } from '../utils/formatters';
import { FinanceDailyChart } from '../components/Charts';
import { MobileHeaderButton } from '../components/Sidebar';

interface FinanceScreenProps {
  operations: FinanceOperation[];
  onExport1C: () => void;
  onOpenMobileMenu: () => void;
}

const DAILY_SERIES = [
  { day: '1', revenue: 18000, profit: 6000, prevMonth: 12000 },
  { day: '2', revenue: 14000, profit: 4500, prevMonth: 45000 },
  { day: '3', revenue: 42000, profit: 15000, prevMonth: 108000 },
  { day: '4', revenue: 128000, profit: 34000, prevMonth: 12000 },
  { day: '5', revenue: 15000, profit: 3200, prevMonth: 8000 },
  { day: '6', revenue: 132000, profit: 32000, prevMonth: 16000 },
  { day: '7', revenue: 112000, profit: 52000, prevMonth: 10000 },
  { day: '8', revenue: 58000, profit: 31000, prevMonth: 22000 },
];

export const FinanceScreen: React.FC<FinanceScreenProps> = ({
  operations,
  onExport1C,
  onOpenMobileMenu,
}) => {
  const [subView, setSubView] = useState<'analytics' | 'journal'>('analytics');
  const [periodTab, setPeriodTab] = useState('Місяць');
  const [dateFrom, setDateFrom] = useState('01.12.2026');
  const [dateTo, setDateTo] = useState('08.12.2026');
  const [opTypeFilter, setOpTypeFilter] = useState<'Усі' | 'Дохід' | 'Витрата'>('Усі');
  const [exportFormat, setExportFormat] = useState('CSV (UTF-8)');
  const [exportPeriod, setExportPeriod] = useState('01.12 – 09.12.2026');

  const filteredOps = operations.filter((op) =>
    opTypeFilter === 'Усі' ? true : op.type === opTypeFilter
  );

  const handleDownloadOps1C = () => {
    const header = 'Дата;Документ;Покупець / Постачальник;Тип;Спосіб;Сума;В_1С';
    const lines = filteredOps.map(
      (o) =>
        `${o.date};${o.document};"${o.counterparty}";${o.type};${o.method};${o.amount
          .toFixed(2)
          .replace('.', ',')};${o.exported1C ? 'Так' : 'Ні'}`
    );
    const blob = new Blob(['\uFEFF' + [header, ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pinta-journal-1c.csv';
    a.click();
    URL.revokeObjectURL(url);
    onExport1C();
  };

  return (
    <div className="space-y-4 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-3">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none text-[#12141A] dark:text-white">
            {subView === 'analytics' ? 'Фінанси' : 'Журнал операцій'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="glass-card rounded-full p-1 flex items-center">
            <button
              type="button"
              onClick={() => setSubView('analytics')}
              className={`px-3.5 h-8 rounded-full text-[13px] font-medium inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer ${
                subView === 'analytics'
                  ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                  : 'text-[#5D6475] dark:text-[#B5BDCE]'
              }`}
            >
              Аналітика
            </button>
            <button
              type="button"
              onClick={() => setSubView('journal')}
              className={`px-3.5 h-8 rounded-full text-[13px] font-medium inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer ${
                subView === 'journal'
                  ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                  : 'text-[#5D6475] dark:text-[#B5BDCE]'
              }`}
            >
              Журнал операцій
            </button>
          </div>

          {subView === 'analytics' ? (
            <div className="px-4 py-2 rounded-[16px] bg-[#FDE8E6] dark:bg-[#3A1B1E] border border-[#D93829]/25 dark:border-[#D93829]/45 text-[#12141A] dark:text-white flex items-center gap-2.5 shrink-0">
              <span className="w-7 h-7 rounded-[8px] bg-white/75 dark:bg-[#D93829]/25 flex items-center justify-center shrink-0 text-[#D93829] dark:text-[#FF8C82]">
                <Wallet className="w-4 h-4" />
              </span>
              <div className="leading-tight">
                <div className="text-[11px] text-[#6C788C] dark:text-[#E5B8B5]">Післяплата зараз</div>
                <div className="text-[13.5px] font-bold tabular-nums whitespace-nowrap">3 970,00 грн</div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setOpTypeFilter(
                    opTypeFilter === 'Усі'
                      ? 'Дохід'
                      : opTypeFilter === 'Дохід'
                      ? 'Витрата'
                      : 'Усі'
                  )
                }
                className="glass-card h-10 px-4 rounded-full text-[13px] font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Filter className="w-3.5 h-3.5 shrink-0" />
                Фільтри: {opTypeFilter}
              </button>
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

      {subView === 'analytics' ? (
        <>
          {/* Period Bar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="glass-card rounded-full p-1 flex items-center overflow-x-auto no-scrollbar">
              {['Сьогодні', 'Вчора', 'Тиждень', 'Місяць', 'Квартал', '3 місяці', 'Рік'].map(
                (p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriodTab(p)}
                    className={`px-3 h-8 rounded-full text-[12.5px] font-medium whitespace-nowrap cursor-pointer ${
                      periodTab === p
                        ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                        : 'text-[#5D6475] dark:text-[#B5BDCE]'
                    }`}
                  >
                    {p}
                  </button>
                )
              )}
            </div>

            <div className="glass-card rounded-full h-10 px-3.5 flex items-center gap-2 text-[12.5px]">
              <Calendar className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE]" />
              <span className="text-[#8A91A3] dark:text-[#A8B7CE]">Свої дати від</span>
              <input
                type="text"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-[78px] bg-transparent font-medium text-[#12141A] dark:text-white tabular-nums focus:outline-none"
              />
              <span className="text-[#8A91A3] dark:text-[#A8B7CE]">до</span>
              <input
                type="text"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-[78px] bg-transparent font-medium text-[#12141A] dark:text-white tabular-nums focus:outline-none"
              />
            </div>

            <button
              type="button"
              className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-medium cursor-pointer"
            >
              Показати
            </button>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full glass-card text-[12px] text-[#5D6475] dark:text-[#C5D2E6]">
            <Calendar className="w-3.5 h-3.5" />
            Цей місяць: 01.12 – 08.12 · порівнюємо з 01.11 – 08.11 (8 днів)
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
              <div className="text-[clamp(18px,1.35vw,21px)] font-bold tabular-nums text-[#12141A] dark:text-white whitespace-nowrap truncate">
                456 617 грн
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] font-semibold whitespace-nowrap shrink-0">
                  ↑ 89%
                </span>
                <span className="text-[#5D6475] dark:text-[#C5D2E6] whitespace-nowrap">раніше 241 654</span>
              </div>
              <div className="text-[11px] text-[#6C788C] dark:text-[#B8C5D9] truncate">12 замовлень</div>
            </div>

            <div className="profit-kpi-card rounded-[20px] p-4 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 text-[12.5px] text-[#2F6A42] dark:text-[#86EFAC] min-w-0">
                <span className="w-6 h-6 rounded-[8px] bg-white/60 dark:bg-white/15 flex items-center justify-center shrink-0">
                  <CreditCard className="w-3.5 h-3.5" />
                </span>
                <span className="truncate">Прибуток</span>
              </div>
              <div className="text-[clamp(18px,1.35vw,21px)] font-bold tabular-nums text-[#12141A] dark:text-white whitespace-nowrap truncate">
                150 318 грн
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] font-semibold whitespace-nowrap shrink-0">
                  ↑ 96%
                </span>
                <span className="text-[#5D6475] dark:text-[#C5D2E6] whitespace-nowrap">раніше 76 812</span>
              </div>
              <div className="text-[11px] text-[#5D6475] dark:text-[#B8C5D9] truncate">після всіх витрат</div>
            </div>

            <div className="glass-card rounded-[20px] p-4 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE] min-w-0">
                <span className="w-6 h-6 rounded-[8px] bg-white/75 dark:bg-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
                  <Percent className="w-3.5 h-3.5" />
                </span>
                <span className="truncate">Маржа</span>
              </div>
              <div className="text-[clamp(18px,1.35vw,21px)] font-bold tabular-nums text-[#12141A] dark:text-white whitespace-nowrap truncate">
                32,9%
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] font-semibold whitespace-nowrap shrink-0">
                  ↑ 1,1 п.п.
                </span>
                <span className="text-[#8A91A3] dark:text-[#A8B7CE] whitespace-nowrap">раніше 31,8%</span>
              </div>
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">зі 100 грн лишається 33 грн</div>
            </div>

            <div className="glass-card rounded-[20px] p-4 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE] min-w-0">
                <span className="w-6 h-6 rounded-[8px] bg-white/75 dark:bg-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
                  <Wallet className="w-3.5 h-3.5" />
                </span>
                <span className="truncate">Усі витрати</span>
              </div>
              <div className="text-[clamp(18px,1.35vw,21px)] font-bold tabular-nums text-[#12141A] dark:text-white whitespace-nowrap truncate">
                306 299 грн
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] font-semibold whitespace-nowrap shrink-0">
                  ↑ 12%
                </span>
                <span className="text-[#8A91A3] dark:text-[#A8B7CE] whitespace-nowrap">раніше 164 841</span>
              </div>
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">собівартість + витрати</div>
            </div>

            <div className="glass-card rounded-[20px] p-4 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE] min-w-0">
                <span className="w-6 h-6 rounded-[8px] bg-white/75 dark:bg-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
                  <FileText className="w-3.5 h-3.5" />
                </span>
                <span className="truncate">Замовлень</span>
              </div>
              <div className="text-[clamp(18px,1.35vw,21px)] font-bold tabular-nums text-[#12141A] dark:text-white whitespace-nowrap truncate">
                12
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] font-semibold whitespace-nowrap shrink-0">
                  ↑ 50%
                </span>
                <span className="text-[#8A91A3] dark:text-[#A8B7CE] whitespace-nowrap">раніше 8</span>
              </div>
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">без скасованих і браку</div>
            </div>

            <div className="glass-card rounded-[20px] p-4 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE] min-w-0">
                <span className="w-6 h-6 rounded-[8px] bg-white/75 dark:bg-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
                  <Receipt className="w-3.5 h-3.5" />
                </span>
                <span className="truncate">Середній чек</span>
              </div>
              <div className="text-[clamp(18px,1.35vw,21px)] font-bold tabular-nums text-[#12141A] dark:text-white whitespace-nowrap truncate">
                38 051 грн
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] font-semibold whitespace-nowrap shrink-0">
                  ↑ 26%
                </span>
                <span className="text-[#8A91A3] dark:text-[#A8B7CE] whitespace-nowrap">раніше 30 207</span>
              </div>
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">виручка ÷ кількість</div>
            </div>
          </div>

          {/* Card Висновки */}
          <div className="glass-card rounded-[24px] p-5 space-y-3">
            <div className="flex items-baseline gap-2">
              <h2 className="text-[16px] font-bold text-[#12141A] dark:text-white">Висновки</h2>
              <span className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE]">коротко про період</span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 text-[13px]">
              {[
                'Виручка 456 617 грн — на 89 % більше, ніж минулого місяця (241 654 грн).',
                'Прибуток 150 318 грн — на 96 % вищий, ніж минулого місяця.',
                'Найбільше заробили на «Пиво розливне»: 94 210 грн понад собівартість (8 замовлень).',
                'Найбільший постійний гість — Артем Коваль: 28 450 грн (VIP-картка).',
                'Нових покупців — 5 з 12; постійні гості принесли 255 978 грн.',
                'Головне джерело — Telegram: 4 передзамовлення та каси точок.',
                'Післяплата — 3 970 грн (3 замовлення при отриманні) — очікується звірка на точках.',
                'Єдиний податок — 17 051 грн, це 3,7 % виручки.',
                'Середній чек 38 051 грн — зріс на 26 %.',
                'Найкращий день — 6 груд 2026: 125 003 грн виручки.',
              ].map((text, idx) => (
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
                <span className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE]">01.12 – 08.12</span>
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
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 border-t border-dashed border-[#8A91A3] dark:border-[#A8B7CE]" />
                  Виручка минулого місяця
                </span>
              </div>
            </div>

            <FinanceDailyChart days={DAILY_SERIES} />
          </div>

          {/* Row of 3 Cards: Куди пішли гроші / Оплати / Клієнти */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="glass-card rounded-[24px] p-5 space-y-3">
              <div className="flex items-baseline gap-2">
                <h3 className="text-[15px] font-bold text-[#12141A] dark:text-white">Куди пішли гроші</h3>
                <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">частка від 456 617 грн</span>
              </div>

              <div className="space-y-2.5 text-[12.5px]">
                {[
                  { label: 'Собівартість (пиво, закуски)', amt: 282184, pct: 61.8 },
                  { label: 'Єдиний податок', amt: 17051, pct: 3.7 },
                  { label: 'Інше', amt: 2880, pct: 0.6 },
                  { label: 'Доставка за наш рахунок', amt: 2194, pct: 0.5 },
                  { label: 'Упаковка', amt: 1990, pct: 0.4 },
                ].map((row) => (
                  <div key={row.label} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[#4B5263] dark:text-[#D5DFEE]">{row.label}</span>
                      <span className="tabular-nums font-semibold text-[#12141A] dark:text-white">
                        {formatCurrencyUk(row.amt)}{' '}
                        <span className="text-[#8A91A3] dark:text-[#A8B7CE] font-normal ml-1">
                          {row.pct.toFixed(1).replace('.', ',')}%
                        </span>
                      </span>
                    </div>
                    <div className="h-[5px] rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                      <div
                        style={{ width: `${Math.max(3, row.pct)}%` }}
                        className="h-full rounded-full bg-[#1FA4DC]"
                      />
                    </div>
                  </div>
                ))}

                <div className="pt-2 border-t border-black/6 dark:border-white/10 flex items-center justify-between font-bold text-[13.5px] text-[#12141A] dark:text-white">
                  <span>Лишилось прибутку</span>
                  <span className="tabular-nums">150 318 грн · 32,9%</span>
                </div>
              </div>
            </div>

            <div className="glass-card rounded-[24px] p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-baseline gap-2">
                  <h3 className="text-[15px] font-bold text-[#12141A] dark:text-white">Оплати</h3>
                  <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">замовлення періоду</span>
                </div>
                <ArrowUpRight className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE]" />
              </div>

              <div className="h-2.5 rounded-full bg-[#FDE8E6] dark:bg-[#3A1B1E] overflow-hidden flex">
                <div className="h-full w-[62.2%] bg-[#1FA4DC]" />
                <div className="h-full flex-1 bg-[#D93829]" />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-[14px] bg-white/80 dark:bg-white/10 p-3">
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">● Оплачено</div>
                  <div className="text-[18px] font-bold text-[#12141A] dark:text-white tabular-nums mt-0.5">284 237 грн</div>
                  <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">62,2%</div>
                </div>
                <div className="rounded-[14px] bg-[#FDE8E6] dark:bg-[#3A1B1E] border border-[#D93829]/15 dark:border-[#D93829]/40 p-3 text-[#12141A] dark:text-white">
                  <div className="text-[11.5px] text-[#D93829] dark:text-[#FF8C82] font-semibold">● Післяплата</div>
                  <div className="text-[18px] font-bold tabular-nums mt-0.5">3 970 грн</div>
                  <div className="text-[11px] text-[#6C788C] dark:text-[#E5B8B5]">3 зам.</div>
                </div>
              </div>

              <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9]">
                <strong className="text-[#12141A] dark:text-white">8</strong> оплачено повністю ·{' '}
                <strong className="text-[#12141A] dark:text-white">1</strong> частково ·{' '}
                <strong className="text-[#12141A] dark:text-white">3</strong> без оплати
              </div>

              <div className="rounded-[14px] bg-[#DFF2FC]/80 dark:bg-[#1FA4DC]/20 border border-[#1FA4DC]/20 dark:border-[#1FA4DC]/35 p-3 text-[12px] text-[#12141A] dark:text-white">
                <div className="font-semibold">
                  Надійшло на рахунок за ці дні: 334 606 грн
                </div>
                <div className="text-[11px] text-[#5D6475] dark:text-[#C5D2E6] mt-0.5">
                  за датою оплати — сюди входять і оплати старіших замовлень
                </div>
              </div>
            </div>

            <div className="glass-card rounded-[24px] p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-baseline gap-2">
                  <h3 className="text-[15px] font-bold text-[#12141A] dark:text-white">Клієнти</h3>
                  <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">нові та ті, хто повернувся</span>
                </div>
                <ArrowUpRight className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE]" />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-[14px] bg-white/80 dark:bg-white/10 p-3">
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">● Нові</div>
                  <div className="text-[22px] font-bold text-[#12141A] dark:text-white tabular-nums">5</div>
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">200 639 грн</div>
                </div>
                <div className="rounded-[14px] bg-white/80 dark:bg-white/10 p-3">
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">● Повернулись</div>
                  <div className="text-[22px] font-bold text-[#12141A] dark:text-white tabular-nums">7</div>
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">255 978 грн</div>
                </div>
              </div>

              <div className="h-2 rounded-full bg-[#004B9B] dark:bg-[#1FA4DC] overflow-hidden flex">
                <div className="h-full w-[44%] bg-[#E5A924]" />
              </div>

              <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">
                Новий — перше замовлення клієнта припало на цей період. Смуга — частка виручки.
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
              {[
                { n: 1, name: 'Пиво розливне', amt: 281602, pct: 61.7 },
                { n: 2, name: 'Пляшкове', amt: 115774, pct: 25.4 },
                { n: 3, name: 'Снеки', amt: 59241, pct: 12.9 },
              ].map((r) => (
                <div key={r.n} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="flex items-center gap-2 font-semibold text-[#12141A] dark:text-white min-w-0">
                      <span className="w-5 h-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[11px] leading-none flex items-center justify-center shrink-0">
                        {r.n}
                      </span>
                      <span className="truncate">{r.name}</span>
                    </span>
                    <span className="tabular-nums font-semibold text-[#12141A] dark:text-white shrink-0">
                      {formatCurrencyUk(r.amt)}{' '}
                      <span className="text-[#8A91A3] dark:text-[#A8B7CE] font-normal">
                        {String(r.pct).replace('.', ',')}%
                      </span>
                    </span>
                  </div>
                  <div className="h-[5px] rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                    <div
                      style={{ width: `${r.pct}%` }}
                      className="h-full rounded-full bg-[#12141A] dark:bg-white"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="glass-card rounded-[24px] p-5 space-y-3">
              <div className="flex items-baseline gap-2">
                <h3 className="text-[15px] font-bold text-[#12141A] dark:text-white">Звідки замовлення</h3>
                <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">канал · частка виручки</span>
              </div>
              {[
                { n: 1, name: 'Telegram', amt: 167753, pct: 36.7 },
                { n: 2, name: 'Instagram', amt: 139172, pct: 30.5 },
              ].map((r) => (
                <div key={r.n} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="flex items-center gap-2 font-semibold text-[#12141A] dark:text-white min-w-0">
                      <span className="w-5 h-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[11px] leading-none flex items-center justify-center shrink-0">
                        {r.n}
                      </span>
                      <span className="truncate">{r.name}</span>
                    </span>
                    <span className="tabular-nums font-semibold text-[#12141A] dark:text-white shrink-0">
                      {formatCurrencyUk(r.amt)}{' '}
                      <span className="text-[#8A91A3] dark:text-[#A8B7CE] font-normal">
                        {String(r.pct).replace('.', ',')}%
                      </span>
                    </span>
                  </div>
                  <div className="h-[5px] rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                    <div
                      style={{ width: `${r.pct}%` }}
                      className="h-full rounded-full bg-[#12141A] dark:bg-white"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="glass-card rounded-[24px] p-5 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-baseline gap-2">
                  <h3 className="text-[15px] font-bold text-[#12141A] dark:text-white">Ліди → замовлення</h3>
                </div>
                <ArrowUpRight className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE]" />
              </div>
              <div className="flex items-baseline gap-2 pt-1">
                <span className="text-[32px] font-bold text-[#12141A] dark:text-white tabular-nums">41%</span>
                <span className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">лідів стали замовленнями</span>
              </div>
              <div className="text-[13px] text-[#5D6475] dark:text-[#B8C5D9] space-y-1 pt-2">
                <div className="flex justify-between">
                  <span>Нових лідів</span>
                  <span className="font-semibold text-[#12141A] dark:text-white">9</span>
                </div>
                <div className="flex justify-between">
                  <span>Стали замовленнями</span>
                  <span className="font-semibold text-[#12141A] dark:text-white">4</span>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        /* Журнал операцій */
        <div className="space-y-4">
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="glass-card rounded-[24px] p-5 space-y-1.5">
              <div className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">Післяплата</div>
              <div className="text-[28px] font-semibold text-[#12141A] dark:text-white tabular-nums">3 970 грн</div>
            </div>
            <div className="glass-card rounded-[24px] p-5 space-y-1.5">
              <div className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">Кредиторка</div>
              <div className="text-[28px] font-semibold text-[#12141A] dark:text-white tabular-nums">42 800 грн</div>
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#FFE9A8] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A] text-[11.5px] font-semibold">
                оплатити до 16.12
              </span>
            </div>
            <div className="glass-card rounded-[24px] p-5 space-y-1.5">
              <div className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">Готівка в касах</div>
              <div className="text-[28px] font-semibold text-[#12141A] dark:text-white tabular-nums">18 640 грн</div>
            </div>
            <div className="glass-card rounded-[24px] p-5 space-y-1.5">
              <div className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">Невивантажено в 1С</div>
              <div className="text-[28px] font-semibold text-[#12141A] dark:text-white tabular-nums">12 чеків</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Table */}
            <div className="lg:col-span-9 glass-card rounded-[24px] p-4 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] border-b border-black/5 dark:border-white/10">
                    <th className="py-3 px-3 font-medium">Дата</th>
                    <th className="py-3 px-3 font-medium">Документ</th>
                    <th className="py-3 px-3 font-medium">Покупець / Постачальник</th>
                    <th className="py-3 px-3 font-medium">Тип</th>
                    <th className="py-3 px-3 font-medium">Спосіб</th>
                    <th className="py-3 px-3 font-medium text-right">Сума</th>
                    <th className="py-3 px-3 font-medium text-center">В 1С</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5 dark:divide-white/10 text-[13.5px] text-[#12141A] dark:text-white">
                  {filteredOps.map((op) => (
                    <tr key={op.id} className="h-[56px] hover:bg-white/40 dark:hover:bg-white/5">
                      <td className="px-3 tabular-nums text-[#8A91A3] dark:text-[#A8B7CE]">{op.date}</td>
                      <td className="px-3 font-semibold">{op.document}</td>
                      <td className="px-3">{op.counterparty}</td>
                      <td className="px-3">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${
                            op.type === 'Дохід'
                              ? 'bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091]'
                              : 'bg-[#D93829]/15 text-[#D93829] dark:text-[#FF8C82]'
                          }`}
                        >
                          {op.type}
                        </span>
                      </td>
                      <td className="px-3 text-[#5D6475] dark:text-[#B8C5D9]">{op.method}</td>
                      <td
                        className={`px-3 text-right font-bold tabular-nums ${
                          op.amount > 0 ? 'text-[#2C7B45] dark:text-[#6EE091]' : 'text-[#D93829] dark:text-[#FF8C82]'
                        }`}
                      >
                        {op.amount > 0 ? '+' : ''}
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
                  <option value="CSV (UTF-8)" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">CSV (UTF-8)</option>
                  <option value="XML (CommerceML 2)" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">XML (CommerceML 2)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]" htmlFor="exp-period">
                  Період
                </label>
                <select
                  id="exp-period"
                  value={exportPeriod}
                  onChange={(e) => setExportPeriod(e.target.value)}
                  className="w-full h-10 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white"
                >
                  <option value="01.12 – 09.12.2026" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">01.12 – 09.12.2026</option>
                  <option value="За сьогодні (09.12)" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">За сьогодні (09.12)</option>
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
                Файл надійде вам у Telegram
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
