import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyVaultWriteSubfolder,
  buildSaleReceiptXml,
  DocumentVaultService,
  getFolderWritePrefix,
  resolveVaultWriteSubfolder,
} from './documentVault.ts';
import type { ZReportRecord } from '../src/types/crm.ts';

test('buildSaleReceiptXml outputs well-formed XML with receipt details and items', () => {
  const xml = buildSaleReceiptXml(
    {
      receiptId: 'rec-test-1',
      receiptNumber: '№42',
      outlet: 'Точка «Центр»',
      paymentMethod: 'Картка',
      totalAmount: 155.5,
      source: 'pos',
      items: [
        { code: 'PN-0001', name: 'Пиво <Світле>', unit: 'л', unitPrice: 77.75, quantity: 2, lineTotal: 155.5 },
      ],
    },
    '3374210895'
  ).toString('utf8');

  assert.match(xml, /<FiscalSaleReceipt schema="PINTA-SALE-R2-2026">/);
  assert.match(xml, /<ReceiptNumber>№42<\/ReceiptNumber>/);
  assert.match(xml, /<TotalAmount>155\.50<\/TotalAmount>/);
  assert.match(xml, /Пиво &lt;Світле&gt;/);
  assert.match(xml, /<Source>pos<\/Source>/);
});

test('DocumentVaultService archives sales & Z-reports and creates owner verification requests', async () => {
  const prevKeys = {
    endpoint: process.env.R2_ENDPOINT,
    keyId: process.env.R2_ACCESS_KEY_ID,
    secret: process.env.R2_SECRET_ACCESS_KEY,
    accountId: process.env.R2_ACCOUNT_ID,
  };
  delete process.env.R2_ENDPOINT;
  delete process.env.R2_ACCESS_KEY_ID;
  delete process.env.R2_SECRET_ACCESS_KEY;
  delete process.env.R2_ACCOUNT_ID;

  try {
    const svc = new DocumentVaultService({ signingSecret: 'test-secret-vault-123' });
    const ensureRes = await svc.ensureBucketsAndScaffold();
    assert.equal(ensureRes.configured, false);
    assert.equal(ensureRes.wormReady, false);

    const cashier = {
      employeeId: 'emp-4',
      classId: 'cashier' as const,
      assignedOutlet: 'Точка «Центр»' as const,
      name: 'Ірина Савченко',
    };
    const owner = {
      employeeId: 'emp-1',
      classId: 'owner' as const,
      name: 'Даніїл Коваленко',
    };

    const saleRes = await svc.archiveSaleReceipt(
      {
        receiptId: 'rec-pos-100',
        receiptNumber: 'POS-100',
        outlet: 'Точка «Центр»',
        paymentMethod: 'Готівка',
        totalAmount: 240,
        source: 'pos',
        items: [{ code: 'PN-1', name: 'Снек', unit: '50 г', unitPrice: 60, quantity: 4, lineTotal: 240 }],
      },
      cashier
    );
    assert.match(saleRes.doc.storageKey, /^02_fiscal_z_reports\/test\/3374210895\/\d{4}\/\d{2}\/center\/sales\/SALE_/);

    const simSaleRes = await svc.archiveSaleReceipt(
      {
        receiptId: 'rec-sim-200',
        receiptNumber: 'SIM-200',
        outlet: 'Точка «Центр»',
        paymentMethod: 'Картка',
        totalAmount: 99,
        source: 'simsales',
        items: [{ code: 'PN-2', name: 'Пляшка', unit: 'шт', unitPrice: 99, quantity: 1, lineTotal: 99 }],
      },
      cashier
    );
    assert.ok(simSaleRes.doc.tags.includes('simsales'));

    const zRec: ZReportRecord = {
      id: 'z-test-900',
      outlet: 'Точка «Центр»',
      fopRnokpp: '3374210895',
      katottgCode: 'UA51100270010076757',
      prroFiscalNumber: '4000812401',
      fiscalZNumber: 'Z-20261223-0900',
      shiftDateIso: '2026-12-23',
      openedAtIso: '2026-12-23T09:00:00.000Z',
      closedAtIso: '2026-12-23T21:00:00.000Z',
      closedByEmployeeId: 'emp-4',
      closedByName: 'Ірина Савченко',
      receiptsCount: 1,
      returnsCount: 0,
      cashSalesGross: 240,
      cardTerminalGross: 0,
      totalSalesGross: 240,
      returnsCashGross: 0,
      returnsCardGross: 0,
      totalReturnsGross: 0,
      exciseSalesGross: 0,
      exciseBaseAmount: 0,
      exciseTax5Amount: 0,
      nonExciseSalesGross: 240,
      singleTaxIncomeBase: 240,
      vatAmount: 0,
      serviceInCash: 0,
      serviceOutCash: 0,
      offlineModeUsed: false,
      offlineHoursInShift: 0,
      reconciliationStatus: 'reconciled',
      payloadSha256: 'abc123',
      retentionUntilIso: '2031-12-23',
      immutable: true,
    };
    const zDoc = await svc.archiveZReport(zRec, cashier);
    assert.match(zDoc.storageKey, /^02_fiscal_z_reports\/test\/3374210895\/2026\/12\/center\/Z_2026-12-23_4000812401_Z-20261223-0900\.xml$/);

    const listBefore = await svc.listVerificationRequests(owner, 'pending');
    const saleReq = listBefore.requests.find((r) => r.documentId === saleRes.doc.id);
    const zReq = listBefore.requests.find((r) => r.documentId === zDoc.id);
    const simReq = listBefore.requests.find((r) => r.documentId === simSaleRes.doc.id);
    assert.ok(saleReq && zReq && simReq, 'all new sales, Z-reports and simsales records must create owner verification requests');

    await assert.rejects(
      () =>
        svc.resolveVerificationRequest({
          requestId: zReq.id,
          decision: 'approved',
          actor: cashier,
        }),
      /Власник/
    );

    const resolved = await svc.resolveVerificationRequest({
      requestId: zReq.id,
      decision: 'approved',
      actor: owner,
    });
    assert.equal(resolved.request.status, 'approved');
    assert.equal(resolved.document.verificationStatus, 'approved_by_owner');

    const cleared = svc.clearSimsalesVerificationRequests();
    assert.equal(cleared, 1);
    const listAfter = await svc.listVerificationRequests(owner, 'pending');
    assert.ok(listAfter.requests.some((r) => r.id === saleReq.id));
    assert.ok(!listAfter.requests.some((r) => r.id === simReq.id));
  } finally {
    if (prevKeys.endpoint === undefined) delete process.env.R2_ENDPOINT;
    else process.env.R2_ENDPOINT = prevKeys.endpoint;
    if (prevKeys.keyId === undefined) delete process.env.R2_ACCESS_KEY_ID;
    else process.env.R2_ACCESS_KEY_ID = prevKeys.keyId;
    if (prevKeys.secret === undefined) delete process.env.R2_SECRET_ACCESS_KEY;
    else process.env.R2_SECRET_ACCESS_KEY = prevKeys.secret;
    if (prevKeys.accountId === undefined) delete process.env.R2_ACCOUNT_ID;
    else process.env.R2_ACCOUNT_ID = prevKeys.accountId;
  }
});

