import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  buildCalendarMonthGrid,
  diffDaysInclusive,
  formatDateRangeUk,
  formatDateUkFromIso,
  formatFullMonthYearUk,
  getPeriodBounds,
  getTodayIso,
  isoToLocalDate,
  normalizeDateRange,
  type CalendarRangePreset,
  type DateRangeIso,
} from '../utils/dateUtils';
import { formatCurrencyUk } from '../utils/formatters';

export interface CalendarDayStats {
  orders: number;
  receipts: number;
  tasks: number;
  revenue: number;
}

export interface DateRangeCalendarPopoverProps {
  open: boolean;
  onClose: () => void;
  /** Currently active committed range */
  value: DateRangeIso;
  /** Called immediately when user picks a single date (2 clicks on same date) or range (2 different dates) or preset */
  onChange: (nextRange: DateRangeIso, preset?: CalendarRangePreset) => void;
  /** Optional anchor horizontal alignment relative to its relative parent wrapper */
  align?: 'left' | 'right';
  /** Reference "now" date for Today highlight */
  now?: Date;
  /** Per-day activity stats map keyed by YYYY-MM-DD */
  eventsByIso?: Map<string, CalendarDayStats>;
  /** Dialog aria-label */
  ariaLabel?: string;
  /** Contextual label / action button (e.g., show "Перейти до задач" only where requested) */
  showTasksShortcut?: boolean;
  onOpenTasks?: () => void;
  /** Show quick presets row inside calendar footer */
  showPresets?: boolean;
  /** Show revenue metric in the summary footer */
  showRevenue?: boolean;
  /** Optional reset button callback (e.g., clear custom range back to default preset) */
  onReset?: () => void;
  resetLabel?: string;
  /** Optional container ref of the trigger button so outside clicks ignore the toggle button */
  triggerRef?: React.RefObject<HTMLElement | null>;
}

const QUICK_PRESETS: { id: CalendarRangePreset; label: string }[] = [
  { id: 'today', label: 'Сьогодні' },
  { id: 'week', label: '7 днів' },
  { id: 'month', label: 'Місяць' },
];

