import { ensureErpSchema } from './erpDb.ts';

// Лише зміна симулятора. Не приймаємо від клієнта ідентифікатор робочої точки або суми.
export async function closeSimTestRun(runId: string) {
  const pool = await ensureErpSchema();
  if (!pool) throw new Error('TEST_DB_UNAVAILABLE');
  const shiftId = `sim-5m-${runId}`;
  const { rows } = await pool.query(
    `UPDATE public.erp_shifts SET status = 'CLOSED', closed_at = COALESCE(closed_at, NOW())
      WHERE shift_id = $1 AND source = 'simsales' AND outlet_id = 'sim-cyberdeck'
        AND employee_id = 'sim-cashier-kestrel'
      RETURNING shift_id`,
    [shiftId]
  );
  if (!rows.length) throw new Error('TEST_SHIFT_NOT_FOUND');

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
