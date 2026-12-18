import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Bot,
  Check,
  CheckCheck,
  CornerUpLeft,
  Download,
  FileText,
  Info,
  KeyRound,
  Loader2,
  LogOut,
  Megaphone,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Phone,
  Pin,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import type {
  TelegramDialogSummary,
  TelegramMessageItem,
  TelegramStatusSnapshot,
} from '../types/telegram';
import {
  computeTotalTelegramUnread,
  filterTelegramDialogs,
  formatDialogKindLabelUk,
  formatTelegramDateGroupUk,
  formatTelegramListTimeUk,
  formatTelegramTimeUk,
  type TelegramDialogFilter,
} from '../utils/telegramChatState';
import { MobileHeaderButton } from '../components/Sidebar';

interface ChatsScreenProps {
  status: TelegramStatusSnapshot;
  dialogs: TelegramDialogSummary[];
  messagesByDialog: Record<string, TelegramMessageItem[]>;
  statusLoading: boolean;
  dialogsLoading: boolean;
  messagesLoading: boolean;
  authSubmitting: boolean;
  authError: string | null;
  activeDialogId: string | null;
  onSelectDialog: (dialogId: string) => void;
  onRefreshStatus: () => void;
  onRefreshDialogs: () => void;
  onLoadOlderMessages: (dialogId: string, oldestMessageId: number) => void;
  onSendCode: (phoneNumber: string) => Promise<boolean>;
  onVerifyCode: (code: string) => Promise<boolean>;
  onCancelLogin: () => void;
  onLogoutTelegram: () => void;
  onSendMessage: (dialogId: string, text: string, replyToMsgId?: number) => Promise<boolean>;
  onEditMessage: (dialogId: string, messageId: number, text: string) => Promise<boolean>;
  onDeleteMessage: (dialogId: string, messageId: number) => Promise<boolean>;
  onOpenMobileMenu: () => void;
}

