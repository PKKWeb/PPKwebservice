import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysIso,
  buildCalendarMonthGrid,
  diffDaysInclusive,
  formatDateRangeUk,
  formatDateUkFromIso,
  formatFullMonthYearUk,
  formatIsoDate,
  formatShortDateRangeUk,
  formatShortUkFromIso,
  formatTimeUk,
  formatWeekdayShortDateUk,
  getBucketColumnsForRange,
  getCurrentWeekDays,
  getPeriodBounds,
  getPeriodBucketColumns,
  isIsoInRange,
  normalizeDateRange,
  parseFlexibleDateToIso,
} from './dateUtils';

test('dateUtils formats ISO, short UK, and weekday strings accurately', () => {
  const ref = new Date(2026, 11, 15, 9, 5, 0); // 2026-12-15 Tue 09:05
  assert.equal(formatIsoDate(ref), '2026-12-15');
  assert.equal(formatDateUkFromIso('2026-12-15'), '15.12.2026');
  assert.equal(formatShortUkFromIso('2026-12-15'), '15.12');
  assert.equal(formatTimeUk(ref), '09:05');
  assert.equal(formatWeekdayShortDateUk(ref), 'вт, 15.12');
  assert.equal(formatFullMonthYearUk(2026, 11), 'Грудень 2026');
  assert.equal(addDaysIso('2026-12-15', -1), '2026-12-14');
  assert.equal(addDaysIso('2026-12-15', 3), '2026-12-18');
});

test('parseFlexibleDateToIso parses full UK, short UK, ISO, and relative Ukrainian keywords', () => {
  const ref = new Date(2026, 11, 15, 12, 0, 0);
  assert.equal(parseFlexibleDateToIso('2026-12-15T10:15:00Z', ref), '2026-12-15');
  assert.equal(parseFlexibleDateToIso('08.12.2026', ref), '2026-12-08');
  assert.equal(parseFlexibleDateToIso('09.12', ref), '2026-12-09');
  assert.equal(parseFlexibleDateToIso('Сьогодні · 16:00', ref), '2026-12-15');
  assert.equal(parseFlexibleDateToIso('Вчора · 18:59', ref), '2026-12-14');
  assert.equal(parseFlexibleDateToIso('Завтра · 12:00', ref), '2026-12-16');
  assert.equal(parseFlexibleDateToIso('—', ref), null);
});

test('getPeriodBounds and isIsoInRange return accurate calendar boundaries', () => {
  const ref = new Date(2026, 11, 15, 12, 0, 0);
  assert.deepEqual(getPeriodBounds('today', ref), {
    fromIso: '2026-12-15',
    toIso: '2026-12-15',
    label: 'Сьогодні',
  });
  assert.deepEqual(getPeriodBounds('yesterday', ref), {
    fromIso: '2026-12-14',
    toIso: '2026-12-14',
    label: 'Вчора',
  });
  assert.deepEqual(getPeriodBounds('week', ref), {
    fromIso: '2026-12-09',
    toIso: '2026-12-15',
    label: 'Тиждень',
  });
  assert.deepEqual(getPeriodBounds('month', ref), {
    fromIso: '2026-12-01',
    toIso: '2026-12-15',
    label: 'Місяць',
  });
  assert.deepEqual(getPeriodBounds('quarter', ref), {
    fromIso: '2026-10-01',
    toIso: '2026-12-15',
    label: 'Квартал',
  });

  assert.equal(isIsoInRange('2026-12-15', '2026-12-01', '2026-12-15'), true);
  assert.equal(isIsoInRange('2026-11-30', '2026-12-01', '2026-12-15'), false);
});

test('buildCalendarMonthGrid builds 42-cell Monday-first grid with today flag', () => {
  const cells = buildCalendarMonthGrid(2026, 11, '2026-12-15');
  assert.equal(cells.length, 42);
  const dec1 = cells.find((c) => c.iso === '2026-12-01');
  const dec15 = cells.find((c) => c.iso === '2026-12-15');
  assert.ok(dec1);
  assert.equal(dec1.weekdayIndex, 1); // Tuesday
  assert.equal(dec1.inCurrentMonth, true);
  assert.equal(dec15?.isToday, true);
});

test('getCurrentWeekDays and getPeriodBucketColumns align with Monday-Sunday and rolling periods', () => {
  const ref = new Date(2026, 11, 15, 12, 0, 0); // Tue
  const weekDays = getCurrentWeekDays(ref);
  assert.equal(weekDays.length, 7);
  assert.equal(weekDays[0].label, 'Пн');
  assert.equal(weekDays[0].iso, '2026-12-14');
  assert.equal(weekDays[1].iso, '2026-12-15');

  assert.equal(getPeriodBucketColumns('week', ref).length, 7);
  assert.equal(getPeriodBucketColumns('quarter', ref).length, 11);
});

test('custom date range helpers normalize reversed picks, format single vs multi-day ranges, and generate adaptive buckets', () => {
  assert.deepEqual(normalizeDateRange('2026-12-20', '2026-12-10'), {
    fromIso: '2026-12-10',
    toIso: '2026-12-20',
  });
  assert.equal(diffDaysInclusive('2026-12-15', '2026-12-15'), 1);
  assert.equal(diffDaysInclusive('2026-12-15', '2026-12-21'), 7);
  assert.equal(formatDateRangeUk('2026-12-15', '2026-12-15'), '15.12.2026');
  assert.equal(formatDateRangeUk('2026-12-15', '2026-12-21'), '15.12.2026 – 21.12.2026');
  assert.equal(formatShortDateRangeUk('2026-12-21', '2026-12-15'), '15.12 – 21.12');

  assert.equal(getBucketColumnsForRange('2026-12-15', '2026-12-15').length, 5);
  assert.equal(getBucketColumnsForRange('2026-12-15', '2026-12-21').length, 7);
  const longRangeBuckets = getBucketColumnsForRange('2026-10-01', '2026-12-21');
  assert.ok(longRangeBuckets.length >= 2 && longRangeBuckets.length <= 12);
});
