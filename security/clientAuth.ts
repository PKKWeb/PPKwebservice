import type { AssistantMessage, EmployeeClassId, UserProfile } from '../src/types/crm';
import { sanitizePlainText, sanitizeSafeUrl, escapeHtml } from './xss';

export { sanitizePlainText, sanitizeSafeUrl, escapeHtml };

export interface ClientAuthSessionInfo {
  authenticated: boolean;
  user: UserProfile | null;
  canSwitchEmployees: boolean;
  actorClassId: EmployeeClassId | null;
  actorEmployeeId: string | null;
  passwordStatus: Record<string, boolean>;
  passwordRequired: boolean;
}

export interface ApiErrorResponse {
  ok: false;
  error: string;
  message: string;
  retryAfterSeconds?: number;
}

const DEFAULT_JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'XMLHttpRequest',
};

async function safeParseJson<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchAuthSession(): Promise<ClientAuthSessionInfo> {
  const res = await fetch('/api/auth/session', {
    method: 'GET',
    credentials: 'same-origin',
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
    },
  });

  const data = await safeParseJson<ClientAuthSessionInfo & { ok?: boolean }>(res);
  if (!res.ok || !data) {
    return {
      authenticated: false,
      user: null,
      canSwitchEmployees: false,
      actorClassId: null,
      actorEmployeeId: null,
      passwordStatus: {},
      passwordRequired: false,
    };
  }

  return {
    authenticated: Boolean(data.authenticated),
    user: data.user ?? null,
    canSwitchEmployees: Boolean(data.canSwitchEmployees),
    actorClassId: data.actorClassId ?? null,
    actorEmployeeId: data.actorEmployeeId ?? null,
    passwordStatus: data.passwordStatus ?? {},
    passwordRequired: Boolean(data.passwordRequired),
  };
}

export async function authenticateEmployee(payload: {
  mode: 'login' | 'setup';
  login: string;
  password: string;
  rememberSession: boolean;
  selectedEmployeeId?: string;
}): Promise<
  | { ok: true; session: ClientAuthSessionInfo }
  | { ok: false; message: string; errorCode?: string; retryAfterSeconds?: number }
> {
  const endpoint = payload.mode === 'setup' ? '/api/auth/setup' : '/api/auth/login';
  const body = {
    login: payload.login,
    password: payload.password,
    rememberSession: payload.rememberSession,
    ...(payload.selectedEmployeeId ? { selectedEmployeeId: payload.selectedEmployeeId } : {}),
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers: DEFAULT_JSON_HEADERS,
    body: JSON.stringify(body),
  });

  const data = await safeParseJson<ClientAuthSessionInfo & ApiErrorResponse>(res);
  if (!res.ok || !data || data.ok === false || !data.user) {
    return {
      ok: false,
      message: data?.message || 'Не вдалося виконати вхід у систему.',
      errorCode: data?.error,
      retryAfterSeconds: data?.retryAfterSeconds,
    };
  }

  return {
    ok: true,
    session: {
      authenticated: true,
      user: data.user,
      canSwitchEmployees: Boolean(data.canSwitchEmployees),
      actorClassId: data.actorClassId ?? null,
      actorEmployeeId: data.actorEmployeeId ?? null,
      passwordStatus: data.passwordStatus ?? {},
      passwordRequired: Boolean(data.passwordRequired),
    },
  };
}

export async function logoutSession(): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: DEFAULT_JSON_HEADERS,
    body: JSON.stringify({}),
  });
}

export async function switchEmployeeOnServer(employeeId: string): Promise<
  | { ok: true; session: ClientAuthSessionInfo }
  | { ok: false; message: string }
> {
  const res = await fetch('/api/auth/switch-employee', {
    method: 'POST',
    credentials: 'same-origin',
    headers: DEFAULT_JSON_HEADERS,
    body: JSON.stringify({ employeeId }),
  });

  const data = await safeParseJson<ClientAuthSessionInfo & ApiErrorResponse>(res);
  if (!res.ok || !data || data.ok === false || !data.user) {
    return {
      ok: false,
      message: data?.message || 'Не вдалося перемкнути профіль співробітника.',
    };
  }

  return {
    ok: true,
    session: {
      authenticated: true,
      user: data.user,
      canSwitchEmployees: Boolean(data.canSwitchEmployees),
      actorClassId: data.actorClassId ?? null,
      actorEmployeeId: data.actorEmployeeId ?? null,
      passwordStatus: data.passwordStatus ?? {},
      passwordRequired: Boolean(data.passwordRequired),
    },
  };
}

export async function changePasswordOnServer(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  const res = await fetch('/api/auth/change-password', {
    method: 'POST',
    credentials: 'same-origin',
    headers: DEFAULT_JSON_HEADERS,
    body: JSON.stringify({ currentPassword, newPassword }),
  });

  const data = await safeParseJson<{ ok?: boolean; message?: string }>(res);
  if (!res.ok || !data?.ok) {
    return {
      ok: false,
      message: data?.message || 'Не вдалося оновити пароль.',
    };
  }

  return {
    ok: true,
    message: data.message || 'Пароль успішно оновлено.',
  };
}

export async function sendAssistantChatRequest(payload: {
  prompt: string;
  mode: 'fast' | 'normal' | 'smart';
  conversationHistory: Array<{ role: 'user' | 'assistant'; text: string }>;
}): Promise<
  | { ok: true; data: AssistantMessage }
  | { ok: false; message: string; status: number }
> {
  const res = await fetch('/api/assistant/chat', {
    method: 'POST',
    credentials: 'same-origin',
    headers: DEFAULT_JSON_HEADERS,
    body: JSON.stringify({
      prompt: payload.prompt,
      mode: payload.mode,
      conversationHistory: payload.conversationHistory.slice(-12).map((m) => ({
        role: m.role,
        text: m.text,
      })),
    }),
  });

  const json = await safeParseJson<{ ok?: boolean; data?: AssistantMessage; message?: string }>(res);
  if (res.ok && json?.data) {
    return { ok: true, data: json.data };
  }

  return {
    ok: false,
    status: res.status,
    message: json?.message || 'ШІ тимчасово недоступний',
  };
}
