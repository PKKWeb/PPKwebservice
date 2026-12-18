import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  TelegramDialogSummary,
  TelegramMessageItem,
  TelegramServerEvent,
  TelegramStatusSnapshot,
} from '../types/telegram';
import {
  applyTelegramServerEvent,
  INITIAL_TELEGRAM_STATE,
  mergeDialogMessages,
  sortDialogsByActivity,
  type TelegramClientState,
} from '../utils/telegramChatState';

const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'XMLHttpRequest',
};

interface UseTelegramChatOptions {
  authenticated: boolean;
  currentEmployeeId: string;
  activeDialogId: string | null;
  isChatsScreenOpen: boolean;
  onError?: (message: string) => void;
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const json = (await res.json()) as { message?: string; error?: string };
    return json.message || json.error || fallback;
  } catch {
    return fallback;
  }
}

export function useTelegramChat({
  authenticated,
  currentEmployeeId,
  activeDialogId,
  isChatsScreenOpen,
  onError,
}: UseTelegramChatOptions) {
  const [state, setState] = useState<TelegramClientState>(INITIAL_TELEGRAM_STATE);
  const [statusLoading, setStatusLoading] = useState(false);
  const [dialogsLoading, setDialogsLoading] = useState(false);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const activeDialogRef = useRef<string | null>(activeDialogId);
  const isChatsOpenRef = useRef<boolean>(isChatsScreenOpen);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);

  activeDialogRef.current = activeDialogId;
  isChatsOpenRef.current = isChatsScreenOpen;

  const fetchDialogs = useCallback(async () => {
    if (!authenticated) return;
    setDialogsLoading(true);
    try {
      const res = await fetch('/api/telegram/dialogs?limit=100', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!res.ok) return;
      const json = (await res.json()) as { ok?: boolean; data?: TelegramDialogSummary[] };
      if (json.ok && Array.isArray(json.data)) {
        setState((prev) => ({
          ...prev,
          dialogs: sortDialogsByActivity(json.data!),
        }));
      }
    } catch {
      // Transient error handled on next sync
    } finally {
      setDialogsLoading(false);
    }
  }, [authenticated]);

  const fetchStatus = useCallback(async () => {
    if (!authenticated) return;
    setStatusLoading(true);
    try {
      const res = await fetch('/api/telegram/status', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!res.ok) return;
      const json = (await res.json()) as { ok?: boolean; data?: TelegramStatusSnapshot };
      if (json.ok && json.data) {
        setState((prev) => ({
          ...prev,
          status: json.data!,
          ...(json.data!.status !== 'authorized' ? { dialogs: [], messagesByDialog: {} } : {}),
        }));
        if (json.data.status === 'authorized') {
          void fetchDialogs();
        }
      }
    } catch {
      // Network retry handles recovery
    } finally {
      setStatusLoading(false);
    }
  }, [authenticated, fetchDialogs]);

  const fetchDialogMessages = useCallback(
    async (dialogId: string, offsetId?: number) => {
      if (!authenticated || !dialogId) return;
      setMessagesLoading(true);
      try {
        const query = new URLSearchParams({ limit: '50' });
        if (offsetId && offsetId > 0) query.set('offsetId', String(offsetId));
        const res = await fetch(
          `/api/telegram/dialogs/${encodeURIComponent(dialogId)}/messages?${query.toString()}`,
          {
            method: 'GET',
            credentials: 'same-origin',
            headers: { 'X-Requested-With': 'XMLHttpRequest' },
          }
        );
        if (!res.ok) return;
        const json = (await res.json()) as { ok?: boolean; data?: TelegramMessageItem[] };
        if (json.ok && Array.isArray(json.data)) {
          setState((prev) => ({
            ...prev,
            messagesByDialog: {
              ...prev.messagesByDialog,
              [dialogId]: offsetId
                ? mergeDialogMessages(prev.messagesByDialog[dialogId] ?? [], json.data!)
                : json.data!,
            },
          }));
        }
      } catch {
        // Ignore transient network errors
      } finally {
        setMessagesLoading(false);
      }
    },
    [authenticated]
  );

  // Initial status & auto-restore on login or employee switch
  useEffect(() => {
    if (!authenticated) {
      setState(INITIAL_TELEGRAM_STATE);
      setAuthError(null);
      return;
    }
    setAuthError(null);
    void fetchStatus();
  }, [authenticated, currentEmployeeId, fetchStatus]);

  // Fetch messages when selecting an authorized dialog
  useEffect(() => {
    if (!authenticated || state.status.status !== 'authorized' || !activeDialogId) return;
    if (!state.messagesByDialog[activeDialogId]) {
      void fetchDialogMessages(activeDialogId);
    }
  }, [authenticated, state.status.status, activeDialogId, state.messagesByDialog, fetchDialogMessages]);

  // Real-time WebSocket connection (/ws/telegram)
  useEffect(() => {
    if (!authenticated || typeof window === 'undefined') return;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/telegram`);
      wsRef.current = ws;

      ws.onopen = () => {
        const wasReconnect = reconnectAttemptRef.current > 0;
        reconnectAttemptRef.current = 0;
        if (wasReconnect) {
          void fetchStatus();
        }
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data)) as TelegramServerEvent;
          if (!parsed || typeof parsed.type !== 'string') return;
          if (parsed.type === 'tg:dialogs:refresh') {
            void fetchDialogs();
            return;
          }
          setState((prev) => {
            const next = applyTelegramServerEvent(prev, parsed, {
              activeDialogId: activeDialogRef.current,
              isChatsScreenOpen: isChatsOpenRef.current,
            });
            // If workspace Telegram just became authorized (e.g. owner connected while staff is viewing), load dialogs
            if (
              parsed.type === 'tg:status' &&
              parsed.snapshot.status === 'authorized' &&
              prev.status.status !== 'authorized'
            ) {
              void fetchDialogs();
            }
            // If an incoming message belongs to a new dialog not yet in our list, refresh dialogs
            if (
              parsed.type === 'tg:message:created' &&
              !prev.dialogs.some((d) => d.id === parsed.dialogId)
            ) {
              void fetchDialogs();
            }
            return next;
          });
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        if (disposed) return;
        const attempt = reconnectAttemptRef.current;
        reconnectAttemptRef.current = Math.min(attempt + 1, 6);
        const delayMs = Math.min(1000 * 2 ** attempt, 15_000);
        reconnectTimerRef.current = window.setTimeout(connect, delayMs);
      };

      ws.onerror = () => {
        // Triggered before close
      };
    };

    connect();

    const pingInterval = window.setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ type: 'ping' }));
        } catch {
          // Ignore
        }
      }
    }, 25_000);

    return () => {
      disposed = true;
      window.clearInterval(pingInterval);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // Ignore
        }
        wsRef.current = null;
      }
    };
  }, [authenticated, currentEmployeeId, fetchStatus, fetchDialogs]);

  const sendCode = useCallback(
    async (phoneNumber: string): Promise<boolean> => {
      setAuthSubmitting(true);
      setAuthError(null);
      try {
        const res = await fetch('/api/telegram/auth/send-code', {
          method: 'POST',
          credentials: 'same-origin',
          headers: JSON_HEADERS,
          body: JSON.stringify({ phoneNumber }),
        });
        if (!res.ok) {
          const msg = await parseErrorMessage(res, 'Не вдалося надіслати код у Telegram.');
          setAuthError(msg);
          return false;
        }
        const json = (await res.json()) as { ok?: boolean; data?: TelegramStatusSnapshot };
        if (json.ok && json.data) {
          setState((prev) => ({ ...prev, status: json.data! }));
          return true;
        }
        return false;
      } catch {
        setAuthError('Помилка зв’язку із сервером.');
        return false;
      } finally {
        setAuthSubmitting(false);
      }
    },
    []
  );

  const verifyCode = useCallback(
    async (code: string): Promise<boolean> => {
      setAuthSubmitting(true);
      setAuthError(null);
      try {
        const res = await fetch('/api/telegram/auth/verify-code', {
          method: 'POST',
          credentials: 'same-origin',
          headers: JSON_HEADERS,
          body: JSON.stringify({ code }),
        });
        if (!res.ok) {
          const msg = await parseErrorMessage(res, 'Невірний код підтвердження.');
          setAuthError(msg);
          return false;
        }
        const json = (await res.json()) as { ok?: boolean; data?: TelegramStatusSnapshot };
        if (json.ok && json.data) {
          setState((prev) => ({ ...prev, status: json.data! }));
          if (json.data.status === 'authorized') {
            void fetchDialogs();
          }
          return true;
        }
        return false;
      } catch {
        setAuthError('Помилка зв’язку із сервером.');
        return false;
      } finally {
        setAuthSubmitting(false);
      }
    },
    [fetchDialogs]
  );

  const cancelLogin = useCallback(async () => {
    setAuthError(null);
    try {
      const res = await fetch('/api/telegram/auth/cancel', {
        method: 'POST',
        credentials: 'same-origin',
        headers: JSON_HEADERS,
        body: '{}',
      });
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean; data?: TelegramStatusSnapshot };
        if (json.ok && json.data) {
          setState((prev) => ({ ...prev, status: json.data! }));
        }
      }
    } catch {
      // Ignore
    }
  }, []);

  const logoutTelegram = useCallback(async () => {
    setAuthError(null);
    try {
      const res = await fetch('/api/telegram/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: JSON_HEADERS,
        body: '{}',
      });
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean; data?: TelegramStatusSnapshot };
        setState((prev) => ({
          status: json.data ?? {
            configured: true,
            status: 'disconnected',
            account: null,
            canManageConnection: prev.status.canManageConnection,
          },
          dialogs: [],
          messagesByDialog: {},
        }));
      }
    } catch {
      onError?.('Не вдалося вийти з Telegram.');
    }
  }, [onError]);

  const sendMessage = useCallback(
    async (dialogId: string, text: string, replyToMsgId?: number): Promise<boolean> => {
      try {
        const res = await fetch(`/api/telegram/dialogs/${encodeURIComponent(dialogId)}/messages`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: JSON_HEADERS,
          body: JSON.stringify({
            text,
            ...(replyToMsgId ? { replyToMsgId } : {}),
          }),
        });
        if (!res.ok) {
          const msg = await parseErrorMessage(res, 'Не вдалося надіслати повідомлення у Telegram.');
          onError?.(msg);
          return false;
        }
        const json = (await res.json()) as { ok?: boolean; data?: TelegramMessageItem };
        if (json.ok && json.data) {
          setState((prev) =>
            applyTelegramServerEvent(
              prev,
              { type: 'tg:message:created', dialogId, message: json.data! },
              {
                activeDialogId: activeDialogRef.current,
                isChatsScreenOpen: isChatsOpenRef.current,
              }
            )
          );
          return true;
        }
        return false;
      } catch {
        onError?.('Помилка зв’язку із сервером Telegram.');
        return false;
      }
    },
    [onError]
  );

  const editMessage = useCallback(
    async (dialogId: string, messageId: number, text: string): Promise<boolean> => {
      try {
        const res = await fetch(
          `/api/telegram/dialogs/${encodeURIComponent(dialogId)}/messages/${messageId}`,
          {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: JSON_HEADERS,
            body: JSON.stringify({ text }),
          }
        );
        if (!res.ok) {
          const msg = await parseErrorMessage(res, 'Не вдалося змінити повідомлення.');
          onError?.(msg);
          return false;
        }
        const json = (await res.json()) as { ok?: boolean; data?: TelegramMessageItem };
        if (json.ok && json.data) {
          setState((prev) =>
            applyTelegramServerEvent(
              prev,
              { type: 'tg:message:updated', dialogId, message: json.data! },
              {
                activeDialogId: activeDialogRef.current,
                isChatsScreenOpen: isChatsOpenRef.current,
              }
            )
          );
          return true;
        }
        return false;
      } catch {
        onError?.('Помилка зв’язку із сервером Telegram.');
        return false;
      }
    },
    [onError]
  );

  const deleteMessage = useCallback(
    async (dialogId: string, messageId: number): Promise<boolean> => {
      try {
        const res = await fetch(
          `/api/telegram/dialogs/${encodeURIComponent(dialogId)}/messages/${messageId}`,
          {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: JSON_HEADERS,
            body: '{}',
          }
        );
        if (!res.ok) {
          const msg = await parseErrorMessage(res, 'Не вдалося видалити повідомлення.');
          onError?.(msg);
          return false;
        }
        setState((prev) =>
          applyTelegramServerEvent(
            prev,
            { type: 'tg:message:deleted', dialogId, messageIds: [messageId] },
            {
              activeDialogId: activeDialogRef.current,
              isChatsScreenOpen: isChatsOpenRef.current,
            }
          )
        );
        return true;
      } catch {
        onError?.('Помилка зв’язку із сервером Telegram.');
        return false;
      }
    },
    [onError]
  );

  const markDialogRead = useCallback(async (dialogId: string) => {
    if (!dialogId) return;
    setState((prev) =>
      applyTelegramServerEvent(
        prev,
        { type: 'tg:dialog:read', dialogId },
        {
          activeDialogId: activeDialogRef.current,
          isChatsScreenOpen: isChatsOpenRef.current,
        }
      )
    );
    try {
      await fetch(`/api/telegram/dialogs/${encodeURIComponent(dialogId)}/read`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: JSON_HEADERS,
        body: '{}',
      });
    } catch {
      // Ignore transient failure
    }
  }, []);

  return {
    status: state.status,
    dialogs: state.dialogs,
    messagesByDialog: state.messagesByDialog,
    statusLoading,
    dialogsLoading,
    messagesLoading,
    authSubmitting,
    authError,
    clearAuthError: () => setAuthError(null),
    fetchStatus,
    fetchDialogs,
    fetchDialogMessages,
    sendCode,
    verifyCode,
    cancelLogin,
    logoutTelegram,
    sendMessage,
    editMessage,
    deleteMessage,
    markDialogRead,
  };
}
