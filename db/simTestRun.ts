import { ensureErpSchema } from './erpDb.ts';
import type pg from 'pg';

export const SIM_OUTLET_ID = 'sim-cyberdeck';
export const SIM_EMPLOYEE_ID = 'sim-cashier-kestrel';
export const SIM_SOURCE = 'simsales';
export const SIM_DEFAULT_SHIFT_ID = 'shift-simsales-default';

const SIM_SHIFT_ID_RE = /^(?:sim-5m-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}|shift-simsales-(?:default|\d{1,6}))$/i;

export function isValidSimShiftId(shiftId: string): boolean {
  return typeof shiftId === 'string' && SIM_SHIFT_ID_RE.test(shiftId.trim());
}

export const SIM_EXTRA_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS public.sim_transfers (
  transfer_id TEXT PRIMARY KEY,
  shift_id TEXT NOT NULL REFERENCES public.erp_shifts(shift_id) ON DELETE CASCADE,
  source TEXT NOT NULL DEFAULT 'simsales' CHECK (source = 'simsales'),
  transfer_number TEXT NOT NULL,
  from_outlet TEXT NOT NULL,
  to_outlet TEXT NOT NULL,
  stage TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_units INTEGER NOT NULL DEFAULT 0,
  total_grams INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sim_z_reports (
  z_report_id TEXT PRIMARY KEY,
  shift_id TEXT NOT NULL REFERENCES public.erp_shifts(shift_id) ON DELETE CASCADE,
  source TEXT NOT NULL DEFAULT 'simsales' CHECK (source = 'simsales'),
  shift_number INTEGER NOT NULL,
  status TEXT NOT NULL,
  total_revenue NUMERIC(12, 2) NOT NULL DEFAULT 0,
  card_revenue NUMERIC(12, 2) NOT NULL DEFAULT 0,
  cash_revenue NUMERIC(12, 2) NOT NULL DEFAULT 0,
  receipts_count INTEGER NOT NULL DEFAULT 0,
  declined_count INTEGER NOT NULL DEFAULT 0,
  pumb_callbacks_verified INTEGER NOT NULL DEFAULT 0,
  report_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  closed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sim_transfers_shift ON public.sim_transfers (shift_id);
CREATE INDEX IF NOT EXISTS idx_sim_z_reports_shift ON public.sim_z_reports (shift_id);
`;

export interface SimDbCounts {
  shifts: number;
  receipts: number;
  transactions: number;
  transfers: number;
  zReports: number;
  activityLogs: number;
}

export interface SimDbStatusResult {
  connected: boolean;
  counts: SimDbCounts;
}

export interface SimTransferItemInput {
  code: string;
  name: string;
  unit: 'шт' | '50 г';
  quantity: number;
}

export interface SimTransferInput {
  transferId: string;
  shiftId: string;
  transferNumber: string;
  fromOutlet: string;
  toOutlet: string;
  stage: string;
  reason: string;
  items: SimTransferItemInput[];
  totalUnits: number;
  totalGrams: number;
}

export interface SimZReportInput {
  zReportId: string;
  shiftId: string;
  shiftNumber: number;
  status: string;
  totalRevenue: number;
  cardRevenue: number;
  cashRevenue: number;
  receiptsCount: number;
  declinedCount: number;
  pumbCallbacksVerified: number;
  reportJson?: Record<string, unknown>;
}

const ensuredPools = new WeakSet<pg.Pool>();

export async function ensureSimRecordsSchema(): Promise<pg.Pool | null> {
  const pool = await ensureErpSchema();
  if (!pool) return null;
  if (!ensuredPools.has(pool)) {
    await pool.query(SIM_EXTRA_SCHEMA_SQL);
    ensuredPools.add(pool);
  }
  return pool;
}

async function ensureSimShiftRow(client: pg.Pool | pg.PoolClient, shiftId: string): Promise<void> {
  await client.query(
    `INSERT INTO public.erp_shifts (shift_id, employee_id, outlet_id, source, status)
     VALUES ($1, $2, $3, $4, 'OPEN')
     ON CONFLICT (shift_id) DO NOTHING`,
    [shiftId, SIM_EMPLOYEE_ID, SIM_OUTLET_ID, SIM_SOURCE]
  );
}

export async function recordSimTransfer(input: SimTransferInput): Promise<boolean> {
  if (!isValidSimShiftId(input.shiftId)) {
    throw new Error('INVALID_SIM_SHIFT_ID');
  }
  const pool = await ensureSimRecordsSchema();
  if (!pool) return false;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await ensureSimShiftRow(client, input.shiftId);
    await client.query(
      `INSERT INTO public.sim_transfers (
         transfer_id, shift_id, source, transfer_number, from_outlet, to_outlet,
         stage, reason, items_json, total_units, total_grams
       ) VALUES ($1, $2, 'simsales', $3, $4, $5, $6, $7, $8::jsonb, $9, $10)
       ON CONFLICT (transfer_id) DO NOTHING`,
      [
        input.transferId,
        input.shiftId,
        input.transferNumber,
        input.fromOutlet,
        input.toOutlet,
        input.stage,
        input.reason,
        JSON.stringify(input.items),
        Math.max(0, Math.round(input.totalUnits)),
        Math.max(0, Math.round(input.totalGrams)),
      ]
    );
    await client.query(
      `INSERT INTO public.erp_activity_logs (
         log_id, shift_id, outlet_id, employee_id, actor_type, actor_id, event_type, summary, payload_json
       ) VALUES ($1, $2, $3, $4, 'agent_cashier', $4, 'SIM_TRANSFER_CREATED', $5, $6::jsonb)`,
      [
        `simlog-tr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        input.shiftId,
        SIM_OUTLET_ID,
        SIM_EMPLOYEE_ID,
        `Симулятор: переміщення ${input.transferNumber} (${input.fromOutlet} → ${input.toOutlet}) — ${input.reason}`,
        JSON.stringify({ transferId: input.transferId, items: input.items }),
      ]
    );
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function recordSimZReport(input: SimZReportInput): Promise<boolean> {
  if (!isValidSimShiftId(input.shiftId)) {
    throw new Error('INVALID_SIM_SHIFT_ID');
  }
  const pool = await ensureSimRecordsSchema();
  if (!pool) return false;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await ensureSimShiftRow(client, input.shiftId);
    await client.query(
      `UPDATE public.erp_shifts SET status = 'CLOSED', closed_at = COALESCE(closed_at, NOW())
       WHERE shift_id = $1 AND source = 'simsales' AND outlet_id = $2 AND employee_id = $3`,
      [input.shiftId, SIM_OUTLET_ID, SIM_EMPLOYEE_ID]
    );
    await client.query(
      `INSERT INTO public.sim_z_reports (
         z_report_id, shift_id, source, shift_number, status, total_revenue,
         card_revenue, cash_revenue, receipts_count, declined_count,
         pumb_callbacks_verified, report_json, closed_at
       ) VALUES ($1, $2, 'simsales', $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, NOW())
       ON CONFLICT (z_report_id) DO UPDATE SET
         status = EXCLUDED.status,
         total_revenue = EXCLUDED.total_revenue,
         card_revenue = EXCLUDED.card_revenue,
         cash_revenue = EXCLUDED.cash_revenue,
         receipts_count = EXCLUDED.receipts_count,
         declined_count = EXCLUDED.declined_count,
         pumb_callbacks_verified = EXCLUDED.pumb_callbacks_verified,
         report_json = EXCLUDED.report_json,
         closed_at = NOW()`,
      [
        input.zReportId,
        input.shiftId,
        Math.max(1, Math.round(input.shiftNumber)),
        input.status,
        Number(input.totalRevenue.toFixed(2)),
        Number(input.cardRevenue.toFixed(2)),
        Number(input.cashRevenue.toFixed(2)),
        Math.max(0, Math.round(input.receiptsCount)),
        Math.max(0, Math.round(input.declinedCount)),
        Math.max(0, Math.round(input.pumbCallbacksVerified)),
        JSON.stringify(input.reportJson ?? {}),
      ]
    );
    await client.query(
      `INSERT INTO public.erp_activity_logs (
         log_id, shift_id, outlet_id, employee_id, actor_type, actor_id, event_type, summary, payload_json
       ) VALUES ($1, $2, $3, $4, 'agent_cashier', $4, 'SIM_Z_REPORT_CLOSED', $5, $6::jsonb)`,
      [
        `simlog-z-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        input.shiftId,
        SIM_OUTLET_ID,
        SIM_EMPLOYEE_ID,
        `Симулятор: Z-звіт зміни №${input.shiftNumber} (${input.totalRevenue.toFixed(2)} грн, чеків: ${input.receiptsCount})`,
        JSON.stringify({
          zReportId: input.zReportId,
          cardRevenue: input.cardRevenue,
          cashRevenue: input.cashRevenue,
          declinedCount: input.declinedCount,
          pumbCallbacksVerified: input.pumbCallbacksVerified,
        }),
      ]
    );
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Лише зміна симулятора. Не приймаємо від клієнта ідентифікатор робочої точки або суми для запису в ERP.
export async function closeSimTestRun(
  runId: string,
  zReport?: Omit<SimZReportInput, 'zReportId' | 'shiftId'>
) {
  const pool = await ensureSimRecordsSchema();
  if (!pool) throw new Error('TEST_DB_UNAVAILABLE');
  const shiftId = `sim-5m-${runId}`;
  const { rows } = await pool.query(
    `UPDATE public.erp_shifts SET status = 'CLOSED', closed_at = COALESCE(closed_at, NOW())
      WHERE shift_id = $1 AND source = 'simsales' AND outlet_id = $2
        AND employee_id = $3
      RETURNING shift_id`,
    [shiftId, SIM_OUTLET_ID, SIM_EMPLOYEE_ID]
  );
  if (!rows.length) throw new Error('TEST_SHIFT_NOT_FOUND');

  if (zReport) {
    await recordSimZReport({
      ...zReport,
      zReportId: `simz-${runId}`,
      shiftId,
    });
  }

  const result = await pool.query(
    `SELECT t.transaction_id, t.receipt_id, t.invoice_id, t.auth_code, t.direction,
            t.payment_method, t.amount, r.total_amount,
            (SELECT SUM(i.line_total) FROM public.erp_receipt_items i
              WHERE i.receipt_id = r.receipt_id) AS items_total
       FROM public.erp_transactions t
       FULL JOIN public.erp_receipts r ON r.receipt_id = t.receipt_id AND r.shift_id = t.shift_id
      WHERE t.shift_id = $1 OR r.shift_id = $1`,
    [shiftId]
  );
  return result.rows;
}

export async function getSimsalesDbStatus(): Promise<SimDbStatusResult> {
  const pool = await ensureSimRecordsSchema();
  if (!pool) {
    return {
      connected: false,
      counts: {
        shifts: 0,
        receipts: 0,
        transactions: 0,
        transfers: 0,
        zReports: 0,
        activityLogs: 0,
      },
    };
  }

  const [shiftsRes, receiptsRes, txRes, trRes, zRes, logsRes] = await Promise.all([
    pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM public.erp_shifts
        WHERE source = 'simsales' AND outlet_id = $1 AND employee_id = $2 AND shift_id <> $3`,
      [SIM_OUTLET_ID, SIM_EMPLOYEE_ID, SIM_DEFAULT_SHIFT_ID]
    ),
    pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM public.erp_receipts
        WHERE source = 'simsales' AND outlet_id = $1 AND employee_id = $2`,
      [SIM_OUTLET_ID, SIM_EMPLOYEE_ID]
    ),
    pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM public.erp_transactions
        WHERE outlet_id = $1 AND employee_id = $2`,
      [SIM_OUTLET_ID, SIM_EMPLOYEE_ID]
    ),
    pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM public.sim_transfers WHERE source = 'simsales'`
    ),
    pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM public.sim_z_reports WHERE source = 'simsales'`
    ),
    pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM public.erp_activity_logs
        WHERE outlet_id = $1 AND employee_id = $2`,
      [SIM_OUTLET_ID, SIM_EMPLOYEE_ID]
    ),
  ]);

  return {
    connected: true,
    counts: {
      shifts: Number(shiftsRes.rows[0]?.cnt ?? 0),
      receipts: Number(receiptsRes.rows[0]?.cnt ?? 0),
      transactions: Number(txRes.rows[0]?.cnt ?? 0),
      transfers: Number(trRes.rows[0]?.cnt ?? 0),
      zReports: Number(zRes.rows[0]?.cnt ?? 0),
      activityLogs: Number(logsRes.rows[0]?.cnt ?? 0),
    },
  };
}

export async function rollbackSimsalesData(options?: {
  mode?: 'run' | 'all_simsales';
  shiftIds?: string[];
  sinceIso?: string;
}): Promise<SimDbCounts> {
  const pool = await ensureSimRecordsSchema();
  if (!pool) throw new Error('TEST_DB_UNAVAILABLE');

  const mode = options?.mode === 'run' && options.shiftIds?.length ? 'run' : 'all_simsales';
  const validShiftIds =
    mode === 'run'
      ? Array.from(new Set((options?.shiftIds ?? []).map((id) => id.trim()).filter(isValidSimShiftId)))
      : [];

  if (mode === 'run' && validShiftIds.length === 0) {
    throw new Error('INVALID_SIM_SHIFT_ID');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let targetShiftIds: string[];
    if (mode === 'run') {
      const matchRes = await client.query<{ shift_id: string }>(
        `SELECT shift_id FROM public.erp_shifts
          WHERE shift_id = ANY($1::text[])
            AND source = 'simsales'
            AND outlet_id = $2
            AND employee_id = $3`,
        [validShiftIds, SIM_OUTLET_ID, SIM_EMPLOYEE_ID]
      );
      targetShiftIds = matchRes.rows.map((r) => r.shift_id);
    } else {
      const allRes = await client.query<{ shift_id: string }>(
        `SELECT shift_id FROM public.erp_shifts
          WHERE source = 'simsales'
            AND outlet_id = $1
            AND employee_id = $2`,
        [SIM_OUTLET_ID, SIM_EMPLOYEE_ID]
      );
      targetShiftIds = allRes.rows.map((r) => r.shift_id);
    }

    if (targetShiftIds.length === 0) {
      await client.query('COMMIT');
      return {
        shifts: 0,
        receipts: 0,
        transactions: 0,
        transfers: 0,
        zReports: 0,
        activityLogs: 0,
      };
    }

    const sinceDate =
      options?.sinceIso && !Number.isNaN(Date.parse(options.sinceIso)) ? options.sinceIso : null;

    // 1. Delete bot activity logs (scoped strictly to sim outlet/employee & target shifts)
    const delLogs = sinceDate
      ? await client.query(
          `DELETE FROM public.erp_activity_logs
            WHERE outlet_id = $1 AND employee_id = $2
              AND (shift_id = ANY($3::text[]) OR shift_id IS NULL)
              AND created_at >= $4::timestamptz`,
          [SIM_OUTLET_ID, SIM_EMPLOYEE_ID, targetShiftIds, sinceDate]
        )
      : await client.query(
          `DELETE FROM public.erp_activity_logs
            WHERE outlet_id = $1 AND employee_id = $2
              AND (shift_id = ANY($3::text[]) OR shift_id IS NULL)`,
          [SIM_OUTLET_ID, SIM_EMPLOYEE_ID, targetShiftIds]
        );

    // 2. Delete bot transactions (INFLOW, OUTFLOW, DECLINED)
    const delTx = sinceDate
      ? await client.query(
          `DELETE FROM public.erp_transactions
            WHERE outlet_id = $1 AND employee_id = $2
              AND shift_id = ANY($3::text[])
              AND occurred_at >= $4::timestamptz`,
          [SIM_OUTLET_ID, SIM_EMPLOYEE_ID, targetShiftIds, sinceDate]
        )
      : await client.query(
          `DELETE FROM public.erp_transactions
            WHERE outlet_id = $1 AND employee_id = $2
              AND shift_id = ANY($3::text[])`,
          [SIM_OUTLET_ID, SIM_EMPLOYEE_ID, targetShiftIds]
        );

    // 3. Delete bot receipts (erp_receipt_items cascade automatically)
    const delReceipts = sinceDate
      ? await client.query(
          `DELETE FROM public.erp_receipts
            WHERE source = 'simsales' AND outlet_id = $1 AND employee_id = $2
              AND shift_id = ANY($3::text[])
              AND recorded_at >= $4::timestamptz`,
          [SIM_OUTLET_ID, SIM_EMPLOYEE_ID, targetShiftIds, sinceDate]
        )
      : await client.query(
          `DELETE FROM public.erp_receipts
            WHERE source = 'simsales' AND outlet_id = $1 AND employee_id = $2
              AND shift_id = ANY($3::text[])`,
          [SIM_OUTLET_ID, SIM_EMPLOYEE_ID, targetShiftIds]
        );

    // 4. Delete bot transfers
    const delTransfers = sinceDate
      ? await client.query(
          `DELETE FROM public.sim_transfers
            WHERE source = 'simsales' AND shift_id = ANY($1::text[])
              AND created_at >= $2::timestamptz`,
          [targetShiftIds, sinceDate]
        )
      : await client.query(
          `DELETE FROM public.sim_transfers
            WHERE source = 'simsales' AND shift_id = ANY($1::text[])`,
          [targetShiftIds]
        );

    // 5. Delete bot Z-reports
    const delZReports = sinceDate
      ? await client.query(
          `DELETE FROM public.sim_z_reports
            WHERE source = 'simsales' AND shift_id = ANY($1::text[])
              AND closed_at >= $2::timestamptz`,
          [targetShiftIds, sinceDate]
        )
      : await client.query(
          `DELETE FROM public.sim_z_reports
            WHERE source = 'simsales' AND shift_id = ANY($1::text[])`,
          [targetShiftIds]
        );

    // 6. Delete non-default bot shifts only if they have no remaining child rows
    const removableShiftIds = targetShiftIds.filter((id) => id !== SIM_DEFAULT_SHIFT_ID);
    let deletedShiftsCount = 0;
    if (removableShiftIds.length > 0) {
      const delShifts = await client.query(
        `DELETE FROM public.erp_shifts s
          WHERE s.shift_id = ANY($1::text[])
            AND s.source = 'simsales'
            AND s.outlet_id = $2
            AND s.employee_id = $3
            AND NOT EXISTS (SELECT 1 FROM public.erp_receipts r WHERE r.shift_id = s.shift_id)
            AND NOT EXISTS (SELECT 1 FROM public.erp_transactions t WHERE t.shift_id = s.shift_id)
            AND NOT EXISTS (SELECT 1 FROM public.sim_transfers tr WHERE tr.shift_id = s.shift_id)
            AND NOT EXISTS (SELECT 1 FROM public.sim_z_reports z WHERE z.shift_id = s.shift_id)`,
        [removableShiftIds, SIM_OUTLET_ID, SIM_EMPLOYEE_ID]
      );
      deletedShiftsCount = delShifts.rowCount ?? 0;
    }

    await client.query('COMMIT');
    return {
      shifts: deletedShiftsCount,
      receipts: delReceipts.rowCount ?? 0,
      transactions: delTx.rowCount ?? 0,
      transfers: delTransfers.rowCount ?? 0,
      zReports: delZReports.rowCount ?? 0,
      activityLogs: delLogs.rowCount ?? 0,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
