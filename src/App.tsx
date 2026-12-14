import React, { useEffect, useState } from 'react';
import { Calendar, Sparkles } from 'lucide-react';
import type {
  AssistantConversation,
  AssistantMessage,
  AutomationRule,
  ChatAttachment,
  ChatPresenceActivity,
  ChatThread,
  Client,
  CrmTask,
  DashboardPeriod,
  EmployeeClassDefinition,
  EmployeeClassId,
  FinanceOperation,
  Lead,
  NavScreenId,
  Order,
  OrderStage,
  PosCartItem,
  PosReceipt,
  Product,
  RetailOutlet,
  UserProfile,
  WarehouseReceipt,
  WarehouseShipment,
} from './types/crm';
import {
  SEED_AUTOMATIONS,
  SEED_CHATS,
  SEED_CLIENTS,
  SEED_FINANCE_OPS,
  SEED_LEADS,
  SEED_ORDERS,
  SEED_POS_RECEIPTS,
  SEED_PRODUCTS,
  SEED_RECEIPTS,
  SEED_SHIPMENTS,
  SEED_TASKS,
} from './data/seedData';
import {
  EMPLOYEE_CLASSES,
  SEED_EMPLOYEES,
  SEED_EMPLOYEE_ASSISTANTS,
  SEED_EMPLOYEE_TELEGRAM_THREADS,
} from './data/employeesData';
import {
  applyShipmentStockTransfer,
  calculatePosCartTotal,
  canAccessScreen,
  createOrderFromLeadData,
  DEFAULT_USER_PROFILE,
  filterTasksForUserLocation,
  getDefaultScreenForUser,
  getEmployeeClassDef,
  getOrderProgressForStage,
  resolvePosOutletForUser,
} from './utils/businessLogic';
import {
  authenticateEmployee,
  fetchAuthSession,
  logoutSession,
  switchEmployeeOnServer,
} from '../security/clientAuth';
import { formatCurrencyUk } from './utils/formatters';
import { Sidebar } from './components/Sidebar';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { UserProfileModal } from './components/UserProfileModal';
import { HomeScreen } from './screens/HomeScreen';
import { OrdersScreen } from './screens/OrdersScreen';
import { OrderDetailScreen } from './screens/OrderDetailScreen';
import { LeadsScreen } from './screens/LeadsScreen';
import { ChatsScreen } from './screens/ChatsScreen';
import { WarehouseScreen } from './screens/WarehouseScreen';
import { PosScreen } from './screens/PosScreen';
import { FinanceScreen } from './screens/FinanceScreen';
import { TasksScreen } from './screens/TasksScreen';
import { AssistantScreen } from './screens/AssistantScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { LoginScreen } from './screens/LoginScreen';
import {
  ClientsScreen,
  ErrorsScreen,
  ProductsScreen,
  TrashScreen,
} from './screens/ClientsAndCatalogScreens';

const POS_STORAGE_KEY = 'pinta_pos_receipts_v1';
const THEME_STORAGE_KEY = 'pinta_dark_mode_v1';

interface AuthSessionUser {
  displayName: string;
  initial: string;
}

