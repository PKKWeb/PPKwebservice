import React, { useEffect, useState } from 'react';
import {
  Plus,
  ArrowLeft,
  Paperclip,
  Send,
  Minimize2,
  Trash2,
  Sparkles,
} from 'lucide-react';
import type {
  AssistantConversation,
  AssistantMessage,
  EmployeeClassDefinition,
  EmployeeClassId,
  Product,
  UserProfile,
} from '../types/crm';
import { formatQtyUk } from '../utils/formatters';
import { MobileHeaderButton } from '../components/Sidebar';
import { sendAssistantChatRequest } from '../../security/clientAuth';

interface AssistantScreenProps {
  currentUser: UserProfile;
  classDefinition: EmployeeClassDefinition;
  conversations: AssistantConversation[];
  products: Product[];
  onSendPrompt: (convId: string, prompt: string, reply: AssistantMessage) => void;
  onNewConversation: () => void;
  onOpenMobileMenu: () => void;
}

const CLASS_QUICK_PROMPTS: Record<EmployeeClassId, string[]> = {
  owner: [
    'Зведення по класах',
    'Набір до вихідних',
    'Чого бракує на складі',
    'Виторг і прибуток',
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
    'Звірка кас POS',
    'Податок ФОП 6%',
    'Готовність до 1С',
    'Маржинальність',
  ],
};

