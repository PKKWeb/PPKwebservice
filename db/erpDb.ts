import pg from 'pg';
import {
  CATALOG_SCHEMA_SQL,
  loadCatalogRowsFromCsv,
  resolveDatabaseUrl,
  resolvePgSslConfig,
} from './uploadCatalog.ts';
import type {
  DiscountCardRecord,
  DiscountIdentificationMode,
  DiscountOutletConfig,
  DiscountSystemState,
  OutletDiscountRule,
  ProductCategory,
} from '../src/types/crm.ts';
import { cloneSeedDiscountState } from '../src/data/discountSeedData.ts';

const { Pool } = pg;

export interface OutletMasterSeed {
  outletId: string;
  name: string;
  kind: 'retail' | 'warehouse' | 'office' | 'simulation';
  city: string;
}

export interface EmployeeMasterSeed {
  employeeId: string;
  fullName: string;
  classId: string;
  outletId: string;
}

export const ERP_OUTLET_SEEDS: OutletMasterSeed[] = [
  { outletId: 'outlet-center', name: 'Точка «Центр»', kind: 'retail', city: 'Одеса' },
  { outletId: 'outlet-tairova', name: 'Точка «Таїрова»', kind: 'retail', city: 'Одеса' },
  { outletId: 'outlet-privoz', name: 'Точка «Привоз»', kind: 'retail', city: 'Одеса' },
  { outletId: 'warehouse-main', name: 'Головний склад', kind: 'warehouse', city: 'Одеса' },
  { outletId: 'office-all', name: 'Офіс · Усі точки', kind: 'office', city: 'Одеса' },
  { outletId: 'sim-cyberdeck', name: 'Симулятор /simsales', kind: 'simulation', city: 'Одеса' },
];

export const ERP_EMPLOYEE_SEEDS: EmployeeMasterSeed[] = [
  { employeeId: 'emp-1', fullName: 'Даніїл Коваленко', classId: 'owner', outletId: 'office-all' },
  { employeeId: 'emp-2', fullName: 'Олексій Мельник', classId: 'manager', outletId: 'office-all' },
  { employeeId: 'emp-3', fullName: 'Максим Бойко', classId: 'warehouse_keeper', outletId: 'warehouse-main' },
  { employeeId: 'emp-4', fullName: 'Ірина Савченко', classId: 'cashier', outletId: 'outlet-center' },
  { employeeId: 'emp-6', fullName: 'Тетяна Мороз', classId: 'cashier', outletId: 'outlet-tairova' },
  { employeeId: 'emp-7', fullName: 'Вадим Бондаренко', classId: 'cashier', outletId: 'outlet-privoz' },
  { employeeId: 'emp-5', fullName: 'Наталія Кравчук', classId: 'accountant', outletId: 'office-all' },
  { employeeId: 'sim-cashier-kestrel', fullName: 'Касир Кестрел (ШІ-Агент)', classId: 'sim_cashier', outletId: 'sim-cyberdeck' },
  { employeeId: 'erp-system', fullName: 'Система ERP', classId: 'system', outletId: 'office-all' },
];

const CRM_TO_CATALOG_CODE_MAP: Record<string, string> = {
  'prod-1': 'PN-0001',
  'prod-2': 'PN-0003',
  'prod-3': 'PN-0008',
  'prod-4': 'PN-0005',
  'prod-5': 'PN-0011',
  'prod-6': 'PN-0012',
  'prod-7': 'PN-0013',
  'prod-8': 'PN-0421',
  'prod-9': 'PN-0422',
  'prod-10': 'PN-0423',
  'prod-11': 'PN-0424',
  'prod-12': 'PN-0425',
};

export function resolveOutletId(outletNameOrId?: string | null): string {
  const val = (outletNameOrId ?? '').trim();
  if (!val) return 'outlet-center';
  const exact = ERP_OUTLET_SEEDS.find((o) => o.outletId === val || o.name === val);
  if (exact) return exact.outletId;
  const lower = val.toLowerCase();
  if (lower.includes('таїров')) return 'outlet-tairova';
  if (lower.includes('привоз')) return 'outlet-privoz';
  if (lower.includes('центр')) return 'outlet-center';
  if (lower.includes('склад')) return 'warehouse-main';
  if (lower.includes('sim') || lower.includes('кібер') || lower.includes('ніч')) return 'sim-cyberdeck';
  return 'outlet-center';
}

export function resolveOutletName(outletId: string): string {
  return ERP_OUTLET_SEEDS.find((o) => o.outletId === outletId)?.name ?? 'Точка «Центр»';
}

export function resolveEmployeeId(employeeId?: string | null): string {
  const clean = (employeeId ?? '').trim();
  if (ERP_EMPLOYEE_SEEDS.some((e) => e.employeeId === clean)) {
    return clean;
  }
  return 'emp-1';
}

export function mapCrmProductToCatalogCode(productIdOrCode?: string | null): string | null {
  const raw = (productIdOrCode ?? '').trim();
  if (!raw) return null;
  if (/^PN-\d{4}$/i.test(raw)) return raw.toUpperCase();
  return CRM_TO_CATALOG_CODE_MAP[raw] ?? null;
}

