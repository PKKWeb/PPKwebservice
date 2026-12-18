import type {
  DpsBundleChecklistItem,
  EmployeeClassId,
  RetailOutlet,
  UserProfile,
  VaultDocCategory,
  VaultDocumentRecord,
  VaultLocationId,
} from '../types/crm.ts';
import { addDaysToIso } from './fop3Accounting.ts';

export const VAULT_MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per Section 6.3
export const VAULT_PRESIGN_TTL_SECONDS = 120; // Clamped between 60 and 300s per Section 6.3

export const VAULT_ALLOWED_MIME_TYPES = new Set<string>([
  'application/pdf',
  'application/xml',
  'text/xml',
  'application/pkcs7-signature',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

export const VAULT_CATEGORY_META: Record<
  VaultDocCategory,
  {
    folderPrefix: string;
    label: string;
    shortLabel: string;
    bucketKind: 'worm' | 'operational';
    defaultLockMode: 'COMPLIANCE' | 'GOVERNANCE' | 'NONE';
    retentionDays: number;
    retentionLabel: string;
  }
> = {
  license: {
    folderPrefix: '01_legal_and_licenses',
    label: '01 · Ліцензії, 20-ОПП та реєстрація',
    shortLabel: 'Ліцензії та 20-ОПП',
    bucketKind: 'worm',
    defaultLockMode: 'GOVERNANCE',
    retentionDays: 1825,
    retentionLabel: 'Строк дії + 5 років (Governance)',
  },
  z_report: {
    folderPrefix: '02_fiscal_z_reports',
    label: '02 · Фіскальні Z-звіти ПРРО та термінали',
    shortLabel: 'Z-звіти ПРРО',
    bucketKind: 'worm',
    defaultLockMode: 'COMPLIANCE',
    retentionDays: 1825,
    retentionLabel: '5 років (WORM Compliance)',
  },
  tax_report: {
    folderPrefix: '03_tax_reports',
    label: '03 · Податкові декларації та Квитанції №2',
    shortLabel: 'Податкові звіти',
    bucketKind: 'worm',
    defaultLockMode: 'COMPLIANCE',
    retentionDays: 1825,
    retentionLabel: '5 років (WORM Compliance)',
  },
  primary_496: {
    folderPrefix: '04_primary_docs_496',
    label: '04 · Первинка Наказу № 496 та ТТН',
    shortLabel: 'Первинка № 496',
    bucketKind: 'worm',
    defaultLockMode: 'COMPLIANCE',
    retentionDays: 1825,
    retentionLabel: '5 років (WORM Compliance)',
  },
  transfer: {
    folderPrefix: '05_transfers_and_warehouse',
    label: '05 · Накладні переміщень, склад та техвтрати',
    shortLabel: 'Переміщення та склад',
    bucketKind: 'worm',
    defaultLockMode: 'GOVERNANCE',
    retentionDays: 1825,
    retentionLabel: '5 років (WORM Governance)',
  },
  bank: {
    folderPrefix: '06_bank_and_acquiring',
    label: '06 · Банківські виписки IBAN та еквайринг',
    shortLabel: 'Банк та еквайринг',
    bucketKind: 'worm',
    defaultLockMode: 'COMPLIANCE',
    retentionDays: 1825,
    retentionLabel: '5 років (WORM Compliance)',
  },
  hr: {
    folderPrefix: '07_hr_and_payroll',
    label: '07 · Кадрові документи, договори та відомості',
    shortLabel: 'Кадри (75 років)',
    bucketKind: 'worm',
    defaultLockMode: 'COMPLIANCE',
    retentionDays: 27375, // 75 years (Наказ Мін’юсту № 578/5)
    retentionLabel: '75 років (WORM Compliance)',
  },
  operational: {
    folderPrefix: '08_shift_photos',
    label: '08–10 · Фото змін, чати та CSV/P&L-експорти',
    shortLabel: 'Операційні файли',
    bucketKind: 'operational',
    defaultLockMode: 'NONE',
    retentionDays: 730,
    retentionLabel: '2 роки (Версіонування)',
  },
};

export function resolveVaultLocationId(outletOrLocation?: string | null): VaultLocationId {
  const val = (outletOrLocation ?? '').trim().toLowerCase();
  if (!val) return 'office';
  if (val === 'center' || val.includes('центр')) return 'center';
  if (val === 'tairova' || val.includes('таїров')) return 'tairova';
  if (val === 'privoz' || val.includes('привоз')) return 'privoz';
  if (val === 'warehouse' || val.includes('склад')) return 'warehouse';
  return 'office';
}

export function resolveLocationLabelFromVaultId(locationId: VaultLocationId): string {
  switch (locationId) {
    case 'center':
      return 'Точка «Центр»';
    case 'tairova':
      return 'Точка «Таїрова»';
    case 'privoz':
      return 'Точка «Привоз»';
    case 'warehouse':
      return 'Головний склад';
    case 'office':
    default:
      return 'Офіс · Усі точки';
  }
}

export function sanitizeStorageSegment(raw: string, fallback = 'doc'): string {
  const cleaned = raw
    .normalize('NFKD')
    .replace(/[^\w.\-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '');
  return cleaned ? cleaned.slice(0, 80) : fallback;
}

export function computeRetentionPolicy(
  category: VaultDocCategory,
  documentDateIso: string,
  validityEndIso?: string
): {
  bucketKind: 'worm' | 'operational';
  isWormLocked: boolean;
  wormLockMode: 'COMPLIANCE' | 'GOVERNANCE' | 'NONE';
  retentionDays: number;
  retentionUntilIso: string;
} {
  const meta = VAULT_CATEGORY_META[category];
  const anchorIso =
    category === 'license' && validityEndIso && /^\d{4}-\d{2}-\d{2}$/.test(validityEndIso)
      ? validityEndIso
      : /^\d{4}-\d{2}-\d{2}$/.test(documentDateIso)
      ? documentDateIso
      : new Date().toISOString().slice(0, 10);

  return {
    bucketKind: meta.bucketKind,
    isWormLocked: meta.bucketKind === 'worm',
    wormLockMode: meta.defaultLockMode,
    retentionDays: meta.retentionDays,
    retentionUntilIso: addDaysToIso(anchorIso, meta.retentionDays),
  };
}

/**
 * Deterministic S3 / Cloudflare R2 key taxonomy strictly matching Section 4 of
 * COMPANY_DOCUMENT_STORAGE_ARCHITECTURE.md.
 */
export function buildVaultStorageKey(params: {
  docCategory: VaultDocCategory;
  docSubtype: string;
  fopRnokpp?: string;
  documentDateIso: string;
  locationId: VaultLocationId;
  fileName: string;
  employeeId?: string;
}): string {
  const datePart = /^\d{4}-\d{2}-\d{2}$/.test(params.documentDateIso)
    ? params.documentDateIso
    : new Date().toISOString().slice(0, 10);
  const [yyyy, mm] = datePart.split('-');
  const rnokpp = sanitizeStorageSegment(params.fopRnokpp || '3374210895', '3374210895');
  const subtype = sanitizeStorageSegment(params.docSubtype || 'general', 'general');
  const safeFile = sanitizeStorageSegment(params.fileName, 'document.pdf');
  const loc = sanitizeStorageSegment(params.locationId, 'office');

  switch (params.docCategory) {
    case 'license': {
      const subFolder =
        subtype.includes('20') || subtype.includes('opp')
          ? 'form_20_opp'
          : subtype.includes('license')
          ? 'alcohol_licenses'
          : subtype.includes('prro')
          ? 'prro_devices'
          : subtype.includes('contract') || subtype.includes('lease')
          ? 'lease_and_contracts'
          : 'registration';
      return `01_legal_and_licenses/${rnokpp}/${subFolder}/${safeFile}`;
    }
    case 'z_report':
      return `02_fiscal_z_reports/${rnokpp}/${yyyy}/${mm}/${loc}/${safeFile}`;
    case 'tax_report': {
      const subFolder = subtype.includes('excise')
        ? `excise_monthly/${mm}`
        : subtype.includes('payroll')
        ? `payroll_monthly/${mm}`
        : `single_tax_quarterly/Q${Math.floor((Number(mm) - 1) / 3) + 1}`;
      return `03_tax_reports/${rnokpp}/${yyyy}/${subFolder}/${safeFile}`;
    }
    case 'primary_496': {
      const subFolder = subtype.includes('ttn')
        ? 'ttn_alcohol'
        : subtype.includes('cert')
        ? 'quality_certificates'
        : subtype.includes('export')
        ? 'form_496_exports'
        : 'supplier_invoices';
      return `04_primary_docs_496/${rnokpp}/${yyyy}/${mm}/${subFolder}/${safeFile}`;
    }
    case 'transfer': {
      const subFolder = subtype.includes('warehouse')
        ? 'warehouse_to_outlet'
        : subtype.includes('loss')
        ? 'beer_loss_acts'
        : subtype.includes('discrepancy')
        ? 'discrepancy_acts'
        : subtype.includes('inventory')
        ? 'inventories'
        : 'outlet_to_outlet';
      return `05_transfers_and_warehouse/${yyyy}/${mm}/${subFolder}/${safeFile}`;
    }
    case 'bank': {
      const subFolder = subtype.includes('acquiring')
        ? 'acquiring_registries'
        : subtype.includes('tax')
        ? 'tax_payment_orders'
        : 'iban_statements';
      return `06_bank_and_acquiring/${rnokpp}/${yyyy}/${mm}/${subFolder}/${safeFile}`;
    }
    case 'hr': {
      if (subtype.includes('sheet') || subtype.includes('payroll')) {
        return `07_hr_and_payroll/${rnokpp}/monthly_sheets/${yyyy}/${mm}/${safeFile}`;
      }
      const empDir = sanitizeStorageSegment(params.employeeId || 'general', 'general');
      return `07_hr_and_payroll/${rnokpp}/employees/${empDir}/${safeFile}`;
    }
    case 'operational':
    default: {
      if (subtype.includes('chat')) {
        return `09_chat_attachments/${loc}/${yyyy}/${mm}/${safeFile}`;
      }
      if (subtype.includes('export') || subtype.includes('template') || subtype.includes('1c')) {
        return `10_exports_and_templates/${yyyy}/${mm}/${safeFile}`;
      }
      return `08_shift_photos/${yyyy}/${mm}/${loc}/${safeFile}`;
    }
  }
}

export type VaultOperation = 'read' | 'upload' | 'verify' | 'ocr' | 'export_bundle';

export interface VaultAccessActor {
  employeeId: string;
  classId: EmployeeClassId;
  assignedOutlet?: RetailOutlet;
}

/**
 * Strict enforcement of the RBAC Matrix (Section 6.2 of COMPANY_DOCUMENT_STORAGE_ARCHITECTURE.md).
 */
export function canAccessVaultCategory(
  actor: VaultAccessActor,
  docCategory: VaultDocCategory,
  operation: VaultOperation
): boolean {
  const { classId } = actor;

  if (classId === 'owner') {
    return true;
  }

  if (classId === 'accountant') {
    switch (docCategory) {
      case 'license':
        return operation === 'read' || operation === 'upload' || operation === 'export_bundle';
      case 'z_report':
        return (
          operation === 'read' ||
          operation === 'verify' ||
          operation === 'export_bundle'
        );
      case 'tax_report':
        return (
          operation === 'read' ||
          operation === 'upload' ||
          operation === 'verify' ||
          operation === 'export_bundle'
        );
      case 'primary_496':
        return true; // full cycle + verification + OCR + export
      case 'transfer':
        return (
          operation === 'read' ||
          operation === 'verify' ||
          operation === 'export_bundle'
        );
      case 'bank':
        return operation === 'read' || operation === 'upload' || operation === 'verify';
      case 'hr':
        return operation === 'read' || operation === 'upload';
      case 'operational':
        // Accountant: only office exports/templates, not retail shift photos
        return operation === 'read' || operation === 'upload';
    }
  }

  if (classId === 'manager') {
    switch (docCategory) {
      case 'license':
        return operation === 'read';
      case 'z_report':
        return operation === 'read';
      case 'tax_report':
      case 'bank':
        return false; // Accountant & Owner only
      case 'primary_496':
        return operation === 'read' || operation === 'upload' || operation === 'ocr';
      case 'transfer':
        return operation === 'read' || operation === 'upload';
      case 'hr':
        return operation === 'read' || operation === 'upload';
      case 'operational':
        return operation === 'read' || operation === 'upload';
    }
  }

  if (classId === 'warehouse_keeper') {
    switch (docCategory) {
      case 'primary_496':
        return operation === 'read' || operation === 'upload';
      case 'transfer':
      case 'operational':
        return operation === 'read' || operation === 'upload';
      default:
        return false;
    }
  }

  // Cashier (routed strictly to own assignedOutlet)
  switch (docCategory) {
    case 'license':
      return operation === 'read' || operation === 'export_bundle';
    case 'z_report':
      return operation === 'read' || operation === 'export_bundle';
    case 'primary_496':
      return operation === 'read' || operation === 'export_bundle';
    case 'transfer':
      return operation === 'read' || operation === 'upload' || operation === 'export_bundle';
    case 'hr':
      return operation === 'read';
    case 'operational':
      return operation === 'read' || operation === 'upload';
    default:
      return false;
  }
}

export function canAccessVaultDocument(
  actor: VaultAccessActor,
  doc: Pick<
    VaultDocumentRecord,
    'docCategory' | 'locationId' | 'uploadedByEmpId' | 'entityLinks' | 'storageKey'
  >,
  operation: VaultOperation
): boolean {
  if (!canAccessVaultCategory(actor, doc.docCategory, operation)) {
    return false;
  }

  if (actor.classId === 'owner') return true;

  if (actor.classId === 'accountant') {
    if (doc.docCategory === 'operational') {
      return (
        doc.locationId === 'office' || doc.storageKey.startsWith('10_exports_and_templates/')
      );
    }
    return true;
  }

  if (actor.classId === 'warehouse_keeper') {
    return doc.locationId === 'warehouse';
  }

  if (actor.classId === 'cashier') {
    const ownLoc = resolveVaultLocationId(actor.assignedOutlet);
    if (doc.docCategory === 'hr') {
      const linkedToSelf = doc.entityLinks.some(
        (l) => l.entityType === 'employee' && l.entityId === actor.employeeId
      );
      return doc.uploadedByEmpId === actor.employeeId || linkedToSelf;
    }
    if (doc.docCategory === 'license' || doc.docCategory === 'primary_496') {
      // Outlet-scoped OR company-wide registration / main warehouse origin invoices
      return doc.locationId === ownLoc || doc.locationId === 'office';
    }
    return doc.locationId === ownLoc;
  }

  return true;
}

export function filterAccessibleVaultDocuments(
  actor: VaultAccessActor,
  docs: VaultDocumentRecord[]
): VaultDocumentRecord[] {
  return docs.filter((doc) => canAccessVaultDocument(actor, doc, 'read'));
}

export function buildDpsBundleChecklist(params: {
  locationId: VaultLocationId;
  fromIso: string;
  toIso: string;
  docs: VaultDocumentRecord[];
}): DpsBundleChecklistItem[] {
  const inPeriod = (doc: VaultDocumentRecord) =>
    doc.documentDateIso >= params.fromIso && doc.documentDateIso <= params.toIso;

  const isForLocation = (doc: VaultDocumentRecord) =>
    doc.locationId === params.locationId ||
    doc.locationId === 'office' ||
    (doc.docCategory === 'primary_496' && doc.locationId === 'warehouse');

  const licenseDocs = params.docs.filter(
    (d) =>
      d.docCategory === 'license' &&
      (d.locationId === params.locationId || d.locationId === 'office')
  );
  const primaryDocs = params.docs.filter(
    (d) => d.docCategory === 'primary_496' && isForLocation(d) && inPeriod(d)
  );
  const transferDocs = params.docs.filter(
    (d) => d.docCategory === 'transfer' && d.locationId === params.locationId && inPeriod(d)
  );
  const zReportDocs = params.docs.filter(
    (d) => d.docCategory === 'z_report' && d.locationId === params.locationId && inPeriod(d)
  );

  return [
    {
      category: 'license',
      label: '20-ОПП та алколіцензія точки',
      requiredCount: 1,
      foundCount: licenseDocs.length,
      ready: licenseDocs.length >= 1,
    },
    {
      category: 'primary_496',
      label: 'Первинні накладні Наказу № 496',
      requiredCount: 1,
      foundCount: primaryDocs.length,
      ready: primaryDocs.length >= 1,
    },
    {
      category: 'transfer',
      label: 'Внутрішні переміщення на точку',
      requiredCount: 0,
      foundCount: transferDocs.length,
      ready: true,
    },
    {
      category: 'z_report',
      label: 'Фіскальні Z-звіти ПРРО за період',
      requiredCount: 1,
      foundCount: zReportDocs.length,
      ready: zReportDocs.length >= 1,
    },
  ];
}