function getInitials(title: string): string {
  const clean = title.trim();
  if (!clean) return 'T';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

const DialogAvatar: React.FC<{
  dialog: TelegramDialogSummary;
  sizeClass?: string;
  textClass?: string;
}> = ({ dialog, sizeClass = 'w-10 h-10', textClass = 'text-[13px]' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [dialog.id, dialog.hasPhoto]);

  if (dialog.kind === 'saved') {
    return (
      <span
        className={`${sizeClass} rounded-full bg-[#1FA4DC] text-white inline-flex items-center justify-center shrink-0`}
      >
        <Bookmark className="w-4 h-4" strokeWidth={2} />
      </span>
    );
  }

  if (dialog.hasPhoto && !imgFailed) {
    return (
      <img
        src={`/api/telegram/dialogs/${encodeURIComponent(dialog.id)}/avatar`}
        alt={dialog.title}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover shrink-0 bg-black/5 dark:bg-white/10`}
      />
    );
  }

  return (
    <span
      style={{ backgroundColor: dialog.avatarColor }}
      className={`${sizeClass} rounded-full text-white ${textClass} font-bold inline-flex items-center justify-center shrink-0`}
    >
      {getInitials(dialog.title)}
    </span>
  );
};

export const ChatsScreen: React.FC<ChatsScreenProps> = ({
  status,
  dialogs,
  messagesByDialog,
  statusLoading,
  dialogsLoading,
  messagesLoading,
  authSubmitting,
  authError,
  activeDialogId,
  onSelectDialog,
  onRefreshStatus,
  onRefreshDialogs,
  onLoadOlderMessages,
  onSendCode,
  onVerifyCode,
  onCancelLogin,
  onLogoutTelegram,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onOpenMobileMenu,
}) => {
  // Auth form inputs (owner-only one-time company Telegram login)
  const [phoneInput, setPhoneInput] = useState('+380');
  const [codeInput, setCodeInput] = useState('');

  // Messenger UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<TelegramDialogFilter>('all');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<TelegramMessageItem | null>(null);
  const [editingMsg, setEditingMsg] = useState<TelegramMessageItem | null>(null);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [mobileShowChat, setMobileShowChat] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLInputElement | null>(null);

  const filteredDialogs = useMemo(
    () => filterTelegramDialogs(dialogs, filter, searchQuery),
    [dialogs, filter, searchQuery]
  );

  const activeDialog = useMemo(
    () => dialogs.find((d) => d.id === activeDialogId) ?? filteredDialogs[0] ?? dialogs[0] ?? null,
    [dialogs, filteredDialogs, activeDialogId]
  );

  const activeMessages = useMemo(
    () => (activeDialog ? messagesByDialog[activeDialog.id] ?? [] : []),
    [activeDialog, messagesByDialog]
  );

  const totalUnread = useMemo(() => computeTotalTelegramUnread(dialogs), [dialogs]);

  // Auto-select first dialog when dialogs arrive
  useEffect(() => {
    if (status.status === 'authorized' && !activeDialogId && dialogs.length > 0) {
      onSelectDialog(dialogs[0].id);
    }
  }, [status.status, activeDialogId, dialogs, onSelectDialog]);

  // Auto-scroll to latest message when active dialog or message count changes
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeDialog?.id, activeMessages.length]);

  // Reset reply/edit when switching dialog
  useEffect(() => {
    setReplyTo(null);
    setEditingMsg(null);
    setDraft('');
  }, [activeDialog?.id]);

  // Group messages by date label
  const groupedMessages = useMemo(() => {
    const groups: Array<{ label: string; items: TelegramMessageItem[] }> = [];
    for (const msg of activeMessages) {
      const label = formatTelegramDateGroupUk(msg.dateIso);
      const last = groups[groups.length - 1];
      if (last && last.label === label) {
        last.items.push(msg);
      } else {
        groups.push({ label, items: [msg] });
      }
    }
    return groups;
  }, [activeMessages]);

  const handlePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneInput.trim() || authSubmitting) return;
    await onSendCode(phoneInput.trim());
  };

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim() || authSubmitting) return;
    const ok = await onVerifyCode(codeInput.trim());
    if (ok) setCodeInput('');
  };

  const handleComposerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDialog || sending) return;
    const trimmed = draft.trim();
    if (!trimmed) return;

    setSending(true);
    try {
      if (editingMsg) {
        const ok = await onEditMessage(activeDialog.id, editingMsg.id, trimmed);
        if (ok) {
          setEditingMsg(null);
          setDraft('');
        }
      } else {
        const ok = await onSendMessage(activeDialog.id, trimmed, replyTo?.id);
        if (ok) {
          setReplyTo(null);
          setDraft('');
        }
      }
    } finally {
      setSending(false);
    }
  };

  // =========================================================================
  // 1) Loading initial MTProto status
  // =========================================================================
  if (statusLoading && status.status !== 'authorized' && dialogs.length === 0) {
    return (
      <div className="flex-1 min-h-0 flex items-center justify-center p-6">
        <div className="glass-card rounded-[24px] px-6 py-5 flex items-center gap-3 text-[14px] font-medium text-[#12141A] dark:text-white">
          <Loader2 className="w-5 h-5 animate-spin text-[#004B9B] dark:text-[#7CD4F8]" />
          <span>Підключення до Telegram MTProto…</span>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2) Server not yet configured with TELEGRAM_API_ID / TELEGRAM_API_HASH
  // =========================================================================
  if (!status.configured || status.status === 'unconfigured') {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 lg:p-8 flex items-center justify-center">
        <div className="w-full max-w-[560px] glass-card rounded-[28px] p-6 sm:p-8 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-[16px] bg-[#1FA4DC]/15 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center shrink-0">
                <Send className="w-6 h-6" strokeWidth={1.8} />
              </div>
              <div>
                <h1 className="text-[20px] font-bold text-[#12141A] dark:text-white leading-tight">
                  Telegram через GramJS / MTProto
                </h1>
                <p className="text-[13px] text-[#5D6475] dark:text-[#B8C5D9] mt-0.5">
                  Потрібне одноразове налаштування ключів застосунку на сервері
                </p>
              </div>
            </div>
            <MobileHeaderButton onOpen={onOpenMobileMenu} />
          </div>

          <div className="rounded-[18px] bg-white/80 dark:bg-white/[0.04] border border-[#E3E8EF] dark:border-white/10 p-4 space-y-3 text-[13px] text-[#353C4A] dark:text-[#CBD5E1]">
            <p className="font-semibold text-[#12141A] dark:text-white">
              Як активувати підключення Telegram у вашій ERP:
            </p>
            <ol className="list-decimal list-inside space-y-2 leading-relaxed">
              <li>
                Відкрийте <span className="font-semibold text-[#004B9B] dark:text-[#7CD4F8]">my.telegram.org</span>,
                увійдіть у свій акаунт і створіть застосунок у розділі <strong>API development tools</strong>.
              </li>
              <li>
                Додайте отримані <code className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[12px]">TELEGRAM_API_ID</code> та{' '}
                <code className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[12px]">TELEGRAM_API_HASH</code> (та за бажанням готову сесію{' '}
                <code className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[12px]">TELEGRAM_SESSION_STRING</code>) у змінні середовища сервера (<code className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[12px]">.env</code>).
              </li>
              <li>
                Перезапустіть сервер і натисніть кнопку нижче — власник зможе один раз підключити робочий Telegram компанії без 2FA, після чого всі працівники отримають доступ до чатів без номера телефону.
              </li>
            </ol>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="inline-flex items-center gap-2 text-[12px] text-[#5D6475] dark:text-[#94A3B8]">
              <ShieldCheck className="w-4 h-4 text-[#3F9B5B]" />
              <span>Ключі API зберігаються лише на сервері та ніколи не передаються у браузер</span>
            </div>
            <button
              type="button"
              onClick={onRefreshStatus}
              className="h-10 px-4 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[13px] font-semibold inline-flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${statusLoading ? 'animate-spin' : ''}`} />
              <span>Перевірити підключення</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3) Company Telegram Not Connected Yet
  //    - Non-owner staff: waiting card (no phone number needed)
  //    - Owner: 2-step one-time login wizard (Phone -> Code, NO 2FA)
  // =========================================================================
  if (status.status !== 'authorized') {
    if (!status.canManageConnection) {
      return (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 lg:p-8 flex items-center justify-center">
          <div className="w-full max-w-[480px] glass-card rounded-[28px] p-6 sm:p-8 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-[16px] bg-[#1FA4DC]/15 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center shrink-0">
                  <Send className="w-5 h-5" strokeWidth={1.9} />
                </div>
                <div>
                  <h1 className="text-[20px] font-bold text-[#12141A] dark:text-white leading-tight">
                    Робочий Telegram компанії
                  </h1>
                  <p className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9] mt-0.5">
                    Очікує підключення власником
                  </p>
                </div>
              </div>
              <MobileHeaderButton onOpen={onOpenMobileMenu} />
            </div>

            <div className="rounded-[18px] bg-white/80 dark:bg-white/[0.04] border border-[#E3E8EF] dark:border-white/10 p-4 space-y-2 text-[13px] text-[#353C4A] dark:text-[#CBD5E1] leading-relaxed">
              <p className="font-semibold text-[#12141A] dark:text-white">
                Корпоративний Telegram ще не підключено
              </p>
              <p>
                Вводити номер телефону працівникам не потрібно — робочий акаунт належить компанії.
                Попросіть власника виконати разове підключення в розділі «Чати», після чого всі
                робочі чати автоматично з’являться у вас.
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="inline-flex items-center gap-2 text-[12px] text-[#5D6475] dark:text-[#94A3B8]">
                <ShieldCheck className="w-4 h-4 text-[#3F9B5B]" />
                <span>Доступ без особистого номера телефону</span>
              </div>
              <button
                type="button"
                onClick={onRefreshStatus}
                className="h-10 px-4 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[13px] font-semibold inline-flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${statusLoading ? 'animate-spin' : ''}`} />
                <span>Перевірити статус</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    const stepIndex = status.status === 'awaiting_code' ? 2 : 1;

    return (
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 lg:p-8 flex items-center justify-center">
        <div className="w-full max-w-[460px] glass-card rounded-[28px] p-6 sm:p-8 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-[16px] bg-[#004B9B] text-white inline-flex items-center justify-center shrink-0 shadow-sm">
                <Send className="w-5 h-5" strokeWidth={1.9} />
              </div>
              <div>
                <h1 className="text-[20px] font-bold text-[#12141A] dark:text-white leading-tight">
                  Підключення робочого Telegram
                </h1>
                <p className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9] mt-0.5">
                  Разовий вхід власника · без 2FA · для всієї команди
                </p>
              </div>
            </div>
            <MobileHeaderButton onOpen={onOpenMobileMenu} />
          </div>

          {/* 2-Step progress bar (Phone -> Code, no 2FA) */}
          <div className="flex items-center gap-2">
            {[
              { n: 1, label: 'Телефон' },
              { n: 2, label: 'Код' },
            ].map((s) => (
              <div
                key={s.n}
                className={`flex-1 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-semibold border ${
                  stepIndex === s.n
                    ? 'bg-[#004B9B] text-white border-[#004B9B]'
                    : stepIndex > s.n
                    ? 'bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091] border-[#3F9B5B]/30'
                    : 'bg-white/60 dark:bg-white/[0.04] text-[#8A91A3] border-[#E3E8EF] dark:border-white/10'
                }`}
              >
                <span>{s.n}.</span>
                <span className="truncate">{s.label}</span>
              </div>
            ))}
          </div>

          {status.status === 'disconnected' && (
            <form onSubmit={handlePhoneSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="tg-phone-input"
                  className="block text-[12.5px] font-semibold text-[#12141A] dark:text-white"
                >
                  Робочий номер телефону компанії
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#8A91A3] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="tg-phone-input"
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="+380XXXXXXXXX"
                    autoComplete="tel"
                    autoFocus
                    className="w-full h-11 pl-10 pr-4 rounded-[14px] bg-white dark:bg-white/[0.07] border border-[#DCE4EE] dark:border-white/15 text-[14px] text-[#12141A] dark:text-white focus:outline-none focus:border-[#004B9B]"
                  />
                </div>
                <p className="text-[11.5px] text-[#6C788C] dark:text-[#94A3B8]">
                  Telegram надішле код підтвердження на корпоративний номер у застосунок або по SMS.
                </p>
              </div>

              {authError && (
                <div className="rounded-[12px] bg-[#D93829]/10 border border-[#D93829]/25 px-3.5 py-2.5 text-[12.5px] font-medium text-[#D93829] dark:text-[#FF8C82]">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting || phoneInput.trim().length < 8}
                className="w-full h-11 rounded-full bg-[#004B9B] hover:bg-[#063B7A] disabled:opacity-55 text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {authSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>{authSubmitting ? 'Надсилання коду…' : 'Отримати код у Telegram'}</span>
              </button>
            </form>
          )}

          {status.status === 'awaiting_code' && (
            <form onSubmit={handleCodeSubmit} className="space-y-4">
              <div className="rounded-[14px] bg-[#EAF2FF] dark:bg-[#1FA4DC]/15 px-3.5 py-2.5 text-[12.5px] text-[#004B9B] dark:text-[#7CD4F8]">
                Код надіслано на <strong>{status.phoneMask || 'корпоративний номер'}</strong>{' '}
                {status.phoneCodeViaApp ? '(у додаток Telegram)' : '(через SMS)'}.
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="tg-code-input"
                  className="block text-[12.5px] font-semibold text-[#12141A] dark:text-white"
                >
                  Код підтвердження
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#8A91A3] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="tg-code-input"
                    type="text"
                    inputMode="numeric"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.replace(/[^\d]/g, '').slice(0, 8))}
                    placeholder="12345"
                    autoFocus
                    className="w-full h-11 pl-10 pr-4 rounded-[14px] bg-white dark:bg-white/[0.07] border border-[#DCE4EE] dark:border-white/15 text-[16px] font-semibold tracking-[0.25em] text-[#12141A] dark:text-white focus:outline-none focus:border-[#004B9B]"
                  />
                </div>
              </div>

              {authError && (
                <div className="rounded-[12px] bg-[#D93829]/10 border border-[#D93829]/25 px-3.5 py-2.5 text-[12.5px] font-medium text-[#D93829] dark:text-[#FF8C82]">
                  {authError}
                </div>
              )}

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onCancelLogin}
                  disabled={authSubmitting}
                  className="h-11 px-4 rounded-full border border-[#DCE4EE] dark:border-white/15 text-[13px] font-medium text-[#5D6475] dark:text-[#B8C5D9] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  Назад
                </button>
                <button
                  type="submit"
                  disabled={authSubmitting || codeInput.length < 4}
                  className="flex-1 h-11 rounded-full bg-[#004B9B] hover:bg-[#063B7A] disabled:opacity-55 text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  {authSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{authSubmitting ? 'Перевірка…' : 'Підключити Telegram'}</span>
                </button>
              </div>
            </form>
          )}

          <div className="pt-2 border-t border-[#E6EAE8] dark:border-white/10 flex items-start gap-2 text-[11.5px] text-[#6C788C] dark:text-[#94A3B8]">
            <ShieldCheck className="w-4 h-4 text-[#3F9B5B] shrink-0 mt-0.5" />
            <span>
              Спільна корпоративна сесія: власник підключає акаунт один раз (без 2FA), зашифрована
              сесія зберігається на сервері, а працівники працюють із чатами без доступу до номера
              телефону.
            </span>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 4) Authorized Telegram Messenger — ALL Dialogs Immediately
  // =========================================================================
  const accountDisplayName = status.account
    ? [status.account.firstName, status.account.lastName].filter(Boolean).join(' ').trim() ||
      status.account.username ||
      'Telegram'
    : 'Telegram';

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-3 sm:p-4">
      <div className="flex-1 min-h-0 flex gap-3 overflow-hidden">
        {/* LEFT COLUMN: All Telegram Dialogs */}
        {leftOpen && (
          <section
            aria-label="Список чатів Telegram"
            className={`${
              mobileShowChat ? 'hidden md:flex' : 'flex'
            } flex-col w-full md:w-[300px] lg:w-[320px] shrink-0 min-h-0 glass-card rounded-[24px] overflow-hidden`}
          >
            {/* Header + Connected Account */}
            <div className="p-3.5 pb-2.5 space-y-2.5 border-b border-[#E6EAE8] dark:border-white/10 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <MobileHeaderButton onOpen={onOpenMobileMenu} />
                  <h1 className="text-[18px] font-bold text-[#12141A] dark:text-white truncate">
                    Telegram
                  </h1>
                  {totalUnread > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#D93829] text-white text-[11px] font-bold tabular-nums">
                      {totalUnread}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={onRefreshDialogs}
                    title="Оновити чати"
                    aria-label="Оновити чати"
                    className="w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#5D6475] dark:text-[#B8C5D9] inline-flex items-center justify-center cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${dialogsLoading ? 'animate-spin' : ''}`} />
                  </button>
                  {status.canManageConnection && (
                    <button
                      type="button"
                      onClick={onLogoutTelegram}
                      title="Відключити робочий Telegram"
                      aria-label="Відключити робочий Telegram"
                      className="w-8 h-8 rounded-full hover:bg-[#D93829]/10 text-[#5D6475] hover:text-[#D93829] dark:text-[#B8C5D9] dark:hover:text-[#FF8C82] inline-flex items-center justify-center cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setLeftOpen(false)}
                    title="Згорнути список чатів"
                    aria-label="Згорнути список чатів"
                    className="hidden md:inline-flex w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#5D6475] dark:text-[#B8C5D9] items-center justify-center cursor-pointer"
                  >
                    <PanelLeftClose className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Connected Company Account Badge */}
              <div className="rounded-[14px] bg-[#EAF4FE] dark:bg-[#1FA4DC]/15 border border-[#C9E3FB] dark:border-[#1FA4DC]/25 px-3 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-full bg-[#004B9B] text-white text-[12px] font-bold inline-flex items-center justify-center shrink-0">
                    {getInitials(accountDisplayName)}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-bold text-[#12141A] dark:text-white truncate">
                      {accountDisplayName}
                    </div>
                    <div className="text-[11px] text-[#004B9B] dark:text-[#7CD4F8] truncate">
                      {status.account?.username || 'Робочий Telegram компанії'}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-[#3F9B5B] dark:text-[#6EE091] shrink-0">
                  {dialogs.length} чатів
                </span>
              </div>

              {/* Search */}
              <div className="relative">
                <Search className="w-4 h-4 text-[#8A91A3] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Пошук чату, @username або повідомлення…"
                  className="w-full h-9 pl-9 pr-8 rounded-full bg-white dark:bg-white/[0.08] border border-[#DCE4EE] dark:border-white/10 text-[12.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] focus:outline-none focus:border-[#004B9B]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Очистити пошук"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Category Filters */}
              <div className="flex items-center gap-1 flex-wrap">
                {(
                  [
                    { id: 'all', label: 'Усі' },
                    { id: 'user', label: 'Особисті' },
                    { id: 'group', label: 'Групи' },
                    { id: 'channel', label: 'Канали' },
                    { id: 'unread', label: 'Нові' },
                  ] as Array<{ id: TelegramDialogFilter; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`h-7 px-2.5 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer transition-colors ${
                      filter === tab.id
                        ? 'bg-[#12141A] text-white dark:bg-white dark:text-[#12141A]'
                        : 'bg-white/75 dark:bg-white/[0.06] text-[#5D6475] dark:text-[#B8C5D9] hover:bg-white dark:hover:bg-white/10'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Dialogs List */}
            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-2 space-y-1">
              {dialogsLoading && dialogs.length === 0 ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-[12.5px] text-[#6C788C] dark:text-[#94A3B8]">
                  <Loader2 className="w-5 h-5 animate-spin text-[#004B9B] dark:text-[#7CD4F8]" />
                  <span>Завантаження всіх чатів Telegram…</span>
                </div>
              ) : filteredDialogs.length === 0 ? (
                <div className="py-10 px-4 text-center text-[12.5px] text-[#6C788C] dark:text-[#94A3B8]">
                  {dialogs.length === 0
                    ? 'У цьому акаунті Telegram поки немає діалогів.'
                    : 'За вашим фільтром чатів не знайдено.'}
                </div>
              ) : (
                filteredDialogs.map((dialog) => {
                  const isActive = activeDialog?.id === dialog.id;
                  return (
                    <button
                      key={dialog.id}
                      type="button"
                      onClick={() => {
                        onSelectDialog(dialog.id);
                        setMobileShowChat(true);
                      }}
                      className={`w-full p-2.5 rounded-[16px] flex items-center gap-2.5 text-left cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#12141A] text-white dark:bg-[#004B9B] dark:text-white shadow-xs'
                          : 'hover:bg-white/80 dark:hover:bg-white/[0.07] text-[#12141A] dark:text-white'
                      }`}
                    >
                      <div className="relative shrink-0">
                        <DialogAvatar dialog={dialog} />
                        {dialog.online && (
                          <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#3F9B5B] border-2 border-white dark:border-[#0D1522]" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[13px] font-bold truncate flex items-center gap-1">
                            {dialog.kind === 'channel' && (
                              <Megaphone className="w-3.5 h-3.5 shrink-0 opacity-75" />
                            )}
                            {dialog.kind === 'group' && (
                              <Users className="w-3.5 h-3.5 shrink-0 opacity-75" />
                            )}
                            {dialog.kind === 'bot' && (
                              <Bot className="w-3.5 h-3.5 shrink-0 opacity-75" />
                            )}
                            <span className="truncate">{dialog.title}</span>
                          </span>
                          <span
                            className={`text-[10.5px] shrink-0 tabular-nums ${
                              isActive ? 'text-white/75' : 'text-[#8A91A3]'
                            }`}
                          >
                            {formatTelegramListTimeUk(dialog.lastMessageDateIso)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <span
                            className={`text-[12px] truncate ${
                              isActive ? 'text-white/80' : 'text-[#5D6475] dark:text-[#94A3B8]'
                            }`}
                          >
                            {dialog.lastMessageOut ? 'Ви: ' : ''}
                            {dialog.lastMessage || 'Немає повідомлень'}
                          </span>

                          <div className="flex items-center gap-1 shrink-0">
                            {dialog.pinned && (
                              <Pin
                                className={`w-3 h-3 ${
                                  isActive ? 'text-white/70' : 'text-[#8A91A3]'
                                }`}
                              />
                            )}
                            {dialog.unreadCount > 0 && (
                              <span
                                className={`min-w-[20px] h-5 px-1.5 rounded-full text-[10.5px] font-bold tabular-nums inline-flex items-center justify-center ${
                                  dialog.muted
                                    ? 'bg-[#8A91A3]/30 text-[#5D6475] dark:text-white/80'
                                    : isActive
                                    ? 'bg-white text-[#12141A]'
                                    : 'bg-[#004B9B] text-white'
                                }`}
                              >
                                {dialog.unreadCount > 99 ? '99+' : dialog.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        )}

        {/* CENTER COLUMN: Active Telegram Conversation */}
        <section
          aria-label="Активний чат Telegram"
          className={`${
            mobileShowChat ? 'flex' : 'hidden md:flex'
          } flex-1 min-w-0 min-h-0 flex-col glass-card rounded-[24px] overflow-hidden`}
        >
          {activeDialog ? (
            <>
              {/* Conversation Header */}
              <header className="px-4 py-3 border-b border-[#E6EAE8] dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowChat(false)}
                    aria-label="До списку чатів"
                    className="md:hidden w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center text-[#12141A] dark:text-white cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  {!leftOpen && (
                    <button
                      type="button"
                      onClick={() => setLeftOpen(true)}
                      title="Показати список чатів"
                      aria-label="Показати список чатів"
                      className="hidden md:inline-flex w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 items-center justify-center text-[#5D6475] dark:text-[#B8C5D9] cursor-pointer"
                    >
                      <PanelLeftOpen className="w-4 h-4" />
                    </button>
                  )}
                  <DialogAvatar dialog={activeDialog} sizeClass="w-10 h-10" />
                  <div className="min-w-0">
                    <div className="text-[14.5px] font-bold text-[#12141A] dark:text-white truncate">
                      {activeDialog.title}
                    </div>
                    <div className="text-[11.5px] text-[#5D6475] dark:text-[#94A3B8] truncate">
                      {activeDialog.online
                        ? 'в мережі'
                        : activeDialog.participantsCount
                        ? `${activeDialog.participantsCount} учасників`
                        : activeDialog.username || formatDialogKindLabelUk(activeDialog.kind)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setRightOpen((v) => !v)}
                    title={rightOpen ? 'Сховати інфо чату' : 'Показати інфо чату'}
                    aria-label={rightOpen ? 'Сховати інфо чату' : 'Показати інфо чату'}
                    className="hidden lg:inline-flex w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 items-center justify-center text-[#5D6475] dark:text-[#B8C5D9] cursor-pointer"
                  >
                    {rightOpen ? (
                      <PanelRightClose className="w-4 h-4" />
                    ) : (
                      <PanelRightOpen className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </header>

              {/* Messages Stream */}
              <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 py-4 space-y-4">
                {activeMessages.length >= 45 && (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      disabled={messagesLoading}
                      onClick={() => onLoadOlderMessages(activeDialog.id, activeMessages[0].id)}
                      className="px-3.5 py-1.5 rounded-full bg-white/80 dark:bg-white/10 border border-[#DCE4EE] dark:border-white/15 text-[11.5px] font-semibold text-[#004B9B] dark:text-[#7CD4F8] hover:bg-white dark:hover:bg-white/15 cursor-pointer"
                    >
                      {messagesLoading ? 'Завантаження…' : 'Завантажити раніші повідомлення'}
                    </button>
                  </div>
                )}

                {messagesLoading && activeMessages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center gap-2 text-[13px] text-[#6C788C] dark:text-[#94A3B8]">
                    <Loader2 className="w-5 h-5 animate-spin text-[#004B9B] dark:text-[#7CD4F8]" />
                    <span>Завантаження історії повідомлень…</span>
                  </div>
                ) : activeMessages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center max-w-[340px] mx-auto gap-2">
                    <div className="w-12 h-12 rounded-[16px] bg-[#004B9B]/10 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center">
                      <MessageCircle className="w-6 h-6" />
                    </div>
                    <div className="text-[14.5px] font-bold text-[#12141A] dark:text-white">
                      {activeDialog.title}
                    </div>
                    <p className="text-[12.5px] text-[#5D6475] dark:text-[#94A3B8]">
                      Повідомлень ще немає. Напишіть перше повідомлення нижче.
                    </p>
                  </div>
                ) : (
                  groupedMessages.map((group) => (
                    <div key={group.label} className="space-y-2.5">
                      <div className="flex justify-center">
                        <span className="px-3 py-0.5 rounded-full bg-black/[0.06] dark:bg-white/10 text-[11px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                          {group.label}
                        </span>
                      </div>

                      {group.items.map((msg) => {
                        const repliedMsg = msg.replyToMsgId
                          ? activeMessages.find((m) => m.id === msg.replyToMsgId) ?? null
                          : null;
                        const mediaUrl = msg.mediaKind
                          ? `/api/telegram/dialogs/${encodeURIComponent(activeDialog.id)}/messages/${msg.id}/media`
                          : null;

                        return (
                          <div
                            key={msg.id}
                            className={`flex ${msg.out ? 'justify-end' : 'justify-start'}`}
                          >
                            <div
                              className={`group max-w-[82%] sm:max-w-[72%] rounded-[18px] px-3.5 py-2.5 space-y-1.5 ${
                                msg.out
                                  ? 'bg-[#DFF2FC] dark:bg-[#004B9B]/45 text-[#12141A] dark:text-white rounded-br-[6px]'
                                  : 'bg-white dark:bg-white/[0.08] border border-[#E6EAE8] dark:border-white/10 text-[#12141A] dark:text-white rounded-bl-[6px]'
                              }`}
                            >
                              {!msg.out &&
                                (activeDialog.kind === 'group' || activeDialog.kind === 'channel') &&
                                msg.senderName && (
                                  <div className="text-[11.5px] font-bold text-[#004B9B] dark:text-[#7CD4F8]">
                                    {msg.senderName}
                                  </div>
                                )}

                              {repliedMsg && (
                                <div className="pl-2.5 border-l-2 border-[#004B9B] dark:border-[#7CD4F8] text-[11.5px] opacity-80 truncate">
                                  <span className="font-semibold">
                                    {repliedMsg.out ? 'Ви' : repliedMsg.senderName || activeDialog.title}:{' '}
                                  </span>
                                  <span>{repliedMsg.text || 'Медіа'}</span>
                                </div>
                              )}

                              {mediaUrl && msg.mediaKind === 'photo' && (
                                <a
                                  href={mediaUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block rounded-[12px] overflow-hidden border border-black/10 dark:border-white/10"
                                >
                                  <img
                                    src={mediaUrl}
                                    alt={msg.mediaFileName || 'Фото з Telegram'}
                                    loading="lazy"
                                    className="max-h-[280px] w-auto object-cover"
                                  />
                                </a>
                              )}

                              {mediaUrl && msg.mediaKind !== 'photo' && (
                                <a
                                  href={mediaUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center gap-2.5 px-3 py-2 rounded-[12px] bg-black/[0.05] dark:bg-white/10 hover:bg-black/[0.08] dark:hover:bg-white/15 transition-colors"
                                >
                                  <FileText className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8] shrink-0" />
                                  <span className="text-[12.5px] font-medium truncate flex-1">
                                    {msg.mediaFileName || `Вкладення (${msg.mediaKind})`}
                                  </span>
                                  <Download className="w-3.5 h-3.5 opacity-75 shrink-0" />
                                </a>
                              )}

                              {msg.text && (
                                <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap break-words">
                                  {msg.text}
                                </p>
                              )}

                              <div className="flex items-center justify-end gap-2 pt-0.5 text-[10.5px] text-[#5D6475] dark:text-white/65">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsg(null);
                                    setReplyTo(msg);
                                    composerInputRef.current?.focus();
                                  }}
                                  title="Відповісти"
                                  aria-label="Відповісти"
                                  className="opacity-0 group-hover:opacity-100 hover:text-[#004B9B] dark:hover:text-[#7CD4F8] cursor-pointer transition-opacity"
                                >
                                  <CornerUpLeft className="w-3.5 h-3.5" />
                                </button>
                                {msg.out && msg.text && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplyTo(null);
                                      setEditingMsg(msg);
                                      setDraft(msg.text);
                                      composerInputRef.current?.focus();
                                    }}
                                    title="Редагувати"
                                    aria-label="Редагувати"
                                    className="opacity-0 group-hover:opacity-100 hover:text-[#004B9B] dark:hover:text-[#7CD4F8] cursor-pointer transition-opacity"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {msg.out && (
                                  <button
                                    type="button"
                                    onClick={() => void onDeleteMessage(activeDialog.id, msg.id)}
                                    title="Видалити"
                                    aria-label="Видалити"
                                    className="opacity-0 group-hover:opacity-100 hover:text-[#D93829] cursor-pointer transition-opacity"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {msg.edited && <span>ред.</span>}
                                <span className="tabular-nums">{formatTelegramTimeUk(msg.dateIso)}</span>
                                {msg.out &&
                                  (msg.read ? (
                                    <CheckCheck className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8]" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5" />
                                  ))}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Reply / Edit Context Banner */}
              {(replyTo || editingMsg) && (
                <div className="px-4 py-2 bg-[#EAF4FE] dark:bg-[#1FA4DC]/15 border-t border-[#DCE4EE] dark:border-white/10 flex items-center justify-between gap-2 text-[12px]">
                  <div className="min-w-0 truncate text-[#004B9B] dark:text-[#7CD4F8]">
                    <span className="font-bold">
                      {editingMsg ? 'Редагування: ' : 'Відповідь на: '}
                    </span>
                    <span className="text-[#12141A] dark:text-white">
                      {(editingMsg ?? replyTo)?.text || 'Медіа'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTo(null);
                      setEditingMsg(null);
                      setDraft('');
                    }}
                    aria-label="Скасувати"
                    className="text-[#5D6475] hover:text-[#12141A] dark:text-white/70 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Message Composer */}
              <form
                onSubmit={handleComposerSubmit}
                className="p-3 border-t border-[#E6EAE8] dark:border-white/10 flex items-center gap-2 shrink-0"
              >
                <input
                  ref={composerInputRef}
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Повідомлення у ${activeDialog.title}…`}
                  className="flex-1 h-10 px-4 rounded-full bg-white dark:bg-white/[0.08] border border-[#DCE4EE] dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] focus:outline-none focus:border-[#004B9B]"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="h-10 px-4 rounded-full bg-[#12141A] hover:bg-[#004B9B] dark:bg-white dark:text-[#12141A] dark:hover:bg-[#7CD4F8] disabled:opacity-45 text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span className="hidden sm:inline">
                    {editingMsg ? 'Зберегти' : 'Надіслати'}
                  </span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-2 text-[#6C788C] dark:text-[#94A3B8]">
              <MessageCircle className="w-8 h-8 opacity-50" />
              <div className="text-[14px] font-semibold text-[#12141A] dark:text-white">
                Оберіть чат Telegram ліворуч
              </div>
              <p className="text-[12.5px] max-w-[300px]">
                Усі особисті переписки, групи та канали вашого Telegram-акаунта завантажуються автоматично.
              </p>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN: Chat / Peer Info */}
        {rightOpen && activeDialog && (
          <aside
            aria-label="Інформація про чат Telegram"
            className="hidden lg:flex flex-col w-[264px] shrink-0 min-h-0 glass-card rounded-[24px] p-4 overflow-y-auto thin-scroll space-y-4"
          >
            <div className="flex flex-col items-center text-center pt-2 space-y-2">
              <DialogAvatar dialog={activeDialog} sizeClass="w-16 h-16" textClass="text-[20px]" />
              <div>
                <div className="text-[15px] font-bold text-[#12141A] dark:text-white">
                  {activeDialog.title}
                </div>
                <div className="inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 rounded-full bg-[#EAF4FE] dark:bg-[#1FA4DC]/20 text-[11px] font-semibold text-[#004B9B] dark:text-[#7CD4F8]">
                  {activeDialog.kind === 'group' ? (
                    <Users className="w-3 h-3" />
                  ) : activeDialog.kind === 'channel' ? (
                    <Megaphone className="w-3 h-3" />
                  ) : (
                    <User className="w-3 h-3" />
                  )}
                  <span>{formatDialogKindLabelUk(activeDialog.kind)}</span>
                </div>
              </div>
            </div>

            <div className="rounded-[18px] bg-white/80 dark:bg-white/[0.04] border border-[#E6EAE8] dark:border-white/10 p-3.5 space-y-2.5 text-[12px]">
              <div className="flex items-center gap-1.5 font-bold text-[#12141A] dark:text-white">
                <Info className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8]" />
                <span>Дані діалогу</span>
              </div>

              {activeDialog.username && (
                <div>
                  <div className="text-[10.5px] text-[#8A91A3]">Username</div>
                  <div className="font-semibold text-[#004B9B] dark:text-[#7CD4F8]">
                    {activeDialog.username}
                  </div>
                </div>
              )}

              {activeDialog.phone && (
                <div>
                  <div className="text-[10.5px] text-[#8A91A3]">Телефон</div>
                  <div className="font-semibold text-[#12141A] dark:text-white tabular-nums">
                    {activeDialog.phone}
                  </div>
                </div>
              )}

              {activeDialog.participantsCount !== null && (
                <div>
                  <div className="text-[10.5px] text-[#8A91A3]">Учасники</div>
                  <div className="font-semibold text-[#12141A] dark:text-white tabular-nums">
                    {activeDialog.participantsCount}
                  </div>
                </div>
              )}

              <div>
                <div className="text-[10.5px] text-[#8A91A3]">Статус</div>
                <div className="font-semibold text-[#12141A] dark:text-white">
                  {activeDialog.online ? 'У мережі' : activeDialog.pinned ? 'Закріплений чат' : 'Активний'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onRefreshDialogs}
              className="w-full h-9 rounded-full border border-[#DCE4EE] dark:border-white/15 bg-white/80 dark:bg-white/[0.06] hover:bg-white dark:hover:bg-white/10 text-[12px] font-semibold text-[#12141A] dark:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${dialogsLoading ? 'animate-spin' : ''}`} />
              <span>Синхронізувати чати</span>
            </button>
          </aside>
        )}
      </div>
    </div>
  );
};