test('R2 write subfolder defaults to test/ across every folder and can be switched to root', async () => {
  const prevSubfolder = process.env.R2_WRITE_SUBFOLDER;
  delete process.env.R2_WRITE_SUBFOLDER;

  try {
    assert.equal(resolveVaultWriteSubfolder(), 'test');
    assert.equal(
      applyVaultWriteSubfolder('02_fiscal_z_reports/3374210895/2026/12/center/Z_1.xml'),
      '02_fiscal_z_reports/test/3374210895/2026/12/center/Z_1.xml'
    );
    // Idempotent when already prefixed
    assert.equal(
      applyVaultWriteSubfolder('02_fiscal_z_reports/test/3374210895/2026/12/center/Z_1.xml'),
      '02_fiscal_z_reports/test/3374210895/2026/12/center/Z_1.xml'
    );
    assert.equal(getFolderWritePrefix('04_primary_docs_496'), '04_primary_docs_496/test');

    const svc = new DocumentVaultService({ signingSecret: 'test-secret-subfolder-456' });
    const status = await svc.getStatus();
    assert.equal(status.writeSubfolder, 'test');

    const syncRes = await svc.syncMissingDocumentsToR2({
      employeeId: 'emp-1',
      classId: 'owner',
      name: 'Даніїл Коваленко',
    });
    assert.match(syncRes.logKey, /^00_system_logs\/test\/\d{4}\/\d{2}\/\d{2}\/r2_sync_/);

    const folders = await svc.listFolders({ employeeId: 'emp-1', classId: 'owner' });
    assert.equal(folders.length, 11);
    for (const folder of folders) {
      if (folder.folderPrefix === '00_system_logs') {
        assert.equal(folder.manifestKey, '00_system_logs/test/r2_manifest.json');
        assert.equal(folder.logPrefix, '00_system_logs/test/');
      } else {
        assert.equal(folder.manifestKey, `${folder.folderPrefix}/test/_folder_index.json`);
        assert.equal(folder.logPrefix, `${folder.folderPrefix}/test/_activity_logs/`);
      }
    }

    process.env.R2_WRITE_SUBFOLDER = 'prod';
    assert.equal(resolveVaultWriteSubfolder(), '');
    assert.equal(
      applyVaultWriteSubfolder('02_fiscal_z_reports/3374210895/2026/12/center/Z_1.xml'),
      '02_fiscal_z_reports/3374210895/2026/12/center/Z_1.xml'
    );
    assert.equal(getFolderWritePrefix('04_primary_docs_496'), '04_primary_docs_496');
  } finally {
    if (prevSubfolder === undefined) delete process.env.R2_WRITE_SUBFOLDER;
    else process.env.R2_WRITE_SUBFOLDER = prevSubfolder;
  }
});
