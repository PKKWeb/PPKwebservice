import type {
  TelegramDialogKind,
  TelegramDialogSummary,
  TelegramMessageItem,
  TelegramServerEvent,
  TelegramStatusSnapshot,
} from '../types/telegram.ts';

export type TelegramDialogFilter = 'all' | 'user' | 'group' | 'channel' | 'unread';

export interface TelegramClientState {
  status: TelegramStatusSnapshot;
  dialogs: TelegramDialogSummary[];
  messagesByDialog: Record<string, TelegramMessageItem[]>;
}

export const INITIAL_TELEGRAM_STATE: TelegramClientState = {
  status: {
    configured: true,
    status: 'disconnected',
    account: null,
    canManageConnection: false,
    scopeId: 'office',
    scopeLabel: 'Офіс · Власник',
    canSwitchScope: false,
  },
  dialogs: [],
  messagesByDialog: {},
};

const AVATAR_PALETTE = [
  '#004B9B',
  '#1FA4DC',
  '#3F9B5B',
  '#E5A924',
  '#5B6CE2',
  '#D93829',
  '#0E7490',
  '#7C3AED',
];

export function getTelegramAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function computeTotalTelegramUnread(dialogs: TelegramDialogSummary[]): number {
  return dialogs.reduce((sum, d) => {
    if (d.archived || d.muted) return sum;
    return sum + Math.max(0, d.unreadCount);
  }, 0);
}

export function sortDialogsByActivity(dialogs: TelegramDialogSummary[]): TelegramDialogSummary[] {
  return [...dialogs].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const tA = a.lastMessageDateIso ? Date.parse(a.lastMessageDateIso) : 0;
    const tB = b.lastMessageDateIso ? Date.parse(b.lastMessageDateIso) : 0;
    return tB - tA;
  });
}

export function filterTelegramDialogs(
  dialogs: TelegramDialogSummary[],
  filter: TelegramDialogFilter,
  searchQuery: string
): TelegramDialogSummary[] {
  const q = searchQuery.trim().toLowerCase();
  return dialogs.filter((d) => {
    if (d.archived) return false;
    if (filter === 'user' && d.kind !== 'user' && d.kind !== 'bot' && d.kind !== 'saved') {
      return false;
    }
    if (filter === 'group' && d.kind !== 'group') return false;
    if (filter === 'channel' && d.kind !== 'channel') return false;
    if (filter === 'unread' && d.unreadCount <= 0) return false;

    if (!q) return true;
    return (
      d.title.toLowerCase().includes(q) ||
      d.username.toLowerCase().includes(q) ||
      d.phone.toLowerCase().includes(q) ||
      d.lastMessage.toLowerCase().includes(q)
    );
  });
}

export function mergeDialogMessages(
  existing: TelegramMessageItem[],
  incoming: TelegramMessageItem[]
): TelegramMessageItem[] {
  const byId = new Map<number, TelegramMessageItem>();
  for (const m of existing) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);
  return Array.from(byId.values()).sort((a, b) => a.id - b.id);
}

export function describeMessagePreview(message: TelegramMessageItem): string {
  if (message.text.trim()) return message.text.trim();
  switch (message.mediaKind) {
    case 'photo':
      return 'Фото';
    case 'video':
      return 'Відео';
    case 'voice':
      return 'Голосове повідомлення';
    case 'audio':
      return 'Аудіо';
    case 'sticker':
      return 'Стікер';
    case 'document':
      return message.mediaFileName ? `Файл: ${message.mediaFileName}` : 'Документ';
    default:
      return 'Повідомлення';
  }
}

