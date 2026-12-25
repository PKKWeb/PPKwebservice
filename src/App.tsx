import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Sparkles } from 'lucide-react';
import type {
  AssistantConversation,
  AssistantMessage,
  AutomationRule,
  BeerTechLossAct,
  Client,
  CrmTask,
  DashboardPeriod,
  DiscountCardRecord,
  DiscountIdentificationMode,
  DiscountOutletConfig,
  EmployeeClassDefinition,
  EmployeeClassId,
  EmployeeSalaryConfig,
  EmployeeShiftCashRecord,
  ErpActivityLogEntry,
  FinanceOperation,
  FopEntityConfig,
  MonthlySalesPlan,
  NavScreenId,
  OneCExchangeLogEntry,
  Order,
  OrderStage,
  OutletDiscountRule,
  PayrollMonthlyCompliance,
  PosCartItem,
  PosPaymentMethod,
  PosReceipt,
  PrimaryInventoryDocument496,
  Product,
  ProductCategory,
  RetailOutlet,
  StoreTransfer,
  StoreTransferStage,
  Supplier,
  SystemErrorEntry,
  TradeLocationRegistry,
  TrashItemEntityType,
  TrashItemRecord,
  UserProfile,
  WarehouseReceipt,
  WarehouseShipment,
  ZReportRecord,
} from './types/crm';
import {
  enqueueOfflineItem,
  loadOfflineQueue,
  markOfflineAttemptFailed,
  removeOfflineItem,
  saveOfflineQueue,
  type PosOfflineQueueItem,
} from './utils/posOfflineQueue';
import type { TelegramScopeId } from './types/telegram';
import {
  SEED_AUTOMATIONS,
  SEED_CLIENTS,
  SEED_FINANCE_OPS,
  SEED_ORDERS,
  SEED_POS_RECEIPTS,
  SEED_PRODUCTS,
  SEED_RECEIPTS,
  SEED_SHIPMENTS,
  SEED_STORE_TRANSFERS,
  SEED_TASKS,
} from './data/seedData';
import {
  EMPLOYEE_CLASSES,
  SEED_EMPLOYEES,
  SEED_EMPLOYEE_ASSISTANTS,
} from './data/employeesData';
import { useTelegramChat } from './hooks/useTelegramChat';
import { computeTotalTelegramUnread } from './utils/telegramChatState';
import {
  applyShipmentStockTransfer,
  applyStoreTransferStock,
  calculatePosCartTotal,
  canAccessScreen,
  DEFAULT_USER_PROFILE,
  filterTasksForUserLocation,
  getDefaultScreenForUser,
  getEmployeeClassDef,
  getOrderProgressForStage,
  getStoreTransferStageLabel,
  resolvePosOutletForUser,
} from './utils/businessLogic';
import {
  DEFAULT_FOP_ENTITY_CONFIG,
  SEED_BEER_TECH_LOSS_ACTS,
  SEED_FORM496_DOCS,
  SEED_PAYROLL_MONTHS,
  SEED_TRADE_LOCATIONS,
  SEED_Z_REPORTS,
} from './data/fop3SeedData';
import {
  buildZReportFromReceipts,
  reconcileZReportWithBank,
} from './utils/fop3Accounting';
import {
  SEED_MONTHLY_SALES_PLANS,
  SEED_SHIFT_CASH_RECORDS,
} from './data/payrollSeedData';
import {
  SEED_DISCOUNT_CARDS,
  SEED_DISCOUNT_OUTLETS,
  SEED_DISCOUNT_RULES,
} from './data/discountSeedData';
import { canManageDiscounts } from './utils/discountLogic';
import {
  addEmployeeShiftOnServer,
  approveTechLossOnServer,
  archiveTransferToVaultOnServer,
  authenticateEmployee,
  createDiscountCardOnServer,
  createDiscountOutletOnServer,
  createDiscountRuleOnServer,
  createEmployeeOnServer,
  createZReportOnServer,
  deleteDiscountCardOnServer,
  deleteDiscountOutletOnServer,
  deleteDiscountRuleOnServer,
  exportLedgerTo1COnServer,
  fetchAuthSession,
  fetchDiscountStateFromServer,
  fetchErpLedgerState,
  fetchFop3StateFromServer,
  fetchMyPayrollFromServer,
  fetchStaffStateFromServer,
  fetchVaultVerificationRequestsFromServer,
  logErpActivityOnServer,
  logoutSession,
  reconcileZReportOnServer,
  recordPosSaleOnServer,
  resetErpOperationalDataOnServer,
  switchEmployeeOnServer,
  updateDiscountCardOnServer,
  updateDiscountOutletOnServer,
  updateDiscountRuleOnServer,
  updateEmployeeOnServer,
  updateFopConfigOnServer,
  fetchNotificationPrefsFromServer,
  saveNotificationPrefsOnServer,
  fetchLocalePrefFromServer,
  saveLocalePrefOnServer,
  upsertMonthlyPlanOnServer,
} from '../security/clientAuth';
import {
  DEFAULT_NOTIFICATION_PREFS,
  isWithinQuietHours,
  loadNotificationPrefs,
  playNotificationChime,
  saveNotificationPrefsLocal,
  sendBrowserNotification,
  type NotificationPreferences,
} from './utils/notificationPrefs';
import { LocaleProvider } from './contexts/LocaleContext';
import { loadLocalePreference, normalizeLocale, type AppLocale } from './utils/i18n';
import { OfflineIndicator } from './components/PWAInstallButton';
import { isSafeDocsLibPath } from './docslib/utils/safeReturnUrl';
import {
  addDaysIso,
  formatDateUkFromIso,
  formatShortUkFromIso,
  formatTimeUk,
  formatTodayShortUk,
  formatTodayUk,
  formatWeekdayShortDateUk,
  getPeriodBounds,
  getTodayIso,
  parseFlexibleDateToIso,
  type DateRangeIso,
} from './utils/dateUtils';
import { formatCurrencyUk } from './utils/formatters';
import { Sidebar } from './components/Sidebar';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import {
  DateRangeCalendarPopover,
  type CalendarDayStats,
} from './components/DateRangeCalendarPopover';
import { UserProfileModal } from './components/UserProfileModal';
import { useConfirm } from './components/ConfirmDialog';
import { ChunkErrorBoundary, ScreenFallback } from './components/ChunkFallback';
import { HomeScreen } from './screens/HomeScreen';
import { LoginScreen } from './screens/LoginScreen';

const OrdersScreen = lazy(() =>
  import('./screens/OrdersScreen').then((m) => ({ default: m.OrdersScreen }))
);
const OrderDetailScreen = lazy(() =>
  import('./screens/OrderDetailScreen').then((m) => ({ default: m.OrderDetailScreen }))
);
const TransfersScreen = lazy(() =>
  import('./screens/TransfersScreen').then((m) => ({ default: m.TransfersScreen }))
);
const ChatsScreen = lazy(() =>
  import('./screens/ChatsScreen').then((m) => ({ default: m.ChatsScreen }))
);
const WarehouseScreen = lazy(() =>
  import('./screens/WarehouseScreen').then((m) => ({ default: m.WarehouseScreen }))
);
const PosScreen = lazy(() =>
  import('./screens/PosScreen').then((m) => ({ default: m.PosScreen }))
);
const DiscountsScreen = lazy(() =>
  import('./screens/DiscountsScreen').then((m) => ({ default: m.DiscountsScreen }))
);
const FinanceScreen = lazy(() =>
  import('./screens/FinanceScreen').then((m) => ({ default: m.FinanceScreen }))
);
const VaultScreen = lazy(() =>
  import('./screens/VaultScreen').then((m) => ({ default: m.VaultScreen }))
);
const StaffScreen = lazy(() =>
  import('./screens/StaffScreen').then((m) => ({ default: m.StaffScreen }))
);
const TasksScreen = lazy(() =>
  import('./screens/TasksScreen').then((m) => ({ default: m.TasksScreen }))
);
const AssistantScreen = lazy(() =>
  import('./screens/AssistantScreen').then((m) => ({ default: m.AssistantScreen }))
);
const SettingsScreen = lazy(() =>
  import('./screens/SettingsScreen').then((m) => ({ default: m.SettingsScreen }))
);
const ClientsScreen = lazy(() =>
  import('./screens/ClientsAndCatalogScreens').then((m) => ({ default: m.ClientsScreen }))
);
const ErrorsScreen = lazy(() =>
  import('./screens/ClientsAndCatalogScreens').then((m) => ({ default: m.ErrorsScreen }))
);
const ProductsScreen = lazy(() =>
  import('./screens/ClientsAndCatalogScreens').then((m) => ({ default: m.ProductsScreen }))
);
const TrashScreen = lazy(() =>
  import('./screens/ClientsAndCatalogScreens').then((m) => ({ default: m.TrashScreen }))
);

const POS_STORAGE_KEY = 'pinta_pos_receipts_v2';
const THEME_STORAGE_KEY = 'pinta_dark_mode_v1';
const TRASH_STORAGE_KEY = 'pinta_trash_items_v1';
const CLIENTS_STORAGE_KEY = 'pinta_clients_v1';
const PRODUCTS_STORAGE_KEY = 'pinta_products_v1';
const SUPPLIERS_STORAGE_KEY = 'pinta_suppliers_v1';
const SYSTEM_ERRORS_STORAGE_KEY = 'pinta_system_errors_v1';
const ONEC_LOGS_STORAGE_KEY = 'pinta_1c_logs_v1';

const SEED_SUPPLIERS: Supplier[] = [
  {
    id: 'sup-1',
    name: 'ТОВ «Броварня Правда Дистрибуція»',
    edrpou: '40123456',
    contactName: 'Олександр Мельник',
    phone: '+38 (067) 412-30-11',
    email: 'orders@pravda-beer.example',
    category: 'Крафтове пиво та сидр',
    paymentTerms: 'Відтермінування 14 днів',
    active: true,
    notes: 'Щотижнева поставка кег 30/50 л, мінімум 5 кег.',
    createdAtIso: '2026-12-01',
  },
  {
    id: 'sup-2',
    name: 'ФОП Коваленко І.В. «Одеса Снек»',
    edrpou: '3124567890',
    contactName: 'Ірина Коваленко',
    phone: '+38 (050) 881-19-42',
    email: 'sales@odesasnack.example',
    category: 'Закуски, горішки, риба',
    paymentTerms: 'Відтермінування 7 днів',
    active: true,
    notes: 'Доставка у вівторок та п’ятницю до 11:00.',
    createdAtIso: '2026-12-05',
  },
  {
    id: 'sup-3',
    name: 'ТОВ «Пет-Тара Південь»',
    edrpou: '38990011',
    contactName: 'Сергій Бондар',
    phone: '+38 (093) 204-55-09',
    email: 'info@pettara.example',
    category: 'Тара (ПЕТ 0.5 / 1 / 2 л, кришки)',
    paymentTerms: 'Передоплата',
    active: true,
    notes: 'Передоплата за рахунком IBAN.',
    createdAtIso: '2026-12-10',
  },
];

const LazyDocsLibApp = lazy(() =>
  import('./docslib/DocsLibApp.tsx').then((m) => ({ default: m.DocsLibApp }))
);

interface AuthSessionUser {
  displayName: string;
  initial: string;
}

