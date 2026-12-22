import React, { useEffect, useMemo, useState } from 'react';
import {
  Avatar,
  ChatContainer,
  Conversation,
  ConversationHeader,
  ConversationList,
  InputToolbox,
  MainContainer,
  Message,
  MessageInput,
  MessageList,
  MessageSeparator,
  Search as ChatSearch,
  Sidebar as ChatSidebar,
} from '@chatscope/chat-ui-kit-react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCheck,
  CornerUpLeft,
  Download,
  FileText,
  Info,
  KeyRound,
  Loader2,
  LogOut,
  MessageCircle,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Phone,
  Pin,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import type {
  TelegramDialogSummary,
  TelegramMessageItem,
  TelegramScopeId,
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
import { useConfirm } from '../components/ConfirmDialog';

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
  onSelectScope?: (scopeId: TelegramScopeId) => void;
  onRefreshStatus: () => void;
  onRefreshDialogs: () => void;
  onLoadOlderMessages: (dialogId: string, oldestMessageId: number) => void;
  onSendCode: (phoneNumber: string) => Promise<boolean>;
  onVerifyCode: (code: string) => Promise<boolean>;
  onStartQrLogin: () => Promise<boolean>;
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

function makeInitialsAvatarSvg(title: string, color: string, isSaved = false): string {
  const bg = isSaved ? '#1FA4DC' : color || '#004B9B';
  const label = isSaved ? '★' : getInitials(title).replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84" viewBox="0 0 84 84"><rect width="84" height="84" rx="42" fill="${bg}"/><text x="50%" y="52%" dominant-baseline="middle" text-anchor="middle" fill="#FFFFFF" font-family="Plus Jakarta Sans,Manrope,sans-serif" font-size="${
    isSaved ? '34' : '28'
  }" font-weight="700">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function resolveMessageClusterPosition(
  items: TelegramMessageItem[],
  idx: number
): 'single' | 'first' | 'normal' | 'last' {
  const curr = items[idx];
  const prev = items[idx - 1];
  const next = items[idx + 1];
  const samePrev = Boolean(prev && prev.out === curr.out && prev.senderId === curr.senderId);
  const sameNext = Boolean(next && next.out === curr.out && next.senderId === curr.senderId);
  if (samePrev && sameNext) return 'normal';
  if (!samePrev && sameNext) return 'first';
  if (samePrev && !sameNext) return 'last';
  return 'single';
}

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
  onSelectScope,
  onRefreshStatus,
  onRefreshDialogs,
  onLoadOlderMessages,
  onSendCode,
  onVerifyCode,
  onStartQrLogin,
  onCancelLogin,
  onLogoutTelegram,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onOpenMobileMenu,
}) => {
  const confirm = useConfirm();
  // Owner login mode & inputs
  const [loginMethod, setLoginMethod] = useState<'qr' | 'phone'>('qr');
  const [phoneInput, setPhoneInput] = useState('+380');
  const [codeInput, setCodeInput] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrSecondsLeft, setQrSecondsLeft] = useState<number>(0);

  // Messenger UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<TelegramDialogFilter>('all');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<TelegramMessageItem | null>(null);
  const [editingMsg, setEditingMsg] = useState<TelegramMessageItem | null>(null);
  const [rightOpen, setRightOpen] = useState(true);
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});

  // Keep tab synced when backend is actively in awaiting_code or awaiting_qr
  useEffect(() => {
    if (status.status === 'awaiting_code') {
      setLoginMethod('phone');
    } else if (status.status === 'awaiting_qr') {
      setLoginMethod('qr');
    }
  }, [status.status]);

  // Generate QR image locally (never leaves the browser) whenever qrLoginUrl updates
  useEffect(() => {
    let cancelled = false;
    if (status.status !== 'awaiting_qr' || !status.qrLoginUrl) {
      setQrDataUrl(null);
      return;
    }
    void QRCode.toDataURL(status.qrLoginUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0B2545', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [status.status, status.qrLoginUrl]);

  // Live countdown for current QR token
  useEffect(() => {
    if (status.status !== 'awaiting_qr' || !status.qrExpiresAtIso) {
      setQrSecondsLeft(0);
      return;
    }
    const expiresMs = Date.parse(status.qrExpiresAtIso);
    const update = () => {
      const diff = Math.max(0, Math.ceil((expiresMs - Date.now()) / 1000));
      setQrSecondsLeft(diff);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [status.status, status.qrExpiresAtIso]);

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

  // Reset failed avatars cache when switching location scope
  useEffect(() => {
    setFailedAvatars({});
  }, [status.scopeId]);

  const scopeQuerySuffix =
    status.canSwitchScope && status.scopeId
      ? `?scope=${encodeURIComponent(status.scopeId)}`
      : '';

  const getDialogAvatarSrc = (dialog: TelegramDialogSummary): string => {
    if (dialog.kind === 'saved') {
      return makeInitialsAvatarSvg(dialog.title, dialog.avatarColor, true);
    }
    if (dialog.hasPhoto && !failedAvatars[dialog.id]) {
      return `/api/telegram/dialogs/${encodeURIComponent(dialog.id)}/avatar${scopeQuerySuffix}`;
    }
    return makeInitialsAvatarSvg(dialog.title, dialog.avatarColor, false);
  };

  const renderOwnerScopeSwitcher = (compact = false) => {
    if (!status.canSwitchScope || !status.availableScopes || status.availableScopes.length === 0) {
      return null;
    }
    return (
      <div
        role="tablist"
        aria-label="Вибір точки Telegram"
        data-testid="telegram-scope-switcher"
        className={`flex items-center gap-1 overflow-x-auto no-scrollbar ${
          compact
            ? 'pb-0.5'
            : 'p-1 rounded-[16px] bg-white/80 dark:bg-white/[0.06] border border-[#DCE4EE] dark:border-white/10'
        }`}
      >
        {status.availableScopes.map((item) => {
          const isActive = item.id === status.scopeId;
          const dotColor =
            item.status === 'authorized'
              ? '#3F9B5B'
              : item.status === 'awaiting_code' || item.status === 'awaiting_qr'
              ? '#E5A924'
              : '#8A91A3';
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`telegram-scope-${item.id}`}
              onClick={() => onSelectScope?.(item.id)}
              title={`${item.label}${item.accountName ? ` (${item.accountName})` : ''}`}
              className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                compact
                  ? `h-7 px-2.5 rounded-[10px] text-[11.5px] ${
                      isActive
                        ? 'bg-[#004B9B] text-white'
                        : 'text-[#5D6475] dark:text-[#B8C5D9] hover:bg-black/5 dark:hover:bg-white/10'
                    }`
                  : `h-8 px-3 rounded-[12px] text-[12px] flex-1 justify-center ${
                      isActive
                        ? 'bg-[#004B9B] text-white'
                        : 'text-[#5D6475] dark:text-[#B8C5D9] hover:text-[#12141A] dark:hover:text-white'
                    }`
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor: isActive && item.status !== 'authorized' ? '#7CD4F8' : dotColor,
                }}
              />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </div>
    );
  };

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

  const handleSwitchLoginMethod = (next: 'qr' | 'phone') => {
    if (next === loginMethod) return;
    if (status.status === 'awaiting_qr' || status.status === 'awaiting_code') {
      onCancelLogin();
    }
    setLoginMethod(next);
  };

  const handleSendText = async (rawText: string) => {
    if (!activeDialog || sending) return;
    const trimmed = rawText.trim();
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
                Відкрийте{' '}
                <span className="font-semibold text-[#004B9B] dark:text-[#7CD4F8]">
                  my.telegram.org
                </span>
                , увійдіть у свій акаунт і створіть застосунок у розділі{' '}
                <strong>API development tools</strong>.
              </li>
              <li>
                Додайте отримані{' '}
                <code className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[12px]">
                  TELEGRAM_API_ID
                </code>{' '}
                та{' '}
                <code className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[12px]">
                  TELEGRAM_API_HASH
                </code>{' '}
                (та за бажанням готову сесію{' '}
                <code className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[12px]">
                  TELEGRAM_SESSION_STRING
                </code>
                ) у змінні середовища сервера (
                <code className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[12px]">
                  .env
                </code>
                ).
              </li>
              <li>
                Перезапустіть сервер і натисніть кнопку нижче — власник зможе підключити робочий
                Telegram компанії за QR-кодом або за номером телефону без 2FA.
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
  //    - Non-owner staff: clean waiting card (no phone or QR inputs)
  //    - Owner: choice between QR-code login OR 2-step Phone -> Code (NO 2FA)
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
                    Telegram · {status.scopeLabel}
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
                Telegram для «{status.scopeLabel}» ще не підключено
              </p>
              <p>
                Вводити номер телефону самостійно не потрібно — офісний акаунт підключає власник у
                розділі «Чати», після чого діалоги автоматично з’являться у цьому вікні.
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

    const phoneStepIndex = status.status === 'awaiting_code' ? 2 : 1;
    const isOwnerView = Boolean(status.canSwitchScope);

    return (
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 lg:p-8 flex items-center justify-center">
        <div className="w-full max-w-[520px] glass-card rounded-[28px] p-6 sm:p-8 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-[16px] bg-[#004B9B] text-white inline-flex items-center justify-center shrink-0">
                <Send className="w-5 h-5" strokeWidth={1.9} />
              </div>
              <div>
                <h1 className="text-[20px] font-bold text-[#12141A] dark:text-white leading-tight">
                  Telegram · {status.scopeLabel}
                </h1>
                <p className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9] mt-0.5">
                  {isOwnerView
                    ? 'Окрема сесія точки · вхід від власника або самостійно на точці · без 2FA'
                    : 'Самостійний вхід точки (QR або номер · без 2FA)'}
                </p>
              </div>
            </div>
            <MobileHeaderButton onOpen={onOpenMobileMenu} />
          </div>

          {renderOwnerScopeSwitcher(false)}

          {/* Segmented login method selector: QR code OR Phone number */}
          <div
            role="tablist"
            aria-label="Спосіб входу в Telegram"
            className="grid grid-cols-2 gap-1 p-1 rounded-[16px] bg-white/80 dark:bg-white/[0.06] border border-[#DCE4EE] dark:border-white/10"
          >
            <button
              type="button"
              role="tab"
              aria-selected={loginMethod === 'qr'}
              onClick={() => handleSwitchLoginMethod('qr')}
              className={`h-10 px-3 rounded-[12px] text-[13px] font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                loginMethod === 'qr'
                  ? 'bg-[#004B9B] text-white'
                  : 'text-[#5D6475] dark:text-[#B8C5D9] hover:text-[#12141A] dark:hover:text-white'
              }`}
            >
              <QrCode className="w-4 h-4 shrink-0" />
              <span>За QR-кодом</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={loginMethod === 'phone'}
              onClick={() => handleSwitchLoginMethod('phone')}
              className={`h-10 px-3 rounded-[12px] text-[13px] font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                loginMethod === 'phone'
                  ? 'bg-[#004B9B] text-white'
                  : 'text-[#5D6475] dark:text-[#B8C5D9] hover:text-[#12141A] dark:hover:text-white'
              }`}
            >
              <Phone className="w-4 h-4 shrink-0" />
              <span>За номером</span>
            </button>
          </div>

          {/* =============================================================== */}
          {/* QR-CODE LOGIN FLOW                                              */}
          {/* =============================================================== */}
          {loginMethod === 'qr' && (
            <div className="space-y-4">
              {status.status === 'awaiting_qr' && status.qrLoginUrl ? (
                <div className="space-y-4">
                  <div className="flex flex-col items-center justify-center py-4 px-4 rounded-[20px] bg-white dark:bg-white/[0.06] border border-[#E3E8EF] dark:border-white/10 space-y-3">
                    <div className="p-3 rounded-[18px] bg-white border border-[#DCE4EE] shadow-xs">
                      {qrDataUrl ? (
                        <img
                          src={qrDataUrl}
                          alt="QR-код для входу в робочий Telegram"
                          referrerPolicy="no-referrer"
                          className="w-[216px] h-[216px] block rounded-[8px]"
                        />
                      ) : (
                        <div className="w-[216px] h-[216px] flex items-center justify-center">
                          <Loader2 className="w-7 h-7 animate-spin text-[#004B9B]" />
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[12px] text-[#5D6475] dark:text-[#B8C5D9] tabular-nums">
                      <Smartphone className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8]" />
                      <span>
                        Очікування сканування · оновлення через {qrSecondsLeft || 30} сек
                      </span>
                    </div>
                  </div>

                  <ol className="text-[12.5px] text-[#353C4A] dark:text-[#CBD5E1] space-y-1.5 list-decimal list-inside leading-relaxed">
                    <li>Відкрийте робочий Telegram на смартфоні.</li>
                    <li>
                      Перейдіть у <strong>Налаштування → Пристрої → Підключити пристрій</strong>.
                    </li>
                    <li>Наведіть камеру на QR-код вище — чати відкриються автоматично.</li>
                  </ol>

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
                      className="h-11 px-4 rounded-full border border-[#DCE4EE] dark:border-white/15 text-[13px] font-medium text-[#5D6475] dark:text-[#B8C5D9] hover:bg-black/5 dark:hover:bg-white/10 whitespace-nowrap cursor-pointer"
                    >
                      Скасувати
                    </button>
                    <button
                      type="button"
                      onClick={() => void onStartQrLogin()}
                      disabled={authSubmitting}
                      className="flex-1 h-11 rounded-full bg-[#004B9B] hover:bg-[#063B7A] disabled:opacity-55 text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      <RefreshCw className={`w-4 h-4 ${authSubmitting ? 'animate-spin' : ''}`} />
                      <span>{authSubmitting ? 'Оновлення…' : 'Оновити QR-код'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-[18px] bg-white/80 dark:bg-white/[0.04] border border-[#E3E8EF] dark:border-white/10 p-4 space-y-2 text-[13px] text-[#353C4A] dark:text-[#CBD5E1] leading-relaxed">
                    <p className="font-semibold text-[#12141A] dark:text-white">
                      Швидкий вхід без введення номера телефону
                    </p>
                    <p>
                      Згенеруйте одноразовий QR-код та відскануйте його з корпоративного Telegram у
                      розділі <strong>Пристрої → Підключити пристрій</strong>.
                    </p>
                  </div>

                  {authError && (
                    <div className="rounded-[12px] bg-[#D93829]/10 border border-[#D93829]/25 px-3.5 py-2.5 text-[12.5px] font-medium text-[#D93829] dark:text-[#FF8C82]">
                      {authError}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => void onStartQrLogin()}
                    disabled={authSubmitting}
                    className="w-full h-11 rounded-full bg-[#004B9B] hover:bg-[#063B7A] disabled:opacity-55 text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    {authSubmitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <QrCode className="w-4 h-4" />
                    )}
                    <span>{authSubmitting ? 'Генерація QR-коду…' : 'Показати QR-код для входу'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* 2-STEP PHONE LOGIN FLOW (Phone -> Code, NO 2FA)                 */}
          {/* =============================================================== */}
          {loginMethod === 'phone' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-[12px] font-semibold">
                <span
                  className={
                    phoneStepIndex === 1
                      ? 'text-[#004B9B] dark:text-[#7CD4F8]'
                      : 'text-[#3F9B5B] dark:text-[#6EE091]'
                  }
                >
                  1. Телефон
                </span>
                <span className="text-[#8A91A3]" aria-hidden="true">
                  ·
                </span>
                <span
                  className={
                    phoneStepIndex === 2
                      ? 'text-[#004B9B] dark:text-[#7CD4F8]'
                      : 'text-[#8A91A3]'
                  }
                >
                  2. Код підтвердження
                </span>
              </div>

              {status.status !== 'awaiting_code' ? (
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
                      Telegram надішле код підтвердження на корпоративний номер у застосунок або по
                      SMS.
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
                    className="w-full h-11 rounded-full bg-[#004B9B] hover:bg-[#063B7A] disabled:opacity-55 text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    {authSubmitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>{authSubmitting ? 'Надсилання коду…' : 'Отримати код у Telegram'}</span>
                  </button>
                </form>
              ) : (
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
                        onChange={(e) =>
                          setCodeInput(e.target.value.replace(/[^\d]/g, '').slice(0, 8))
                        }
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
                      className="h-11 px-4 rounded-full border border-[#DCE4EE] dark:border-white/15 text-[13px] font-medium text-[#5D6475] dark:text-[#B8C5D9] hover:bg-black/5 dark:hover:bg-white/10 whitespace-nowrap cursor-pointer"
                    >
                      Назад
                    </button>
                    <button
                      type="submit"
                      disabled={authSubmitting || codeInput.length < 4}
                      className="flex-1 h-11 rounded-full bg-[#004B9B] hover:bg-[#063B7A] disabled:opacity-55 text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      {authSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>{authSubmitting ? 'Перевірка…' : 'Підключити Telegram'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          <div className="pt-2 border-t border-[#E6EAE8] dark:border-white/10 flex items-start gap-2 text-[11.5px] text-[#6C788C] dark:text-[#94A3B8]">
            <ShieldCheck className="w-4 h-4 text-[#3F9B5B] shrink-0 mt-0.5" />
            <span>
              {isOwnerView
                ? `Ізольована сесія (${status.scopeLabel}): зашифровані дані зберігаються на сервері окремо від інших точок. Якщо сесія злетить, точка зможе перепідключити її самостійно.`
                : `Ізольована сесія (${status.scopeLabel}): якщо робочий Telegram розлогінився, увійдіть повторно за QR-кодом або робочим номером точки без очікування власника.`}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 4) Authorized Telegram Messenger built with @chatscope/chat-ui-kit-react
  //    Styled to seamlessly match Пивна Кают Компанія ERP (light & dark)
  // =========================================================================
  const accountDisplayName = status.account
    ? [status.account.firstName, status.account.lastName].filter(Boolean).join(' ').trim() ||
      status.account.username ||
      'Telegram'
    : 'Telegram';

  return (
    <div className="pinta-chatscope flex-1 min-h-0 flex flex-col overflow-hidden">
      <MainContainer responsive className="flex-1 min-h-0">
        {/* LEFT SIDEBAR: Workspace Account + Search + Filters + ConversationList */}
        <ChatSidebar
          position="left"
          scrollable={false}
          className={mobileShowChat ? 'hidden md:flex' : 'flex'}
        >
          {/* Workspace Header */}
          <div className="px-3.5 pt-3.5 pb-2.5 space-y-2.5 border-b border-[#E3E8EF] dark:border-white/10 shrink-0">
            {renderOwnerScopeSwitcher(true)}

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MobileHeaderButton onOpen={onOpenMobileMenu} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1 className="text-[16px] font-bold text-[#12141A] dark:text-white truncate">
                      {accountDisplayName}
                    </h1>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11.5px] text-[#5D6475] dark:text-[#94A3B8] tabular-nums truncate">
                    <span className="text-[#004B9B] dark:text-[#7CD4F8] font-medium truncate">
                      {status.scopeLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{dialogs.length} чатів</span>
                    {totalUnread > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#D93829] dark:text-[#FF8C82]">
                          {totalUnread} нових
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onRefreshDialogs}
                  title="Оновити чати"
                  aria-label="Оновити чати"
                  className="w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#5D6475] dark:text-[#B8C5D9] inline-flex items-center justify-center cursor-pointer transition-colors"
                >
                  <RefreshCw className={`w-4 h-4 ${dialogsLoading ? 'animate-spin' : ''}`} />
                </button>
                {status.canManageConnection && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirm({
                        title: `Відключити Telegram (${status.scopeLabel})?`,
                        message:
                          'Поточна авторизована сесія Telegram буде завершена. Для відновлення доступу до чатів знадобиться повторний вхід по QR або SMS-коду.',
                        confirmLabel: 'Відключити Telegram',
                        cancelLabel: 'Скасувати',
                        tone: 'warning',
                        irreversible: true,
                      });
                      if (ok) onLogoutTelegram();
                    }}
                    title={`Відключити Telegram (${status.scopeLabel})`}
                    aria-label={`Відключити Telegram (${status.scopeLabel})`}
                    className="w-8 h-8 rounded-full hover:bg-[#D93829]/10 text-[#5D6475] hover:text-[#D93829] dark:text-[#B8C5D9] dark:hover:text-[#FF8C82] inline-flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Chatscope Search */}
            <ChatSearch
              placeholder="Пошук чату або @username…"
              value={searchQuery}
              onChange={(v) => setSearchQuery(v)}
              onClearClick={() => setSearchQuery('')}
            />

            {/* Segmented Category Filter Tabs */}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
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
                  className={`h-7 px-2.5 rounded-[10px] text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    filter === tab.id
                      ? 'bg-[#004B9B] text-white'
                      : 'text-[#5D6475] dark:text-[#B8C5D9] hover:bg-black/5 dark:hover:bg-white/10'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Chatscope ConversationList */}
          <ConversationList loading={dialogsLoading && dialogs.length === 0}>
            {filteredDialogs.length === 0 && !dialogsLoading ? (
              <div className="py-10 px-4 text-center text-[12.5px] text-[#6C788C] dark:text-[#94A3B8]">
                {dialogs.length === 0
                  ? 'У корпоративному Telegram поки немає діалогів.'
                  : 'За вашим фільтром чатів не знайдено.'}
              </div>
            ) : (
              filteredDialogs.map((dialog) => {
                const isActive = activeDialog?.id === dialog.id;
                return (
                  <Conversation
                    key={dialog.id}
                    active={isActive}
                    name={
                      <span className="inline-flex items-center gap-1 min-w-0">
                        {dialog.pinned && <Pin className="w-3 h-3 shrink-0 opacity-70" />}
                        <span className="truncate">{dialog.title}</span>
                      </span>
                    }
                    lastSenderName={dialog.lastMessageOut ? 'Ви' : undefined}
                    info={dialog.lastMessage || 'Немає повідомлень'}
                    lastActivityTime={
                      <span className="tabular-nums">
                        {formatTelegramListTimeUk(dialog.lastMessageDateIso)}
                      </span>
                    }
                    unreadCnt={dialog.unreadCount > 0 ? dialog.unreadCount : undefined}
                    onClick={() => {
                      onSelectDialog(dialog.id);
                      setMobileShowChat(true);
                    }}
                  >
                    <Avatar
                      src={getDialogAvatarSrc(dialog)}
                      name={dialog.title}
                      status={dialog.online ? 'available' : undefined}
                      onError={() =>
                        setFailedAvatars((prev) =>
                          prev[dialog.id] ? prev : { ...prev, [dialog.id]: true }
                        )
                      }
                    />
                  </Conversation>
                );
              })
            )}
          </ConversationList>
        </ChatSidebar>

        {/* CENTER: Chatscope ChatContainer */}
        <ChatContainer className={mobileShowChat ? 'flex' : 'hidden md:flex'}>
          {activeDialog ? (
            <ConversationHeader>
              <ConversationHeader.Back
                className="md:hidden"
                onClick={() => setMobileShowChat(false)}
              />
              <Avatar
                src={getDialogAvatarSrc(activeDialog)}
                name={activeDialog.title}
                status={activeDialog.online ? 'available' : undefined}
                onError={() =>
                  setFailedAvatars((prev) =>
                    prev[activeDialog.id] ? prev : { ...prev, [activeDialog.id]: true }
                  )
                }
              />
              <ConversationHeader.Content
                userName={activeDialog.title}
                info={
                  activeDialog.online
                    ? 'в мережі'
                    : activeDialog.participantsCount
                    ? `${activeDialog.participantsCount} учасників`
                    : activeDialog.username || formatDialogKindLabelUk(activeDialog.kind)
                }
              />
              <ConversationHeader.Actions>
                <button
                  type="button"
                  onClick={() => setRightOpen((v) => !v)}
                  title={rightOpen ? 'Сховати інфо чату' : 'Показати інфо чату'}
                  aria-label={rightOpen ? 'Сховати інфо чату' : 'Показати інфо чату'}
                  className="hidden lg:inline-flex w-9 h-9 rounded-full hover:bg-black/5 dark:hover:bg-white/10 items-center justify-center text-[#5D6475] dark:text-[#B8C5D9] cursor-pointer transition-colors"
                >
                  {rightOpen ? (
                    <PanelRightClose className="w-4 h-4" />
                  ) : (
                    <PanelRightOpen className="w-4 h-4" />
                  )}
                </button>
              </ConversationHeader.Actions>
            </ConversationHeader>
          ) : (
            <ConversationHeader>
              <ConversationHeader.Content
                userName="Робочий Telegram"
                info="Оберіть чат у списку зліва"
              />
            </ConversationHeader>
          )}

          <MessageList
            loading={messagesLoading && activeMessages.length === 0}
            loadingMore={messagesLoading && activeMessages.length > 0}
            onYReachStart={() => {
              if (activeDialog && activeMessages.length >= 45 && !messagesLoading) {
                onLoadOlderMessages(activeDialog.id, activeMessages[0].id);
              }
            }}
          >
            {!activeDialog ? (
              <MessageList.Content className="h-full flex flex-col items-center justify-center text-center p-8 gap-2">
                <div className="w-12 h-12 rounded-[16px] bg-[#004B9B]/10 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center">
                  <MessageCircle className="w-6 h-6" />
                </div>
                <div className="text-[15px] font-bold text-[#12141A] dark:text-white">
                  Оберіть діалог
                </div>
                <p className="text-[13px] text-[#5D6475] dark:text-[#94A3B8] max-w-[320px]">
                  Усі чати робочого Telegram компанії доступні у списку зліва.
                </p>
              </MessageList.Content>
            ) : activeMessages.length === 0 && !messagesLoading ? (
              <MessageList.Content className="h-full flex flex-col items-center justify-center text-center p-8 gap-2">
                <div className="w-12 h-12 rounded-[16px] bg-[#004B9B]/10 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center">
                  <MessageCircle className="w-6 h-6" />
                </div>
                <div className="text-[15px] font-bold text-[#12141A] dark:text-white">
                  {activeDialog.title}
                </div>
                <p className="text-[13px] text-[#5D6475] dark:text-[#94A3B8]">
                  Повідомлень ще немає. Напишіть перше повідомлення нижче.
                </p>
              </MessageList.Content>
            ) : (
              groupedMessages.map((group) => (
                <React.Fragment key={group.label}>
                  <MessageSeparator content={group.label} />
                  {group.items.map((msg, idx) => {
                    const repliedMsg = msg.replyToMsgId
                      ? activeMessages.find((m) => m.id === msg.replyToMsgId) ?? null
                      : null;
                    const mediaUrl = msg.mediaKind
                      ? `/api/telegram/dialogs/${encodeURIComponent(
                          activeDialog.id
                        )}/messages/${msg.id}/media${scopeQuerySuffix}`
                      : null;
                    const pos = resolveMessageClusterPosition(group.items, idx);

                    return (
                      <Message
                        key={msg.id}
                        model={{
                          direction: msg.out ? 'outgoing' : 'incoming',
                          position: pos,
                          type: 'custom',
                          sentTime: formatTelegramTimeUk(msg.dateIso),
                          sender: msg.out ? 'Ви' : msg.senderName || activeDialog.title,
                        }}
                      >
                        <Message.CustomContent>
                          <div className="group space-y-1.5 min-w-[110px]">
                            {!msg.out &&
                              (activeDialog.kind === 'group' ||
                                activeDialog.kind === 'channel') &&
                              msg.senderName && (
                                <div className="text-[11.5px] font-bold text-[#004B9B] dark:text-[#7CD4F8]">
                                  {msg.senderName}
                                </div>
                              )}

                            {repliedMsg && (
                              <div className="px-2.5 py-1 rounded-[10px] bg-black/[0.05] dark:bg-white/10 text-[11.5px] opacity-85 truncate max-w-[340px]">
                                <span className="font-semibold">
                                  {repliedMsg.out
                                    ? 'Ви'
                                    : repliedMsg.senderName || activeDialog.title}
                                  :{' '}
                                </span>
                                <span>{repliedMsg.text || 'Медіа'}</span>
                              </div>
                            )}

                            {mediaUrl && msg.mediaKind === 'photo' && (
                              <a
                                href={mediaUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block rounded-[12px] overflow-hidden border border-black/10 dark:border-white/15"
                              >
                                <img
                                  src={mediaUrl}
                                  alt={msg.mediaFileName || 'Фото з Telegram'}
                                  referrerPolicy="no-referrer"
                                  loading="lazy"
                                  className="max-h-[260px] w-auto object-cover"
                                />
                              </a>
                            )}

                            {mediaUrl && msg.mediaKind !== 'photo' && (
                              <a
                                href={mediaUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-2 px-2.5 py-1.5 rounded-[10px] bg-black/[0.06] dark:bg-white/10 hover:bg-black/[0.1] transition-colors"
                              >
                                <FileText className="w-4 h-4 shrink-0" />
                                <span className="text-[12.5px] font-medium truncate flex-1">
                                  {msg.mediaFileName || 'Файл з Telegram'}
                                </span>
                                <Download className="w-3.5 h-3.5 shrink-0 opacity-75" />
                              </a>
                            )}

                            {msg.text && (
                              <div className="text-[13.5px] leading-[1.45] whitespace-pre-wrap break-words">
                                {msg.text}
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-3 pt-0.5">
                              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsg(null);
                                    setReplyTo(msg);
                                  }}
                                  title="Відповісти"
                                  aria-label="Відповісти на повідомлення"
                                  className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/15 cursor-pointer"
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
                                    }}
                                    title="Редагувати"
                                    aria-label="Редагувати повідомлення"
                                    className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/15 cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {msg.out && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const preview = (msg.text || '').trim().slice(0, 80);
                                      const ok = await confirm({
                                        title: 'Видалити повідомлення в Telegram?',
                                        message:
                                          'Повідомлення буде безповоротно видалено у вибраному діалозі Telegram.',
                                        details: preview ? [`Текст: «${preview}${msg.text && msg.text.length > 80 ? '…' : ''}»`] : undefined,
                                        confirmLabel: 'Видалити',
                                        cancelLabel: 'Скасувати',
                                        tone: 'danger',
                                        irreversible: true,
                                      });
                                      if (ok) await onDeleteMessage(activeDialog.id, msg.id);
                                    }}
                                    title="Видалити"
                                    aria-label="Видалити повідомлення"
                                    className="p-1 rounded hover:bg-[#D93829]/20 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>

                              <div className="flex items-center gap-1 text-[10.5px] opacity-70 tabular-nums ml-auto">
                                {msg.edited && <span>ред.</span>}
                                <span>{formatTelegramTimeUk(msg.dateIso)}</span>
                                {msg.out &&
                                  (msg.read ? (
                                    <CheckCheck className="w-3.5 h-3.5" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5" />
                                  ))}
                              </div>
                            </div>
                          </div>
                        </Message.CustomContent>
                      </Message>
                    );
                  })}
                </React.Fragment>
              ))
            )}
          </MessageList>

          {/* Chatscope MessageInput + native InputToolbox for reply/edit context */}
          {activeDialog && (
            <MessageInput
              placeholder={
                editingMsg
                  ? 'Змініть текст повідомлення…'
                  : `Повідомлення у ${activeDialog.title}…`
              }
              value={draft}
              disabled={sending}
              attachButton={false}
              sendDisabled={sending || !draft.trim()}
              onChange={(_innerHtml, textContent) => setDraft(textContent)}
              onSend={(_innerHtml, textContent) => {
                void handleSendText(textContent);
              }}
            />
          )}
          {activeDialog && (replyTo || editingMsg) && (
            <InputToolbox className="px-4 py-2 bg-[#F4F6F9] dark:bg-white/[0.04] border-t border-[#E3E8EF] dark:border-white/10 flex items-center justify-between gap-2 text-[12px]">
              <div className="min-w-0 truncate text-[#12141A] dark:text-white flex-1">
                <span className="font-semibold text-[#004B9B] dark:text-[#7CD4F8]">
                  {editingMsg
                    ? 'Редагування: '
                    : `Відповідь ${
                        replyTo?.out ? 'собі' : replyTo?.senderName || activeDialog.title
                      }: `}
                </span>
                <span className="text-[#5D6475] dark:text-[#B8C5D9]">
                  {(editingMsg || replyTo)?.text || 'Медіа'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReplyTo(null);
                  setEditingMsg(null);
                  setDraft('');
                }}
                aria-label="Скасувати відповідь або редагування"
                className="w-6 h-6 rounded-full hover:bg-black/10 dark:hover:bg-white/10 inline-flex items-center justify-center text-[#5D6475] dark:text-[#B8C5D9] shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </InputToolbox>
          )}
        </ChatContainer>

        {/* RIGHT SIDEBAR: Dialog Details */}
        {rightOpen && activeDialog && (
          <ChatSidebar position="right" scrollable className="hidden lg:flex">
            <div className="p-4 space-y-5">
              <div className="flex flex-col items-center text-center pt-2 space-y-2.5">
                <Avatar
                  src={getDialogAvatarSrc(activeDialog)}
                  name={activeDialog.title}
                  size="lg"
                  status={activeDialog.online ? 'available' : undefined}
                />
                <div className="min-w-0 w-full">
                  <div className="text-[15px] font-bold text-[#12141A] dark:text-white truncate">
                    {activeDialog.title}
                  </div>
                  <div className="text-[12px] text-[#5D6475] dark:text-[#94A3B8] mt-0.5">
                    {formatDialogKindLabelUk(activeDialog.kind)}
                    {activeDialog.online ? ' · у мережі' : ''}
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-[#E3E8EF] dark:border-white/10 space-y-3 text-[12.5px]">
                <div className="flex items-center gap-1.5 font-semibold text-[#12141A] dark:text-white">
                  <Info className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8]" />
                  <span>Дані діалогу</span>
                </div>

                {activeDialog.username && (
                  <div className="space-y-0.5">
                    <div className="text-[11px] text-[#8A91A3]">Username</div>
                    <div className="font-medium text-[#004B9B] dark:text-[#7CD4F8] break-all">
                      {activeDialog.username}
                    </div>
                  </div>
                )}

                {activeDialog.phone && (
                  <div className="space-y-0.5">
                    <div className="text-[11px] text-[#8A91A3]">Телефон</div>
                    <div className="font-medium text-[#12141A] dark:text-white tabular-nums">
                      {activeDialog.phone}
                    </div>
                  </div>
                )}

                {activeDialog.participantsCount !== null && (
                  <div className="space-y-0.5">
                    <div className="text-[11px] text-[#8A91A3]">Учасників</div>
                    <div className="font-medium text-[#12141A] dark:text-white tabular-nums">
                      {activeDialog.participantsCount}
                    </div>
                  </div>
                )}

                <div className="space-y-0.5">
                  <div className="text-[11px] text-[#8A91A3]">Статус</div>
                  <div className="font-medium text-[#12141A] dark:text-white">
                    {activeDialog.online ? 'У мережі' : 'Офлайн'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onRefreshDialogs}
                className="w-full h-9 rounded-full border border-[#DCE4EE] dark:border-white/15 bg-white dark:bg-white/[0.06] hover:bg-[#EAF4FE] dark:hover:bg-white/10 text-[12.5px] font-semibold text-[#12141A] dark:text-white inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${dialogsLoading ? 'animate-spin' : ''}`} />
                <span>Синхронізувати чати</span>
              </button>
            </div>
          </ChatSidebar>
        )}
      </MainContainer>
    </div>
  );
};
