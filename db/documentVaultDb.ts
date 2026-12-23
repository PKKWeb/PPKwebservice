import pg from 'pg';
import { ensureErpSchema } from './erpDb.ts';
import type {
  EmployeeClassId,
  VaultAuditAction,
  VaultAuditLogEntry,
  VaultDocCategory,
  VaultDocumentRecord,
  VaultEntityLink,
  VaultLocationId,
  VaultOcrExtractedData,
  VaultOcrStatus,
  VaultVerificationStatus,
} from '../src/types/crm.ts';

/**
 * PostgreSQL Document Vault Catalog Schema (Section 5 of COMPANY_DOCUMENT_STORAGE_ARCHITECTURE.md)
 * - public.company_documents
 * - public.document_entity_links
 * - public.document_versions
 * - public.document_audit_log
 * + GIN full-text search index & lookup indexes
 */
export const DOCUMENT_VAULT_SCHEMA_SQL = `
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.company_documents (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_category        TEXT NOT NULL,
  doc_subtype         TEXT NOT NULL,
  title               TEXT NOT NULL,
  document_number     TEXT,
  document_date       DATE NOT NULL,
  fop_rnokpp          TEXT,
  location_id         TEXT NOT NULL DEFAULT 'office',
  counterparty_name   TEXT,
  counterparty_edrpou TEXT,
  amount_uah          NUMERIC(14, 2),

  storage_bucket      TEXT NOT NULL,
  storage_key         TEXT NOT NULL UNIQUE,
  mime_type           TEXT NOT NULL,
  size_bytes          BIGINT NOT NULL CHECK (size_bytes >= 0),
  sha256_checksum     CHAR(64) NOT NULL,

  is_worm_locked      BOOLEAN NOT NULL DEFAULT FALSE,
  worm_lock_mode      TEXT NOT NULL DEFAULT 'NONE',
  retention_until     DATE NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'uploaded',
  ocr_status          TEXT NOT NULL DEFAULT 'not_required',
  ocr_text            TEXT,
  ocr_extracted_json  JSONB,
  tags                TEXT[] NOT NULL DEFAULT '{}',

  uploaded_by_emp_id  TEXT NOT NULL,
  uploaded_by_name    TEXT,
  verified_by_emp_id  TEXT,
  verified_by_name    TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  archived_at         TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.document_entity_links (
  document_id         UUID NOT NULL REFERENCES public.company_documents(id) ON DELETE RESTRICT,
  entity_type         TEXT NOT NULL,
  entity_id           TEXT NOT NULL,
  relation_role       TEXT NOT NULL DEFAULT 'primary',
  PRIMARY KEY (document_id, entity_type, entity_id)
);

CREATE TABLE IF NOT EXISTS public.document_versions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id         UUID NOT NULL REFERENCES public.company_documents(id) ON DELETE RESTRICT,
  version_number      INTEGER NOT NULL,
  storage_key         TEXT NOT NULL,
  sha256_checksum     CHAR(64) NOT NULL,
  size_bytes          BIGINT NOT NULL CHECK (size_bytes >= 0),
  created_by_emp_id   TEXT NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (document_id, version_number)
);

CREATE TABLE IF NOT EXISTS public.document_audit_log (
  id                  BIGSERIAL PRIMARY KEY,
  document_id         UUID NOT NULL REFERENCES public.company_documents(id) ON DELETE RESTRICT,
  actor_employee_id   TEXT NOT NULL,
  actor_name          TEXT,
  actor_class_id      TEXT NOT NULL,
  action              TEXT NOT NULL,
  ip_address          INET,
  details             TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_company_docs_lookup
  ON public.company_documents (doc_category, location_id, document_date DESC);

CREATE INDEX IF NOT EXISTS idx_company_docs_edrpou
  ON public.company_documents (counterparty_edrpou, document_date DESC);

CREATE INDEX IF NOT EXISTS idx_company_docs_ocr_fts
  ON public.company_documents
  USING GIN (
    to_tsvector(
      'simple',
      COALESCE(title, '') || ' ' || COALESCE(document_number, '') || ' ' || COALESCE(ocr_text, '')
    )
  );

CREATE INDEX IF NOT EXISTS idx_document_audit_doc_time
  ON public.document_audit_log (document_id, created_at DESC);
`;

let vaultSchemaEnsured = false;