export default function App() {
  const confirm = useConfirm();
  const [classesMap, setClassesMap] =
    useState<Record<EmployeeClassId, EmployeeClassDefinition>>(EMPLOYEE_CLASSES);
  const [employees, setEmployees] = useState<UserProfile[]>(SEED_EMPLOYEES);

  const [userProfile, setUserProfile] = useState<UserProfile>(DEFAULT_USER_PROFILE);
  const [authUser, setAuthUser] = useState<AuthSessionUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [canSwitchEmployees, setCanSwitchEmployees] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<Record<string, boolean>>({});
  const [passwordRequired, setPasswordRequired] = useState(false);
  const [showDocsLib, setShowDocsLib] = useState(false);

  const [activeScreen, setActiveScreen] = useState<NavScreenId>(() =>
    getDefaultScreenForUser(DEFAULT_USER_PROFILE, EMPLOYEE_CLASSES)
  );
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [warehouseInitialTab, setWarehouseInitialTab] = useState<
    'stock' | 'shipments' | 'receipts' | 'inventory'
  >('stock');

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPreferences>(() => ({
    ...DEFAULT_NOTIFICATION_PREFS,
  }));
  const [localePref, setLocalePref] = useState<AppLocale>(() => loadLocalePreference('default'));

  // Domain state
  const [dashboardPeriod, setDashboardPeriod] = useState<DashboardPeriod>('quarter');
  const [customDateRange, setCustomDateRange] = useState<DateRangeIso | null>(null);
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const saved = localStorage.getItem(PRODUCTS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return SEED_PRODUCTS;
  });
  const [clients, setClients] = useState<Client[]>(() => {
    try {
      const saved = localStorage.getItem(CLIENTS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return SEED_CLIENTS;
  });
  const [suppliers, setSuppliers] = useState<Supplier[]>(() => {
    try {
      const saved = localStorage.getItem(SUPPLIERS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return SEED_SUPPLIERS;
  });
  const [systemErrors, setSystemErrors] = useState<SystemErrorEntry[]>(() => {
    try {
      const saved = localStorage.getItem(SYSTEM_ERRORS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });
  const [oneCLogs, setOneCLogs] = useState<OneCExchangeLogEntry[]>(() => {
    try {
      const saved = localStorage.getItem(ONEC_LOGS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });
  const [offlineQueue, setOfflineQueue] = useState<PosOfflineQueueItem[]>(() =>
    loadOfflineQueue()
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [orders, setOrders] = useState<Order[]>(SEED_ORDERS);
  const [transfers, setTransfers] = useState<StoreTransfer[]>(SEED_STORE_TRANSFERS);
  const [selectedTelegramScope, setSelectedTelegramScope] = useState<TelegramScopeId | undefined>(
    undefined
  );
  const [activeDialogId, setActiveDialogId] = useState<string | null>(null);
  const [shipments, setShipments] = useState<WarehouseShipment[]>(SEED_SHIPMENTS);
  const [receipts, setReceipts] = useState<WarehouseReceipt[]>(SEED_RECEIPTS);
  const [posReceipts, setPosReceipts] = useState<PosReceipt[]>(() => {
    try {
      const saved = localStorage.getItem(POS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return SEED_POS_RECEIPTS;
  });
  const [financeOps, setFinanceOps] = useState<FinanceOperation[]>(SEED_FINANCE_OPS);
  const [fopConfig, setFopConfig] = useState<FopEntityConfig>(DEFAULT_FOP_ENTITY_CONFIG);
  const [zReports, setZReports] = useState<ZReportRecord[]>(SEED_Z_REPORTS);
  const [tradeLocations, setTradeLocations] = useState<TradeLocationRegistry[]>(SEED_TRADE_LOCATIONS);
  const [payrollMonths, setPayrollMonths] = useState<PayrollMonthlyCompliance[]>(SEED_PAYROLL_MONTHS);
  const [form496Docs, setForm496Docs] = useState<PrimaryInventoryDocument496[]>(SEED_FORM496_DOCS);
  const [techLossActs, setTechLossActs] = useState<BeerTechLossAct[]>(SEED_BEER_TECH_LOSS_ACTS);
  const [monthlyPlans, setMonthlyPlans] = useState<MonthlySalesPlan[]>(SEED_MONTHLY_SALES_PLANS);
  const [shiftRecords, setShiftRecords] = useState<EmployeeShiftCashRecord[]>(SEED_SHIFT_CASH_RECORDS);
  const [discountOutlets, setDiscountOutlets] =
    useState<DiscountOutletConfig[]>(SEED_DISCOUNT_OUTLETS);
  const [discountRules, setDiscountRules] = useState<OutletDiscountRule[]>(SEED_DISCOUNT_RULES);
  const [discountCards, setDiscountCards] = useState<DiscountCardRecord[]>(SEED_DISCOUNT_CARDS);
  const [myOutletActualsByMonth, setMyOutletActualsByMonth] = useState<
    Record<string, Record<RetailOutlet, number>> | undefined
  >(undefined);
  const [activityLogs, setActivityLogs] = useState<ErpActivityLogEntry[]>([]);
  const [dbRefreshKey, setDbRefreshKey] = useState(0);
  const [tasks, setTasks] = useState<CrmTask[]>(SEED_TASKS);
  const [trashItems, setTrashItems] = useState<TrashItemRecord[]>(() => {
    try {
      const saved = localStorage.getItem(TRASH_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });
  const [assistantsByEmployee, setAssistantsByEmployee] =
    useState<Record<string, AssistantConversation[]>>(SEED_EMPLOYEE_ASSISTANTS);
  const [automationRules, setAutomationRules] = useState<AutomationRule[]>(SEED_AUTOMATIONS);
  const [masterAutomationEnabled, setMasterAutomationEnabled] = useState(true);
  const [clockNow, setClockNow] = useState<Date>(() => new Date());
  const [headerCalendarAnchor, setHeaderCalendarAnchor] = useState<'left' | 'right' | null>(null);
  const headerLeftCalRef = useRef<HTMLButtonElement>(null);
  const headerRightCalRef = useRef<HTMLButtonElement>(null);

  const activeClassDef = getEmployeeClassDef(userProfile.classId, classesMap);
  const allowedScreens = activeClassDef.allowedScreens;
  const effectiveScreen: NavScreenId = canAccessScreen(
    userProfile.classId,
    activeScreen,
    classesMap
  )
    ? activeScreen
    : 'home';

  const currentEmployeeAssistantConvs =
    assistantsByEmployee[userProfile.employeeId] ?? assistantsByEmployee['emp-1'] ?? [];

  useEffect(() => {
    const empId = userProfile.employeeId || 'default';
    setNotificationPrefs(loadNotificationPrefs(empId));
    setLocalePref(loadLocalePreference(empId));
    if (!authUser) return;
    let cancelled = false;
    void fetchNotificationPrefsFromServer().then((serverPrefs) => {
      if (cancelled || !serverPrefs) return;
      setNotificationPrefs(serverPrefs);
      saveNotificationPrefsLocal(empId, serverPrefs);
    });
    void fetchLocalePrefFromServer().then((serverLocale) => {
      if (cancelled || !serverLocale) return;
      setLocalePref(normalizeLocale(serverLocale));
    });
    return () => {
      cancelled = true;
    };
  }, [userProfile.employeeId, authUser]);

  const handlePersistLocaleRemote = useCallback(
    async (nextLocale: AppLocale): Promise<boolean> => {
      const normalized = normalizeLocale(nextLocale);
      setLocalePref(normalized);
      if (!authUser) return false;
      const res = await saveLocalePrefOnServer(normalized);
      return res.ok;
    },
    [authUser]
  );

  const handleSaveNotificationPrefs = useCallback(
    async (
      next: Omit<NotificationPreferences, 'updatedAtIso'>
    ): Promise<{ ok: boolean; message: string; data?: NotificationPreferences }> => {
      const empId = userProfile.employeeId || 'default';
      const localRecord: NotificationPreferences = {
        ...next,
        updatedAtIso: new Date().toISOString(),
      };
      setNotificationPrefs(localRecord);
      saveNotificationPrefsLocal(empId, localRecord);
      const res = await saveNotificationPrefsOnServer(next);
      if (res.ok) {
        setNotificationPrefs(res.data);
        saveNotificationPrefsLocal(empId, res.data);
        return { ok: true, message: 'Налаштування сповіщень збережено на сервері', data: res.data };
      }
      return {
        ok: true,
        message: `Збережено локально (${res.message})`,
        data: localRecord,
      };
    },
    [userProfile.employeeId]
  );

  const notificationPrefsRef = useRef<NotificationPreferences>(notificationPrefs);
  useEffect(() => {
    notificationPrefsRef.current = notificationPrefs;
  }, [notificationPrefs]);

  const [vaultPendingCount, setVaultPendingCount] = useState(0);
  const seenVaultReqIdsRef = useRef<Set<string> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 2800);
    const prefs = notificationPrefsRef.current;
    const lower = msg.toLowerCase();
    const isErr = lower.includes('помилк') || lower.includes('заборонен') || lower.includes('не вдалося');
    if (prefs.soundEnabled && !isWithinQuietHours(prefs)) {
      if (isErr || lower.includes('створено') || lower.includes('прийнято')) {
        playNotificationChime(prefs.soundVolume, isErr ? 'warning' : 'info');
      }
    }
    if (isErr && prefs.notifySystemError) {
      sendBrowserNotification('Пивна Кают Компанія — Помилка', msg, prefs, { tag: 'pkk-error' });
    }
  }, []);

  const refreshVaultVerificationBadge = useCallback(async () => {
    if (
      !authUser ||
      authChecking ||
      (userProfile.classId !== 'owner' && userProfile.classId !== 'accountant')
    ) {
      setVaultPendingCount(0);
      return;
    }
    const res = await fetchVaultVerificationRequestsFromServer('pending');
    if (!res) return;
    setVaultPendingCount(res.pendingCount);
    const currentIds = new Set(res.requests.map((r) => r.id));
    if (seenVaultReqIdsRef.current === null) {
      seenVaultReqIdsRef.current = currentIds;
      return;
    }
    const newlyArrived = res.requests.filter((r) => !seenVaultReqIdsRef.current!.has(r.id));
    seenVaultReqIdsRef.current = currentIds;
    if (newlyArrived.length > 0 && userProfile.classId === 'owner') {
      const first = newlyArrived[0];
      showToast(
        newlyArrived.length === 1
          ? `Новий запит на верифікацію: ${first.docTitle}`
          : `Нові запити на верифікацію власника: +${newlyArrived.length}`
      );
    }
  }, [authUser, authChecking, userProfile.classId, showToast]);

  useEffect(() => {
    seenVaultReqIdsRef.current = null;
    void refreshVaultVerificationBadge();
    if (
      !authUser ||
      authChecking ||
      (userProfile.classId !== 'owner' && userProfile.classId !== 'accountant')
    ) {
      return;
    }
    const timer = setInterval(() => {
      void refreshVaultVerificationBadge();
    }, 15000);
    return () => clearInterval(timer);
  }, [authUser, authChecking, userProfile.classId, refreshVaultVerificationBadge]);

  useEffect(() => {
    try {
      localStorage.setItem(TRASH_STORAGE_KEY, JSON.stringify(trashItems));
    } catch {
      // Ignore storage errors
    }
  }, [trashItems]);

  useEffect(() => {
    try {
      localStorage.setItem(CLIENTS_STORAGE_KEY, JSON.stringify(clients));
    } catch {
      // Ignore storage errors
    }
  }, [clients]);

  useEffect(() => {
    try {
      localStorage.setItem(PRODUCTS_STORAGE_KEY, JSON.stringify(products));
    } catch {
      // Ignore storage errors
    }
  }, [products]);

  useEffect(() => {
    try {
      localStorage.setItem(SUPPLIERS_STORAGE_KEY, JSON.stringify(suppliers));
    } catch {
      // Ignore storage errors
    }
  }, [suppliers]);

  useEffect(() => {
    try {
      localStorage.setItem(SYSTEM_ERRORS_STORAGE_KEY, JSON.stringify(systemErrors));
    } catch {
      // Ignore storage errors
    }
  }, [systemErrors]);

  useEffect(() => {
    try {
      localStorage.setItem(ONEC_LOGS_STORAGE_KEY, JSON.stringify(oneCLogs));
    } catch {
      // Ignore storage errors
    }
  }, [oneCLogs]);

  useEffect(() => {
    saveOfflineQueue(offlineQueue);
  }, [offlineQueue]);

  const pushSystemError = useCallback(
    (
      source: SystemErrorEntry['source'],
      severity: SystemErrorEntry['severity'],
      title: string,
      message?: string
    ) => {
      const entry: SystemErrorEntry = {
        id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestampIso: new Date().toISOString(),
        source,
        severity,
        title,
        message: message ?? title,
      };
      setSystemErrors((prev) => [entry, ...prev].slice(0, 100));
    },
    []
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => {
      setIsOnline(false);
      pushSystemError(
        'pos_sync',
        'warning',
        'Втрачено з’єднання з інтернетом',
        'Нові чеки POS зберігаються в локальну офлайн-чергу до відновлення зв’язку.'
      );
    };
    const handleWindowError = (event: ErrorEvent) => {
      if (!event.message) return;
      pushSystemError('runtime', 'error', event.message, event.filename);
    };
    const handleRejection = (event: PromiseRejectionEvent) => {
      const reason =
        event.reason instanceof Error ? event.reason.message : String(event.reason ?? '');
      if (!reason) return;
      pushSystemError('runtime', 'error', `Необроблений запит: ${reason}`);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('error', handleWindowError);
    window.addEventListener('unhandledrejection', handleRejection);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('error', handleWindowError);
      window.removeEventListener('unhandledrejection', handleRejection);
    };
  }, [pushSystemError]);

  // Reset owner Telegram scope selection when switching active employee
  useEffect(() => {
    setSelectedTelegramScope(undefined);
    setActiveDialogId(null);
  }, [userProfile.employeeId]);

  const telegramChat = useTelegramChat({
    authenticated: Boolean(authUser) && !showDocsLib,
    currentEmployeeId: userProfile.employeeId,
    selectedScopeId: userProfile.classId === 'owner' ? selectedTelegramScope : undefined,
    activeDialogId,
    isChatsScreenOpen: !showDocsLib && effectiveScreen === 'chats',
    onError: showToast,
  });

  // Ensure active Telegram dialog stays valid and mark read when viewing it
  useEffect(() => {
    if (telegramChat.dialogs.length === 0) {
      if (activeDialogId !== null) setActiveDialogId(null);
      return;
    }
    const active = telegramChat.dialogs.find((d) => d.id === activeDialogId);
    if (!active) {
      setActiveDialogId(telegramChat.dialogs[0].id);
      return;
    }
    if (effectiveScreen === 'chats' && active.unreadCount > 0) {
      void telegramChat.markDialogRead(active.id);
    }
  }, [activeDialogId, effectiveScreen, telegramChat.dialogs, telegramChat.markDialogRead]);

  // Dark mode sync
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, String(darkMode));
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  // Persist offline POS receipts
  useEffect(() => {
    try {
      localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(posReceipts));
    } catch {
      // Ignore storage quota errors
    }
  }, [posReceipts]);

  // Live clock tick (every 30s)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockNow(new Date());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const refreshLedgerFromServer = useCallback(async () => {
    const [ledger, fop3State] = await Promise.all([
      fetchErpLedgerState(),
      fetchFop3StateFromServer(),
    ]);
    if (ledger) {
      if (ledger.databaseConfigured || ledger.posReceipts.length > 0) {
        setPosReceipts(ledger.posReceipts);
      }
      setFinanceOps(ledger.financeOperations);
      setActivityLogs(ledger.logs);
      setDbRefreshKey((k) => k + 1);
    }
    if (fop3State) {
      setFopConfig(fop3State.fopConfig);
      setZReports(fop3State.zReports);
      setTradeLocations(fop3State.locations);
      setPayrollMonths(fop3State.payrolls);
      setForm496Docs(fop3State.form496Docs);
      setTechLossActs(fop3State.techLossActs);
    }
  }, []);

  const appendLocalAndServerLog = useCallback(
    (
      eventType: string,
      summary: string,
      extra?: { outlet?: string; receiptId?: string; transactionId?: string }
    ) => {
      const entry: ErpActivityLogEntry = {
        logId: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAtIso: new Date().toISOString(),
        actorType: 'employee',
        actorId: userProfile.employeeId,
        employeeId: userProfile.employeeId,
        shiftId: null,
        eventType,
        summary,
        outletId: extra?.outlet ?? null,
        receiptId: extra?.receiptId ?? null,
        transactionId: extra?.transactionId ?? null,
      };
      setActivityLogs((prev) => [entry, ...prev]);
      setDbRefreshKey((k) => k + 1);
      void logErpActivityOnServer({
        eventType,
        summary,
        outlet: extra?.outlet,
        receiptId: extra?.receiptId,
        transactionId: extra?.transactionId,
      });
    },
    [userProfile.employeeId]
  );

  // Hydrate server-verified HttpOnly session on initial load
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const session = await fetchAuthSession();
        if (cancelled) return;
        setPasswordStatus(session.passwordStatus);
        setPasswordRequired(session.passwordRequired);
        if (session.authenticated && session.user) {
          const nextParam = new URLSearchParams(window.location.search).get('next');
          if (isSafeDocsLibPath(nextParam)) {
            window.history.replaceState({}, '', nextParam);
            setUserProfile(session.user);
            setAuthUser({
              displayName: session.user.displayName,
              initial: session.user.initial,
            });
            setShowDocsLib(true);
            setAuthChecking(false);
            return;
          }
          setUserProfile(session.user);
          setAuthUser({
            displayName: session.user.displayName,
            initial: session.user.initial,
          });
          setCanSwitchEmployees(session.canSwitchEmployees);
          setActiveScreen(getDefaultScreenForUser(session.user, EMPLOYEE_CLASSES));
        }
      } finally {
        if (!cancelled) {
          setAuthChecking(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Hydrate PostgreSQL receipts, transactions, and activity logs once authenticated
  useEffect(() => {
    if (!authUser || showDocsLib) return;
    void refreshLedgerFromServer();
  }, [authUser, showDocsLib, refreshLedgerFromServer]);

  // Hydrate staff payroll & monthly sales plans from server according to RBAC scope
  const refreshStaffPayrollFromServer = useCallback(async () => {
    if (!authUser) return;
    if (userProfile.classId === 'owner' || userProfile.classId === 'manager') {
      const staffState = await fetchStaffStateFromServer();
      if (staffState) {
        setEmployees(staffState.employees);
        setMonthlyPlans(staffState.monthlyPlans);
        setShiftRecords(staffState.shiftRecords);
        setMyOutletActualsByMonth(undefined);
        const refreshedSelf = staffState.employees.find(
          (e) => e.employeeId === userProfile.employeeId
        );
        if (refreshedSelf) {
          setUserProfile(refreshedSelf);
        }
      }
    } else {
      const myPayroll = await fetchMyPayrollFromServer();
      if (myPayroll) {
        setMonthlyPlans(myPayroll.monthlyPlans);
        setShiftRecords(myPayroll.shiftRecords);
        setMyOutletActualsByMonth(myPayroll.outletActualsByMonth);
        setUserProfile(myPayroll.employee);
      }
    }
  }, [authUser, userProfile.classId, userProfile.employeeId]);

  useEffect(() => {
    if (!authUser || showDocsLib) return;
    void refreshStaffPayrollFromServer();
  }, [authUser, showDocsLib, userProfile.employeeId, userProfile.classId, refreshStaffPayrollFromServer]);

  const refreshDiscountsFromServer = useCallback(async () => {
    if (!authUser) return;
    const state = await fetchDiscountStateFromServer();
    if (state) {
      setDiscountOutlets(state.outlets);
      setDiscountRules(state.rules);
      setDiscountCards(state.cards);
    }
  }, [authUser]);

  useEffect(() => {
    if (!authUser || showDocsLib) return;
    void refreshDiscountsFromServer();
  }, [authUser, showDocsLib, userProfile.employeeId, userProfile.classId, refreshDiscountsFromServer]);

  const handleAddDiscountOutlet = useCallback(
    async (payload: { outletName: string; address?: string; enabled?: boolean }) => {
      if (!canManageDiscounts(userProfile.classId)) {
        return { ok: false, message: 'Доступ лише для Власника та Керівника.' };
      }
      const res = await createDiscountOutletOnServer(payload);
      if (!res.ok) return { ok: false, message: res.message };
      setDiscountOutlets((prev) => [...prev, res.data]);
      showToast(`Точку «${res.data.outletName}» додано до дисконтів`);
      return { ok: true };
    },
    [userProfile.classId, showToast]
  );

  const handleToggleDiscountOutlet = useCallback(
    async (outletId: string, nextEnabled: boolean) => {
      const res = await updateDiscountOutletOnServer(outletId, { enabled: nextEnabled });
      if (!res.ok) {
        showToast(res.message);
        return;
      }
      setDiscountOutlets((prev) => prev.map((o) => (o.id === outletId ? res.data : o)));
      showToast(
        nextEnabled
          ? `Дисконт на точці «${res.data.outletName}» увімкнено`
          : `Дисконт на точці «${res.data.outletName}» вимкнено`
      );
    },
    [showToast]
  );

  const handleDeleteDiscountOutlet = useCallback(
    async (outletId: string) => {
      const res = await deleteDiscountOutletOnServer(outletId);
      if (!res.ok) {
        showToast(res.message);
        return;
      }
      setDiscountOutlets((prev) => prev.filter((o) => o.id !== outletId));
      setDiscountRules((prev) => prev.filter((r) => r.outletId !== outletId));
      showToast('Точку видалено зі списку дисконтів');
    },
    [showToast]
  );

  const handleAddDiscountRule = useCallback(
    async (payload: {
      outletId: string;
      title: string;
      discountPercent: number;
      categories: ProductCategory[];
      identificationModes: DiscountIdentificationMode[];
      minReceiptAmountUah: number;
      validFromIso?: string;
      validToIso?: string;
      conditionsText?: string;
    }) => {
      if (!canManageDiscounts(userProfile.classId)) {
        return { ok: false, message: 'Доступ лише для Власника та Керівника.' };
      }
      const res = await createDiscountRuleOnServer(payload);
      if (!res.ok) return { ok: false, message: res.message };
      setDiscountRules((prev) => [res.data, ...prev]);
      showToast(`Додано дисконт ${res.data.discountPercent}% для ${res.data.outletName}`);
      return { ok: true };
    },
    [userProfile.classId, showToast]
  );

  const handleToggleDiscountRule = useCallback(
    async (ruleId: string, nextEnabled: boolean) => {
      const res = await updateDiscountRuleOnServer(ruleId, { enabled: nextEnabled });
      if (!res.ok) {
        showToast(res.message);
        return;
      }
      setDiscountRules((prev) => prev.map((r) => (r.id === ruleId ? res.data : r)));
    },
    [showToast]
  );

  const handleDeleteDiscountRule = useCallback(
    async (ruleId: string) => {
      const res = await deleteDiscountRuleOnServer(ruleId);
      if (!res.ok) {
        showToast(res.message);
        return;
      }
      setDiscountRules((prev) => prev.filter((r) => r.id !== ruleId));
      showToast('Дисконт видалено');
    },
    [showToast]
  );

  const handleAddDiscountCard = useCallback(
    async (payload: {
      holderName: string;
      phone: string;
      cardNumber: string;
      barcode: string;
      tierLabel?: string;
      preferredOutlet?: string;
    }) => {
      if (!canManageDiscounts(userProfile.classId)) {
        return { ok: false, message: 'Доступ лише для Власника та Керівника.' };
      }
      const res = await createDiscountCardOnServer(payload);
      if (!res.ok) return { ok: false, message: res.message };
      setDiscountCards((prev) => [res.data, ...prev]);
      showToast(`Картку ${res.data.cardNumber} зареєстровано`);
      return { ok: true };
    },
    [userProfile.classId, showToast]
  );

  const handleToggleDiscountCard = useCallback(
    async (cardId: string, nextActive: boolean) => {
      const res = await updateDiscountCardOnServer(cardId, { active: nextActive });
      if (!res.ok) {
        showToast(res.message);
        return;
      }
      setDiscountCards((prev) => prev.map((c) => (c.id === cardId ? res.data : c)));
    },
    [showToast]
  );

  const handleDeleteDiscountCard = useCallback(
    async (cardId: string) => {
      const res = await deleteDiscountCardOnServer(cardId);
      if (!res.ok) {
        showToast(res.message);
        return;
      }
      setDiscountCards((prev) => prev.filter((c) => c.id !== cardId));
      showToast('Дисконтну картку видалено');
    },
    [showToast]
  );

  const handleCreateEmployee = useCallback(
    async (payload: {
      fullName: string;
      displayName?: string;
      classId: EmployeeClassId;
      position: string;
      department?: string;
      email: string;
      phone: string;
      telegram?: string;
      primaryOutlet: string;
      assignedOutlet?: RetailOutlet;
      workSchedule?: string;
      salaryConfig: EmployeeSalaryConfig;
    }) => {
      const res = await createEmployeeOnServer(payload);
      if (!res.ok) return { ok: false, message: res.message };
      setEmployees((prev) => [...prev, res.data]);
      appendLocalAndServerLog(
        'STAFF_EMPLOYEE_CREATED',
        `Додано працівника ${res.data.fullName} (${res.data.position}, ставка ${res.data.salaryConfig.baseRateUah} → ${res.data.salaryConfig.planBonusRateUah} грн)`
      );
      return { ok: true };
    },
    [appendLocalAndServerLog]
  );

  const handleUpdateEmployee = useCallback(
    async (
      employeeId: string,
      payload: {
        fullName?: string;
        displayName?: string;
        classId?: EmployeeClassId;
        position?: string;
        department?: string;
        email?: string;
        phone?: string;
        telegram?: string;
        primaryOutlet?: string;
        assignedOutlet?: RetailOutlet | null;
        workSchedule?: string;
        shiftStatus?: 'На зміні' | 'У виїзді' | 'Поза офісом';
        salaryConfig?: EmployeeSalaryConfig;
      }
    ) => {
      const res = await updateEmployeeOnServer(employeeId, payload);
      if (!res.ok) return { ok: false, message: res.message };
      setEmployees((prev) =>
        prev.map((e) => (e.employeeId === employeeId ? res.data : e))
      );
      if (userProfile.employeeId === employeeId) {
        setUserProfile(res.data);
      }
      appendLocalAndServerLog(
        'STAFF_EMPLOYEE_UPDATED',
        `Оновлено профіль/ставку ${res.data.fullName} (${res.data.salaryConfig.baseRateUah} → ${res.data.salaryConfig.planBonusRateUah} грн, ${res.data.salaryConfig.shiftCommissionPct}%)`
      );
      return { ok: true };
    },
    [appendLocalAndServerLog, userProfile.employeeId]
  );

  const handleUpsertMonthlyPlan = useCallback(
    async (
      monthIso: string,
      payload: {
        outletTargetsUah: Record<RetailOutlet, number>;
        networkTargetCashUah?: number;
        note?: string;
      }
    ) => {
      const res = await upsertMonthlyPlanOnServer(monthIso, payload);
      if (!res.ok) return { ok: false, message: res.message };
      setMonthlyPlans((prev) => {
        const idx = prev.findIndex((p) => p.monthIso === monthIso);
        if (idx >= 0) {
          return prev.map((p) => (p.monthIso === monthIso ? res.data : p));
        }
        return [...prev, res.data].sort((a, b) => a.monthIso.localeCompare(b.monthIso));
      });
      appendLocalAndServerLog(
        'PAYROLL_PLAN_UPDATED',
        `Оновлено план на ${res.data.monthLabel}: ${res.data.networkTargetCashUah} грн по мережі`
      );
      return { ok: true };
    },
    [appendLocalAndServerLog]
  );

  const handleAddShiftRecord = useCallback(
    async (payload: {
      employeeId: string;
      shiftDateIso: string;
      outlet: RetailOutlet | 'Головний склад' | 'Офіс · Усі точки';
      cashRegisterTotalUah: number;
      receiptsCount: number;
      note?: string;
    }) => {
      const res = await addEmployeeShiftOnServer(payload);
      if (!res.ok) return { ok: false, message: res.message };
      setShiftRecords((prev) => [...prev, res.data]);
      appendLocalAndServerLog(
        'PAYROLL_SHIFT_ADDED',
        `Додано зміну ${res.data.shiftDateIso} (${res.data.cashRegisterTotalUah} грн) для працівника ${res.data.employeeId}`
      );
      return { ok: true };
    },
    [appendLocalAndServerLog]
  );

  // Ctrl+K / Cmd+K global search shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const applyAuthenticatedProfile = (profile: UserProfile, allowSwitch: boolean) => {
    setUserProfile(profile);
    setAuthUser({
      displayName: profile.displayName,
      initial: profile.initial,
    });
    setCanSwitchEmployees(allowSwitch);
  };

  const handleLogin = async (payload: {
    mode: 'login' | 'setup';
    login: string;
    password: string;
    rememberSession: boolean;
    initialScreen: NavScreenId;
    selectedEmployeeId?: string;
  }): Promise<{ ok: boolean; errorMessage?: string }> => {
    const result = await authenticateEmployee({
      mode: payload.mode,
      login: payload.login,
      password: payload.password,
      rememberSession: payload.rememberSession,
      selectedEmployeeId: payload.selectedEmployeeId,
    });

    if (!result.ok) {
      return { ok: false, errorMessage: result.message };
    }
    if (!result.session.user) {
      return { ok: false, errorMessage: 'Не вдалося завантажити профіль сесії.' };
    }

    const nextProfile = result.session.user;
    setPasswordStatus(result.session.passwordStatus);
    setPasswordRequired(result.session.passwordRequired);
    applyAuthenticatedProfile(nextProfile, result.session.canSwitchEmployees);

    const targetScreen =
      nextProfile.classId === 'cashier'
        ? getDefaultScreenForUser(nextProfile, classesMap)
        : canAccessScreen(nextProfile.classId, payload.initialScreen, classesMap)
        ? payload.initialScreen
        : getDefaultScreenForUser(nextProfile, classesMap);
    setActiveScreen(targetScreen);
    setSelectedOrderId(null);
    if (targetScreen === 'warehouse') {
      setWarehouseInitialTab('stock');
    }
    const nextParam = new URLSearchParams(window.location.search).get('next');
    if (isSafeDocsLibPath(nextParam)) {
      window.history.replaceState({}, '', nextParam);
      setShowDocsLib(true);
      return { ok: true };
    }
    const nextCls = getEmployeeClassDef(nextProfile.classId, classesMap);
    showToast(`Вітаємо, ${nextProfile.displayName} · ${nextCls.shortName}`);
    return { ok: true };
  };

  const handleLogout = async () => {
    const ok = await confirm({
      title: 'Вийти з облікового запису?',
      message:
        'Поточну сесію буде завершено. Незбережені чернетки у відкритих формах можуть бути втрачені.',
      confirmLabel: 'Вийти',
      cancelLabel: 'Залишитися',
      tone: 'warning',
      details: [`Користувач: ${userProfile.fullName}`],
    });
    if (!ok) return;
    try {
      await logoutSession();
      const latest = await fetchAuthSession();
      setPasswordStatus(latest.passwordStatus);
      setPasswordRequired(latest.passwordRequired);
    } catch {
      // Clear local UI state regardless of network failure
    }
    setAuthUser(null);
    setCanSwitchEmployees(false);
    setMobileMenuOpen(false);
    setSearchOpen(false);
    setProfileOpen(false);
  };

  const handleSwitchEmployee = async (employeeId: string) => {
    if (!canSwitchEmployees) {
      showToast('Перемикання співробітників доступне лише власнику');
      return;
    }

    const result = await switchEmployeeOnServer(employeeId);
    if (!result.ok || !result.session.user) {
      showToast(result.ok ? 'Помилка перемикання профілю' : result.message);
      return;
    }

    const nextEmp = result.session.user;
    applyAuthenticatedProfile(nextEmp, result.session.canSwitchEmployees);
    setSelectedOrderId(null);

    const nextDefault = getDefaultScreenForUser(nextEmp, classesMap);
    setActiveScreen(nextDefault);

    const cls = getEmployeeClassDef(nextEmp.classId, classesMap);
    const outletTag = nextEmp.assignedOutlet ? ` · ${nextEmp.assignedOutlet}` : '';
    showToast(`Активний акаунт: ${nextEmp.displayName} (${cls.shortName}${outletTag})`);
  };

  const handleSaveProfile = (updated: UserProfile) => {
    // Role, classId, employeeId, and accessLevel remain locked to server-verified identity
    const safeUpdated: UserProfile = {
      ...updated,
      employeeId: userProfile.employeeId,
      classId: userProfile.classId,
      accessLevel: userProfile.accessLevel,
      assignedOutlet: userProfile.assignedOutlet,
    };
    setUserProfile(safeUpdated);
    setEmployees((prev) =>
      prev.map((e) => (e.employeeId === safeUpdated.employeeId ? safeUpdated : e))
    );
    setAuthUser({
      displayName: safeUpdated.displayName,
      initial: safeUpdated.initial,
    });
    showToast('Профіль користувача збережено');
  };

  const handleSelectScreen = (screen: NavScreenId) => {
    if (!canAccessScreen(userProfile.classId, screen, classesMap)) {
      showToast(`Розділ недоступний для класу «${activeClassDef.shortName}»`);
      return;
    }
    setActiveScreen(screen);
    setSelectedOrderId(null);
    if (screen === 'warehouse') {
      setWarehouseInitialTab('stock');
    }
  };

  const handleOpenMyTelegramChat = () => {
    handleSelectScreen('chats');
  };

  const handleOpenEmployeeChat = (targetIdOrEmployeeId: string) => {
    const normalizedEmpId = targetIdOrEmployeeId.startsWith('tg-')
      ? targetIdOrEmployeeId.slice(3)
      : targetIdOrEmployeeId;
    const emp = employees.find((e) => e.employeeId === normalizedEmpId);
    if (emp?.telegram) {
      const targetUsername = emp.telegram.toLowerCase();
      const matched = telegramChat.dialogs.find(
        (d) => d.username && d.username.toLowerCase() === targetUsername
      );
      if (matched) {
        setActiveDialogId(matched.id);
        void telegramChat.markDialogRead(matched.id);
      }
    }
    handleSelectScreen('chats');
  };

  const handleToggleClassScreen = (classId: EmployeeClassId, screen: NavScreenId) => {
    if (classId === 'owner' || screen === 'home') return;
    setClassesMap((prev) => {
      const target = prev[classId];
      const exists = target.allowedScreens.includes(screen);
      const nextScreens = exists
        ? target.allowedScreens.filter((s) => s !== screen)
        : [...target.allowedScreens, screen];
      return {
        ...prev,
        [classId]: {
          ...target,
          allowedScreens: nextScreens,
        },
      };
    });
    showToast('Права доступу класу оновлено');
  };

  const handleOpenOrder = (orderId: string) => {
    if (!canAccessScreen(userProfile.classId, 'orders', classesMap)) return;
    setActiveScreen('orders');
    setSelectedOrderId(orderId);
  };

  const handleOrderStageChange = (orderId: string, stage: OrderStage) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? { ...o, stage, progress: getOrderProgressForStage(stage) }
          : o
      )
    );
    showToast('Етап замовлення оновлено');
  };

  const handleUpdateOrdersKanban = (nextOrders: Order[], movedStageLabel?: string) => {
    setOrders(nextOrders);
    if (movedStageLabel) {
      showToast(`Етап замовлення: «${movedStageLabel}»`);
    }
  };

  const handleUpdateTransfersKanban = (
    nextTransfers: StoreTransfer[],
    movedStageLabel?: string
  ) => {
    let newlyReceived: StoreTransfer | null = null;
    const prevStageById = new Map(transfers.map((t) => [t.id, t.stage]));
    const synced = nextTransfers.map((tr) => {
      if (tr.stage === 'received' && !tr.stockApplied) {
        newlyReceived = tr;
        return { ...tr, stockApplied: true };
      }
      return tr;
    });
    for (const tr of synced) {
      const prevStage = prevStageById.get(tr.id);
      if (
        prevStage !== tr.stage &&
        (tr.stage === 'in_transit' || tr.stage === 'received')
      ) {
        void archiveTransferToVaultOnServer(tr);
      }
    }
    if (newlyReceived) {
      const receivedTr = newlyReceived as StoreTransfer;
      setProducts((prev) => applyStoreTransferStock(prev, receivedTr));
      appendLocalAndServerLog(
        'STORE_TRANSFER_RECEIVED',
        `Прийнято переміщення ${receivedTr.number} (${receivedTr.fromOutlet} → ${receivedTr.toOutlet})`
      );
    }
    setTransfers(synced);
    if (newlyReceived) {
      const receivedTr = newlyReceived as StoreTransfer;
      showToast(`Переміщення ${receivedTr.number} прийнято · залишки перенесено та збережено в Е-Архів`);
    } else if (movedStageLabel) {
      showToast(`Переміщення: «${movedStageLabel}»`);
    }
  };

  const handleUpdateTasksKanban = (nextTasks: CrmTask[], movedColLabel?: string) => {
    setTasks(nextTasks);
    if (movedColLabel) {
      showToast(`Задачу перенесено: «${movedColLabel}»`);
    }
  };

  const handleUpdateShipmentsKanban = (
    nextShipments: WarehouseShipment[],
    movedStageLabel?: string
  ) => {
    setShipments(nextShipments);
    if (movedStageLabel) {
      showToast(`Статус відвантаження: «${movedStageLabel}»`);
    }
  };

  const handleAddOrderComment = (orderId: string, text: string) => {
    const stamp = `${formatTodayShortUk()} · ${formatTimeUk()}`;
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              comments: [
                ...o.comments,
                {
                  id: `cm-${Date.now()}`,
                  author: `${userProfile.displayName} (${activeClassDef.shortName})`,
                  text,
                  timestamp: stamp,
                },
              ],
            }
          : o
      )
    );
  };

  const handleToggleOrderPaid = (orderId: string) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              paymentStatus: o.paymentStatus === 'paid' ? 'unpaid' : 'paid',
              debtAmount: o.paymentStatus === 'paid' ? o.amount : 0,
            }
          : o
      )
    );
  };

  const handleAdvanceTransferStage = async (
    transferId: string,
    nextStage: StoreTransferStage
  ) => {
    const target = transfers.find((t) => t.id === transferId);
    if (!target) return;
    if (nextStage === 'received' && !target.stockApplied) {
      const ok = await confirm({
        title: `Прийняти переміщення ${target.number}?`,
        message:
          'Товарні залишки будуть остаточно списані з точки відправлення та зараховані на точку отримання, а документ автоматично заархівовано у WORM Е-Архіві.',
        confirmLabel: 'Прийняти і списати залишки',
        cancelLabel: 'Скасувати',
        tone: 'warning',
        irreversible: true,
        details: [
          `Маршрут: ${target.fromOutlet} → ${target.toOutlet}`,
          `Позицій у накладній: ${target.items.length}`,
          `Отримувач: ${userProfile.fullName}`,
        ],
      });
      if (!ok) return;
      const updatedTarget: StoreTransfer = { ...target, stage: 'received', stockApplied: true };
      setProducts((prev) => applyStoreTransferStock(prev, target));
      setTransfers((prev) =>
        prev.map((t) =>
          t.id === transferId ? updatedTarget : t
        )
      );
      void archiveTransferToVaultOnServer(updatedTarget);
      appendLocalAndServerLog(
        'STORE_TRANSFER_RECEIVED',
        `Прийнято переміщення ${target.number} (${target.fromOutlet} → ${target.toOutlet})`
      );
      showToast(`Переміщення ${target.number} прийнято · залишки перенесено та заархівовано`);
      return;
    }
    const updatedTarget: StoreTransfer = { ...target, stage: nextStage };
    setTransfers((prev) =>
      prev.map((t) => (t.id === transferId ? updatedTarget : t))
    );
    if (nextStage === 'in_transit' || nextStage === 'received') {
      void archiveTransferToVaultOnServer(updatedTarget);
    }
    showToast(`Переміщення ${target.number}: «${getStoreTransferStageLabel(nextStage)}»`);
  };

  const handleTogglePickingItem = (shipmentId: string, itemId: string) => {
    setShipments((prev) =>
      prev.map((sh) =>
        sh.id === shipmentId
          ? {
              ...sh,
              items: sh.items.map((it) =>
                it.id === itemId ? { ...it, checked: !it.checked } : it
              ),
            }
          : sh
      )
    );
  };

  const handleCompleteShipment = (shipmentId: string) => {
    const target = shipments.find((s) => s.id === shipmentId);
    if (!target) return;
    try {
      const { updatedProducts, updatedShipment } = applyShipmentStockTransfer(
        products,
        target
      );
      setProducts(updatedProducts);
      setShipments((prev) =>
        prev.map((s) => (s.id === shipmentId ? updatedShipment : s))
      );
      showToast(`Заявку ${target.number} відвантажено · залишки оновлено`);
    } catch (err) {
      if (err instanceof Error) showToast(err.message);
    }
  };

  const handleAddReceipt = (
    productId: string,
    qty: number,
    supplier: string,
    amount: number
  ) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId ? { ...p, stockWarehouse: p.stockWarehouse + qty } : p
      )
    );
    const nextNum =
      receipts.reduce((max, r) => Math.max(max, Number(r.number.replace(/\D/g, '')) || 0), 0) + 1;
    const todayIso = getTodayIso();
    setReceipts((prev) => [
      {
        id: `rec-${Date.now()}`,
        number: `№П-${nextNum}`,
        date: formatTodayUk(),
        isoDate: todayIso,
        supplier,
        itemsSummary: `${prod.name} ${qty} ${prod.unit}`,
        amount,
        status: 'Проведено',
      },
      ...prev,
    ]);
    appendLocalAndServerLog(
      'WAREHOUSE_RECEIPT',
      `Прихід №П-${nextNum}: ${prod.name} (${qty} ${prod.unit}) від ${supplier}`
    );
    showToast(`Прихід №П-${nextNum} проведено на склад`);
  };

  const handleAdjustInventory = (productId: string, actualQty: number) => {
    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId ? { ...p, stockWarehouse: Math.max(0, actualQty) } : p
      )
    );
    appendLocalAndServerLog(
      'INVENTORY_ADJUSTED',
      `Інвентаризація складу: оновлено залишок товару (${actualQty})`
    );
    showToast('Інвентаризаційний залишок оновлено');
  };

  const handleCreateShipment = (outlet: WarehouseShipment['outlet']) => {
    if (!canAccessScreen(userProfile.classId, 'warehouse', classesMap)) {
      handleOpenMyTelegramChat();
      return;
    }
    const short = outlet.includes('Таїрова')
      ? 'Таїрова'
      : outlet.includes('Привоз')
      ? 'Привоз'
      : 'Центр';
    const nextNum =
      shipments.reduce((max, s) => Math.max(max, Number(s.number.replace(/\D/g, '')) || 0), 0) + 1;
    const created: WarehouseShipment = {
      id: `sh-${Date.now()}`,
      number: `№${nextNum}`,
      outlet,
      outletShort: short,
      stage: 'new',
      summary: 'Львівське світле 30 л, Фісташки солоні 5 кг',
      totalMetric: '30 л · 5 кг',
      items: [
        {
          id: `shi-${Date.now()}-1`,
          productId: 'prod-1',
          productName: 'Львівське світле (розлив)',
          location: 'Холодна зона A',
          packingInstruction: '1 кега по 30 л',
          qty: 30,
          unit: 'л',
          checked: false,
        },
        {
          id: `shi-${Date.now()}-2`,
          productId: 'prod-11',
          productName: 'Фісташки солоні',
          location: 'Стелаж D',
          packingInstruction: '1 коробка по 5 кг (100 × 50 г)',
          qty: 100,
          unit: '50 г',
          checked: false,
        },
      ],
    };
    setShipments((prev) => [created, ...prev]);
    setWarehouseInitialTab('shipments');
    setActiveScreen('warehouse');
    appendLocalAndServerLog('SHIPMENT_CREATED', `Створено заявку ${created.number} для ${outlet}`, {
      outlet,
    });
    showToast(`Створено заявку ${created.number} для ${outlet}`);
  };

  const handleSyncOfflineQueue = useCallback(async () => {
    if (syncingOffline || offlineQueue.length === 0) return;
    setSyncingOffline(true);
    let syncedCount = 0;
    let currentQueue = offlineQueue;
    try {
      for (const qItem of offlineQueue) {
        const res = await recordPosSaleOnServer({
          receiptId: qItem.receiptId,
          receiptNumber: `№${qItem.receiptId.slice(-4)}`,
          outlet: qItem.outlet,
          paymentMethod: qItem.paymentMethod,
          discountCardNumber: qItem.discountInfo?.cardNumber,
          discountTotalUah: qItem.discountInfo?.discountTotalUah,
          items: qItem.items.map((it) => ({
            productIdOrCode: it.productId,
            name: it.name,
            unit: it.unit,
            unitPrice: it.price,
            quantity: it.qty,
          })),
        });
        if (res) {
          syncedCount += 1;
          currentQueue = removeOfflineItem(currentQueue, qItem.id);
          setPosReceipts((prev) =>
            prev.map((r) =>
              r.receiptId === qItem.receiptId || r.id === qItem.receiptId
                ? { ...r, syncStatus: 'synced', syncError: undefined }
                : r
            )
          );
        } else {
          currentQueue = markOfflineAttemptFailed(
            currentQueue,
            qItem.id,
            'Сервер недоступний або сесія відсутня'
          );
          setPosReceipts((prev) =>
            prev.map((r) =>
              r.receiptId === qItem.receiptId || r.id === qItem.receiptId
                ? { ...r, syncStatus: 'failed', syncError: 'Сервер недоступний' }
                : r
            )
          );
        }
      }
      setOfflineQueue(currentQueue);
      if (syncedCount > 0) {
        showToast(`Синхронізовано офлайн-чеків: ${syncedCount}`);
        void refreshLedgerFromServer();
      } else {
        pushSystemError(
          'pos_sync',
          'warning',
          `Не вдалося синхронізувати офлайн-чергу (${currentQueue.length} чек.)`,
          'Перевірте з’єднання або увійдіть у систему повторно.'
        );
        showToast('Не вдалося синхронізувати чергу — перевірте з’єднання');
      }
    } finally {
      setSyncingOffline(false);
    }
  }, [offlineQueue, pushSystemError, refreshLedgerFromServer, showToast, syncingOffline]);

  useEffect(() => {
    if (isOnline && offlineQueue.length > 0 && !syncingOffline) {
      void handleSyncOfflineQueue();
    }
  }, [isOnline]);

  const handleRecordPosSale = (
    outlet: RetailOutlet,
    items: PosCartItem[],
    paymentMethod: PosPaymentMethod,
    discountInfo?: {
      cardNumber: string;
      holderName: string;
      matchedBy: DiscountIdentificationMode;
      discountTotalUah: number;
    },
    splitAmounts?: { cashAmount: number; cardAmount: number },
    fiscalMeta?: Partial<
      Pick<
        PosReceipt,
        | 'fiscalNumber'
        | 'authCode'
        | 'rrn'
        | 'cardMask'
        | 'paySystem'
        | 'terminalId'
        | 'bankId'
        | 'bankName'
        | 'fiscalQrUrl'
        | 'fiscalTag'
        | 'prroMode'
      >
    >
  ) => {
    const safeOutlet = resolvePosOutletForUser(userProfile, outlet);
    const nextNum =
      posReceipts.reduce((max, r) => Math.max(max, r.number), 0) + 1;
    const now = new Date();
    const todayIso = getTodayIso(now);
    const receiptId = `POSREC-${Date.now()}`;
    const transactionId = `POSTX-${Date.now()}`;
    const total = calculatePosCartTotal(items);
    const receipt: PosReceipt = {
      id: receiptId,
      receiptId,
      transactionId,
      source: 'pos',
      number: nextNum,
      outlet: safeOutlet,
      date: formatTodayUk(now),
      isoDate: todayIso,
      time: formatTimeUk(now),
      items,
      total,
      paymentMethod,
      splitCashAmount: paymentMethod === 'Комбінована' ? splitAmounts?.cashAmount ?? 0 : undefined,
      splitCardAmount:
        paymentMethod === 'Комбінована'
          ? splitAmounts?.cardAmount ?? Math.max(0, total - (splitAmounts?.cashAmount ?? 0))
          : undefined,
      discountCardNumber: discountInfo?.cardNumber,
      discountCardHolder: discountInfo?.holderName,
      discountLookupType: discountInfo?.matchedBy,
      discountTotalUah: discountInfo?.discountTotalUah,
      ...(fiscalMeta ?? {}),
      exportedTo1C: false,
      offlineSaved: true,
      syncStatus: isOnline ? 'pending' : 'pending',
    };
    setPosReceipts((prev) => [receipt, ...prev]);
    setFinanceOps((prev) => [
      {
        id: transactionId,
        transactionId,
        receiptId,
        authCode: fiscalMeta?.authCode,
        terminalStatus:
          paymentMethod === 'Картка'
            ? 'APPROVED'
            : paymentMethod === 'Комбінована'
              ? 'APPROVED'
              : 'CASH',
        source: 'pos',
        outlet: safeOutlet,
        date: formatTodayUk(now),
        isoDate: todayIso,
        document: `Чек №${nextNum}`,
        counterparty: discountInfo
          ? `${discountInfo.holderName} · ${discountInfo.cardNumber}`
          : `Роздріб · ${safeOutlet}`,
        type: 'Дохід',
        method: paymentMethod,
        amount: total,
        exported1C: false,
      },
      ...prev,
    ]);
    setProducts((prev) =>
      prev.map((p) => {
        const sold = items.find((i) => i.productId === p.id);
        if (!sold) return p;
        if (safeOutlet === 'Точка «Центр»') {
          return { ...p, stockCenter: Math.max(0, Math.round((p.stockCenter - sold.qty) * 100) / 100) };
        }
        if (safeOutlet === 'Точка «Привоз»') {
          return { ...p, stockPrivoz: Math.max(0, Math.round((p.stockPrivoz - sold.qty) * 100) / 100) };
        }
        return { ...p, stockTairova: Math.max(0, Math.round((p.stockTairova - sold.qty) * 100) / 100) };
      })
    );

    const queuePayload: PosOfflineQueueItem = {
      id: `oq-${receiptId}`,
      receiptId,
      outlet: safeOutlet,
      items,
      paymentMethod,
      splitCashAmount: receipt.splitCashAmount,
      splitCardAmount: receipt.splitCardAmount,
      discountInfo,
      total,
      createdAtIso: now.toISOString(),
      attempts: 0,
    };

    if (!isOnline) {
      setOfflineQueue((prev) => enqueueOfflineItem(prev, queuePayload));
      showToast(`Офлайн: чек №${nextNum} збережено в чергу синхронізації`);
      return;
    }

    showToast(
      discountInfo
        ? `Чек №${nextNum} · ${safeOutlet} (${formatCurrencyUk(total, 2)}, дисконт -${formatCurrencyUk(discountInfo.discountTotalUah, 2)}) збережено`
        : `Чек №${nextNum} · ${safeOutlet} (${formatCurrencyUk(total, 2)}) збережено`
    );

    void recordPosSaleOnServer({
      receiptId,
      receiptNumber: `№${nextNum}`,
      outlet: safeOutlet,
      paymentMethod,
      discountCardNumber: discountInfo?.cardNumber,
      discountTotalUah: discountInfo?.discountTotalUah,
      items: items.map((it) => ({
        productIdOrCode: it.productId,
        name: it.name,
        unit: it.unit,
        unitPrice: it.price,
        quantity: it.qty,
      })),
    }).then((res) => {
      if (res) {
        setPosReceipts((prev) =>
          prev.map((r) => (r.id === receiptId ? { ...r, syncStatus: 'synced' } : r))
        );
        void refreshLedgerFromServer();
      } else {
        setOfflineQueue((prev) => enqueueOfflineItem(prev, queuePayload));
        setPosReceipts((prev) =>
          prev.map((r) =>
            r.id === receiptId
              ? { ...r, syncStatus: 'pending', syncError: 'Очікує повторної синхронізації' }
              : r
          )
        );
        pushSystemError(
          'pos_sync',
          'warning',
          `Чек №${nextNum} поставлено в офлайн-чергу`,
          `Не вдалося зберегти на сервері (${safeOutlet}).`
        );
        appendLocalAndServerLog(
          'POS_SALE_RECORDED',
          `Чек №${nextNum} · ${safeOutlet} (${formatCurrencyUk(total, 2)}) [офлайн-черга]`,
          { outlet: safeOutlet, receiptId, transactionId }
        );
      }
    });
  };

  const handleRecordPosRefund = (payload: {
    originalReceipt: PosReceipt;
    items: PosCartItem[];
    refundMethod: PosPaymentMethod;
    splitCashAmount?: number;
    splitCardAmount?: number;
    reason: string;
    fiscalMeta?: Partial<
      Pick<
        PosReceipt,
        | 'fiscalNumber'
        | 'authCode'
        | 'rrn'
        | 'cardMask'
        | 'paySystem'
        | 'terminalId'
        | 'bankId'
        | 'bankName'
        | 'fiscalQrUrl'
        | 'fiscalTag'
        | 'prroMode'
      >
    >;
  }) => {
    const {
      originalReceipt,
      items,
      refundMethod,
      splitCashAmount,
      splitCardAmount,
      reason,
      fiscalMeta,
    } = payload;
    const safeOutlet = resolvePosOutletForUser(
      userProfile,
      originalReceipt.outlet as RetailOutlet
    );
    const nextNum = posReceipts.reduce((max, r) => Math.max(max, r.number), 0) + 1;
    const now = new Date();
    const todayIso = getTodayIso(now);
    const receiptId = `POSRET-${Date.now()}`;
    const transactionId = `POSTX-RET-${Date.now()}`;
    const absTotal = calculatePosCartTotal(items);
    const returnActNumber = absTotal > 100 ? `АКТ-ПОВ-${todayIso.replace(/-/g, '')}-${nextNum}` : undefined;

    const refundReceipt: PosReceipt = {
      id: receiptId,
      receiptId,
      transactionId,
      source: 'pos',
      number: nextNum,
      outlet: safeOutlet,
      date: formatTodayUk(now),
      isoDate: todayIso,
      time: formatTimeUk(now),
      items,
      total: -absTotal,
      paymentMethod: refundMethod,
      splitCashAmount: refundMethod === 'Комбінована' ? splitCashAmount ?? 0 : undefined,
      splitCardAmount:
        refundMethod === 'Комбінована'
          ? splitCardAmount ?? Math.max(0, absTotal - (splitCashAmount ?? 0))
          : undefined,
      isReturn: true,
      returnOfReceiptId: originalReceipt.id,
      returnOfReceiptNumber: originalReceipt.number,
      returnReason: reason,
      returnActNumber,
      ...(fiscalMeta ?? {}),
      exportedTo1C: false,
      offlineSaved: true,
      syncStatus: 'synced',
    };

    setPosReceipts((prev) => [refundReceipt, ...prev]);
    setFinanceOps((prev) => [
      {
        id: transactionId,
        transactionId,
        receiptId,
        terminalStatus: refundMethod === 'Готівка' ? 'CASH' : 'APPROVED',
        source: 'pos',
        outlet: safeOutlet,
        date: formatTodayUk(now),
        isoDate: todayIso,
        document: `Повернення №${nextNum} (до №${originalReceipt.number})`,
        counterparty: `Повернення · ${safeOutlet} (${reason})`,
        type: 'Витрата',
        method: refundMethod,
        amount: -absTotal,
        exported1C: false,
      },
      ...prev,
    ]);
    // Restore returned quantities back to outlet stock
    setProducts((prev) =>
      prev.map((p) => {
        const ret = items.find((i) => i.productId === p.id);
        if (!ret) return p;
        if (safeOutlet === 'Точка «Центр»') {
          return { ...p, stockCenter: Math.round((p.stockCenter + ret.qty) * 100) / 100 };
        }
        if (safeOutlet === 'Точка «Привоз»') {
          return { ...p, stockPrivoz: Math.round((p.stockPrivoz + ret.qty) * 100) / 100 };
        }
        return { ...p, stockTairova: Math.round((p.stockTairova + ret.qty) * 100) / 100 };
      })
    );
    appendLocalAndServerLog(
      'POS_REFUND_RECORDED',
      `Чек повернення №${nextNum} до №${originalReceipt.number} (${formatCurrencyUk(-absTotal, 2)}) · ${reason}`,
      { outlet: safeOutlet, receiptId, transactionId }
    );
    showToast(
      `Повернення №${nextNum} (-${formatCurrencyUk(absTotal, 2)}) проведено, залишки відновлено`
    );
  };

  const handleSaveClient = (client: Client, isNew: boolean) => {
    setClients((prev) =>
      isNew ? [client, ...prev] : prev.map((c) => (c.id === client.id ? client : c))
    );
    appendLocalAndServerLog(
      isNew ? 'CLIENT_CREATED' : 'CLIENT_UPDATED',
      `${isNew ? 'Додано' : 'Оновлено'} клієнта «${client.name}»`
    );
    showToast(isNew ? `Клієнта «${client.name}» додано` : `Клієнта «${client.name}» оновлено`);
  };

  const handleDeleteClient = (clientId: string) => {
    const target = clients.find((c) => c.id === clientId);
    setClients((prev) => prev.filter((c) => c.id !== clientId));
    if (target) {
      appendLocalAndServerLog('CLIENT_DELETED', `Видалено клієнта «${target.name}»`);
      showToast(`Клієнта «${target.name}» видалено`);
    }
  };

  const handleSaveProduct = (product: Product, isNew: boolean) => {
    setProducts((prev) =>
      isNew ? [product, ...prev] : prev.map((p) => (p.id === product.id ? product : p))
    );
    appendLocalAndServerLog(
      isNew ? 'PRODUCT_CREATED' : 'PRODUCT_UPDATED',
      `${isNew ? 'Створено' : 'Оновлено'} товар «${product.name}» (${formatCurrencyUk(product.price, 2)})`
    );
    showToast(isNew ? `Товар «${product.name}» додано` : `Товар «${product.name}» оновлено`);
  };

  const handleDeleteProduct = (productId: string) => {
    const target = products.find((p) => p.id === productId);
    setProducts((prev) => prev.filter((p) => p.id !== productId));
    if (target) {
      appendLocalAndServerLog('PRODUCT_DELETED', `Видалено товар «${target.name}»`);
      showToast(`Товар «${target.name}» видалено`);
    }
  };

  const handleSaveSupplier = (supplier: Supplier, isNew: boolean) => {
    setSuppliers((prev) =>
      isNew ? [supplier, ...prev] : prev.map((s) => (s.id === supplier.id ? supplier : s))
    );
    appendLocalAndServerLog(
      isNew ? 'SUPPLIER_CREATED' : 'SUPPLIER_UPDATED',
      `${isNew ? 'Додано' : 'Оновлено'} постачальника «${supplier.name}»`
    );
    showToast(
      isNew ? `Постачальника «${supplier.name}» додано` : `Постачальника «${supplier.name}» оновлено`
    );
  };

  const handleDeleteSupplier = (supplierId: string) => {
    const target = suppliers.find((s) => s.id === supplierId);
    setSuppliers((prev) => prev.filter((s) => s.id !== supplierId));
    if (target) {
      appendLocalAndServerLog('SUPPLIER_DELETED', `Видалено постачальника «${target.name}»`);
      showToast(`Постачальника «${target.name}» видалено`);
    }
  };

  const handleImport1COperations = (
    ops: FinanceOperation[],
    fileName: string,
    skipped: number
  ) => {
    if (ops.length === 0) return;
    setFinanceOps((prev) => [...ops, ...prev]);
    const totalAmountUah = Math.round(ops.reduce((s, o) => s + o.amount, 0) * 100) / 100;
    const entry: OneCExchangeLogEntry = {
      id: `1clog-${Date.now()}`,
      timestampIso: new Date().toISOString(),
      direction: 'import',
      fileName,
      recordsCount: ops.length,
      totalAmountUah,
      actor: userProfile.fullName,
      status: skipped > 0 ? 'warning' : 'ok',
      note: skipped > 0 ? `Пропущено рядків: ${skipped}` : undefined,
    };
    setOneCLogs((prev) => [entry, ...prev].slice(0, 50));
    appendLocalAndServerLog(
      'IMPORT_1C',
      `Імпортовано з 1С (${fileName}): ${ops.length} операцій на ${formatCurrencyUk(totalAmountUah, 2)}`
    );
    showToast(`Імпортовано ${ops.length} операцій із 1С`);
  };

  const handleClearSystemErrors = () => {
    setSystemErrors([]);
    showToast('Журнал помилок очищено');
  };

  const handleExport1C = () => {
    const exportCount = financeOps.length;
    const exportSum = Math.round(financeOps.reduce((s, o) => s + Math.abs(o.amount), 0) * 100) / 100;
    setPosReceipts((prev) => prev.map((r) => ({ ...r, exportedTo1C: true })));
    setFinanceOps((prev) => prev.map((op) => ({ ...op, exported1C: true })));
    setOneCLogs((prev) =>
      [
        {
          id: `1clog-exp-${Date.now()}`,
          timestampIso: new Date().toISOString(),
          direction: 'export' as const,
          fileName: `pinta-transactions-${getTodayIso()}.csv`,
          recordsCount: exportCount,
          totalAmountUah: exportSum,
          actor: userProfile.fullName,
          status: 'ok' as const,
        },
        ...prev,
      ].slice(0, 50)
    );
    void exportLedgerTo1COnServer().then(() => refreshLedgerFromServer());
    appendLocalAndServerLog('EXPORT_1C', 'Дані чеків і транзакцій вивантажено в 1С (CSV UTF-8)');
    showToast('Дані вивантажено в 1С (CSV UTF-8)');
  };

  const handleUpdateFopConfig = async (patch: Partial<FopEntityConfig>) => {
    if (userProfile.classId !== 'owner') {
      showToast('Змінювати юридичний контур ФОП може лише Власник');
      return;
    }
    const res = await updateFopConfigOnServer({
      taxSystem: patch.taxSystem,
      esvExempt: patch.esvExempt,
      acquiringFeeDefaultPct: patch.acquiringFeeDefaultPct,
      priorYearToDateIncomeUah: patch.priorYearToDateIncomeUah,
    });
    if (res.ok) {
      setFopConfig(res.data);
      appendLocalAndServerLog(
        'FOP_CONFIG_UPDATED',
        `Оновлено конфігурацію ФОП: ${res.data.singleTaxRate}% ЄП${res.data.vatRate > 0 ? ' + 20% ПДВ' : ' (без ПДВ)'}`
      );
      showToast(
        `Податковий режим оновлено: ${res.data.singleTaxRate}% ЄП${res.data.vatRate > 0 ? ' + 20% ПДВ' : ' (без ПДВ)'}`
      );
    } else {
      showToast(res.message);
    }
  };

  const handleCloseShiftZReport = async (
    outlet: RetailOutlet,
    shiftReceipts: PosReceipt[],
    options?: { serviceInCash?: number; serviceOutCash?: number; fiscalZNumber?: string }
  ) => {
    const safeOutlet = resolvePosOutletForUser(userProfile, outlet);
    const loc =
      tradeLocations.find((l) => l.outletName === safeOutlet) ?? tradeLocations[0];
    const shiftDateIso = getTodayIso();
    const draft = buildZReportFromReceipts({
      outlet: safeOutlet,
      shiftDateIso,
      receipts: shiftReceipts,
      products,
      fopConfig,
      location: loc,
      closedByEmployeeId: userProfile.employeeId,
      closedByName: userProfile.fullName,
      serviceInCash: options?.serviceInCash ?? 2000,
      serviceOutCash: options?.serviceOutCash ?? 0,
      sequenceNumber: zReports.length + 101,
    });

    const serverRes = await createZReportOnServer({
      outlet: safeOutlet,
      shiftDateIso: draft.shiftDateIso,
      receiptsCount: draft.receiptsCount,
      returnsCount: draft.returnsCount,
      cashSalesGross: draft.cashSalesGross,
      cardTerminalGross: draft.cardTerminalGross,
      returnsCashGross: draft.returnsCashGross,
      returnsCardGross: draft.returnsCardGross,
      exciseSalesGross: draft.exciseSalesGross,
      exciseTax5Amount: draft.exciseTax5Amount,
      nonExciseSalesGross: draft.nonExciseSalesGross,
      singleTaxIncomeBase: draft.singleTaxIncomeBase,
      vatAmount: draft.vatAmount,
      serviceInCash: draft.serviceInCash,
      serviceOutCash: draft.serviceOutCash,
      offlineHoursInShift: draft.offlineHoursInShift,
    });

    const saved = serverRes.ok
      ? options?.fiscalZNumber
        ? { ...serverRes.data, fiscalZNumber: options.fiscalZNumber }
        : serverRes.data
      : options?.fiscalZNumber
        ? { ...draft, fiscalZNumber: options.fiscalZNumber }
        : draft;
    setZReports((prev) => [saved, ...prev]);
    appendLocalAndServerLog(
      'Z_REPORT_CLOSED',
      `Закрито зміну ПРРО ${saved.fiscalZNumber} (${safeOutlet}) · виторг ${formatCurrencyUk(saved.totalSalesGross, 2)} · акциз 5%: ${formatCurrencyUk(saved.exciseTax5Amount, 2)}`,
      { outlet: safeOutlet }
    );
    if (serverRes.ok && serverRes.r2Error) {
      showToast(`Z-звіт ${saved.fiscalZNumber} збережено, але R2 повернув помилку: ${serverRes.r2Error}`);
    } else if (serverRes.ok && serverRes.r2Archived) {
      showToast(`WORM Z-звіт ${saved.fiscalZNumber} записано в R2 та надіслано власнику`);
    } else {
      showToast(`WORM Z-звіт ${saved.fiscalZNumber} сформовано (зберігання 5 років)`);
    }
    void refreshVaultVerificationBadge();
  };

  const handleReconcileZReport = async (
    zId: string,
    payload: {
      bankNetCreditedAmount: number;
      acquiringFeeAmount: number;
      bankStatementDateIso: string;
    }
  ) => {
    const serverRes = await reconcileZReportOnServer(zId, payload);
    if (serverRes.ok) {
      setZReports((prev) => prev.map((z) => (z.id === zId ? serverRes.data : z)));
      appendLocalAndServerLog(
        'Z_REPORT_RECONCILED',
        `Звірка ${serverRes.data.fiscalZNumber} з IBAN: статус ${serverRes.data.reconciliationStatus}`
      );
      showToast(
        serverRes.data.reconciliationStatus === 'reconciled'
          ? `Z-звіт ${serverRes.data.fiscalZNumber} звірено з IBAN`
          : `Увага: виявлено розбіжність у ${serverRes.data.fiscalZNumber}`
      );
      return;
    }
    // Local fallback if offline
    setZReports((prev) =>
      prev.map((z) =>
        z.id === zId
          ? reconcileZReportWithBank(z, {
              ...payload,
              reconciledBy: userProfile.fullName,
            })
          : z
      )
    );
    showToast(serverRes.message);
  };

  const handleApproveTechLoss = async (actId: string) => {
    const serverRes = await approveTechLossOnServer(actId);
    if (serverRes.ok) {
      setTechLossActs((prev) => prev.map((a) => (a.id === actId ? serverRes.data : a)));
      appendLocalAndServerLog(
        'TECH_LOSS_APPROVED',
        `Затверджено акт техвтрат ${serverRes.data.productName} (${serverRes.data.lossPct}%) — ${userProfile.fullName}`,
        { outlet: serverRes.data.outlet }
      );
      showToast(`Акт технологічних втрат (${serverRes.data.lossPct}%) затверджено`);
    } else {
      showToast(serverRes.message);
    }
  };

  const handleVerifyForm496Doc = (docId: string) => {
    const target = form496Docs.find((d) => d.id === docId);
    if (!target) return;
    setForm496Docs((prev) =>
      prev.map((d) =>
        d.id === docId
          ? {
              ...d,
              verifiedByAccountant: true,
              verifiedByName: userProfile.fullName,
            }
          : d
      )
    );
    if (target.linkedTransferId) {
      setTransfers((prev) =>
        prev.map((t) =>
          t.id === target.linkedTransferId
            ? {
                ...t,
                accountantVerified: true,
                accountantVerifiedBy: userProfile.fullName,
                accountantVerifiedAtIso: new Date().toISOString(),
              }
            : t
        )
      );
    } else if (docId.startsWith('f496-tr-')) {
      const trId = docId.replace(/^f496-tr-/, '');
      setTransfers((prev) =>
        prev.map((t) =>
          t.id === trId
            ? {
                ...t,
                accountantVerified: true,
                accountantVerifiedBy: userProfile.fullName,
                accountantVerifiedAtIso: new Date().toISOString(),
              }
            : t
        )
      );
    }
    appendLocalAndServerLog(
      'FORM496_DOC_VERIFIED',
      `Верифіковано первинний документ № 496: ${target.docNumber} (${userProfile.fullName})`
    );
    showToast(`Документ ${target.docNumber} верифіковано (Форма № 496)`);
  };

  const handleVerifyTransfer = async (transferId: string) => {
    const target = transfers.find((t) => t.id === transferId);
    if (!target) return;
    const ok = await confirm({
      title: `Верифікувати переміщення ${target.number}?`,
      message:
        'Підтверджується наявність первинного документа за Формою № 496 та правильність кодів УКТ ЗЕД для податкової перевірки.',
      confirmLabel: 'Верифікувати (Форма № 496)',
      cancelLabel: 'Скасувати',
      tone: 'warning',
      irreversible: true,
      requireAckCheckbox: true,
      ackLabel: 'Я перевірив(-ла) позиції, кількості та маршрут переміщення',
      details: [
        `Маршрут: ${target.fromOutlet} → ${target.toOutlet}`,
        `Дата: ${target.date}`,
        `Верифікує: ${userProfile.fullName}`,
      ],
    });
    if (!ok) return;
    setTransfers((prev) =>
      prev.map((t) =>
        t.id === transferId
          ? {
              ...t,
              accountantVerified: true,
              accountantVerifiedBy: userProfile.fullName,
              accountantVerifiedAtIso: new Date().toISOString(),
            }
          : t
      )
    );
    appendLocalAndServerLog(
      'TRANSFER_FORM496_VERIFIED',
      `Верифіковано переміщення ${target.number} для Форми № 496 (${userProfile.fullName})`
    );
    showToast(`Переміщення ${target.number} верифіковано для Форми № 496`);
  };

  const handleMoveToTrash = async (entityType: TrashItemEntityType, entityId: string) => {
    let title = '';
    let subtitle = '';
    let payload: TrashItemRecord['payload'] | null = null;
    let entityLabel = '';
    let extraNote = 'Картку буде перенесено до Кошика, звідки її можна відновити або видалити назавжди.';

    if (entityType === 'order') {
      const target = orders.find((o) => o.id === entityId);
      if (!target) return;
      entityLabel = 'замовлення';
      title = `Замовлення ${target.number}`;
      subtitle = `${target.clientName} · ${formatCurrencyUk(target.amount)} · ${target.date}`;
      payload = target;
    } else if (entityType === 'task') {
      const target = tasks.find((t) => t.id === entityId);
      if (!target) return;
      entityLabel = 'задачу';
      title = target.title;
      subtitle = `${target.location} · ${target.assigneeName ?? target.assignedBy} · ${target.dueLabel}`;
      payload = target;
    } else if (entityType === 'transfer') {
      const target = transfers.find((t) => t.id === entityId);
      if (!target) return;
      entityLabel = 'переміщення';
      title = `Переміщення ${target.number}`;
      subtitle = `${target.fromOutlet} → ${target.toOutlet} · ${target.items.length} поз.`;
      payload = target;
      if (target.accountantVerified) {
        extraNote =
          'Увага: переміщення вже верифіковано бухгалтером (Форма № 496). Видалення приховає його з дошки до відновлення з Кошика.';
      }
    } else if (entityType === 'shipment') {
      const target = shipments.find((s) => s.id === entityId);
      if (!target) return;
      entityLabel = 'відвантаження';
      title = `Відвантаження ${target.number}`;
      subtitle = `${target.outlet} · ${target.items.length} поз. · ${target.totalMetric}`;
      payload = target;
    }

    if (!payload) return;

    const ok = await confirm({
      title: `Перемістити ${entityLabel} у Кошик?`,
      message: extraNote,
      confirmLabel: 'Перемістити у Кошик',
      cancelLabel: 'Залишити на дошці',
      tone: 'danger',
      details: [`Об’єкт: ${title}`, `Деталі: ${subtitle}`],
    });
    if (!ok) return;

    const trashRecord: TrashItemRecord = {
      id: `trash-${entityType}-${entityId}-${Date.now()}`,
      entityType,
      entityId,
      title,
      subtitle,
      deletedAtIso: new Date().toISOString(),
      deletedBy: userProfile.fullName,
      payload,
    };

    if (entityType === 'order') {
      setOrders((prev) => prev.filter((o) => o.id !== entityId));
      if (selectedOrderId === entityId) setSelectedOrderId(null);
    } else if (entityType === 'task') {
      setTasks((prev) => prev.filter((t) => t.id !== entityId));
    } else if (entityType === 'transfer') {
      setTransfers((prev) => prev.filter((t) => t.id !== entityId));
    } else if (entityType === 'shipment') {
      setShipments((prev) => prev.filter((s) => s.id !== entityId));
    }

    setTrashItems((prev) => [trashRecord, ...prev]);
    appendLocalAndServerLog(
      'ITEM_MOVED_TO_TRASH',
      `Переміщено у Кошик: ${title} (${userProfile.fullName})`
    );
    showToast(`«${title}» переміщено у Кошик`);
  };

  const handleRestoreTrashItem = (trashId: string) => {
    const item = trashItems.find((x) => x.id === trashId);
    if (!item) return;

    if (item.entityType === 'order') {
      const ord = item.payload as Order;
      setOrders((prev) => (prev.some((o) => o.id === ord.id) ? prev : [ord, ...prev]));
    } else if (item.entityType === 'task') {
      const tsk = item.payload as CrmTask;
      setTasks((prev) => (prev.some((t) => t.id === tsk.id) ? prev : [tsk, ...prev]));
    } else if (item.entityType === 'transfer') {
      const tr = item.payload as StoreTransfer;
      setTransfers((prev) => (prev.some((t) => t.id === tr.id) ? prev : [tr, ...prev]));
    } else if (item.entityType === 'shipment') {
      const sh = item.payload as WarehouseShipment;
      setShipments((prev) => (prev.some((s) => s.id === sh.id) ? prev : [sh, ...prev]));
    }

    setTrashItems((prev) => prev.filter((x) => x.id !== trashId));
    appendLocalAndServerLog(
      'ITEM_RESTORED_FROM_TRASH',
      `Відновлено з Кошика: ${item.title} (${userProfile.fullName})`
    );
    showToast(`«${item.title}» відновлено`);
  };

  const handlePermanentDeleteTrashItem = async (trashId: string) => {
    const item = trashItems.find((x) => x.id === trashId);
    if (!item) return;
    const ok = await confirm({
      title: `Видалити «${item.title}» назавжди?`,
      message:
        'Запис буде безповоротно стерто з Кошика без можливості відновлення.',
      confirmLabel: 'Видалити назавжди',
      cancelLabel: 'Скасувати',
      tone: 'danger',
      irreversible: true,
      details: [`Об’єкт: ${item.title}`, `Деталі: ${item.subtitle}`],
    });
    if (!ok) return;
    setTrashItems((prev) => prev.filter((x) => x.id !== trashId));
    appendLocalAndServerLog(
      'ITEM_DELETED_PERMANENTLY',
      `Видалено назавжди з Кошика: ${item.title} (${userProfile.fullName})`
    );
    showToast(`«${item.title}» видалено назавжди`);
  };

  const handleEmptyTrash = async () => {
    if (trashItems.length === 0) return;
    const count = trashItems.length;
    const ok = await confirm({
      title: `Очистити весь Кошик (${count} поз.)?`,
      message:
        'Усі видалені картки замовлень, задач, переміщень та відвантажень будуть стерті назавжди без можливості відновлення.',
      confirmLabel: 'Очистити Кошик',
      cancelLabel: 'Скасувати',
      tone: 'danger',
      irreversible: true,
      requireAckCheckbox: true,
      ackLabel: 'Розумію, що відновлення буде неможливим',
      details: [`Кількість елементів: ${count}`],
    });
    if (!ok) return;
    setTrashItems([]);
    appendLocalAndServerLog(
      'TRASH_EMPTIED',
      `Очищено Кошик (${count} поз.) — ${userProfile.fullName}`
    );
    showToast('Кошик очищено');
  };

  const handleResetErpData = async () => {
    await resetErpOperationalDataOnServer();
    try {
      localStorage.removeItem(POS_STORAGE_KEY);
      localStorage.removeItem('pinta_pos_receipts_v1');
      localStorage.removeItem(TRASH_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setOrders([]);
    setTransfers([]);
    setShipments([]);
    setReceipts([]);
    setPosReceipts([]);
    setFinanceOps([]);
    setTasks([]);
    setTrashItems([]);
    setAssistantsByEmployee(SEED_EMPLOYEE_ASSISTANTS);
    setActivityLogs([]);
    await refreshLedgerFromServer();
    showToast('Усі операційні лічильники, чеки та БД обнулено до 0');
  };

  const handleEnsureAssistantConversation = (): string => {
    const empId = userProfile.employeeId;
    const existing = assistantsByEmployee[empId] ?? [];
    if (existing.length > 0) return existing[0].id;
    const newId = `as-${empId}-${Date.now()}`;
    const created: AssistantConversation = {
      id: newId,
      title: `Діалог · ${activeClassDef.shortName}`,
      preview: 'Асистент підключений до оперативної бази ERP і готовий до роботи',
      time: formatTimeUk(),
      status: 'open',
      messages: [],
    };
    setAssistantsByEmployee((prev) => ({
      ...prev,
      [empId]: [created],
    }));
    return newId;
  };

  const calendarEventsByIso = useMemo(() => {
    const counts = new Map<string, CalendarDayStats>();
    const bump = (
      iso: string | null | undefined,
      key: 'orders' | 'receipts' | 'tasks',
      amount = 0
    ) => {
      if (!iso) return;
      const clean = iso.slice(0, 10);
      const prev = counts.get(clean) ?? { orders: 0, receipts: 0, tasks: 0, revenue: 0 };
      prev[key] += 1;
      prev.revenue += amount;
      counts.set(clean, prev);
    };
    for (const o of orders) {
      if (o.stage === 'cancelled' || o.stage === 'defect') continue;
      bump(o.isoDate ?? parseFlexibleDateToIso(o.date, clockNow), 'orders', o.amount);
    }
    for (const r of posReceipts) {
      bump(r.isoDate ?? parseFlexibleDateToIso(r.date, clockNow), 'receipts', r.total);
    }
    for (const t of tasks) {
      bump(t.dueDateIso ?? parseFlexibleDateToIso(t.dueLabel, clockNow), 'tasks', 0);
    }
    return counts;
  }, [orders, posReceipts, tasks, clockNow]);

  const activeGlobalCalendarRange = useMemo<DateRangeIso>(() => {
    if (customDateRange) return customDateRange;
    const bounds = getPeriodBounds(dashboardPeriod, clockNow);
    return { fromIso: bounds.fromIso, toIso: bounds.toIso };
  }, [customDateRange, dashboardPeriod, clockNow]);

  const transfersBadge = transfers.filter((t) => t.stage === 'requested').length;
  const chatsBadge = computeTotalTelegramUnread(telegramChat.dialogs);

  const activeOrder = selectedOrderId
    ? orders.find((o) => o.id === selectedOrderId) ?? orders[0]
    : null;

  if (authChecking) {
    return (
      <div className="login-shell-canvas min-h-screen flex items-center justify-center p-6">
        <div className="glass-card rounded-[24px] px-6 py-4 text-[14px] font-medium text-[#12141A] dark:text-white shadow-lg">
          Перевірка захищеної сесії…
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <LoginScreen
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((v) => !v)}
        employees={employees}
        classesMap={classesMap}
        passwordStatus={passwordStatus}
        passwordRequired={passwordRequired}
        onLogin={handleLogin}
      />
    );
  }

  if (showDocsLib) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#111214] text-[#E7E8EA] flex items-center justify-center text-sm font-medium">
            Завантаження бази знань…
          </div>
        }
      >
        <LazyDocsLibApp />
      </Suspense>
    );
  }

  const activeNavKey =
    effectiveScreen === 'warehouse' && warehouseInitialTab === 'shipments'
      ? 'shipments'
      : effectiveScreen;

  const SHELL_SCREEN_TITLES: Record<string, string> = {
    home: 'Головна',
    orders: activeOrder ? `Замовлення ${activeOrder.number}` : 'Замовлення',
    transfers: 'Переміщення',
    chats: 'Чати',
    clients: 'Клієнти',
    products: 'Товари',
    warehouse: 'Склад',
    shipments: 'Відвантаження',
    pos: 'Каса',
    discounts: 'Дисконт-система',
    finance: 'Фінанси',
    vault: 'Е-Архів (R2 WORM)',
    staff: 'Персонал',
    tasks: 'Задачі',
    assistant: 'Асистент',
    errors: 'Помилки',
    trash: 'Кошик',
    settings: 'Налаштування',
  };
  const currentWindowTitle = SHELL_SCREEN_TITLES[activeNavKey] ?? 'Пивна Кают Компанія';

  const isFixedWorkspace = effectiveScreen === 'chats' || effectiveScreen === 'assistant';

  return (
    <LocaleProvider
      employeeId={userProfile.employeeId}
      initialLocale={localePref}
      onPersistRemote={handlePersistLocaleRemote}
    >
    <div className="emerald-shell-canvas h-screen overflow-hidden flex p-3 min-[860px]:p-[16px]">
      <Sidebar
        activeScreen={effectiveScreen}
        activeNavKey={activeNavKey}
        classId={userProfile.classId}
        allowedScreens={allowedScreens}
        onSelectScreen={handleSelectScreen}
        onOpenShipments={() => {
          if (!canAccessScreen(userProfile.classId, 'warehouse', classesMap)) {
            showToast(`Розділ недоступний для класу «${activeClassDef.shortName}»`);
            return;
          }
          setWarehouseInitialTab('shipments');
          setActiveScreen('warehouse');
          setSelectedOrderId(null);
        }}
        transfersBadge={transfersBadge}
        chatsBadge={chatsBadge}
        vaultBadge={vaultPendingCount}
        trashBadge={trashItems.length}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((v) => !v)}
        onOpenSearch={() => setSearchOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        userName={userProfile.displayName}
        userInitial={userProfile.initial}
        userClassLabel={
          userProfile.assignedOutlet
            ? `Каса · ${userProfile.assignedOutlet.replace('Точка «', '').replace('»', '')}`
            : activeClassDef.shortName
        }
        onOpenProfile={() => setProfileOpen(true)}
        onLogout={handleLogout}
      />

      <main
        className={`emerald-main-window relative z-20 flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden rounded-t-[24px] rounded-b-[20px] min-[860px]:rounded-[28px] transition-[margin-left] duration-[260ms] ease-[cubic-bezier(0.4,0,0.2,1)] ${
          sidebarCollapsed ? 'min-[860px]:ml-[16px]' : 'min-[860px]:-ml-[28px]'
        }`}
      >
        {/* Fixed top window header with anchored interactive range calendars + live clock */}
        <div className="relative shrink-0 flex items-center justify-between gap-3 px-4 pt-3.5 pb-2.5 min-[860px]:px-7 min-[860px]:pt-4 min-[860px]:pb-3 border-b border-[#E6EAE8] dark:border-white/10">
          <div className="relative flex items-center gap-3 min-w-0">
            <button
              ref={headerLeftCalRef}
              type="button"
              data-testid="header-left-calendar-trigger"
              onClick={() =>
                setHeaderCalendarAnchor((prev) => (prev === 'left' ? null : 'left'))
              }
              aria-expanded={headerCalendarAnchor === 'left'}
              aria-label="Відкрити календар"
              title={`Календар періоду (${formatTodayUk(clockNow)})`}
              className={`w-9 h-9 rounded-[10px] border inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#004B9B] focus-visible:outline-offset-2 ${
                headerCalendarAnchor === 'left' || customDateRange
                  ? 'border-[#004B9B] bg-[#EAF2FF] text-[#004B9B] dark:bg-[#004B9B]/30 dark:text-[#66B2FF]'
                  : 'border-[#DCE4EE] dark:border-white/15 bg-white dark:bg-white/5 hover:bg-[#F4F6F9] dark:hover:bg-white/10 text-[#12141A] dark:text-white'
              }`}
            >
              <Calendar className="w-4 h-4" strokeWidth={1.75} />
            </button>
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="text-[15px] font-semibold text-[#12141A] dark:text-white truncate">
                {currentWindowTitle}
              </span>
              <span className="hidden sm:inline text-[12.5px] text-[#6C788C] dark:text-[#B4C2D6] truncate">
                · Пивна Кают Компанія
              </span>
            </div>

            <DateRangeCalendarPopover
              open={headerCalendarAnchor === 'left'}
              onClose={() => setHeaderCalendarAnchor(null)}
              triggerRef={headerLeftCalRef}
              align="left"
              value={activeGlobalCalendarRange}
              now={clockNow}
              eventsByIso={calendarEventsByIso}
              ariaLabel="Календар періоду та статистики"
              showTasksShortcut={effectiveScreen === 'tasks'}
              onOpenTasks={() => handleSelectScreen('tasks')}
              showPresets={true}
              showRevenue={true}
              onReset={customDateRange ? () => setCustomDateRange(null) : undefined}
              resetLabel="Скинути"
              onChange={(nextRange, matchedPreset) => {
                if (
                  matchedPreset &&
                  (matchedPreset === 'today' ||
                    matchedPreset === 'week' ||
                    matchedPreset === 'month')
                ) {
                  setCustomDateRange(null);
                  setDashboardPeriod(matchedPreset);
                  return;
                }
                setCustomDateRange(nextRange);
              }}
            />
          </div>

          <div className="relative shrink-0">
            <button
              ref={headerRightCalRef}
              type="button"
              data-testid="header-right-calendar-trigger"
              aria-expanded={headerCalendarAnchor === 'right'}
              onClick={() =>
                setHeaderCalendarAnchor((prev) => (prev === 'right' ? null : 'right'))
              }
              className="text-[12px] font-medium text-[#6C788C] hover:text-[#12141A] dark:text-[#B4C2D6] dark:hover:text-white tabular-nums shrink-0 cursor-pointer transition-colors"
              title="Натисніть, щоб обрати дату або проміжок"
            >
              {`${formatWeekdayShortDateUk(clockNow)}.${clockNow.getFullYear()} · ${formatTimeUk(clockNow)}`}
            </button>

            <DateRangeCalendarPopover
              open={headerCalendarAnchor === 'right'}
              onClose={() => setHeaderCalendarAnchor(null)}
              triggerRef={headerRightCalRef}
              align="right"
              value={activeGlobalCalendarRange}
              now={clockNow}
              eventsByIso={calendarEventsByIso}
              ariaLabel="Календар періоду та статистики"
              showTasksShortcut={effectiveScreen === 'tasks'}
              onOpenTasks={() => handleSelectScreen('tasks')}
              showPresets={true}
              showRevenue={true}
              onReset={customDateRange ? () => setCustomDateRange(null) : undefined}
              resetLabel="Скинути"
              onChange={(nextRange, matchedPreset) => {
                if (
                  matchedPreset &&
                  (matchedPreset === 'today' ||
                    matchedPreset === 'week' ||
                    matchedPreset === 'month')
                ) {
                  setCustomDateRange(null);
                  setDashboardPeriod(matchedPreset);
                  return;
                }
                setCustomDateRange(nextRange);
              }}
            />
          </div>
        </div>

        {/* Page body inside the fixed window frame */}
        <div
          data-testid="main-scroll-body"
          className={
            isFixedWorkspace
              ? 'flex-1 min-h-0 overflow-hidden flex flex-col px-3 pt-2.5 pb-[76px] min-[860px]:px-6 min-[860px]:py-4'
              : 'flex-1 min-h-0 overflow-y-auto thin-scroll px-4 pt-4 pb-28 min-[860px]:px-7 min-[860px]:py-5 min-[860px]:pb-16'
          }
        >
        <ChunkErrorBoundary key={effectiveScreen}>
        <Suspense fallback={<ScreenFallback />}>
        {effectiveScreen === 'home' && (
          <HomeScreen
            period={dashboardPeriod}
            onChangePeriod={setDashboardPeriod}
            userProfile={userProfile}
            classDefinition={activeClassDef}
            allClasses={classesMap}
            orders={orders}
            products={products}
            tasks={tasks}
            posReceipts={posReceipts}
            shipments={shipments}
            transfers={transfers}
            financeOps={financeOps}
            warehouseReceipts={receipts}
            monthlyPlans={monthlyPlans}
            shiftRecords={shiftRecords}
            zReports={zReports}
            outletActualsByMonthOverride={myOutletActualsByMonth}
            currentMonthIso={getTodayIso(clockNow).slice(0, 7)}
            onNavigate={handleSelectScreen}
            onOpenMyTelegramChat={handleOpenMyTelegramChat}
            onOpenProfile={() => setProfileOpen(true)}
            customDateRange={customDateRange}
            onChangeCustomDateRange={setCustomDateRange}
            calendarEventsByIso={calendarEventsByIso}
            onCreateShipmentFromLowStock={(outlet) => handleCreateShipment(outlet)}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {effectiveScreen === 'orders' && !activeOrder && (
          <OrdersScreen
            orders={orders}
            clients={clients}
            onOpenOrder={handleOpenOrder}
            onChangeStage={handleOrderStageChange}
            onUpdateOrders={handleUpdateOrdersKanban}
            onAddOrder={(o) => {
              setOrders((prev) => [o, ...prev]);
              appendLocalAndServerLog(
                'ORDER_CREATED',
                `Створено замовлення ${o.number} (${o.clientName} · ${formatCurrencyUk(o.amount)})`
              );
              showToast(`Замовлення ${o.number} створено`);
            }}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onMoveToTrash={(id) => void handleMoveToTrash('order', id)}
          />
        )}

        {effectiveScreen === 'orders' && activeOrder && (
          <OrderDetailScreen
            order={activeOrder}
            client={clients.find((c) => c.id === activeOrder.clientId)}
            onBack={() => setSelectedOrderId(null)}
            onChangeStage={handleOrderStageChange}
            onAddComment={handleAddOrderComment}
            onTogglePaid={handleToggleOrderPaid}
            onOpenChat={() => {
              handleSelectScreen('chats');
            }}
          />
        )}

        {effectiveScreen === 'transfers' && (
          <TransfersScreen
            transfers={transfers}
            products={products}
            currentUserName={userProfile.fullName}
            userClassId={userProfile.classId}
            fopRnokpp={fopConfig.rnokpp}
            userAssignedOutlet={userProfile.assignedOutlet}
            onAddTransfer={(tr) => {
              const applied = tr.stage === 'received';
              const normalizedTr: StoreTransfer = { ...tr, stockApplied: applied };
              if (applied) {
                setProducts((prev) => applyStoreTransferStock(prev, tr));
              }
              setTransfers((prev) => [normalizedTr, ...prev]);
              if (normalizedTr.stage === 'in_transit' || normalizedTr.stage === 'received') {
                void archiveTransferToVaultOnServer(normalizedTr);
              }
              appendLocalAndServerLog(
                'STORE_TRANSFER_CREATED',
                `Створено переміщення ${tr.number} (${tr.fromOutlet} → ${tr.toOutlet})`
              );
              showToast(`Переміщення ${tr.number} створено`);
            }}
            onUpdateTransfers={handleUpdateTransfersKanban}
            onAdvanceTransferStage={handleAdvanceTransferStage}
            onVerifyTransfer={handleVerifyTransfer}
            onMoveToTrash={
              userProfile.classId === 'accountant'
                ? undefined
                : (id) => void handleMoveToTrash('transfer', id)
            }
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {effectiveScreen === 'chats' && (
          <ChatsScreen
            status={telegramChat.status}
            dialogs={telegramChat.dialogs}
            messagesByDialog={telegramChat.messagesByDialog}
            statusLoading={telegramChat.statusLoading}
            dialogsLoading={telegramChat.dialogsLoading}
            messagesLoading={telegramChat.messagesLoading}
            authSubmitting={telegramChat.authSubmitting}
            authError={telegramChat.authError}
            activeDialogId={activeDialogId}
            onSelectDialog={(id) => {
              setActiveDialogId(id);
              void telegramChat.markDialogRead(id);
            }}
            onSelectScope={(scopeId) => {
              setSelectedTelegramScope(scopeId);
              setActiveDialogId(null);
            }}
            onRefreshStatus={() => void telegramChat.fetchStatus()}
            onRefreshDialogs={() => void telegramChat.fetchDialogs()}
            onLoadOlderMessages={(dialogId, oldestId) =>
              void telegramChat.fetchDialogMessages(dialogId, oldestId)
            }
            onSendCode={telegramChat.sendCode}
            onVerifyCode={telegramChat.verifyCode}
            onStartQrLogin={telegramChat.startQrLogin}
            onCancelLogin={() => void telegramChat.cancelLogin()}
            onLogoutTelegram={() => {
              void telegramChat.logoutTelegram();
              showToast('Telegram відключено');
            }}
            onSendMessage={telegramChat.sendMessage}
            onEditMessage={async (dialogId, messageId, nextText) => {
              const ok = await telegramChat.editMessage(dialogId, messageId, nextText);
              if (ok) showToast('Повідомлення змінено в Telegram');
              return ok;
            }}
            onDeleteMessage={async (dialogId, messageId) => {
              const ok = await telegramChat.deleteMessage(dialogId, messageId);
              if (ok) showToast('Повідомлення видалено в Telegram');
              return ok;
            }}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {effectiveScreen === 'clients' && (
          <ClientsScreen
            clients={clients}
            orders={orders}
            posReceipts={posReceipts}
            onSaveClient={handleSaveClient}
            onDeleteClient={handleDeleteClient}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onCreateOrderForClient={(client) => {
              const nextNum =
                orders.reduce((max, o) => Math.max(max, Number(o.number.replace(/\D/g, '')) || 0), 0) + 1;
              const todayIso = getTodayIso();
              const order: Order = {
                id: `ord-${Date.now()}`,
                number: `№${nextNum}`,
                date: formatShortUkFromIso(todayIso),
                isoDate: todayIso,
                readinessDate: formatDateUkFromIso(addDaysIso(todayIso, 3)),
                clientId: client.id,
                clientName: client.name,
                stage: 'new',
                progress: 9,
                amount: client.avgCheck,
                debtAmount: client.avgCheck,
                paymentStatus: 'unpaid',
                source: 'Telegram',
                deliveryMethod: 'Кур’єр',
                city: client.city,
                address: client.address,
                recipient: client.contactName,
                phone: client.phone,
                tags: [],
                highlighted: true,
                lines: [],
                comments: [],
                warehouseSteps: { checkCount: 1, pickCount: 0, packingDone: false },
              };
              setOrders((prev) => [order, ...prev]);
              setActiveScreen('orders');
              setSelectedOrderId(order.id);
              appendLocalAndServerLog(
                'ORDER_CREATED',
                `Створено замовлення ${order.number} для ${client.name}`
              );
              showToast(`Створено замовлення ${order.number} для ${client.name}`);
            }}
          />
        )}

        {effectiveScreen === 'products' && (
          <ProductsScreen
            products={products}
            suppliers={suppliers}
            isOwner={userProfile.classId === 'owner'}
            onSaveProduct={handleSaveProduct}
            onDeleteProduct={handleDeleteProduct}
            onSaveSupplier={handleSaveSupplier}
            onDeleteSupplier={handleDeleteSupplier}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {effectiveScreen === 'warehouse' && (
          <WarehouseScreen
            key={warehouseInitialTab}
            products={products}
            shipments={shipments}
            receipts={receipts}
            initialTab={warehouseInitialTab}
            onTogglePickingItem={handleTogglePickingItem}
            onCompleteShipment={handleCompleteShipment}
            onUpdateShipments={handleUpdateShipmentsKanban}
            onAddReceipt={handleAddReceipt}
            onAdjustInventory={handleAdjustInventory}
            onCreateShipment={handleCreateShipment}
            onMoveToTrash={(id) => void handleMoveToTrash('shipment', id)}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {effectiveScreen === 'pos' && (
          <PosScreen
            products={products}
            receipts={posReceipts}
            fopConfig={fopConfig}
            locations={tradeLocations}
            discountOutlets={discountOutlets}
            discountRules={discountRules}
            discountCards={discountCards}
            lockedOutlet={
              userProfile.classId === 'cashier' ? userProfile.assignedOutlet : undefined
            }
            cashierName={userProfile.classId === 'cashier' ? userProfile.displayName : undefined}
            onRecordSale={handleRecordPosSale}
            onRecordRefund={handleRecordPosRefund}
            offlinePendingCount={offlineQueue.length}
            isOnline={isOnline}
            syncingOffline={syncingOffline}
            onSyncOfflineQueue={handleSyncOfflineQueue}
            onCloseShiftZReport={handleCloseShiftZReport}
            onExport1C={handleExport1C}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {effectiveScreen === 'discounts' && canManageDiscounts(userProfile.classId) && (
          <DiscountsScreen
            userClassId={userProfile.classId}
            outlets={discountOutlets}
            rules={discountRules}
            cards={discountCards}
            onAddOutlet={handleAddDiscountOutlet}
            onToggleOutlet={handleToggleDiscountOutlet}
            onDeleteOutlet={handleDeleteDiscountOutlet}
            onAddRule={handleAddDiscountRule}
            onToggleRule={handleToggleDiscountRule}
            onDeleteRule={handleDeleteDiscountRule}
            onAddCard={handleAddDiscountCard}
            onToggleCard={handleToggleDiscountCard}
            onDeleteCard={handleDeleteDiscountCard}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {effectiveScreen === 'staff' && (
          <StaffScreen
            currentUser={userProfile}
            canSwitchEmployees={canSwitchEmployees}
            employees={employees}
            classesMap={classesMap}
            monthlyPlans={monthlyPlans}
            shiftRecords={shiftRecords}
            zReports={zReports}
            posReceipts={posReceipts}
            currentMonthIso={getTodayIso(clockNow).slice(0, 7)}
            onCreateEmployee={handleCreateEmployee}
            onUpdateEmployee={handleUpdateEmployee}
            onUpsertMonthlyPlan={handleUpsertMonthlyPlan}
            onAddShiftRecord={handleAddShiftRecord}
            onSwitchEmployee={handleSwitchEmployee}
            onOpenEmployeeChat={() => {
              setActiveScreen('chats');
            }}
            onNotify={showToast}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {effectiveScreen === 'finance' && (
          <FinanceScreen
            userClassId={userProfile.classId}
            orders={orders}
            posReceipts={posReceipts}
            operations={financeOps}
            transfers={transfers}
            products={products}
            activityLogs={activityLogs}
            fopConfig={fopConfig}
            zReports={zReports}
            locations={tradeLocations}
            payrolls={payrollMonths}
            form496Docs={form496Docs}
            techLossActs={techLossActs}
            onUpdateFopConfig={handleUpdateFopConfig}
            onReconcileZReport={handleReconcileZReport}
            onApproveTechLoss={handleApproveTechLoss}
            onVerifyForm496Doc={handleVerifyForm496Doc}
            onExport1C={handleExport1C}
            oneCLogs={oneCLogs}
            onImport1COperations={handleImport1COperations}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            sharedDateRange={customDateRange}
            onChangeSharedDateRange={setCustomDateRange}
            calendarEventsByIso={calendarEventsByIso}
          />
        )}

        {effectiveScreen === 'vault' && (
          <VaultScreen
            currentUser={userProfile}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onNotify={showToast}
            onPendingCountChange={(count) => setVaultPendingCount(count)}
          />
        )}

        {effectiveScreen === 'tasks' && (
          <TasksScreen
            tasks={tasks}
            currentUser={userProfile}
            employees={employees}
            onToggleTask={(id) =>
              setTasks((prev) =>
                prev.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t))
              )
            }
            onUpdateTasks={handleUpdateTasksKanban}
            onAddTask={(task) => {
              setTasks((prev) => [task, ...prev]);
              appendLocalAndServerLog('TASK_CREATED', `Додано задачу «${task.title}» (${task.location})`);
              showToast(`Задачу додано (${task.location})`);
            }}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onMoveToTrash={(id) => void handleMoveToTrash('task', id)}
          />
        )}

        {effectiveScreen === 'assistant' && (
          <AssistantScreen
            key={userProfile.employeeId}
            currentUser={userProfile}
            classDefinition={activeClassDef}
            conversations={currentEmployeeAssistantConvs}
            products={products}
            orders={orders}
            posReceipts={posReceipts}
            transfers={transfers}
            tasks={tasks}
            clients={clients}
            dbRefreshKey={dbRefreshKey}
            onEnsureConversation={handleEnsureAssistantConversation}
            onSendPrompt={(convId, prompt, reply: AssistantMessage) => {
              const empId = userProfile.employeeId;
              const nowTime = formatTimeUk();
              setAssistantsByEmployee((prev) => {
                const list = prev[empId] ?? [];
                const exists = list.some((c) => c.id === convId);
                if (exists) {
                  return {
                    ...prev,
                    [empId]: list.map((c) =>
                      c.id === convId
                        ? {
                            ...c,
                            preview: reply.text,
                            time: nowTime,
                            messages: [
                              ...c.messages,
                              { id: `u-${Date.now()}`, role: 'user', text: prompt },
                              reply,
                            ],
                          }
                        : c
                    ),
                  };
                }
                return {
                  ...prev,
                  [empId]: [
                    {
                      id: convId,
                      title: prompt.slice(0, 40) || `Діалог · ${activeClassDef.shortName}`,
                      preview: reply.text,
                      time: nowTime,
                      status: 'open',
                      messages: [
                        { id: `u-${Date.now()}`, role: 'user', text: prompt },
                        reply,
                      ],
                    },
                    ...list,
                  ],
                };
              });
            }}
            onNewConversation={() => {
              const empId = userProfile.employeeId;
              const id = `as-${empId}-${Date.now()}`;
              setAssistantsByEmployee((prev) => ({
                ...prev,
                [empId]: [
                  {
                    id,
                    title: `Новий запит · ${activeClassDef.shortName}`,
                    preview: 'Персональний асистент готовий до розрахунку…',
                    time: formatTimeUk(),
                    status: 'open',
                    messages: [],
                  },
                  ...(prev[empId] ?? []),
                ],
              }));
            }}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {effectiveScreen === 'settings' && (
          <SettingsScreen
            rules={automationRules}
            masterEnabled={masterAutomationEnabled}
            onToggleMaster={() => setMasterAutomationEnabled((v) => !v)}
            onToggleRule={(id) =>
              setAutomationRules((prev) =>
                prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))
              )
            }
            onAddRule={(rule) => {
              setAutomationRules((prev) => [rule, ...prev]);
              showToast('Автоматизацію додано');
            }}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            userRoleSummary={`${userProfile.fullName} · ${activeClassDef.name}`}
            employees={employees}
            activeEmployeeId={userProfile.employeeId}
            classesMap={classesMap}
            onToggleClassScreen={handleToggleClassScreen}
            onSwitchEmployee={handleSwitchEmployee}
            onOpenEmployeeChat={handleOpenEmployeeChat}
            passwordRequired={passwordRequired}
            productsCount={products.length}
            canResetErpData={userProfile.classId === 'owner'}
            onResetErpData={handleResetErpData}
            notificationPrefs={notificationPrefs}
            onSaveNotificationPrefs={handleSaveNotificationPrefs}
          />
        )}

        {effectiveScreen === 'errors' && (
          <ErrorsScreen
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            telegramAuthorized={telegramChat.status?.status === 'authorized'}
            telegramError={telegramChat.authError}
            offlinePendingCount={offlineQueue.length}
            isOnline={isOnline}
            errors={systemErrors}
            onRetryOfflineSync={handleSyncOfflineQueue}
            onClearErrors={handleClearSystemErrors}
          />
        )}

        {effectiveScreen === 'trash' && (
          <TrashScreen
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            items={trashItems}
            onRestoreItem={handleRestoreTrashItem}
            onPermanentDeleteItem={(id) => void handlePermanentDeleteTrashItem(id)}
            onEmptyTrash={() => void handleEmptyTrash()}
          />
        )}
        </Suspense>
        </ChunkErrorBoundary>
        </div>
      </main>

      {/* Global Search Modal */}
      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        allowedScreens={allowedScreens}
        orders={orders}
        clients={clients}
        products={products}
        transfers={transfers}
        onSelectOrder={handleOpenOrder}
        onNavigate={handleSelectScreen}
      />

      {/* User Profile Pop-up Modal */}
      <UserProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        profile={userProfile}
        classDefinition={activeClassDef}
        employees={employees}
        canOpenSettings={canAccessScreen(userProfile.classId, 'settings', classesMap)}
        canSwitchEmployees={canSwitchEmployees}
        onSwitchEmployee={handleSwitchEmployee}
        onSaveProfile={handleSaveProfile}
        onToggleTelegramAlerts={() =>
          setUserProfile((prev) => ({ ...prev, telegramAlerts: !prev.telegramAlerts }))
        }
        onOpenMyTelegramChat={handleOpenMyTelegramChat}
        onOpenAssistant={() => handleSelectScreen('assistant')}
        onOpenSettings={() => handleSelectScreen('settings')}
        onLogout={handleLogout}
        activeOrdersCount={
          orders.filter((o) => o.stage !== 'delivered' && o.stage !== 'cancelled').length
        }
        openTasksCount={
          filterTasksForUserLocation(tasks, userProfile).filter((t) => !t.completed).length
        }
      />

      {/* Fixed bottom-right Floating Pill Button 'Асистент' (hidden on assistant and chats to avoid overlapping composer) */}
      {effectiveScreen !== 'assistant' &&
        effectiveScreen !== 'chats' &&
        canAccessScreen(userProfile.classId, 'assistant', classesMap) && (
          <button
            type="button"
            onClick={() => handleSelectScreen('assistant')}
            aria-label="Відкрити Асистент"
            className="inline-flex fixed right-5 min-[860px]:right-7 bottom-[84px] min-[860px]:bottom-6 z-30 h-11 px-4 rounded-full items-center justify-center gap-2 bg-[#004B9B] hover:bg-[#063B7A] border border-white/25 text-white text-[13.5px] font-semibold shadow-lg hover:scale-[1.02] transition-all cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-[#F4C44E] shrink-0" strokeWidth={1.9} />
            Асистент
          </button>
        )}

      <OfflineIndicator />

      {/* Subtle Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full bg-[#12141A] text-white text-[13px] font-medium shadow-xl pointer-events-none ${
            effectiveScreen === 'chats' || effectiveScreen === 'assistant'
              ? 'top-16 min-[860px]:top-6'
              : 'bottom-20 min-[860px]:bottom-6'
          }`}
        >
          {toast}
        </div>
      )}
    </div>
    </LocaleProvider>
  );
}
