const UK_WEEKDAYS_SHORT = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'] as const;
const UK_MONTHS_NOM = [
  'Січень',
  'Лютий',
  'Березень',
  'Квітень',
  'Травень',
  'Червень',
  'Липень',
  'Серпень',
  'Вересень',
  'Жовтень',
  'Листопад',
  'Грудень',
] as const;

export const pad2 = (n: number): string => String(n).padStart(2, '0');

export const formatIsoDate = (date: Date): string => {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  return `${y}-${m}-${d}`;
};

export const getTodayIso = (now: Date = new Date()): string => formatIsoDate(now);

export const parseIsoParts = (iso: string): { year: number; month: number; day: number } | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
};

export const isoToLocalDate = (iso: string): Date => {
  const parts = parseIsoParts(iso);
  if (!parts) return new Date(NaN);
  return new Date(parts.year, parts.month - 1, parts.day, 12, 0, 0, 0);
};

export const addDaysIso = (iso: string, deltaDays: number): string => {
  const d = isoToLocalDate(iso);
  if (Number.isNaN(d.getTime())) return iso;
  d.setDate(d.getDate() + deltaDays);
  return formatIsoDate(d);
};

export const formatDateUkFromIso = (iso: string): string => {
  const parts = parseIsoParts(iso);
  if (!parts) return iso;
  return `${pad2(parts.day)}.${pad2(parts.month)}.${parts.year}`;
};

export const formatShortUkFromIso = (iso: string): string => {
  const parts = parseIsoParts(iso);
  if (!parts) return iso;
  return `${pad2(parts.day)}.${pad2(parts.month)}`;
};

export const formatTodayUk = (now: Date = new Date()): string =>
  formatDateUkFromIso(getTodayIso(now));

export const formatTodayShortUk = (now: Date = new Date()): string =>
  formatShortUkFromIso(getTodayIso(now));

