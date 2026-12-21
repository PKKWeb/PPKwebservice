import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import pg from 'pg';
import { parseBeerCatalogCsv, type CatalogProductRow } from './catalogParser.ts';

const { Pool } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

export const DEFAULT_CATALOG_CSV_PATH = path.join(
  ROOT_DIR,
  'public',
  'assets',
  'aistudio',
  'beer_catalog_1000_c232edd7.csv'
);

export const DEFAULT_CATALOG_SQL_PATH = path.join(__dirname, 'beer_catalog_1000.sql');

export function resolveDatabaseUrl(): string | null {
  dotenv.config({ path: path.join(ROOT_DIR, '.env') });
  const candidates = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRESQL_URL,
    process.env.PG_CONNECTION_STRING,
  ];
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (
      trimmed &&
      (trimmed.startsWith('postgres://') || trimmed.startsWith('postgresql://')) &&
      !trimmed.startsWith('__AISTUDIO_SECRET_')
    ) {
      return trimmed;
    }
  }
  return null;
}

export function resolvePgSslConfig(connectionString: string): pg.PoolConfig['ssl'] {
  const lower = connectionString.toLowerCase();
  if (
    lower.includes('sslmode=disable') ||
    lower.includes('@localhost') ||
    lower.includes('@127.0.0.1') ||
    process.env.DATABASE_SSL_MODE?.trim().toLowerCase() === 'disable'
  ) {
    return false;
  }
  const strict = process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'true';
  return { rejectUnauthorized: strict };
}

function isServerNoSslError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /does not support ssl/i.test(msg);
}

function allowsNonSslRetry(connectionString: string): boolean {
  const lower = connectionString.toLowerCase();
  if (process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'true') return false;
  if (lower.includes('sslmode=verify-ca') || lower.includes('sslmode=verify-full')) {
    return false;
  }
  return true;
}

async function openCatalogPool(
  dbUrl: string,
  timeoutMs: number,
  max: number
): Promise<pg.Pool> {
  const ssl = resolvePgSslConfig(dbUrl);
  const pool = new Pool({
    connectionString: dbUrl,
    ssl,
    connectionTimeoutMillis: timeoutMs,
    max,
  });
  try {
    await pool.query('SELECT 1');
    return pool;
  } catch (err) {
    await pool.end().catch(() => {});
    if (ssl !== false && isServerNoSslError(err) && allowsNonSslRetry(dbUrl)) {
      const plainPool = new Pool({
        connectionString: dbUrl,
        ssl: false,
        connectionTimeoutMillis: timeoutMs,
        max,
      });
      await plainPool.query('SELECT 1');
      return plainPool;
    }
    throw err;
  }
}

function parseSqlTupleFields(line: string): Array<string | null> | null {
  const trimmed = line.trim().replace(/[;,]$/, '');
  if (!trimmed.startsWith('(') || !trimmed.endsWith(')')) {
    return null;
  }
  const inner = trimmed.slice(1, -1);
  const fields: Array<string | null> = [];
  let i = 0;

  while (i < inner.length) {
    while (i < inner.length && /\s/.test(inner[i])) i += 1;
    if (i >= inner.length) break;

    if (inner[i] === "'") {
      i += 1;
      let val = '';
      while (i < inner.length) {
        if (inner[i] === "'" && inner[i + 1] === "'") {
          val += "'";
          i += 2;
        } else if (inner[i] === "'") {
          i += 1;
          break;
        } else {
          val += inner[i];
          i += 1;
        }
      }
      fields.push(val);
    } else {
      let token = '';
      while (i < inner.length && inner[i] !== ',') {
        token += inner[i];
        i += 1;
      }
      const norm = token.trim();
      fields.push(norm.toUpperCase() === 'NULL' ? null : norm);
    }

    while (i < inner.length && /\s/.test(inner[i])) i += 1;
    if (inner[i] === ',') {
      i += 1;
    }
  }

  return fields.length === 10 ? fields : null;
}

export function loadCatalogRowsFromSql(sqlPath: string = DEFAULT_CATALOG_SQL_PATH): CatalogProductRow[] {
  const rawSql = fs.readFileSync(sqlPath, 'utf8');
  const rows: CatalogProductRow[] = [];

  for (const line of rawSql.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("('")) continue;
    const fields = parseSqlTupleFields(trimmed);
    if (!fields) continue;

    const [
      code,
      barcode,
      name,
      category,
      unit,
      priceStr,
      pricePer50gStr,
      packWeightStr,
      originalUnit,
      originalPriceStr,
    ] = fields;

    const price = priceStr !== null ? Number(priceStr) : NaN;
    const originalPrice = originalPriceStr !== null ? Number(originalPriceStr) : NaN;
    if (
      !code ||
      !barcode ||
      !name ||
      !category ||
      !unit ||
      !originalUnit ||
      !Number.isFinite(price) ||
      !Number.isFinite(originalPrice)
    ) {
      continue;
    }

    rows.push({
      code,
      barcode,
      name,
      category,
      unit,
      price,
      pricePer50g: pricePer50gStr !== null ? Number(pricePer50gStr) : null,
      packWeightGrams: packWeightStr !== null ? Math.round(Number(packWeightStr)) : null,
      originalUnit,
      originalPrice,
    });
  }

  return rows;
}

