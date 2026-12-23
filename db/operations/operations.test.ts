import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type pg from 'pg';
import type { VaultDocumentRecord, VaultOcrExtractedData } from '../../src/types/crm.ts';
import { countHistory, ensureInventory, parseCount, postCount } from './inventory.ts';
import { claim, enqueue, ensureQueue, finishJob, listJobs, parseBatch, releaseJob } from './queue.ts';
import { canScan, processNext } from './runner.ts';

const input = {
  requestId: randomUUID(), productId: 'prod-1', productName: "Пиво 'Склад'", unit: 'л' as const,
  expected: 10.055, actual: 9.8, revision: 0,
};
const actor = { employeeId: 'emp-test', classId: 'owner' as const, name: 'Тест' };
const ocr: VaultOcrExtractedData = {
  engine: 'gemini_vision', documentNumber: 'NEW', confidencePct: 98, rawSummary: 'Тест',
  uktzedCodes: [], hasExciseGoods: false, extractedAtIso: new Date().toISOString(),
};

test('Inventory rejects forged identity, extra fields and malformed counts', () => {
  assert.deepEqual(parseCount(input), input);
  for (const patch of [{ actual: -1 }, { actual: 1.0001 }, { actual: '' }, { actual: Infinity },
    { unit: 'box' }, { revision: 2.5 }, { requestId: 'x' }, { employeeId: 'other' },
    { delta: 500 }, { productId: '' }, { actual: 1e9 }]) {
    assert.throws(() => parseCount({ ...input, ...patch }));
  }
});

test('Queue enforces batch limits, UUIDs, deduplication and document access', () => {
  const id = randomUUID();
  assert.deepEqual(parseBatch({ ids: [id, id.toUpperCase()] }), [id]);
  for (const body of [{ ids: [null] }, { ids: [] }, { ids: [id], classId: 'owner' },
    { ids: Array(21).fill(id) }, { ids: ['x'] }]) assert.throws(() => parseBatch(body));
  const doc = { mimeType: 'image/png', docCategory: 'primary_496', sizeBytes: 123 } as VaultDocumentRecord;
  assert.equal(canScan(actor, doc), true);
  assert.equal(canScan({ ...actor, classId: 'cashier' }, doc), false);
  assert.equal(canScan(actor, { ...doc, sizeBytes: 16 * 1024 * 1024 }), false);
  assert.equal(canScan(actor, { ...doc, mimeType: 'text/html' }), false);
});