export default function App() {
  const [classesMap, setClassesMap] =
    useState<Record<EmployeeClassId, EmployeeClassDefinition>>(EMPLOYEE_CLASSES);
  const [employees, setEmployees] = useState<UserProfile[]>(SEED_EMPLOYEES);

  const [userProfile, setUserProfile] = useState<UserProfile>(DEFAULT_USER_PROFILE);
  const [authUser, setAuthUser] = useState<AuthSessionUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [canSwitchEmployees, setCanSwitchEmployees] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<Record<string, boolean>>({});
  const [passwordRequired, setPasswordRequired] = useState(false);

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

  // Domain state
  const [dashboardPeriod, setDashboardPeriod] = useState<DashboardPeriod>('quarter');
  const [products, setProducts] = useState<Product[]>(SEED_PRODUCTS);
  const [clients] = useState<Client[]>(SEED_CLIENTS);
  const [orders, setOrders] = useState<Order[]>(SEED_ORDERS);
  const [leads, setLeads] = useState<Lead[]>(SEED_LEADS);
  const [threads, setThreads] = useState<ChatThread[]>(() => [
    ...SEED_EMPLOYEE_TELEGRAM_THREADS,
    ...SEED_CHATS,
  ]);
  const [activeThreadId, setActiveThreadId] = useState<string>('tg-emp-1');
  const [chatOpenSignal, setChatOpenSignal] = useState(0);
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
  const [tasks, setTasks] = useState<CrmTask[]>(SEED_TASKS);
  const [assistantsByEmployee, setAssistantsByEmployee] =
    useState<Record<string, AssistantConversation[]>>(SEED_EMPLOYEE_ASSISTANTS);
  const [automationRules, setAutomationRules] = useState<AutomationRule[]>(SEED_AUTOMATIONS);
  const [masterAutomationEnabled, setMasterAutomationEnabled] = useState(true);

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

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 2800);
  };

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
    const nextCls = getEmployeeClassDef(nextProfile.classId, classesMap);
    showToast(`Вітаємо, ${nextProfile.displayName} · ${nextCls.shortName}`);
    return { ok: true };
  };

  const handleLogout = async () => {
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
    const targetId = userProfile.telegramThreadId || 'tg-emp-1';
    setActiveThreadId(targetId);
    setChatOpenSignal((v) => v + 1);
    setThreads((prev) =>
      prev.map((t) => (t.id === targetId ? { ...t, unreadCount: 0 } : t))
    );
    handleSelectScreen('chats');
  };

  const handleOpenEmployeeChat = (threadId: string) => {
    setActiveThreadId(threadId);
    setChatOpenSignal((v) => v + 1);
    setThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t))
    );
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

  const handleUpdateLeadsKanban = (nextLeads: Lead[], movedStageLabel?: string) => {
    setLeads(nextLeads);
    if (movedStageLabel) {
      showToast(`Статус ліда: «${movedStageLabel}»`);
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
                  timestamp: 'Щойно',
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

  const handleConvertLeadToOrder = (lead: Lead) => {
    const nextNum = 1965 + orders.length;
    const newOrder = createOrderFromLeadData(lead, clients, nextNum);
    setOrders((prev) => [newOrder, ...prev]);
    setLeads((prev) =>
      prev.map((l) => (l.id === lead.id ? { ...l, stage: 'won' } : l))
    );
    setActiveScreen('orders');
    setSelectedOrderId(newOrder.id);
    showToast(`Створено замовлення ${newOrder.number}`);
  };

  const handleCreateOrderFromChatLead = (thread: ChatThread) => {
    if (!canAccessScreen(userProfile.classId, 'orders', classesMap)) return;
    const linkedLead = leads.find((l) => l.id === thread.linkedLeadId) ?? {
      id: `ld-${Date.now()}`,
      channel: thread.channel === 'Email' || thread.channel === 'Site' ? 'Сайт (форма)' : thread.channel,
      date: '08.12',
      clientName: thread.clientName,
      phone: thread.phone,
      need: thread.lastMessage,
      stage: 'new' as const,
      tasksCount: 1,
      estimatedAmount: 11280,
    };
    handleConvertLeadToOrder(linkedLead);
  };

  const handleSendChatMessage = (
    threadId: string,
    text: string,
    attachment?: ChatAttachment
  ) => {
    const messageId = `m-${Date.now()}`;
    const pendingActivity: ChatPresenceActivity | undefined = attachment
      ? attachment.type === 'file'
        ? 'sending_file'
        : 'sending_media'
      : undefined;

    const appendDeliveredMessage = () => {
      const previewLabel = attachment
        ? attachment.type === 'file'
          ? `📎 ${attachment.name}`
          : `🖼 ${attachment.name}`
        : text;
      setThreads((prev) =>
        prev.map((t) =>
          t.id === threadId
            ? {
                ...t,
                activity: 'idle',
                lastMessage: previewLabel,
                lastTime: 'щойно',
                messages: [
                  ...t.messages,
                  {
                    id: messageId,
                    sender: 'manager',
                    text,
                    time: '16:02',
                    dateGroup: 'Сьогодні',
                    read: false,
                    status: 'delivered',
                    attachment,
                  },
                ],
              }
            : t
        )
      );

      window.setTimeout(() => {
        setThreads((prev) =>
          prev.map((t) =>
            t.id === threadId
              ? {
                  ...t,
                  messages: t.messages.map((m) =>
                    m.id === messageId ? { ...m, read: true, status: 'read' } : m
                  ),
                }
              : t
          )
        );
      }, 1100);
    };

    if (pendingActivity) {
      setThreads((prev) =>
        prev.map((t) => (t.id === threadId ? { ...t, activity: pendingActivity } : t))
      );
      window.setTimeout(appendDeliveredMessage, 700);
    } else {
      appendDeliveredMessage();
    }
  };

  const handleEditChatMessage = (threadId: string, messageId: string, nextText: string) => {
    const cleaned = nextText.trim();
    if (!cleaned) return;
    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== threadId) return t;
        const nextMessages = t.messages.map((m) =>
          m.id === messageId ? { ...m, text: cleaned, edited: true } : m
        );
        const lastMsg = nextMessages[nextMessages.length - 1];
        return {
          ...t,
          lastMessage: lastMsg?.id === messageId ? cleaned : t.lastMessage,
          messages: nextMessages,
        };
      })
    );
    showToast('Повідомлення виправлено');
  };

  const handleSetThreadActivity = (threadId: string, activity: ChatPresenceActivity) => {
    setThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, activity } : t))
    );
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
    const nextNum = 119 + receipts.length;
    setReceipts((prev) => [
      {
        id: `rec-${Date.now()}`,
        number: `№П-${nextNum}`,
        date: '09.12.2026',
        supplier,
        itemsSummary: `${prod.name} ${qty} ${prod.unit}`,
        amount,
        status: 'Проведено',
      },
      ...prev,
    ]);
    showToast(`Прихід №П-${nextNum} проведено на склад`);
  };

  const handleAdjustInventory = (productId: string, actualQty: number) => {
    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId ? { ...p, stockWarehouse: Math.max(0, actualQty) } : p
      )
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
    const nextNum = 206 + shipments.length;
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
    showToast(`Створено заявку ${created.number} для ${outlet}`);
  };

  const handleRecordPosSale = (
    outlet: RetailOutlet,
    items: PosCartItem[],
    paymentMethod: 'Готівка' | 'Картка'
  ) => {
    const safeOutlet = resolvePosOutletForUser(userProfile, outlet);
    const nextNum = Math.max(140, ...posReceipts.map((r) => r.number)) + 1;
    const total = calculatePosCartTotal(items);
    const receipt: PosReceipt = {
      id: `pos-${Date.now()}`,
      number: nextNum,
      outlet: safeOutlet,
      date: '08.12.2026',
      time: '16:05',
      items,
      total,
      paymentMethod,
      exportedTo1C: false,
      offlineSaved: true,
    };
    setPosReceipts((prev) => [receipt, ...prev]);
    setFinanceOps((prev) => [
      {
        id: `op-${Date.now()}`,
        date: '09.12',
        document: `Чек №${nextNum}`,
        counterparty: `Роздріб · ${safeOutlet}`,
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
    showToast(`Чек №${nextNum} · ${safeOutlet} (${formatCurrencyUk(total, 2)}) збережено`);
  };

  const handleExport1C = () => {
    setPosReceipts((prev) => prev.map((r) => ({ ...r, exportedTo1C: true })));
    setFinanceOps((prev) => prev.map((op) => ({ ...op, exported1C: true })));
    showToast('Дані вивантажено в 1С (CSV UTF-8)');
  };

  const leadsBadge = leads.filter((l) => l.stage === 'new').length;
  const chatsBadge = threads.reduce((s, t) => s + t.unreadCount, 0) + 44;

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

  const activeNavKey =
    effectiveScreen === 'warehouse' && warehouseInitialTab === 'shipments'
      ? 'shipments'
      : effectiveScreen;

  const SHELL_SCREEN_TITLES: Record<string, string> = {
    home: 'Головна',
    orders: activeOrder ? `Замовлення ${activeOrder.number}` : 'Замовлення',
    leads: 'Ліди',
    chats: 'Чати',
    clients: 'Клієнти',
    products: 'Товари',
    warehouse: 'Склад',
    shipments: 'Відвантаження',
    pos: 'Каса',
    finance: 'Фінанси',
    tasks: 'Задачі',
    assistant: 'Асистент',
    errors: 'Помилки',
    trash: 'Кошик',
    settings: 'Налаштування',
  };
  const currentWindowTitle = SHELL_SCREEN_TITLES[activeNavKey] ?? 'Пивна Кают Компанія';

  const isFixedWorkspace = effectiveScreen === 'chats' || effectiveScreen === 'assistant';

  return (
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
        leadsBadge={leadsBadge}
        chatsBadge={chatsBadge}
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
        {/* Fixed top-left window header with 36px outlined calendar button + section title */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 pt-3.5 pb-2.5 min-[860px]:px-7 min-[860px]:pt-4 min-[860px]:pb-3 border-b border-[#E6EAE8] dark:border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (canAccessScreen(userProfile.classId, 'tasks', classesMap)) {
                  handleSelectScreen('tasks');
                } else {
                  handleSelectScreen('home');
                }
              }}
              aria-label="Календар та задачі на сьогодні"
              title="Перейти до задач на сьогодні (08.12.2026)"
              className="w-9 h-9 rounded-[10px] border border-[#DCE4EE] dark:border-white/15 bg-white dark:bg-white/5 hover:bg-[#F4F6F9] dark:hover:bg-white/10 text-[#12141A] dark:text-white inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#004B9B] focus-visible:outline-offset-2"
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
          </div>

          <span className="text-[12px] font-medium text-[#8A91A3] dark:text-[#B4C2D6] tabular-nums shrink-0">
            вт, 08.12.2026
          </span>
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
            leads={leads}
            onNavigate={handleSelectScreen}
            onOpenMyTelegramChat={handleOpenMyTelegramChat}
            onOpenProfile={() => setProfileOpen(true)}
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
              showToast(`Замовлення ${o.number} створено`);
            }}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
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
              setChatOpenSignal((v) => v + 1);
              handleSelectScreen('chats');
            }}
          />
        )}

        {effectiveScreen === 'leads' && (
          <LeadsScreen
            leads={leads}
            onAddLead={(lead) => {
              setLeads((prev) => [lead, ...prev]);
              showToast(`Лід «${lead.clientName}» додано`);
            }}
            onUpdateLeads={handleUpdateLeadsKanban}
            onConvertLeadToOrder={handleConvertLeadToOrder}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {effectiveScreen === 'chats' && (
          <ChatsScreen
            threads={threads}
            clients={clients}
            leads={leads}
            currentUser={userProfile}
            classDefinition={activeClassDef}
            employees={employees}
            activeThreadId={activeThreadId}
            openThreadSignal={chatOpenSignal}
            onSelectThread={(id) => {
              setActiveThreadId(id);
              setThreads((prev) =>
                prev.map((t) => (t.id === id ? { ...t, unreadCount: 0 } : t))
              );
            }}
            onSendMessage={handleSendChatMessage}
            onEditMessage={handleEditChatMessage}
            onSetThreadActivity={handleSetThreadActivity}
            onMarkAllRead={() => {
              setThreads((prev) => prev.map((t) => ({ ...t, unreadCount: 0 })));
              showToast('Усі чати позначено прочитаними');
            }}
            onToggleAutoReply={(id) =>
              setThreads((prev) =>
                prev.map((t) =>
                  t.id === id ? { ...t, autoReplyToChat: !t.autoReplyToChat } : t
                )
              )
            }
            onCreateOrderFromChatLead={handleCreateOrderFromChatLead}
            onNavigate={handleSelectScreen}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {effectiveScreen === 'clients' && (
          <ClientsScreen
            clients={clients}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onCreateOrderForClient={(client) => {
              const nextNum = 1965 + orders.length;
              const order: Order = {
                id: `ord-${Date.now()}`,
                number: `№${nextNum}`,
                date: '08.12',
                readinessDate: '11.12',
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
              showToast(`Створено замовлення ${order.number} для ${client.name}`);
            }}
          />
        )}

        {effectiveScreen === 'products' && (
          <ProductsScreen
            products={products}
            isOwner={userProfile.classId === 'owner'}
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
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {effectiveScreen === 'pos' && (
          <PosScreen
            products={products}
            receipts={posReceipts}
            lockedOutlet={
              userProfile.classId === 'cashier' ? userProfile.assignedOutlet : undefined
            }
            cashierName={userProfile.classId === 'cashier' ? userProfile.displayName : undefined}
            onRecordSale={handleRecordPosSale}
            onExport1C={handleExport1C}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {effectiveScreen === 'finance' && (
          <FinanceScreen
            operations={financeOps}
            onExport1C={handleExport1C}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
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
              showToast(`Задачу додано (${task.location})`);
            }}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {effectiveScreen === 'assistant' && (
          <AssistantScreen
            key={userProfile.employeeId}
            currentUser={userProfile}
            classDefinition={activeClassDef}
            conversations={currentEmployeeAssistantConvs}
            products={products}
            onSendPrompt={(convId, prompt, reply: AssistantMessage) => {
              const empId = userProfile.employeeId;
              setAssistantsByEmployee((prev) => ({
                ...prev,
                [empId]: (prev[empId] ?? []).map((c) =>
                  c.id === convId
                    ? {
                        ...c,
                        preview: reply.text,
                        time: 'щойно',
                        messages: [
                          ...c.messages,
                          { id: `u-${Date.now()}`, role: 'user', text: prompt },
                          reply,
                        ],
                      }
                    : c
                ),
              }));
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
                    time: 'щойно',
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
          />
        )}

        {effectiveScreen === 'errors' && (
          <ErrorsScreen onOpenMobileMenu={() => setMobileMenuOpen(true)} />
        )}

        {effectiveScreen === 'trash' && (
          <TrashScreen onOpenMobileMenu={() => setMobileMenuOpen(true)} />
        )}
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
        leads={leads}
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
  );
}