export const DateRangeCalendarPopover: React.FC<DateRangeCalendarPopoverProps> = ({
  open,
  onClose,
  value,
  onChange,
  align = 'right',
  now,
  eventsByIso,
  ariaLabel = 'Вибір дати або відрізку дат',
  showTasksShortcut = false,
  onOpenTasks,
  showPresets = true,
  showRevenue = true,
  onReset,
  resetLabel = 'Скинути',
  triggerRef,
}) => {
  const refNow = now ?? new Date();
  const todayIso = getTodayIso(refNow);
  const popoverRef = useRef<HTMLDivElement>(null);

  const normalizedValue = useMemo(
    () => normalizeDateRange(value.fromIso || todayIso, value.toIso || todayIso),
    [value.fromIso, value.toIso, todayIso]
  );

  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(() => {
    const anchor = isoToLocalDate(normalizedValue.toIso || todayIso);
    const valid = Number.isNaN(anchor.getTime()) ? refNow : anchor;
    return { year: valid.getFullYear(), month: valid.getMonth() };
  });
  const [pendingStartIso, setPendingStartIso] = useState<string | null>(null);
  const [hoverIso, setHoverIso] = useState<string | null>(null);

  // Sync calendar month view & reset pending selection each time the popover opens
  useEffect(() => {
    if (!open) {
      setPendingStartIso(null);
      setHoverIso(null);
      return;
    }
    const anchor = isoToLocalDate(normalizedValue.toIso || todayIso);
    const valid = Number.isNaN(anchor.getTime()) ? refNow : anchor;
    setViewMonth({ year: valid.getFullYear(), month: valid.getMonth() });
    setPendingStartIso(null);
    setHoverIso(null);
  }, [open]);

  // Close on outside click or Escape key
  useEffect(() => {
    if (!open) return;
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (triggerRef?.current?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose, triggerRef]);

  const calendarCells = useMemo(
    () => buildCalendarMonthGrid(viewMonth.year, viewMonth.month, todayIso),
    [viewMonth.year, viewMonth.month, todayIso]
  );

  // Range displayed in the grid & summary footer (live preview while picking second endpoint)
  const displayRange = useMemo<DateRangeIso>(() => {
    if (pendingStartIso) {
      return normalizeDateRange(pendingStartIso, hoverIso ?? pendingStartIso);
    }
    return normalizedValue;
  }, [pendingStartIso, hoverIso, normalizedValue]);

  const displayDaysCount = diffDaysInclusive(displayRange.fromIso, displayRange.toIso);

  const summaryStats = useMemo<CalendarDayStats>(() => {
    const acc: CalendarDayStats = { orders: 0, receipts: 0, tasks: 0, revenue: 0 };
    if (!eventsByIso) return acc;
    for (const [iso, stat] of eventsByIso.entries()) {
      if (iso >= displayRange.fromIso && iso <= displayRange.toIso) {
        acc.orders += stat.orders;
        acc.receipts += stat.receipts;
        acc.tasks += stat.tasks;
        acc.revenue += stat.revenue;
      }
    }
    acc.revenue = Math.round(acc.revenue * 100) / 100;
    return acc;
  }, [eventsByIso, displayRange.fromIso, displayRange.toIso]);

  if (!open) return null;

  const handleDayClick = (iso: string) => {
    if (!pendingStartIso) {
      // First click starts selection (click same date again for single day, or another date for range)
      setPendingStartIso(iso);
      setHoverIso(iso);
      return;
    }
    // Second click commits either single date (same day) or ordered range (two different days)
    const committed = normalizeDateRange(pendingStartIso, iso);
    setPendingStartIso(null);
    setHoverIso(null);
    onChange(committed);
  };

  const handlePresetClick = (presetId: CalendarRangePreset) => {
    const bounds = getPeriodBounds(presetId, refNow);
    const d = isoToLocalDate(bounds.toIso);
    if (!Number.isNaN(d.getTime())) {
      setViewMonth({ year: d.getFullYear(), month: d.getMonth() });
    }
    setPendingStartIso(null);
    setHoverIso(null);
    onChange({ fromIso: bounds.fromIso, toIso: bounds.toIso }, presetId);
  };

  const alignClass =
    align === 'right'
      ? 'right-0 max-w-[calc(100vw-24px)]'
      : 'left-0 max-w-[calc(100vw-24px)]';

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={ariaLabel}
      data-testid="date-range-calendar-popover"
      className={`absolute ${alignClass} top-full mt-2 z-50 w-[316px] rounded-[20px] border border-[#DCE4EE] dark:border-white/15 bg-white dark:bg-[#14171D] shadow-2xl p-4`}
    >
      {/* Month navigation */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <button
          type="button"
          aria-label="Попередній місяць"
          onClick={() =>
            setViewMonth((prev) =>
              prev.month === 0
                ? { year: prev.year - 1, month: 11 }
                : { year: prev.year, month: prev.month - 1 }
            )
          }
          className="w-7 h-7 rounded-lg border border-[#E6EAE8] dark:border-white/15 flex items-center justify-center hover:bg-[#F4F6F9] dark:hover:bg-white/10 text-[#12141A] dark:text-white cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-[13.5px] font-bold text-[#12141A] dark:text-white">
          {formatFullMonthYearUk(viewMonth.year, viewMonth.month)}
        </span>
        <button
          type="button"
          aria-label="Наступний місяць"
          onClick={() =>
            setViewMonth((prev) =>
              prev.month === 11
                ? { year: prev.year + 1, month: 0 }
                : { year: prev.year, month: prev.month + 1 }
            )
          }
          className="w-7 h-7 rounded-lg border border-[#E6EAE8] dark:border-white/15 flex items-center justify-center hover:bg-[#F4F6F9] dark:hover:bg-white/10 text-[#12141A] dark:text-white cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Helper hint for 2-click range / double-click single date */}
      <p className="text-[10.5px] leading-snug text-[#6C788C] dark:text-[#A8B7CE] mb-2 text-center">
        {pendingStartIso
          ? `Початок: ${formatDateUkFromIso(pendingStartIso)} — натисніть ще раз для 1 дня або іншу дату для проміжку`
          : '2 кліки по даті — один день · початок і кінець — відрізок'}
      </p>

      {/* Weekday headers */}
      <div className="grid grid-cols-7 gap-y-1 text-center mb-1">
        {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'].map((wd) => (
          <span key={wd} className="text-[10.5px] font-semibold text-[#8A91A3] py-0.5">
            {wd}
          </span>
        ))}
      </div>

      {/* Days grid */}
      <div
        className="grid grid-cols-7 gap-y-1"
        onMouseLeave={() => {
          if (pendingStartIso) setHoverIso(pendingStartIso);
        }}
      >
        {calendarCells.map((cell) => {
          const ev = eventsByIso?.get(cell.iso);
          const hasEvents = Boolean(ev && ev.orders + ev.receipts + ev.tasks > 0);
          const isStart = cell.iso === displayRange.fromIso;
          const isEnd = cell.iso === displayRange.toIso;
          const isSingle = displayRange.fromIso === displayRange.toIso && isStart;
          const isInRange =
            cell.iso > displayRange.fromIso && cell.iso < displayRange.toIso;
          const isPendingAnchor = pendingStartIso === cell.iso;

          let rangeWrapClass = '';
          if (isInRange) {
            rangeWrapClass = 'bg-[#EAF2FF] dark:bg-[#004B9B]/25';
          } else if (isStart && !isSingle) {
            rangeWrapClass = 'bg-gradient-to-r from-transparent via-[#EAF2FF]/60 to-[#EAF2FF] dark:to-[#004B9B]/25 rounded-l-lg';
          } else if (isEnd && !isSingle) {
            rangeWrapClass = 'bg-gradient-to-l from-transparent via-[#EAF2FF]/60 to-[#EAF2FF] dark:to-[#004B9B]/25 rounded-r-lg';
          }

          return (
            <div key={cell.iso} className={`flex items-center justify-center ${rangeWrapClass}`}>
              <button
                type="button"
                data-calendar-iso={cell.iso}
                onMouseEnter={() => {
                  if (pendingStartIso) setHoverIso(cell.iso);
                }}
                onClick={() => handleDayClick(cell.iso)}
                className={`w-full h-8 rounded-lg text-[12px] font-medium flex flex-col items-center justify-center relative transition-colors cursor-pointer ${
                  isStart || isEnd
                    ? 'bg-[#004B9B] text-white font-bold'
                    : isInRange
                    ? 'text-[#004B9B] dark:text-[#7CD4F8] font-semibold'
                    : cell.isToday
                    ? 'bg-[#EAF2FF] text-[#004B9B] dark:bg-[#004B9B]/30 dark:text-[#66B2FF] font-bold'
                    : cell.inCurrentMonth
                    ? 'text-[#12141A] dark:text-white hover:bg-[#F4F6F9] dark:hover:bg-white/10'
                    : 'text-[#B5BBC8] dark:text-white/30 hover:bg-[#F4F6F9]/50'
                } ${
                  isPendingAnchor
                    ? 'ring-2 ring-[#E5A924] ring-offset-1 ring-offset-white dark:ring-offset-[#14171D]'
                    : ''
                }`}
              >
                <span className="leading-none">{cell.day}</span>
                {hasEvents && (
                  <span
                    className={`w-1 h-1 rounded-full mt-0.5 ${
                      isStart || isEnd ? 'bg-[#F4C44E]' : 'bg-[#0B875B]'
                    }`}
                  />
                )}
              </button>
            </div>
          );
        })}
      </div>

      {/* Quick presets */}
      {showPresets && (
        <div className="mt-2.5 flex items-center gap-1.5">
          {QUICK_PRESETS.map((p) => {
            const bounds = getPeriodBounds(p.id, refNow);
            const isActive =
              !pendingStartIso &&
              normalizedValue.fromIso === bounds.fromIso &&
              normalizedValue.toIso === bounds.toIso;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handlePresetClick(p.id)}
                className={`flex-1 h-7 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                    : 'bg-[#F4F6F9] dark:bg-white/8 text-[#4B5263] dark:text-[#C5D2E6] hover:bg-[#E7ECF3] dark:hover:bg-white/15'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Selected Range & Real Statistics Footer */}
      <div className="mt-3 pt-2.5 border-t border-[#E6EAE8] dark:border-white/10 text-[12px]">
        <div className="flex items-center justify-between gap-2 text-[#12141A] dark:text-white font-semibold mb-1">
          <span className="tabular-nums truncate">
            {formatDateRangeUk(displayRange.fromIso, displayRange.toIso)}
            {displayDaysCount > 1 && (
              <span className="ml-1.5 text-[11px] font-normal text-[#6C788C] dark:text-[#A8B7CE]">
                ({displayDaysCount} дн.)
              </span>
            )}
          </span>
          {onReset && (
            <button
              type="button"
              onClick={() => {
                setPendingStartIso(null);
                setHoverIso(null);
                onReset();
              }}
              className="text-[11px] text-[#004B9B] dark:text-[#66B2FF] hover:underline cursor-pointer shrink-0"
            >
              {resetLabel}
            </button>
          )}
        </div>

        <p className="text-[11.5px] text-[#6C788C] dark:text-[#B4C2D6] tabular-nums">
          Замовлень: {summaryStats.orders} · Чеків: {summaryStats.receipts}
          {showRevenue ? ` · ${formatCurrencyUk(summaryStats.revenue)}` : ''}
          {showTasksShortcut ? ` · Задач: ${summaryStats.tasks}` : ''}
        </p>

        <div className="mt-2.5 flex items-center justify-between gap-2">
          {showTasksShortcut && onOpenTasks ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTasks();
              }}
              className="flex-1 h-8 rounded-lg bg-[#004B9B] hover:bg-[#063B7A] text-white text-[11.5px] font-semibold cursor-pointer transition-colors"
            >
              Перейти до задач
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (pendingStartIso) {
                  // If user clicked once and presses Apply, confirm that single day
                  onChange({ fromIso: pendingStartIso, toIso: pendingStartIso });
                  setPendingStartIso(null);
                  setHoverIso(null);
                }
                onClose();
              }}
              className="flex-1 h-8 rounded-lg bg-[#004B9B] hover:bg-[#063B7A] text-white text-[11.5px] font-semibold cursor-pointer transition-colors"
            >
              {pendingStartIso ? 'Обрати 1 день' : 'Готово'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 rounded-lg border border-[#DCE4EE] dark:border-white/15 text-[11.5px] font-medium text-[#6C788C] dark:text-[#B4C2D6] hover:bg-[#F4F6F9] dark:hover:bg-white/10 cursor-pointer"
          >
            Закрити
          </button>
        </div>
      </div>
    </div>
  );
};
