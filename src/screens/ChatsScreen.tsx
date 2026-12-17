import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Check,
  CheckCheck,
  Send,
  Paperclip,
  Image as ImageIcon,
  FileText,
  ArrowLeft,
  ArrowUpRight,
  Pencil,
  Info,
  X,
  MessageCircle,
  Instagram,
  Phone,
  Mail,
  Globe,
  Users,
  ShieldCheck,
  Store,
  Download,
  Play,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import type {
  ChatAttachment,
  ChatMessage,
  ChatPresenceActivity,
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
  openThreadSignal?: number;
  onSendMessage: (threadId: string, text: string, attachment?: ChatAttachment) => void;
  onEditMessage: (threadId: string, messageId: string, nextText: string) => void;
  onSetThreadActivity?: (threadId: string, activity: ChatPresenceActivity) => void;
  onMarkAllRead: () => void;
  onToggleAutoReply: (threadId: string) => void;
  onCreateOrderFromChatLead: (thread: ChatThread) => void;
  onNavigate?: (screen: NavScreenId) => void;
  onOpenMobileMenu: () => void;
}

const renderActivityLabel = (activity?: ChatPresenceActivity): string | null => {
  if (activity === 'typing') return 'друкує…';
  if (activity === 'sending_file') return 'надсилає файл…';
  if (activity === 'sending_media') return 'надсилає медіа…';
  return null;
};

const renderMessageCheckmark = (msg: ChatMessage, compact = false) => {
  const isRead = msg.read || msg.status === 'read';
  if (isRead) {
    return (
      <span
        title="Прочитано"
        aria-label="Прочитано"
        data-status="read"
        className="inline-flex items-center gap-0.5 text-[#0284C7] dark:text-[#7CD4F8] shrink-0"
      >
        <CheckCheck className={compact ? 'w-3.5 h-3.5' : 'w-3.5 h-3.5'} strokeWidth={2.2} />
      </span>
    );
  }
  return (
    <span
      title="Доставлено"
      aria-label="Доставлено"
      data-status="delivered"
      className="inline-flex items-center gap-0.5 text-[#5D6475] dark:text-[#B8C5D9] shrink-0"
    >
      <Check className={compact ? 'w-3.5 h-3.5' : 'w-3.5 h-3.5'} strokeWidth={2.2} />
    </span>
  );
};

