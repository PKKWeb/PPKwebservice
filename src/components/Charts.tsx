import React from 'react';
import type { SparklineDataPoint } from '../types/crm';

interface SparklineProps {
  points: number[];
  series?: SparklineDataPoint[];
  strokeColor?: string;
  fillColor?: string;
  className?: string;
  ariaLabel?: string;
  testId?: string;
  activeIndex?: number | null;
  pinnedIndex?: number | null;
  onHoverIndexChange?: (index: number | null) => void;
  onTogglePinIndex?: (index: number) => void;
}

export const Sparkline: React.FC<SparklineProps> = ({
  points,
  series,
  strokeColor = '#1FA4DC',
  fillColor = 'rgba(31, 164, 220, 0.16)',
  className = '',
  ariaLabel = 'Графік динаміки показника',
  testId,
  activeIndex = null,
  pinnedIndex = null,
  onHoverIndexChange,
  onTogglePinIndex,
}) => {
  const gradId = React.useId().replace(/:/g, '');
  const safePoints = points.length > 0 ? points : [0];
  const width = 88;
  const height = 32;
  const padX = 6;
  const padY = 5;
  const max = Math.max(...safePoints);
  const min = Math.min(...safePoints);
  const range = Math.max(1, max - min);

  const coords = safePoints.map((val, i) => {
    const x = (i / Math.max(1, safePoints.length - 1)) * (width - padX * 2) + padX;
    const y = height - padY - ((val - min) / range) * (height - padY * 2);
    return { x, y };
  });

  const linePath = coords
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height} L ${coords[0].x.toFixed(1)} ${height} Z`;
  const last = coords[coords.length - 1];

  const resolvedIndex =
    activeIndex !== null && activeIndex >= 0 && activeIndex < coords.length
      ? activeIndex
      : pinnedIndex !== null && pinnedIndex >= 0 && pinnedIndex < coords.length
      ? pinnedIndex
      : null;
  const activeCoord = resolvedIndex !== null ? coords[resolvedIndex] : null;

  const handleKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    if (coords.length === 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const base = resolvedIndex ?? coords.length - 1;
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      const next = Math.max(0, Math.min(coords.length - 1, base + delta));
      onHoverIndexChange?.(next);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const target = resolvedIndex ?? coords.length - 1;
      onTogglePinIndex?.(target);
    } else if (e.key === 'Escape') {
      onHoverIndexChange?.(null);
      if (pinnedIndex !== null && pinnedIndex !== undefined) {
        onTogglePinIndex?.(pinnedIndex);
      }
    }
  };

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      tabIndex={0}
      aria-label={ariaLabel}
      data-testid={testId}
      data-active-index={resolvedIndex !== null ? String(resolvedIndex) : ''}
      onMouseLeave={() => onHoverIndexChange?.(null)}
      onKeyDown={handleKeyDown}
      className={`shrink-0 overflow-hidden cursor-pointer select-none rounded-md transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1FA4DC]/70 ${className}`}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0.02" />
        </linearGradient>
      </defs>

      <line
        x1={padX}
        y1={height - 2}
        x2={width - padX}
        y2={height - 2}
        stroke="rgba(138,145,163,0.22)"
        strokeWidth="0.8"
      />

      <path d={areaPath} fill={series ? `url(#${gradId})` : fillColor} />
      <path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {activeCoord ? (
        <g>
          <line
            x1={activeCoord.x}
            y1={2}
            x2={activeCoord.x}
            y2={height - 2}
            stroke={strokeColor}
            strokeOpacity="0.5"
            strokeWidth="1"
            strokeDasharray="2 2"
          />
          <circle
            cx={activeCoord.x}
            cy={activeCoord.y}
            r="5.2"
            fill={strokeColor}
            fillOpacity="0.22"
          />
          <circle
            cx={activeCoord.x}
            cy={activeCoord.y}
            r="2.8"
            fill={strokeColor}
            stroke="#FFFFFF"
            strokeWidth="1.2"
          />
        </g>
      ) : (
        <g>
          {coords.slice(0, -1).map((c, idx) => (
            <circle
              key={idx}
              cx={c.x}
              cy={c.y}
              r="1.3"
              fill={strokeColor}
              fillOpacity="0.45"
            />
          ))}
          <circle
            cx={last.x}
            cy={last.y}
            r="2.7"
            className="fill-[#12141A] dark:fill-white"
          />
        </g>
      )}

      {coords.map((c, idx) => {
        const prevX = idx === 0 ? 0 : (coords[idx - 1].x + c.x) / 2;
        const nextX =
          idx === coords.length - 1 ? width : (c.x + coords[idx + 1].x) / 2;
        const pointInfo = series?.[idx];
        const tooltipText = pointInfo
          ? `${pointInfo.label}: ${pointInfo.formattedValue}`
          : String(safePoints[idx]);
        return (
          <rect
            key={idx}
            x={prevX}
            y={0}
            width={Math.max(4, nextX - prevX)}
            height={height}
            fill="transparent"
            className="cursor-pointer"
            onMouseEnter={() => onHoverIndexChange?.(idx)}
            onClick={(e) => {
              e.stopPropagation();
              onTogglePinIndex?.(idx);
            }}
          >
            <title>{tooltipText}</title>
          </rect>
        );
      })}
    </svg>
  );
};

interface WeeklyBarChartProps {
  bars: { label: string; value: number; isCurrent?: boolean }[];
  unit?: 'currency' | 'litres';
}