export async function ensureDocumentVaultSchema(
  connectionString?: string
): Promise<pg.Pool | null> {
  const pool = await ensureErpSchema(connectionString);
  if (!pool) return null;
  if (vaultSchemaEnsured) return pool;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(DOCUMENT_VAULT_SCHEMA_SQL);
    await client.query('COMMIT');
    vaultSchemaEnsured = true;
    return pool;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.warn(
      '[documentVaultDb] Не вдалося ініціалізувати схему каталогу документів у PostgreSQL:',
      err instanceof Error ? err.message : String(err)
    );
    return null;
  } finally {
    client.release();
  }
}

export function resetDocumentVaultSchemaCacheForTest(): void {
  vaultSchemaEnsured = false;
}

interface CompanyDocumentRow {
  id: string;
  doc_category: VaultDocCategory;
  doc_subtype: string;
  title: string;
  document_number: string | null;
  document_date: Date | string;
  fop_rnokpp: string | null;
  location_id: VaultLocationId;
  counterparty_name: string | null;
  counterparty_edrpou: string | null;
  amount_uah: string | null;
  storage_bucket: string;
  storage_key: string;
  mime_type: string;
  size_bytes: string | number;
  sha256_checksum: string;
  is_worm_locked: boolean;
  worm_lock_mode: 'COMPLIANCE' | 'GOVERNANCE' | 'NONE';
  retention_until: Date | string;
  verification_status: VaultVerificationStatus;
  ocr_status: VaultOcrStatus;
  ocr_text: string | null;
  ocr_extracted_json: VaultOcrExtractedData | null;
  tags: string[];
  uploaded_by_emp_id: string;
  uploaded_by_name: string | null;
  verified_by_emp_id: string | null;
  verified_by_name: string | null;
  created_at: Date | string;
  archived_at: Date | string | null;
}

function toIsoDateOnly(val: Date | string | null | undefined): string {
  if (!val) return new Date().toISOString().slice(0, 10);
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function toIsoTimestamp(val: Date | string | null | undefined): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Date) return val.toISOString();
  return new Date(val).toISOString();
}

