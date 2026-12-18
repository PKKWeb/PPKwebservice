export type TelegramConnectionStatus =
  | 'unconfigured'
  | 'disconnected'
  | 'awaiting_code'
  | 'awaiting_qr'
  | 'authorized';

export type TelegramScopeId = 'office' | 'center' | 'tairova' | 'privoz' | 'warehouse';

export interface TelegramScopeSummary {
  id: TelegramScopeId;
  label: string;
  shortLabel: string;
  status: TelegramConnectionStatus;
  accountName: string | null;
}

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
  scopeId?: TelegramScopeId;
  scopeLabel?: string;
  canSwitchScope?: boolean;
  availableScopes?: TelegramScopeSummary[];
  phoneMask?: string;
  phoneCodeViaApp?: boolean;
  qrLoginUrl?: string;
  qrExpiresAtIso?: string;
  authError?: string;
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
  | { type: 'tg:status'; snapshot: TelegramStatusSnapshot; scopeId?: TelegramScopeId }
  | { type: 'tg:message:created'; dialogId: string; message: TelegramMessageItem; scopeId?: TelegramScopeId }
  | { type: 'tg:message:updated'; dialogId: string; message: TelegramMessageItem; scopeId?: TelegramScopeId }
  | { type: 'tg:message:deleted'; dialogId: string | null; messageIds: number[]; scopeId?: TelegramScopeId }
  | { type: 'tg:dialog:read'; dialogId: string; scopeId?: TelegramScopeId }
  | { type: 'tg:dialogs:refresh'; scopeId?: TelegramScopeId }
  | { type: 'pong'; ts: number };

export type TelegramClientEvent = { type: 'ping' };
