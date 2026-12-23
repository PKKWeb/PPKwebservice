import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  TeamChatAttachment,
  TeamChatChannel,
  TeamChatMessage,
  TeamChatServerEvent,
} from '../types/teamChat';
import {
  applyTeamChatEvent,
  pruneExpiredTyping,
  type TeamChatClientState,
} from '../utils/teamChatState';

const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'XMLHttpRequest',
};

interface UseTeamChatOptions {
  authenticated: boolean;
  currentEmployeeId: string;
  activeChannelId: string | null;
  isChatsScreenOpen: boolean;
  onError?: (message: string) => void;
}

export function useTeamChat({
  authenticated,
  currentEmployeeId,
  activeChannelId,
  isChatsScreenOpen,
  onError,
}: UseTeamChatOptions) {
  const [state, setState] = useState<TeamChatClientState>({
    channels: [],
    onlineEmployeeIds: [],
    typingIndicators: [],
  });
  const [loading, setLoading] = useState(false);

  const activeChannelRef = useRef<string | null>(activeChannelId);
  const isChatsOpenRef = useRef<boolean>(isChatsScreenOpen);
  const employeeIdRef = useRef<string>(currentEmployeeId);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const lastTypingSentAtRef = useRef<number>(0);

  activeChannelRef.current = activeChannelId;
  isChatsOpenRef.current = isChatsScreenOpen;
  employeeIdRef.current = currentEmployeeId;

  const syncFromServer = useCallback(async () => {
    if (!authenticated) return;
    try {
      const res = await fetch('/api/team-chat/bootstrap', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        ok?: boolean;
        data?: { channels: TeamChatChannel[]; onlineEmployeeIds: string[] };
      };
      if (json.ok && json.data) {
        setState((prev) => ({
          channels: json.data!.channels,
          onlineEmployeeIds: json.data!.onlineEmployeeIds,
          typingIndicators: pruneExpiredTyping(prev.typingIndicators),
        }));
      }
    } catch {
      // Network offline or transient retry will handle re-sync
    }
  }, [authenticated]);

  // Initial load & reload when switching employee identity
  useEffect(() => {
    if (!authenticated) {
      setState({ channels: [], onlineEmployeeIds: [], typingIndicators: [] });
      return;
    }
    let cancelled = false;
    setLoading(true);
    void syncFromServer().finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [authenticated, currentEmployeeId, syncFromServer]);

  // Real-time WebSocket connection (/ws/team-chat) with auto-reconnect and serverless HTTP fallback
  useEffect(() => {
    if (!authenticated || typeof window === 'undefined') return;
    let disposed = false;
    let openedOnce = false;
    let fallbackPollTimer: number | null = null;
    const isVercelServerless = /\.vercel\.app$/i.test(window.location.hostname);

    const startFallbackPolling = () => {
      if (disposed || fallbackPollTimer !== null) return;
      fallbackPollTimer = window.setInterval(() => {
        if (!isChatsOpenRef.current) return;
        void syncFromServer();
      }, 15_000);
    };

    const connect = () => {
      if (disposed) return;
      if (isVercelServerless) {
        startFallbackPolling();
        return;
      }
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/team-chat`;

      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        startFallbackPolling();
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        openedOnce = true;
        const wasReconnect = reconnectAttemptRef.current > 0;
        reconnectAttemptRef.current = 0;
        if (wasReconnect) {
          void syncFromServer();
        }
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data)) as TeamChatServerEvent | { type: 'pong' };
          if (!parsed || parsed.type === 'pong') return;
          setState((prev) =>
            applyTeamChatEvent(prev, parsed, {
              currentEmployeeId: employeeIdRef.current,
              activeChannelId: activeChannelRef.current,
              isChatsScreenOpen: isChatsOpenRef.current,
            })
          );
          // If we received a new message in the currently open channel, immediately acknowledge read
          if (
            parsed.type === 'message:created' &&
            parsed.message.senderEmployeeId !== employeeIdRef.current &&
            isChatsOpenRef.current &&
            activeChannelRef.current === parsed.message.channelId
          ) {
            void fetch(`/api/team-chat/channels/${encodeURIComponent(parsed.message.channelId)}/read`, {
              method: 'POST',
              credentials: 'same-origin',
              headers: JSON_HEADERS,
              body: '{}',
            }).catch(() => {});
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (disposed) return;
        reconnectAttemptRef.current += 1;
        // Stop retrying if host does not support WebSocket upgrades (e.g. serverless functions)
        if (!openedOnce && reconnectAttemptRef.current >= 2) {
          startFallbackPolling();
          return;
        }
        const delayMs = Math.min(10_000, 800 * Math.pow(1.6, reconnectAttemptRef.current - 1));
        reconnectTimerRef.current = window.setTimeout(connect, delayMs);
      };
    };

    connect();

    const pruneTimer = window.setInterval(() => {
      setState((prev) => {
        const pruned = pruneExpiredTyping(prev.typingIndicators);
        if (pruned.length === prev.typingIndicators.length) return prev;
        return { ...prev, typingIndicators: pruned };
      });
    }, 1500);

    return () => {
      disposed = true;
      window.clearInterval(pruneTimer);
      if (fallbackPollTimer !== null) {
        window.clearInterval(fallbackPollTimer);
        fallbackPollTimer = null;
      }
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // Ignore close error
        }
        wsRef.current = null;
      }
    };
  }, [authenticated, currentEmployeeId, syncFromServer]);

  const markChannelRead = useCallback(async (channelId: string) => {
    if (!channelId) return;
    setState((prev) => ({
      ...prev,
      channels: prev.channels.map((ch) =>
        ch.id === channelId ? { ...ch, unreadCount: 0 } : ch
      ),
    }));
    try {
      await fetch(`/api/team-chat/channels/${encodeURIComponent(channelId)}/read`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: JSON_HEADERS,
        body: '{}',
      });
    } catch {
      // Ignore transient network error
    }
  }, []);

  const markAllRead = useCallback(async () => {
    const unreadIds = state.channels.filter((c) => c.unreadCount > 0).map((c) => c.id);
    setState((prev) => ({
      ...prev,
      channels: prev.channels.map((ch) => ({ ...ch, unreadCount: 0 })),
    }));
    await Promise.all(
      unreadIds.map((id) =>
        fetch(`/api/team-chat/channels/${encodeURIComponent(id)}/read`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: JSON_HEADERS,
          body: '{}',
        }).catch(() => {})
      )
    );
  }, [state.channels]);

  const sendMessage = useCallback(
    async (channelId: string, text: string, attachment?: TeamChatAttachment) => {
      try {
        const res = await fetch(
          `/api/team-chat/channels/${encodeURIComponent(channelId)}/messages`,
          {
            method: 'POST',
            credentials: 'same-origin',
            headers: JSON_HEADERS,
            body: JSON.stringify({
              text,
              ...(attachment ? { attachment } : {}),
            }),
          }
        );
        const json = (await res.json()) as {
          ok?: boolean;
          data?: TeamChatMessage;
          message?: string;
        };
        if (!res.ok || !json.ok || !json.data) {
          onError?.(json.message || 'Не вдалося надіслати повідомлення.');
          return false;
        }
        // Apply immediately (idempotent with the WS broadcast)
        setState((prev) =>
          applyTeamChatEvent(
            prev,
            { type: 'message:created', message: json.data! },
            {
              currentEmployeeId: employeeIdRef.current,
              activeChannelId: activeChannelRef.current,
              isChatsScreenOpen: isChatsOpenRef.current,
            }
          )
        );
        return true;
      } catch {
        onError?.('Помилка зв’язку із сервером чату.');
        return false;
      }
    },
    [onError]
  );

  const editMessage = useCallback(
    async (channelId: string, messageId: string, text: string) => {
      try {
        const res = await fetch(
          `/api/team-chat/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(
            messageId
          )}`,
          {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: JSON_HEADERS,
            body: JSON.stringify({ text }),
          }
        );
        const json = (await res.json()) as {
          ok?: boolean;
          data?: TeamChatMessage;
          message?: string;
        };
        if (!res.ok || !json.ok || !json.data) {
          onError?.(json.message || 'Не вдалося виправити повідомлення.');
          return false;
        }
        setState((prev) =>
          applyTeamChatEvent(
            prev,
            { type: 'message:updated', channelId, message: json.data! },
            {
              currentEmployeeId: employeeIdRef.current,
              activeChannelId: activeChannelRef.current,
              isChatsScreenOpen: isChatsOpenRef.current,
            }
          )
        );
        return true;
      } catch {
        onError?.('Помилка зв’язку із сервером чату.');
        return false;
      }
    },
    [onError]
  );

  const deleteMessage = useCallback(
    async (channelId: string, messageId: string) => {
      try {
        const res = await fetch(
          `/api/team-chat/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(
            messageId
          )}`,
          {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: JSON_HEADERS,
            body: '{}',
          }
        );
        if (!res.ok) {
          onError?.('Не вдалося видалити повідомлення.');
          return false;
        }
        setState((prev) =>
          applyTeamChatEvent(
            prev,
            { type: 'message:deleted', channelId, messageId },
            {
              currentEmployeeId: employeeIdRef.current,
              activeChannelId: activeChannelRef.current,
              isChatsScreenOpen: isChatsOpenRef.current,
            }
          )
        );
        return true;
      } catch {
        onError?.('Помилка зв’язку із сервером чату.');
        return false;
      }
    },
    [onError]
  );

  const createChannel = useCallback(
    async (input: { title: string; description?: string; avatarColor?: string }) => {
      try {
        const res = await fetch('/api/team-chat/channels', {
          method: 'POST',
          credentials: 'same-origin',
          headers: JSON_HEADERS,
          body: JSON.stringify(input),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          data?: TeamChatChannel;
          message?: string;
        };
        if (!res.ok || !json.ok || !json.data) {
          onError?.(json.message || 'Не вдалося створити канал.');
          return null;
        }
        setState((prev) =>
          applyTeamChatEvent(
            prev,
            { type: 'channel:created', channel: json.data! },
            {
              currentEmployeeId: employeeIdRef.current,
              activeChannelId: activeChannelRef.current,
              isChatsScreenOpen: isChatsOpenRef.current,
            }
          )
        );
        return json.data;
      } catch {
        onError?.('Помилка зв’язку із сервером чату.');
        return null;
      }
    },
    [onError]
  );

  const sendTyping = useCallback((channelId: string, isTyping: boolean) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const now = Date.now();
    if (isTyping && now - lastTypingSentAtRef.current < 1500) return;
    lastTypingSentAtRef.current = now;
    try {
      ws.send(JSON.stringify({ type: 'typing', channelId, isTyping }));
    } catch {
      // Ignore send failure
    }
  }, []);

  return {
    channels: state.channels,
    onlineEmployeeIds: state.onlineEmployeeIds,
    typingIndicators: state.typingIndicators,
    loading,
    sendMessage,
    editMessage,
    deleteMessage,
    createChannel,
    markChannelRead,
    markAllRead,
    sendTyping,
    syncFromServer,
  };
}
