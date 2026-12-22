import express, { type Request, type Response, type NextFunction } from 'express';
import {
  AppSecurityError,
  requireAuthSession,
  type AuthenticatedRequest,
  type EmployeeAuthService,
} from '../security/index.ts';
import {
  DOC_TREE_TEMPLATE,
  KNOWLEDGE_OBJECTS,
  KNOWLEDGE_RELATIONS,
  OBJECT_TYPE_DEFS,
  RELATION_TYPE_DEFS,
} from '../src/docslib/data/registry.ts';
import type {
  DocsBootstrapPayload,
  DocTreeNode,
  GraphEdge,
  GraphNode,
  GraphPayload,
  KnowledgeObject,
  KnowledgeRelation,
  ObjectTypeId,
  RelationTypeId,
  SearchHit,
} from '../src/docslib/types.ts';
import type { EmployeeClassId } from '../src/types/crm.ts';

const DEFAULT_RESTRICTED_ROLES: EmployeeClassId[] = ['owner', 'manager', 'accountant'];

export function applyDocsLibPrivateHeaders(res: Response): void {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
}

export function canAccessKnowledgeObject(
  obj: KnowledgeObject,
  classId: EmployeeClassId
): boolean {
  if (obj.visibility === 'internal') {
    if (obj.allowedRoles && obj.allowedRoles.length > 0) {
      return obj.allowedRoles.includes(classId);
    }
    return true;
  }
  const roles = obj.allowedRoles && obj.allowedRoles.length > 0
    ? obj.allowedRoles
    : DEFAULT_RESTRICTED_ROLES;
  return roles.includes(classId);
}

function getAccessibleObjects(classId: EmployeeClassId): KnowledgeObject[] {
  return KNOWLEDGE_OBJECTS.filter((obj) => canAccessKnowledgeObject(obj, classId));
}

function getAccessibleRelations(accessibleIds: Set<string>): KnowledgeRelation[] {
  return KNOWLEDGE_RELATIONS.filter(
    (rel) => accessibleIds.has(rel.sourceId) && accessibleIds.has(rel.targetId)
  );
}

function buildFilteredTree(
  nodes: DocTreeNode[],
  byId: Map<string, KnowledgeObject>
): DocTreeNode[] {
  const result: DocTreeNode[] = [];
  for (const node of nodes) {
    if (node.children && node.children.length > 0) {
      const children = buildFilteredTree(node.children, byId);
      if (children.length > 0) {
        result.push({
          ...node,
          children,
        });
      }
      continue;
    }
    const obj = byId.get(node.id);
    if (!obj) continue;
    result.push({
      ...node,
      label: node.label || obj.title,
      slug: obj.slug,
      objectType: obj.objectType,
      status: obj.status,
    });
  }
  return result;
}

