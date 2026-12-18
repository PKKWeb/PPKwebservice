import type {
  TeamChatChannel,
  TeamChatServerEvent,
  TeamChatTypingIndicator,
} from '../types/teamChat';

export interface TeamChatClientState {
  channels: TeamChatChannel[];
  onlineEmployeeIds: string[];
  typingIndicators: TeamChatTypingIndicator[];
}

export function buildDirectChannelId(empA: string, empB: string): string {
  const [first, second] = [empA.trim(), empB.trim()].sort();
  return `dm:${first}:${second}`;
}

export function computeTotalTeamUnread(channels: TeamChatChannel[]): number {
  return channels.reduce((sum, ch) => sum + Math.max(0, ch.unreadCount || 0), 0);
}

export function formatChatTimeUk(isoString: string): string {
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString('uk-UA', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatChatDateGroupUk(isoString: string, now: Date = new Date()): string {
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return 'Сьогодні';
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(dt, now)) return 'Сьогодні';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(dt, yesterday)) return 'Вчора';

  return dt.toLocaleDateString('uk-UA', {
    day: '2-digit',
    month: 'long',
  });
}

export function pruneExpiredTyping(
  list: TeamChatTypingIndicator[],
  nowMs: number = Date.now()
): TeamChatTypingIndicator[] {
  return list.filter((item) => item.expiresAt > nowMs);
}

/**
 * Pure, idempotent reducer for server-broadcasted Team Chat events.
 * Protects against reconnection races and duplicate deliveries.
 */
export function applyTeamChatEvent(
  state: TeamChatClientState,
  event: TeamChatServerEvent,
  options: {
    currentEmployeeId: string;
    activeChannelId: string | null;
    isChatsScreenOpen: boolean;
    nowMs?: number;
  }
): TeamChatClientState {
  const nowMs = options.nowMs ?? Date.now();

  switch (event.type) {
    case 'team:init':
    case 'presence:update': {
      return {
        ...state,
        onlineEmployeeIds: Array.from(new Set(event.onlineEmployeeIds)).sort(),
      };
    }

    case 'channel:created': {
      const exists = state.channels.some((c) => c.id === event.channel.id);
      if (exists) return state;
      const incoming: TeamChatChannel = {
        ...event.channel,
        unreadCount: 0,
      };
      // Insert new group channel after existing group channels, before DMs
      const firstDmIdx = state.channels.findIndex((c) => c.kind === 'direct');
      if (firstDmIdx === -1) {
        return { ...state, channels: [...state.channels, incoming] };
      }
      const next = [
        ...state.channels.slice(0, firstDmIdx),
        incoming,
        ...state.channels.slice(firstDmIdx),
      ];
      return { ...state, channels: next };
    }

    case 'message:created': {
      const { message } = event;
      const isOwn = message.senderEmployeeId === options.currentEmployeeId;
      const isViewingThisChannel =
        options.isChatsScreenOpen && options.activeChannelId === message.channelId;

      let changed = false;
      const nextChannels = state.channels.map((ch) => {
        if (ch.id !== message.channelId) return ch;
        // Idempotent guard: skip if message ID is already present
        if (ch.messages.some((m) => m.id === message.id)) {
          return ch;
        }
        changed = true;
        return {
          ...ch,
          unreadCount:
            isOwn || isViewingThisChannel ? ch.unreadCount : ch.unreadCount + 1,
          messages: [...ch.messages, message],
        };
      });

      const nextTyping = state.typingIndicators.filter(
        (t) =>
          !(t.channelId === message.channelId && t.employeeId === message.senderEmployeeId) &&
          t.expiresAt > nowMs
      );

      if (!changed && nextTyping.length === state.typingIndicators.length) {
        return state;
      }

      return {
        ...state,
        channels: changed ? nextChannels : state.channels,
        typingIndicators: nextTyping,
      };
    }

    case 'message:updated': {
      const nextChannels = state.channels.map((ch) => {
        if (ch.id !== event.channelId) return ch;
        return {
          ...ch,
          messages: ch.messages.map((m) =>
            m.id === event.message.id ? { ...m, ...event.message } : m
          ),
        };
      });
      return { ...state, channels: nextChannels };
    }

    case 'message:deleted': {
      const nextChannels = state.channels.map((ch) => {
        if (ch.id !== event.channelId) return ch;
        const filtered = ch.messages.filter((m) => m.id !== event.messageId);
        if (filtered.length === ch.messages.length) return ch;
        return { ...ch, messages: filtered };
      });
      return { ...state, channels: nextChannels };
    }

    case 'channel:read': {
      const readMs = Date.parse(event.readAtIso);
      const nextChannels = state.channels.map((ch) => {
        if (ch.id !== event.channelId) return ch;
        const nextMessages = ch.messages.map((m) => {
          if (Date.parse(m.createdAtIso) > readMs) return m;
          if (m.readBy.includes(event.employeeId)) return m;
          return { ...m, readBy: [...m.readBy, event.employeeId] };
        });
        return {
          ...ch,
          unreadCount:
            event.employeeId === options.currentEmployeeId ? 0 : ch.unreadCount,
          lastReadAtIso:
            event.employeeId === options.currentEmployeeId
              ? event.readAtIso
              : ch.lastReadAtIso,
          messages: nextMessages,
        };
      });
      return { ...state, channels: nextChannels };
    }

    case 'typing:update': {
      if (event.employeeId === options.currentEmployeeId) return state;
      const filtered = state.typingIndicators.filter(
        (t) =>
          !(t.channelId === event.channelId && t.employeeId === event.employeeId) &&
          t.expiresAt > nowMs
      );
      if (event.isTyping) {
        filtered.push({
          channelId: event.channelId,
          employeeId: event.employeeId,
          displayName: event.displayName,
          expiresAt: nowMs + 4000,
        });
      }
      return {
        ...state,
        typingIndicators: filtered,
      };
    }

    default:
      return state;
  }
}
