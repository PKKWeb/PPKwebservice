import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDpsBundleChecklist,
  buildVaultStorageKey,
  canAccessVaultCategory,
  canAccessVaultDocument,
  computeRetentionPolicy,
  filterAccessibleVaultDocuments,
  resolveVaultLocationId,
  type VaultAccessActor,
} from './documentVaultLogic.ts';
import type { VaultDocumentRecord } from '../types/crm.ts';

test('buildVaultStorageKey builds deterministic Section 4 R2 key taxonomy for all 8 categories', () => {
  assert.equal(
    buildVaultStorageKey({
      docCategory: 'license',
      docSubtype: 'alcohol_license',
      fopRnokpp: '3374210895',
      documentDateIso: '2026-03-01',
      locationId: 'center',
      fileName: 'license_center.pdf',
    }),
    '01_legal_and_licenses/3374210895/alcohol_licenses/license_center.pdf'
  );

  assert.equal(
    buildVaultStorageKey({
      docCategory: 'z_report',
      docSubtype: 'prro_z_report',
      fopRnokpp: '3374210895',
      documentDateIso: '2026-03-11',
      locationId: 'tairova',
      fileName: 'Z-02-0148.xml',
    }),
    '02_fiscal_z_reports/3374210895/2026/03/tairova/Z-02-0148.xml'
  );

  assert.equal(
    buildVaultStorageKey({
      docCategory: 'tax_report',
      docSubtype: 'excise_monthly',
      fopRnokpp: '3374210895',
      documentDateIso: '2026-04-15',
      locationId: 'office',
      fileName: 'F0209510.xml',
    }),
    '03_tax_reports/3374210895/2026/excise_monthly/04/F0209510.xml'
  );

  assert.equal(
    buildVaultStorageKey({
      docCategory: 'primary_496',
      docSubtype: 'ttn_alcohol',
      fopRnokpp: '3374210895',
      documentDateIso: '2026-03-10',
      locationId: 'warehouse',
      fileName: 'TTN-4410.pdf',
    }),
    '04_primary_docs_496/3374210895/2026/03/ttn_alcohol/TTN-4410.pdf'
  );

  assert.equal(
    buildVaultStorageKey({
      docCategory: 'transfer',
      docSubtype: 'outlet_to_outlet',
      documentDateIso: '2026-03-11',
      locationId: 'center',
      fileName: 'PM-101.xml',
    }),
    '05_transfers_and_warehouse/2026/03/outlet_to_outlet/PM-101.xml'
  );

  assert.equal(
    buildVaultStorageKey({
      docCategory: 'bank',
      docSubtype: 'iban_statement',
      fopRnokpp: '3374210895',
      documentDateIso: '2026-03-11',
      locationId: 'office',
      fileName: 'iban_2026_03.csv',
    }),
    '06_bank_and_acquiring/3374210895/2026/03/iban_statements/iban_2026_03.csv'
  );

  assert.equal(
    buildVaultStorageKey({
      docCategory: 'hr',
      docSubtype: 'employment_contract',
      fopRnokpp: '3374210895',
      documentDateIso: '2026-03-01',
      locationId: 'center',
      employeeId: 'emp-4',
      fileName: 'contract_emp4.pdf',
    }),
    '07_hr_and_payroll/3374210895/employees/emp-4/contract_emp4.pdf'
  );

  assert.equal(
    buildVaultStorageKey({
      docCategory: 'operational',
      docSubtype: 'shift_photo',
      documentDateIso: '2026-03-11',
      locationId: 'privoz',
      fileName: 'tap_check.jpg',
    }),
    '08_shift_photos/2026/03/privoz/tap_check.jpg'
  );
});