function stripMarkdownForSnippet(raw: string): string {
  return raw
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractHeadings(body: string): string[] {
  const headings: string[] = [];
  for (const line of body.split('\n')) {
    const m = line.match(/^#{1,4}\s+(.+)$/);
    if (m) headings.push(m[1].trim());
  }
  return headings;
}

function buildSnippet(obj: KnowledgeObject, queryLower: string): string {
  const cleanBody = stripMarkdownForSnippet(obj.body);
  const haystack = `${obj.summary} ${cleanBody}`.trim();
  const idx = haystack.toLowerCase().indexOf(queryLower);
  if (idx === -1) {
    return haystack.slice(0, 160) + (haystack.length > 160 ? '…' : '');
  }
  const start = Math.max(0, idx - 50);
  const end = Math.min(haystack.length, idx + queryLower.length + 110);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < haystack.length ? '…' : '';
  return `${prefix}${haystack.slice(start, end)}${suffix}`;
}

function parseCsvList(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const RELATION_LABEL_MAP = new Map(RELATION_TYPE_DEFS.map((d) => [d.id, d.label]));

export function computeDocsGraph(params: {
  classId: EmployeeClassId;
  focus?: string;
  depth?: number;
  types?: string[];
  relations?: string[];
  status?: string;
  module?: string;
  includeOrphans?: boolean;
}): GraphPayload {
  const accessible = getAccessibleObjects(params.classId);
  const accessibleById = new Map(accessible.map((o) => [o.id, o]));
  const accessibleIds = new Set(accessibleById.keys());
  const allAccessibleRels = getAccessibleRelations(accessibleIds);

  // Filter relations by type if specified
  const relTypeFilter =
    params.relations && params.relations.length > 0 ? new Set(params.relations) : null;
  let candidateRels = relTypeFilter
    ? allAccessibleRels.filter((r) => relTypeFilter.has(r.type))
    : allAccessibleRels;

  // Filter nodes by type/status/module
  const typeFilter = params.types && params.types.length > 0 ? new Set(params.types) : null;
  let allowedNodeIds = new Set<string>();
  for (const obj of accessible) {
    if (typeFilter && !typeFilter.has(obj.objectType)) continue;
    if (params.status && params.status !== 'all' && obj.status !== params.status) continue;
    if (params.module && params.module !== 'all' && obj.module !== params.module) continue;
    allowedNodeIds.add(obj.id);
  }

  // Apply focus + BFS depth if provided
  let resolvedFocusId: string | undefined;
  if (params.focus) {
    const focusObj =
      accessibleById.get(params.focus) ??
      accessible.find((o) => o.slug === params.focus);
    if (focusObj) {
      resolvedFocusId = focusObj.id;
      const maxDepth =
        typeof params.depth === 'number' && Number.isFinite(params.depth) && params.depth > 0
          ? Math.min(4, Math.floor(params.depth))
          : 2;

      const adj = new Map<string, Set<string>>();
      for (const rel of candidateRels) {
        if (!adj.has(rel.sourceId)) adj.set(rel.sourceId, new Set());
        if (!adj.has(rel.targetId)) adj.set(rel.targetId, new Set());
        adj.get(rel.sourceId)!.add(rel.targetId);
        adj.get(rel.targetId)!.add(rel.sourceId);
      }

      const visited = new Map<string, number>([[focusObj.id, 0]]);
      const queue: string[] = [focusObj.id];
      while (queue.length > 0) {
        const current = queue.shift()!;
        const d = visited.get(current)!;
        if (d >= maxDepth) continue;
        const neighbors = adj.get(current);
        if (!neighbors) continue;
        for (const nextId of neighbors) {
          if (!visited.has(nextId) && accessibleIds.has(nextId)) {
            visited.set(nextId, d + 1);
            queue.push(nextId);
          }
        }
      }

      // Always keep the focus node visible even if filters exclude its type
      allowedNodeIds = new Set(
        Array.from(visited.keys()).filter((id) => id === focusObj.id || allowedNodeIds.has(id))
      );
    }
  }

  candidateRels = candidateRels.filter(
    (r) => allowedNodeIds.has(r.sourceId) && allowedNodeIds.has(r.targetId)
  );

  const degreeMap = new Map<string, number>();
  for (const rel of candidateRels) {
    degreeMap.set(rel.sourceId, (degreeMap.get(rel.sourceId) ?? 0) + 1);
    degreeMap.set(rel.targetId, (degreeMap.get(rel.targetId) ?? 0) + 1);
  }

  if (params.includeOrphans === false) {
    allowedNodeIds = new Set(
      Array.from(allowedNodeIds).filter(
        (id) => id === resolvedFocusId || (degreeMap.get(id) ?? 0) > 0
      )
    );
    candidateRels = candidateRels.filter(
      (r) => allowedNodeIds.has(r.sourceId) && allowedNodeIds.has(r.targetId)
    );
  }

  const countsByType: Record<string, number> = {};
  for (const obj of accessible) {
    countsByType[obj.objectType] = (countsByType[obj.objectType] ?? 0) + 1;
  }

  const nodes: GraphNode[] = Array.from(allowedNodeIds)
    .map((id) => accessibleById.get(id)!)
    .filter(Boolean)
    .map((obj) => ({
      id: obj.id,
      slug: obj.slug,
      title: obj.title,
      summary: obj.summary,
      objectType: obj.objectType,
      module: obj.module,
      status: obj.status,
      degree: degreeMap.get(obj.id) ?? 0,
      tags: obj.tags,
    }));

  const edges: GraphEdge[] = candidateRels.map((r) => ({
    id: r.id,
    source: r.sourceId,
    target: r.targetId,
    type: r.type,
    label: r.label ?? RELATION_LABEL_MAP.get(r.type) ?? r.type,
  }));

  return {
    nodes,
    edges,
    focusId: resolvedFocusId,
    totalNodesAvailable: accessible.length,
    countsByType,
  };
}

export function searchDocsObjects(
  classId: EmployeeClassId,
  rawQuery: string,
  filters?: { type?: string; status?: string; module?: string }
): SearchHit[] {
  const query = rawQuery.trim().toLowerCase();
  const accessible = getAccessibleObjects(classId).filter((obj) => {
    if (filters?.type && filters.type !== 'all' && obj.objectType !== filters.type) return false;
    if (filters?.status && filters.status !== 'all' && obj.status !== filters.status) return false;
    if (filters?.module && filters.module !== 'all' && obj.module !== filters.module) return false;
    return true;
  });

  if (!query) {
    return accessible.slice(0, 20).map((obj) => ({
      id: obj.id,
      slug: obj.slug,
      title: obj.title,
      summary: obj.summary,
      objectType: obj.objectType,
      module: obj.module,
      status: obj.status,
      tags: obj.tags,
      score: 1,
      matchedIn: ['огляд'],
      snippet: obj.summary,
    }));
  }

  const tokens = query.split(/\s+/).filter(Boolean);
  const hits: SearchHit[] = [];

  for (const obj of accessible) {
    const titleL = obj.title.toLowerCase();
    const slugL = obj.slug.toLowerCase();
    const summaryL = obj.summary.toLowerCase();
    const aliasesL = obj.aliases.map((a) => a.toLowerCase());
    const tagsL = obj.tags.map((t) => t.toLowerCase());
    const headingsL = extractHeadings(obj.body).map((h) => h.toLowerCase());
    const refsL = obj.sourceRefs.map((r) => r.toLowerCase());
    const bodyL = stripMarkdownForSnippet(obj.body).toLowerCase();

    let score = 0;
    const matchedIn = new Set<string>();

    for (const token of tokens) {
      let tokenMatched = false;
      if (titleL.includes(token)) {
        score += titleL.startsWith(token) ? 140 : 100;
        matchedIn.add('назва');
        tokenMatched = true;
      }
      if (slugL.includes(token)) {
        score += 70;
        matchedIn.add('slug');
        tokenMatched = true;
      }
      if (aliasesL.some((a) => a.includes(token))) {
        score += 80;
        matchedIn.add('аліаси');
        tokenMatched = true;
      }
      if (headingsL.some((h) => h.includes(token))) {
        score += 55;
        matchedIn.add('заголовки');
        tokenMatched = true;
      }
      if (tagsL.some((t) => t.includes(token))) {
        score += 40;
        matchedIn.add('теги');
        tokenMatched = true;
      }
      if (refsL.some((r) => r.includes(token))) {
        score += 35;
        matchedIn.add('джерела');
        tokenMatched = true;
      }
      if (summaryL.includes(token)) {
        score += 30;
        matchedIn.add('опис');
        tokenMatched = true;
      }
      if (bodyL.includes(token)) {
        score += 18;
        matchedIn.add('текст');
        tokenMatched = true;
      }
      if (!tokenMatched) {
        score = 0;
        break;
      }
    }

    if (score > 0) {
      hits.push({
        id: obj.id,
        slug: obj.slug,
        title: obj.title,
        summary: obj.summary,
        objectType: obj.objectType,
        module: obj.module,
        status: obj.status,
        tags: obj.tags,
        score,
        matchedIn: Array.from(matchedIn),
        snippet: buildSnippet(obj, tokens[0]),
      });
    }
  }

  return hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'uk'));
}

export function createDocsLibRouter(authService: EmployeeAuthService): express.Router {
  const router = express.Router();

  // Fail-closed private headers & authentication for every /api/docs/* route
  router.use('/api/docs', (_req: Request, res: Response, next: NextFunction) => {
    applyDocsLibPrivateHeaders(res);
    next();
  });
  router.use('/api/docs', requireAuthSession);

  const getViewer = (req: AuthenticatedRequest) => {
    const session = req.authSession;
    if (!session) {
      throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація в POS-системі.');
    }
    const employee = authService.getEmployeeById(session.employeeId);
    const classDef = authService.getClassDefinition(session.classId);
    return {
      session,
      viewer: {
        employeeId: session.employeeId,
        displayName: employee?.displayName ?? session.displayName,
        classId: session.classId,
        classLabel: classDef.shortName,
      },
    };
  };

  router.get('/api/docs/bootstrap', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { session, viewer } = getViewer(req);
      const accessible = getAccessibleObjects(session.classId);
      const byId = new Map(accessible.map((o) => [o.id, o]));
      const payload: DocsBootstrapPayload = {
        viewer,
        objectTypes: OBJECT_TYPE_DEFS,
        relationTypes: RELATION_TYPE_DEFS,
        tree: buildFilteredTree(DOC_TREE_TEMPLATE, byId),
        totalObjects: accessible.length,
        recentIds: ['overview', 'pos-quick-products', 'discount-system', 'auth-security'].filter((id) =>
          byId.has(id)
        ),
      };
      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/docs/object-types', (_req: AuthenticatedRequest, res: Response) => {
    res.json({ objectTypes: OBJECT_TYPE_DEFS });
  });

  router.get('/api/docs/relation-types', (_req: AuthenticatedRequest, res: Response) => {
    res.json({ relationTypes: RELATION_TYPE_DEFS });
  });

  router.get('/api/docs/objects', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { session } = getViewer(req);
      const typeFilter = typeof req.query.type === 'string' ? req.query.type : undefined;
      const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
      const moduleFilter = typeof req.query.module === 'string' ? req.query.module : undefined;
      const tagFilter = typeof req.query.tag === 'string' ? req.query.tag.toLowerCase() : undefined;

      const items = getAccessibleObjects(session.classId)
        .filter((obj) => {
          if (typeFilter && typeFilter !== 'all' && obj.objectType !== (typeFilter as ObjectTypeId)) {
            return false;
          }
          if (statusFilter && statusFilter !== 'all' && obj.status !== statusFilter) {
            return false;
          }
          if (moduleFilter && moduleFilter !== 'all' && obj.module !== moduleFilter) {
            return false;
          }
          if (tagFilter && !obj.tags.some((t) => t.toLowerCase() === tagFilter)) {
            return false;
          }
          return true;
        })
        .map(({ body: _omitBody, ...meta }) => meta);

      res.json({ objects: items, total: items.length });
    } catch (err) {
      next(err);
    }
  });

  // Must be registered BEFORE /api/docs/objects/:id
  router.get(
    '/api/docs/objects/by-slug/:slug',
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const { session } = getViewer(req);
        const slug = String(req.params.slug || '').trim().toLowerCase();
        const found = KNOWLEDGE_OBJECTS.find(
          (o) => o.slug.toLowerCase() === slug || o.id.toLowerCase() === slug
        );
        if (!found) {
          throw new AppSecurityError(404, 'DOC_NOT_FOUND', 'Документ не знайдено.');
        }
        if (!canAccessKnowledgeObject(found, session.classId)) {
          throw new AppSecurityError(
            403,
            'DOC_FORBIDDEN',
            'У вашої ролі немає доступу до цього розділу документації.'
          );
        }

        const accessible = getAccessibleObjects(session.classId);
        const accessibleById = new Map(accessible.map((o) => [o.id, o]));
        const accessibleIds = new Set(accessibleById.keys());
        const rels = getAccessibleRelations(accessibleIds);

        const outgoing = rels
          .filter((r) => r.sourceId === found.id)
          .map((r) => {
            const target = accessibleById.get(r.targetId)!;
            return {
              relationId: r.id,
              type: r.type,
              label: r.label ?? RELATION_LABEL_MAP.get(r.type) ?? r.type,
              object: {
                id: target.id,
                slug: target.slug,
                title: target.title,
                objectType: target.objectType,
                status: target.status,
              },
            };
          });

        const backlinks = rels
          .filter((r) => r.targetId === found.id)
          .map((r) => {
            const source = accessibleById.get(r.sourceId)!;
            return {
              relationId: r.id,
              type: r.type,
              label: r.label ?? RELATION_LABEL_MAP.get(r.type) ?? r.type,
              object: {
                id: source.id,
                slug: source.slug,
                title: source.title,
                objectType: source.objectType,
                status: source.status,
              },
            };
          });

        const validWikiTargets = accessible.map((o) => ({
          id: o.id,
          slug: o.slug,
          title: o.title,
          objectType: o.objectType,
        }));

        res.json({
          object: found,
          outgoing,
          backlinks,
          linkTargets: validWikiTargets,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/api/docs/objects/:id',
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const { session } = getViewer(req);
        const id = String(req.params.id || '').trim();
        const found = KNOWLEDGE_OBJECTS.find((o) => o.id === id);
        if (!found) {
          throw new AppSecurityError(404, 'DOC_NOT_FOUND', 'Документ не знайдено.');
        }
        if (!canAccessKnowledgeObject(found, session.classId)) {
          throw new AppSecurityError(
            403,
            'DOC_FORBIDDEN',
            'У вашої ролі немає доступу до цього розділу документації.'
          );
        }
        res.json({ object: found });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/api/docs/objects/:id/relations',
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const { session } = getViewer(req);
        const id = String(req.params.id || '').trim();
        const found = KNOWLEDGE_OBJECTS.find((o) => o.id === id || o.slug === id);
        if (!found) {
          throw new AppSecurityError(404, 'DOC_NOT_FOUND', 'Документ не знайдено.');
        }
        if (!canAccessKnowledgeObject(found, session.classId)) {
          throw new AppSecurityError(403, 'DOC_FORBIDDEN', 'Доступ заборонено.');
        }
        const accessibleById = new Map(
          getAccessibleObjects(session.classId).map((o) => [o.id, o])
        );
        const relations = getAccessibleRelations(new Set(accessibleById.keys()))
          .filter((r) => r.sourceId === found.id)
          .map((r) => ({
            ...r,
            type: r.type as RelationTypeId,
            label: r.label ?? RELATION_LABEL_MAP.get(r.type) ?? r.type,
            target: {
              id: r.targetId,
              slug: accessibleById.get(r.targetId)!.slug,
              title: accessibleById.get(r.targetId)!.title,
              objectType: accessibleById.get(r.targetId)!.objectType,
            },
          }));
        res.json({ relations });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/api/docs/objects/:id/backlinks',
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const { session } = getViewer(req);
        const id = String(req.params.id || '').trim();
        const found = KNOWLEDGE_OBJECTS.find((o) => o.id === id || o.slug === id);
        if (!found) {
          throw new AppSecurityError(404, 'DOC_NOT_FOUND', 'Документ не знайдено.');
        }
        if (!canAccessKnowledgeObject(found, session.classId)) {
          throw new AppSecurityError(403, 'DOC_FORBIDDEN', 'Доступ заборонено.');
        }
        const accessibleById = new Map(
          getAccessibleObjects(session.classId).map((o) => [o.id, o])
        );
        const backlinks = getAccessibleRelations(new Set(accessibleById.keys()))
          .filter((r) => r.targetId === found.id)
          .map((r) => ({
            ...r,
            type: r.type as RelationTypeId,
            label: r.label ?? RELATION_LABEL_MAP.get(r.type) ?? r.type,
            source: {
              id: r.sourceId,
              slug: accessibleById.get(r.sourceId)!.slug,
              title: accessibleById.get(r.sourceId)!.title,
              objectType: accessibleById.get(r.sourceId)!.objectType,
            },
          }));
        res.json({ backlinks });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/api/docs/graph', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { session } = getViewer(req);
      const focus = typeof req.query.focus === 'string' ? req.query.focus.trim() : undefined;
      const depthRaw = typeof req.query.depth === 'string' ? Number(req.query.depth) : undefined;
      const types = parseCsvList(req.query.types);
      const relations = parseCsvList(req.query.relations);
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const moduleFilter = typeof req.query.module === 'string' ? req.query.module : undefined;
      const orphansParam = typeof req.query.orphans === 'string' ? req.query.orphans : 'true';
      const includeOrphans = orphansParam !== 'false' && orphansParam !== '0';

      const payload = computeDocsGraph({
        classId: session.classId,
        focus,
        depth: depthRaw,
        types,
        relations,
        status,
        module: moduleFilter,
        includeOrphans,
      });
      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/docs/search', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { session } = getViewer(req);
      const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 200) : '';
      const type = typeof req.query.type === 'string' ? req.query.type : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const moduleFilter = typeof req.query.module === 'string' ? req.query.module : undefined;
      const hits = searchDocsObjects(session.classId, q, { type, status, module: moduleFilter });
      res.json({ query: q, hits, total: hits.length });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
