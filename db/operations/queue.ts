import type pg from 'pg';
import type { VaultOcrExtractedData } from '../../src/types/crm.ts';
import type { OcrJob } from '../../src/types/operations.ts';
import { AppSecurityError } from '../../security/errors.ts';
import { validateStrictObject } from '../../security/validation.ts';
import { schemaInstaller, transact, uuidPattern } from './pg.ts';

export const QUEUE_DDL = `
CREATE TABLE IF NOT EXISTS public.vault_ocr_jobs (
  document_id uuid PRIMARY KEY REFERENCES public.company_documents(id) ON DELETE RESTRICT,
  employee_id text NOT NULL,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','running','done','failed')),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_id uuid,
  lease_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((state = 'running') = (lease_id IS NOT NULL)),
  CHECK ((state = 'running') = (lease_until IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS vault_ocr_ready ON public.vault_ocr_jobs (available_at)
  WHERE state IN ('queued','running');
CREATE INDEX IF NOT EXISTS vault_ocr_employee ON public.vault_ocr_jobs (employee_id, updated_at DESC);
`;

export const ensureQueue = schemaInstaller(2, QUEUE_DDL);

export function parseBatch(raw: unknown) {
  return validateStrictObject<{ ids: string[] }>(raw, {
    ids: {
      type: 'custom', required: true,
      validate(value) {
        if (!Array.isArray(value) || value.length < 1 || value.length > 20 ||
            value.some((id) => typeof id !== 'string' || !uuidPattern.test(id))) {
          throw new AppSecurityError(400, 'BAD_OCR_BATCH', 'Оберіть від 1 до 20 документів.');
        }
        return [...new Set(value.map((id: string) => id.toLowerCase()))];
      },
    },
  }).ids;
}

export async function enqueue(pool: pg.Pool, employeeId: string, ids: string[]) {
  // A repeated batch cannot reset an active lease or run a completed scan twice.
  const result = await pool.query(
    `INSERT INTO public.vault_ocr_jobs AS j (document_id, employee_id)
     SELECT id, $2 FROM public.company_documents
     WHERE id = ANY($1::uuid[]) AND archived_at IS NULL AND ocr_status <> 'completed'
     ORDER BY id
     ON CONFLICT (document_id) DO UPDATE
       SET state='queued', attempts=0, available_at=now(), updated_at=now(),
           employee_id=EXCLUDED.employee_id
       WHERE j.state='failed'
     RETURNING document_id`, [ids, employeeId]
  );
  return result.rows.length;
}

export async function listJobs(pool: pg.Pool, employeeId: string): Promise<OcrJob[]> {
  return (await pool.query<OcrJob>(
    `SELECT document_id AS "documentId", state, attempts, updated_at AS "updatedAt"
       FROM public.vault_ocr_jobs WHERE employee_id=$1
      ORDER BY (state IN ('queued','running')) DESC, updated_at DESC LIMIT 100`, [employeeId]
  )).rows;
}

type Lease = { id: string; token: string; employeeId: string };

export async function claim(pool: pg.Pool, employeeId?: string): Promise<Lease | undefined> {
  // Also finish abandoned third attempts, even when all workers had stopped.
  await pool.query(
    `UPDATE public.vault_ocr_jobs SET state='failed', lease_id=NULL, lease_until=NULL, updated_at=now()
     WHERE state='running' AND lease_until <= now() AND attempts >= 3
       AND ($1::text IS NULL OR employee_id=$1)`, [employeeId ?? null]
  );
  const result = await pool.query<Lease>(
    `WITH candidate AS (
       SELECT document_id FROM public.vault_ocr_jobs
        WHERE ($1::text IS NULL OR employee_id=$1) AND attempts < 3
          AND ((state='queued' AND available_at <= now()) OR (state='running' AND lease_until <= now()))
        ORDER BY available_at, document_id LIMIT 1 FOR UPDATE SKIP LOCKED
     )
     UPDATE public.vault_ocr_jobs j SET state='running', attempts=attempts+1,
       lease_id=gen_random_uuid(), lease_until=now()+interval '5 minutes', updated_at=now()
     FROM candidate c WHERE j.document_id=c.document_id
     RETURNING j.document_id AS id, lease_id AS token, employee_id AS "employeeId"`, [employeeId ?? null]
  );
  return result.rows[0];
}

export async function releaseJob(pool: pg.Pool, lease: Lease, permanent = false) {
  await pool.query(
    `UPDATE public.vault_ocr_jobs SET
       state=CASE WHEN attempts >= 3 OR $3::boolean THEN 'failed' ELSE 'queued' END,
       available_at=now()+interval '30 seconds'*attempts,
       updated_at=now(), lease_id=NULL, lease_until=NULL
     WHERE document_id=$1 AND lease_id=$2 AND state='running' AND lease_until > now()`,
    [lease.id, lease.token, permanent]
  );
}

export async function finishJob(
  pool: pg.Pool, lease: Lease, actor: { classId: string; name: string },
  result?: { text: string; extracted: VaultOcrExtractedData }
) {
  return transact(pool, async (db) => {
    const ticket = await db.query(
      `UPDATE public.vault_ocr_jobs SET state='done', updated_at=now(), lease_id=NULL, lease_until=NULL
       WHERE document_id=$1 AND lease_id=$2 AND state='running' AND lease_until > now()
       RETURNING document_id`, [lease.id, lease.token]
    );
    if (!ticket.rows.length) return false;
    const saved = result && await db.query(
      `UPDATE public.company_documents SET ocr_status='completed', ocr_text=$2, ocr_extracted_json=$3::jsonb
        WHERE id=$1 AND archived_at IS NULL AND ocr_status <> 'completed' RETURNING id`,
      [lease.id, result.text, JSON.stringify(result.extracted)]
    );
    if (!saved?.rows.length) {
      const other = await db.query(
        `SELECT id FROM public.company_documents WHERE id=$1 AND archived_at IS NULL AND ocr_status='completed'`,
        [lease.id]
      );
      if (!other.rows.length) throw new Error('OCR source unavailable');
      return false; // Manual OCR already won the race.
    }
    await db.query(
      `INSERT INTO public.document_audit_log
         (document_id, actor_employee_id, actor_name, actor_class_id, action, details)
       VALUES ($1,$2,$3,$4,'ocr_extract','Пакетне OCR · без застосування реквізитів')`,
      [lease.id, lease.employeeId, actor.name, actor.classId]
    );
    return true;
  });
}