export async function insertVaultDocumentPg(
  doc: VaultDocumentRecord,
  connectionString?: string
): Promise<boolean> {
  const pool = await ensureDocumentVaultSchema(connectionString);
  if (!pool) return false;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO public.company_documents (
         id, doc_category, doc_subtype, title, document_number, document_date,
         fop_rnokpp, location_id, counterparty_name, counterparty_edrpou, amount_uah,
         storage_bucket, storage_key, mime_type, size_bytes, sha256_checksum,
         is_worm_locked, worm_lock_mode, retention_until, verification_status,
         ocr_status, ocr_text, ocr_extracted_json, tags,
         uploaded_by_emp_id, uploaded_by_name, verified_by_emp_id, verified_by_name, created_at
       ) VALUES (
         $1::uuid, $2, $3, $4, $5, $6::date,
         $7, $8, $9, $10, $11,
         $12, $13, $14, $15, $16,
         $17, $18, $19::date, $20,
         $21, $22, $23::jsonb, $24::text[],
         $25, $26, $27, $28, $29::timestamptz
       )
       ON CONFLICT (storage_key) DO NOTHING`,
      [
        doc.id,
        doc.docCategory,
        doc.docSubtype,
        doc.title,
        doc.documentNumber ?? null,
        doc.documentDateIso,
        doc.fopRnokpp ?? null,
        doc.locationId,
        doc.counterpartyName ?? null,
        doc.counterpartyEdrpou ?? null,
        doc.amountUah ?? null,
        doc.storageBucket,
        doc.storageKey,
        doc.mimeType,
        doc.sizeBytes,
        doc.sha256Checksum,
        doc.isWormLocked,
        doc.wormLockMode,
        doc.retentionUntilIso,
        doc.verificationStatus,
        doc.ocrStatus,
        doc.ocrText ?? null,
        doc.ocrExtracted ? JSON.stringify(doc.ocrExtracted) : null,
        doc.tags,
        doc.uploadedByEmpId,
        doc.uploadedByName ?? null,
        doc.verifiedByEmpId ?? null,
        doc.verifiedByName ?? null,
        doc.createdAtIso,
      ]
    );

    for (const link of doc.entityLinks) {
      await client.query(
        `INSERT INTO public.document_entity_links (document_id, entity_type, entity_id, relation_role)
         VALUES ($1::uuid, $2, $3, $4)
         ON CONFLICT (document_id, entity_type, entity_id) DO NOTHING`,
        [doc.id, link.entityType, link.entityId, link.relationRole]
      );
    }

    await client.query(
      `INSERT INTO public.document_versions (
         document_id, version_number, storage_key, sha256_checksum, size_bytes, created_by_emp_id, created_at
       ) VALUES ($1::uuid, 1, $2, $3, $4, $5, $6::timestamptz)
       ON CONFLICT (document_id, version_number) DO NOTHING`,
      [
        doc.id,
        doc.storageKey,
        doc.sha256Checksum,
        doc.sizeBytes,
        doc.uploadedByEmpId,
        doc.createdAtIso,
      ]
    );

    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.warn(
      '[documentVaultDb] Помилка запису документа у PostgreSQL:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  } finally {
    client.release();
  }
}

export async function listVaultDocumentsPg(
  connectionString?: string,
  ids?: string[]
): Promise<VaultDocumentRecord[] | null> {
  const pool = await ensureDocumentVaultSchema(connectionString);
  if (!pool) return null;

  const [docsRes, linksRes] = await Promise.all([
    pool.query<CompanyDocumentRow>(
      `SELECT id::text, doc_category, doc_subtype, title, document_number, document_date,
              fop_rnokpp, location_id, counterparty_name, counterparty_edrpou, amount_uah::text,
              storage_bucket, storage_key, mime_type, size_bytes::text, sha256_checksum,
              is_worm_locked, worm_lock_mode, retention_until, verification_status,
              ocr_status, ocr_text, ocr_extracted_json, tags,
              uploaded_by_emp_id, uploaded_by_name, verified_by_emp_id, verified_by_name,
              created_at, archived_at
       FROM public.company_documents
       WHERE archived_at IS NULL AND ($1::uuid[] IS NULL OR id = ANY($1::uuid[]))
       ORDER BY document_date DESC, created_at DESC
       LIMIT 1000`, [ids ?? null]
    ),
    pool.query<{
      document_id: string;
      entity_type: VaultEntityLink['entityType'];
      entity_id: string;
      relation_role: VaultEntityLink['relationRole'];
    }>(
      `SELECT document_id::text, entity_type, entity_id, relation_role
       FROM public.document_entity_links WHERE $1::uuid[] IS NULL OR document_id = ANY($1::uuid[])`, [ids ?? null]
    ),
  ]);

  const linksByDoc = new Map<string, VaultEntityLink[]>();
  for (const row of linksRes.rows) {
    const arr = linksByDoc.get(row.document_id) ?? [];
    arr.push({
      entityType: row.entity_type,
      entityId: row.entity_id,
      relationRole: row.relation_role,
    });
    linksByDoc.set(row.document_id, arr);
  }

  return docsRes.rows.map((r) => ({
    id: r.id,
    docCategory: r.doc_category,
    docSubtype: r.doc_subtype,
    title: r.title,
    documentNumber: r.document_number ?? undefined,
    documentDateIso: toIsoDateOnly(r.document_date),
    fopRnokpp: r.fop_rnokpp ?? undefined,
    locationId: r.location_id,
    counterpartyName: r.counterparty_name ?? undefined,
    counterpartyEdrpou: r.counterparty_edrpou ?? undefined,
    amountUah: r.amount_uah !== null ? Number(r.amount_uah) : undefined,
    storageBucket: r.storage_bucket,
    storageKey: r.storage_key,
    mimeType: r.mime_type,
    sizeBytes: Number(r.size_bytes),
    sha256Checksum: r.sha256_checksum.trim(),
    isWormLocked: r.is_worm_locked,
    wormLockMode: r.worm_lock_mode,
    retentionUntilIso: toIsoDateOnly(r.retention_until),
    verificationStatus: r.verification_status,
    ocrStatus: r.ocr_status,
    ocrText: r.ocr_text ?? undefined,
    ocrExtracted: r.ocr_extracted_json ?? undefined,
    tags: Array.isArray(r.tags) ? r.tags : [],
    uploadedByEmpId: r.uploaded_by_emp_id,
    uploadedByName: r.uploaded_by_name ?? undefined,
    verifiedByEmpId: r.verified_by_emp_id ?? undefined,
    verifiedByName: r.verified_by_name ?? undefined,
    entityLinks: linksByDoc.get(r.id) ?? [],
    createdAtIso: toIsoTimestamp(r.created_at),
    archivedAtIso: r.archived_at ? toIsoTimestamp(r.archived_at) : undefined,
  }));
}

export async function updateVaultDocumentVerificationPg(
  params: {
    documentId: string;
    verificationStatus: VaultVerificationStatus;
    verifiedByEmpId: string;
    verifiedByName: string;
  },
  connectionString?: string
): Promise<boolean> {
  const pool = await ensureDocumentVaultSchema(connectionString);
  if (!pool) return false;

  const res = await pool.query(
    `UPDATE public.company_documents
     SET verification_status = $2,
         verified_by_emp_id = $3,
         verified_by_name = $4
     WHERE id = $1::uuid`,
    [
      params.documentId,
      params.verificationStatus,
      params.verifiedByEmpId,
      params.verifiedByName,
    ]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function updateVaultDocumentOcrPg(
  params: {
    documentId: string;
    ocrStatus: VaultOcrStatus;
    ocrText: string;
    ocrExtracted: VaultOcrExtractedData;
    documentDateIso?: string;
    counterpartyEdrpou?: string;
    counterpartyName?: string;
    documentNumber?: string;
    amountUah?: number;
    overwriteMetadata?: boolean;
  },
  connectionString?: string
): Promise<boolean> {
  const pool = await ensureDocumentVaultSchema(connectionString);
  if (!pool) return false;

  const overwrite = Boolean(params.overwriteMetadata);
  const res = await pool.query(
    `UPDATE public.company_documents
     SET ocr_status = $2,
         ocr_text = $3,
         ocr_extracted_json = $4::jsonb,
         document_date = CASE WHEN $9 THEN COALESCE($10::date, document_date) ELSE document_date END,
         counterparty_edrpou = CASE WHEN $9 THEN COALESCE($5, counterparty_edrpou) ELSE COALESCE(counterparty_edrpou, $5) END,
         counterparty_name = CASE WHEN $9 THEN COALESCE($6, counterparty_name) ELSE COALESCE(counterparty_name, $6) END,
         document_number = CASE WHEN $9 THEN COALESCE($7, document_number) ELSE COALESCE(document_number, $7) END,
         amount_uah = CASE WHEN $9 THEN COALESCE($8, amount_uah) ELSE COALESCE(amount_uah, $8) END
     WHERE id = $1::uuid`,
    [
      params.documentId,
      params.ocrStatus,
      params.ocrText,
      JSON.stringify(params.ocrExtracted),
      params.counterpartyEdrpou ?? null,
      params.counterpartyName ?? null,
      params.documentNumber ?? null,
      params.amountUah ?? null,
      overwrite,
      params.documentDateIso ?? null,
    ]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function appendVaultAuditLogPg(
  entry: {
    documentId: string;
    actorEmployeeId: string;
    actorName?: string;
    actorClassId: EmployeeClassId;
    action: VaultAuditAction;
    ipAddress?: string;
    details?: string;
  },
  connectionString?: string
): Promise<boolean> {
  const pool = await ensureDocumentVaultSchema(connectionString);
  if (!pool) return false;

  const safeIp =
    entry.ipAddress && /^[\d.:a-fA-F]+$/.test(entry.ipAddress.trim())
      ? entry.ipAddress.trim()
      : null;

  await pool.query(
    `INSERT INTO public.document_audit_log (
       document_id, actor_employee_id, actor_name, actor_class_id, action, ip_address, details
     ) VALUES ($1::uuid, $2, $3, $4, $5, $6::inet, $7)`,
    [
      entry.documentId,
      entry.actorEmployeeId,
      entry.actorName ?? null,
      entry.actorClassId,
      entry.action,
      safeIp,
      entry.details ?? null,
    ]
  );
  return true;
}

export async function listVaultAuditLogsPg(
  documentId: string,
  connectionString?: string
): Promise<VaultAuditLogEntry[] | null> {
  const pool = await ensureDocumentVaultSchema(connectionString);
  if (!pool) return null;

  const res = await pool.query<{
    id: string;
    document_id: string;
    actor_employee_id: string;
    actor_name: string | null;
    actor_class_id: EmployeeClassId;
    action: VaultAuditAction;
    ip_address: string | null;
    details: string | null;
    created_at: Date;
  }>(
    `SELECT id::text, document_id::text, actor_employee_id, actor_name, actor_class_id,
            action, ip_address::text, details, created_at
     FROM public.document_audit_log
     WHERE document_id = $1::uuid
     ORDER BY created_at DESC
     LIMIT 100`,
    [documentId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    documentId: r.document_id,
    actorEmployeeId: r.actor_employee_id,
    actorName: r.actor_name ?? undefined,
    actorClassId: r.actor_class_id,
    action: r.action,
    ipAddress: r.ip_address ?? undefined,
    details: r.details ?? undefined,
    createdAtIso: r.created_at.toISOString(),
  }));
}
