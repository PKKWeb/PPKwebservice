import React, { useEffect, useState } from 'react';
import {
  Database,
  Plus,
  ArrowLeft,
  Paperclip,
  Send,
  Minimize2,
  Trash2,
  Sparkles,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import type {
  AssistantConversation,
  AssistantEnvironmentContextSnapshot,
  AssistantMessage,
  Client,
  CrmTask,
  EmployeeClassDefinition,
  EmployeeClassId,
  Order,
  PosReceipt,
  Product,
  StoreTransfer,
  UserProfile,
} from '../types/crm';
import { formatCurrencyUk, formatQtyUk } from '../utils/formatters';
import { MobileHeaderButton } from '../components/Sidebar';
import {
  fetchAssistantContext,
  sendAssistantChatRequest,
} from '../../security/clientAuth';

interface AssistantScreenProps {
  currentUser: UserProfile;
  classDefinition: EmployeeClassDefinition;
  conversations: AssistantConversation[];
  products: Product[];
  orders?: Order[];
  posReceipts?: PosReceipt[];
  transfers?: StoreTransfer[];
  tasks?: CrmTask[];
  clients?: Client[];
  dbRefreshKey?: number;
  onEnsureConversation?: () => string;
  onSendPrompt: (convId: string, prompt: string, reply: AssistantMessage) => void;
  onNewConversation: () => void;
  onOpenMobileMenu: () => void;
}

const CLASS_QUICK_PROMPTS: Record<EmployeeClassId, string[]> = {
  owner: [
    'Зведення по класах',
    'Ліміт ФОП 3-ї групи 2026',
    'Чого бракує на складі',
    'Виторг і прибуток',
  ],
  manager: [
    'Операційний P&L точок',
    'Активні переміщення',
    'Чого бракує на складі',
    'Набір до вихідних',
  ],
  warehouse_keeper: [
    'Чого бракує на складі',
    'План комплектації кег',
    'Залишки холодної зони',
    'Рекомендація замовлення',
  ],
  cashier: [
    'Підсумок зміни POS',
    'Що закінчується на точці',
    'Офлайн-чеки в черзі',
    'Набір до вихідних',
  ],
  accountant: [
    'Звірка Z-звітів з IBAN',
    'ЄП 5% + ВЗ 1% + Акциз 5%',
    'Критерій 2 МЗП (17 294 грн)',
    'Реєстр Форми № 496',
  ],
};

export const AssistantScreen: React.FC<AssistantScreenProps> = ({
  currentUser,
  classDefinition,
  conversations,
  products,
  orders = [],
  posReceipts = [],
  transfers = [],
  tasks = [],
  clients = [],
  dbRefreshKey = 0,
  onEnsureConversation,
  onSendPrompt,
  onNewConversation,
  onOpenMobileMenu,
}) => {
  const [activeId, setActiveId] = useState(conversations[0]?.id ?? '');
  const [convTab, setConvTab] = useState<'open' | 'closed' | 'memory'>('open');
  const [mode, setMode] = useState<'fast' | 'normal' | 'smart'>('smart');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [mobilePanel, setMobilePanel] = useState<'list' | 'thread'>('list');
  const [prevConvCount, setPrevConvCount] = useState(conversations.length);
  const [collapsedList, setCollapsedList] = useState(false);
  const [envContext, setEnvContext] = useState<AssistantEnvironmentContextSnapshot | null>(null);
  const messagesEndRef = React.useRef<HTMLDivElement | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ctx = await fetchAssistantContext();
      if (!cancelled && ctx) {
        setEnvContext(ctx);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dbRefreshKey]);

  useEffect(() => {
    scrollToBottom();
  }, [conversations, activeId, loading]);

  useEffect(() => {
    if (conversations.length > prevConvCount && conversations[0]) {
      setActiveId(conversations[0].id);
    }
    setPrevConvCount(conversations.length);
  }, [conversations, prevConvCount]);

  const activeConv = conversations.find((c) => c.id === activeId) ?? conversations[0] ?? null;
  const quickPrompts = CLASS_QUICK_PROMPTS[currentUser.classId] ?? CLASS_QUICK_PROMPTS.owner;

  const lowStockList = products.filter(
    (p) => p.stockCenter <= p.minStock || p.stockWarehouse <= p.minStock
  );

  const buildSmartReply = (text: string): AssistantMessage => {
    const lower = text.toLowerCase();
    const totalOrdersRevenue = orders
      .filter((o) => o.stage !== 'cancelled' && o.stage !== 'defect')
      .reduce((s, o) => s + o.amount, 0);
    const receiptsTotal =
      envContext && envContext.databaseConnected
        ? envContext.receiptsTotalUah
        : posReceipts.reduce((s, r) => s + r.total, 0);
    const receiptsCount =
      envContext && envContext.databaseConnected ? envContext.receiptsCount : posReceipts.length;
    const totalRevenue = Math.round((totalOrdersRevenue + receiptsTotal) * 100) / 100;
    const taxFop6 = Math.round(totalRevenue * 0.06 * 100) / 100;
    const debtTotal = orders.reduce((s, o) => s + o.debtAmount, 0);
    const cashSum = posReceipts
      .filter((r) => r.paymentMethod === 'Готівка')
      .reduce((s, r) => s + r.total, 0);
    const cardSum = posReceipts
      .filter((r) => r.paymentMethod === 'Картка')
      .reduce((s, r) => s + r.total, 0);

    if (
      lower.includes('склад') ||
      lower.includes('бракує') ||
      lower.includes('комплект') ||
      lower.includes('зони') ||
      lower.includes('закінчується')
    ) {
      return {
        id: `am-${Date.now()}`,
        role: 'assistant',
        text: `Стан складу та залишків для класу «${classDefinition.shortName}» (${products.length} позицій у CRM):`,
        table: {
          headers: ['Товар', 'Склад', 'Центр', 'Мінімум'],
          rows:
            lowStockList.length > 0
              ? lowStockList.slice(0, 5).map((p) => [
                  p.name,
                  formatQtyUk(p.stockWarehouse, p.unit),
                  formatQtyUk(p.stockCenter, p.unit),
                  formatQtyUk(p.minStock, p.unit),
                ])
              : [['Критичних позицій немає', '0', '0', '—']],
        },
        note: `Позицій нижче мінімуму: ${lowStockList.length}. У базі каталогу PostgreSQL: ${envContext?.catalogTotalSkus ?? 0} SKU.`,
      };
    }

    if (
      lower.includes('податок') ||
      lower.includes('1с') ||
      lower.includes('виторг') ||
      lower.includes('звірк') ||
      lower.includes('прибуток') ||
      lower.includes('марж')
    ) {
      const exportedPct =
        receiptsCount > 0
          ? Math.round((posReceipts.filter((r) => r.exportedTo1C).length / receiptsCount) * 100)
          : 0;
      return {
        id: `am-${Date.now()}`,
        role: 'assistant',
        text: `Фінансовий зріз із реальних даних для ${currentUser.displayName} (${classDefinition.shortName}):`,
        table: {
          headers: ['Стаття', 'База', 'Сума / Значення', 'Примітка'],
          rows: [
            ['Загальний виторг', `${orders.length} замовл. / ${receiptsCount} чеків`, formatCurrencyUk(totalRevenue, 2), 'Фактичні дані'],
            ['Податок ФОП 6%', formatCurrencyUk(totalRevenue, 2), formatCurrencyUk(taxFop6, 2), 'Автоматичний розрахунок'],
            ['Післяплата замовлень', `${orders.filter((o) => o.debtAmount > 0).length} зам.`, formatCurrencyUk(debtTotal, 2), 'Очікується оплата'],
            ['Експорт чеків в 1С', `${receiptsCount} чеків`, `${exportedPct}% вивантажено`, `Відмов термінала: ${envContext?.declinedTransactionsCount ?? 0}`],
          ],
        },
        note: 'Показники починаються з 0 та оновлюються автоматично після кожного продажу чи замовлення.',
      };
    }

    if (lower.includes('зміни') || lower.includes('офлайн') || lower.includes('pos') || lower.includes('кас')) {
      return {
        id: `am-${Date.now()}`,
        role: 'assistant',
        text: `Оперативне зведення по касі (${currentUser.primaryOutlet}):`,
        table: {
          headers: ['Показник', 'Значення', 'Статус'],
          rows: [
            ['Виторг (Картка / Готівка)', `${formatCurrencyUk(cardSum, 2)} / ${formatCurrencyUk(cashSum, 2)}`, receiptsCount > 0 ? 'Ок' : 'Поки 0'],
            ['Проведених чеків', `${receiptsCount} (${formatCurrencyUk(receiptsTotal, 2)})`, 'Актуально'],
            ['Транзакцій у БД / Відмов', `${envContext?.transactionsCount ?? 0} / ${envContext?.declinedTransactionsCount ?? 0}`, 'PostgreSQL'],
          ],
        },
        note: 'Кожен чек і кожна транзакція (включно з відмовами) зберігаються окремо.',
      };
    }

    return {
      id: `am-${Date.now()}`,
      role: 'assistant',
      text: `Поточне зведення ERP для ${currentUser.fullName} (${classDefinition.shortName}):`,
      table: {
        headers: ['Модуль', 'Показник', 'Значення'],
        rows: [
          ['Продажі', 'Чеків / Замовлень', `${receiptsCount} / ${orders.length}`],
          ['Виручка', 'Фактично проведено', formatCurrencyUk(totalRevenue, 2)],
          ['Клієнти / Переміщення / Задачі', 'Активні записи', `${clients.length} / ${transfers.length} / ${tasks.filter((t) => !t.completed).length}`],
          ['Каталог / Склад', 'Номенклатура БД / CRM', `${envContext?.catalogTotalSkus ?? 0} / ${products.length}`],
        ],
      },
      note: 'Надішліть запитання про продажі, склад, термінал або задачі — асистент відповість за актуальним станом бази.',
    };
  };

  const handleSubmit = async (textToSend?: string) => {
    const prompt = (textToSend ?? input).trim();
    if (!prompt || loading) return;
    const targetConvId = activeConv?.id ?? onEnsureConversation?.() ?? '';
    if (!targetConvId) return;
    if (!textToSend) setInput('');
    setLoading(true);
    setAiNotice(null);

    const history = activeConv?.messages ?? [];
    const localReceiptsTotalUah =
      Math.round(posReceipts.reduce((s, r) => s + r.total, 0) * 100) / 100;

    try {
      const result = await sendAssistantChatRequest({
        prompt,
        mode,
        conversationHistory: history,
        workspaceContext: {
          ordersCount: orders.length,
          leadsCount: transfers.length,
          tasksOpenCount: tasks.filter((t) => !t.completed).length,
          lowStockCount: lowStockList.length,
          productsCount: products.length,
          clientsCount: clients.length,
          localReceiptsCount: posReceipts.length,
          localReceiptsTotalUah,
        },
      });

      if (result.ok) {
        onSendPrompt(targetConvId, prompt, result.data);
      } else {
        const errorMsg = result.message || 'ШІ тимчасово недоступний';
        setAiNotice(errorMsg);
        const fallback = buildSmartReply(prompt);
        onSendPrompt(targetConvId, prompt, {
          ...fallback,
          note: fallback.note ? `${fallback.note} • (${errorMsg})` : `(${errorMsg})`,
        });
      }
      const latestCtx = await fetchAssistantContext();
      if (latestCtx) setEnvContext(latestCtx);
    } catch {
      setAiNotice('Мережевий збій — відповідь сформовано з локального зрізу ERP');
      const fallback = buildSmartReply(prompt);
      onSendPrompt(targetConvId, prompt, fallback);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      data-testid="assistant-workspace"
      className="h-full min-h-0 flex flex-col gap-3 overflow-hidden"
    >
      {/* Top Title Row (hidden on mobile thread view so AI chat uses full screen cleanly) */}
      <div
        className={`${
          mobilePanel === 'thread' ? 'hidden lg:flex' : 'flex'
        } shrink-0 flex-wrap items-center justify-between gap-2.5`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <div className="min-w-0">
            <h1 className="text-[22px] md:text-[32px] font-bold tracking-[-0.02em] leading-[1.1] truncate">
              <span className="text-[#12141A] dark:text-white">Асистент, </span>
              <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{currentUser.displayName}</span>
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            data-testid="assistant-db-status"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-card text-[11.5px] font-medium text-[#4B5263] dark:text-[#C5D2E6] tabular-nums"
          >
            <Database className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8]" />
            <span>
              БД: {envContext?.databaseConnected ? 'PostgreSQL' : 'Локально'} · SKU:{' '}
              {envContext?.catalogTotalSkus ?? 0} · Чеки: {envContext?.receiptsCount ?? posReceipts.length}{' '}
              · Транзакції: {envContext?.transactionsCount ?? 0} · Логи: {envContext?.recentLogs.length ?? 0}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091] text-[12px] font-semibold border border-[#3F9B5B]/25">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Gemini AI</span>
          </span>
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full glass-card text-[12px] font-semibold text-[#12141A] dark:text-white">
            <span
              style={{ backgroundColor: classDefinition.badgeColor }}
              className="w-2 h-2 rounded-full shrink-0"
            />
            <span>{classDefinition.shortName}</span>
            <span className="hidden sm:inline text-[#8A91A3] dark:text-[#A8B7CE] font-normal">
              · {currentUser.telegram}
            </span>
          </span>
        </div>
      </div>

      {/* Professional Master-Detail Flex Workspace */}
      <div className="flex-1 min-h-0 flex gap-3.5 overflow-hidden">
        {/* Left Card: Conversations List (Full collapse on desktop like ChatGPT/Linear, step 1 on mobile) */}
        {!collapsedList && (
          <div
            data-testid="assistant-list-panel"
            className={`${
              mobilePanel === 'list' ? 'flex' : 'hidden lg:flex'
            } w-full lg:w-[296px] xl:w-[320px] shrink-0 glass-card rounded-[24px] p-3.5 sm:p-4 flex-col gap-3 min-h-0 min-w-0 overflow-hidden`}
          >
            <div className="w-full flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onNewConversation();
                  setMobilePanel('thread');
                }}
                className="flex-1 h-10 shrink-0 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Нова розмова</span>
              </button>

              <button
                type="button"
                onClick={() => setCollapsedList(true)}
                title="Згорнути історію розмов"
                aria-label="Згорнути історію розмов"
                data-testid="assistant-collapse-list"
                className="hidden lg:inline-flex w-9 h-9 rounded-full bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 border border-black/8 dark:border-white/15 items-center justify-center text-[#12141A] dark:text-white cursor-pointer shrink-0 transition-colors"
              >
                <PanelLeftClose className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {[
                { id: 'open', label: 'Відкриті' },
                { id: 'closed', label: 'Закриті' },
                { id: 'memory', label: 'Пам’ять' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setConvTab(t.id as typeof convTab)}
                  className={`px-3 h-8 rounded-full text-[12.5px] font-medium inline-flex items-center justify-center cursor-pointer whitespace-nowrap ${
                    convTab === t.id
                      ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                      : 'text-[#5D6475] dark:text-[#C5D2E6] hover:bg-white/60 dark:hover:bg-white/10'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto space-y-2 thin-scroll">
              {conversations.map((c) => {
                const active = c.id === activeConv?.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    data-testid={`assistant-conv-item-${c.id}`}
                    onClick={() => {
                      setActiveId(c.id);
                      setMobilePanel('thread');
                    }}
                    className={`w-full text-left rounded-[16px] p-3 transition-colors cursor-pointer min-w-0 overflow-hidden ${
                      active
                        ? 'bg-white/95 dark:bg-white/15 shadow-xs border border-white dark:border-white/20'
                        : 'hover:bg-white/60 dark:hover:bg-white/10'
                    }`}
                  >
                    <div className="text-[13.5px] font-bold text-[#12141A] dark:text-white truncate">
                      {c.title}
                    </div>
                    <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] line-clamp-2 mt-0.5">
                      {c.preview}
                    </div>
                    <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] mt-1">{c.time}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Right Card: Chat Workspace (Expands to 100% width when sidebar is collapsed) */}
        <div
          data-testid="assistant-thread-panel"
          className={`${
            mobilePanel === 'thread' ? 'flex' : 'hidden lg:flex'
          } flex-1 glass-card rounded-[24px] p-3.5 sm:p-4 md:p-5 flex-col min-h-0 min-w-0 overflow-hidden`}
        >
            <>
              {/* Top Bar */}
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-black/5 dark:border-white/10">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {collapsedList && (
                    <button
                      type="button"
                      onClick={() => setCollapsedList(false)}
                      title="Показати історію розмов"
                      aria-label="Показати історію розмов"
                      data-testid="assistant-expand-list"
                      className="hidden lg:inline-flex h-8 px-2.5 rounded-full bg-white/85 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 border border-black/8 dark:border-white/15 items-center justify-center gap-1.5 text-[12px] font-medium text-[#12141A] dark:text-white cursor-pointer shrink-0 transition-colors"
                    >
                      <PanelLeftOpen className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>Історія</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setMobilePanel('list')}
                    aria-label="Назад до списку розмов"
                    data-testid="assistant-mobile-back"
                    className="lg:hidden w-9 h-9 rounded-full bg-white/85 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 border border-black/8 dark:border-white/15 inline-flex items-center justify-center text-[#12141A] dark:text-white cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  <span className="h-8 px-3 rounded-full bg-white/80 dark:bg-white/10 border border-black/8 dark:border-white/15 text-[12.5px] font-medium text-[#12141A] dark:text-white inline-flex items-center gap-1.5 min-w-0 max-w-full">
                    <span className="truncate">
                      {activeConv?.title ?? `Новий чат · ${classDefinition.shortName}`}
                    </span>
                  </span>

                  <div className="hidden sm:flex bg-white/60 dark:bg-white/10 rounded-full p-0.5 items-center shrink-0">
                    {[
                      { id: 'fast', label: 'Швидко' },
                      { id: 'normal', label: 'Звичайно' },
                      { id: 'smart', label: 'Найрозумніше' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMode(m.id as typeof mode)}
                        className={`px-3 h-7 rounded-full text-[12px] font-medium inline-flex items-center justify-center cursor-pointer whitespace-nowrap ${
                          mode === m.id
                            ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                            : 'text-[#5D6475] dark:text-[#C5D2E6]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="hidden sm:flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSubmit(quickPrompts[0])}
                    className="h-8 px-3 rounded-full bg-white/80 dark:bg-white/10 border border-black/8 dark:border-white/15 text-[12px] font-medium text-[#12141A] dark:text-white hover:bg-white dark:hover:bg-white/15 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                    Стиснути
                  </button>
                  <button
                    type="button"
                    onClick={onNewConversation}
                    className="h-8 px-3 rounded-full bg-white/80 dark:bg-white/10 border border-black/8 dark:border-white/15 text-[12px] font-medium text-[#12141A] dark:text-white hover:bg-white dark:hover:bg-white/15 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    Очистити
                  </button>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 min-h-0 overflow-y-auto py-3.5 space-y-3.5 thin-scroll">
                {!activeConv || activeConv.messages.length === 0 ? (
                  <div className="rounded-[20px] bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 p-5 text-[13.5px] text-[#5D6475] dark:text-[#B8C5D9] space-y-2">
                    <div>
                      Персональний асистент для <strong className="text-[#12141A] dark:text-white">{currentUser.fullName}</strong> ({classDefinition.name}) із доступом до реальної бази даних та ERP.
                    </div>
                    <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">
                      Зараз в оперативному обліку: {envContext?.receiptsCount ?? posReceipts.length} чеків,{' '}
                      {envContext?.transactionsCount ?? 0} транзакцій, {orders.length} замовлень,{' '}
                      {envContext?.catalogTotalSkus ?? 0} SKU в PostgreSQL. Оберіть швидкий запит нижче або напишіть питання.
                    </div>
                  </div>
                ) : (
                  activeConv.messages.map((msg) =>
                    msg.role === 'user' ? (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[85%] sm:max-w-[78%] rounded-[18px] bg-[#12141A] dark:bg-[#004B9B] text-white px-4 py-3 text-[13.5px]">
                          {msg.text}
                        </div>
                      </div>
                    ) : (
                      <div key={msg.id} className="flex justify-start min-w-0">
                        <div className="w-full sm:w-auto max-w-full sm:max-w-[85%] min-w-0 rounded-[20px] bg-white/95 dark:bg-white/10 border border-white dark:border-white/12 p-4 sm:p-5 space-y-3 shadow-xs text-[13.5px] overflow-hidden">
                          <div className="font-semibold text-[#12141A] dark:text-white">
                            {msg.text}
                          </div>

                          {msg.table && (
                            <>
                              {/* Mobile stacked cards so columns never clip on narrow phones */}
                              <div className="sm:hidden space-y-2" data-testid="assistant-mobile-cards">
                                {msg.table.rows.map((row, idx) => (
                                  <div
                                    key={idx}
                                    className="rounded-[14px] bg-black/[0.03] dark:bg-white/[0.06] border border-black/5 dark:border-white/10 px-3 py-2.5 space-y-1.5"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <span className="text-[13px] font-semibold text-[#12141A] dark:text-white">
                                        {row[0]}
                                      </span>
                                      {row.length > 1 && (
                                        <span className="text-[12.5px] font-bold text-[#004B9B] dark:text-[#7CD4F8] tabular-nums shrink-0">
                                          {row[row.length - 1]}
                                        </span>
                                      )}
                                    </div>
                                    {row.slice(1, -1).map((cell, cIdx) => (
                                      <div
                                        key={cIdx}
                                        className="flex items-baseline justify-between gap-2 text-[12px]"
                                      >
                                        <span className="text-[#8A91A3] dark:text-[#A8B7CE] shrink-0">
                                          {msg.table!.headers[cIdx + 1]}:
                                        </span>
                                        <span className="text-[#12141A] dark:text-[#E2EAF5] text-right tabular-nums">
                                          {cell}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                ))}
                              </div>

                              {/* Desktop / Tablet horizontal table */}
                              <div className="hidden sm:block overflow-x-auto thin-scroll">
                                <table className="w-full text-left border-collapse text-[13px]">
                                  <thead>
                                    <tr className="text-[#8A91A3] dark:text-[#A8B7CE] border-b border-black/6 dark:border-white/10">
                                      {msg.table.headers.map((h) => (
                                        <th key={h} className="py-2 pr-4 font-medium whitespace-nowrap">
                                          {h}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-black/5 dark:divide-white/10 text-[#12141A] dark:text-white">
                                    {msg.table.rows.map((row, idx) => (
                                      <tr key={idx}>
                                        {row.map((cell, cIdx) => (
                                          <td
                                            key={cIdx}
                                            className={`py-2 pr-4 tabular-nums ${
                                              cIdx === row.length - 1 ? 'font-bold' : ''
                                            }`}
                                          >
                                            {cell}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </>
                          )}

                          {msg.note && <p className="text-[#5D6475] dark:text-[#B8C5D9] text-[13px]">{msg.note}</p>}

                          {msg.clientQuote && (
                            <div className="space-y-1">
                              <div className="text-[12px] font-semibold text-[#12141A] dark:text-white">
                                Текст для клієнта:
                              </div>
                              <p className="italic text-[#4B5263] dark:text-[#D1D6E3]">
                                {msg.clientQuote}
                              </p>
                            </div>
                          )}

                          {msg.footerAction && (
                            <div className="text-[12.5px] font-medium text-[#004B9B] dark:text-[#7CD4F8]">
                              {msg.footerAction}
                            </div>
                          )}

                          {msg.model && (
                            <div className="pt-1 flex items-center gap-1.5 text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">
                              <Sparkles className="w-3 h-3 text-[#3F9B5B]" />
                              <span>{msg.model}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  )
                )}

                {loading && (
                  <div className="flex justify-start min-w-0" data-testid="assistant-thinking-indicator">
                    <div className="rounded-[20px] bg-white/95 dark:bg-white/10 border border-white dark:border-white/12 p-3.5 px-4.5 flex items-center gap-3 text-[13px] text-[#5D6475] dark:text-[#B8C5D9] shadow-xs">
                      <span className="flex gap-1 items-center">
                        <span className="w-2 h-2 rounded-full bg-[#004B9B] dark:bg-[#7CD4F8] animate-bounce" />
                        <span className="w-2 h-2 rounded-full bg-[#004B9B] dark:bg-[#7CD4F8] animate-bounce [animation-delay:150ms]" />
                        <span className="w-2 h-2 rounded-full bg-[#004B9B] dark:bg-[#7CD4F8] animate-bounce [animation-delay:300ms]" />
                      </span>
                      <span>Асистент формує відповідь через Gemini AI…</span>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Quick Prompt Chips + Input */}
              <div className="shrink-0 pt-2 space-y-2 border-t border-black/5 dark:border-white/10">
                {aiNotice && (
                  <div className="px-3.5 py-1.5 rounded-[12px] bg-[#DFF2FC] dark:bg-[#1FA4DC]/20 text-[#004B9B] dark:text-[#7CD4F8] text-[12px] flex items-center justify-between gap-2">
                    <span className="truncate">{aiNotice}</span>
                    <button
                      type="button"
                      onClick={() => setAiNotice(null)}
                      className="cursor-pointer text-xs font-bold shrink-0 hover:opacity-75"
                    >
                      ✕
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar lg:flex-wrap pb-0.5">
                  {quickPrompts.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={loading}
                      onClick={() => handleSubmit(chip)}
                      className="h-8 px-3 rounded-full bg-white/85 dark:bg-white/10 border border-black/8 dark:border-white/15 text-[12px] font-medium text-[#4B5263] dark:text-[#D1D6E3] hover:bg-white dark:hover:bg-white/15 inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {chip}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSubmit();
                  }}
                  className="flex items-center gap-2 min-w-0"
                >
                  <div className="flex-1 min-w-0 h-10 sm:h-11 px-3.5 sm:px-4 rounded-full bg-white/90 dark:bg-white/10 border border-white dark:border-white/15 flex items-center gap-2.5">
                    <Paperclip className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                    <input
                      type="text"
                      disabled={loading}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder={`Запитайте асистента (${classDefinition.shortName})…`}
                      className="w-full min-w-0 bg-transparent text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none disabled:opacity-60"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading || !input.trim()}
                    aria-label="Надіслати"
                    className={`h-10 sm:h-11 px-4 sm:px-5 rounded-full text-white dark:text-[#12141A] text-[13.5px] font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-opacity ${
                      loading || !input.trim()
                        ? 'bg-[#8A91A3] dark:bg-[#A8B7CE] opacity-60 cursor-not-allowed'
                        : 'bg-[#12141A] dark:bg-white cursor-pointer hover:opacity-90'
                    }`}
                  >
                    <Send className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">{loading ? 'Обробка…' : 'Надіслати'}</span>
                  </button>
                </form>
              </div>
            </>
        </div>
      </div>
    </div>
  );
};
