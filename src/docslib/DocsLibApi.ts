import { getAuthHeaders } from '../../security/clientAuth.ts';
import type {
  DocsBootstrapPayload,
  DocumentationStatus,
  GraphPayload,
  KnowledgeObject,
  ObjectTypeId,
  RelationTypeId,
  SearchHit,
} from './types.ts';

export class DocsLibApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface RelatedDocLink {
  relationId: string;
  type: RelationTypeId;
  label: string;
  object: {
    id: string;
    slug: string;
    title: string;
    objectType: ObjectTypeId;
    status: DocumentationStatus;
  };
}

export interface DocDetailPayload {
  object: KnowledgeObject;
  outgoing: RelatedDocLink[];
  backlinks: RelatedDocLink[];
  linkTargets: Array<{
    id: string;
    slug: string;
    title: string;
    objectType: ObjectTypeId;
  }>;
}

async function docsFetch<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'same-origin',
    headers: getAuthHeaders(false),
    cache: 'no-store',
  });
  let body: Record<string, unknown> | null = null;
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const code = typeof body?.error === 'string' ? body.error : `HTTP_${res.status}`;
    const message =
      typeof body?.message === 'string'
        ? body.message
        : res.status === 401
        ? 'Потрібна авторизація в POS-системі.'
        : res.status === 403
        ? 'У вашої ролі немає доступу до цього документа.'
        : res.status === 404
        ? 'Документ не знайдено.'
        : 'Не вдалося завантажити дані документації.';
    throw new DocsLibApiError(res.status, code, message);
  }
  return body as T;
}

export function fetchDocsBootstrap(): Promise<DocsBootstrapPayload> {
  return docsFetch<DocsBootstrapPayload>('/api/docs/bootstrap');
}

export function fetchDocBySlug(slug: string): Promise<DocDetailPayload> {
  return docsFetch<DocDetailPayload>(`/api/docs/objects/by-slug/${encodeURIComponent(slug)}`);
}

export function fetchDocsGraph(params: {
  focus?: string;
  depth?: number;
  types?: string[];
  relations?: string[];
  status?: string;
  module?: string;
  includeOrphans?: boolean;
}): Promise<GraphPayload> {
  const qs = new URLSearchParams();
  if (params.focus) qs.set('focus', params.focus);
  if (params.depth && params.depth > 0) qs.set('depth', String(params.depth));
  if (params.types && params.types.length > 0) qs.set('types', params.types.join(','));
  if (params.relations && params.relations.length > 0) qs.set('relations', params.relations.join(','));
  if (params.status && params.status !== 'all') qs.set('status', params.status);
  if (params.module && params.module !== 'all') qs.set('module', params.module);
  if (params.includeOrphans === false) qs.set('orphans', 'false');
  const suffix = qs.toString();
  return docsFetch<GraphPayload>(`/api/docs/graph${suffix ? `?${suffix}` : ''}`);
}

export function searchDocs(
  q: string,
  filters?: { type?: string; status?: string; module?: string }
): Promise<{ query: string; hits: SearchHit[]; total: number }> {
  const qs = new URLSearchParams();
  if (q.trim()) qs.set('q', q.trim());
  if (filters?.type && filters.type !== 'all') qs.set('type', filters.type);
  if (filters?.status && filters.status !== 'all') qs.set('status', filters.status);
  if (filters?.module && filters.module !== 'all') qs.set('module', filters.module);
  return docsFetch(`/api/docs/search?${qs.toString()}`);
}
