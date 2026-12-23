import type pg from 'pg';
import { AppSecurityError } from '../../security/errors.ts';
import { validateStrictObject } from '../../security/validation.ts';
import type { InventoryAct, InventoryInput } from '../../src/types/operations.ts';
import { schemaInstaller, transact, uuidPattern } from './pg.ts';

export const INVENTORY_DDL = `
CREATE TABLE IF NOT EXISTS public.warehouse_inventory_acts (
  request_id uuid PRIMARY KEY,
  product_id text NOT NULL CHECK (length(product_id) BETWEEN 1 AND 120),
  product_name text NOT NULL CHECK (length(product_name) BETWEEN 1 AND 240),
  unit text NOT NULL CHECK (unit IN ('л','кг','50 г','шт','уп')),
  expected numeric(12,3) NOT NULL CHECK (expected BETWEEN 0 AND 999999999.999),
  actual numeric(12,3) NOT NULL CHECK (actual BETWEEN 0 AND 999999999.999),
  delta numeric(12,3) GENERATED ALWAYS AS (actual - expected) STORED,
  revision integer NOT NULL CHECK (revision > 0),
  employee_id text NOT NULL,
  posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (product_id, revision)
);
CREATE INDEX IF NOT EXISTS warehouse_acts_posted ON public.warehouse_inventory_acts (posted_at DESC);
`;

export const ensureInventory = schemaInstaller(1, INVENTORY_DDL);

const fields = `request_id AS "requestId", product_id AS "productId", product_name AS "productName",
  unit, expected::float8, actual::float8, delta::float8, revision, employee_id AS "employeeId",
  posted_at AS "postedAt"`;

export function parseCount(raw: unknown): InventoryInput {
  const quantity = { type: 'number', required: true, min: 0, max: 999999999.999 } as const;
  const data = validateStrictObject<InventoryInput>(raw, {
    requestId: { type: 'string', required: true, maxLength: 36 },
    productId: { type: 'string', required: true, maxLength: 120 },
    productName: { type: 'string', required: true, maxLength: 240 },
    unit: { type: 'enum', required: true, values: ['л', 'кг', '50 г', 'шт', 'уп'] },
    expected: quantity,
    actual: quantity,
    revision: { type: 'number', required: true, integer: true, min: 0, max: 2147483646 },
  });
  if (!uuidPattern.test(data.requestId) ||
      [data.actual, data.expected].some((value) => Number(value.toFixed(3)) !== value)) {
    throw new AppSecurityError(400, 'INVALID_COUNT', 'Перевірте номер запиту та точність кількості (до 3 знаків).');
  }
  return data;
}

function conflict(): never {
  throw new AppSecurityError(409, 'COUNT_CONFLICT', 'Дані змінилися. Оновіть журнал і повторно звірте залишок.');
}

export async function postCount(pool: pg.Pool, employeeId: string, input: InventoryInput) {
  return transact(pool, async (db) => {
    // Serialize first counts too, when no row exists to lock yet.
    await db.query('SELECT pg_advisory_xact_lock(42421, hashtext($1))', [input.productId]);
    await db.query('SELECT pg_advisory_xact_lock(42422, hashtext($1))', [input.requestId.toLowerCase()]);
    const { rows: [last] } = await db.query<InventoryAct>(
      `SELECT ${fields} FROM public.warehouse_inventory_acts
       WHERE product_id = $1 ORDER BY revision DESC LIMIT 1`, [input.productId]
    );
    if (last?.requestId === input.requestId.toLowerCase()) {
      if (last.employeeId !== employeeId || last.revision !== input.revision + 1 ||
          last.productName !== input.productName || last.unit !== input.unit ||
          last.expected !== input.expected || last.actual !== input.actual) conflict();
      return { act: last, replay: true };
    }
    if ((last?.revision ?? 0) !== input.revision) conflict();
    const { rows: [act] } = await db.query<InventoryAct>(
      `INSERT INTO public.warehouse_inventory_acts
       (request_id, product_id, product_name, unit, expected, actual, revision, employee_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT DO NOTHING RETURNING ${fields}`,
      [input.requestId, input.productId, input.productName, input.unit,
        input.expected, input.actual, input.revision + 1, employeeId]
    );
    if (!act) conflict();
    return { act, replay: false };
  });
}

export async function countHistory(pool: pg.Pool, productId?: string): Promise<InventoryAct[]> {
  if (productId) {
    return (await pool.query<InventoryAct>(
      `SELECT ${fields} FROM public.warehouse_inventory_acts WHERE product_id = $1
       ORDER BY revision DESC LIMIT 50`, [productId]
    )).rows;
  }
  return (await pool.query<InventoryAct>(
    `SELECT DISTINCT ON (product_id) ${fields} FROM public.warehouse_inventory_acts
     ORDER BY product_id, revision DESC`
  )).rows;
}