export const AssistantScreen: React.FC<AssistantScreenProps> = ({
  currentUser,
  classDefinition,
  conversations,
  products,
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
  const messagesEndRef = React.useRef<HTMLDivElement | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [conversations, activeId, loading]);

  useEffect(() => {
    if (conversations.length > prevConvCount && conversations[0]) {
      setActiveId(conversations[0].id);
    }
    setPrevConvCount(conversations.length);
  }, [conversations, prevConvCount]);

  const activeConv = conversations.find((c) => c.id === activeId) ?? conversations[0];
  const quickPrompts = CLASS_QUICK_PROMPTS[currentUser.classId] ?? CLASS_QUICK_PROMPTS.owner;

  const buildSmartReply = (text: string): AssistantMessage => {
    const lower = text.toLowerCase();
    if (
      lower.includes('склад') ||
      lower.includes('бракує') ||
      lower.includes('комплект') ||
      lower.includes('зони') ||
      lower.includes('закінчується')
    ) {
      const low = products.filter((p) => p.stockCenter <= p.minStock || p.stockWarehouse <= 10);
      return {
        id: `am-${Date.now()}`,
        role: 'assistant',
        text: `Ось позиції з мінімальним залишком для класу «${classDefinition.shortName}»:`,
        table: {
          headers: ['Товар', 'Склад', 'Центр', 'Мінімум'],
          rows: low.slice(0, 4).map((p) => [
            p.name,
            formatQtyUk(p.stockWarehouse, p.unit),
            formatQtyUk(p.stockCenter, p.unit),
            formatQtyUk(p.minStock, p.unit),
          ]),
        },
        note: 'Рекомендую сформувати заявку з холодної зони A або надіслати запит у Telegram команді.',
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
      return {
        id: `am-${Date.now()}`,
        role: 'assistant',
        text: `Фінансовий розрахунок для ${currentUser.displayName} (${classDefinition.shortName}):`,
        table: {
          headers: ['Стаття', 'База', 'Сума', 'Примітка'],
          rows: [
            ['Податок ФОП 6%', '1 810 635 грн', '108 638 грн', 'За поточний квартал'],
            ['Післяплата замовлень', '3 передзамовлення', '3 970 грн', 'Самовивіз та кур’єр'],
            ['Експорт чеків POS в 1С', 'CSV UTF-8', '96,2% готово', 'Перевірити офлайн-чергу'],
          ],
        },
        note: 'Можете одразу вивантажити реєстр у розділі Фінанси.',
      };
    }

    if (lower.includes('зміни') || lower.includes('офлайн') || lower.includes('pos')) {
      return {
        id: `am-${Date.now()}`,
        role: 'assistant',
        text: `Оперативне зведення по касі (${currentUser.primaryOutlet}):`,
        table: {
          headers: ['Показник', 'Значення', 'Статус'],
          rows: [
            ['Картка / Готівка', '58% / 42%', 'Ок'],
            ['Офлайн-чеків у базі', '2 чеки (856 грн)', 'Готово до 1С'],
            ['Залишок Крафтовий IPA', '12 л', 'Передано в Telegram'],
          ],
        },
        note: 'Усі офлайн-чеки збережені локально та не загубляться при перезавантаженні.',
      };
    }

    return {
      id: `am-${Date.now()}`,
      role: 'assistant',
      text: `Персональна підказка для ${currentUser.fullName} (${classDefinition.shortName}):`,
      table: {
        headers: ['Позиція', 'Обсяг', 'Ціна', 'Сума'],
        rows: [
          ['Львівське світле (розлив)', '10 л (ПЕТ 2 л ×5)', '62,00 грн/л', '620 грн'],
          ['Вобла в’ялена', '1,5 кг', '640,00 грн/кг', '960 грн'],
        ],
      },
      clientQuote:
        '«Доброго дня! Разом за 10 л Львівського світлого та 1,5 кг вобли — 1 580 грн. Можна забрати сьогодні на Точці «Центр» або оформити кур’єрську доставку по Одесі.»',
    };
  };

  const handleSubmit = async (textToSend?: string) => {
    const prompt = (textToSend ?? input).trim();
    if (!prompt || !activeConv || loading) return;
    if (!textToSend) setInput('');
    setLoading(true);
    setAiNotice(null);

    try {
      const result = await sendAssistantChatRequest({
        prompt,
        mode,
        conversationHistory: activeConv.messages,
      });

      if (result.ok) {
        onSendPrompt(activeConv.id, prompt, result.data);
      } else {
        const errorMsg = result.message || 'ШІ тимчасово недоступний';
        setAiNotice(errorMsg);
        const fallback = buildSmartReply(prompt);
        onSendPrompt(activeConv.id, prompt, {
          ...fallback,
          note: fallback.note ? `${fallback.note} • (${errorMsg})` : `(${errorMsg})`,
        });
      }
    } catch {
      setAiNotice('Мережевий збій — відповідь сформовано в офлайн-режимі');
      const fallback = buildSmartReply(prompt);
      onSendPrompt(activeConv.id, prompt, fallback);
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

        <div className="flex items-center gap-2 shrink-0">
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

      {/* Telegram-style Master-Detail Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3.5 overflow-hidden transition-all duration-300">
        {/* Left Card: Conversations List (Collapsible on desktop, full-step on mobile) */}
        <div
          data-testid="assistant-list-panel"
          className={`${
            mobilePanel === 'list' ? 'flex' : 'hidden lg:flex'
          } ${
            collapsedList ? 'lg:col-span-1 xl:col-span-1 p-2 items-center' : 'lg:col-span-4 xl:col-span-3 p-3.5 sm:p-4'
          } glass-card rounded-[24px] flex-col gap-3 min-h-0 min-w-0 overflow-hidden transition-all duration-300 relative`}
        >
          <div className="w-full flex items-center justify-between gap-2 shrink-0">
            {!collapsedList && (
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
            )}

            <button
              type="button"
              onClick={() => setCollapsedList(!collapsedList)}
              title={collapsedList ? 'Розгорнути історію розмов' : 'Згорнути історію розмов'}
              aria-label={collapsedList ? 'Розгорнути історію розмов' : 'Згорнути історію розмов'}
              className="w-9 h-9 rounded-full bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 border border-black/8 dark:border-white/15 inline-flex items-center justify-center text-[#12141A] dark:text-white cursor-pointer shrink-0"
            >
              {collapsedList ? (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" /></svg>
              ) : (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" /></svg>
              )}
            </button>
          </div>

          {!collapsedList && (
            <>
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
            </>
          )}

          {collapsedList && (
            <div className="flex-1 flex flex-col items-center gap-2 overflow-y-auto thin-scroll pt-2">
              {conversations.map((c) => {
                const active = c.id === activeConv?.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    title={c.title}
                    onClick={() => {
                      setActiveId(c.id);
                      setMobilePanel('thread');
                    }}
                    className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-[13px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#12141A] text-white dark:bg-white dark:text-[#12141A]'
                        : 'bg-white/60 dark:bg-white/10 text-[#12141A] dark:text-white hover:bg-white dark:hover:bg-white/20'
                    }`}
                  >
                    {c.title.slice(0, 2).toUpperCase()}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Card: Chat Workspace (Enlarged dynamically when sidebar is collapsed) */}
        <div
          data-testid="assistant-thread-panel"
          className={`${
            mobilePanel === 'thread' ? 'flex' : 'hidden lg:flex'
          } ${
            collapsedList ? 'lg:col-span-11 xl:col-span-11' : 'lg:col-span-8 xl:col-span-9'
          } glass-card rounded-[24px] p-3.5 sm:p-4 md:p-5 flex-col min-h-0 min-w-0 overflow-hidden transition-all duration-300`}
        >
          {activeConv && (
            <>
              {/* Top Bar */}
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-black/5 dark:border-white/10">
                <div className="flex items-center gap-2 min-w-0 flex-1">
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
                    <span className="truncate">{activeConv.title}</span>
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
                {activeConv.messages.length === 0 ? (
                  <div className="rounded-[20px] bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 p-5 text-[13.5px] text-[#5D6475] dark:text-[#B8C5D9]">
                    Персональний асистент для <strong className="text-[#12141A] dark:text-white">{currentUser.fullName}</strong> ({classDefinition.name}). Оберіть швидкий запит нижче або напишіть своє питання.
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
          )}
        </div>
      </div>
    </div>
  );
};
