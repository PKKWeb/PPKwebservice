import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  TelegramDialogSummary,
  TelegramMessageItem,
  TelegramScopeId,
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

import {
  getAuthHeaders,
  getInMemoryAccessToken,
} from '../../security/clientAuth';

interface UseTelegramChatOptions {
  authenticated: boolean;
  currentEmployeeId: string;
  selectedScopeId?: TelegramScopeId;
  activeDialogId: string | null;
  isChatsScreenOpen: boolean;
  onError?: (message: string) => void;
}

function appendScopeQuery(url: string, scopeId?: TelegramScopeId): string {
  if (!scopeId) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}scope=${encodeURIComponent(scopeId)}`;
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
  selectedScopeId,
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
  const scopeRef = useRef<TelegramScopeId | undefined>(selectedScopeId);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);

  activeDialogRef.current = activeDialogId;
  isChatsOpenRef.current = isChatsScreenOpen;
  scopeRef.current = selectedScopeId;

  const fetchDialogs = useCallback(async () => {
    if (!authenticated) return;
    const reqScope = scopeRef.current;
    setDialogsLoading(true);
    try {
      const res = await fetch(appendScopeQuery('/api/telegram/dialogs?limit=100', reqScope), {
        method: 'GET',
        credentials: 'same-origin',
        headers: getAuthHeaders(false),
      });
      if (!res.ok) return;
      const json = (await res.json()) as { ok?: boolean; data?: TelegramDialogSummary[] };
      if (scopeRef.current !== reqScope) return;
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
    const reqScope = scopeRef.current;
    setStatusLoading(true);
    try {
      const res = await fetch(appendScopeQuery('/api/telegram/status', reqScope), {
        method: 'GET',
        credentials: 'same-origin',
        headers: getAuthHeaders(false),
      });
      if (!res.ok) return;
      const json = (await res.json()) as { ok?: boolean; data?: TelegramStatusSnapshot };
      if (scopeRef.current !== reqScope) return;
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
      const reqScope = scopeRef.current;
      setMessagesLoading(true);
      try {
        const query = new URLSearchParams({ limit: '50' });
        if (offsetId && offsetId > 0) query.set('offsetId', String(offsetId));
        if (reqScope) query.set('scope', reqScope);
        const res = await fetch(
          `/api/telegram/dialogs/${encodeURIComponent(dialogId)}/messages?${query.toString()}`,
          {
            method: 'GET',
            credentials: 'same-origin',
            headers: getAuthHeaders(false),
          }
        );
        if (!res.ok) return;
        const json = (await res.json()) as { ok?: boolean; data?: TelegramMessageItem[] };
        if (scopeRef.current !== reqScope) return;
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

  // Initial status & reload on login, employee switch, or owner scope switch
  useEffect(() => {
    if (!authenticated) {
      setState(INITIAL_TELEGRAM_STATE);
      setAuthError(null);
      return;
    }
    setAuthError(null);
    setState((prev) => ({
      ...prev,
      status: {
        ...prev.status,
        status: 'disconnected',
        account: null,
      },
      dialogs: [],
      messagesByDialog: {},
    }));
    void fetchStatus();
  }, [authenticated, currentEmployeeId, selectedScopeId, fetchStatus]);

  // Fetch messages when selecting an authorized dialog belonging to the active scope
  useEffect(() => {
    if (!authenticated || state.status.status !== 'authorized' || !activeDialogId) return;
    if (selectedScopeId && state.status.scopeId && state.status.scopeId !== selectedScopeId) return;
    if (!state.dialogs.some((d) => d.id === activeDialogId)) return;
    if (!state.messagesByDialog[activeDialogId]) {
      void fetchDialogMessages(activeDialogId);
    }
  }, [
    authenticated,
    state.status.status,
    state.status.scopeId,
    selectedScopeId,
    activeDialogId,
    state.dialogs,
    state.messagesByDialog,
    fetchDialogMessages,
  ]);

  // Fallback status poll while waiting for QR scan (in case WS reconnects)
  useEffect(() => {
    if (!authenticated || state.status.status !== 'awaiting_qr') return;
    const timer = window.setInterval(() => {
      void fetchStatus();
    }, 3500);
    return () => window.clearInterval(timer);
  }, [authenticated, state.status.status, fetchStatus]);

  // Real-time WebSocket connection (/ws/telegram?scope=...) with serverless HTTP fallback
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
        void fetchStatus();
        void fetchDialogs();
      }, 15_000);
    };

    const connect = () => {
      if (disposed) return;
      if (isVercelServerless) {
        startFallbackPolling();
        return;
      }
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      let wsPath = appendScopeQuery('/ws/telegram', selectedScopeId);
      const token = getInMemoryAccessToken();
      if (token) {
        wsPath += `${wsPath.includes('?') ? '&' : '?'}authToken=${encodeURIComponent(token)}`;
      }
      const ws = new WebSocket(`${protocol}//${window.location.host}${wsPath}`);
      wsRef.current = ws;

      ws.onopen = () => {
        openedOnce = true;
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
          if (parsed.type === 'tg:status' && parsed.snapshot.authError) {
            setAuthError(parsed.snapshot.authError);
          } else if (parsed.type === 'tg:status' && parsed.snapshot.status === 'authorized') {
            setAuthError(null);
          }
          setState((prev) => {
            const next = applyTelegramServerEvent(prev, parsed, {
              activeDialogId: activeDialogRef.current,
              isChatsScreenOpen: isChatsOpenRef.current,
            });
            if (
              parsed.type === 'tg:status' &&
              parsed.snapshot.status === 'authorized' &&
              prev.status.status !== 'authorized'
            ) {
              void fetchDialogs();
            }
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
        // Stop retrying if host does not support WebSocket upgrades (e.g. serverless functions)
        if (!openedOnce && reconnectAttemptRef.current >= 2) {
          startFallbackPolling();
          return;
        }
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
          // Ignore
        }
        wsRef.current = null;
      }
    };
  }, [authenticated, currentEmployeeId, selectedScopeId, fetchStatus, fetchDialogs]);

  const sendCode = useCallback(async (phoneNumber: string): Promise<boolean> => {
    setAuthSubmitting(true);
    setAuthError(null);
    const reqScope = scopeRef.current;
    try {
      const res = await fetch('/api/telegram/auth/send-code', {
        method: 'POST',
        credentials: 'same-origin',
        headers: getAuthHeaders(true),
        body: JSON.stringify({
          phoneNumber,
          ...(reqScope ? { scope: reqScope } : {}),
        }),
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
  }, []);

  const verifyCode = useCallback(
    async (code: string): Promise<boolean> => {
      setAuthSubmitting(true);
      setAuthError(null);
      const reqScope = scopeRef.current;
      try {
        const res = await fetch('/api/telegram/auth/verify-code', {
          method: 'POST',
          credentials: 'same-origin',
          headers: getAuthHeaders(true),
          body: JSON.stringify({
            code,
            ...(reqScope ? { scope: reqScope } : {}),
          }),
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

  const startQrLogin = useCallback(async (): Promise<boolean> => {
    setAuthSubmitting(true);
    setAuthError(null);
    const reqScope = scopeRef.current;
    try {
      const res = await fetch('/api/telegram/auth/qr/start', {
        method: 'POST',
        credentials: 'same-origin',
        headers: getAuthHeaders(true),
        body: JSON.stringify(reqScope ? { scope: reqScope } : {}),
      });
      if (!res.ok) {
        const msg = await parseErrorMessage(res, 'Не вдалося згенерувати QR-код для входу.');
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
  }, [fetchDialogs]);

  const cancelLogin = useCallback(async () => {
    setAuthError(null);
    const reqScope = scopeRef.current;
    try {
      const res = await fetch('/api/telegram/auth/cancel', {
        method: 'POST',
        credentials: 'same-origin',
        headers: getAuthHeaders(true),
        body: JSON.stringify(reqScope ? { scope: reqScope } : {}),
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
    const reqScope = scopeRef.current;
    try {
      const res = await fetch('/api/telegram/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: getAuthHeaders(true),
        body: JSON.stringify(reqScope ? { scope: reqScope } : {}),
      });
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean; data?: TelegramStatusSnapshot };
        setState((prev) => ({
          status: json.data ?? {
            ...prev.status,
            configured: true,
            status: 'disconnected',
            account: null,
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
      const reqScope = scopeRef.current;
      try {
        const res = await fetch(
          appendScopeQuery(`/api/telegram/dialogs/${encodeURIComponent(dialogId)}/messages`, reqScope),
          {
            method: 'POST',
            credentials: 'same-origin',
            headers: getAuthHeaders(true),
            body: JSON.stringify({
              text,
              ...(replyToMsgId ? { replyToMsgId } : {}),
              ...(reqScope ? { scope: reqScope } : {}),
            }),
          }
        );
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
      const reqScope = scopeRef.current;
      try {
        const res = await fetch(
          appendScopeQuery(
            `/api/telegram/dialogs/${encodeURIComponent(dialogId)}/messages/${messageId}`,
            reqScope
          ),
          {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: getAuthHeaders(true),
            body: JSON.stringify({
              text,
              ...(reqScope ? { scope: reqScope } : {}),
            }),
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
      const reqScope = scopeRef.current;
      try {
        const res = await fetch(
          appendScopeQuery(
            `/api/telegram/dialogs/${encodeURIComponent(dialogId)}/messages/${messageId}`,
            reqScope
          ),
          {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: getAuthHeaders(true),
            body: JSON.stringify(reqScope ? { scope: reqScope } : {}),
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

  const markDialogRead = useCallback(
    async (dialogId: string) => {
      if (!dialogId) return;
      if (state.status.status !== 'authorized') return;
      const reqScope = scopeRef.current;
      if (reqScope && state.status.scopeId && state.status.scopeId !== reqScope) return;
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
        await fetch(
          appendScopeQuery(`/api/telegram/dialogs/${encodeURIComponent(dialogId)}/read`, reqScope),
          {
            method: 'POST',
            credentials: 'same-origin',
            headers: getAuthHeaders(true),
            body: JSON.stringify(reqScope ? { scope: reqScope } : {}),
          }
        );
      } catch {
        // Ignore transient failure
      }
    },
    [state.status.status, state.status.scopeId]
  );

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
    startQrLogin,
    cancelLogin,
    logoutTelegram,
    sendMessage,
    editMessage,
    deleteMessage,
    markDialogRead,
  };
}