export const WeeklyBarChart: React.FC<WeeklyBarChartProps> = ({
  bars,
  unit = 'currency',
}) => {
  const rawMax = Math.max(...bars.map((b) => b.value), 1);
  const step = rawMax >= 100000 ? 50000 : rawMax >= 10000 ? 5000 : rawMax >= 1000 ? 500 : 100;
  const maxVal = Math.ceil((rawMax * 1.08) / step) * step;

  const formatAxis = (val: number) => {
    if (unit === 'litres') {
      return `${val.toLocaleString('uk-UA')} л`;
    }
    if (val >= 2000) {
      return `${Math.round(val / 1000)} тис грн`;
    }
    return `${val.toLocaleString('uk-UA')} грн`;
  };

  const topLabel = formatAxis(maxVal);
  const midLabel = formatAxis(Math.round(maxVal / 2));

  return (
    <div className="relative pt-4 pb-1 select-none">
      {/* Dotted horizontal gridlines */}
      <div className="relative h-[168px] flex flex-col justify-between">
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] w-[68px] shrink-0 tabular-nums">
            {topLabel}
          </span>
          <div className="flex-1 border-t border-dotted border-[#8A91A3]/45 dark:border-white/20" />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] w-[68px] shrink-0 tabular-nums">
            {midLabel}
          </span>
          <div className="flex-1 border-t border-dotted border-[#8A91A3]/45 dark:border-white/20" />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] w-[68px] shrink-0 tabular-nums">0</span>
          <div className="flex-1 border-t border-black/10 dark:border-white/15" />
        </div>

        {/* Bars */}
        <div className="absolute inset-0 left-[76px] right-2 flex items-end justify-between gap-2.5 pb-[6px] pt-2">
          {bars.map((bar, idx) => {
            const pct = Math.max(8, Math.round((bar.value / maxVal) * 100));
            const suffix = unit === 'litres' ? 'л' : 'грн';
            return (
              <div
                key={idx}
                className="flex-1 flex flex-col items-center justify-end h-full group relative"
              >
                <div
                  title={`${bar.label}: ${bar.value.toLocaleString('uk-UA')} ${suffix}`}
                  style={{ height: `${pct}%` }}
                  className={`w-full max-w-[26px] rounded-t-[8px] transition-all duration-200 ${
                    bar.isCurrent
                      ? 'bg-[#004B9B] dark:bg-[#F4C44E]'
                      : 'bg-[#1FA4DC] group-hover:bg-[#168CC0]'
                  }`}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* X axis labels */}
      <div className="pl-[76px] pr-2 flex items-center justify-between gap-2.5 mt-1.5">
        {bars.map((bar, idx) => (
          <span
            key={idx}
            className="flex-1 text-center text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] truncate tabular-nums"
          >
            {bar.label}
          </span>
        ))}
      </div>
    </div>
  );
};

interface FinanceDailyChartProps {
  days: {
    day: string;
    revenue: number;
    profit: number;
    prevMonth: number;
  }[];
}

export const FinanceDailyChart: React.FC<FinanceDailyChartProps> = ({ days }) => {
  const maxVal = 200000;
  const chartHeight = 175;
  const chartWidth = 860;
  const padLeft = 64;
  const padRight = 24;
  const innerWidth = chartWidth - padLeft - padRight;

  const getX = (i: number) =>
    padLeft + ((i + 0.5) / days.length) * innerWidth;
  const getY = (v: number) =>
    chartHeight - 18 - (Math.min(v, maxVal) / maxVal) * (chartHeight - 32);

  const profitPath = days
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(d.profit).toFixed(1)}`)
    .join(' ');
  const prevPath = days
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(d.prevMonth).toFixed(1)}`)
    .join(' ');

  return (
    <div className="w-full overflow-x-auto no-scrollbar">
      <svg viewBox={`0 0 ${chartWidth} ${chartHeight + 16}`} className="w-full min-w-[640px] h-[200px]">
        {/* Dotted gridlines */}
        {[
          { val: 200000, label: '200 тис грн' },
          { val: 100000, label: '100 тис грн' },
          { val: 0, label: '0' },
        ].map((g) => {
          const y = getY(g.val);
          return (
            <g key={g.val}>
              <text x="0" y={y + 4} className="fill-[#6C788C] dark:fill-[#A8B7CE]" fontSize="11">
                {g.label}
              </text>
              <line
                x1={padLeft}
                y1={y}
                x2={chartWidth - padRight}
                y2={y}
                stroke={g.val === 0 ? 'rgba(168,183,206,0.35)' : 'rgba(168,183,206,0.28)'}
                strokeDasharray={g.val === 0 ? undefined : '2 4'}
              />
            </g>
          );
        })}

        {/* Dashed previous period line */}
        <path
          d={prevPath}
          fill="none"
          className="stroke-[#9CA3B5] dark:stroke-[#7F94B0]"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />

        {/* Revenue rounded-top bars */}
        {days.map((d, i) => {
          const x = getX(i) - 10;
          const y = getY(d.revenue);
          const h = Math.max(4, getY(0) - y);
          return (
            <rect
              key={d.day}
              x={x}
              y={y}
              width="20"
              height={h}
              rx="6"
              fill="#1FA4DC"
              opacity={0.92}
            />
          );
        })}

        {/* Profit solid ink line + round markers */}
        <path d={profitPath} fill="none" stroke="#E5A924" strokeWidth="2.2" />
        {days.map((d, i) => (
          <g key={`m-${d.day}`}>
            <circle cx={getX(i)} cy={getY(d.profit)} r="3.5" className="fill-[#12141A] dark:fill-[#F4C44E]" />
            <text
              x={getX(i)}
              y={chartHeight + 8}
              textAnchor="middle"
              className="fill-[#6C788C] dark:fill-[#A8B7CE]"
              fontSize="11"
            >
              {d.day}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};
