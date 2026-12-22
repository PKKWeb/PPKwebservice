export type AppLocale = 'uk' | 'en';

export const SUPPORTED_LOCALES: readonly AppLocale[] = ['uk', 'en'];
export const DEFAULT_LOCALE: AppLocale = 'uk';
export const LOCALE_STORAGE_PREFIX = 'pinta_locale_v1_';

export const TRANSLATIONS = {
  // Navigation (all 17 screens + chrome)
  'nav.home': { uk: 'Головна', en: 'Dashboard' },
  'nav.orders': { uk: 'Замовлення', en: 'Orders' },
  'nav.transfers': { uk: 'Переміщення', en: 'Transfers' },
  'nav.chats': { uk: 'Чати', en: 'Chats' },
  'nav.clients': { uk: 'Клієнти', en: 'Clients' },
  'nav.products': { uk: 'Товари', en: 'Products' },
  'nav.warehouse': { uk: 'Склад', en: 'Warehouse' },
  'nav.pos': { uk: 'Каса', en: 'POS Register' },
  'nav.discounts': { uk: 'Дисконти', en: 'Discounts' },
  'nav.finance': { uk: 'Фінанси', en: 'Finance' },
  'nav.vault': { uk: 'Е-Архів', en: 'E-Vault' },
  'nav.staff': { uk: 'Персонал', en: 'Staff' },
  'nav.tasks': { uk: 'Задачі', en: 'Tasks' },
  'nav.assistant': { uk: 'Асистент', en: 'Assistant' },
  'nav.errors': { uk: 'Помилки', en: 'System Health' },
  'nav.trash': { uk: 'Кошик', en: 'Trash' },
  'nav.settings': { uk: 'Налаштування', en: 'Settings' },
  'nav.sectionCrm': { uk: 'Розділи CRM', en: 'CRM Sections' },
  'nav.sectionSystem': { uk: 'Система', en: 'System' },
  'nav.searchPlaceholder': { uk: 'Пошук по CRM…', en: 'Search CRM…' },
  'nav.profile': { uk: 'Профіль', en: 'Profile' },
  'nav.themeLight': { uk: 'Світла', en: 'Light' },
  'nav.themeDark': { uk: 'Темна', en: 'Dark' },
  'nav.logout': { uk: 'Вийти', en: 'Sign out' },
  'nav.closeMenu': { uk: 'Закрити меню', en: 'Close menu' },

  // Settings
  'settings.title': { uk: 'Налаштування', en: 'Settings' },
  'settings.generalTitle': {
    uk: 'Загальні налаштування системи',
    en: 'General System Settings',
  },
  'settings.generalDesc': {
    uk: 'Основні параметри роботи CRM, мова інтерфейсу, офлайн-додаток PWA та сповіщення.',
    en: 'Core CRM parameters, interface language, offline PWA app, and notifications.',
  },
  'settings.languageTitle': {
    uk: 'Мова інтерфейсу',
    en: 'Interface Language',
  },
  'settings.languageDesc': {
    uk: 'Оберіть мову навігації, системних діалогів та налаштувань (зберігається на сервері).',
    en: 'Choose navigation, system dialogs, and settings language (saved on the server).',
  },
  'settings.languageSavedServer': {
    uk: 'Мову збережено на сервері',
    en: 'Language saved on server',
  },
  'settings.languageSavedLocal': {
    uk: 'Мову збережено локально',
    en: 'Language saved locally',
  },
  'settings.pwaTitle': {
    uk: 'Застосунок PWA та офлайн-оболонка',
    en: 'PWA App & Offline Shell',
  },
  'settings.pwaDesc': {
    uk: 'Встановіть POS/ERP як окремий додаток на планшет касира або комп’ютер. Оболонка кешується Service Worker.',
    en: 'Install POS/ERP as a standalone app on cashier tablets or desktops. The app shell is cached by a Service Worker.',
  },
  'settings.pwaInstalled': {
    uk: 'Встановлено (standalone)',
    en: 'Installed (standalone)',
  },
  'settings.pwaReady': {
    uk: 'Готово до встановлення',
    en: 'Ready to install',
  },

  // PWA & Connectivity
  'pwa.installApp': { uk: 'Встановити додаток', en: 'Install App' },
  'pwa.installIos': { uk: 'Встановити на iOS', en: 'Install on iOS' },
  'pwa.iosTitle': { uk: 'Встановлення на iPhone / iPad', en: 'Install on iPhone / iPad' },
  'pwa.iosStep1': {
    uk: 'Натисніть кнопку «Поділитися» на панелі Safari.',
    en: 'Tap the Share button in the Safari toolbar.',
  },
  'pwa.iosStep2': {
    uk: 'Прогорніть вниз та оберіть «На початковий екран».',
    en: 'Scroll down and tap Add to Home Screen.',
  },
  'pwa.close': { uk: 'Закрити', en: 'Close' },
  'pwa.offlineBanner': {
    uk: 'Офлайн-режим — працює кешована оболонка та локальна черга чеків.',
    en: 'Offline Mode — using cached app shell and local receipt queue.',
  },
  'common.save': { uk: 'Зберегти', en: 'Save' },
  'common.cancel': { uk: 'Скасувати', en: 'Cancel' },
  'common.loading': { uk: 'Завантаження…', en: 'Loading…' },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS;

export function normalizeLocale(raw: unknown): AppLocale {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (clean === 'en' || clean.startsWith('en-')) return 'en';
    if (clean === 'uk' || clean === 'ua' || clean.startsWith('uk-')) return 'uk';
  }
  return DEFAULT_LOCALE;
}

export function translateKey(key: TranslationKey, locale: AppLocale = DEFAULT_LOCALE): string {
  const entry = TRANSLATIONS[key];
  if (!entry) return key;
  return entry[locale] ?? entry.uk;
}

export function loadLocalePreference(employeeId = 'default'): AppLocale {
  try {
    const raw = localStorage.getItem(`${LOCALE_STORAGE_PREFIX}${employeeId || 'default'}`);
    return normalizeLocale(raw);
  } catch {
    return DEFAULT_LOCALE;
  }
}

export function saveLocalePreferenceLocal(employeeId: string, locale: AppLocale): void {
  try {
    localStorage.setItem(`${LOCALE_STORAGE_PREFIX}${employeeId || 'default'}`, normalizeLocale(locale));
  } catch {
    // Ignore storage errors
  }
}
