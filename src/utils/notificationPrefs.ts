export interface NotificationPreferences {
  browserPushEnabled: boolean;
  soundEnabled: boolean;
  soundVolume: number; // 0..100 integer
  quietHoursEnabled: boolean;
  quietStart: string; // HH:MM
  quietEnd: string; // HH:MM
  notifyNewOrder: boolean;
  notifyChatMessage: boolean;
  notifySystemError: boolean;
  notifyDailyReport: boolean;
  syncTelegramStock: boolean;
  offlineReceiptCache: boolean;
  updatedAtIso?: string;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  browserPushEnabled: false,
  soundEnabled: true,
  soundVolume: 65,
  quietHoursEnabled: true,
  quietStart: '20:00',
  quietEnd: '08:00',
  notifyNewOrder: true,
  notifyChatMessage: true,
  notifySystemError: true,
  notifyDailyReport: true,
  syncTelegramStock: true,
  offlineReceiptCache: true,
};

export const NOTIF_PREFS_STORAGE_PREFIX = 'pinta_notif_prefs_v1_';

export function isValidHHMM(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(trimmed);
}

export function normalizeNotificationPrefs(
  raw: unknown,
  fallback: NotificationPreferences = DEFAULT_NOTIFICATION_PREFS
): NotificationPreferences {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const bool = (key: keyof NotificationPreferences, def: boolean): boolean =>
    typeof src[key] === 'boolean' ? (src[key] as boolean) : def;

  const rawVol =
    typeof src.soundVolume === 'number'
      ? src.soundVolume
      : typeof src.soundVolume === 'string'
      ? Number(src.soundVolume)
      : fallback.soundVolume;
  const soundVolume = Number.isFinite(rawVol)
    ? Math.max(0, Math.min(100, Math.round(rawVol)))
    : fallback.soundVolume;

  const quietStart = isValidHHMM(src.quietStart) ? src.quietStart.trim() : fallback.quietStart;
  const quietEnd = isValidHHMM(src.quietEnd) ? src.quietEnd.trim() : fallback.quietEnd;

  return {
    browserPushEnabled: bool('browserPushEnabled', fallback.browserPushEnabled),
    soundEnabled: bool('soundEnabled', fallback.soundEnabled),
    soundVolume,
    quietHoursEnabled: bool('quietHoursEnabled', fallback.quietHoursEnabled),
    quietStart,
    quietEnd,
    notifyNewOrder: bool('notifyNewOrder', fallback.notifyNewOrder),
    notifyChatMessage: bool('notifyChatMessage', fallback.notifyChatMessage),
    notifySystemError: bool('notifySystemError', fallback.notifySystemError),
    notifyDailyReport: bool('notifyDailyReport', fallback.notifyDailyReport),
    syncTelegramStock: bool('syncTelegramStock', fallback.syncTelegramStock),
    offlineReceiptCache: bool('offlineReceiptCache', fallback.offlineReceiptCache),
    updatedAtIso:
      typeof src.updatedAtIso === 'string' && src.updatedAtIso.trim()
        ? src.updatedAtIso.trim()
        : fallback.updatedAtIso,
  };
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Returns true if the given time falls inside [quietStart, quietEnd).
 * Properly handles ranges crossing midnight (e.g. 20:00 -> 08:00).
 */
export function isWithinQuietHours(
  prefs: Pick<NotificationPreferences, 'quietHoursEnabled' | 'quietStart' | 'quietEnd'>,
  now: Date = new Date()
): boolean {
  if (!prefs.quietHoursEnabled) return false;
  if (!isValidHHMM(prefs.quietStart) || !isValidHHMM(prefs.quietEnd)) return false;

  const startMin = hhmmToMinutes(prefs.quietStart);
  const endMin = hhmmToMinutes(prefs.quietEnd);
  if (startMin === endMin) return false;

  const curMin = now.getHours() * 60 + now.getMinutes();
  if (startMin < endMin) {
    return curMin >= startMin && curMin < endMin;
  }
  // Crosses midnight (e.g. 20:00 - 08:00)
  return curMin >= startMin || curMin < endMin;
}

export function loadNotificationPrefs(employeeId: string): NotificationPreferences {
  try {
    const raw = localStorage.getItem(`${NOTIF_PREFS_STORAGE_PREFIX}${employeeId || 'default'}`);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
    return normalizeNotificationPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export function saveNotificationPrefsLocal(
  employeeId: string,
  prefs: NotificationPreferences
): void {
  try {
    const normalized = normalizeNotificationPrefs(prefs);
    localStorage.setItem(
      `${NOTIF_PREFS_STORAGE_PREFIX}${employeeId || 'default'}`,
      JSON.stringify(normalized)
    );
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export type BrowserNotificationPermissionState = NotificationPermission | 'unsupported';

export function getBrowserNotificationPermission(): BrowserNotificationPermissionState {
  if (typeof window === 'undefined' || typeof window.Notification === 'undefined') {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermissionState> {
  if (typeof window === 'undefined' || typeof window.Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    const perm = await window.Notification.requestPermission();
    return perm;
  } catch {
    return window.Notification.permission;
  }
}

export function playNotificationChime(
  volumePct = 65,
  kind: 'info' | 'warning' = 'info'
): boolean {
  if (typeof window === 'undefined') return false;
  const vol = Math.max(0, Math.min(100, volumePct)) / 100;
  if (vol <= 0) return false;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.18 * vol, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    gain.connect(ctx.destination);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(kind === 'warning' ? 440 : 587.33, now);
    osc1.frequency.exponentialRampToValueAtTime(kind === 'warning' ? 392 : 880, now + 0.14);
    osc1.connect(gain);
    osc1.start(now);
    osc1.stop(now + 0.38);

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 500);
    return true;
  } catch {
    return false;
  }
}

export function sendBrowserNotification(
  title: string,
  body: string,
  prefs: NotificationPreferences,
  options?: { bypassQuietHours?: boolean; tag?: string }
): boolean {
  if (getBrowserNotificationPermission() !== 'granted') return false;
  if (!prefs.browserPushEnabled) return false;
  if (!options?.bypassQuietHours && isWithinQuietHours(prefs)) return false;
  try {
    new window.Notification(title, {
      body,
      tag: options?.tag ?? 'pkk-pos-notification',
      silent: !prefs.soundEnabled,
    });
    return true;
  } catch {
    return false;
  }
}
