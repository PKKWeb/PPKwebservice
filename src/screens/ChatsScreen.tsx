import React, { useMemo, useState } from 'react';
import {
  Search,
  Check,
  Send,
  Paperclip,
  Video,
  Mic,
  FileText,
  ArrowUpRight,
  X,
  MessageCircle,
  Instagram,
  Phone,
  Mail,
  Globe,
  Users,
  ShieldCheck,
  Store,
} from 'lucide-react';
import type {
  ChatThread,
  Client,
  EmployeeClassDefinition,
  Lead,
  NavScreenId,
  UserProfile,
} from '../types/crm';
import { canAccessScreen } from '../utils/businessLogic';
import { MobileHeaderButton } from '../components/Sidebar';

interface ChatsScreenProps {
  threads: ChatThread[];
  clients: Client[];
  leads: Lead[];
  currentUser: UserProfile;
  classDefinition: EmployeeClassDefinition;
  employees: UserProfile[];
  onSelectThread: (threadId: string) => void;
  activeThreadId: string;
  onSendMessage: (threadId: string, text: string) => void;
  onMarkAllRead: () => void;
  onToggleAutoReply: (threadId: string) => void;
  onCreateOrderFromChatLead: (thread: ChatThread) => void;
  onNavigate?: (screen: NavScreenId) => void;
  onOpenMobileMenu: () => void;
}