export function loadCatalogRowsFromCsv(csvPath: string = DEFAULT_CATALOG_CSV_PATH): CatalogProductRow[] {
  if (fs.existsSync(csvPath)) {
    const raw = fs.readFileSync(csvPath, 'utf8');
    return parseBeerCatalogCsv(raw);
  }
  if (csvPath === DEFAULT_CATALOG_CSV_PATH && fs.existsSync(DEFAULT_CATALOG_SQL_PATH)) {
    return loadCatalogRowsFromSql(DEFAULT_CATALOG_SQL_PATH);
  }
  const raw = fs.readFileSync(csvPath, 'utf8');
  return parseBeerCatalogCsv(raw);
}

export const CATALOG_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS public.catalog_products (
  code TEXT PRIMARY KEY,
  barcode TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
  price_per_50g NUMERIC(12, 2),
  pack_weight_grams INTEGER,
  original_unit TEXT NOT NULL,
  original_price NUMERIC(12, 2) NOT NULL CHECK (original_price >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_catalog_products_category ON public.catalog_products (category);
CREATE INDEX IF NOT EXISTS idx_catalog_products_barcode ON public.catalog_products (barcode);
`;

export interface UploadCatalogResult {
  upsertedCount: number;
  totalRowsInTable: number;
  weighted50gCount: number;
}

export async function uploadCatalogToPostgres(
  rows: CatalogProductRow[],
  connectionString?: string
): Promise<UploadCatalogResult> {
  const dbUrl = connectionString ?? resolveDatabaseUrl();
  if (!dbUrl) {
    throw new Error('DATABASE_URL is not configured in environment variables.');
  }

  const pool = await openCatalogPool(dbUrl, 15_000, 4);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(CATALOG_SCHEMA_SQL);

    const batchSize = 200;
    let upsertedCount = 0;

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

      const upsertSql = `
        INSERT INTO public.catalog_products (
          code, barcode, name, category, unit, price, price_per_50g, pack_weight_grams, original_unit, original_price
        ) VALUES ${placeholders.join(',\n')}
        ON CONFLICT (code) DO UPDATE SET
          barcode = EXCLUDED.barcode,
          name = EXCLUDED.name,
          category = EXCLUDED.category,
          unit = EXCLUDED.unit,
          price = EXCLUDED.price,
          price_per_50g = EXCLUDED.price_per_50g,
          pack_weight_grams = EXCLUDED.pack_weight_grams,
          original_unit = EXCLUDED.original_unit,
          original_price = EXCLUDED.original_price,
          updated_at = NOW();
      `;
      await client.query(upsertSql, params);
      upsertedCount += batch.length;
    }

    await client.query('COMMIT');

    const countRes = await client.query<{ total: string; weighted_50g: string }>(
      `SELECT
        COUNT(*)::text AS total,
        COUNT(*) FILTER (WHERE unit = '50 г')::text AS weighted_50g
       FROM public.catalog_products;`
    );
    const totalRowsInTable = Number(countRes.rows[0]?.total ?? upsertedCount);
    const weighted50gCount = Number(
      countRes.rows[0]?.weighted_50g ?? rows.filter((r) => r.unit === '50 г').length
    );

    return {
      upsertedCount,
      totalRowsInTable,
      weighted50gCount,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

export interface CatalogQueryResult {
  rows: CatalogProductRow[];
  total: number;
  categoryCounts: Record<string, number>;
}

export async function getCatalogPostgresSummary(
  connectionString?: string
): Promise<{ totalRows: number; weighted50gCount: number; categoryCounts: Record<string, number> } | null> {
  const dbUrl = connectionString ?? resolveDatabaseUrl();
  if (!dbUrl) {
    return null;
  }

  const pool = await openCatalogPool(dbUrl, 5_000, 2);

  try {
    const res = await pool.query<{ category: string; count: string; weighted_50g: string }>(
      `SELECT
        category,
        COUNT(*)::text AS count,
        COUNT(*) FILTER (WHERE unit = '50 г')::text AS weighted_50g
       FROM public.catalog_products
       GROUP BY category
       ORDER BY MIN(code) ASC`
    );

    const categoryCounts: Record<string, number> = {};
    let totalRows = 0;
    let weighted50gCount = 0;
    for (const row of res.rows) {
      const c = Number(row.count);
      const w = Number(row.weighted_50g);
      categoryCounts[row.category] = c;
      totalRows += c;
      weighted50gCount += w;
    }

    return { totalRows, weighted50gCount, categoryCounts };
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === '42P01') {
      return { totalRows: 0, weighted50gCount: 0, categoryCounts: {} };
    }
    throw err;
  } finally {
    await pool.end();
  }
}

export async function queryCatalogProductsFromPostgres(options: {
  search?: string;
  category?: string;
  limit?: number;
  offset?: number;
}): Promise<CatalogQueryResult> {
  const dbUrl = resolveDatabaseUrl();
  if (!dbUrl) {
    throw new Error('DATABASE_URL is not configured.');
  }

  let pool = await openCatalogPool(dbUrl, 10_000, 3);

  const runQuery = async (activePool: pg.Pool): Promise<CatalogQueryResult> => {
    const whereClauses: string[] = [];
    const params: Array<string | number> = [];

    if (options.search && options.search.trim().length > 0) {
      params.push(`%${options.search.trim()}%`);
      const idx = params.length;
      whereClauses.push(`(name ILIKE $${idx} OR code ILIKE $${idx} OR barcode ILIKE $${idx})`);
    }
    if (options.category && options.category.trim().length > 0) {
      params.push(options.category.trim());
      whereClauses.push(`category = $${params.length}`);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const limit = Math.min(Math.max(options.limit ?? 1000, 1), 5000);
    const offset = Math.max(options.offset ?? 0, 0);

    const [countResult, catResult] = await Promise.all([
      activePool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM public.catalog_products ${whereSql}`,
        params
      ),
      activePool.query<{ category: string; count: string }>(
        `SELECT category, COUNT(*)::text AS count
         FROM public.catalog_products
         GROUP BY category
         ORDER BY MIN(code) ASC`
      ),
    ]);

    const listParams = [...params, limit, offset];
    const dataResult = await activePool.query<{
      code: string;
      barcode: string;
      name: string;
      category: string;
      unit: string;
      price: string;
      price_per_50g: string | null;
      pack_weight_grams: number | null;
      original_unit: string;
      original_price: string;
    }>(
      `SELECT code, barcode, name, category, unit, price, price_per_50g, pack_weight_grams, original_unit, original_price
       FROM public.catalog_products
       ${whereSql}
       ORDER BY code ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      listParams
    );

    const rows: CatalogProductRow[] = dataResult.rows.map((r) => ({
      code: r.code,
      barcode: r.barcode,
      name: r.name,
      category: r.category,
      unit: r.unit,
      price: Number(r.price),
      pricePer50g: r.price_per_50g === null ? null : Number(r.price_per_50g),
      packWeightGrams: r.pack_weight_grams,
      originalUnit: r.original_unit,
      originalPrice: Number(r.original_price),
    }));

    const categoryCounts: Record<string, number> = {};
    for (const row of catResult.rows) {
      categoryCounts[row.category] = Number(row.count);
    }

    return {
      rows,
      total: Number(countResult.rows[0]?.total ?? rows.length),
      categoryCounts,
    };
  };

  try {
    try {
      const initial = await runQuery(pool);
      const isUnfiltered = !options.search?.trim() && !options.category?.trim();
      if (isUnfiltered && initial.total === 0) {
        const csvRows = loadCatalogRowsFromCsv();
        if (csvRows.length > 0) {
          await uploadCatalogToPostgres(csvRows, dbUrl);
          return await runQuery(pool);
        }
      }
      return initial;
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === '42P01') {
        const csvRows = loadCatalogRowsFromCsv();
        await uploadCatalogToPostgres(csvRows, dbUrl);
        return await runQuery(pool);
      }
      throw err;
    }
  } finally {
    await pool.end().catch(() => {});
  }
}

const isDirectCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectCli) {
  const dbUrl = resolveDatabaseUrl();
  if (!dbUrl) {
    console.error(
      'Missing DATABASE_URL (or POSTGRES_URL) in environment or .env. Set it to your direct public PostgreSQL URL and re-run `npm run db:upload-catalog`.'
    );
    process.exit(1);
  }

  const rows = loadCatalogRowsFromCsv();
  uploadCatalogToPostgres(rows, dbUrl)
    .then((res) => {
      console.log(
        `Uploaded ${res.upsertedCount} catalog products to PostgreSQL (${res.totalRowsInTable} rows in public.catalog_products, ${res.weighted50gCount} priced per 50 g).`
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error('Failed to upload catalog to PostgreSQL:', err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
