export type TelegramConnectionStatus =
  | 'unconfigured'
  | 'disconnected'
  | 'awaiting_code'
  | 'authorized';

export type TelegramDialogKind = 'user' | 'group' | 'channel' | 'bot' | 'saved';

export type TelegramMediaKind =
  | 'photo'
  | 'video'
  | 'document'
  | 'voice'
  | 'audio'
  | 'sticker'
  | null;

export interface TelegramAccountInfo {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  phone: string;
}

export interface TelegramStatusSnapshot {
  configured: boolean;
  status: TelegramConnectionStatus;
  account: TelegramAccountInfo | null;
  canManageConnection: boolean;
  phoneMask?: string;
  phoneCodeViaApp?: boolean;
}

export interface TelegramDialogSummary {
  id: string;
  title: string;
  kind: TelegramDialogKind;
  username: string;
  phone: string;
  unreadCount: number;
  pinned: boolean;
  archived: boolean;
  muted: boolean;
  lastMessage: string;
  lastMessageId: number | null;
  lastMessageDateIso: string | null;
  lastMessageOut: boolean;
  participantsCount: number | null;
  online: boolean;
  verified: boolean;
  avatarColor: string;
  hasPhoto: boolean;
}

export interface TelegramMessageItem {
  id: number;
  dialogId: string;
  text: string;
  dateIso: string;
  out: boolean;
  senderId: string;
  senderName: string;
  edited: boolean;
  replyToMsgId: number | null;
  mediaKind: TelegramMediaKind;
  mediaFileName: string | null;
  mediaMimeType: string | null;
  mediaSizeBytes: number | null;
  read: boolean;
}

export type TelegramServerEvent =
  | { type: 'tg:status'; snapshot: TelegramStatusSnapshot }
  | { type: 'tg:message:created'; dialogId: string; message: TelegramMessageItem }
  | { type: 'tg:message:updated'; dialogId: string; message: TelegramMessageItem }
  | { type: 'tg:message:deleted'; dialogId: string | null; messageIds: number[] }
  | { type: 'tg:dialog:read'; dialogId: string }
  | { type: 'tg:dialogs:refresh' }
  | { type: 'pong'; ts: number };

export type TelegramClientEvent = { type: 'ping' };