export const ChatsScreen: React.FC<ChatsScreenProps> = ({
  threads,
  clients,
  leads,
  currentUser,
  classDefinition,
  employees,
  onSelectThread,
  activeThreadId,
  onSendMessage,
  onMarkAllRead,
  onToggleAutoReply,
  onCreateOrderFromChatLead,
  onNavigate,
  onOpenMobileMenu,
}) => {
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<string>('Усі');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [draft, setDraft] = useState('');

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? threads[0];
  const linkedClient = clients.find((c) => c.id === activeThread?.linkedClientId);
  const linkedLead = leads.find((l) => l.id === activeThread?.linkedLeadId);
  const linkedEmployee = activeThread?.employeeId
    ? employees.find((e) => e.employeeId === activeThread.employeeId)
    : undefined;

  const teamUnread = threads
    .filter((t) => t.isTeamThread)
    .reduce((s, t) => s + t.unreadCount, 0);
  const totalUnread = threads.reduce((s, t) => s + t.unreadCount, 0) + 44;

  const canCreateOrder = canAccessScreen(currentUser.classId, 'orders');

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((t) => {
      if (onlyUnread && t.unreadCount === 0) return false;
      if (channelFilter === 'Команда') {
        if (!t.isTeamThread) return false;
      } else if (channelFilter !== 'Усі' && t.channel !== channelFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.clientName.toLowerCase().includes(q) ||
        t.lastMessage.toLowerCase().includes(q) ||
        t.phone.toLowerCase().includes(q) ||
        (t.telegramHandle ?? '').toLowerCase().includes(q)
      );
    });
  }, [threads, search, channelFilter, onlyUnread]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || !activeThread) return;
    onSendMessage(activeThread.id, draft.trim());
    setDraft('');
  };

  const groupedMessages = useMemo(() => {
    if (!activeThread) return [];
    const groups: { date: string; items: typeof activeThread.messages }[] = [];
    for (const msg of activeThread.messages) {
      const last = groups[groups.length - 1];
      if (!last || last.date !== msg.dateGroup) {
        groups.push({ date: msg.dateGroup, items: [msg] });
      } else {
        last.items.push(msg);
      }
    }
    return groups;
  }, [activeThread]);

  return (
    <div className="h-[calc(100vh-30px)] flex flex-col gap-3 pb-2">
      <div className="md:hidden flex items-center gap-2">
        <MobileHeaderButton onOpen={onOpenMobileMenu} />
        <span className="text-[20px] font-bold text-[#12141A] dark:text-white">Чати</span>
      </div>

      {/* 3 Main Columns inside workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Column 2: Conversation List */}
        <div className="lg:col-span-4 xl:col-span-3 glass-card rounded-[24px] p-3.5 flex flex-col min-h-0 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <h1 className="text-[24px] font-bold text-[#12141A] dark:text-white truncate">Чати</h1>
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full bg-white/80 dark:bg-white/10 border border-black/8 dark:border-white/15 text-[12px] font-medium text-[#12141A] dark:text-white cursor-pointer hover:bg-white dark:hover:bg-white/15 whitespace-nowrap shrink-0"
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              Прочитати всі
              <span className="inline-flex items-center justify-center px-1.5 min-w-[20px] h-4 rounded-full bg-[#D93829] text-white text-[10.5px] font-semibold leading-none tabular-nums">
                {totalUnread}
              </span>
            </button>
          </div>

          {/* Active Employee Telegram Service Profile Banner */}
          <button
            type="button"
            onClick={() => {
              setChannelFilter('Команда');
              if (currentUser.telegramThreadId) {
                onSelectThread(currentUser.telegramThreadId);
              }
            }}
            className="mb-2.5 rounded-[14px] bg-[#DFF2FC]/75 dark:bg-[#1FA4DC]/20 border border-white/80 dark:border-white/15 px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#DFF2FC] dark:hover:bg-[#1FA4DC]/30 transition-colors cursor-pointer min-w-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-full bg-[#004B9B] dark:bg-white text-white dark:text-[#12141A] text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                {currentUser.initial}
              </span>
              <div className="min-w-0">
                <div className="text-[11.5px] font-semibold text-[#12141A] dark:text-white truncate">
                  Мій Telegram · {currentUser.telegram}
                </div>
                <div className="text-[10.5px] text-[#4B5263] dark:text-[#D1D6E3] truncate">
                  {classDefinition.shortName} · {currentUser.shiftStatus}
                </div>
              </div>
            </div>
            <Send className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8] shrink-0" />
          </button>

          <div className="h-9 px-3 rounded-full bg-white/80 dark:bg-white/10 border border-black/5 dark:border-white/15 flex items-center gap-2 mb-2.5">
            <Search className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ім’я, @telegram, телефон, текст…"
              className="w-full min-w-0 bg-transparent text-[12.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
            />
          </div>

          {/* Channel filter icons */}
          <div className="flex items-center gap-1 mb-2.5 overflow-x-auto no-scrollbar">
            {[
              { id: 'Усі', label: 'Усі', count: totalUnread },
              { id: 'Команда', label: 'Команда', icon: Users, count: teamUnread, color: 'text-[#004B9B] dark:text-[#7CD4F8]' },
              { id: 'Telegram', icon: Send, count: 47, color: 'text-[#1FA4DC]' },
              { id: 'Instagram', icon: Instagram, count: 1, color: 'text-[#D93829] dark:text-[#FF8C82]' },
              { id: 'WhatsApp', icon: MessageCircle, color: 'text-[#3F9B5B] dark:text-[#6EE091]' },
              { id: 'Viber', icon: Phone, color: 'text-[#004B9B] dark:text-[#7CD4F8]' },
              { id: 'Email', icon: Mail, color: 'text-[#5D6475] dark:text-[#B8C5D9]' },
              { id: 'Site', icon: Globe, color: 'text-[#1FA4DC]' },
            ].map((ch) => {
              const Icon = ch.icon;
              const active = channelFilter === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  aria-label={ch.id === 'Усі' ? 'Усі канали' : ch.id}
                  onClick={() => setChannelFilter(ch.id)}
                  className={`relative shrink-0 h-8 min-w-[32px] px-2.5 rounded-full inline-flex items-center justify-center gap-1 text-[11.5px] font-semibold cursor-pointer ${
                    active
                      ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                      : 'bg-white/80 dark:bg-white/10 text-[#5D6475] dark:text-[#C5D2E6]'
                  }`}
                >
                  {Icon ? (
                    <>
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-white dark:text-[#12141A]' : ch.color}`} />
                      {ch.label && <span>{ch.label}</span>}
                    </>
                  ) : (
                    ch.label
                  )}
                  {typeof ch.count === 'number' && ch.count > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[18px] h-4 px-1.5 rounded-full bg-[#D93829] text-white text-[10px] leading-none tabular-nums">
                      {ch.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[12px] text-[#5D6475] dark:text-[#B8C5D9] pb-2 border-b border-black/5 dark:border-white/10">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyUnread}
                onChange={(e) => setOnlyUnread(e.target.checked)}
                className="accent-[#12141A] dark:accent-[#1FA4DC] rounded"
              />
              Лише непрочитані
            </label>
            <button
              type="button"
              onClick={() => {
                setChannelFilter('Усі');
                setOnlyUnread(false);
                setSearch('');
              }}
              className="text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
            >
              ✓ Скинути
            </button>
          </div>

          <div className="text-[11px] font-medium text-[#8A91A3] dark:text-[#A8B7CE] py-1.5">
            {channelFilter === 'Команда' ? 'Команда · профілі Telegram' : 'Черга'}
          </div>

          {/* Conversation Rows */}
          <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5 thin-scroll">
            {filteredThreads.length === 0 ? (
              <div className="text-center py-8 text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                Діалогів за цим фільтром не знайдено
              </div>
            ) : (
              filteredThreads.map((t) => {
                const isActive = t.id === activeThread?.id;
                const isMe = t.id === currentUser.telegramThreadId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectThread(t.id)}
                    className={`w-full rounded-[16px] p-2.5 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#12141A] dark:bg-[#1E2E47] border border-transparent dark:border-white/20 text-white shadow-md'
                        : 'hover:bg-white/75 dark:hover:bg-white/10'
                    }`}
                  >
                    <div
                      style={{ backgroundColor: t.avatarColor }}
                      className="w-10 h-10 rounded-full flex items-center justify-center text-[#12141A] font-bold text-[13px] shrink-0"
                    >
                      {t.initials}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-[13px] font-semibold truncate ${
                            isActive ? 'text-white' : 'text-[#12141A] dark:text-white'
                          }`}
                        >
                          {t.clientName}
                        </span>
                        <span
                          className={`text-[11px] shrink-0 tabular-nums ${
                            t.unreadCount > 0 ? 'text-[#D93829] dark:text-[#FF8C82] font-semibold' : isActive ? 'text-white/75' : 'text-[#8A91A3] dark:text-[#A8B7CE]'
                          }`}
                        >
                          {t.lastTime}
                        </span>
                      </div>
                      {t.isTeamThread && (
                        <div
                          className={`text-[10.5px] font-medium truncate ${
                            isActive ? 'text-[#7CD4F8]' : 'text-[#004B9B] dark:text-[#7CD4F8]'
                          }`}
                        >
                          {t.telegramHandle} {isMe ? '· мій профіль' : '· команда'}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-1.5 mt-0.5">
                        <span
                          className={`text-[12px] truncate ${
                            isActive ? 'text-white/75' : 'text-[#8A91A3] dark:text-[#A8B7CE]'
                          }`}
                        >
                          {t.lastMessage}
                        </span>
                        {t.unreadCount > 0 && (
                          <span className="w-4 h-4 rounded-full bg-[#D93829] text-white text-[10px] font-bold leading-none inline-flex items-center justify-center shrink-0">
                            {t.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Column 3: Active Thread */}
        <div className="lg:col-span-5 xl:col-span-6 glass-card rounded-[24px] flex flex-col min-h-0 overflow-hidden">
          {activeThread && (
            <>
              {/* Thread Header */}
              <div className="px-5 py-3.5 border-b border-black/5 dark:border-white/10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    style={{ backgroundColor: activeThread.avatarColor }}
                    className="w-10 h-10 rounded-full flex items-center justify-center text-[#12141A] font-bold text-[13px] shrink-0"
                  >
                    {activeThread.initials}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[15px] font-bold text-[#12141A] dark:text-white truncate">
                      {activeThread.clientName}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">
                      <span className="px-2 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] text-[11px] font-medium">
                        {activeThread.channel}
                      </span>
                      {activeThread.telegramHandle && (
                        <span className="font-medium text-[#004B9B] dark:text-[#7CD4F8]">
                          {activeThread.telegramHandle}
                        </span>
                      )}
                      <span className="tabular-nums">{activeThread.phone}</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setChannelFilter('Усі')}
                  aria-label="Показати всі чати"
                  className="w-8 h-8 rounded-full hover:bg-white/70 dark:hover:bg-white/15 flex items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Messages Area */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4 thin-scroll">
                {groupedMessages.map((grp) => (
                  <div key={grp.date} className="space-y-2.5">
                    <div className="flex justify-center">
                      <span className="px-3 py-0.5 rounded-full bg-white/80 dark:bg-white/10 text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">
                        {grp.date}
                      </span>
                    </div>

                    {grp.items.map((msg) => {
                      const isOutgoing = msg.sender === 'manager';
                      return (
                        <div
                          key={msg.id}
                          className={`flex ${isOutgoing ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[78%] rounded-[18px] px-4 py-2.5 text-[13.5px] leading-relaxed shadow-xs ${
                              isOutgoing
                                ? 'bg-[#DFF2FC] dark:bg-[#1FA4DC]/30 text-[#12141A] dark:text-white'
                                : 'bg-white/95 dark:bg-white/12 text-[#12141A] dark:text-white'
                            }`}
                          >
                            <div>{msg.text}</div>
                            <div
                              className={`text-[10.5px] mt-1 tabular-nums ${
                                isOutgoing ? 'text-right text-[#4B5263] dark:text-white/75' : 'text-right text-[#8A91A3] dark:text-[#A8B7CE]'
                              }`}
                            >
                              {isOutgoing ? `${currentUser.displayName} · ${msg.time} ✓` : msg.time}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>

              {/* Input Bar */}
              <form
                onSubmit={handleSend}
                className="p-3.5 border-t border-black/5 dark:border-white/10 flex items-center gap-2 min-w-0"
              >
                <button
                  type="button"
                  aria-label="Шаблон"
                  onClick={() =>
                    setDraft(
                      activeThread.isTeamThread
                        ? `Передаю інформацію зі зміни (${classDefinition.shortName}): усе по графіку!`
                        : 'Підготуємо свіжий розлив та снеки на зручний для вас час!'
                    )
                  }
                  className="w-8 h-8 rounded-full hover:bg-white/70 dark:hover:bg-white/15 inline-flex items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] cursor-pointer shrink-0"
                >
                  <FileText className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Прикріпити файл"
                  className="w-8 h-8 rounded-full hover:bg-white/70 dark:hover:bg-white/15 inline-flex items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] cursor-pointer shrink-0"
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Повідомлення в ${activeThread.channel}…`}
                  className="flex-1 min-w-0 h-10 px-4 rounded-full bg-white/85 dark:bg-white/10 border border-white dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
                />

                <button
                  type="button"
                  aria-label="Відео"
                  className="hidden sm:inline-flex w-8 h-8 rounded-full hover:bg-white/70 dark:hover:bg-white/15 items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] cursor-pointer shrink-0"
                >
                  <Video className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Голосове"
                  className="hidden sm:inline-flex w-8 h-8 rounded-full hover:bg-white/70 dark:hover:bg-white/15 items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] cursor-pointer shrink-0"
                >
                  <Mic className="w-4 h-4" />
                </button>

                <button
                  type="submit"
                  className="h-10 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  Надіслати
                </button>
              </form>
            </>
          )}
        </div>

        {/* Column 4: Employee Telegram Profile OR Client Panel */}
        <div className="hidden lg:flex lg:col-span-3 glass-card rounded-[24px] p-4 flex-col gap-4 overflow-y-auto thin-scroll min-w-0">
          {activeThread && activeThread.isTeamThread ? (
            <>
              <div className="flex flex-col items-center text-center pt-2 pb-1">
                <div
                  style={{ backgroundColor: activeThread.avatarColor }}
                  className="w-14 h-14 rounded-full flex items-center justify-center text-[#12141A] font-bold text-[18px] shadow-xs"
                >
                  {activeThread.initials}
                </div>
                <div className="text-[15px] font-bold text-[#12141A] dark:text-white mt-2.5">
                  {linkedEmployee?.fullName ?? activeThread.clientName}
                </div>
                <span className="mt-1 px-2.5 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] text-[11px] font-semibold">
                  {activeThread.employeeClassLabel ?? 'Співробітник'}
                </span>
                <div className="text-[12px] font-medium text-[#004B9B] dark:text-[#7CD4F8] mt-1">
                  {activeThread.telegramHandle}
                </div>
                <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] mt-0.5 tabular-nums">
                  {activeThread.phone}
                </div>
              </div>

              <div className="rounded-[16px] bg-white/85 dark:bg-white/10 p-3.5 space-y-2.5 text-[12.5px]">
                <div className="flex items-center gap-2 font-semibold text-[#12141A] dark:text-white">
                  <ShieldCheck className="w-4 h-4 text-[#3F9B5B] dark:text-[#6EE091] shrink-0" />
                  <span>Профіль у сервісі</span>
                </div>
                {linkedEmployee && (
                  <dl className="space-y-2 text-[12px]">
                    <div>
                      <dt className="text-[#8A91A3] dark:text-[#A8B7CE]">Посада</dt>
                      <dd className="font-medium text-[#12141A] dark:text-white">
                        {linkedEmployee.position}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8A91A3] dark:text-[#A8B7CE]">Точка / підрозділ</dt>
                      <dd className="text-[#2B303C] dark:text-[#D1D6E3] flex items-center gap-1.5">
                        <Store className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                        <span className="truncate">{linkedEmployee.primaryOutlet}</span>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8A91A3] dark:text-[#A8B7CE]">Email</dt>
                      <dd className="text-[#2B303C] dark:text-[#D1D6E3] truncate">
                        {linkedEmployee.email}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8A91A3] dark:text-[#A8B7CE]">Статус зміни</dt>
                      <dd className="font-semibold text-[#3F9B5B] dark:text-[#6EE091]">
                        {linkedEmployee.shiftStatus}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  setDraft(
                    `@${(activeThread.telegramHandle ?? '').replace('@', '')} прошу перевірити статус та оновити дані по зміні.`
                  )
                }
                className="w-full h-9 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span>Швидкий пінг у Telegram</span>
              </button>

              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('tasks')}
                  className="w-full h-9 rounded-full border border-[#12141A]/20 dark:border-white/25 text-[12.5px] font-medium text-[#12141A] dark:text-white inline-flex items-center justify-center gap-1.5 hover:bg-white/60 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>Перейти до задач зміни</span>
                </button>
              )}
            </>
          ) : (
            activeThread && (
              <>
                <div className="flex flex-col items-center text-center pt-2 pb-1">
                  <div
                    style={{ backgroundColor: activeThread.avatarColor }}
                    className="w-14 h-14 rounded-full flex items-center justify-center text-[#12141A] font-bold text-[18px] shadow-xs"
                  >
                    {activeThread.initials}
                  </div>
                  <div className="text-[15px] font-bold text-[#12141A] dark:text-white mt-2.5">
                    {activeThread.clientName}
                  </div>
                  <span className="mt-1 px-2.5 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] text-[11px] font-medium">
                    {activeThread.channel}
                  </span>
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] mt-1 tabular-nums">
                    {activeThread.phone}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">Клієнт</div>
                  <div className="rounded-[14px] bg-white/85 dark:bg-white/10 p-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12px] font-semibold flex items-center justify-center shrink-0">
                        {activeThread.initials[0]}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold text-[#12141A] dark:text-white truncate">
                          {linkedClient?.name ?? activeThread.clientName}
                        </div>
                        <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                          {activeThread.phone}
                        </div>
                      </div>
                    </div>
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                  </div>

                  <button
                    type="button"
                    onClick={() => setDraft('Вітаємо! Пишемо вам у Telegram щодо вашого замовлення розливного пива та снеків.')}
                    className="w-full h-9 rounded-full border border-[#12141A] dark:border-white/30 text-[12.5px] font-medium text-[#12141A] dark:text-white inline-flex items-center justify-center gap-1.5 hover:bg-white/60 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5 shrink-0" />
                    Написати в Telegram
                  </button>

                  <label className="flex items-center gap-2 text-[11.5px] text-[#4B5263] dark:text-[#C5D2E6] pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeThread.autoReplyToChat}
                      onChange={() => onToggleAutoReply(activeThread.id)}
                      className="accent-[#12141A] dark:accent-[#1FA4DC]"
                    />
                    Автовідповідження клієнта: в цей чат
                  </label>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-black/5 dark:border-white/10">
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">Робота</div>

                  <div className="rounded-[14px] bg-white/85 dark:bg-white/10 p-3 flex items-center justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold text-[#12141A] dark:text-white truncate">
                        Відкритий лід
                      </div>
                      <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">
                        {linkedLead ? linkedLead.need.slice(0, 32) + '…' : 'перейти до ліда'}
                      </div>
                    </div>
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                  </div>

                  {canCreateOrder && (
                    <button
                      type="button"
                      onClick={() => onCreateOrderFromChatLead(activeThread)}
                      className="w-full h-10 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      Створити замовлення з ліда
                    </button>
                  )}
                </div>

                <div className="pt-2 border-t border-black/5 dark:border-white/10 space-y-1">
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">Останні замовлення</div>
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">
                    {linkedClient
                      ? `${linkedClient.ordersCount} замовлень на ${linkedClient.totalRevenue.toLocaleString('uk-UA')} грн`
                      : 'Замовлень ще не було'}
                  </div>
                </div>
              </>
            )
          )}
        </div>
      </div>
    </div>
  );
};