export function applyTelegramServerEvent(
  state: TelegramClientState,
  event: TelegramServerEvent,
  options: { activeDialogId: string | null; isChatsScreenOpen: boolean }
): TelegramClientState {
  switch (event.type) {
    case 'tg:status': {
      const nextStatus = event.snapshot;
      if (nextStatus.status !== 'authorized') {
        return {
          status: nextStatus,
          dialogs: [],
          messagesByDialog: {},
        };
      }
      return {
        ...state,
        status: nextStatus,
      };
    }

    case 'tg:message:created': {
      const { dialogId, message } = event;
      const prevMessages = state.messagesByDialog[dialogId] ?? [];
      const alreadyExists = prevMessages.some((m) => m.id === message.id);
      const nextMessages = alreadyExists
        ? prevMessages
        : mergeDialogMessages(prevMessages, [message]);

      const viewingDialog = options.isChatsScreenOpen && options.activeDialogId === dialogId;
      const preview = describeMessagePreview(message);

      let foundDialog = false;
      const nextDialogs = state.dialogs.map((d) => {
        if (d.id !== dialogId) return d;
        foundDialog = true;
        const shouldBumpUnread = !alreadyExists && !message.out && !viewingDialog;
        return {
          ...d,
          lastMessage: preview,
          lastMessageId: message.id,
          lastMessageDateIso: message.dateIso,
          lastMessageOut: message.out,
          unreadCount: shouldBumpUnread ? d.unreadCount + 1 : d.unreadCount,
        };
      });

      return {
        ...state,
        dialogs: foundDialog ? sortDialogsByActivity(nextDialogs) : state.dialogs,
        messagesByDialog: {
          ...state.messagesByDialog,
          [dialogId]: nextMessages,
        },
      };
    }

    case 'tg:message:updated': {
      const { dialogId, message } = event;
      const prevMessages = state.messagesByDialog[dialogId];
      const nextMessages = prevMessages
        ? prevMessages.map((m) => (m.id === message.id ? message : m))
        : prevMessages;

      const preview = describeMessagePreview(message);
      const nextDialogs = state.dialogs.map((d) => {
        if (d.id !== dialogId) return d;
        if (d.lastMessageId === message.id) {
          return { ...d, lastMessage: preview };
        }
        return d;
      });

      return {
        ...state,
        dialogs: nextDialogs,
        messagesByDialog: nextMessages
          ? { ...state.messagesByDialog, [dialogId]: nextMessages }
          : state.messagesByDialog,
      };
    }

    case 'tg:message:deleted': {
      const deletedSet = new Set(event.messageIds);
      if (deletedSet.size === 0) return state;

      const nextMessagesByDialog: Record<string, TelegramMessageItem[]> = {};
      for (const [dId, list] of Object.entries(state.messagesByDialog)) {
        if (event.dialogId && dId !== event.dialogId) {
          nextMessagesByDialog[dId] = list;
          continue;
        }
        nextMessagesByDialog[dId] = list.filter((m) => !deletedSet.has(m.id));
      }

      const nextDialogs = state.dialogs.map((d) => {
        if (event.dialogId && d.id !== event.dialogId) return d;
        if (d.lastMessageId !== null && deletedSet.has(d.lastMessageId)) {
          const remaining = nextMessagesByDialog[d.id] ?? [];
          const tail = remaining[remaining.length - 1];
          return {
            ...d,
            lastMessage: tail ? describeMessagePreview(tail) : '',
            lastMessageId: tail ? tail.id : null,
            lastMessageDateIso: tail ? tail.dateIso : d.lastMessageDateIso,
          };
        }
        return d;
      });

      return {
        ...state,
        dialogs: nextDialogs,
        messagesByDialog: nextMessagesByDialog,
      };
    }

    case 'tg:dialog:read': {
      const { dialogId } = event;
      const nextDialogs = state.dialogs.map((d) =>
        d.id === dialogId ? { ...d, unreadCount: 0 } : d
      );
      const prevMsgs = state.messagesByDialog[dialogId];
      const nextMsgs = prevMsgs ? prevMsgs.map((m) => ({ ...m, read: true })) : prevMsgs;
      return {
        ...state,
        dialogs: nextDialogs,
        messagesByDialog: nextMsgs
          ? { ...state.messagesByDialog, [dialogId]: nextMsgs }
          : state.messagesByDialog,
      };
    }

    case 'tg:dialogs:refresh':
    case 'pong':
    default:
      return state;
  }
}

export function formatTelegramTimeUk(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
}

export function formatTelegramListTimeUk(iso: string | null, now = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
  }
  const diffDays = Math.floor((now.getTime() - d.getTime()) / 86_400_000);
  if (diffDays < 7 && diffDays >= 0) {
    return d.toLocaleDateString('uk-UA', { weekday: 'short' });
  }
  return d.toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit' });
}

export function formatTelegramDateGroupUk(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Сьогодні';
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return 'Сьогодні';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return 'Вчора';
  }
  return d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' });
}

export function formatDialogKindLabelUk(kind: TelegramDialogKind): string {
  switch (kind) {
    case 'saved':
      return 'Збережені';
    case 'user':
      return 'Особистий чат';
    case 'bot':
      return 'Бот';
    case 'group':
      return 'Група';
    case 'channel':
      return 'Канал';
    default:
      return 'Чат';
  }
}
