import { getAuthHeaders } from '../../../security/clientAuth';

export class OperationError extends Error {
  code?: string;
}

export async function request<T>(url: string, body?: unknown): Promise<T> {
  const post = body !== undefined;
  const response = await fetch(url, {
    method: post ? 'POST' : 'GET',
    headers: getAuthHeaders(post),
    credentials: 'same-origin',
    cache: 'no-store',
    body: post ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.ok !== true) {
    const error = new OperationError(result?.message || 'Не вдалося виконати запит.');
    error.code = result?.error;
    throw error;
  }
  return result.data;
}

export function describeError(error: unknown) {
  return error instanceof OperationError ? error.message : 'Зв’язок перервано. Перевірте стан та повторіть спробу.';
}