export const ERP_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS public.erp_outlets (
  outlet_id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('retail', 'warehouse', 'office', 'simulation')),
  city TEXT NOT NULL DEFAULT 'Одеса',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_employees (
  employee_id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  class_id TEXT NOT NULL,
  outlet_id TEXT NOT NULL REFERENCES public.erp_outlets(outlet_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_shifts (
  shift_id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES public.erp_employees(employee_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  outlet_id TEXT NOT NULL REFERENCES public.erp_outlets(outlet_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  source TEXT NOT NULL CHECK (source IN ('pos', 'simsales', 'erp')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.erp_receipts (
  receipt_id TEXT PRIMARY KEY,
  receipt_number TEXT NOT NULL UNIQUE,
  shift_id TEXT NOT NULL REFERENCES public.erp_shifts(shift_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  outlet_id TEXT NOT NULL REFERENCES public.erp_outlets(outlet_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  employee_id TEXT NOT NULL REFERENCES public.erp_employees(employee_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  source TEXT NOT NULL CHECK (source IN ('pos', 'simsales')),
  payment_method TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'APPROVED',
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  exported_to_1c BOOLEAN NOT NULL DEFAULT FALSE,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_receipt_items (
  item_id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL REFERENCES public.erp_receipts(receipt_id) ON DELETE CASCADE,
  product_code TEXT REFERENCES public.catalog_products(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  crm_product_id TEXT,
  product_name TEXT NOT NULL,
  unit TEXT NOT NULL,
  unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
  quantity NUMERIC(12, 3) NOT NULL CHECK (quantity > 0),
  line_total NUMERIC(12, 2) NOT NULL CHECK (line_total >= 0)
);

CREATE TABLE IF NOT EXISTS public.erp_transactions (
  transaction_id TEXT PRIMARY KEY,
  receipt_id TEXT REFERENCES public.erp_receipts(receipt_id) ON DELETE SET NULL,
  shift_id TEXT NOT NULL REFERENCES public.erp_shifts(shift_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  outlet_id TEXT NOT NULL REFERENCES public.erp_outlets(outlet_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  employee_id TEXT NOT NULL REFERENCES public.erp_employees(employee_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  invoice_id TEXT,
  auth_code TEXT,
  terminal_status TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('INFLOW', 'OUTFLOW', 'DECLINED')),
  payment_method TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL,
  document_ref TEXT NOT NULL,
  counterparty TEXT NOT NULL,
  exported_to_1c BOOLEAN NOT NULL DEFAULT FALSE,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_activity_logs (
  log_id TEXT PRIMARY KEY,
  receipt_id TEXT REFERENCES public.erp_receipts(receipt_id) ON DELETE SET NULL,
  transaction_id TEXT REFERENCES public.erp_transactions(transaction_id) ON DELETE SET NULL,
  shift_id TEXT REFERENCES public.erp_shifts(shift_id) ON DELETE SET NULL,
  outlet_id TEXT REFERENCES public.erp_outlets(outlet_id) ON DELETE SET NULL,
  employee_id TEXT REFERENCES public.erp_employees(employee_id) ON DELETE SET NULL,
  actor_type TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_erp_receipts_recorded_at ON public.erp_receipts (recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_erp_receipts_outlet ON public.erp_receipts (outlet_id);
CREATE INDEX IF NOT EXISTS idx_erp_receipt_items_receipt ON public.erp_receipt_items (receipt_id);
CREATE INDEX IF NOT EXISTS idx_erp_transactions_occurred_at ON public.erp_transactions (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_erp_transactions_receipt ON public.erp_transactions (receipt_id);
CREATE INDEX IF NOT EXISTS idx_erp_logs_created_at ON public.erp_activity_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS public.discount_outlets (
  outlet_id TEXT PRIMARY KEY,
  outlet_name TEXT NOT NULL UNIQUE,
  address TEXT NOT NULL DEFAULT '',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.discount_rules (
  rule_id TEXT PRIMARY KEY,
  outlet_id TEXT NOT NULL REFERENCES public.discount_outlets(outlet_id) ON UPDATE CASCADE ON DELETE CASCADE,
  outlet_name TEXT NOT NULL,
  title TEXT NOT NULL,
  discount_percent INTEGER NOT NULL CHECK (discount_percent >= 1 AND discount_percent <= 99),
  categories_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  identification_modes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  min_receipt_amount_uah NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (min_receipt_amount_uah >= 0),
  valid_from_iso TEXT,
  valid_to_iso TEXT,
  conditions_text TEXT NOT NULL DEFAULT '',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.discount_cards (
  card_id TEXT PRIMARY KEY,
  client_id TEXT,
  holder_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  card_number TEXT NOT NULL UNIQUE,
  barcode TEXT NOT NULL UNIQUE,
  tier_label TEXT NOT NULL DEFAULT 'Постійний гість',
  preferred_outlet TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  issued_at_iso TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_discount_rules_outlet ON public.discount_rules (outlet_id);
CREATE INDEX IF NOT EXISTS idx_discount_cards_barcode ON public.discount_cards (barcode);
`;

let sharedPool: pg.Pool | null = null;
let sharedPoolUrl: string | null = null;
let schemaEnsured = false;
let lastConnectFailureAt: number | null = null;

export function getErpPool(connectionString?: string): pg.Pool | null {
  const dbUrl = connectionString ?? resolveDatabaseUrl();
  if (!dbUrl) return null;

  if (sharedPool && sharedPoolUrl === dbUrl) {
    return sharedPool;
  }

  if (sharedPool) {
    void sharedPool.end().catch(() => {});
  }

  sharedPool = new Pool({
    connectionString: dbUrl,
    ssl: resolvePgSslConfig(dbUrl),
    connectionTimeoutMillis: 4_000,
    idleTimeoutMillis: 30_000,
    max: 6,
  });
  sharedPoolUrl = dbUrl;
  schemaEnsured = false;
  lastConnectFailureAt = null;
  return sharedPool;
}

export async function closeErpPool(): Promise<void> {
  if (sharedPool) {
    await sharedPool.end().catch(() => {});
    sharedPool = null;
    sharedPoolUrl = null;
    schemaEnsured = false;
    lastConnectFailureAt = null;
  }
}

async function seedCatalogIfEmpty(client: pg.PoolClient): Promise<void> {
  const countRes = await client.query<{ cnt: string }>(
    'SELECT COUNT(*)::text AS cnt FROM public.catalog_products'
  );
  if (Number(countRes.rows[0]?.cnt ?? 0) > 0) return;

  const rows = loadCatalogRowsFromCsv();
  const batchSize = 200;
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const batch = rows.slice(offset, offset + batchSize);
    const placeholders: string[] = [];
    const params: Array<string | number | null> = [];
    batch.forEach((row, idx) => {
      const base = idx * 10;
      placeholders.push(
        `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10})`
      );
      params.push(
        row.code,
        row.barcode,
        row.name,
        row.category,
        row.unit,
        row.price,
        row.pricePer50g,
        row.packWeightGrams,
        row.originalUnit,
        row.originalPrice
      );
    });
    await client.query(
      `INSERT INTO public.catalog_products (
         code, barcode, name, category, unit, price, price_per_50g, pack_weight_grams, original_unit, original_price
       ) VALUES ${placeholders.join(', ')}
       ON CONFLICT (code) DO NOTHING`,
      params
    );
  }
}

export async function ensureErpSchema(connectionString?: string): Promise<pg.Pool | null> {
  const pool = getErpPool(connectionString);
  if (!pool) return null;
  if (schemaEnsured) return pool;
  if (!connectionString && lastConnectFailureAt && Date.now() - lastConnectFailureAt < 20_000) {
    return null;
  }

  let client: pg.PoolClient | null = null;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query(CATALOG_SCHEMA_SQL);
    await seedCatalogIfEmpty(client);
    await client.query(ERP_SCHEMA_SQL);

    for (const o of ERP_OUTLET_SEEDS) {
      await client.query(
        `INSERT INTO public.erp_outlets (outlet_id, name, kind, city)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (outlet_id) DO UPDATE SET name = EXCLUDED.name, kind = EXCLUDED.kind`,
        [o.outletId, o.name, o.kind, o.city]
      );
    }

    for (const emp of ERP_EMPLOYEE_SEEDS) {
      await client.query(
        `INSERT INTO public.erp_employees (employee_id, full_name, class_id, outlet_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (employee_id) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           class_id = EXCLUDED.class_id,
           outlet_id = EXCLUDED.outlet_id`,
        [emp.employeeId, emp.fullName, emp.classId, emp.outletId]
      );
    }

    await client.query(
      `INSERT INTO public.erp_shifts (shift_id, employee_id, outlet_id, source, status)
       VALUES
         ('shift-pos-default', 'emp-1', 'outlet-center', 'pos', 'OPEN'),
         ('shift-simsales-default', 'sim-cashier-kestrel', 'sim-cyberdeck', 'simsales', 'OPEN'),
         ('shift-erp-default', 'erp-system', 'office-all', 'erp', 'OPEN')
       ON CONFLICT (shift_id) DO NOTHING`
    );

    const discOutletCount = await client.query<{ cnt: string }>(
      'SELECT COUNT(*)::text AS cnt FROM public.discount_outlets'
    );
    if (Number(discOutletCount.rows[0]?.cnt ?? 0) === 0) {
      const seeds = cloneSeedDiscountState();
      for (const o of seeds.outlets) {
        await client.query(
          `INSERT INTO public.discount_outlets (outlet_id, outlet_name, address, enabled, created_by, created_at)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (outlet_id) DO NOTHING`,
          [o.id, o.outletName, o.address ?? '', o.enabled, o.createdBy, o.createdAtIso]
        );
      }
      for (const r of seeds.rules) {
        await client.query(
          `INSERT INTO public.discount_rules (
             rule_id, outlet_id, outlet_name, title, discount_percent, categories_json,
             identification_modes_json, min_receipt_amount_uah, valid_from_iso, valid_to_iso,
             conditions_text, enabled, created_by, updated_at
           ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11, $12, $13, $14)
           ON CONFLICT (rule_id) DO NOTHING`,
          [
            r.id,
            r.outletId,
            r.outletName,
            r.title,
            r.discountPercent,
            JSON.stringify(r.categories),
            JSON.stringify(r.identificationModes),
            r.minReceiptAmountUah,
            r.validFromIso ?? null,
            r.validToIso ?? null,
            r.conditionsText ?? '',
            r.enabled,
            r.createdBy,
            r.updatedAtIso,
          ]
        );
      }
      for (const c of seeds.cards) {
        await client.query(
          `INSERT INTO public.discount_cards (
             card_id, client_id, holder_name, phone, card_number, barcode,
             tier_label, preferred_outlet, active, issued_at_iso
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (card_id) DO NOTHING`,
          [
            c.id,
            c.clientId ?? null,
            c.holderName,
            c.phone,
            c.cardNumber,
            c.barcode,
            c.tierLabel,
            c.preferredOutlet ?? null,
            c.active,
            c.issuedAtIso,
          ]
        );
      }
    }

    await client.query('COMMIT');
    schemaEnsured = true;
    lastConnectFailureAt = null;
    return pool;
  } catch (err) {
    if (client) {
      await client.query('ROLLBACK').catch(() => {});
    }
    lastConnectFailureAt = Date.now();
    console.warn(
      '[erpDb] PostgreSQL недоступний у цьому середовищі, перехід на локальний стан:',
      err instanceof Error ? err.message : String(err)
    );
    return null;
  } finally {
    client?.release();
  }
}

export interface RecordSaleItemInput {
  productIdOrCode: string;
  name: string;
  unit: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface RecordSaleInput {
  receiptId: string;
  receiptNumber: string;
  shiftId?: string;
  outlet: string;
  employeeId?: string;
  source: 'pos' | 'simsales';
  paymentMethod: 'Готівка' | 'Картка' | 'Комбінована';
  totalAmount: number;
  invoiceId?: string | null;
  authCode?: string | null;
  counterparty?: string;
  exportedTo1C?: boolean;
  items: RecordSaleItemInput[];
  logSummary?: string;
  logPayload?: Record<string, unknown>;
}

export interface RecordedSaleResult {
  receiptId: string;
  receiptNumber: string;
  transactionId: string;
  shiftId: string;
  outletId: string;
  recordedAtIso: string;
}

function makeShortId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export async function recordSaleAndTransaction(
  input: RecordSaleInput,
  connectionString?: string
): Promise<RecordedSaleResult | null> {
  const pool = await ensureErpSchema(connectionString);
  if (!pool) return null;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const outletId = resolveOutletId(input.outlet);
    const employeeId = resolveEmployeeId(
      input.employeeId ?? (input.source === 'simsales' ? 'sim-cashier-kestrel' : 'emp-1')
    );
    const shiftId =
      input.shiftId?.trim() ||
      (input.source === 'simsales' ? 'shift-simsales-default' : 'shift-pos-default');

    await client.query(
      `INSERT INTO public.erp_shifts (shift_id, employee_id, outlet_id, source, status)
       VALUES ($1, $2, $3, $4, 'OPEN')
       ON CONFLICT (shift_id) DO NOTHING`,
      [shiftId, employeeId, outletId, input.source]
    );

    const existingReceipt = await client.query<{ receipt_id: string; recorded_at: Date }>(
      `SELECT receipt_id, recorded_at FROM public.erp_receipts
       WHERE receipt_id = $1 OR receipt_number = $2
       LIMIT 1`,
      [input.receiptId, input.receiptNumber]
    );

    if (existingReceipt.rows.length > 0) {
      const existingTx = await client.query<{ transaction_id: string }>(
        `SELECT transaction_id FROM public.erp_transactions WHERE receipt_id = $1 LIMIT 1`,
        [existingReceipt.rows[0].receipt_id]
      );
      await client.query('COMMIT');
      return {
        receiptId: existingReceipt.rows[0].receipt_id,
        receiptNumber: input.receiptNumber,
        transactionId: existingTx.rows[0]?.transaction_id ?? makeShortId('TX'),
        shiftId,
        outletId,
        recordedAtIso: existingReceipt.rows[0].recorded_at.toISOString(),
      };
    }

    const insertedReceipt = await client.query<{ recorded_at: Date }>(
      `INSERT INTO public.erp_receipts (
         receipt_id, receipt_number, shift_id, outlet_id, employee_id,
         source, payment_method, status, total_amount, exported_to_1c
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'APPROVED', $8, $9)
       RETURNING recorded_at`,
      [
        input.receiptId,
        input.receiptNumber,
        shiftId,
        outletId,
        employeeId,
        input.source,
        input.paymentMethod,
        Number(input.totalAmount.toFixed(2)),
        Boolean(input.exportedTo1C),
      ]
    );

    const catalogCodes = Array.from(
      new Set(
        input.items
          .map((item) => mapCrmProductToCatalogCode(item.productIdOrCode))
          .filter((c): c is string => Boolean(c))
      )
    );
    const validCatalogCodes = new Set<string>();
    if (catalogCodes.length > 0) {
      const found = await client.query<{ code: string }>(
        `SELECT code FROM public.catalog_products WHERE code = ANY($1::text[])`,
        [catalogCodes]
      );
      for (const row of found.rows) validCatalogCodes.add(row.code);
    }

    for (let i = 0; i < input.items.length; i++) {
      const item = input.items[i];
      const mappedCode = mapCrmProductToCatalogCode(item.productIdOrCode);
      const fkCode = mappedCode && validCatalogCodes.has(mappedCode) ? mappedCode : null;
      await client.query(
        `INSERT INTO public.erp_receipt_items (
           item_id, receipt_id, product_code, crm_product_id, product_name,
           unit, unit_price, quantity, line_total
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          `${input.receiptId}-I${i + 1}`,
          input.receiptId,
          fkCode,
          item.productIdOrCode,
          item.name,
          item.unit,
          Number(item.unitPrice.toFixed(2)),
          Number(item.quantity.toFixed(3)),
          Number(item.lineTotal.toFixed(2)),
        ]
      );
    }

    const transactionId = makeShortId('TX');
    const counterparty =
      input.counterparty?.trim() ||
      `${input.source === 'simsales' ? 'Симулятор' : 'Роздріб'} · ${resolveOutletName(outletId)}`;

    await client.query(
      `INSERT INTO public.erp_transactions (
         transaction_id, receipt_id, shift_id, outlet_id, employee_id,
         invoice_id, auth_code, terminal_status, direction, payment_method,
         amount, document_ref, counterparty, exported_to_1c
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'INFLOW', $9, $10, $11, $12, $13)`,
      [
        transactionId,
        input.receiptId,
        shiftId,
        outletId,
        employeeId,
        input.invoiceId ?? null,
        input.authCode ?? null,
        input.paymentMethod === 'Картка' ? 'APPROVED' : 'CASH',
        input.paymentMethod,
        Number(input.totalAmount.toFixed(2)),
        `Чек ${input.receiptNumber}`,
        counterparty,
        Boolean(input.exportedTo1C),
      ]
    );

    const logId = makeShortId('LOG');
    await client.query(
      `INSERT INTO public.erp_activity_logs (
         log_id, receipt_id, transaction_id, shift_id, outlet_id, employee_id,
         actor_type, actor_id, event_type, summary, payload_json
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
      [
        logId,
        input.receiptId,
        transactionId,
        shiftId,
        outletId,
        employeeId,
        input.source === 'simsales' ? 'agent_cashier' : 'employee',
        employeeId,
        input.source === 'simsales' ? 'SIM_SALE_RECORDED' : 'POS_SALE_RECORDED',
        input.logSummary ??
          `Зафіксовано продаж ${input.receiptNumber} (${input.paymentMethod}) на суму ${input.totalAmount.toFixed(2)} грн`,
        JSON.stringify({
          source: input.source,
          paymentMethod: input.paymentMethod,
          itemsCount: input.items.length,
          ...(input.logPayload ?? {}),
        }),
      ]
    );

    await client.query('COMMIT');
    return {
      receiptId: input.receiptId,
      receiptNumber: input.receiptNumber,
      transactionId,
      shiftId,
      outletId,
      recordedAtIso: insertedReceipt.rows[0].recorded_at.toISOString(),
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export interface RecordDeclineInput {
  outlet: string;
  employeeId?: string;
  shiftId?: string;
  invoiceId: string;
  amount: number;
  counterparty?: string;
  reason: string;
  source?: 'pos' | 'simsales';
}

export async function recordTerminalDeclineTransaction(
  input: RecordDeclineInput,
  connectionString?: string
): Promise<{ transactionId: string } | null> {
  const pool = await ensureErpSchema(connectionString);
  if (!pool) return null;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const outletId = resolveOutletId(input.outlet);
    const source = input.source ?? 'simsales';
    const employeeId = resolveEmployeeId(
      input.employeeId ?? (source === 'simsales' ? 'sim-cashier-kestrel' : 'emp-1')
    );
    const shiftId =
      input.shiftId?.trim() ||
      (source === 'simsales' ? 'shift-simsales-default' : 'shift-pos-default');

    await client.query(
      `INSERT INTO public.erp_shifts (shift_id, employee_id, outlet_id, source, status)
       VALUES ($1, $2, $3, $4, 'OPEN')
       ON CONFLICT (shift_id) DO NOTHING`,
      [shiftId, employeeId, outletId, source]
    );

    const transactionId = makeShortId('TXD');
    await client.query(
      `INSERT INTO public.erp_transactions (
         transaction_id, receipt_id, shift_id, outlet_id, employee_id,
         invoice_id, auth_code, terminal_status, direction, payment_method,
         amount, document_ref, counterparty, exported_to_1c
       ) VALUES ($1, NULL, $2, $3, $4, $5, NULL, 'DECLINED', 'DECLINED', 'Картка', $6, $7, $8, FALSE)`,
      [
        transactionId,
        shiftId,
        outletId,
        employeeId,
        input.invoiceId,
        Number(input.amount.toFixed(2)),
        `Відмова ${input.invoiceId}`,
        input.counterparty?.trim() || resolveOutletName(outletId),
      ]
    );

    await client.query(
      `INSERT INTO public.erp_activity_logs (
         log_id, receipt_id, transaction_id, shift_id, outlet_id, employee_id,
         actor_type, actor_id, event_type, summary, payload_json
       ) VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, 'TERMINAL_DECLINED', $8, $9::jsonb)`,
      [
        makeShortId('LOG'),
        transactionId,
        shiftId,
        outletId,
        employeeId,
        source === 'simsales' ? 'terminal_callback' : 'employee',
        employeeId,
        `Відмова терміналу за рахунком ${input.invoiceId}: ${input.amount.toFixed(2)} грн (${input.reason})`,
        JSON.stringify({ invoiceId: input.invoiceId, amount: input.amount, reason: input.reason }),
      ]
    );

    await client.query('COMMIT');
    return { transactionId };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function recordActivityLog(
  input: {
    actorType: string;
    actorId: string;
    eventType: string;
    summary: string;
    outlet?: string;
    employeeId?: string;
    shiftId?: string;
    receiptId?: string | null;
    transactionId?: string | null;
    payload?: Record<string, unknown>;
  },
  connectionString?: string
): Promise<void> {
  const pool = await ensureErpSchema(connectionString);
  if (!pool) return;

  const outletId = resolveOutletId(input.outlet ?? 'office-all');
  const employeeId = resolveEmployeeId(input.employeeId ?? input.actorId);
  await pool.query(
    `INSERT INTO public.erp_activity_logs (
       log_id, receipt_id, transaction_id, shift_id, outlet_id, employee_id,
       actor_type, actor_id, event_type, summary, payload_json
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
    [
      makeShortId('LOG'),
      input.receiptId ?? null,
      input.transactionId ?? null,
      input.shiftId ?? null,
      outletId,
      employeeId,
      input.actorType,
      input.actorId,
      input.eventType,
      input.summary.slice(0, 600),
      JSON.stringify(input.payload ?? {}),
    ]
  );
}

export async function markAllExportedTo1C(
  actorEmployeeId: string,
  connectionString?: string
): Promise<{ updatedReceipts: number; updatedTransactions: number }> {
  const pool = await ensureErpSchema(connectionString);
  if (!pool) return { updatedReceipts: 0, updatedTransactions: 0 };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const rRes = await client.query(
      `UPDATE public.erp_receipts SET exported_to_1c = TRUE WHERE exported_to_1c = FALSE`
    );
    const tRes = await client.query(
      `UPDATE public.erp_transactions SET exported_to_1c = TRUE WHERE exported_to_1c = FALSE AND direction <> 'DECLINED'`
    );
    const empId = resolveEmployeeId(actorEmployeeId);
    await client.query(
      `INSERT INTO public.erp_activity_logs (
         log_id, outlet_id, employee_id, actor_type, actor_id, event_type, summary, payload_json
       ) VALUES ($1, 'office-all', $2, 'employee', $2, 'EXPORT_1C', $3, $4::jsonb)`,
      [
        makeShortId('LOG'),
        empId,
        `Вивантажено в 1С: чеків ${rRes.rowCount ?? 0}, транзакцій ${tRes.rowCount ?? 0}`,
        JSON.stringify({ updatedReceipts: rRes.rowCount ?? 0, updatedTransactions: tRes.rowCount ?? 0 }),
      ]
    );
    await client.query('COMMIT');
    return {
      updatedReceipts: rRes.rowCount ?? 0,
      updatedTransactions: tRes.rowCount ?? 0,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function resetErpOperationalData(
  actorEmployeeId: string,
  connectionString?: string
): Promise<void> {
  const pool = await ensureErpSchema(connectionString);
  if (!pool) return;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM public.erp_activity_logs');
    await client.query('DELETE FROM public.erp_transactions');
    await client.query('DELETE FROM public.erp_receipt_items');
    await client.query('DELETE FROM public.erp_receipts');
    const empId = resolveEmployeeId(actorEmployeeId);
    await client.query(
      `INSERT INTO public.erp_activity_logs (
         log_id, outlet_id, employee_id, actor_type, actor_id, event_type, summary, payload_json
       ) VALUES ($1, 'office-all', $2, 'employee', $2, 'ERP_RESET', $3, '{}'::jsonb)`,
      [makeShortId('LOG'), empId, 'Усі операційні лічильники, чеки та транзакції обнулено до нульового старту']
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export interface DbReceiptRecord {
  receiptId: string;
  receiptNumber: string;
  shiftId: string;
  outletId: string;
  outletName: string;
  employeeId: string;
  source: 'pos' | 'simsales';
  paymentMethod: 'Готівка' | 'Картка' | 'Комбінована';
  status: string;
  totalAmount: number;
  exportedTo1C: boolean;
  recordedAtIso: string;
  transactionId: string | null;
  items: Array<{
    itemId: string;
    productCode: string | null;
    crmProductId: string | null;
    productName: string;
    unit: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
}

export interface DbTransactionRecord {
  transactionId: string;
  receiptId: string | null;
  receiptNumber: string | null;
  shiftId: string;
  outletId: string;
  outletName: string;
  employeeId: string;
  invoiceId: string | null;
  authCode: string | null;
  terminalStatus: string;
  direction: 'INFLOW' | 'OUTFLOW' | 'DECLINED';
  paymentMethod: string;
  amount: number;
  documentRef: string;
  counterparty: string;
  exportedTo1C: boolean;
  occurredAtIso: string;
}

export interface DbActivityLogRecord {
  logId: string;
  receiptId: string | null;
  transactionId: string | null;
  shiftId: string | null;
  outletId: string | null;
  employeeId: string | null;
  actorType: string;
  actorId: string;
  eventType: string;
  summary: string;
  createdAtIso: string;
}

export interface ErpLedgerSnapshot {
  receipts: DbReceiptRecord[];
  transactions: DbTransactionRecord[];
  logs: DbActivityLogRecord[];
  totals: {
    receiptsCount: number;
    receiptsTotal: number;
    transactionsCount: number;
    approvedInflowTotal: number;
    declinedCount: number;
    cashTotal: number;
    cardTotal: number;
  };
}

export async function getErpLedgerSnapshot(
  options: { limit?: number } = {},
  connectionString?: string
): Promise<ErpLedgerSnapshot> {
  const pool = await ensureErpSchema(connectionString);
  if (!pool) {
    return {
      receipts: [],
      transactions: [],
      logs: [],
      totals: {
        receiptsCount: 0,
        receiptsTotal: 0,
        transactionsCount: 0,
        approvedInflowTotal: 0,
        declinedCount: 0,
        cashTotal: 0,
        cardTotal: 0,
      },
    };
  }

  const limit = Math.min(Math.max(options.limit ?? 150, 1), 500);

  const [receiptsRes, itemsRes, txRes, logsRes, totalsRes] = await Promise.all([
    pool.query<{
      receipt_id: string;
      receipt_number: string;
      shift_id: string;
      outlet_id: string;
      outlet_name: string;
      employee_id: string;
      source: 'pos' | 'simsales';
      payment_method: 'Готівка' | 'Картка' | 'Комбінована';
      status: string;
      total_amount: string;
      exported_to_1c: boolean;
      recorded_at: Date;
      transaction_id: string | null;
    }>(
      `SELECT r.receipt_id, r.receipt_number, r.shift_id, r.outlet_id, o.name AS outlet_name,
              r.employee_id, r.source, r.payment_method, r.status, r.total_amount::text,
              r.exported_to_1c, r.recorded_at,
              (SELECT t.transaction_id FROM public.erp_transactions t WHERE t.receipt_id = r.receipt_id LIMIT 1) AS transaction_id
       FROM public.erp_receipts r
       JOIN public.erp_outlets o ON o.outlet_id = r.outlet_id
       ORDER BY r.recorded_at DESC
       LIMIT $1`,
      [limit]
    ),
    pool.query<{
      item_id: string;
      receipt_id: string;
      product_code: string | null;
      crm_product_id: string | null;
      product_name: string;
      unit: string;
      unit_price: string;
      quantity: string;
      line_total: string;
    }>(
      `SELECT item_id, receipt_id, product_code, crm_product_id, product_name, unit,
              unit_price::text, quantity::text, line_total::text
       FROM public.erp_receipt_items
       WHERE receipt_id IN (
         SELECT receipt_id FROM public.erp_receipts ORDER BY recorded_at DESC LIMIT $1
       )`,
      [limit]
    ),
    pool.query<{
      transaction_id: string;
      receipt_id: string | null;
      receipt_number: string | null;
      shift_id: string;
      outlet_id: string;
      outlet_name: string;
      employee_id: string;
      invoice_id: string | null;
      auth_code: string | null;
      terminal_status: string;
      direction: 'INFLOW' | 'OUTFLOW' | 'DECLINED';
      payment_method: string;
      amount: string;
      document_ref: string;
      counterparty: string;
      exported_to_1c: boolean;
      occurred_at: Date;
    }>(
      `SELECT t.transaction_id, t.receipt_id, r.receipt_number, t.shift_id, t.outlet_id,
              o.name AS outlet_name, t.employee_id, t.invoice_id, t.auth_code,
              t.terminal_status, t.direction, t.payment_method, t.amount::text,
              t.document_ref, t.counterparty, t.exported_to_1c, t.occurred_at
       FROM public.erp_transactions t
       JOIN public.erp_outlets o ON o.outlet_id = t.outlet_id
       LEFT JOIN public.erp_receipts r ON r.receipt_id = t.receipt_id
       ORDER BY t.occurred_at DESC
       LIMIT $1`,
      [limit]
    ),
    pool.query<{
      log_id: string;
      receipt_id: string | null;
      transaction_id: string | null;
      shift_id: string | null;
      outlet_id: string | null;
      employee_id: string | null;
      actor_type: string;
      actor_id: string;
      event_type: string;
      summary: string;
      created_at: Date;
    }>(
      `SELECT log_id, receipt_id, transaction_id, shift_id, outlet_id, employee_id,
              actor_type, actor_id, event_type, summary, created_at
       FROM public.erp_activity_logs
       ORDER BY created_at DESC
       LIMIT $1`,
      [limit]
    ),
    pool.query<{
      receipts_count: string;
      receipts_total: string;
      cash_total: string;
      card_total: string;
    }>(
      `SELECT
         COUNT(*)::text AS receipts_count,
         COALESCE(SUM(total_amount), 0)::text AS receipts_total,
         COALESCE(SUM(total_amount) FILTER (WHERE payment_method = 'Готівка'), 0)::text AS cash_total,
         COALESCE(SUM(total_amount) FILTER (WHERE payment_method = 'Картка'), 0)::text AS card_total
       FROM public.erp_receipts`
    ),
  ]);

  const txTotalsRes = await pool.query<{
    tx_count: string;
    inflow_total: string;
    declined_count: string;
  }>(
    `SELECT
       COUNT(*)::text AS tx_count,
       COALESCE(SUM(amount) FILTER (WHERE direction = 'INFLOW'), 0)::text AS inflow_total,
       COUNT(*) FILTER (WHERE direction = 'DECLINED')::text AS declined_count
     FROM public.erp_transactions`
  );

  const itemsByReceipt = new Map<string, DbReceiptRecord['items']>();
  for (const row of itemsRes.rows) {
    const arr = itemsByReceipt.get(row.receipt_id) ?? [];
    arr.push({
      itemId: row.item_id,
      productCode: row.product_code,
      crmProductId: row.crm_product_id,
      productName: row.product_name,
      unit: row.unit,
      unitPrice: Number(row.unit_price),
      quantity: Number(row.quantity),
      lineTotal: Number(row.line_total),
    });
    itemsByReceipt.set(row.receipt_id, arr);
  }

  return {
    receipts: receiptsRes.rows.map((r) => ({
      receiptId: r.receipt_id,
      receiptNumber: r.receipt_number,
      shiftId: r.shift_id,
      outletId: r.outlet_id,
      outletName: r.outlet_name,
      employeeId: r.employee_id,
      source: r.source,
      paymentMethod: r.payment_method,
      status: r.status,
      totalAmount: Number(r.total_amount),
      exportedTo1C: r.exported_to_1c,
      recordedAtIso: r.recorded_at.toISOString(),
      transactionId: r.transaction_id,
      items: itemsByReceipt.get(r.receipt_id) ?? [],
    })),
    transactions: txRes.rows.map((t) => ({
      transactionId: t.transaction_id,
      receiptId: t.receipt_id,
      receiptNumber: t.receipt_number,
      shiftId: t.shift_id,
      outletId: t.outlet_id,
      outletName: t.outlet_name,
      employeeId: t.employee_id,
      invoiceId: t.invoice_id,
      authCode: t.auth_code,
      terminalStatus: t.terminal_status,
      direction: t.direction,
      paymentMethod: t.payment_method,
      amount: Number(t.amount),
      documentRef: t.document_ref,
      counterparty: t.counterparty,
      exportedTo1C: t.exported_to_1c,
      occurredAtIso: t.occurred_at.toISOString(),
    })),
    logs: logsRes.rows.map((l) => ({
      logId: l.log_id,
      receiptId: l.receipt_id,
      transactionId: l.transaction_id,
      shiftId: l.shift_id,
      outletId: l.outlet_id,
      employeeId: l.employee_id,
      actorType: l.actor_type,
      actorId: l.actor_id,
      eventType: l.event_type,
      summary: l.summary,
      createdAtIso: l.created_at.toISOString(),
    })),
    totals: {
      receiptsCount: Number(totalsRes.rows[0]?.receipts_count ?? 0),
      receiptsTotal: Number(totalsRes.rows[0]?.receipts_total ?? 0),
      transactionsCount: Number(txTotalsRes.rows[0]?.tx_count ?? 0),
      approvedInflowTotal: Number(txTotalsRes.rows[0]?.inflow_total ?? 0),
      declinedCount: Number(txTotalsRes.rows[0]?.declined_count ?? 0),
      cashTotal: Number(totalsRes.rows[0]?.cash_total ?? 0),
      cardTotal: Number(totalsRes.rows[0]?.card_total ?? 0),
    },
  };
}

export interface AssistantEnvironmentData {
  generatedAtIso: string;
  databaseConnected: boolean;
  catalogTotalSkus: number;
  catalogWeighted50gCount: number;
  receiptsCount: number;
  receiptsTotalUah: number;
  transactionsCount: number;
  approvedTransactionsCount: number;
  declinedTransactionsCount: number;
  cashTotalUah: number;
  cardTotalUah: number;
  outlets: Array<{
    outletId: string;
    name: string;
    receiptsCount: number;
    totalUah: number;
  }>;
  recentReceipts: Array<{
    receiptId: string;
    receiptNumber: string;
    outletName: string;
    source: string;
    paymentMethod: string;
    totalAmount: number;
    recordedAtIso: string;
  }>;
  recentTransactions: Array<{
    transactionId: string;
    receiptId: string | null;
    direction: string;
    terminalStatus: string;
    paymentMethod: string;
    amount: number;
    documentRef: string;
    occurredAtIso: string;
  }>;
  recentLogs: Array<{
    logId: string;
    eventType: string;
    summary: string;
    createdAtIso: string;
  }>;
  catalogSample: Array<{
    code: string;
    name: string;
    category: string;
    unit: string;
    price: number;
  }>;
}

export async function getAssistantEnvironmentContext(
  connectionString?: string
): Promise<AssistantEnvironmentData> {
  const generatedAtIso = new Date().toISOString();
  const pool = await ensureErpSchema(connectionString);

  if (!pool) {
    const csvRows = loadCatalogRowsFromCsv();
    return {
      generatedAtIso,
      databaseConnected: false,
      catalogTotalSkus: csvRows.length,
      catalogWeighted50gCount: csvRows.filter((r) => r.unit === '50 г').length,
      receiptsCount: 0,
      receiptsTotalUah: 0,
      transactionsCount: 0,
      approvedTransactionsCount: 0,
      declinedTransactionsCount: 0,
      cashTotalUah: 0,
      cardTotalUah: 0,
      outlets: ERP_OUTLET_SEEDS.map((o) => ({
        outletId: o.outletId,
        name: o.name,
        receiptsCount: 0,
        totalUah: 0,
      })),
      recentReceipts: [],
      recentTransactions: [],
      recentLogs: [],
      catalogSample: csvRows.slice(0, 8).map((r) => ({
        code: r.code,
        name: r.name,
        category: r.category,
        unit: r.unit,
        price: r.price,
      })),
    };
  }

  const [catRes, outletsRes, ledger, sampleRes] = await Promise.all([
    pool.query<{ total: string; weighted: string }>(
      `SELECT
         COUNT(*)::text AS total,
         COUNT(*) FILTER (WHERE unit = '50 г')::text AS weighted
       FROM public.catalog_products`
    ),
    pool.query<{
      outlet_id: string;
      name: string;
      receipts_count: string;
      total_uah: string;
    }>(
      `SELECT o.outlet_id, o.name,
              COUNT(r.receipt_id)::text AS receipts_count,
              COALESCE(SUM(r.total_amount), 0)::text AS total_uah
       FROM public.erp_outlets o
       LEFT JOIN public.erp_receipts r ON r.outlet_id = o.outlet_id
       GROUP BY o.outlet_id, o.name
       ORDER BY o.outlet_id ASC`
    ),
    getErpLedgerSnapshot({ limit: 12 }, connectionString),
    pool.query<{
      code: string;
      name: string;
      category: string;
      unit: string;
      price: string;
    }>(
      `(SELECT code, name, category, unit, price::text FROM public.catalog_products WHERE unit <> '50 г' ORDER BY code ASC LIMIT 4)
       UNION ALL
       (SELECT code, name, category, unit, price::text FROM public.catalog_products WHERE unit = '50 г' ORDER BY code ASC LIMIT 4)`
    ),
  ]);

  return {
    generatedAtIso,
    databaseConnected: true,
    catalogTotalSkus: Number(catRes.rows[0]?.total ?? 0),
    catalogWeighted50gCount: Number(catRes.rows[0]?.weighted ?? 0),
    receiptsCount: ledger.totals.receiptsCount,
    receiptsTotalUah: ledger.totals.receiptsTotal,
    transactionsCount: ledger.totals.transactionsCount,
    approvedTransactionsCount: ledger.transactions.filter((t) => t.direction === 'INFLOW').length,
    declinedTransactionsCount: ledger.totals.declinedCount,
    cashTotalUah: ledger.totals.cashTotal,
    cardTotalUah: ledger.totals.cardTotal,
    outlets: outletsRes.rows.map((o) => ({
      outletId: o.outlet_id,
      name: o.name,
      receiptsCount: Number(o.receipts_count),
      totalUah: Number(o.total_uah),
    })),
    recentReceipts: ledger.receipts.slice(0, 8).map((r) => ({
      receiptId: r.receiptId,
      receiptNumber: r.receiptNumber,
      outletName: r.outletName,
      source: r.source,
      paymentMethod: r.paymentMethod,
      totalAmount: r.totalAmount,
      recordedAtIso: r.recordedAtIso,
    })),
    recentTransactions: ledger.transactions.slice(0, 8).map((t) => ({
      transactionId: t.transactionId,
      receiptId: t.receiptId,
      direction: t.direction,
      terminalStatus: t.terminalStatus,
      paymentMethod: t.paymentMethod,
      amount: t.amount,
      documentRef: t.documentRef,
      occurredAtIso: t.occurredAtIso,
    })),
    recentLogs: ledger.logs.slice(0, 12).map((l) => ({
      logId: l.logId,
      eventType: l.eventType,
      summary: l.summary,
      createdAtIso: l.createdAtIso,
    })),
    catalogSample: sampleRes.rows.map((s) => ({
      code: s.code,
      name: s.name,
      category: s.category,
      unit: s.unit,
      price: Number(s.price),
    })),
  };
}

export async function loadDiscountStateFromDb(
  connectionString?: string
): Promise<DiscountSystemState | null> {
  const pool = await ensureErpSchema(connectionString);
  if (!pool) return null;

  const [outletsRes, rulesRes, cardsRes] = await Promise.all([
    pool.query<{
      outlet_id: string;
      outlet_name: string;
      address: string;
      enabled: boolean;
      created_by: string;
      created_at: Date;
    }>(
      `SELECT outlet_id, outlet_name, address, enabled, created_by, created_at
       FROM public.discount_outlets
       ORDER BY created_at ASC`
    ),
    pool.query<{
      rule_id: string;
      outlet_id: string;
      outlet_name: string;
      title: string;
      discount_percent: number;
      categories_json: ProductCategory[];
      identification_modes_json: DiscountIdentificationMode[];
      min_receipt_amount_uah: string;
      valid_from_iso: string | null;
      valid_to_iso: string | null;
      conditions_text: string;
      enabled: boolean;
      created_by: string;
      updated_at: Date;
    }>(
      `SELECT rule_id, outlet_id, outlet_name, title, discount_percent, categories_json,
              identification_modes_json, min_receipt_amount_uah::text, valid_from_iso, valid_to_iso,
              conditions_text, enabled, created_by, updated_at
       FROM public.discount_rules
       ORDER BY updated_at DESC`
    ),
    pool.query<{
      card_id: string;
      client_id: string | null;
      holder_name: string;
      phone: string;
      card_number: string;
      barcode: string;
      tier_label: string;
      preferred_outlet: string | null;
      active: boolean;
      issued_at_iso: string;
    }>(
      `SELECT card_id, client_id, holder_name, phone, card_number, barcode,
              tier_label, preferred_outlet, active, issued_at_iso
       FROM public.discount_cards
       ORDER BY issued_at_iso DESC, card_number ASC`
    ),
  ]);

  return {
    outlets: outletsRes.rows.map((o) => ({
      id: o.outlet_id,
      outletName: o.outlet_name,
      address: o.address || undefined,
      enabled: o.enabled,
      createdBy: o.created_by,
      createdAtIso: o.created_at.toISOString(),
    })),
    rules: rulesRes.rows.map((r) => ({
      id: r.rule_id,
      outletId: r.outlet_id,
      outletName: r.outlet_name,
      title: r.title,
      discountPercent: Number(r.discount_percent),
      categories: Array.isArray(r.categories_json) ? r.categories_json : [],
      identificationModes: Array.isArray(r.identification_modes_json)
        ? r.identification_modes_json
        : ['card', 'barcode', 'phone'],
      minReceiptAmountUah: Number(r.min_receipt_amount_uah) || 0,
      validFromIso: r.valid_from_iso ?? undefined,
      validToIso: r.valid_to_iso ?? undefined,
      conditionsText: r.conditions_text || undefined,
      enabled: r.enabled,
      createdBy: r.created_by,
      updatedAtIso: r.updated_at.toISOString(),
    })),
    cards: cardsRes.rows.map((c) => ({
      id: c.card_id,
      clientId: c.client_id ?? undefined,
      holderName: c.holder_name,
      phone: c.phone,
      cardNumber: c.card_number,
      barcode: c.barcode,
      tierLabel: c.tier_label,
      preferredOutlet: c.preferred_outlet ?? undefined,
      active: c.active,
      issuedAtIso: c.issued_at_iso,
    })),
  };
}

export async function upsertDiscountOutletInDb(
  outlet: DiscountOutletConfig,
  connectionString?: string
): Promise<void> {
  const pool = await ensureErpSchema(connectionString);
  if (!pool) return;
  await pool.query(
    `INSERT INTO public.discount_outlets (outlet_id, outlet_name, address, enabled, created_by, created_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (outlet_id) DO UPDATE SET
       outlet_name = EXCLUDED.outlet_name,
       address = EXCLUDED.address,
       enabled = EXCLUDED.enabled`,
    [
      outlet.id,
      outlet.outletName,
      outlet.address ?? '',
      outlet.enabled,
      outlet.createdBy,
      outlet.createdAtIso,
    ]
  );
}

export async function deleteDiscountOutletInDb(
  outletId: string,
  connectionString?: string
): Promise<void> {
  const pool = await ensureErpSchema(connectionString);
  if (!pool) return;
  await pool.query('DELETE FROM public.discount_outlets WHERE outlet_id = $1', [outletId]);
}

export async function upsertDiscountRuleInDb(
  rule: OutletDiscountRule,
  connectionString?: string
): Promise<void> {
  const pool = await ensureErpSchema(connectionString);
  if (!pool) return;
  await pool.query(
    `INSERT INTO public.discount_rules (
       rule_id, outlet_id, outlet_name, title, discount_percent, categories_json,
       identification_modes_json, min_receipt_amount_uah, valid_from_iso, valid_to_iso,
       conditions_text, enabled, created_by, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11, $12, $13, $14)
     ON CONFLICT (rule_id) DO UPDATE SET
       outlet_id = EXCLUDED.outlet_id,
       outlet_name = EXCLUDED.outlet_name,
       title = EXCLUDED.title,
       discount_percent = EXCLUDED.discount_percent,
       categories_json = EXCLUDED.categories_json,
       identification_modes_json = EXCLUDED.identification_modes_json,
       min_receipt_amount_uah = EXCLUDED.min_receipt_amount_uah,
       valid_from_iso = EXCLUDED.valid_from_iso,
       valid_to_iso = EXCLUDED.valid_to_iso,
       conditions_text = EXCLUDED.conditions_text,
       enabled = EXCLUDED.enabled,
       updated_at = EXCLUDED.updated_at`,
    [
      rule.id,
      rule.outletId,
      rule.outletName,
      rule.title,
      rule.discountPercent,
      JSON.stringify(rule.categories),
      JSON.stringify(rule.identificationModes),
      rule.minReceiptAmountUah,
      rule.validFromIso ?? null,
      rule.validToIso ?? null,
      rule.conditionsText ?? '',
      rule.enabled,
      rule.createdBy,
      rule.updatedAtIso,
    ]
  );
}

export async function deleteDiscountRuleInDb(
  ruleId: string,
  connectionString?: string
): Promise<void> {
  const pool = await ensureErpSchema(connectionString);
  if (!pool) return;
  await pool.query('DELETE FROM public.discount_rules WHERE rule_id = $1', [ruleId]);
}

export async function upsertDiscountCardInDb(
  card: DiscountCardRecord,
  connectionString?: string
): Promise<void> {
  const pool = await ensureErpSchema(connectionString);
  if (!pool) return;
  await pool.query(
    `INSERT INTO public.discount_cards (
       card_id, client_id, holder_name, phone, card_number, barcode,
       tier_label, preferred_outlet, active, issued_at_iso
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (card_id) DO UPDATE SET
       holder_name = EXCLUDED.holder_name,
       phone = EXCLUDED.phone,
       card_number = EXCLUDED.card_number,
       barcode = EXCLUDED.barcode,
       tier_label = EXCLUDED.tier_label,
       preferred_outlet = EXCLUDED.preferred_outlet,
       active = EXCLUDED.active`,
    [
      card.id,
      card.clientId ?? null,
      card.holderName,
      card.phone,
      card.cardNumber,
      card.barcode,
      card.tierLabel,
      card.preferredOutlet ?? null,
      card.active,
      card.issuedAtIso,
    ]
  );
}

export async function deleteDiscountCardInDb(
  cardId: string,
  connectionString?: string
): Promise<void> {
  const pool = await ensureErpSchema(connectionString);
  if (!pool) return;
  await pool.query('DELETE FROM public.discount_cards WHERE card_id = $1', [cardId]);
}

