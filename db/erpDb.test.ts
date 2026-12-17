import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ERP_EMPLOYEE_SEEDS,
  ERP_OUTLET_SEEDS,
  ERP_SCHEMA_SQL,
  mapCrmProductToCatalogCode,
  resolveEmployeeId,
  resolveOutletId,
  resolveOutletName,
} from './erpDb';

test('ERP PostgreSQL schema defines linked PKs and FKs across outlets, employees, shifts, receipts, transactions, and logs', () => {
  assert.ok(ERP_SCHEMA_SQL.includes('CREATE TABLE IF NOT EXISTS public.erp_receipts'));
  assert.ok(ERP_SCHEMA_SQL.includes('receipt_id TEXT PRIMARY KEY'));
  assert.ok(ERP_SCHEMA_SQL.includes('CREATE TABLE IF NOT EXISTS public.erp_receipt_items'));
  assert.ok(ERP_SCHEMA_SQL.includes('REFERENCES public.erp_receipts(receipt_id)'));
  assert.ok(ERP_SCHEMA_SQL.includes('REFERENCES public.catalog_products(code)'));
  assert.ok(ERP_SCHEMA_SQL.includes('CREATE TABLE IF NOT EXISTS public.erp_transactions'));
  assert.ok(ERP_SCHEMA_SQL.includes('transaction_id TEXT PRIMARY KEY'));
  assert.ok(ERP_SCHEMA_SQL.includes('CREATE TABLE IF NOT EXISTS public.erp_activity_logs'));
  assert.ok(ERP_SCHEMA_SQL.includes('log_id TEXT PRIMARY KEY'));
});

test('ERP outlet, employee, and CRM-to-catalog mappers resolve deterministic IDs', () => {
  assert.ok(ERP_OUTLET_SEEDS.some((o) => o.outletId === 'outlet-center'));
  assert.ok(ERP_EMPLOYEE_SEEDS.some((e) => e.employeeId === 'sim-cashier-kestrel'));

  assert.equal(resolveOutletId('Точка «Таїрова»'), 'outlet-tairova');
  assert.equal(resolveOutletId('Симулятор /simsales'), 'sim-cyberdeck');
  assert.equal(resolveOutletName('outlet-privoz'), 'Точка «Привоз»');

  assert.equal(resolveEmployeeId('emp-4'), 'emp-4');
  assert.equal(resolveEmployeeId('unknown'), 'emp-1');

  assert.equal(mapCrmProductToCatalogCode('prod-1'), 'PN-0001');
  assert.equal(mapCrmProductToCatalogCode('pn-0421'), 'PN-0421');
  assert.equal(mapCrmProductToCatalogCode('custom-id'), null);
});
