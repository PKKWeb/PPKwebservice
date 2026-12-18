export type TeamChatChannelKind = 'group' | 'direct';

export interface TeamChatAttachment {
  type: 'file' | 'media';
  name: string;
  meta: string;
  caption?: string;
  mediaKind?: 'photo' | 'video';
}

export interface TeamChatMessage {
  id: string;
  channelId: string;
  senderEmployeeId: string;
  senderName: string;
  senderInitial: string;
  senderRole: string;
  text: string;
  createdAtIso: string;
  edited: boolean;
  editedAtIso?: string | null;
  attachment?: TeamChatAttachment | null;
  readBy: string[];
}

export interface TeamChatChannel {
  id: string;
  kind: TeamChatChannelKind;
  title: string;
  description: string;
  avatarColor: string;
  memberIds: string[];
  peerEmployeeId?: string;
  createdBy: string;
  createdAtIso: string;
  unreadCount: number;
  lastReadAtIso?: string | null;
  messages: TeamChatMessage[];
}

export interface TeamChatTypingIndicator {
  channelId: string;
  employeeId: string;
  displayName: string;
  expiresAt: number;
}

export type TeamChatServerEvent =
  | { type: 'team:init'; onlineEmployeeIds: string[] }
  | { type: 'presence:update'; onlineEmployeeIds: string[] }
  | { type: 'channel:created'; channel: TeamChatChannel }
  | { type: 'message:created'; message: TeamChatMessage }
  | { type: 'message:updated'; channelId: string; message: TeamChatMessage }
  | { type: 'message:deleted'; channelId: string; messageId: string }
  | {
      type: 'typing:update';
      channelId: string;
      employeeId: string;
      displayName: string;
      isTyping: boolean;
    }
  | {
      type: 'channel:read';
      channelId: string;
      employeeId: string;
      readAtIso: string;
    };

export type TeamChatClientEvent =
  | { type: 'typing'; channelId: string; isTyping: boolean }
  | { type: 'ping' };
