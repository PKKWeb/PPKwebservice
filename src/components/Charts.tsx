import React from 'react';

interface SparklineProps {
  points: number[];
  strokeColor?: string;
  fillColor?: string;
  className?: string;
}

export const Sparkline: React.FC<SparklineProps> = ({
  points,
  strokeColor = '#6B72D6',
  fillColor = 'rgba(143, 148, 232, 0.16)',
  className = '',
}) => {
  const width = 68;
  const height = 28;
  const padX = 5;
  const padY = 5;
  const max = Math.max(...points);
  const min = Math.min(...points);
  const range = Math.max(1, max - min);

  const coords = points.map((val, i) => {
    const x = (i / Math.max(1, points.length - 1)) * (width - padX * 2) + padX;
    const y = height - padY - ((val - min) / range) * (height - padY * 2);
    return { x, y };
  });

  const linePath = coords
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height} L ${coords[0].x.toFixed(1)} ${height} Z`;
  const last = coords[coords.length - 1];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={`shrink-0 overflow-hidden ${className}`}
      aria-hidden="true"
    >
      <path d={areaPath} fill={fillColor} />
      <path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx={last.x}
        cy={last.y}
        r="2.6"
        className="fill-[#12141A] dark:fill-white"
      />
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
          <span className="text-[11px] text-[#8A91A3] w-[68px] shrink-0 tabular-nums">
            {topLabel}
          </span>
          <div className="flex-1 border-t border-dotted border-[#8A91A3]/35" />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[#8A91A3] w-[68px] shrink-0 tabular-nums">
            {midLabel}
          </span>
          <div className="flex-1 border-t border-dotted border-[#8A91A3]/35" />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[#8A91A3] w-[68px] shrink-0 tabular-nums">0</span>
          <div className="flex-1 border-t border-black/10 dark:border-white/10" />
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
                      ? 'bg-[#12141A] dark:bg-white'
                      : 'bg-[#8F94E8] group-hover:bg-[#767CE0]'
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
            className="flex-1 text-center text-[11px] text-[#8A91A3] truncate tabular-nums"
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
              <text x="0" y={y + 4} fill="#8A91A3" fontSize="11">
                {g.label}
              </text>
              <line
                x1={padLeft}
                y1={y}
                x2={chartWidth - padRight}
                y2={y}
                stroke={g.val === 0 ? 'rgba(138,145,163,0.28)' : 'rgba(138,145,163,0.32)'}
                strokeDasharray={g.val === 0 ? undefined : '2 4'}
              />
            </g>
          );
        })}

        {/* Dashed previous period line */}
        <path
          d={prevPath}
          fill="none"
          stroke="#9CA3B5"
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
              fill="#8F94E8"
              opacity={0.92}
            />
          );
        })}

        {/* Profit solid ink line + round markers */}
        <path d={profitPath} fill="none" stroke="#12141A" strokeWidth="1.8" />
        {days.map((d, i) => (
          <g key={`m-${d.day}`}>
            <circle cx={getX(i)} cy={getY(d.profit)} r="3.5" fill="#12141A" />
            <text
              x={getX(i)}
              y={chartHeight + 8}
              textAnchor="middle"
              fill="#8A91A3"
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
