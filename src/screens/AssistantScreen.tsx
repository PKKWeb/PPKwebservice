import React, { useState } from 'react';
import {
  Plus,
  ArrowLeft,
  Paperclip,
  Send,
  Minimize2,
  Trash2,
} from 'lucide-react';
import type { AssistantConversation, AssistantMessage, Product } from '../types/crm';
import { formatQtyUk } from '../utils/formatters';
import { MobileHeaderButton } from '../components/Sidebar';

interface AssistantScreenProps {
  conversations: AssistantConversation[];
  products: Product[];
  onSendPrompt: (convId: string, prompt: string, reply: AssistantMessage) => void;
  onNewConversation: () => void;
  onOpenMobileMenu: () => void;
}

export const AssistantScreen: React.FC<AssistantScreenProps> = ({
  conversations,
  products,
  onSendPrompt,
  onNewConversation,
  onOpenMobileMenu,
}) => {
  const [activeId, setActiveId] = useState(conversations[0]?.id ?? 'as-1');
  const [convTab, setConvTab] = useState<'open' | 'closed' | 'memory'>('open');
  const [mode, setMode] = useState<'fast' | 'normal' | 'smart'>('smart');
  const [input, setInput] = useState('');

  const activeConv = conversations.find((c) => c.id === activeId) ?? conversations[0];

  const buildSmartReply = (text: string): AssistantMessage => {
    const lower = text.toLowerCase();
    if (lower.includes('склад') || lower.includes('бракує')) {
      const low = products.filter((p) => p.stockCenter <= p.minStock || p.stockWarehouse <= 10);
      return {
        id: `am-${Date.now()}`,
        role: 'assistant',
        text: `Знайшов ${low.length} позиції з низьким залишком на складі та точках:`,
        table: {
          headers: ['Товар', 'Склад', 'Центр', 'Мінімум'],
          rows: low.slice(0, 4).map((p) => [
            p.name,
            formatQtyUk(p.stockWarehouse, p.unit),
            formatQtyUk(p.stockCenter, p.unit),
            formatQtyUk(p.minStock, p.unit),
          ]),
        },
        note: 'Рекомендую сформувати заявку на відвантаження з холодної зони A та стелажу D.',
      };
    }

    return {
      id: `am-${Date.now()}`,
      role: 'assistant',
      text: 'Підготував комерційний розрахунок на основі актуального прайсу Пінта CRM:',
      table: {
        headers: ['Позиція', 'Обсяг', 'Ціна', 'Сума'],
        rows: [
          ['Львівське світле (розлив)', '120 л (4 кеги)', '62,00 грн/л', '7 440 грн'],
          ['Вобла в’ялена', '5 кг (1 коробка)', '640,00 грн/кг', '3 200 грн'],
        ],
      },
      clientQuote:
        '«Доброго дня! Разом за 4 кеги Львівського світлого та коробку вобли — 10 640 грн. Доставка нашим кур’єром по Одесі завтра до 12:00.»',
    };
  };

  const handleSubmit = (textToSend?: string) => {
    const prompt = (textToSend ?? input).trim();
    if (!prompt || !activeConv) return;
    const reply = buildSmartReply(prompt);
    onSendPrompt(activeConv.id, prompt, reply);
    if (!textToSend) setInput('');
  };

  return (
    <div className="h-[calc(100vh-30px)] flex flex-col gap-4 pb-2">
      <div className="flex items-center gap-3">
        <MobileHeaderButton onOpen={onOpenMobileMenu} />
        <h1 className="text-[30px] md:text-[42px] font-bold tracking-[-0.02em] leading-none">
          <span className="text-[#12141A] dark:text-white">Асистент, </span>
          <span className="text-[#8A91A3]">розрахунки, КП, питання по CRM</span>
        </h1>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Card: Conversations */}
        <div className="lg:col-span-4 xl:col-span-3 glass-card rounded-[24px] p-4 flex flex-col gap-3 min-h-0 min-w-0 overflow-hidden">
          <button
            type="button"
            onClick={onNewConversation}
            className="w-full h-11 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Нова розмова
          </button>

          <div className="flex items-center gap-1.5">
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
                    : 'text-[#5D6475] dark:text-[#B5BDCE] hover:bg-white/60'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 thin-scroll">
            {conversations.map((c) => {
              const active = c.id === activeConv?.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveId(c.id)}
                  className={`w-full text-left rounded-[16px] p-3 transition-colors cursor-pointer min-w-0 overflow-hidden ${
                    active ? 'bg-white/95 dark:bg-white/15 shadow-xs border border-white' : 'hover:bg-white/60 dark:hover:bg-white/10'
                  }`}
                >
                  <div className="text-[13.5px] font-bold text-[#12141A] dark:text-white truncate">
                    {c.title}
                  </div>
                  <div className="text-[12px] text-[#8A91A3] line-clamp-2 mt-0.5">{c.preview}</div>
                  <div className="text-[11px] text-[#8A91A3] mt-1">{c.time}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Card: Chat Workspace */}
        <div className="lg:col-span-8 xl:col-span-9 glass-card rounded-[24px] p-4 md:p-5 flex flex-col min-h-0 min-w-0 overflow-hidden">
          {activeConv && (
            <>
              {/* Top Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-black/5">
                <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                  <span className="h-8 px-3 rounded-full bg-white/80 dark:bg-white/10 border border-black/8 text-[12.5px] font-medium inline-flex items-center gap-1.5 max-w-full min-w-0">
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{activeConv.title}</span>
                  </span>

                  <div className="bg-white/60 dark:bg-white/10 rounded-full p-0.5 flex items-center">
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
                          mode === m.id ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]' : 'text-[#5D6475] dark:text-[#B5BDCE]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="h-8 px-3 rounded-full bg-white/80 dark:bg-white/10 border border-black/8 text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                    Стиснути
                  </button>
                  <button
                    type="button"
                    className="h-8 px-3 rounded-full bg-white/80 dark:bg-white/10 border border-black/8 text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    Очистити
                  </button>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto py-4 space-y-4 thin-scroll">
                {activeConv.messages.map((msg) =>
                  msg.role === 'user' ? (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[78%] rounded-[18px] bg-[#12141A] text-white px-4 py-3 text-[13.5px]">
                        {msg.text}
                      </div>
                    </div>
                  ) : (
                    <div key={msg.id} className="flex justify-start">
                      <div className="max-w-[85%] rounded-[20px] bg-white/95 dark:bg-white/10 border border-white p-5 space-y-3 shadow-xs text-[13.5px]">
                        <div className="font-semibold text-[#12141A] dark:text-white">
                          {msg.text}
                        </div>

                        {msg.table && (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-[13px]">
                              <thead>
                                <tr className="text-[#8A91A3] border-b border-black/6">
                                  {msg.table.headers.map((h) => (
                                    <th key={h} className="py-2 pr-4 font-medium">
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-black/5">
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
                        )}

                        {msg.note && <p className="text-[#5D6475] text-[13px]">{msg.note}</p>}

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
                          <div className="text-[12.5px] font-medium text-[#3B408C]">
                            {msg.footerAction}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                )}
              </div>

              {/* Quick Prompt Chips + Input */}
              <div className="pt-2 space-y-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    'Розрахувати',
                    'КП клієнту',
                    'Що відповісти',
                    'Чого бракує на складі',
                    'Коротко про це',
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleSubmit(chip)}
                      className="h-8 px-3 rounded-full bg-white/85 dark:bg-white/10 border border-black/8 text-[12px] font-medium text-[#4B5263] dark:text-[#D1D6E3] hover:bg-white inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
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
                  <div className="flex-1 min-w-0 h-11 px-4 rounded-full bg-white/90 dark:bg-white/10 border border-white flex items-center gap-2.5">
                    <Paperclip className="w-4 h-4 text-[#8A91A3] shrink-0" />
                    <input
                      type="text"
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder="Напишіть асистенту… (Enter — надіслати)"
                      className="w-full min-w-0 bg-transparent text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-11 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5 shrink-0" />
                    Надіслати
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