export const formatTimeUk = (now: Date = new Date()): string =>
  `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;

export const formatWeekdayShortDateUk = (input?: string | Date): string => {
  const date =
    input instanceof Date
      ? input
      : typeof input === 'string'
      ? isoToLocalDate(input)
      : new Date();
  if (Number.isNaN(date.getTime())) return '';
  const wd = UK_WEEKDAYS_SHORT[date.getDay()];
  return `${wd}, ${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}`;
};

export const formatFullMonthYearUk = (year: number, monthIndex0: number): string => {
  const safeMonth = ((monthIndex0 % 12) + 12) % 12;
  return `${UK_MONTHS_NOM[safeMonth]} ${year}`;
};

export const parseFlexibleDateToIso = (
  raw: string | null | undefined,
  referenceNow: Date = new Date()
): string | null => {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '—') return null;

  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (isoMatch) {
    return parseIsoParts(isoMatch[1]) ? isoMatch[1] : null;
  }

  const fullUk = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(trimmed);
  if (fullUk) {
    const day = Number(fullUk[1]);
    const month = Number(fullUk[2]);
    const year = Number(fullUk[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  const shortUk = /^(\d{1,2})\.(\d{1,2})(?:\b|$)/.exec(trimmed);
  if (shortUk) {
    const day = Number(shortUk[1]);
    const month = Number(shortUk[2]);
    const year = referenceNow.getFullYear();
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  const lower = trimmed.toLowerCase();
  const todayIso = getTodayIso(referenceNow);
  if (lower.startsWith('сьогодні')) return todayIso;
  if (lower.startsWith('вчора')) return addDaysIso(todayIso, -1);
  if (lower.startsWith('завтра')) return addDaysIso(todayIso, 1);

  return null;
};

export type CalendarRangePreset = 'today' | 'yesterday' | 'week' | 'month' | 'quarter' | 'year';

export const getPeriodBounds = (
  preset: CalendarRangePreset,
  now: Date = new Date()
): { fromIso: string; toIso: string; label: string } => {
  const todayIso = getTodayIso(now);
  const year = now.getFullYear();
  const month = now.getMonth();

  switch (preset) {
    case 'today':
      return { fromIso: todayIso, toIso: todayIso, label: 'Сьогодні' };
    case 'yesterday': {
      const y = addDaysIso(todayIso, -1);
      return { fromIso: y, toIso: y, label: 'Вчора' };
    }
    case 'week':
      return { fromIso: addDaysIso(todayIso, -6), toIso: todayIso, label: 'Тиждень' };
    case 'month':
      return { fromIso: `${year}-${pad2(month + 1)}-01`, toIso: todayIso, label: 'Місяць' };
    case 'quarter': {
      const qStartMonth = Math.floor(month / 3) * 3 + 1;
      return { fromIso: `${year}-${pad2(qStartMonth)}-01`, toIso: todayIso, label: 'Квартал' };
    }
    case 'year':
      return { fromIso: `${year}-01-01`, toIso: todayIso, label: 'Рік' };
  }
};

export const isIsoInRange = (
  iso: string | null | undefined,
  fromIso: string,
  toIso: string
): boolean => {
  if (!iso) return false;
  const clean = iso.slice(0, 10);
  if (!parseIsoParts(clean)) return false;
  return clean >= fromIso && clean <= toIso;
};

export interface CalendarGridCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  weekdayIndex: number; // 0 = Пн ... 6 = Нд
}

export const buildCalendarMonthGrid = (
  year: number,
  monthIndex0: number,
  todayIso: string = getTodayIso()
): CalendarGridCell[] => {
  const firstOfMonth = new Date(year, monthIndex0, 1, 12, 0, 0, 0);
  const firstWeekdayMon0 = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(year, monthIndex0, 1 - firstWeekdayMon0, 12, 0, 0, 0);

  const cells: CalendarGridCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + i,
      12,
      0,
      0,
      0
    );
    const iso = formatIsoDate(d);
    cells.push({
      iso,
      day: d.getDate(),
      inCurrentMonth: d.getMonth() === monthIndex0 && d.getFullYear() === year,
      isToday: iso === todayIso,
      weekdayIndex: i % 7,
    });
  }
  return cells;
};

export const getCurrentWeekDays = (
  now: Date = new Date()
): { iso: string; label: string }[] => {
  const labels = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
  const todayMon0 = (now.getDay() + 6) % 7;
  const todayIso = getTodayIso(now);
  const mondayIso = addDaysIso(todayIso, -todayMon0);
  return labels.map((label, idx) => ({
    iso: addDaysIso(mondayIso, idx),
    label,
  }));
};

export interface PeriodBucketColumn {
  key: string;
  label: string;
  fromIso: string;
  toIso: string;
}

export const getPeriodBucketColumns = (
  period: 'today' | 'week' | 'month' | 'quarter',
  now: Date = new Date()
): PeriodBucketColumn[] => {
  const todayIso = getTodayIso(now);

  if (period === 'today') {
    const short = formatShortUkFromIso(todayIso);
    return [
      { key: `${todayIso}-09`, label: `09:00 · ${short}`, fromIso: todayIso, toIso: todayIso },
      { key: `${todayIso}-12`, label: `12:00 · ${short}`, fromIso: todayIso, toIso: todayIso },
      { key: `${todayIso}-15`, label: `15:00 · ${short}`, fromIso: todayIso, toIso: todayIso },
      { key: `${todayIso}-18`, label: `18:00 · ${short}`, fromIso: todayIso, toIso: todayIso },
      { key: `${todayIso}-21`, label: `21:00 · ${short}`, fromIso: todayIso, toIso: todayIso },
    ];
  }

  if (period === 'week') {
    const out: PeriodBucketColumn[] = [];
    for (let i = 6; i >= 0; i--) {
      const iso = addDaysIso(todayIso, -i);
      out.push({
        key: iso,
        label: formatShortUkFromIso(iso),
        fromIso: iso,
        toIso: iso,
      });
    }
    return out;
  }

  if (period === 'month') {
    const out: PeriodBucketColumn[] = [];
    for (let w = 3; w >= 0; w--) {
      const toIso = addDaysIso(todayIso, -w * 7);
      const fromIso = addDaysIso(toIso, -6);
      out.push({
        key: `${fromIso}_${toIso}`,
        label: `${formatShortUkFromIso(fromIso)}–${formatShortUkFromIso(toIso)}`,
        fromIso,
        toIso,
      });
    }
    return out;
  }

  // quarter: 11 rolling weekly buckets ending today
  const out: PeriodBucketColumn[] = [];
  for (let w = 10; w >= 0; w--) {
    const toIso = addDaysIso(todayIso, -w * 7);
    const fromIso = addDaysIso(toIso, -6);
    out.push({
      key: `${fromIso}_${toIso}`,
      label: formatShortUkFromIso(toIso),
      fromIso,
      toIso,
    });
  }
  return out;
};

export interface DateRangeIso {
  fromIso: string;
  toIso: string;
}

export const normalizeDateRange = (aIso: string, bIso: string): DateRangeIso => {
  const a = aIso.slice(0, 10);
  const b = bIso.slice(0, 10);
  return a <= b ? { fromIso: a, toIso: b } : { fromIso: b, toIso: a };
};

export const diffDaysInclusive = (fromIso: string, toIso: string): number => {
  const norm = normalizeDateRange(fromIso, toIso);
  const start = isoToLocalDate(norm.fromIso);
  const end = isoToLocalDate(norm.toIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  const msPerDay = 86_400_000;
  return Math.max(1, Math.round((end.getTime() - start.getTime()) / msPerDay) + 1);
};

export const formatDateRangeUk = (fromIso: string, toIso: string): string => {
  const norm = normalizeDateRange(fromIso, toIso);
  if (norm.fromIso === norm.toIso) {
    return formatDateUkFromIso(norm.fromIso);
  }
  return `${formatDateUkFromIso(norm.fromIso)} – ${formatDateUkFromIso(norm.toIso)}`;
};

export const formatShortDateRangeUk = (fromIso: string, toIso: string): string => {
  const norm = normalizeDateRange(fromIso, toIso);
  if (norm.fromIso === norm.toIso) {
    return formatShortUkFromIso(norm.fromIso);
  }
  return `${formatShortUkFromIso(norm.fromIso)} – ${formatShortUkFromIso(norm.toIso)}`;
};

export const getBucketColumnsForRange = (
  fromIso: string,
  toIso: string
): PeriodBucketColumn[] => {
  const norm = normalizeDateRange(fromIso, toIso);
  const days = diffDaysInclusive(norm.fromIso, norm.toIso);

  if (days === 1) {
    const short = formatShortUkFromIso(norm.fromIso);
    return [
      { key: `${norm.fromIso}-09`, label: `09:00 · ${short}`, fromIso: norm.fromIso, toIso: norm.fromIso },
      { key: `${norm.fromIso}-12`, label: `12:00 · ${short}`, fromIso: norm.fromIso, toIso: norm.fromIso },
      { key: `${norm.fromIso}-15`, label: `15:00 · ${short}`, fromIso: norm.fromIso, toIso: norm.fromIso },
      { key: `${norm.fromIso}-18`, label: `18:00 · ${short}`, fromIso: norm.fromIso, toIso: norm.fromIso },
      { key: `${norm.fromIso}-21`, label: `21:00 · ${short}`, fromIso: norm.fromIso, toIso: norm.fromIso },
    ];
  }

  if (days <= 14) {
    const out: PeriodBucketColumn[] = [];
    for (let i = 0; i < days; i += 1) {
      const iso = addDaysIso(norm.fromIso, i);
      out.push({
        key: iso,
        label: formatShortUkFromIso(iso),
        fromIso: iso,
        toIso: iso,
      });
    }
    return out;
  }

  const targetBuckets = Math.min(11, Math.ceil(days / 7));
  const chunkSize = Math.ceil(days / targetBuckets);
  const out: PeriodBucketColumn[] = [];
  let cursor = norm.fromIso;
  while (cursor <= norm.toIso) {
    const rawEnd = addDaysIso(cursor, chunkSize - 1);
    const end = rawEnd <= norm.toIso ? rawEnd : norm.toIso;
    out.push({
      key: `${cursor}_${end}`,
      label:
        cursor === end
          ? formatShortUkFromIso(cursor)
          : `${formatShortUkFromIso(cursor)}–${formatShortUkFromIso(end)}`,
      fromIso: cursor,
      toIso: end,
    });
    cursor = addDaysIso(end, 1);
  }
  return out;
};
