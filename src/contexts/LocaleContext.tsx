import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_LOCALE,
  loadLocalePreference,
  normalizeLocale,
  saveLocalePreferenceLocal,
  translateKey,
  type AppLocale,
  type TranslationKey,
} from '../utils/i18n';

export type LocaleSaveStatus = 'idle' | 'saving' | 'server' | 'local';

interface LocaleContextValue {
  locale: AppLocale;
  setLocale: (next: AppLocale) => void;
  saveStatus: LocaleSaveStatus;
  t: (key: TranslationKey) => string;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  saveStatus: 'idle',
  t: (key) => translateKey(key, DEFAULT_LOCALE),
});

export const LocaleProvider: React.FC<{
  employeeId?: string;
  initialLocale?: AppLocale;
  onPersistRemote?: (locale: AppLocale) => Promise<boolean> | void;
  children: React.ReactNode;
}> = ({ employeeId = 'default', initialLocale, onPersistRemote, children }) => {
  const [locale, setLocaleState] = useState<AppLocale>(() =>
    initialLocale ? normalizeLocale(initialLocale) : loadLocalePreference(employeeId)
  );
  const [saveStatus, setSaveStatus] = useState<LocaleSaveStatus>('idle');

  useEffect(() => {
    setLocaleState(initialLocale ? normalizeLocale(initialLocale) : loadLocalePreference(employeeId));
  }, [employeeId, initialLocale]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const setLocale = useCallback(
    (next: AppLocale) => {
      const normalized = normalizeLocale(next);
      setLocaleState(normalized);
      saveLocalePreferenceLocal(employeeId, normalized);
      if (!onPersistRemote) {
        setSaveStatus('local');
        return;
      }
      const result = onPersistRemote(normalized);
      if (result && typeof (result as Promise<boolean>).then === 'function') {
        setSaveStatus('saving');
        void (result as Promise<boolean>).then(
          (ok) => setSaveStatus(ok ? 'server' : 'local'),
          () => setSaveStatus('local')
        );
      } else {
        setSaveStatus('local');
      }
    },
    [employeeId, onPersistRemote]
  );

  const t = useCallback((key: TranslationKey) => translateKey(key, locale), [locale]);

  const value = useMemo(
    () => ({ locale, setLocale, saveStatus, t }),
    [locale, setLocale, saveStatus, t]
  );
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
};

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}