// Test-only opt-in. This file never connects to DATABASE_URL, including in CI.
test('PostgreSQL transactions in memory', { skip: process.env.PPK_TEST_PGLITE !== '1' }, async (t) => {
  const require = createRequire(import.meta.url);
  const { PGlite } = require('@electric-sql/pglite');
  const { pgcrypto } = require('@electric-sql/pglite/contrib/pgcrypto');
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(async () => { await db.close(); });
  const client = {
    query: (sql: string, params?: unknown[]) =>
      !params && sql.includes('CREATE TABLE') ? db.exec(sql) : db.query(sql, params),
    release() {},
  };
  const pool = { ...client, connect: async () => client } as unknown as pg.Pool;
  const vaultSchema = readFileSync(new URL('../documentVaultDb.ts', import.meta.url), 'utf8')
    .split('export const DOCUMENT_VAULT_SCHEMA_SQL = `')[1].split('`;')[0];
  await db.exec(vaultSchema);
  await ensureInventory(pool);
  await ensureQueue(pool);
  const insertDoc = async () => {
    const id = randomUUID();
    await db.query(`INSERT INTO public.company_documents
      (id,doc_category,doc_subtype,title,document_number,document_date,storage_key,storage_bucket,
       mime_type,size_bytes,sha256_checksum,retention_until,uploaded_by_emp_id,ocr_status)
      VALUES ($1,'primary_496','invoice','Тест','KEEP',current_date,$2,'test','image/jpeg',123,
              repeat('a',64),current_date,'emp-test','pending')`, [id, 'test/' + id]);
    return id;
  };

  await t.test('Warehouse schema coexists with the 1000-SKU seed and repeated migrations', async () => {
    const seed = readFileSync(new URL('../beer_catalog_1000.sql', import.meta.url), 'utf8');
    await db.exec(seed);
    await db.exec(seed);
    const { rows } = await db.query('SELECT count(*)::int AS n, count(DISTINCT barcode)::int AS codes FROM public.catalog_products');
    assert.deepEqual(rows, [{ n: 1000, codes: 1000 }]);
    await ensureInventory(pool);
    await ensureQueue(pool);
  });

  await t.test('Shortage, overage, zero, duplicate retry and stale revision', async () => {
    const first = await postCount(pool, actor.employeeId, input);
    assert.equal(first.act.delta, -0.255);
    assert.equal(first.act.revision, 1);
    assert.equal(first.act.employeeId, actor.employeeId);
    assert.equal((await postCount(pool, actor.employeeId, input)).replay, true);
    await assert.rejects(postCount(pool, 'other', input), { statusCode: 409 });
    await assert.rejects(postCount(pool, actor.employeeId, { ...input, actual: 5 }), { statusCode: 409 });
    await assert.rejects(postCount(pool, actor.employeeId, { ...input, requestId: randomUUID() }), { statusCode: 409 });
    const next = await postCount(pool, actor.employeeId, { ...input, requestId: randomUUID(),
      revision: 1, expected: 9.8, actual: 11 });
    assert.equal(next.act.delta, 1.2);
    await postCount(pool, actor.employeeId, { ...input, requestId: randomUUID(), revision: 2, actual: 0 });
    assert.deepEqual((await countHistory(pool, input.productId)).map((a) => a.revision), [3, 2, 1]);
    assert.equal((await countHistory(pool))[0].actual, 0);
    await assert.rejects(postCount(pool, actor.employeeId, input), { statusCode: 409 });
  });

  await t.test('One job per document, scoped claims, no metadata overwrite and one audit row', async () => {
    const id = await insertDoc();
    assert.equal(await enqueue(pool, actor.employeeId, [id]), 1);
    assert.equal(await enqueue(pool, actor.employeeId, [id]), 0);
    assert.equal(await claim(pool, 'someone-else'), undefined);
    const lease = await claim(pool, actor.employeeId);
    assert.ok(lease);
    assert.equal(await claim(pool), undefined);
    assert.equal(await finishJob(pool, lease, actor, { text: 'OCR', extracted: ocr }), true);
    assert.equal(await finishJob(pool, lease, actor, { text: 'duplicate', extracted: ocr }), false);
    assert.equal(await enqueue(pool, actor.employeeId, [id]), 0);
    const record = await db.query('SELECT document_number, ocr_text FROM public.company_documents WHERE id=$1', [id]);
    assert.deepEqual(record.rows, [{ document_number: 'KEEP', ocr_text: 'OCR' }]);
    assert.equal((await db.query('SELECT * FROM public.document_audit_log WHERE document_id=$1', [id])).rows.length, 1);
    assert.equal((await listJobs(pool, actor.employeeId))[0].state, 'done');
  });

  await t.test('Expired worker cannot publish, retry delay and final failure survive restart', async () => {
    const id = await insertDoc();
    await enqueue(pool, 'retry', [id]);
    const old = await claim(pool);
    assert.ok(old);
    const expire = () => db.query("UPDATE public.vault_ocr_jobs SET lease_until=now()-interval '1 second' WHERE document_id=$1", [id]);
    await expire();
    const reclaimed = await claim(pool);
    assert.ok(reclaimed);
    assert.notEqual(reclaimed.token, old.token);
    assert.equal(await finishJob(pool, old, actor, { text: 'old', extracted: ocr }), false);
    await releaseJob(pool, reclaimed);
    assert.equal(await claim(pool), undefined);
    await db.query('UPDATE public.vault_ocr_jobs SET available_at=now() WHERE document_id=$1', [id]);
    assert.ok(await claim(pool));
    await expire();
    assert.equal(await claim(pool), undefined);
    const [job] = await listJobs(pool, 'retry');
    assert.equal(job.attempts, 3);
    assert.equal(job.state, 'failed');
  });

  await t.test('An audit error rolls back both OCR result and job completion', async () => {
    const id = await insertDoc();
    await enqueue(pool, 'atomic', [id]);
    const lease = await claim(pool);
    assert.ok(lease);
    await db.exec("ALTER TABLE public.document_audit_log ADD CONSTRAINT test_failure CHECK (actor_employee_id <> 'atomic')");
    await assert.rejects(finishJob(pool, lease, actor, { text: 'OCR', extracted: ocr }));
    assert.equal((await listJobs(pool, 'atomic'))[0].state, 'running');
    assert.equal((await db.query('SELECT ocr_status FROM public.company_documents WHERE id=$1', [id])).rows[0].ocr_status, 'pending');
    await releaseJob(pool, lease, true);
  });

  await t.test('Worker saves a scan via the queue callback, not the business fields', async () => {
    const id = await insertDoc();
    await enqueue(pool, actor.employeeId, [id]);
    const auth = { getEmployeeById: () => ({ ...actor, fullName: actor.name }) } as unknown as Parameters<typeof processNext>[1];
    const vault = {
      readQueueDocuments: async () => [{ id, mimeType: 'image/png', sizeBytes: 20, docCategory: 'primary_496' }],
      runOcrExtraction: async (_id: string, _actor: unknown, _ip: unknown,
        options: { queued: { save: (text: string, data: VaultOcrExtractedData) => Promise<boolean> } }) => {
        await options.queued.save('Test scan', ocr);
      },
    } as unknown as Parameters<typeof processNext>[2];
    await processNext(pool, auth, vault, actor.employeeId);
    const { rows } = await db.query('SELECT document_number, ocr_text FROM public.company_documents WHERE id=$1', [id]);
    assert.deepEqual(rows, [{ document_number: 'KEEP', ocr_text: 'Test scan' }]);
  });

  await t.test('Manual OCR wins when a batch is still processing', async () => {
    const id = await insertDoc();
    await enqueue(pool, 'manual', [id]);
    const lease = await claim(pool, 'manual');
    assert.ok(lease);
    await db.query("UPDATE public.company_documents SET ocr_status='completed', ocr_text='manual' WHERE id=$1", [id]);
    assert.equal(await finishJob(pool, lease, actor, { text: 'batch', extracted: ocr }), false);
    assert.equal((await db.query('SELECT ocr_text FROM public.company_documents WHERE id=$1', [id])).rows[0].ocr_text, 'manual');
    assert.equal((await listJobs(pool, 'manual'))[0].state, 'done');
  });

  await t.test('Access revoked before processing prevents extraction', async () => {
    const id = await insertDoc();
    await enqueue(pool, 'former', [id]);
    const auth = { getEmployeeById: () => null } as unknown as Parameters<typeof processNext>[1];
    const vault = { readQueueDocuments: async () => [{ id }] } as unknown as Parameters<typeof processNext>[2];
    await processNext(pool, auth, vault, 'former');
    assert.equal((await listJobs(pool, 'former'))[0].state, 'failed');
  });
});
