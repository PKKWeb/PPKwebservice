import type { EmployeeClassId } from '../types/crm.ts';

export type DocumentationStatus =
  | 'verified'
  | 'draft'
  | 'needs_verification'
  | 'planned'
  | 'deprecated';

export type ObjectTypeId =
  | 'module'
  | 'screen'
  | 'component'
  | 'endpoint'
  | 'table'
  | 'entity'
  | 'process'
  | 'integration'
  | 'role'
  | 'adr'
  | 'runbook'
  | 'glossary'
  | 'test_suite';

export type RelationTypeId =
  | 'contains'
  | 'calls'
  | 'reads'
  | 'writes'
  | 'renders'
  | 'depends_on'
  | 'governed_by'
  | 'authorized_by'
  | 'integrates_with'
  | 'documented_by'
  | 'verified_by'
  | 'replaces'
  | 'related_to';

export type VisibilityLevel = 'internal' | 'restricted';

export interface ObjectTypeDef {
  id: ObjectTypeId;
  label: string;
  labelPlural: string;
  color: string;
  description: string;
}

export interface RelationTypeDef {
  id: RelationTypeId;
  label: string;
  inverseLabel: string;
  description: string;
}

export interface KnowledgeObject {
  id: string;
  slug: string;
  title: string;
  summary: string;
  objectType: ObjectTypeId;
  module: string;
  status: DocumentationStatus;
  owner: string;
  visibility: VisibilityLevel;
  /** Optional explicit role list; if omitted, internal=all authenticated, restricted=owner/manager/accountant */
  allowedRoles?: EmployeeClassId[];
  aliases: string[];
  tags: string[];
  sourceRefs: string[];
  updatedAt: string;
  lastVerifiedAt: string;
  evidenceLevel: 'VERIFIED-IN-CODE' | 'VERIFIED-BY-TEST' | 'VERIFIED-RUNTIME' | 'INFERRED' | 'NEEDS-VERIFICATION';
  body: string;
}

export interface KnowledgeRelation {
  id: string;
  sourceId: string;
  targetId: string;
  type: RelationTypeId;
  label?: string;
}

export interface DocTreeNode {
  id: string;
  label: string;
  slug?: string;
  objectType?: ObjectTypeId;
  status?: DocumentationStatus;
  children?: DocTreeNode[];
}

export interface GraphNode {
  id: string;
  slug: string;
  title: string;
  summary: string;
  objectType: ObjectTypeId;
  module: string;
  status: DocumentationStatus;
  degree: number;
  tags: string[];
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: RelationTypeId;
  label: string;
}

export interface GraphPayload {
  nodes: GraphNode[];
  edges: GraphEdge[];
  focusId?: string;
  totalNodesAvailable: number;
  countsByType: Record<string, number>;
}

export interface SearchHit {
  id: string;
  slug: string;
  title: string;
  summary: string;
  objectType: ObjectTypeId;
  module: string;
  status: DocumentationStatus;
  tags: string[];
  score: number;
  matchedIn: string[];
  snippet: string;
}

export interface DocsViewerInfo {
  employeeId: string;
  displayName: string;
  classId: EmployeeClassId;
  classLabel: string;
}

export interface DocsBootstrapPayload {
  viewer: DocsViewerInfo;
  objectTypes: ObjectTypeDef[];
  relationTypes: RelationTypeDef[];
  tree: DocTreeNode[];
  totalObjects: number;
  recentIds: string[];
}