test('computeRetentionPolicy applies 5-year WORM, 75-year HR, and 2-year operational retention', () => {
  const zPol = computeRetentionPolicy('z_report', '2026-03-11');
  assert.equal(zPol.bucketKind, 'worm');
  assert.equal(zPol.isWormLocked, true);
  assert.equal(zPol.wormLockMode, 'COMPLIANCE');
  assert.equal(zPol.retentionDays, 1825);

  const hrPol = computeRetentionPolicy('hr', '2026-03-11');
  assert.equal(hrPol.bucketKind, 'worm');
  assert.equal(hrPol.isWormLocked, true);
  assert.equal(hrPol.wormLockMode, 'COMPLIANCE');
  assert.equal(hrPol.retentionDays, 27375);

  const licPol = computeRetentionPolicy('license', '2025-01-01', '2027-01-01');
  assert.equal(licPol.retentionUntilIso > '2031-12-01', true);

  const opsPol = computeRetentionPolicy('operational', '2026-03-11');
  assert.equal(opsPol.bucketKind, 'operational');
  assert.equal(opsPol.isWormLocked, false);
  assert.equal(opsPol.wormLockMode, 'NONE');
  assert.equal(opsPol.retentionDays, 730);
});

test('Section 6.2 RBAC Matrix isolates Cashier outlet, blocks Manager from taxes/bank, and isolates Accountant from retail shift photos', () => {
  const owner: VaultAccessActor = { employeeId: 'emp-1', classId: 'owner' };
  const manager: VaultAccessActor = { employeeId: 'emp-2', classId: 'manager' };
  const warehouse: VaultAccessActor = { employeeId: 'emp-3', classId: 'warehouse_keeper' };
  const accountant: VaultAccessActor = { employeeId: 'emp-5', classId: 'accountant' };
  const centerCashier: VaultAccessActor = {
    employeeId: 'emp-4',
    classId: 'cashier',
    assignedOutlet: 'Точка «Центр»',
  };

  assert.equal(resolveVaultLocationId('Точка «Центр»'), 'center');
  assert.equal(resolveVaultLocationId('Точка «Таїрова»'), 'tairova');
  assert.equal(resolveVaultLocationId('Точка «Привоз»'), 'privoz');

  assert.equal(canAccessVaultCategory(owner, 'tax_report', 'verify'), true);
  assert.equal(canAccessVaultCategory(accountant, 'tax_report', 'upload'), true);
  assert.equal(canAccessVaultCategory(manager, 'tax_report', 'read'), false);
  assert.equal(canAccessVaultCategory(manager, 'bank', 'read'), false);
  assert.equal(canAccessVaultCategory(warehouse, 'z_report', 'read'), false);
  assert.equal(canAccessVaultCategory(warehouse, 'license', 'read'), false);
  assert.equal(canAccessVaultCategory(centerCashier, 'z_report', 'export_bundle'), true);
  assert.equal(canAccessVaultCategory(centerCashier, 'tax_report', 'read'), false);

  const sampleDocs: VaultDocumentRecord[] = [
    {
      id: 'd-z-center',
      docCategory: 'z_report',
      docSubtype: 'prro_z_report',
      title: 'Z-звіт Центр',
      documentDateIso: '2026-03-10',
      locationId: 'center',
      storageBucket: 'pinta-docs-worm',
      storageKey: '02_fiscal_z_reports/3374210895/2026/03/center/z1.xml',
      mimeType: 'application/xml',
      sizeBytes: 1200,
      sha256Checksum: 'a'.repeat(64),
      isWormLocked: true,
      wormLockMode: 'COMPLIANCE',
      retentionUntilIso: '2031-03-10',
      verificationStatus: 'uploaded',
      ocrStatus: 'completed',
      tags: [],
      uploadedByEmpId: 'emp-4',
      entityLinks: [],
      createdAtIso: '2026-03-10T20:00:00.000Z',
    },
    {
      id: 'd-z-tairova',
      docCategory: 'z_report',
      docSubtype: 'prro_z_report',
      title: 'Z-звіт Таїрова',
      documentDateIso: '2026-03-10',
      locationId: 'tairova',
      storageBucket: 'pinta-docs-worm',
      storageKey: '02_fiscal_z_reports/3374210895/2026/03/tairova/z2.xml',
      mimeType: 'application/xml',
      sizeBytes: 1200,
      sha256Checksum: 'b'.repeat(64),
      isWormLocked: true,
      wormLockMode: 'COMPLIANCE',
      retentionUntilIso: '2031-03-10',
      verificationStatus: 'uploaded',
      ocrStatus: 'completed',
      tags: [],
      uploadedByEmpId: 'emp-6',
      entityLinks: [],
      createdAtIso: '2026-03-10T20:00:00.000Z',
    },
    {
      id: 'd-hr-other',
      docCategory: 'hr',
      docSubtype: 'employment_contract',
      title: 'Договір emp-6',
      documentDateIso: '2026-01-10',
      locationId: 'tairova',
      storageBucket: 'pinta-docs-worm',
      storageKey: '07_hr_and_payroll/3374210895/employees/emp-6/contract.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 5000,
      sha256Checksum: 'c'.repeat(64),
      isWormLocked: true,
      wormLockMode: 'COMPLIANCE',
      retentionUntilIso: '2101-01-10',
      verificationStatus: 'uploaded',
      ocrStatus: 'not_required',
      tags: [],
      uploadedByEmpId: 'emp-5',
      entityLinks: [{ entityType: 'employee', entityId: 'emp-6', relationRole: 'primary' }],
      createdAtIso: '2026-01-10T10:00:00.000Z',
    },
    {
      id: 'd-hr-self',
      docCategory: 'hr',
      docSubtype: 'employment_contract',
      title: 'Договір emp-4',
      documentDateIso: '2026-01-10',
      locationId: 'center',
      storageBucket: 'pinta-docs-worm',
      storageKey: '07_hr_and_payroll/3374210895/employees/emp-4/contract.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 5000,
      sha256Checksum: 'd'.repeat(64),
      isWormLocked: true,
      wormLockMode: 'COMPLIANCE',
      retentionUntilIso: '2101-01-10',
      verificationStatus: 'uploaded',
      ocrStatus: 'not_required',
      tags: [],
      uploadedByEmpId: 'emp-5',
      entityLinks: [{ entityType: 'employee', entityId: 'emp-4', relationRole: 'primary' }],
      createdAtIso: '2026-01-10T10:00:00.000Z',
    },
    {
      id: 'd-shift-photo',
      docCategory: 'operational',
      docSubtype: 'shift_photo',
      title: 'Фото зміни Центр',
      documentDateIso: '2026-03-10',
      locationId: 'center',
      storageBucket: 'pinta-docs-operational',
      storageKey: '08_shift_photos/2026/03/center/photo.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 8000,
      sha256Checksum: 'e'.repeat(64),
      isWormLocked: false,
      wormLockMode: 'NONE',
      retentionUntilIso: '2028-03-10',
      verificationStatus: 'uploaded',
      ocrStatus: 'not_required',
      tags: [],
      uploadedByEmpId: 'emp-4',
      entityLinks: [],
      createdAtIso: '2026-03-10T21:00:00.000Z',
    },
  ];

  const centerVisible = filterAccessibleVaultDocuments(centerCashier, sampleDocs).map((d) => d.id);
  assert.deepEqual(centerVisible, ['d-z-center', 'd-hr-self', 'd-shift-photo']);

  const accVisible = filterAccessibleVaultDocuments(accountant, sampleDocs).map((d) => d.id);
  assert.equal(accVisible.includes('d-shift-photo'), false);
  assert.equal(accVisible.includes('d-z-center'), true);
  assert.equal(accVisible.includes('d-z-tairova'), true);

  assert.equal(canAccessVaultDocument(centerCashier, sampleDocs[1], 'read'), false);

  const checklist = buildDpsBundleChecklist({
    locationId: 'center',
    fromIso: '2026-03-01',
    toIso: '2026-03-31',
    docs: sampleDocs,
  });
  const zCheck = checklist.find((c) => c.category === 'z_report');
  assert.equal(zCheck?.foundCount, 1);
  assert.equal(zCheck?.ready, true);
});
