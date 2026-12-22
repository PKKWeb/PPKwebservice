import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_NOTIFICATION_PREFS,
  isValidHHMM,
  isWithinQuietHours,
  normalizeNotificationPrefs,
} from './notificationPrefs.ts';

test('isValidHHMM validates 24-hour HH:MM strings strictly', () => {
  assert.equal(isValidHHMM('00:00'), true);
  assert.equal(isValidHHMM('08:30'), true);
  assert.equal(isValidHHMM('23:59'), true);
  assert.equal(isValidHHMM('24:00'), false);
  assert.equal(isValidHHMM('8:30'), false);
  assert.equal(isValidHHMM('12:60'), false);
  assert.equal(isValidHHMM('bad'), false);
  assert.equal(isValidHHMM(null), false);
});

test('normalizeNotificationPrefs clamps volume, validates times, and falls back safely', () => {
  const valid = normalizeNotificationPrefs({
    browserPushEnabled: true,
    soundEnabled: false,
    soundVolume: 140,
    quietHoursEnabled: true,
    quietStart: '21:15',
    quietEnd: '07:45',
    notifyNewOrder: false,
    notifySystemError: true,
  });
  assert.equal(valid.browserPushEnabled, true);
  assert.equal(valid.soundEnabled, false);
  assert.equal(valid.soundVolume, 100);
  assert.equal(valid.quietStart, '21:15');
  assert.equal(valid.quietEnd, '07:45');
  assert.equal(valid.notifyNewOrder, false);
  assert.equal(valid.notifySystemError, true);

  const invalid = normalizeNotificationPrefs({
    soundVolume: -25,
    quietStart: '99:99',
    quietEnd: 'invalid',
    browserPushEnabled: 'yes',
  });
  assert.equal(invalid.soundVolume, 0);
  assert.equal(invalid.quietStart, DEFAULT_NOTIFICATION_PREFS.quietStart);
  assert.equal(invalid.quietEnd, DEFAULT_NOTIFICATION_PREFS.quietEnd);
  assert.equal(invalid.browserPushEnabled, DEFAULT_NOTIFICATION_PREFS.browserPushEnabled);
});

test('isWithinQuietHours handles same-day and midnight-crossing windows', () => {
  const night = { quietHoursEnabled: true, quietStart: '20:00', quietEnd: '08:00' };
  assert.equal(isWithinQuietHours(night, new Date('2026-12-22T22:30:00')), true);
  assert.equal(isWithinQuietHours(night, new Date('2026-12-22T07:59:00')), true);
  assert.equal(isWithinQuietHours(night, new Date('2026-12-22T08:00:00')), false);
  assert.equal(isWithinQuietHours(night, new Date('2026-12-22T14:00:00')), false);

  const daytime = { quietHoursEnabled: true, quietStart: '12:00', quietEnd: '14:00' };
  assert.equal(isWithinQuietHours(daytime, new Date('2026-12-22T13:00:00')), true);
  assert.equal(isWithinQuietHours(daytime, new Date('2026-12-22T14:30:00')), false);

  const disabled = { quietHoursEnabled: false, quietStart: '00:00', quietEnd: '23:59' };
  assert.equal(isWithinQuietHours(disabled, new Date('2026-12-22T12:00:00')), false);
});