export const ChatsScreen: React.FC<ChatsScreenProps> = ({
  threads,
  clients,
  leads,
  currentUser,
  classDefinition,
  employees,
  onSelectThread,
  activeThreadId,
  openThreadSignal = 0,
  onSendMessage,
  onEditMessage,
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
  const [mobilePanel, setMobilePanel] = useState<'list' | 'thread'>(() =>
    openThreadSignal > 0 ? 'thread' : 'list'
  );
  const [showMobileDetails, setShowMobileDetails] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [collapsedChatsList, setCollapsedChatsList] = useState(false);
  const [showDesktopDetails, setShowDesktopDetails] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1360 : true
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1360px)');
    const handleMediaChange = (e: MediaQueryListEvent) => {
      setShowDesktopDetails(e.matches);
    };
    mq.addEventListener('change', handleMediaChange);
    return () => mq.removeEventListener('change', handleMediaChange);
  }, []);

  useEffect(() => {
    if (openThreadSignal > 0) {
      setMobilePanel('thread');
      setShowMobileDetails(false);
    }
  }, [openThreadSignal]);

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? threads[0];
  const linkedClient = clients.find((c) => c.id === activeThread?.linkedClientId);
  const linkedLead = leads.find((l) => l.id === activeThread?.linkedLeadId);
  const linkedEmployee = activeThread?.employeeId
    ? employees.find((e) => e.employeeId === activeThread.employeeId)
    : undefined;

  useEffect(() => {
    setEditingMsgId(null);
    setAttachMenuOpen(false);
  }, [activeThread?.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'end' });
  }, [activeThread?.id, activeThread?.messages.length, activeThread?.activity]);

  const teamUnread = threads
    .filter((t) => t.isTeamThread)
    .reduce((s, t) => s + t.unreadCount, 0);
  const totalUnread = threads.reduce((s, t) => s + t.unreadCount, 0);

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

  const handleOpenThread = (threadId: string) => {
    onSelectThread(threadId);
    setMobilePanel('thread');
    setShowMobileDetails(false);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || !activeThread) return;

    if (editingMsgId) {
      onEditMessage(activeThread.id, editingMsgId, draft.trim());
      setEditingMsgId(null);
      setDraft('');
      return;
    }

    onSendMessage(activeThread.id, draft.trim());
    setDraft('');
  };

  const handleSendPresetFile = (name: string, meta: string, caption: string) => {
    if (!activeThread) return;
    setAttachMenuOpen(false);
    onSendMessage(activeThread.id, caption, {
      type: 'file',
      name,
      meta,
    });
  };

  const handleSendPresetMedia = (mediaKind: 'photo' | 'video') => {
    if (!activeThread) return;
    setAttachMenuOpen(false);
    if (mediaKind === 'video') {
      onSendMessage(activeThread.id, 'Коротке відео зі зміни та перевірки кег', {
        type: 'media',
        name: 'Огляд_кранів_зміна.mp4',
        meta: 'Відео · 0:18 · HD',
        mediaKind: 'video',
        caption: 'Точка «Центр» · готовність кранів до вечірньої зміни',
      });
    } else {
      onSendMessage(activeThread.id, 'Свіже фото пакування замовлення', {
        type: 'media',
        name: 'Замовлення_фото_перевірка.jpg',
        meta: 'Фото · 1,4 МБ · HD',
        mediaKind: 'photo',
        caption: 'Розлив 2 л ПЕТ + снеки запаковані',
      });
    }
  };

  const handleLocalFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeThread) return;
    const isMedia = file.type.startsWith('image/') || file.type.startsWith('video/');
    const sizeKb = Math.max(12, Math.round(file.size / 1024));
    const formattedSize =
      sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1).replace('.', ',')} МБ` : `${sizeKb} КБ`;

    onSendMessage(
      activeThread.id,
      isMedia ? `Медіафайл: ${file.name}` : `Файл: ${file.name}`,
      isMedia
        ? {
            type: 'media',
            name: file.name,
            meta: `${file.type.startsWith('video/') ? 'Відео' : 'Фото'} · ${formattedSize}`,
            mediaKind: file.type.startsWith('video/') ? 'video' : 'photo',
          }
        : {
            type: 'file',
            name: file.name,
            meta: `Документ · ${formattedSize}`,
          }
    );
    e.target.value = '';
    setAttachMenuOpen(false);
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

  const activeThreadActivityText = renderActivityLabel(activeThread?.activity);

  const renderDetailsContent = () => {
    if (!activeThread) return null;
    if (activeThread.isTeamThread) {
      return (
        <>
          <div className="flex flex-col items-center text-center pt-2 pb-1">
            <div className="relative">
              <div
                style={{ backgroundColor: activeThread.avatarColor }}
                className="w-14 h-14 rounded-full flex items-center justify-center text-[#12141A] font-bold text-[18px] shadow-xs"
              >
                {activeThread.initials}
              </div>
              {activeThread.online && (
                <span
                  title="В мережі"
                  className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-[#3F9B5B] ring-2 ring-white dark:ring-[#121E33]"
                />
              )}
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
            onClick={() => {
              setShowMobileDetails(false);
              setDraft(
                `@${(activeThread.telegramHandle ?? '').replace('@', '')} прошу перевірити статус та оновити дані по зміні.`
              );
            }}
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
      );
    }

    return (
      <>
        <div className="flex flex-col items-center text-center pt-2 pb-1">
          <div className="relative">
            <div
              style={{ backgroundColor: activeThread.avatarColor }}
              className="w-14 h-14 rounded-full flex items-center justify-center text-[#12141A] font-bold text-[18px] shadow-xs"
            >
              {activeThread.initials}
            </div>
            {activeThread.online && (
              <span
                title="В мережі"
                className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-[#3F9B5B] ring-2 ring-white dark:ring-[#121E33]"
              />
            )}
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
            onClick={() => {
              setShowMobileDetails(false);
              setDraft('Вітаємо! Пишемо вам у Telegram щодо вашого замовлення розливного пива та снеків.');
            }}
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
    );
  };

  return (
    <div
      data-testid="chats-workspace"
      className="h-full min-h-0 flex flex-col gap-2.5 overflow-hidden"
    >
      {/* Mobile List Top Bar (<860px menu trigger, hidden once thread is open) */}
      {mobilePanel === 'list' && (
        <div className="min-[860px]:hidden shrink-0 flex items-center gap-2">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <span className="text-[20px] font-bold text-[#12141A] dark:text-white">Чати</span>
        </div>
      )}

      {/* 3 Main Columns inside workspace (Telegram Master-Detail on <lg, crisp 3-pane Flex on lg+) */}
      <div className="flex-1 min-h-0 flex gap-3.5 overflow-hidden">
        {/* Column 2: Conversation List (Collapsible rail on desktop) */}
        <div
          data-testid="chats-list-panel"
          className={`${
            mobilePanel === 'list' ? 'flex' : 'hidden lg:flex'
          } ${
            collapsedChatsList
              ? 'lg:w-[72px] p-2.5 items-center'
              : 'w-full lg:w-[276px] xl:w-[292px] 2xl:w-[312px] p-3.5'
          } shrink-0 glass-card rounded-[24px] flex-col min-h-0 min-w-0 overflow-hidden transition-[width] duration-200 relative`}
        >
          {collapsedChatsList ? (
            <div className="w-full flex justify-center mb-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setCollapsedChatsList(false)}
                title="Розгорнути список чатів"
                aria-label="Розгорнути список чатів"
                data-testid="chats-expand-list"
                className="w-10 h-10 rounded-full bg-white/85 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 border border-black/8 dark:border-white/15 inline-flex items-center justify-center text-[#12141A] dark:text-white cursor-pointer shrink-0 transition-colors"
              >
                <PanelLeftOpen className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          ) : (
            <div className="w-full flex items-center justify-between gap-2 mb-2.5 shrink-0 min-w-0">
              <h1 className="text-[21px] xl:text-[23px] font-bold text-[#12141A] dark:text-white truncate">
                Чати
              </h1>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="h-8 inline-flex items-center justify-center gap-1 px-2.5 rounded-full bg-white/80 dark:bg-white/10 border border-black/8 dark:border-white/15 text-[11.5px] font-medium text-[#12141A] dark:text-white cursor-pointer hover:bg-white dark:hover:bg-white/15 whitespace-nowrap shrink-0"
                >
                  <CheckCheck className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#7CD4F8] shrink-0" />
                  <span>Прочитати</span>
                  <span className="inline-flex items-center justify-center px-1.5 min-w-[18px] h-4 rounded-full bg-[#D93829] text-white text-[10px] font-semibold leading-none tabular-nums">
                    {totalUnread}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setCollapsedChatsList(true)}
                  title="Згорнути список чатів"
                  aria-label="Згорнути список чатів"
                  data-testid="chats-collapse-list"
                  className="hidden lg:inline-flex w-8 h-8 rounded-full bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 border border-black/8 dark:border-white/15 items-center justify-center text-[#12141A] dark:text-white cursor-pointer shrink-0 transition-colors"
                >
                  <PanelLeftClose className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          )}

          {!collapsedChatsList && (
            <>
              {/* Active Employee Telegram Service Profile Banner */}
          <button
            type="button"
            onClick={() => {
              setChannelFilter('Команда');
              if (currentUser.telegramThreadId) {
                handleOpenThread(currentUser.telegramThreadId);
              }
            }}
            className="mb-2.5 shrink-0 rounded-[14px] bg-[#DFF2FC]/75 dark:bg-[#1FA4DC]/20 border border-white/80 dark:border-white/15 px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#DFF2FC] dark:hover:bg-[#1FA4DC]/30 transition-colors cursor-pointer min-w-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="relative w-7 h-7 rounded-full bg-[#004B9B] dark:bg-white text-white dark:text-[#12141A] text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                {currentUser.initial}
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#3F9B5B] ring-2 ring-white dark:ring-[#121E33]" />
              </span>
              <div className="min-w-0">
                <div className="text-[11.5px] font-semibold text-[#12141A] dark:text-white truncate">
                  Мій Telegram · {currentUser.telegram}
                </div>
                <div className="text-[10.5px] text-[#4B5263] dark:text-[#D1D6E3] truncate">
                  {classDefinition.shortName} · в мережі
                </div>
              </div>
            </div>
            <Send className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8] shrink-0" />
          </button>

          <div className="h-9 shrink-0 px-3 rounded-full bg-white/80 dark:bg-white/10 border border-black/5 dark:border-white/15 flex items-center gap-2 mb-2.5">
            <Search className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ім’я, @telegram, телефон, текст…"
              className="w-full min-w-0 bg-transparent text-[12.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
            />
          </div>

          {/* Channel filter chips (wrap cleanly so no pill clips half-cut) */}
          <div className="flex flex-wrap items-center gap-1.5 mb-2.5 shrink-0">
            {[
              { id: 'Усі', label: 'Усі', count: totalUnread },
              { id: 'Команда', label: 'Команда', icon: Users, count: teamUnread, color: 'text-[#004B9B] dark:text-[#7CD4F8]' },
              { id: 'Telegram', icon: Send, count: threads.filter((t) => t.channel === 'Telegram' && !t.isTeamThread).reduce((s, t) => s + t.unreadCount, 0), color: 'text-[#1FA4DC]' },
              { id: 'Instagram', icon: Instagram, count: threads.filter((t) => t.channel === 'Instagram').reduce((s, t) => s + t.unreadCount, 0), color: 'text-[#D93829] dark:text-[#FF8C82]' },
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
                  title={ch.id === 'Усі' ? 'Усі канали' : ch.id}
                  aria-label={ch.id === 'Усі' ? 'Усі канали' : ch.id}
                  onClick={() => setChannelFilter(ch.id)}
                  className={`relative shrink-0 h-7 min-w-[28px] px-2 rounded-full inline-flex items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                      : 'bg-white/80 dark:bg-white/10 text-[#5D6475] dark:text-[#C5D2E6] hover:bg-white dark:hover:bg-white/15'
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
                    <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-[#D93829] text-white text-[9.5px] leading-none tabular-nums">
                      {ch.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#5D6475] dark:text-[#B8C5D9] pb-2 border-b border-black/5 dark:border-white/10 shrink-0 min-w-0">
            <label className="inline-flex items-center gap-1.5 cursor-pointer truncate min-w-0">
              <input
                type="checkbox"
                checked={onlyUnread}
                onChange={(e) => setOnlyUnread(e.target.checked)}
                className="accent-[#12141A] dark:accent-[#1FA4DC] rounded shrink-0"
              />
              <span className="truncate">Лише непрочитані</span>
            </label>
            <button
              type="button"
              onClick={() => {
                setChannelFilter('Усі');
                setOnlyUnread(false);
                setSearch('');
              }}
              className="text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white cursor-pointer whitespace-nowrap shrink-0"
            >
              ✓ Скинути
            </button>
          </div>

          <div className="text-[11px] font-medium text-[#8A91A3] dark:text-[#A8B7CE] py-1.5 shrink-0">
            {channelFilter === 'Команда' ? 'Команда · профілі Telegram' : 'Черга'}
          </div>

          {/* Conversation Rows */}
          <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5 thin-scroll">
            {filteredThreads.length === 0 ? (
              <div className="text-center py-8 text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                Діалогів за цим фільтром не знайдено
              </div>
            ) : (
              filteredThreads.map((t) => {
                const isActive = t.id === activeThread?.id;
                const isMe = t.id === currentUser.telegramThreadId;
                const lastMsg = t.messages[t.messages.length - 1];
                const activityText = renderActivityLabel(t.activity);

                return (
                  <button
                    key={t.id}
                    type="button"
                    data-testid={`chat-thread-item-${t.id}`}
                    onClick={() => handleOpenThread(t.id)}
                    className={`w-full rounded-[16px] p-2.5 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#12141A] dark:bg-[#1E2E47] border border-transparent dark:border-white/20 text-white shadow-md'
                        : 'hover:bg-white/75 dark:hover:bg-white/10'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <div
                        style={{ backgroundColor: t.avatarColor }}
                        className="w-10 h-10 rounded-full flex items-center justify-center text-[#12141A] font-bold text-[13px]"
                      >
                        {t.initials}
                      </div>
                      {t.online && (
                        <span
                          title="В мережі"
                          aria-label="В мережі"
                          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#3F9B5B] ring-2 ${
                            isActive ? 'ring-[#12141A] dark:ring-[#1E2E47]' : 'ring-[#F4F6F9] dark:ring-[#121E33]'
                          }`}
                        />
                      )}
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
                        <div className="flex items-center gap-1 shrink-0">
                          {lastMsg?.sender === 'manager' && (
                            <span className="inline-flex items-center">
                              {lastMsg.edited && (
                                <span
                                  className={`text-[9.5px] mr-0.5 ${
                                    isActive ? 'text-white/70' : 'text-[#8A91A3] dark:text-[#A8B7CE]'
                                  }`}
                                >
                                  ред.
                                </span>
                              )}
                              {lastMsg.read || lastMsg.status === 'read' ? (
                                <CheckCheck
                                  className={`w-3.5 h-3.5 ${
                                    isActive ? 'text-[#7CD4F8]' : 'text-[#0284C7] dark:text-[#7CD4F8]'
                                  }`}
                                />
                              ) : (
                                <Check
                                  className={`w-3.5 h-3.5 ${
                                    isActive ? 'text-white/75' : 'text-[#8A91A3] dark:text-[#A8B7CE]'
                                  }`}
                                />
                              )}
                            </span>
                          )}
                          <span
                            className={`text-[11px] tabular-nums ${
                              t.unreadCount > 0
                                ? 'text-[#D93829] dark:text-[#FF8C82] font-semibold'
                                : isActive
                                ? 'text-white/75'
                                : 'text-[#8A91A3] dark:text-[#A8B7CE]'
                            }`}
                          >
                            {t.lastTime}
                          </span>
                        </div>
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
                        {activityText ? (
                          <span
                            className={`text-[12px] font-medium truncate inline-flex items-center gap-1.5 ${
                              isActive ? 'text-[#7CD4F8]' : 'text-[#0284C7] dark:text-[#7CD4F8]'
                            }`}
                          >
                            {t.activity === 'sending_file' && <Paperclip className="w-3 h-3 shrink-0" />}
                            {t.activity === 'sending_media' && <ImageIcon className="w-3 h-3 shrink-0" />}
                            {t.activity === 'typing' && (
                              <span className="inline-flex gap-0.5 items-center">
                                <span className="w-1 h-1 rounded-full bg-current animate-bounce" />
                                <span className="w-1 h-1 rounded-full bg-current animate-bounce [animation-delay:120ms]" />
                                <span className="w-1 h-1 rounded-full bg-current animate-bounce [animation-delay:240ms]" />
                              </span>
                            )}
                            <span>{activityText}</span>
                          </span>
                        ) : (
                          <span
                            className={`text-[12px] truncate ${
                              isActive ? 'text-white/75' : 'text-[#8A91A3] dark:text-[#A8B7CE]'
                            }`}
                          >
                            {t.lastMessage}
                          </span>
                        )}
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
          </>
          )}

          {collapsedChatsList && (
            <div className="w-full flex-1 min-h-0 flex flex-col items-center gap-2.5 overflow-y-auto no-scrollbar py-1">
              {filteredThreads.map((t) => {
                const isActive = t.id === activeThread?.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    title={t.clientName}
                    aria-label={t.clientName}
                    onClick={() => {
                      onSelectThread(t.id);
                      setMobilePanel('thread');
                    }}
                    className={`relative w-11 h-11 rounded-full flex items-center justify-center font-bold text-[12.5px] transition-all cursor-pointer shrink-0 ${
                      isActive
                        ? 'ring-2 ring-[#004B9B] dark:ring-[#1FA4DC] ring-offset-2 ring-offset-white dark:ring-offset-[#0D1522] shadow-sm scale-[1.03]'
                        : 'opacity-85 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: t.avatarColor, color: '#12141A' }}
                  >
                    <span>{t.initials}</span>
                    {t.online && (
                      <span
                        title="В мережі"
                        className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#3F9B5B] ring-2 ring-white dark:ring-[#0D1522]"
                      />
                    )}
                    {t.unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D93829] text-white text-[10px] font-bold leading-none inline-flex items-center justify-center ring-2 ring-white dark:ring-[#0D1522] tabular-nums">
                        {t.unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Column 3: Active Thread (Flexes cleanly to fill remaining space) */}
        <div
          data-testid="chats-thread-panel"
          className={`${
            mobilePanel === 'thread' ? 'flex' : 'hidden lg:flex'
          } flex-1 min-w-0 min-h-0 glass-card rounded-[24px] flex-col overflow-hidden relative`}
        >
          {activeThread && (
            <>
              {/* Thread Header */}
              <div className="shrink-0 px-3 sm:px-5 py-3 border-b border-black/5 dark:border-white/10 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {/* Telegram Mobile Back Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setMobilePanel('list');
                      setShowMobileDetails(false);
                    }}
                    aria-label="Назад до списку чатів"
                    data-testid="chats-mobile-back"
                    className="lg:hidden w-9 h-9 rounded-full bg-white/85 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 border border-black/8 dark:border-white/15 inline-flex items-center justify-center text-[#12141A] dark:text-white cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  <div className="relative shrink-0">
                    <div
                      style={{ backgroundColor: activeThread.avatarColor }}
                      className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-[#12141A] font-bold text-[12.5px] sm:text-[13px]"
                    >
                      {activeThread.initials}
                    </div>
                    {activeThread.online && (
                      <span
                        title="В мережі"
                        className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#3F9B5B] ring-2 ring-white dark:ring-[#121E33]"
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] sm:text-[15px] font-bold text-[#12141A] dark:text-white truncate">
                      {activeThread.clientName}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                      {activeThreadActivityText ? (
                        <span
                          data-testid="chat-header-activity"
                          className="inline-flex items-center gap-1 font-semibold text-[#0284C7] dark:text-[#7CD4F8]"
                        >
                          {activeThread.activity === 'sending_file' && <Paperclip className="w-3 h-3" />}
                          {activeThread.activity === 'sending_media' && <ImageIcon className="w-3 h-3" />}
                          <span>{activeThreadActivityText}</span>
                        </span>
                      ) : activeThread.online ? (
                        <span
                          data-testid="chat-header-online"
                          className="inline-flex items-center gap-1 font-semibold text-[#2E8548] dark:text-[#6EE091]"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#3F9B5B]" />
                          в мережі
                        </span>
                      ) : (
                        <span className="text-[#8A91A3] dark:text-[#A8B7CE]">
                          {activeThread.lastSeenText ?? 'був(ла) нещодавно'}
                        </span>
                      )}

                      <span className="px-2 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] text-[10.5px] font-medium">
                        {activeThread.channel}
                      </span>

                      {activeThread.telegramHandle && (
                        <span className="hidden sm:inline font-medium text-[#004B9B] dark:text-[#7CD4F8]">
                          {activeThread.telegramHandle}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowMobileDetails((v) => !v)}
                    aria-label="Деталі контакту"
                    className="lg:hidden w-8 h-8 rounded-full bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 flex items-center justify-center text-[#12141A] dark:text-white cursor-pointer shrink-0"
                  >
                    {showMobileDetails ? <X className="w-4 h-4" /> : <Info className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowDesktopDetails((v) => !v)}
                    title={showDesktopDetails ? 'Згорнути картку профілю' : 'Показати картку профілю'}
                    aria-label={showDesktopDetails ? 'Згорнути картку профілю' : 'Показати картку профілю'}
                    data-testid="chats-toggle-details"
                    className="hidden lg:inline-flex w-8 h-8 rounded-full bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 border border-black/8 dark:border-white/15 items-center justify-center text-[#12141A] dark:text-white cursor-pointer shrink-0 transition-colors"
                  >
                    {showDesktopDetails ? (
                      <PanelRightClose className="w-4 h-4" strokeWidth={1.75} />
                    ) : (
                      <PanelRightOpen className="w-4 h-4" strokeWidth={1.75} />
                    )}
                  </button>
                </div>
              </div>

              {/* Mobile Contact/Profile Drawer inside Thread View */}
              {showMobileDetails ? (
                <div className="lg:hidden flex-1 min-h-0 overflow-y-auto p-4 space-y-4 thin-scroll">
                  {renderDetailsContent()}
                </div>
              ) : (
                <>
                  {/* Messages Area */}
                  <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-5 space-y-3.5 thin-scroll">
                    {groupedMessages.map((grp) => (
                      <div key={grp.date} className="space-y-2.5">
                        <div className="flex justify-center">
                          <span className="px-3 py-0.5 rounded-full bg-white/80 dark:bg-white/10 text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">
                            {grp.date}
                          </span>
                        </div>

                        {grp.items.map((msg) => {
                          const isOutgoing = msg.sender === 'manager';
                          const isRead = msg.read || msg.status === 'read';
                          return (
                            <div
                              key={msg.id}
                              className={`group flex ${isOutgoing ? 'justify-end' : 'justify-start'}`}
                            >
                              <div
                                className={`max-w-[85%] sm:max-w-[78%] rounded-[18px] px-3.5 sm:px-4 py-2.5 text-[13.5px] leading-relaxed shadow-xs space-y-2 ${
                                  isOutgoing
                                    ? 'bg-[#DFF2FC] dark:bg-[#1FA4DC]/30 text-[#12141A] dark:text-white'
                                    : 'bg-white/95 dark:bg-white/12 text-[#12141A] dark:text-white'
                                }`}
                              >
                                {/* File Attachment Card */}
                                {msg.attachment?.type === 'file' && (
                                  <div className="rounded-[12px] bg-white/85 dark:bg-[#0D1522]/60 border border-black/8 dark:border-white/15 p-2.5 flex items-center gap-2.5 min-w-0">
                                    <span className="w-9 h-9 rounded-[10px] bg-[#004B9B] text-white inline-flex items-center justify-center shrink-0">
                                      <FileText className="w-4 h-4" />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <div className="text-[12.5px] font-semibold text-[#12141A] dark:text-white truncate">
                                        {msg.attachment.name}
                                      </div>
                                      <div className="text-[11px] text-[#5D6475] dark:text-[#B8C5D9] tabular-nums">
                                        {msg.attachment.meta}
                                      </div>
                                    </div>
                                    <Download className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8] shrink-0" />
                                  </div>
                                )}

                                {/* Media Attachment Card */}
                                {msg.attachment?.type === 'media' && (
                                  <div className="rounded-[12px] overflow-hidden border border-black/8 dark:border-white/15 bg-[#0A2548] text-white">
                                    <div className="relative h-28 sm:h-32 bg-gradient-to-br from-[#004B9B] via-[#0B3B78] to-[#1E2E47] flex items-center justify-center px-4">
                                      <div className="flex items-center gap-3">
                                        <span className="w-11 h-11 rounded-full bg-white/20 backdrop-blur-xs border border-white/30 inline-flex items-center justify-center">
                                          {msg.attachment.mediaKind === 'video' ? (
                                            <Play className="w-5 h-5 fill-white text-white ml-0.5" />
                                          ) : (
                                            <ImageIcon className="w-5 h-5 text-[#F4C44E]" />
                                          )}
                                        </span>
                                        <div className="min-w-0">
                                          <div className="text-[12.5px] font-semibold truncate max-w-[180px]">
                                            {msg.attachment.name}
                                          </div>
                                          <div className="text-[11px] text-white/80 tabular-nums">
                                            {msg.attachment.meta}
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                    {msg.attachment.caption && (
                                      <div className="px-3 py-1.5 text-[11.5px] bg-black/25 text-white/90 truncate">
                                        {msg.attachment.caption}
                                      </div>
                                    )}
                                  </div>
                                )}

                                <div>{msg.text}</div>

                                <div
                                  className={`flex items-center justify-end gap-1.5 text-[10.5px] tabular-nums ${
                                    isOutgoing
                                      ? 'text-[#4B5263] dark:text-white/80'
                                      : 'text-[#8A91A3] dark:text-[#A8B7CE]'
                                  }`}
                                >
                                  {isOutgoing && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingMsgId(msg.id);
                                        setDraft(msg.text);
                                      }}
                                      title="Виправити повідомлення"
                                      aria-label="Виправити повідомлення"
                                      className="opacity-65 hover:opacity-100 inline-flex items-center justify-center w-5 h-5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                  )}
                                  {msg.edited && (
                                    <span
                                      data-testid="msg-edited-label"
                                      className="text-[10px] font-medium px-1.5 py-0.2 rounded-full bg-black/6 dark:bg-white/15"
                                    >
                                      виправлено
                                    </span>
                                  )}
                                  <span>
                                    {isOutgoing ? `${currentUser.displayName} · ${msg.time}` : msg.time}
                                  </span>
                                  {isOutgoing && (
                                    <>
                                      <span className="text-[10px] font-medium">
                                        {isRead ? 'прочитано' : 'доставлено'}
                                      </span>
                                      {renderMessageCheckmark(msg)}
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ))}

                    {/* Live incoming activity bubble (typing / sending_file / sending_media) */}
                    {activeThreadActivityText && (
                      <div className="flex justify-start" data-testid="chat-live-activity-bubble">
                        <div className="rounded-[18px] bg-white/95 dark:bg-white/12 px-3.5 py-2 text-[12.5px] font-medium text-[#0284C7] dark:text-[#7CD4F8] inline-flex items-center gap-2 shadow-xs">
                          {activeThread.activity === 'typing' && (
                            <span className="inline-flex gap-1 items-center">
                              <span className="w-1.5 h-1.5 rounded-full bg-current animate-bounce" />
                              <span className="w-1.5 h-1.5 rounded-full bg-current animate-bounce [animation-delay:120ms]" />
                              <span className="w-1.5 h-1.5 rounded-full bg-current animate-bounce [animation-delay:240ms]" />
                            </span>
                          )}
                          {activeThread.activity === 'sending_file' && (
                            <Paperclip className="w-3.5 h-3.5 animate-pulse" />
                          )}
                          {activeThread.activity === 'sending_media' && (
                            <ImageIcon className="w-3.5 h-3.5 animate-pulse" />
                          )}
                          <span>{activeThreadActivityText}</span>
                        </div>
                      </div>
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Editing Banner */}
                  {editingMsgId && (
                    <div className="shrink-0 mx-3 mb-1 px-3 py-1.5 rounded-[12px] bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 border border-[#1FA4DC]/35 flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-medium text-[#004B9B] dark:text-[#8CD9FA] inline-flex items-center gap-1.5 truncate">
                        <Pencil className="w-3.5 h-3.5 shrink-0" />
                        Виправлення повідомлення (позначиться «виправлено ✓»)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMsgId(null);
                          setDraft('');
                        }}
                        aria-label="Скасувати редагування"
                        className="w-6 h-6 rounded-full hover:bg-black/10 dark:hover:bg-white/15 inline-flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Attachment Quick Popover */}
                  {attachMenuOpen && (
                    <div className="shrink-0 mx-3 mb-1 p-2 rounded-[16px] bg-white/95 dark:bg-[#162235] border border-black/10 dark:border-white/15 shadow-lg flex flex-wrap items-center gap-1.5 text-[12px]">
                      <button
                        type="button"
                        onClick={() =>
                          handleSendPresetFile(
                            'Накладна_Пивна_Кают_№202.pdf',
                            'PDF · 214 КБ',
                            'Надсилаю накладну по замовленню'
                          )
                        }
                        className="h-8 px-3 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Файл: Накладна PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSendPresetMedia('photo')}
                        className="h-8 px-3 rounded-full bg-[#FFF5D6] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        Медіа: Фото замовлення
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSendPresetMedia('video')}
                        className="h-8 px-3 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Медіа: Відео зі зміни
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-8 px-3 rounded-full border border-black/10 dark:border-white/20 text-[#12141A] dark:text-white font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                        Обрати файл…
                      </button>
                    </div>
                  )}

                  {/* Input Bar */}
                  <form
                    onSubmit={handleSend}
                    className="shrink-0 p-2.5 sm:p-3.5 border-t border-black/5 dark:border-white/10 flex items-center gap-1.5 sm:gap-2 min-w-0"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      onChange={handleLocalFileSelected}
                    />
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
                      className="hidden sm:inline-flex w-8 h-8 rounded-full hover:bg-white/70 dark:hover:bg-white/15 items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] cursor-pointer shrink-0"
                    >
                      <FileText className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Прикріпити файл"
                      data-testid="chat-attach-file-btn"
                      onClick={() => setAttachMenuOpen((v) => !v)}
                      className={`w-9 h-9 rounded-full hover:bg-white/70 dark:hover:bg-white/15 inline-flex items-center justify-center cursor-pointer shrink-0 ${
                        attachMenuOpen
                          ? 'bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#7CD4F8]'
                          : 'text-[#8A91A3] dark:text-[#A8B7CE]'
                      }`}
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Надіслати медіа"
                      data-testid="chat-attach-media-btn"
                      onClick={() => handleSendPresetMedia('photo')}
                      className="w-9 h-9 rounded-full hover:bg-white/70 dark:hover:bg-white/15 inline-flex items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] cursor-pointer shrink-0"
                    >
                      <ImageIcon className="w-4 h-4" />
                    </button>

                    <input
                      type="text"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder={`Повідомлення в ${activeThread.channel}…`}
                      className="flex-1 min-w-0 h-10 px-3.5 sm:px-4 rounded-full bg-white/85 dark:bg-white/10 border border-white dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
                    />

                    <button
                      type="submit"
                      aria-label={editingMsgId ? 'Зберегти виправлення' : 'Надіслати'}
                      className="h-10 px-3.5 sm:px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {editingMsgId ? (
                        <Check className="w-4 h-4 shrink-0" />
                      ) : (
                        <Send className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="hidden sm:inline">
                        {editingMsgId ? 'Виправити' : 'Надіслати'}
                      </span>
                    </button>
                  </form>
                </>
              )}
            </>
          )}
        </div>

        {/* Column 4: Desktop Employee Telegram Profile OR Client Panel */}
        {showDesktopDetails && (
          <div
            data-testid="chats-details-panel"
            className="hidden lg:flex lg:w-[252px] xl:w-[268px] 2xl:w-[288px] shrink-0 glass-card rounded-[24px] p-4 flex-col gap-4 overflow-y-auto thin-scroll min-w-0 min-h-0"
          >
            {renderDetailsContent()}
          </div>
        )}
      </div>
    </div>
  );
};
