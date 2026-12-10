import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type {
  AssistantConversation,
  AssistantMessage,
  AutomationRule,
  ChatThread,
  Client,
  CrmTask,
  DashboardPeriod,
  FinanceOperation,
  Lead,
  NavScreenId,
  Order,
  OrderStage,
  PosCartItem,
  PosReceipt,
  Product,
  WarehouseReceipt,
  WarehouseShipment,
} from './types/crm';
import {
  SEED_ASSISTANT_CONVS,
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
  applyShipmentStockTransfer,
  calculatePosCartTotal,
  createOrderFromLeadData,
  getOrderProgressForStage,
  resolveLoginUser,
} from './utils/businessLogic';
import { formatCurrencyUk } from './utils/formatters';
import { Sidebar } from './components/Sidebar';
import { GlobalSearchModal } from './components/GlobalSearchModal';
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
const AUTH_SESSION_KEY = 'pinta_auth_session_v1';

interface AuthSessionUser {
  displayName: string;
  initial: string;
}

export default function App() {
  const [authUser, setAuthUser] = useState<AuthSessionUser | null>(() => {
    try {
      const saved = sessionStorage.getItem(AUTH_SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed.displayName === 'string' && typeof parsed.initial === 'string') {
          return parsed;
        }
      }
    } catch {
      // Ignore sessionStorage errors
    }
    return null;
  });
  const [activeScreen, setActiveScreen] = useState<NavScreenId>('home');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [warehouseInitialTab, setWarehouseInitialTab] = useState<
    'stock' | 'shipments' | 'receipts' | 'inventory'
  >('stock');

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Domain state
  const [dashboardPeriod, setDashboardPeriod] = useState<DashboardPeriod>('quarter');
  const [products, setProducts] = useState<Product[]>(SEED_PRODUCTS);
  const [clients] = useState<Client[]>(SEED_CLIENTS);
  const [orders, setOrders] = useState<Order[]>(SEED_ORDERS);
  const [leads, setLeads] = useState<Lead[]>(SEED_LEADS);
  const [threads, setThreads] = useState<ChatThread[]>(SEED_CHATS);
  const [activeThreadId, setActiveThreadId] = useState<string>('ch-5');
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
  const [assistantConvs, setAssistantConvs] =
    useState<AssistantConversation[]>(SEED_ASSISTANT_CONVS);
  const [automationRules, setAutomationRules] = useState<AutomationRule[]>(SEED_AUTOMATIONS);
  const [masterAutomationEnabled, setMasterAutomationEnabled] = useState(true);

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
  }, [darkMode]);

  // Persist offline POS receipts
  useEffect(() => {
    try {
      localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(posReceipts));
    } catch {
      // Ignore storage quota errors
    }
  }, [posReceipts]);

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

  const handleLogin = (payload: {
    login: string;
    password: string;
    rememberSession: boolean;
    initialScreen: NavScreenId;
  }) => {
    const resolved = resolveLoginUser(payload.login);
    setAuthUser(resolved);
    setActiveScreen(payload.initialScreen);
    setSelectedOrderId(null);
    if (payload.initialScreen === 'warehouse') {
      setWarehouseInitialTab('stock');
    }
    try {
      if (payload.rememberSession) {
        sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(resolved));
      } else {
        sessionStorage.removeItem(AUTH_SESSION_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    showToast(`Вітаємо, ${resolved.displayName}`);
  };

  const handleLogout = () => {
    setAuthUser(null);
    setMobileMenuOpen(false);
    setSearchOpen(false);
    try {
      sessionStorage.removeItem(AUTH_SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const handleSelectScreen = (screen: NavScreenId) => {
    setActiveScreen(screen);
    setSelectedOrderId(null);
    if (screen === 'warehouse') {
      setWarehouseInitialTab('stock');
    }
  };

  const handleOpenOrder = (orderId: string) => {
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
                  author: 'Даніїл (менеджер)',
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

  const handleSendChatMessage = (threadId: string, text: string) => {
    setThreads((prev) =>
      prev.map((t) =>
        t.id === threadId
          ? {
              ...t,
              lastMessage: text,
              lastTime: 'щойно',
              messages: [
                ...t.messages,
                {
                  id: `m-${Date.now()}`,
                  sender: 'manager',
                  text,
                  time: '16:02',
                  dateGroup: 'Сьогодні',
                  read: true,
                },
              ],
            }
          : t
      )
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
          packingInstruction: '1 коробка по 5 кг',
          qty: 5,
          unit: 'кг',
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
    outlet: string,
    items: PosCartItem[],
    paymentMethod: 'Готівка' | 'Картка'
  ) => {
    const nextNum = (posReceipts[0]?.number ?? 147) + 1;
    const total = calculatePosCartTotal(items);
    const receipt: PosReceipt = {
      id: `pos-${Date.now()}`,
      number: nextNum,
      outlet,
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
        counterparty: `Роздріб · ${outlet}`,
        type: 'Дохід',
        method: paymentMethod,
        amount: total,
        exported1C: false,
      },
      ...prev,
    ]);
    // Decrease outlet stock
    setProducts((prev) =>
      prev.map((p) => {
        const sold = items.find((i) => i.productId === p.id);
        if (!sold) return p;
        if (outlet === 'Точка «Центр»') {
          return { ...p, stockCenter: Math.max(0, Math.round((p.stockCenter - sold.qty) * 100) / 100) };
        }
        if (outlet === 'Точка «Привоз»') {
          return { ...p, stockPrivoz: Math.max(0, Math.round((p.stockPrivoz - sold.qty) * 100) / 100) };
        }
        return { ...p, stockTairova: Math.max(0, Math.round((p.stockTairova - sold.qty) * 100) / 100) };
      })
    );
    showToast(`Чек №${nextNum} (${formatCurrencyUk(total, 2)}) збережено офлайн`);
  };

  const handleExport1C = () => {
    setPosReceipts((prev) => prev.map((r) => ({ ...r, exportedTo1C: true })));
    setFinanceOps((prev) => prev.map((op) => ({ ...op, exported1C: true })));
    showToast('Дані вивантажено в 1С (CSV UTF-8)');
  };

  const leadsBadge = leads.filter((l) => l.stage === 'new').length;
  const chatsBadge = threads.reduce((s, t) => s + t.unreadCount, 0) + 46;

  const activeOrder = selectedOrderId
    ? orders.find((o) => o.id === selectedOrderId) ?? orders[0]
    : null;

  if (!authUser) {
    return (
      <LoginScreen
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((v) => !v)}
        onLogin={handleLogin}
      />
    );
  }

  return (
    <div className="pinta-canvas min-h-screen flex gap-3.5 p-2.5 md:p-[10px]">
      <Sidebar
        activeScreen={activeScreen}
        onSelectScreen={handleSelectScreen}
        leadsBadge={leadsBadge}
        chatsBadge={chatsBadge}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((v) => !v)}
        onOpenSearch={() => setSearchOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        userName={authUser.displayName}
        userInitial={authUser.initial}
        onLogout={handleLogout}
      />

      <main className="flex-1 min-w-0 px-1.5 md:px-3 pt-1.5">
        {activeScreen === 'home' && (
          <HomeScreen
            period={dashboardPeriod}
            onChangePeriod={setDashboardPeriod}
            orders={orders}
            products={products}
            onNavigate={handleSelectScreen}
            onCreateShipmentFromLowStock={() => handleCreateShipment('Точка «Центр»')}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            userName={authUser.displayName}
          />
        )}

        {activeScreen === 'orders' && !activeOrder && (
          <OrdersScreen
            orders={orders}
            clients={clients}
            onOpenOrder={handleOpenOrder}
            onChangeStage={handleOrderStageChange}
            onAddOrder={(o) => {
              setOrders((prev) => [o, ...prev]);
              showToast(`Замовлення ${o.number} створено`);
            }}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {activeScreen === 'orders' && activeOrder && (
          <OrderDetailScreen
            order={activeOrder}
            client={clients.find((c) => c.id === activeOrder.clientId)}
            onBack={() => setSelectedOrderId(null)}
            onChangeStage={handleOrderStageChange}
            onAddComment={handleAddOrderComment}
            onTogglePaid={handleToggleOrderPaid}
            onOpenChat={() => handleSelectScreen('chats')}
          />
        )}

        {activeScreen === 'leads' && (
          <LeadsScreen
            leads={leads}
            onAddLead={(lead) => {
              setLeads((prev) => [lead, ...prev]);
              showToast(`Лід «${lead.clientName}» додано`);
            }}
            onConvertLeadToOrder={handleConvertLeadToOrder}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {activeScreen === 'chats' && (
          <ChatsScreen
            threads={threads}
            clients={clients}
            leads={leads}
            activeThreadId={activeThreadId}
            onSelectThread={(id) => {
              setActiveThreadId(id);
              setThreads((prev) =>
                prev.map((t) => (t.id === id ? { ...t, unreadCount: 0 } : t))
              );
            }}
            onSendMessage={handleSendChatMessage}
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
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {activeScreen === 'clients' && (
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

        {activeScreen === 'products' && (
          <ProductsScreen
            products={products}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {activeScreen === 'warehouse' && (
          <WarehouseScreen
            key={warehouseInitialTab}
            products={products}
            shipments={shipments}
            receipts={receipts}
            initialTab={warehouseInitialTab}
            onTogglePickingItem={handleTogglePickingItem}
            onCompleteShipment={handleCompleteShipment}
            onAddReceipt={handleAddReceipt}
            onAdjustInventory={handleAdjustInventory}
            onCreateShipment={handleCreateShipment}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {activeScreen === 'pos' && (
          <PosScreen
            products={products}
            receipts={posReceipts}
            onRecordSale={handleRecordPosSale}
            onExport1C={handleExport1C}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {activeScreen === 'finance' && (
          <FinanceScreen
            operations={financeOps}
            onExport1C={handleExport1C}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {activeScreen === 'tasks' && (
          <TasksScreen
            tasks={tasks}
            onToggleTask={(id) =>
              setTasks((prev) =>
                prev.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t))
              )
            }
            onAddTask={(task) => {
              setTasks((prev) => [task, ...prev]);
              showToast('Задачу додано');
            }}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {activeScreen === 'assistant' && (
          <AssistantScreen
            conversations={assistantConvs}
            products={products}
            onSendPrompt={(convId, prompt, reply: AssistantMessage) => {
              setAssistantConvs((prev) =>
                prev.map((c) =>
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
                )
              );
            }}
            onNewConversation={() => {
              const id = `as-${Date.now()}`;
              setAssistantConvs((prev) => [
                {
                  id,
                  title: 'Новий розрахунок КП',
                  preview: 'Запитайте про ціни, залишки або текст для клієнта…',
                  time: 'щойно',
                  status: 'open',
                  messages: [],
                },
                ...prev,
              ]);
            }}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}

        {activeScreen === 'settings' && (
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
          />
        )}

        {activeScreen === 'errors' && (
          <ErrorsScreen onOpenMobileMenu={() => setMobileMenuOpen(true)} />
        )}

        {activeScreen === 'trash' && (
          <TrashScreen onOpenMobileMenu={() => setMobileMenuOpen(true)} />
        )}
      </main>

      {/* Global Search Modal */}
      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        orders={orders}
        clients={clients}
        products={products}
        leads={leads}
        onSelectOrder={handleOpenOrder}
        onNavigate={handleSelectScreen}
      />

      {/* Fixed bottom-right Floating Pill Button 'Асистент' */}
      {activeScreen !== 'assistant' && (
        <button
          type="button"
          onClick={() => handleSelectScreen('assistant')}
          aria-label="Відкрити Асистент"
          className={`${
            activeScreen === 'pos' ? 'hidden md:inline-flex' : 'inline-flex'
          } fixed right-5 bottom-5 z-30 h-11 px-4 rounded-full items-center justify-center gap-2 bg-gradient-to-r from-[#8F94E8]/85 to-[#B6B8F4]/90 backdrop-blur-md border border-white/80 text-[#12141A] text-[13.5px] font-semibold shadow-lg hover:scale-[1.02] transition-transform cursor-pointer whitespace-nowrap`}
        >
          <Sparkles className="w-4 h-4 shrink-0" strokeWidth={1.8} />
          Асистент
        </button>
      )}

      {/* Subtle Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full bg-[#12141A] text-white text-[13px] font-medium shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
