import crypto from 'node:crypto';
import zlib from 'node:zlib';
import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { GoogleGenAI } from '@google/genai';
import {
  appendVaultAuditLogPg,
  ensureDocumentVaultSchema,
  insertVaultDocumentPg,
  listVaultAuditLogsPg,
  listVaultDocumentsPg,
  updateVaultDocumentOcrPg,
  updateVaultDocumentVerificationPg,
} from '../db/documentVaultDb.ts';
import { resolveDatabaseUrl } from '../db/uploadCatalog.ts';
import {
  isGeminiAuthFailure,
  markGeminiAuthRejected,
  resolveApiKey,
} from './geminiConfig.ts';
import {
  buildDpsBundleChecklist,
  buildVaultStorageKey,
  canAccessVaultDocument,
  computeRetentionPolicy,
  filterAccessibleVaultDocuments,
  isSupportedOcrMimeType,
  normalizeVaultOcrFields,
  OCR_MAX_INLINE_BYTES,
  OCR_MULTIMODAL_MIMES,
  resolveLocationLabelFromVaultId,
  resolveVaultLocationId,
  VAULT_ALLOWED_MIME_TYPES,
  VAULT_MAX_FILE_BYTES,
  VAULT_PRESIGN_TTL_SECONDS,
  type VaultAccessActor,
} from '../src/utils/documentVaultLogic.ts';
import {
  DEFAULT_FOP_ENTITY_CONFIG,
  SEED_FORM496_DOCS,
  SEED_TRADE_LOCATIONS,
  SEED_Z_REPORTS,
} from '../src/data/fop3SeedData.ts';
import { SEED_STORE_TRANSFERS } from '../src/data/seedData.ts';
import type {
  DpsBundleChecklistItem,
  EmployeeClassId,
  StoreTransfer,
  VaultAuditAction,
  VaultAuditLogEntry,
  VaultBucketEnsureResult,
  VaultDocCategory,
  VaultDocumentRecord,
  VaultFolderSummary,
  VaultLocationId,
  VaultOcrExtractedData,
  VaultStatusInfo,
  VaultSyncR2Result,
  VaultVerificationRequest,
  VaultVerificationStatus,
  ZReportRecord,
} from '../src/types/crm.ts';

interface VaultFolderMetaDef {
  folderPrefix: string;
  label: string;
  category: VaultDocCategory | 'system';
  bucketKind: 'worm' | 'operational';
}

const VAULT_FOLDER_REGISTRY: VaultFolderMetaDef[] = [
  {
    folderPrefix: '00_system_logs',
    label: '00 · Системні журнали та маніфести R2',
    category: 'system',
    bucketKind: 'operational',
  },
  {
    folderPrefix: '01_legal_and_licenses',
    label: '01 · Ліцензії, 20-ОПП та реєстрація',
    category: 'license',
    bucketKind: 'worm',
  },
  {
    folderPrefix: '02_fiscal_z_reports',
    label: '02 · Фіскальні Z-звіти ПРРО',
    category: 'z_report',
    bucketKind: 'worm',
  },
  {
    folderPrefix: '03_tax_reports',
    label: '03 · Податкові декларації та Квитанції №2',
    category: 'tax_report',
    bucketKind: 'worm',
  },
  {
    folderPrefix: '04_primary_docs_496',
    label: '04 · Первинка Наказу № 496 та ТТН',
    category: 'primary_496',
    bucketKind: 'worm',
  },
  {
    folderPrefix: '05_transfers_and_warehouse',
    label: '05 · Накладні переміщень та склад',
    category: 'transfer',
    bucketKind: 'worm',
  },
  {
    folderPrefix: '06_bank_and_acquiring',
    label: '06 · Банківські виписки IBAN та еквайринг',
    category: 'bank',
    bucketKind: 'worm',
  },
  {
    folderPrefix: '07_hr_and_payroll',
    label: '07 · Кадрові документи (75 років)',
    category: 'hr',
    bucketKind: 'worm',
  },
  {
    folderPrefix: '08_shift_photos',
    label: '08 · Фото змін та чек-листів точок',
    category: 'operational',
    bucketKind: 'operational',
  },
  {
    folderPrefix: '09_chat_attachments',
    label: '09 · Вкладення робочих чатів',
    category: 'operational',
    bucketKind: 'operational',
  },
  {
    folderPrefix: '10_exports_and_templates',
    label: '10 · Вивантаження 1С, CSV та шаблони',
    category: 'operational',
    bucketKind: 'operational',
  },
];

const ALLOWED_FOLDER_PREFIXES = new Set(VAULT_FOLDER_REGISTRY.map((f) => f.folderPrefix));

export function getFolderPrefixFromStorageKey(storageKey: string): string {
  const firstSeg = String(storageKey || '').split('/')[0] ?? '';
  return ALLOWED_FOLDER_PREFIXES.has(firstSeg) ? firstSeg : '10_exports_and_templates';
}

/**
 * Active subfolder inside every top-level R2 folder (default: "test").
 * Set R2_WRITE_SUBFOLDER="" or "prod" / "root" / "none" to write directly into folder roots.
 */
export function resolveVaultWriteSubfolder(): string {
  const raw = (process.env.R2_WRITE_SUBFOLDER ?? 'test').trim();
  if (!raw || raw.toLowerCase() === 'none' || raw.toLowerCase() === 'root' || raw.toLowerCase() === 'prod') {
    return '';
  }
  const clean = raw.replace(/[^a-zA-Z0-9_-]+/g, '').toLowerCase();
  return clean || 'test';
}

export function applyVaultWriteSubfolder(storageKey: string, subfolder = resolveVaultWriteSubfolder()): string {
  const cleanKey = String(storageKey || '').replace(/^\/+/, '');
  if (!subfolder) return cleanKey;
  const slashIdx = cleanKey.indexOf('/');
  if (slashIdx <= 0) return cleanKey;
  const prefix = cleanKey.slice(0, slashIdx);
  const rest = cleanKey.slice(slashIdx + 1);
  if (rest === subfolder || rest.startsWith(`${subfolder}/`)) {
    return cleanKey;
  }
  return `${prefix}/${subfolder}/${rest}`;
}

export function getFolderWritePrefix(folderPrefix: string, subfolder = resolveVaultWriteSubfolder()): string {
  return subfolder ? `${folderPrefix}/${subfolder}` : folderPrefix;
}

// Precomputed CRC32 table for standard ZIP archives
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntryInput {
  fileName: string;
  content: Buffer;
}

/**
 * Pure Node.js PKZIP archive builder (DEFLATE + UTF-8 filenames) for Stage-2
 * «Пакет для перевірки ДПС за 10 секунд».
 */
export function buildZipArchive(entries: ZipEntryInput[]): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const cleanName = entry.fileName.replace(/^\/+/, '').replace(/\.\.\//g, '');
    const nameBuf = Buffer.from(cleanName, 'utf8');
    const rawBuf = entry.content;
    const compressed = zlib.deflateRawSync(rawBuf, { level: 6 });
    const useDeflate = compressed.length < rawBuf.length;
    const payload = useDeflate ? compressed : rawBuf;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(rawBuf);
    const flags = 0x0800; // UTF-8 filename flag

    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(flags, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    nameBuf.copy(localHeader, 30);

    localChunks.push(localHeader, payload);

    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(flags, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);

    centralChunks.push(centralHeader);
    offset += localHeader.length + payload.length;
  }

  const centralDirSize = centralChunks.reduce((sum, b) => sum + b.length, 0);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDirSize, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, ...centralChunks, endRecord]);
}

export interface R2RuntimeConfig {
  configured: boolean;
  configError?: string;
  endpoint?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  wormBucket: string;
  operationalBucket: string;
  explicitObjectLockMode: 'COMPLIANCE' | 'GOVERNANCE' | 'BUCKET_DEFAULT';
}

function stripOptionalQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function resolveR2Config(): R2RuntimeConfig {
  const accountId = stripOptionalQuotes(process.env.R2_ACCOUNT_ID ?? '');
  const rawEndpoint = stripOptionalQuotes(process.env.R2_ENDPOINT ?? '');
  let normalizedEndpoint = rawEndpoint;
  if (rawEndpoint) {
    try {
      const parsed = new URL(rawEndpoint);
      // Cloudflare R2 S3 API URL in dashboard often includes /<bucket> suffix; S3Client expects origin only
      normalizedEndpoint = parsed.origin;
    } catch {
      normalizedEndpoint = rawEndpoint.replace(/\/+$/, '');
    }
  }
  const endpoint =
    normalizedEndpoint || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');
  const accessKeyId = stripOptionalQuotes(process.env.R2_ACCESS_KEY_ID ?? '');
  const secretAccessKey = stripOptionalQuotes(process.env.R2_SECRET_ACCESS_KEY ?? '');
  const wormBucket = stripOptionalQuotes(process.env.R2_WORM_BUCKET ?? '') || 'pinta-vault-worm';
  const operationalBucket =
    stripOptionalQuotes(process.env.R2_OPERATIONAL_BUCKET ?? '') ||
    wormBucket ||
    'pinta-vault-operational';

  const rawLockMode = stripOptionalQuotes(process.env.R2_WORM_OBJECT_LOCK_MODE ?? '').toUpperCase();
  const explicitObjectLockMode: 'COMPLIANCE' | 'GOVERNANCE' | 'BUCKET_DEFAULT' =
    rawLockMode === 'COMPLIANCE'
      ? 'COMPLIANCE'
      : rawLockMode === 'GOVERNANCE'
      ? 'GOVERNANCE'
      : 'BUCKET_DEFAULT';

  const hasAllRequired = Boolean(endpoint && accessKeyId && secretAccessKey && wormBucket);
  let configError: string | undefined;
  let configured = hasAllRequired;

  if (accessKeyId && accessKeyId.length !== 32) {
    configured = false;
    configError =
      accessKeyId.length === 53
        ? 'R2_ACCESS_KEY_ID має довжину 53 символи (схоже на Cloudflare API Token value). Для S3 API потрібен 32-символьний Access Key ID із розділу R2 → Manage R2 API Tokens.'
        : `R2_ACCESS_KEY_ID має довжину ${accessKeyId.length} замість 32 символів (очікується S3 Access Key ID із Cloudflare R2 → Manage R2 API Tokens).`;
  } else if (secretAccessKey && secretAccessKey.length !== 64) {
    configured = false;
    configError = `R2_SECRET_ACCESS_KEY має довжину ${secretAccessKey.length} замість 64 символів (очікується S3 Secret Access Key із Cloudflare R2 → Manage R2 API Tokens).`;
  }

  return {
    configured,
    configError,
    endpoint: endpoint || undefined,
    accessKeyId: accessKeyId || undefined,
    secretAccessKey: secretAccessKey || undefined,
    wormBucket,
    operationalBucket,
    explicitObjectLockMode,
  };
}

export function validateMagicBytesForMime(
  buffer: Buffer,
  mimeType: string
): { valid: boolean; reason?: string } {
  if (!VAULT_ALLOWED_MIME_TYPES.has(mimeType)) {
    return {
      valid: false,
      reason: `Недозволений MIME-тип файлу: ${mimeType}. Дозволені лише PDF, XML, .p7s, JPG, PNG, WEBP, CSV, XLSX.`,
    };
  }
  if (buffer.length === 0) {
    return { valid: false, reason: 'Файл порожній (0 байт).' };
  }
  if (buffer.length > VAULT_MAX_FILE_BYTES) {
    return {
      valid: false,
      reason: `Розмір файлу перевищує ліміт ${Math.round(VAULT_MAX_FILE_BYTES / (1024 * 1024))} МБ.`,
    };
  }

  // Block binary executables & dangerous scripts regardless of declared MIME
  if (
    (buffer[0] === 0x4d && buffer[1] === 0x5a) || // PE/MZ .exe/.dll
    (buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) || // ELF
    (buffer[0] === 0x23 && buffer[1] === 0x21) // #! script
  ) {
    return { valid: false, reason: 'Виконувані файли та скрипти суворо заборонені.' };
  }

  const headText = buffer.subarray(0, 512).toString('utf8').toLowerCase();
  if (headText.includes('<script') || headText.includes('<html') || headText.includes('<!doctype html')) {
    return { valid: false, reason: 'HTML або вбудовані скрипти заборонені в архіві документів.' };
  }

  switch (mimeType) {
    case 'application/pdf': {
      const sig = buffer.subarray(0, 5).toString('ascii');
      if (sig !== '%PDF-') {
        return { valid: false, reason: 'Magic bytes не відповідають формату PDF (%PDF-).' };
      }
      return { valid: true };
    }
    case 'image/png': {
      if (
        buffer.length < 8 ||
        buffer[0] !== 0x89 ||
        buffer[1] !== 0x50 ||
        buffer[2] !== 0x4e ||
        buffer[3] !== 0x47
      ) {
        return { valid: false, reason: 'Magic bytes не відповідають формату PNG.' };
      }
      return { valid: true };
    }
    case 'image/jpeg': {
      if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
        return { valid: false, reason: 'Magic bytes не відповідають формату JPEG.' };
      }
      return { valid: true };
    }
    case 'image/webp': {
      const riff = buffer.subarray(0, 4).toString('ascii');
      const webp = buffer.subarray(8, 12).toString('ascii');
      if (riff !== 'RIFF' || webp !== 'WEBP') {
        return { valid: false, reason: 'Magic bytes не відповідають формату WEBP.' };
      }
      return { valid: true };
    }
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {
      if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
        return { valid: false, reason: 'Magic bytes не відповідають XLSX (ZIP контейнер).' };
      }
      return { valid: true };
    }
    case 'application/xml':
    case 'text/xml': {
      const trimmed = buffer.subarray(0, 256).toString('utf8').replace(/^\uFEFF/, '').trimStart();
      if (!trimmed.startsWith('<')) {
        return { valid: false, reason: 'Вміст не є валідним XML-документом.' };
      }
      return { valid: true };
    }
    case 'application/pkcs7-signature': {
      const startsPem = buffer.subarray(0, 32).toString('ascii').includes('-----BEGIN');
      const startsAsn1Seq = buffer[0] === 0x30;
      if (!startsPem && !startsAsn1Seq) {
        return { valid: false, reason: 'Вміст не відповідає формату КЕП (.p7s / ASN.1).' };
      }
      return { valid: true };
    }
    case 'text/csv': {
      if (buffer.includes(0x00)) {
        return { valid: false, reason: 'CSV-файл містить неприпустимі бінарні байти.' };
      }
      return { valid: true };
    }
    default:
      return { valid: false, reason: 'Непідтримуваний тип файлу.' };
  }
}

function escapeXml(value: string | number | boolean | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildZReportArchiveXml(z: ZReportRecord): Buffer {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ZReport schema="DPS-PRRO-WORM-2026">
  <Header>
    <FiscalZNumber>${escapeXml(z.fiscalZNumber)}</FiscalZNumber>
    <PrroFiscalNumber>${escapeXml(z.prroFiscalNumber)}</PrroFiscalNumber>
    <FopRnokpp>${escapeXml(z.fopRnokpp)}</FopRnokpp>
    <KatottgCode>${escapeXml(z.katottgCode)}</KatottgCode>
    <Outlet>${escapeXml(z.outlet)}</Outlet>
    <ShiftDate>${escapeXml(z.shiftDateIso)}</ShiftDate>
    <OpenedAt>${escapeXml(z.openedAtIso)}</OpenedAt>
    <ClosedAt>${escapeXml(z.closedAtIso)}</ClosedAt>
    <ClosedBy>${escapeXml(z.closedByName)} (${escapeXml(z.closedByEmployeeId)})</ClosedBy>
  </Header>
  <Totals>
    <ReceiptsCount>${z.receiptsCount}</ReceiptsCount>
    <ReturnsCount>${z.returnsCount}</ReturnsCount>
    <CashSalesGross>${z.cashSalesGross.toFixed(2)}</CashSalesGross>
    <CardTerminalGross>${z.cardTerminalGross.toFixed(2)}</CardTerminalGross>
    <TotalSalesGross>${z.totalSalesGross.toFixed(2)}</TotalSalesGross>
    <TotalReturnsGross>${z.totalReturnsGross.toFixed(2)}</TotalReturnsGross>
    <ExciseSalesGross>${z.exciseSalesGross.toFixed(2)}</ExciseSalesGross>
    <ExciseBaseAmount>${z.exciseBaseAmount.toFixed(2)}</ExciseBaseAmount>
    <ExciseTax5Amount>${z.exciseTax5Amount.toFixed(2)}</ExciseTax5Amount>
    <NonExciseSalesGross>${z.nonExciseSalesGross.toFixed(2)}</NonExciseSalesGross>
    <SingleTaxIncomeBase>${z.singleTaxIncomeBase.toFixed(2)}</SingleTaxIncomeBase>
    <VatAmount>${z.vatAmount.toFixed(2)}</VatAmount>
    <ServiceInCash>${z.serviceInCash.toFixed(2)}</ServiceInCash>
    <ServiceOutCash>${z.serviceOutCash.toFixed(2)}</ServiceOutCash>
  </Totals>
  <WormIntegrity>
    <Immutable>true</Immutable>
    <RetentionUntil>${escapeXml(z.retentionUntilIso)}</RetentionUntil>
    <PayloadSha256>${escapeXml(z.payloadSha256)}</PayloadSha256>
  </WormIntegrity>
</ZReport>
`;
  return Buffer.from(xml, 'utf8');
}

export function buildTransferWaybillXml(
  transfer: StoreTransfer,
  fopRnokpp: string
): Buffer {
  const totalCost = transfer.items.reduce(
    (s, it) => s + it.qty * (it.costPriceUnit ?? 55),
    0
  );
  const itemsXml = transfer.items
    .map(
      (it) => `    <Item>
      <ProductId>${escapeXml(it.productId)}</ProductId>
      <ProductName>${escapeXml(it.productName)}</ProductName>
      <UktzedCode>${escapeXml(it.uktzedCode ?? (it.isExcise ? '2203000900' : '0305598000'))}</UktzedCode>
      <IsExcise>${Boolean(it.isExcise)}</IsExcise>
      <Quantity>${it.qty}</Quantity>
      <Unit>${escapeXml(it.unit)}</Unit>
      <OriginSupplierDocRef>${escapeXml(transfer.originSupplierDocRef ?? 'ВН-2026/0425')}</OriginSupplierDocRef>
      <CostPerUnit>${(it.costPriceUnit ?? 55).toFixed(2)}</CostPerUnit>
    </Item>`
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<InternalTransferWaybill schema="PINTA-FORM496-TRANSFER-2026">
  <Header>
    <Number>${escapeXml(transfer.number)}</Number>
    <Date>${escapeXml(transfer.isoDate ?? transfer.date)}</Date>
    <FopRnokpp>${escapeXml(fopRnokpp)}</FopRnokpp>
    <FromOutlet>${escapeXml(transfer.fromOutlet)}</FromOutlet>
    <ToOutlet>${escapeXml(transfer.toOutlet)}</ToOutlet>
    <Stage>${escapeXml(transfer.stage)}</Stage>
    <RequestedBy>${escapeXml(transfer.requestedBy)}</RequestedBy>
    <Courier>${escapeXml(transfer.courier ?? '')}</Courier>
    <AccountantVerified>${Boolean(transfer.accountantVerified)}</AccountantVerified>
    <TotalCostUah>${totalCost.toFixed(2)}</TotalCostUah>
  </Header>
  <Items>
${itemsXml}
  </Items>
</InternalTransferWaybill>
`;
  return Buffer.from(xml, 'utf8');
}

export interface ArchiveSaleReceiptInput {
  receiptId: string;
  receiptNumber: string;
  outlet: string;
  fopRnokpp?: string;
  dateIso?: string;
  createdAtIso?: string;
  paymentMethod: string;
  totalAmount: number;
  invoiceId?: string | null;
  authCode?: string | null;
  counterparty?: string;
  source: 'pos' | 'simsales';
  items: Array<{
    code?: string;
    name: string;
    unit: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
}

export function buildSaleReceiptXml(sale: ArchiveSaleReceiptInput, fopRnokpp: string): Buffer {
  const dateIso = sale.dateIso || (sale.createdAtIso ? sale.createdAtIso.slice(0, 10) : new Date().toISOString().slice(0, 10));
  const createdAt = sale.createdAtIso || new Date().toISOString();
  const itemsXml = sale.items
    .map(
      (it) => `    <Item>
      <Code>${escapeXml(it.code ?? '')}</Code>
      <Name>${escapeXml(it.name)}</Name>
      <Unit>${escapeXml(it.unit)}</Unit>
      <UnitPrice>${Number(it.unitPrice || 0).toFixed(2)}</UnitPrice>
      <Quantity>${Number(it.quantity || 0)}</Quantity>
      <LineTotal>${Number(it.lineTotal || 0).toFixed(2)}</LineTotal>
    </Item>`
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<FiscalSaleReceipt schema="PINTA-SALE-R2-2026">
  <Header>
    <ReceiptId>${escapeXml(sale.receiptId)}</ReceiptId>
    <ReceiptNumber>${escapeXml(sale.receiptNumber)}</ReceiptNumber>
    <Source>${escapeXml(sale.source)}</Source>
    <FopRnokpp>${escapeXml(fopRnokpp)}</FopRnokpp>
    <Outlet>${escapeXml(sale.outlet)}</Outlet>
    <Date>${escapeXml(dateIso)}</Date>
    <CreatedAt>${escapeXml(createdAt)}</CreatedAt>
    <PaymentMethod>${escapeXml(sale.paymentMethod)}</PaymentMethod>
    <TotalAmount>${Number(sale.totalAmount || 0).toFixed(2)}</TotalAmount>
    <InvoiceId>${escapeXml(sale.invoiceId ?? '')}</InvoiceId>
    <AuthCode>${escapeXml(sale.authCode ?? '')}</AuthCode>
    <Counterparty>${escapeXml(sale.counterparty ?? '')}</Counterparty>
  </Header>
  <Items>
${itemsXml}
  </Items>
</FiscalSaleReceipt>
`;
  return Buffer.from(xml, 'utf8');
}

function buildMinimalPdfBuffer(title: string, lines: string[]): Buffer {
  const safeAscii = (s: string) =>
    s
      .replace(/[^\x20-\x7e]/g, ' ')
      .replace(/[()\\]/g, '')
      .slice(0, 95);
  const contentLines = [
    'BT',
    '/F1 12 Tf',
    '48 770 Td',
    `(${safeAscii(title)}) Tj`,
    '/F1 10 Tf',
    ...lines.map((line) => `0 -18 Td (${safeAscii(line)}) Tj`),
    'ET',
  ].join('\n');

  const objs: string[] = [];
  objs.push('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n');
  objs.push('2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n');
  objs.push(
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n'
  );
  objs.push(
    `4 0 obj << /Length ${Buffer.byteLength(contentLines, 'utf8')} >> stream\n${contentLines}\nendstream\nendobj\n`
  );
  objs.push('5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n');

  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(body, 'utf8'));
    body += obj;
  }
  const xrefStart = Buffer.byteLength(body, 'utf8');
  let xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(body + xref + trailer, 'utf8');
}

export function extractStructuredOcrFromText(
  text: string,
  fallbackTitle: string
): VaultOcrExtractedData {
  const edrpouMatch = /(?:ЄДРПОУ|EDRPOU|РНОКПП|ІПН)[^\d]{0,12}(\d{8,10})/i.exec(text) ??
    /\b(\d{8}|\d{10})\b/.exec(text);
  const docNumMatch =
    /(?:ВН-\d{4}\/\d+|ПМ-\d+|Z-\d{8}-\d+|\b№\s*[А-ЯІЇЄA-Z0-9\-\/]{2,20})/i.exec(text) ??
    /(?:ВН-\d{4}\/\d+|ПМ-\d+|Z-\d{8}-\d+)/i.exec(fallbackTitle);
  const dateMatch = /(\d{4}-\d{2}-\d{2})/.exec(text);
  const amountMatch =
    /(?:Всього|Разом|Сума|TotalAmount|TotalCostUah|TotalSalesGross)[^\d]{0,15}(\d+(?:[., ]\d{1,2})?)/i.exec(
      text
    );
  const uktzedSet = new Set<string>();
  const uktzedRe =
    /\b((?:2203|2206|2204|2202|0305|1602|2005|3923)(?:[\s.-]?\d{2}){0,3})\b/g;
  let m: RegExpExecArray | null;
  while ((m = uktzedRe.exec(text)) !== null) {
    const normalized = m[1].replace(/[\s.-]+/g, '');
    if (normalized.length >= 4) {
      uktzedSet.add(normalized);
    }
  }
  const uktzedCodes = Array.from(uktzedSet);
  const hasExciseGoods = uktzedCodes.some(
    (c) => c.startsWith('2203') || c.startsWith('2206') || c.startsWith('2204')
  );
  const parsedAmount = amountMatch
    ? Number(amountMatch[1].replace(/\s+/g, '').replace(',', '.'))
    : undefined;

  return {
    documentNumber: docNumMatch?.[0]?.replace(/^№\s*/, '').trim(),
    documentDateIso: dateMatch?.[1],
    counterpartyEdrpou: edrpouMatch?.[1],
    amountUah: Number.isFinite(parsedAmount) ? parsedAmount : undefined,
    uktzedCodes,
    hasExciseGoods,
    confidencePct: uktzedCodes.length > 0 || edrpouMatch ? 94 : 78,
    engine: text.trim().startsWith('<') ? 'xml_parser' : 'filename_heuristic',
    extractedAtIso: new Date().toISOString(),
    rawSummary: text.replace(/\s+/g, ' ').trim().slice(0, 420),
  };
}

interface SignedDownloadTokenPayload {
  kind: 'doc' | 'bundle';
  docId?: string;
  storageKey?: string;
  fileName: string;
  mimeType: string;
  exp: number;
  empId: string;
  classId: EmployeeClassId;
}

export class DocumentVaultService {
  private readonly signingSecret: string;
  private documents: VaultDocumentRecord[] = [];
  private auditLogs: VaultAuditLogEntry[] = [];
  private objectBuffers = new Map<string, Buffer>();
  private tempBundles = new Map<string, { fileName: string; buffer: Buffer; expiresAt: number }>();
  private s3Client: S3Client | null = null;
  private s3ConfigKey = '';
  private r2SeedSyncedKey = '';
  private ensuredBuckets = new Set<string>();
  private lastBucketAutoCreated = false;
  private r2WriteStatus = new Map<string, { writtenToR2: boolean; error?: string }>();
  private verificationRequests: VaultVerificationRequest[] = [];
  private pgHydrated = false;
  private pgHydratePromise: Promise<void> | null = null;
  private provideAiClient?: () => GoogleGenAI | null;

  constructor(options?: {
    signingSecret?: string;
    aiClientProvider?: () => GoogleGenAI | null;
  }) {
    this.signingSecret =
      options?.signingSecret ||
      process.env.VAULT_PRESIGN_SECRET ||
      process.env.AUTH_SESSION_SECRET ||
      crypto.randomBytes(32).toString('hex');
    this.provideAiClient = options?.aiClientProvider;
    this.seedInitialCompanyVault();
    this.seedPendingVerificationRequests();
  }

  private getS3Client(): { client: S3Client | null; cfg: R2RuntimeConfig } {
    const cfg = resolveR2Config();
    if (!cfg.configured || !cfg.endpoint || !cfg.accessKeyId || !cfg.secretAccessKey) {
      this.s3Client = null;
      this.s3ConfigKey = '';
      return { client: null, cfg };
    }
    const key = `${cfg.endpoint}|${cfg.accessKeyId}|${cfg.wormBucket}`;
    if (!this.s3Client || this.s3ConfigKey !== key) {
      this.s3Client = new S3Client({
        region: 'auto',
        endpoint: cfg.endpoint,
        forcePathStyle: true,
        credentials: {
          accessKeyId: cfg.accessKeyId,
          secretAccessKey: cfg.secretAccessKey,
        },
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
      });
      this.s3ConfigKey = key;
    }
    return { client: this.s3Client, cfg };
  }

  private deterministicSeedDocId(storageKey: string): string {
    const hex = crypto.createHash('sha256').update(`pkk-vault-seed:${storageKey}`).digest('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  }

  private seedInitialCompanyVault(): void {
    const cfg = resolveR2Config();
    const fopRnokpp = DEFAULT_FOP_ENTITY_CONFIG.rnokpp;

    // 1. Seed 20-OPP + Alcohol Licenses for all 3 outlets (01_legal_and_licenses)
    for (const loc of SEED_TRADE_LOCATIONS) {
      const locId = resolveVaultLocationId(loc.outletName);
      const licPdf = buildMinimalPdfBuffer(
        `ALCOHOL LICENSE ${loc.alcoholLicenseNumber} / 20-OPP ${loc.form20OppId}`,
        [
          `FOP RNOKPP: ${fopRnokpp}`,
          `KATOTTG: ${loc.katottgCode}`,
          `PRRO Fiscal: ${loc.prroFiscalNumber} (${loc.prroProvider})`,
          `License Valid: ${loc.alcoholLicenseValidFrom} to ${loc.alcoholLicenseValidTo}`,
          `Quarterly Fee: ${loc.alcoholLicenseQuarterlyFeeUah} UAH`,
        ]
      );
      const storageKey = applyVaultWriteSubfolder(
        buildVaultStorageKey({
          docCategory: 'license',
          docSubtype: 'alcohol_license',
          fopRnokpp,
          documentDateIso: loc.alcoholLicenseValidFrom,
          locationId: locId,
          fileName: `License_${loc.alcoholLicenseNumber}_20OPP_${locId}.pdf`,
        })
      );
      const docId = this.deterministicSeedDocId(storageKey);
      const ret = computeRetentionPolicy('license', loc.alcoholLicenseValidFrom, loc.alcoholLicenseValidTo);
      const sha = crypto.createHash('sha256').update(licPdf).digest('hex');
      const rec: VaultDocumentRecord = {
        id: docId,
        docCategory: 'license',
        docSubtype: 'alcohol_license',
        title: `Алколіцензія ${loc.alcoholLicenseNumber} та 20-ОПП (${loc.outletName})`,
        documentNumber: loc.alcoholLicenseNumber,
        documentDateIso: loc.alcoholLicenseValidFrom,
        fopRnokpp,
        locationId: locId,
        counterpartyName: 'ДПС в Одеській області',
        amountUah: loc.alcoholLicenseQuarterlyFeeUah,
        storageBucket: cfg.wormBucket,
        storageKey,
        mimeType: 'application/pdf',
        sizeBytes: licPdf.length,
        sha256Checksum: sha,
        isWormLocked: ret.isWormLocked,
        wormLockMode: ret.wormLockMode,
        retentionUntilIso: ret.retentionUntilIso,
        verificationStatus: 'approved_by_owner',
        ocrStatus: 'completed',
        ocrText: `${loc.alcoholLicenseNumber} ${loc.form20OppId} ${loc.katottgCode} ${loc.prroFiscalNumber}`,
        tags: ['ліцензія', '20-опп', locId],
        uploadedByEmpId: 'emp-1',
        uploadedByName: 'Даніїл Коваленко',
        verifiedByEmpId: 'emp-5',
        verifiedByName: 'Наталія Кравчук',
        entityLinks: [{ entityType: 'license', entityId: loc.id, relationRole: 'primary' }],
        createdAtIso: `${loc.alcoholLicenseValidFrom}T09:00:00.000Z`,
      };
      this.documents.push(rec);
      this.objectBuffers.set(storageKey, licPdf);
    }

    // 2. Seed WORM Z-Reports XML files (02_fiscal_z_reports)
    for (const z of SEED_Z_REPORTS) {
      const locId = resolveVaultLocationId(z.outlet);
      const xmlBuf = buildZReportArchiveXml(z);
      const storageKey = applyVaultWriteSubfolder(
        buildVaultStorageKey({
          docCategory: 'z_report',
          docSubtype: 'z_xml',
          fopRnokpp: z.fopRnokpp,
          documentDateIso: z.shiftDateIso,
          locationId: locId,
          fileName: `Z_${z.shiftDateIso}_${z.prroFiscalNumber}_${z.fiscalZNumber}.xml`,
        })
      );
      const ret = computeRetentionPolicy('z_report', z.shiftDateIso);
      const sha = crypto.createHash('sha256').update(xmlBuf).digest('hex');
      const rec: VaultDocumentRecord = {
        id: this.deterministicSeedDocId(storageKey),
        docCategory: 'z_report',
        docSubtype: 'z_xml',
        title: `Фіскальний Z-звіт ${z.fiscalZNumber} (${z.outlet})`,
        documentNumber: z.fiscalZNumber,
        documentDateIso: z.shiftDateIso,
        fopRnokpp: z.fopRnokpp,
        locationId: locId,
        counterpartyName: `ПРРО #${z.prroFiscalNumber}`,
        amountUah: z.totalSalesGross,
        storageBucket: cfg.wormBucket,
        storageKey,
        mimeType: 'application/xml',
        sizeBytes: xmlBuf.length,
        sha256Checksum: sha,
        isWormLocked: true,
        wormLockMode: 'COMPLIANCE',
        retentionUntilIso: ret.retentionUntilIso,
        verificationStatus:
          z.reconciliationStatus === 'reconciled' ? 'verified_by_accountant' : 'uploaded',
        ocrStatus: 'completed',
        ocrText: `${z.fiscalZNumber} ${z.prroFiscalNumber} ${z.katottgCode} ${z.totalSalesGross}`,
        tags: ['z-звіт', 'прро', 'worm-5y', locId],
        uploadedByEmpId: z.closedByEmployeeId,
        uploadedByName: z.closedByName,
        verifiedByEmpId: z.reconciliationStatus === 'reconciled' ? 'emp-5' : undefined,
        verifiedByName: z.reconciledBy,
        entityLinks: [{ entityType: 'z_report', entityId: z.id, relationRole: 'primary' }],
        createdAtIso: z.closedAtIso,
      };
      this.documents.push(rec);
      this.objectBuffers.set(storageKey, xmlBuf);
    }

    // 3. Seed Form 496 Supplier Invoices & Primary Docs (04_primary_docs_496)
    for (const d496 of SEED_FORM496_DOCS.filter((d) => d.docType === 'SUPPLIER_INVOICE')) {
      const locId = resolveVaultLocationId(d496.outlet);
      const pdfBuf = buildMinimalPdfBuffer(`PRIMARY INVOICE ${d496.docNumber}`, [
        `Supplier: ${d496.supplierOrRoute}`,
        `EDRPOU: ${d496.supplierEdrpou ?? '00377511'}`,
        `Date: ${d496.docDateIso}`,
        `UKTZED: ${d496.uktzedSummary}`,
        `Total Amount: ${d496.totalCostUah.toFixed(2)} UAH`,
      ]);
      const storageKey = applyVaultWriteSubfolder(
        buildVaultStorageKey({
          docCategory: 'primary_496',
          docSubtype: 'supplier_invoice',
          fopRnokpp,
          documentDateIso: d496.docDateIso,
          locationId: locId,
          fileName: `${d496.docNumber}.pdf`,
        })
      );
      const ret = computeRetentionPolicy('primary_496', d496.docDateIso);
      const sha = crypto.createHash('sha256').update(pdfBuf).digest('hex');
      const rec: VaultDocumentRecord = {
        id: this.deterministicSeedDocId(storageKey),
        docCategory: 'primary_496',
        docSubtype: 'supplier_invoice',
        title: `Видаткова накладна ${d496.docNumber} · ${d496.supplierOrRoute}`,
        documentNumber: d496.docNumber,
        documentDateIso: d496.docDateIso,
        fopRnokpp,
        locationId: locId,
        counterpartyName: d496.supplierOrRoute,
        counterpartyEdrpou: d496.supplierEdrpou,
        amountUah: d496.totalCostUah,
        storageBucket: cfg.wormBucket,
        storageKey,
        mimeType: 'application/pdf',
        sizeBytes: pdfBuf.length,
        sha256Checksum: sha,
        isWormLocked: true,
        wormLockMode: 'COMPLIANCE',
        retentionUntilIso: ret.retentionUntilIso,
        verificationStatus: d496.verifiedByAccountant ? 'verified_by_accountant' : 'uploaded',
        ocrStatus: 'completed',
        ocrText: `${d496.docNumber} ${d496.supplierEdrpou ?? ''} ${d496.uktzedSummary} ${d496.supplierOrRoute}`,
        ocrExtracted: {
          documentNumber: d496.docNumber,
          documentDateIso: d496.docDateIso,
          counterpartyName: d496.supplierOrRoute,
          counterpartyEdrpou: d496.supplierEdrpou,
          amountUah: d496.totalCostUah,
          uktzedCodes: d496.uktzedSummary.split(',').map((s) => s.trim()).filter(Boolean),
          hasExciseGoods: d496.hasExciseGoods,
          confidencePct: 98,
          engine: 'xml_parser',
          extractedAtIso: `${d496.docDateIso}T10:30:00.000Z`,
          rawSummary: `ЄДРПОУ ${d496.supplierEdrpou ?? '-'} · УКТ ЗЕД ${d496.uktzedSummary} · ${d496.totalCostUah} грн`,
        },
        tags: ['наказ-496', d496.hasExciseGoods ? 'підакциз' : 'снеки', d496.supplierEdrpou ?? ''].filter(Boolean),
        uploadedByEmpId: 'emp-3',
        uploadedByName: 'Максим Бойко',
        verifiedByEmpId: d496.verifiedByAccountant ? 'emp-5' : undefined,
        verifiedByName: d496.verifiedByName,
        entityLinks: [],
        createdAtIso: `${d496.docDateIso}T10:00:00.000Z`,
      };
      this.documents.push(rec);
      this.objectBuffers.set(storageKey, pdfBuf);
    }

    // 4. Seed initial Internal Store Transfer Waybill (05_transfers_and_warehouse)
    const sampleTransfer = SEED_STORE_TRANSFERS.find((t) => t.stage === 'received') ?? SEED_STORE_TRANSFERS[0];
    if (sampleTransfer) {
      const trDate = sampleTransfer.isoDate ?? new Date().toISOString().slice(0, 10);
      const trXml = buildTransferWaybillXml(sampleTransfer, fopRnokpp);
      const locId = resolveVaultLocationId(sampleTransfer.toOutlet);
      const storageKey = applyVaultWriteSubfolder(
        buildVaultStorageKey({
          docCategory: 'transfer',
          docSubtype: 'outlet_to_outlet',
          fopRnokpp,
          documentDateIso: trDate,
          locationId: locId,
          fileName: `${sampleTransfer.number}_${trDate}.xml`,
        })
      );
      const ret = computeRetentionPolicy('transfer', trDate);
      const sha = crypto.createHash('sha256').update(trXml).digest('hex');
      const totalCost = sampleTransfer.items.reduce(
        (s, it) => s + it.qty * (it.costPriceUnit ?? 55),
        0
      );
      this.documents.push({
        id: this.deterministicSeedDocId(storageKey),
        docCategory: 'transfer',
        docSubtype: 'outlet_to_outlet',
        title: `Накладна переміщення ${sampleTransfer.number} (${sampleTransfer.fromOutlet} → ${sampleTransfer.toOutlet})`,
        documentNumber: sampleTransfer.number,
        documentDateIso: trDate,
        fopRnokpp,
        locationId: locId,
        counterpartyName: `${sampleTransfer.fromOutlet} → ${sampleTransfer.toOutlet}`,
        amountUah: Math.round(totalCost * 100) / 100,
        storageBucket: cfg.wormBucket,
        storageKey,
        mimeType: 'application/xml',
        sizeBytes: trXml.length,
        sha256Checksum: sha,
        isWormLocked: true,
        wormLockMode: 'GOVERNANCE',
        retentionUntilIso: ret.retentionUntilIso,
        verificationStatus: sampleTransfer.accountantVerified ? 'verified_by_accountant' : 'uploaded',
        ocrStatus: 'completed',
        ocrText: `${sampleTransfer.number} ${sampleTransfer.fromOutlet} ${sampleTransfer.toOutlet} 2203000900`,
        tags: ['переміщення', locId],
        uploadedByEmpId: 'emp-2',
        uploadedByName: 'Олексій Мельник',
        verifiedByEmpId: sampleTransfer.accountantVerified ? 'emp-5' : undefined,
        verifiedByName: sampleTransfer.accountantVerified ? 'Наталія Кравчук' : undefined,
        entityLinks: [{ entityType: 'transfer', entityId: sampleTransfer.id, relationRole: 'primary' }],
        createdAtIso: `${trDate}T12:00:00.000Z`,
      });
      this.objectBuffers.set(storageKey, trXml);
    }

    // 5. Seed Cashier employment contract (07_hr_and_payroll) so cashier RBAC can test personal HR doc isolation
    const hrDate = '2026-01-15';
    const contractPdf = buildMinimalPdfBuffer('EMPLOYMENT CONTRACT EMP-4', [
      'Employee: Iryna Savchenko (emp-4)',
      'Position: Cashier (Center)',
      `Employer FOP RNOKPP: ${fopRnokpp}`,
      'Retention: 75 years (Order 578/5)',
    ]);
    const hrKey = applyVaultWriteSubfolder(
      buildVaultStorageKey({
        docCategory: 'hr',
        docSubtype: 'employment_contract',
        fopRnokpp,
        documentDateIso: hrDate,
        locationId: 'center',
        employeeId: 'emp-4',
        fileName: 'Contract_emp4_Savchenko.pdf',
      })
    );
    const hrRet = computeRetentionPolicy('hr', hrDate);
    this.documents.push({
      id: this.deterministicSeedDocId(hrKey),
      docCategory: 'hr',
      docSubtype: 'employment_contract',
      title: 'Трудовий договір · Ірина Савченко (Касир «Центр»)',
      documentNumber: 'ТД-2026/04',
      documentDateIso: hrDate,
      fopRnokpp,
      locationId: 'center',
      counterpartyName: 'Ірина Савченко',
      storageBucket: cfg.wormBucket,
      storageKey: hrKey,
      mimeType: 'application/pdf',
      sizeBytes: contractPdf.length,
      sha256Checksum: crypto.createHash('sha256').update(contractPdf).digest('hex'),
      isWormLocked: true,
      wormLockMode: 'COMPLIANCE',
      retentionUntilIso: hrRet.retentionUntilIso,
      verificationStatus: 'approved_by_owner',
      ocrStatus: 'not_required',
      tags: ['кадри', '75-років', 'emp-4'],
      uploadedByEmpId: 'emp-1',
      uploadedByName: 'Даніїл Коваленко',
      entityLinks: [{ entityType: 'employee', entityId: 'emp-4', relationRole: 'primary' }],
      createdAtIso: `${hrDate}T09:00:00.000Z`,
    });
    this.objectBuffers.set(hrKey, contractPdf);
  }

  private async hydrateFromPostgresIfNeeded(): Promise<void> {
    if (this.pgHydrated || !resolveDatabaseUrl()) return;
    if (this.pgHydratePromise) {
      await this.pgHydratePromise;
      return;
    }
    this.pgHydratePromise = (async () => {
      try {
        const pool = await ensureDocumentVaultSchema();
        if (!pool) return;
        const existing = await listVaultDocumentsPg();
        if (existing && existing.length > 0) {
          // Merge persisted PG rows without duplicating seeded storage keys
          const byKey = new Map(this.documents.map((d) => [d.storageKey, d]));
          for (const row of existing) {
            byKey.set(row.storageKey, row);
          }
          this.documents = Array.from(byKey.values()).sort((a, b) =>
            b.documentDateIso.localeCompare(a.documentDateIso)
          );
        } else {
          // Persist initial seed metadata to user's PostgreSQL catalog so 4 tables are populated right away
          for (const doc of this.documents) {
            await insertVaultDocumentPg(doc);
          }
        }
        this.pgHydrated = true;
      } catch {
        // Ignore PG unavailability, continue with in-memory catalog
      } finally {
        this.pgHydratePromise = null;
      }
    })();
    await this.pgHydratePromise;
  }

  private seedPendingVerificationRequests(): void {
    for (const doc of this.documents) {
      if (doc.verificationStatus === 'approved_by_owner' || doc.verificationStatus === 'rejected') {
        continue;
      }
      if (this.verificationRequests.some((r) => r.documentId === doc.id && r.status === 'pending')) {
        continue;
      }
      const source: VaultVerificationRequest['source'] =
        doc.docCategory === 'z_report'
          ? 'z_report'
          : doc.docCategory === 'transfer'
          ? 'transfer'
          : 'upload';
      this.verificationRequests.push({
        id: `vreq-${doc.id.slice(0, 8)}`,
        documentId: doc.id,
        docCategory: doc.docCategory,
        docSubtype: doc.docSubtype,
        docTitle: doc.title,
        documentNumber: doc.documentNumber,
        documentDateIso: doc.documentDateIso,
        locationId: doc.locationId,
        amountUah: doc.amountUah,
        storageKey: doc.storageKey,
        r2Written: this.r2WriteStatus.get(doc.storageKey)?.writtenToR2 ?? false,
        r2Error: this.r2WriteStatus.get(doc.storageKey)?.error,
        source,
        requestedByEmpId: doc.uploadedByEmpId,
        requestedByName: doc.uploadedByName || doc.uploadedByEmpId,
        requestedByClassId: doc.docCategory === 'z_report' ? 'cashier' : 'accountant',
        note:
          doc.verificationStatus === 'verified_by_accountant'
            ? 'Перевірено бухгалтером — очікує фінального затвердження власником'
            : 'Очікує верифікації власником',
        status: 'pending',
        createdAtIso: doc.createdAtIso,
      });
    }
  }

  private enqueueOwnerVerificationRequest(params: {
    doc: VaultDocumentRecord;
    source: VaultVerificationRequest['source'];
    requestedByEmpId: string;
    requestedByName: string;
    requestedByClassId: EmployeeClassId;
    note?: string;
    r2Written?: boolean;
    r2Error?: string;
  }): VaultVerificationRequest {
    const existing = this.verificationRequests.find(
      (r) => r.documentId === params.doc.id && r.status === 'pending'
    );
    if (existing) {
      if (params.r2Written !== undefined) existing.r2Written = params.r2Written;
      if (params.r2Error !== undefined) existing.r2Error = params.r2Error;
      if (params.note) existing.note = params.note;
      return existing;
    }
    const writeState = this.r2WriteStatus.get(params.doc.storageKey);
    const req: VaultVerificationRequest = {
      id: `vreq-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      documentId: params.doc.id,
      docCategory: params.doc.docCategory,
      docSubtype: params.doc.docSubtype,
      docTitle: params.doc.title,
      documentNumber: params.doc.documentNumber,
      documentDateIso: params.doc.documentDateIso,
      locationId: params.doc.locationId,
      amountUah: params.doc.amountUah,
      storageKey: params.doc.storageKey,
      r2Written: params.r2Written ?? writeState?.writtenToR2 ?? false,
      r2Error: params.r2Error ?? writeState?.error,
      source: params.source,
      requestedByEmpId: params.requestedByEmpId,
      requestedByName: params.requestedByName,
      requestedByClassId: params.requestedByClassId,
      note: params.note,
      status: 'pending',
      createdAtIso: new Date().toISOString(),
    };
    this.verificationRequests.unshift(req);
    return req;
  }

  private isBucketMissingError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const e = err as {
      name?: string;
      Code?: string;
      code?: string;
      $metadata?: { httpStatusCode?: number };
      message?: string;
    };
    const code = String(e.name || e.Code || e.code || '');
    const status = e.$metadata?.httpStatusCode;
    if (code === 'NoSuchBucket' || code === 'NotFound' || status === 404) {
      return true;
    }
    const msg = String(e.message || '').toLowerCase();
    return msg.includes('nosuchbucket') || msg.includes('specified bucket does not exist');
  }

  async ensureBucketExists(
    bucketName: string,
    force = false
  ): Promise<{ ok: boolean; created: boolean; error?: string }> {
    const { client, cfg } = this.getS3Client();
    if (!client || !cfg.configured) {
      return { ok: false, created: false, error: cfg.configError || 'Cloudflare R2 не налаштовано.' };
    }
    const cacheKey = `${this.s3ConfigKey}|${bucketName}`;
    if (!force && this.ensuredBuckets.has(cacheKey)) {
      return { ok: true, created: false };
    }

    try {
      await client.send(new HeadBucketCommand({ Bucket: bucketName }));
      this.ensuredBuckets.add(cacheKey);
      return { ok: true, created: false };
    } catch (headErr) {
      if (!this.isBucketMissingError(headErr)) {
        const msg = headErr instanceof Error ? headErr.message : String(headErr);
        return { ok: false, created: false, error: msg };
      }
    }

    try {
      await client.send(new CreateBucketCommand({ Bucket: bucketName }));
      this.ensuredBuckets.add(cacheKey);
      this.lastBucketAutoCreated = true;
      return { ok: true, created: true };
    } catch (createErr) {
      const errObj = createErr as { name?: string; Code?: string; message?: string };
      const code = String(errObj?.name || errObj?.Code || '');
      if (code === 'BucketAlreadyOwnedByYou' || code === 'BucketAlreadyExists') {
        this.ensuredBuckets.add(cacheKey);
        return { ok: true, created: false };
      }
      const rawMsg = errObj?.message || String(createErr);
      return {
        ok: false,
        created: false,
        error: `Не вдалося автоматично створити бакет «${bucketName}»: ${rawMsg}. Перевірте, що R2 API Token має права Admin Read & Write.`,
      };
    }
  }

  async ensureBucketsAndScaffold(actor?: {
    employeeId: string;
    classId: EmployeeClassId;
    name?: string;
  }): Promise<VaultBucketEnsureResult> {
    await this.hydrateFromPostgresIfNeeded();
    const { cfg } = this.getS3Client();
    const errors: string[] = [];

    if (!cfg.configured) {
      if (cfg.configError) errors.push(cfg.configError);
      return {
        configured: false,
        wormBucket: cfg.wormBucket,
        operationalBucket: cfg.operationalBucket,
        wormReady: false,
        wormCreated: false,
        operationalReady: false,
        operationalCreated: false,
        errors,
      };
    }

    const wormRes = await this.ensureBucketExists(cfg.wormBucket, true);
    if (!wormRes.ok && wormRes.error) errors.push(wormRes.error);

    let opRes = wormRes;
    if (cfg.operationalBucket && cfg.operationalBucket !== cfg.wormBucket) {
      opRes = await this.ensureBucketExists(cfg.operationalBucket, true);
      if (!opRes.ok && opRes.error) errors.push(opRes.error);
    }

    let syncResult: VaultSyncR2Result | undefined;
    if (wormRes.ok) {
      syncResult = await this.syncMissingDocumentsToR2(actor);
      if (syncResult.errors.length > 0) {
        errors.push(...syncResult.errors.slice(0, 3));
      }
    }

    return {
      configured: true,
      wormBucket: cfg.wormBucket,
      operationalBucket: cfg.operationalBucket,
      wormReady: wormRes.ok,
      wormCreated: wormRes.created,
      operationalReady: opRes.ok,
      operationalCreated: opRes.created,
      syncResult,
      errors,
    };
  }

  getLastR2WriteResult(storageKey: string): { writtenToR2: boolean; error?: string } {
    return this.r2WriteStatus.get(storageKey) ?? { writtenToR2: false };
  }

  async getStatus(): Promise<VaultStatusInfo> {
    await this.hydrateFromPostgresIfNeeded();
    const { client, cfg } = this.getS3Client();
    const dbUrl = resolveDatabaseUrl();
    let postgresReachable = false;
    if (dbUrl) {
      const pool = await ensureDocumentVaultSchema();
      postgresReachable = Boolean(pool);
    }

    let r2Reachable = false;
    let operationalBucketReady = false;
    let lastError: string | undefined = cfg.configError;
    if (client && cfg.configured) {
      try {
        const wormRes = await this.ensureBucketExists(cfg.wormBucket);
        r2Reachable = wormRes.ok;
        if (!wormRes.ok && wormRes.error) {
          lastError = wormRes.error;
        }
        if (cfg.operationalBucket && cfg.operationalBucket !== cfg.wormBucket) {
          const opRes = await this.ensureBucketExists(cfg.operationalBucket);
          operationalBucketReady = opRes.ok;
          if (!opRes.ok && opRes.error && !lastError) {
            lastError = opRes.error;
          }
        } else {
          operationalBucketReady = r2Reachable;
        }
        if (r2Reachable && this.r2SeedSyncedKey !== this.s3ConfigKey) {
          this.r2SeedSyncedKey = this.s3ConfigKey;
          const syncRes = await this.syncMissingDocumentsToR2();
          if (syncRes.failed > 0 && syncRes.errors[0]) {
            lastError = syncRes.errors[0];
          }
        }
      } catch (err) {
        r2Reachable = false;
        lastError = err instanceof Error ? err.message : 'Помилка підключення до R2 бакета';
      }
    }

    const pendingOwnerVerifications = this.verificationRequests.filter(
      (r) => r.status === 'pending'
    ).length;

    return {
      storageMode: cfg.configured ? 'cloudflare_r2' : 'local_preview',
      r2Configured: cfg.configured,
      r2Reachable,
      wormBucket: cfg.wormBucket,
      operationalBucket: cfg.operationalBucket,
      wormLockMode:
        cfg.explicitObjectLockMode === 'BUCKET_DEFAULT'
          ? 'R2 Bucket Default Retention (WORM)'
          : `R2 Object Lock (${cfg.explicitObjectLockMode})`,
      postgresConfigured: Boolean(dbUrl),
      postgresReachable,
      totalDocuments: this.documents.length,
      wormLockedCount: this.documents.filter((d) => d.isWormLocked).length,
      verifiedCount: this.documents.filter(
        (d) =>
          d.verificationStatus === 'verified_by_accountant' ||
          d.verificationStatus === 'approved_by_owner'
      ).length,
      ocrCompletedCount: this.documents.filter((d) => d.ocrStatus === 'completed').length,
      stage1Ready: true,
      stage2PrepReady: true,
      ocrAiEnabled: Boolean(this.provideAiClient?.()),
      lastError,
      bucketAutoCreated: this.lastBucketAutoCreated,
      operationalBucketReady,
      pendingOwnerVerifications,
      writeSubfolder: resolveVaultWriteSubfolder() || undefined,
    };
  }

  private async putBufferToStorage(
    bucket: string,
    key: string,
    buffer: Buffer,
    mimeType: string,
    policy: { isWormLocked: boolean; wormLockMode: 'COMPLIANCE' | 'GOVERNANCE' | 'NONE'; retentionUntilIso: string },
    sha256: string
  ): Promise<{ writtenToR2: boolean; error?: string }> {
    this.objectBuffers.set(key, buffer);
    const { client, cfg } = this.getS3Client();
    if (!client || !cfg.configured) {
      const res = { writtenToR2: false, error: cfg.configError };
      this.r2WriteStatus.set(key, res);
      return res;
    }

    const ensured = await this.ensureBucketExists(bucket);
    if (!ensured.ok && ensured.error) {
      const res = { writtenToR2: false, error: ensured.error };
      this.r2WriteStatus.set(key, res);
      return res;
    }

    const md5Base64 = crypto.createHash('md5').update(buffer).digest('base64');
    const baseInput = {
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: mimeType,
      ContentMD5: md5Base64,
      Metadata: {
        sha256,
        retention_until: policy.retentionUntilIso,
      },
    };

    const sendPut = async () => {
      if (policy.isWormLocked && cfg.explicitObjectLockMode !== 'BUCKET_DEFAULT') {
        try {
          await client.send(
            new PutObjectCommand({
              ...baseInput,
              ObjectLockMode: cfg.explicitObjectLockMode,
              ObjectLockRetainUntilDate: new Date(`${policy.retentionUntilIso}T23:59:59.000Z`),
            })
          );
          return;
        } catch (err) {
          if (this.isBucketMissingError(err)) throw err;
          console.warn(
            '[documentVault] Retry PutObject relying on R2 bucket-level WORM retention:',
            err instanceof Error ? err.message : String(err)
          );
        }
      }
      await client.send(new PutObjectCommand(baseInput));
    };

    try {
      await sendPut();
      const res = { writtenToR2: true };
      this.r2WriteStatus.set(key, res);
      return res;
    } catch (err) {
      if (this.isBucketMissingError(err)) {
        const retryEnsure = await this.ensureBucketExists(bucket, true);
        if (retryEnsure.ok) {
          try {
            await sendPut();
            const res = { writtenToR2: true };
            this.r2WriteStatus.set(key, res);
            return res;
          } catch (retryErr) {
            const msg = retryErr instanceof Error ? retryErr.message : String(retryErr);
            const res = { writtenToR2: false, error: msg };
            this.r2WriteStatus.set(key, res);
            return res;
          }
        }
      }
      const msg = err instanceof Error ? err.message : String(err);
      const res = { writtenToR2: false, error: msg };
      this.r2WriteStatus.set(key, res);
      return res;
    }
  }

  private r2FolderSyncedSet = new Set<string>();
  private lastGlobalSyncKey = '';

  private async putJsonArtifact(
    bucket: string,
    key: string,
    payload: unknown,
    isImmutableLog: boolean
  ): Promise<{ writtenToR2: boolean; error?: string }> {
    const jsonBuf = Buffer.from(JSON.stringify(payload, null, 2), 'utf8');
    const sha256 = crypto.createHash('sha256').update(jsonBuf).digest('hex');
    this.objectBuffers.set(key, jsonBuf);

    const { client, cfg } = this.getS3Client();
    if (!client || !cfg.configured) {
      return { writtenToR2: false };
    }
    const ensured = await this.ensureBucketExists(bucket);
    if (!ensured.ok && ensured.error) {
      return { writtenToR2: false, error: ensured.error };
    }
    const md5Base64 = crypto.createHash('md5').update(jsonBuf).digest('base64');
    const cmd = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: jsonBuf,
      ContentType: 'application/json; charset=utf-8',
      ContentMD5: md5Base64,
      Metadata: {
        sha256,
        artifact_kind: isImmutableLog ? 'activity_log' : 'folder_manifest',
      },
    });
    try {
      await client.send(cmd);
      return { writtenToR2: true };
    } catch (err) {
      if (this.isBucketMissingError(err)) {
        const retryEnsure = await this.ensureBucketExists(bucket, true);
        if (retryEnsure.ok) {
          try {
            await client.send(cmd);
            return { writtenToR2: true };
          } catch (retryErr) {
            return {
              writtenToR2: false,
              error: retryErr instanceof Error ? retryErr.message : String(retryErr),
            };
          }
        }
      }
      return {
        writtenToR2: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  private async recordFolderActivityLog(
    folderPrefix: string,
    entry: VaultAuditLogEntry,
    doc?: VaultDocumentRecord
  ): Promise<{ key: string; writtenToR2: boolean; error?: string }> {
    const datePart = entry.createdAtIso.slice(0, 10);
    const [yyyy, mm, dd] = datePart.split('-');
    const safeTs = entry.createdAtIso.replace(/[:.]/g, '-');
    const shortId = crypto.randomBytes(3).toString('hex');
    const writePrefix = getFolderWritePrefix(folderPrefix);
    const key = `${writePrefix}/_activity_logs/${yyyy}/${mm}/${dd}/${safeTs}_${entry.action}_${shortId}.json`;
    const { cfg } = this.getS3Client();
    const targetBucket =
      cfg.operationalBucket && cfg.operationalBucket !== cfg.wormBucket
        ? cfg.operationalBucket
        : cfg.wormBucket;
    const payload = {
      schema: 'PINTA-R2-FOLDER-ACTIVITY-V1',
      folderPrefix,
      logKey: key,
      event: entry,
      document: doc
        ? {
            id: doc.id,
            title: doc.title,
            documentNumber: doc.documentNumber,
            storageKey: doc.storageKey,
            locationId: doc.locationId,
            sizeBytes: doc.sizeBytes,
            sha256Checksum: doc.sha256Checksum,
            isWormLocked: doc.isWormLocked,
          }
        : undefined,
    };
    const res = await this.putJsonArtifact(targetBucket, key, payload, true);
    return { key, writtenToR2: res.writtenToR2, error: res.error };
  }

  async syncMissingDocumentsToR2(actor?: {
    employeeId: string;
    classId: EmployeeClassId;
    name?: string;
  }): Promise<VaultSyncR2Result> {
    await this.hydrateFromPostgresIfNeeded();
    const { client, cfg } = this.getS3Client();
    const isLiveR2 = Boolean(client && cfg.configured);
    const syncedAtIso = new Date().toISOString();
    const datePart = syncedAtIso.slice(0, 10);
    const [yyyy, mm, dd] = datePart.split('-');
    const safeTs = syncedAtIso.replace(/[:.]/g, '-');

    let uploaded = 0;
    let alreadyExists = 0;
    let failed = 0;
    let manifestsWritten = 0;
    let logsWritten = 0;
    const errors: string[] = [];

    if (!isLiveR2 && cfg.configError) {
      errors.push(cfg.configError);
    }

    // 1. Upload all missing document objects into their deterministic R2 folder keys
    for (const doc of this.documents) {
      const targetBucket =
        doc.docCategory === 'operational' ? cfg.operationalBucket : cfg.wormBucket;
      doc.storageBucket = targetBucket;
      const buf = this.objectBuffers.get(doc.storageKey);
      if (!buf) continue;

      if (!isLiveR2 || !client) {
        alreadyExists += 1;
        this.r2FolderSyncedSet.add(getFolderPrefixFromStorageKey(doc.storageKey));
        continue;
      }

      try {
        await client.send(
          new HeadObjectCommand({ Bucket: targetBucket, Key: doc.storageKey })
        );
        alreadyExists += 1;
        this.r2WriteStatus.set(doc.storageKey, { writtenToR2: true });
        this.r2FolderSyncedSet.add(getFolderPrefixFromStorageKey(doc.storageKey));
        continue;
      } catch {
        // Object not in R2 yet — upload it now so folders/prefixes materialize
      }

      try {
        const putRes = await this.putBufferToStorage(
          targetBucket,
          doc.storageKey,
          buf,
          doc.mimeType,
          {
            isWormLocked: doc.isWormLocked,
            wormLockMode: doc.wormLockMode,
            retentionUntilIso: doc.retentionUntilIso,
          },
          doc.sha256Checksum
        );
        if (putRes.writtenToR2) {
          uploaded += 1;
          this.r2FolderSyncedSet.add(getFolderPrefixFromStorageKey(doc.storageKey));
          for (const vr of this.verificationRequests) {
            if (vr.documentId === doc.id) {
              vr.r2Written = true;
              vr.r2Error = undefined;
            }
          }
        } else {
          failed += 1;
          if (putRes.error && errors.length < 5) errors.push(`${doc.storageKey}: ${putRes.error}`);
        }
      } catch (err) {
        failed += 1;
        const msg = err instanceof Error ? err.message : String(err);
        if (errors.length < 5) errors.push(`${doc.storageKey}: ${msg}`);
      }
    }

    // 2. Write per-folder _folder_index.json manifests and immutable sync activity logs
    const docsById = new Map(this.documents.map((d) => [d.id, d]));
    const manifestBucket =
      cfg.operationalBucket && cfg.operationalBucket !== cfg.wormBucket
        ? cfg.operationalBucket
        : cfg.wormBucket;

    const folderSummariesForGlobal: Array<{
      folderPrefix: string;
      filesCount: number;
      totalBytes: number;
      manifestKey: string;
      logsCount: number;
    }> = [];

    for (const def of VAULT_FOLDER_REGISTRY) {
      if (def.folderPrefix === '00_system_logs') continue;
      const folderDocs = this.documents.filter(
        (d) => getFolderPrefixFromStorageKey(d.storageKey) === def.folderPrefix
      );
      const folderLogs = this.auditLogs.filter((l) => {
        const doc = docsById.get(l.documentId);
        return doc && getFolderPrefixFromStorageKey(doc.storageKey) === def.folderPrefix;
      });
      const writePrefix = getFolderWritePrefix(def.folderPrefix);
      const manifestKey = `${writePrefix}/_folder_index.json`;
      const totalBytes = folderDocs.reduce((s, d) => s + d.sizeBytes, 0);
      const manifestPayload = {
        schema: 'PINTA-R2-FOLDER-MANIFEST-V1',
        folderPrefix: def.folderPrefix,
        writePrefix,
        subfolder: resolveVaultWriteSubfolder() || 'root',
        label: def.label,
        bucketKind: def.bucketKind,
        syncedAtIso,
        syncedBy: actor?.name || actor?.employeeId || 'system',
        filesCount: folderDocs.length,
        totalBytes,
        wormLockedCount: folderDocs.filter((d) => d.isWormLocked).length,
        files: folderDocs.map((d) => ({
          id: d.id,
          title: d.title,
          documentNumber: d.documentNumber,
          documentDateIso: d.documentDateIso,
          storageKey: d.storageKey,
          mimeType: d.mimeType,
          sizeBytes: d.sizeBytes,
          sha256Checksum: d.sha256Checksum,
          isWormLocked: d.isWormLocked,
          retentionUntilIso: d.retentionUntilIso,
          verificationStatus: d.verificationStatus,
        })),
        recentOperations: folderLogs.slice(0, 50),
      };

      const mfRes = await this.putJsonArtifact(manifestBucket, manifestKey, manifestPayload, false);
      manifestsWritten += 1;
      if (mfRes.writtenToR2) {
        this.r2FolderSyncedSet.add(def.folderPrefix);
      } else if (isLiveR2 && mfRes.error && errors.length < 5) {
        errors.push(`${manifestKey}: ${mfRes.error}`);
      }

      if (folderDocs.length > 0 || folderLogs.length > 0) {
        const syncLogKey = `${writePrefix}/_activity_logs/${yyyy}/${mm}/${dd}/${safeTs}_sync.json`;
        const logRes = await this.putJsonArtifact(
          manifestBucket,
          syncLogKey,
          {
            schema: 'PINTA-R2-SYNC-RUN-V1',
            folderPrefix: def.folderPrefix,
            writePrefix,
            syncedAtIso,
            actor: actor?.name || actor?.employeeId || 'system',
            filesCount: folderDocs.length,
            totalBytes,
            recentLogsCount: folderLogs.length,
          },
          true
        );
        logsWritten += 1;
        if (isLiveR2 && logRes.error && errors.length < 5) {
          errors.push(`${syncLogKey}: ${logRes.error}`);
        }
      }

      folderSummariesForGlobal.push({
        folderPrefix: def.folderPrefix,
        filesCount: folderDocs.length,
        totalBytes,
        manifestKey,
        logsCount: folderLogs.length,
      });
    }

    // 3. Write immutable global sync journal under 00_system_logs/<subfolder>/YYYY/MM/DD/
    const sysWritePrefix = getFolderWritePrefix('00_system_logs');
    const logKey = `${sysWritePrefix}/${yyyy}/${mm}/${dd}/r2_sync_${safeTs}.json`;
    const globalLogPayload = {
      schema: 'PINTA-R2-GLOBAL-SYNC-LOG-V1',
      storageMode: isLiveR2 ? 'cloudflare_r2' : 'local_preview',
      subfolder: resolveVaultWriteSubfolder() || 'root',
      syncedAtIso,
      actor: actor?.name || actor?.employeeId || 'system',
      actorClassId: actor?.classId || 'system',
      wormBucket: cfg.wormBucket,
      operationalBucket: cfg.operationalBucket,
      uploaded,
      alreadyExists,
      failed,
      manifestsWritten,
      logsWritten,
      folders: folderSummariesForGlobal,
      errors,
    };
    await this.putJsonArtifact(manifestBucket, logKey, globalLogPayload, true);
    await this.putJsonArtifact(
      manifestBucket,
      `${sysWritePrefix}/r2_manifest.json`,
      globalLogPayload,
      false
    );
    logsWritten += 1;
    manifestsWritten += 1;
    this.lastGlobalSyncKey = logKey;
    if (isLiveR2) this.r2FolderSyncedSet.add('00_system_logs');

    // Record audit entry in memory + PG
    const syncAudit: VaultAuditLogEntry = {
      id: `aud-${Date.now()}-${this.auditLogs.length + 1}`,
      documentId: 'system-r2-sync',
      actorEmployeeId: actor?.employeeId ?? 'system',
      actorName: actor?.name ?? 'Система',
      actorClassId: actor?.classId ?? 'owner',
      action: 'upload',
      details: `Вивантаження в R2: +${uploaded} файлів, ${manifestsWritten} маніфестів, ${logsWritten} журналів (${logKey})`,
      createdAtIso: syncedAtIso,
    };
    this.auditLogs.unshift(syncAudit);

    return {
      storageMode: isLiveR2 ? 'cloudflare_r2' : 'local_preview',
      uploaded,
      alreadyExists,
      failed,
      manifestsWritten,
      logsWritten,
      folderCount: VAULT_FOLDER_REGISTRY.length,
      syncedAtIso,
      logKey,
      errors,
    };
  }

  private async recordAudit(params: {
    documentId: string;
    actor: VaultAccessActor & { name?: string };
    action: VaultAuditAction;
    ipAddress?: string;
    details?: string;
    persisted?: boolean;
  }): Promise<void> {
    const entry: VaultAuditLogEntry = {
      id: `aud-${Date.now()}-${this.auditLogs.length + 1}`,
      documentId: params.documentId,
      actorEmployeeId: params.actor.employeeId,
      actorName: params.actor.name,
      actorClassId: params.actor.classId,
      action: params.action,
      ipAddress: params.ipAddress,
      details: params.details,
      createdAtIso: new Date().toISOString(),
    };
    this.auditLogs.unshift(entry);
    if (!params.persisted) await appendVaultAuditLogPg({
      documentId: params.documentId,
      actorEmployeeId: params.actor.employeeId,
      actorName: params.actor.name,
      actorClassId: params.actor.classId,
      action: params.action,
      ipAddress: params.ipAddress,
      details: params.details,
    }).catch(() => {});

    const doc = this.documents.find((d) => d.id === params.documentId);
    const folderPrefix = doc
      ? getFolderPrefixFromStorageKey(doc.storageKey)
      : '00_system_logs';
    await this.recordFolderActivityLog(folderPrefix, entry, doc).catch(() => {});
  }

  async listFolders(actor: VaultAccessActor): Promise<VaultFolderSummary[]> {
    await this.hydrateFromPostgresIfNeeded();
    const accessibleDocs = filterAccessibleVaultDocuments(actor, this.documents);
    const accessibleDocIds = new Set(accessibleDocs.map((d) => d.id));
    const docById = new Map(accessibleDocs.map((d) => [d.id, d]));

    return VAULT_FOLDER_REGISTRY.filter((def) => {
      if (def.category === 'system') {
        return actor.classId === 'owner' || actor.classId === 'accountant';
      }
      return accessibleDocs.some(
        (d) => getFolderPrefixFromStorageKey(d.storageKey) === def.folderPrefix
      ) || actor.classId === 'owner' || actor.classId === 'accountant';
    }).map((def) => {
      if (def.folderPrefix === '00_system_logs') {
        const sysWritePrefix = getFolderWritePrefix('00_system_logs');
        const sysBufs = Array.from(this.objectBuffers.keys()).filter((k) =>
          k.startsWith('00_system_logs/')
        );
        const sysLogs = this.auditLogs.filter(
          (l) => l.documentId === 'system-r2-sync' || accessibleDocIds.has(l.documentId)
        );
        return {
          folderPrefix: def.folderPrefix,
          label: def.label,
          category: 'system',
          bucketKind: 'operational',
          filesCount: sysBufs.length,
          totalBytes: sysBufs.reduce((s, k) => s + (this.objectBuffers.get(k)?.length ?? 0), 0),
          wormLockedCount: 0,
          manifestKey: `${sysWritePrefix}/r2_manifest.json`,
          logPrefix: `${sysWritePrefix}/`,
          recentLogsCount: sysLogs.length,
          lastActivityAtIso: sysLogs[0]?.createdAtIso,
          r2Synced: this.r2FolderSyncedSet.has('00_system_logs'),
          sampleKeys: sysBufs.slice(0, 3),
        };
      }

      const folderWritePrefix = getFolderWritePrefix(def.folderPrefix);
      const folderDocs = accessibleDocs.filter(
        (d) => getFolderPrefixFromStorageKey(d.storageKey) === def.folderPrefix
      );
      const folderLogs = this.auditLogs.filter((l) => {
        const doc = docById.get(l.documentId);
        return doc && getFolderPrefixFromStorageKey(doc.storageKey) === def.folderPrefix;
      });
      const lastDocIso = folderDocs
        .map((d) => d.createdAtIso)
        .sort((a, b) => b.localeCompare(a))[0];
      const lastLogIso = folderLogs[0]?.createdAtIso;
      const lastActivityAtIso =
        lastLogIso && (!lastDocIso || lastLogIso > lastDocIso) ? lastLogIso : lastDocIso;

      return {
        folderPrefix: def.folderPrefix,
        label: def.label,
        category: def.category,
        bucketKind: def.bucketKind,
        filesCount: folderDocs.length,
        totalBytes: folderDocs.reduce((s, d) => s + d.sizeBytes, 0),
        wormLockedCount: folderDocs.filter((d) => d.isWormLocked).length,
        manifestKey: `${folderWritePrefix}/_folder_index.json`,
        logPrefix: `${folderWritePrefix}/_activity_logs/`,
        recentLogsCount: folderLogs.length,
        lastActivityAtIso,
        r2Synced: this.r2FolderSyncedSet.has(def.folderPrefix),
        sampleKeys: folderDocs.slice(0, 3).map((d) => d.storageKey),
      };
    });
  }

  async exportFolderManifest(
    actor: VaultAccessActor,
    rawPrefix: string
  ): Promise<{ fileName: string; content: Buffer } | null> {
    await this.hydrateFromPostgresIfNeeded();
    const prefix = String(rawPrefix || '').trim();
    const def = VAULT_FOLDER_REGISTRY.find((f) => f.folderPrefix === prefix);
    if (!def) return null;

    if (def.category === 'system' && actor.classId !== 'owner' && actor.classId !== 'accountant') {
      return null;
    }

    const accessibleDocs = filterAccessibleVaultDocuments(actor, this.documents);
    const docById = new Map(accessibleDocs.map((d) => [d.id, d]));

    const folderDocs =
      def.folderPrefix === '00_system_logs'
        ? accessibleDocs
        : accessibleDocs.filter(
            (d) => getFolderPrefixFromStorageKey(d.storageKey) === def.folderPrefix
          );

    const folderLogs =
      def.folderPrefix === '00_system_logs'
        ? this.auditLogs.slice(0, 100)
        : this.auditLogs
            .filter((l) => {
              const d = docById.get(l.documentId);
              return d && getFolderPrefixFromStorageKey(d.storageKey) === def.folderPrefix;
            })
            .slice(0, 100);

    const payload = {
      schema: 'PINTA-R2-FOLDER-MANIFEST-V1',
      generatedAtIso: new Date().toISOString(),
      lastGlobalSyncKey: this.lastGlobalSyncKey || undefined,
      folderPrefix: def.folderPrefix,
      writePrefix: getFolderWritePrefix(def.folderPrefix),
      subfolder: resolveVaultWriteSubfolder() || 'root',
      label: def.label,
      bucketKind: def.bucketKind,
      filesCount: folderDocs.length,
      totalBytes: folderDocs.reduce((s, d) => s + d.sizeBytes, 0),
      files: folderDocs.map((d) => ({
        id: d.id,
        title: d.title,
        documentNumber: d.documentNumber,
        documentDateIso: d.documentDateIso,
        storageKey: d.storageKey,
        mimeType: d.mimeType,
        sizeBytes: d.sizeBytes,
        sha256Checksum: d.sha256Checksum,
        isWormLocked: d.isWormLocked,
        retentionUntilIso: d.retentionUntilIso,
        verificationStatus: d.verificationStatus,
      })),
      operationsLog: folderLogs,
    };

    return {
      fileName: `${def.folderPrefix}_manifest_${new Date().toISOString().slice(0, 10)}.json`,
      content: Buffer.from(JSON.stringify(payload, null, 2), 'utf8'),
    };
  }

  async listDocuments(
    actor: VaultAccessActor,
    filters?: {
      category?: VaultDocCategory;
      locationId?: VaultLocationId;
      search?: string;
      edrpou?: string;
      fromIso?: string;
      toIso?: string;
    }
  ): Promise<VaultDocumentRecord[]> {
    await this.hydrateFromPostgresIfNeeded();
    let list = filterAccessibleVaultDocuments(actor, this.documents);

    if (filters?.category) {
      list = list.filter((d) => d.docCategory === filters.category);
    }
    if (filters?.locationId) {
      list = list.filter((d) => d.locationId === filters.locationId);
    }
    if (filters?.edrpou?.trim()) {
      const q = filters.edrpou.trim();
      list = list.filter((d) => d.counterpartyEdrpou?.includes(q));
    }
    if (filters?.fromIso) {
      list = list.filter((d) => d.documentDateIso >= filters.fromIso!);
    }
    if (filters?.toIso) {
      list = list.filter((d) => d.documentDateIso <= filters.toIso!);
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      list = list.filter(
        (d) =>
          d.title.toLowerCase().includes(q) ||
          (d.documentNumber ?? '').toLowerCase().includes(q) ||
          (d.counterpartyName ?? '').toLowerCase().includes(q) ||
          (d.counterpartyEdrpou ?? '').toLowerCase().includes(q) ||
          (d.ocrText ?? '').toLowerCase().includes(q) ||
          d.storageKey.toLowerCase().includes(q) ||
          d.tags.some((t) => t.toLowerCase().includes(q))
      );
    }

    return list.sort((a, b) => b.documentDateIso.localeCompare(a.documentDateIso));
  }

  getDocumentById(id: string): VaultDocumentRecord | undefined {
    return this.documents.find((d) => d.id === id);
  }

  async getDocumentByIdAsync(id: string): Promise<VaultDocumentRecord | undefined> {
    await this.hydrateFromPostgresIfNeeded();
    const local = this.documents.find((d) => d.id === id);
    if (local) return local;
    if (resolveDatabaseUrl()) {
      try {
        const existing = await listVaultDocumentsPg();
        if (existing && existing.length > 0) {
          const byKey = new Map(this.documents.map((d) => [d.storageKey, d]));
          for (const row of existing) {
            byKey.set(row.storageKey, row);
          }
          this.documents = Array.from(byKey.values()).sort((a, b) =>
            b.documentDateIso.localeCompare(a.documentDateIso)
          );
          return this.documents.find((d) => d.id === id);
        }
      } catch {
        // Fall back to in-memory result if PG lookup fails
      }
    }
    return undefined;
  }

  async uploadDocument(params: {
    actor: VaultAccessActor & { name: string };
    docCategory: VaultDocCategory;
    docSubtype: string;
    title: string;
    documentNumber?: string;
    documentDateIso: string;
    fopRnokpp?: string;
    locationId: VaultLocationId;
    counterpartyName?: string;
    counterpartyEdrpou?: string;
    amountUah?: number;
    fileName: string;
    mimeType: string;
    fileBase64: string;
    tags?: string[];
    runOcr?: boolean;
    ipAddress?: string;
    entityLinks?: VaultDocumentRecord['entityLinks'];
  }): Promise<VaultDocumentRecord> {
    await this.hydrateFromPostgresIfNeeded();
    const buffer = Buffer.from(params.fileBase64, 'base64');
    const validation = validateMagicBytesForMime(buffer, params.mimeType);
    if (!validation.valid) {
      throw new Error(validation.reason || 'Файл не пройшов перевірку безпеки.');
    }

    const { cfg } = this.getS3Client();
    const retention = computeRetentionPolicy(params.docCategory, params.documentDateIso);
    const storageBucket =
      retention.bucketKind === 'worm' ? cfg.wormBucket : cfg.operationalBucket;
    const baseKey = applyVaultWriteSubfolder(
      buildVaultStorageKey({
        docCategory: params.docCategory,
        docSubtype: params.docSubtype,
        fopRnokpp: params.fopRnokpp || DEFAULT_FOP_ENTITY_CONFIG.rnokpp,
        documentDateIso: params.documentDateIso,
        locationId: params.locationId,
        fileName: params.fileName,
        employeeId: params.actor.employeeId,
      })
    );
    const uniqueSuffix = crypto.randomBytes(3).toString('hex');
    const dotIdx = baseKey.lastIndexOf('.');
    const storageKey =
      dotIdx > 0
        ? `${baseKey.slice(0, dotIdx)}_${uniqueSuffix}${baseKey.slice(dotIdx)}`
        : `${baseKey}_${uniqueSuffix}`;

    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const writeRes = await this.putBufferToStorage(storageBucket, storageKey, buffer, params.mimeType, retention, sha256);

    const record: VaultDocumentRecord = {
      id: crypto.randomUUID(),
      docCategory: params.docCategory,
      docSubtype: params.docSubtype,
      title: params.title,
      documentNumber: params.documentNumber?.trim() || undefined,
      documentDateIso: params.documentDateIso,
      fopRnokpp: params.fopRnokpp || DEFAULT_FOP_ENTITY_CONFIG.rnokpp,
      locationId: params.locationId,
      counterpartyName: params.counterpartyName?.trim() || undefined,
      counterpartyEdrpou: params.counterpartyEdrpou?.trim() || undefined,
      amountUah: params.amountUah,
      storageBucket,
      storageKey,
      mimeType: params.mimeType,
      sizeBytes: buffer.length,
      sha256Checksum: sha256,
      isWormLocked: retention.isWormLocked,
      wormLockMode: retention.wormLockMode,
      retentionUntilIso: retention.retentionUntilIso,
      verificationStatus: 'uploaded',
      ocrStatus: params.docCategory === 'primary_496' ? 'pending' : 'not_required',
      tags: params.tags ?? [],
      uploadedByEmpId: params.actor.employeeId,
      uploadedByName: params.actor.name,
      entityLinks: params.entityLinks ?? [],
      createdAtIso: new Date().toISOString(),
    };

    this.documents.unshift(record);
    await insertVaultDocumentPg(record).catch(() => {});
    await this.recordAudit({
      documentId: record.id,
      actor: params.actor,
      action: 'upload',
      ipAddress: params.ipAddress,
      details: `SHA-256 ${sha256.slice(0, 12)} · ${record.sizeBytes} B${writeRes.writtenToR2 ? ' · R2 OK' : writeRes.error ? ` · R2 err: ${writeRes.error}` : ''}`,
    });

    this.enqueueOwnerVerificationRequest({
      doc: record,
      source: 'upload',
      requestedByEmpId: params.actor.employeeId,
      requestedByName: params.actor.name,
      requestedByClassId: params.actor.classId,
      note: `Новий документ завантажено до Е-Архіву`,
      r2Written: writeRes.writtenToR2,
      r2Error: writeRes.error,
    });

    if (params.runOcr) {
      await this.runOcrExtraction(record.id, params.actor, params.ipAddress);
    }

    return record;
  }

  async archiveZReport(
    z: ZReportRecord,
    actor: VaultAccessActor & { name: string },
    options?: { source?: 'z_report' | 'simsales'; tags?: string[] }
  ): Promise<VaultDocumentRecord> {
    await this.hydrateFromPostgresIfNeeded();
    const existing = this.documents.find(
      (d) =>
        d.docCategory === 'z_report' &&
        d.entityLinks.some((l) => l.entityType === 'z_report' && l.entityId === z.id)
    );
    if (existing) return existing;

    const xmlBuf = buildZReportArchiveXml(z);
    const { cfg } = this.getS3Client();
    const locId = resolveVaultLocationId(z.outlet);
    const storageKey = applyVaultWriteSubfolder(
      buildVaultStorageKey({
        docCategory: 'z_report',
        docSubtype: 'z_xml',
        fopRnokpp: z.fopRnokpp,
        documentDateIso: z.shiftDateIso,
        locationId: locId,
        fileName: `Z_${z.shiftDateIso}_${z.prroFiscalNumber}_${z.fiscalZNumber}.xml`,
      })
    );
    const retention = computeRetentionPolicy('z_report', z.shiftDateIso);
    const sha256 = crypto.createHash('sha256').update(xmlBuf).digest('hex');
    const writeRes = await this.putBufferToStorage(cfg.wormBucket, storageKey, xmlBuf, 'application/xml', retention, sha256);

    const isSim = options?.source === 'simsales';
    const record: VaultDocumentRecord = {
      id: crypto.randomUUID(),
      docCategory: 'z_report',
      docSubtype: 'z_xml',
      title: `Фіскальний Z-звіт ${z.fiscalZNumber} (${z.outlet})`,
      documentNumber: z.fiscalZNumber,
      documentDateIso: z.shiftDateIso,
      fopRnokpp: z.fopRnokpp,
      locationId: locId,
      counterpartyName: `ПРРО #${z.prroFiscalNumber}`,
      amountUah: z.totalSalesGross,
      storageBucket: cfg.wormBucket,
      storageKey,
      mimeType: 'application/xml',
      sizeBytes: xmlBuf.length,
      sha256Checksum: sha256,
      isWormLocked: true,
      wormLockMode: 'COMPLIANCE',
      retentionUntilIso: retention.retentionUntilIso,
      verificationStatus: 'uploaded',
      ocrStatus: 'completed',
      ocrText: `${z.fiscalZNumber} ${z.prroFiscalNumber} ${z.katottgCode} ${z.totalSalesGross}`,
      tags: ['z-звіт', 'авто-архів', 'worm-5y', locId, ...(isSim ? ['simsales'] : []), ...(options?.tags ?? [])],
      uploadedByEmpId: actor.employeeId,
      uploadedByName: actor.name,
      entityLinks: [{ entityType: 'z_report', entityId: z.id, relationRole: 'primary' }],
      createdAtIso: new Date().toISOString(),
    };

    this.documents.unshift(record);
    await insertVaultDocumentPg(record).catch(() => {});
    await this.recordAudit({
      documentId: record.id,
      actor,
      action: 'upload',
      details: `Авто-архівація WORM Z-звіту ${z.fiscalZNumber}${writeRes.writtenToR2 ? ' (R2 OK)' : writeRes.error ? ` (R2 помилка: ${writeRes.error})` : ' (локальний буфер)'}`,
    });

    this.enqueueOwnerVerificationRequest({
      doc: record,
      source: isSim ? 'simsales' : 'z_report',
      requestedByEmpId: actor.employeeId,
      requestedByName: actor.name,
      requestedByClassId: actor.classId,
      note: isSim
        ? `Simsales Z-звіт ${z.fiscalZNumber} на ${z.totalSalesGross.toFixed(2)} грн`
        : `Новий Z-звіт ${z.fiscalZNumber} (${z.outlet}) на ${z.totalSalesGross.toFixed(2)} грн`,
      r2Written: writeRes.writtenToR2,
      r2Error: writeRes.error,
    });
    return record;
  }

  async archiveSaleReceipt(
    sale: ArchiveSaleReceiptInput,
    actor: VaultAccessActor & { name: string }
  ): Promise<{ doc: VaultDocumentRecord; r2Written: boolean; r2Error?: string }> {
    await this.hydrateFromPostgresIfNeeded();
    const existing = this.documents.find(
      (d) =>
        d.docSubtype === 'pos_sale' &&
        d.entityLinks.some((l) => l.entityType === 'receipt' && l.entityId === sale.receiptId)
    );
    if (existing) {
      const ws = this.getLastR2WriteResult(existing.storageKey);
      return { doc: existing, r2Written: ws.writtenToR2, r2Error: ws.error };
    }

    const fopRnokpp = sale.fopRnokpp || DEFAULT_FOP_ENTITY_CONFIG.rnokpp;
    const dateIso =
      sale.dateIso && /^\d{4}-\d{2}-\d{2}$/.test(sale.dateIso)
        ? sale.dateIso
        : (sale.createdAtIso || new Date().toISOString()).slice(0, 10);
    const [yyyy, mm] = dateIso.split('-');
    const locId = resolveVaultLocationId(sale.outlet);
    const safeNum = String(sale.receiptNumber || sale.receiptId)
      .replace(/[^\w.-]+/g, '_')
      .slice(0, 64);
    const storageKey = applyVaultWriteSubfolder(
      `02_fiscal_z_reports/${fopRnokpp}/${yyyy}/${mm}/${locId}/sales/SALE_${dateIso}_${safeNum}.xml`
    );
    const xmlBuf = buildSaleReceiptXml(sale, fopRnokpp);
    const { cfg } = this.getS3Client();
    const retention = computeRetentionPolicy('z_report', dateIso);
    const sha256 = crypto.createHash('sha256').update(xmlBuf).digest('hex');
    const writeRes = await this.putBufferToStorage(
      cfg.wormBucket,
      storageKey,
      xmlBuf,
      'application/xml',
      retention,
      sha256
    );

    const record: VaultDocumentRecord = {
      id: crypto.randomUUID(),
      docCategory: 'operational',
      docSubtype: 'pos_sale',
      title: `Чек продажу ${sale.receiptNumber} (${sale.outlet} · ${sale.paymentMethod})`,
      documentNumber: sale.receiptNumber,
      documentDateIso: dateIso,
      fopRnokpp,
      locationId: locId,
      counterpartyName: sale.counterparty || `Продаж · ${sale.outlet}`,
      amountUah: Math.round(sale.totalAmount * 100) / 100,
      storageBucket: cfg.wormBucket,
      storageKey,
      mimeType: 'application/xml',
      sizeBytes: xmlBuf.length,
      sha256Checksum: sha256,
      isWormLocked: true,
      wormLockMode: 'COMPLIANCE',
      retentionUntilIso: retention.retentionUntilIso,
      verificationStatus: 'uploaded',
      ocrStatus: 'completed',
      ocrText: `${sale.receiptNumber} ${sale.outlet} ${sale.paymentMethod} ${sale.totalAmount.toFixed(2)} ${sale.items.map((i) => i.name).join(' ')}`,
      tags: ['продаж', 'чек', sale.source, locId],
      uploadedByEmpId: actor.employeeId,
      uploadedByName: actor.name,
      entityLinks: [{ entityType: 'receipt', entityId: sale.receiptId, relationRole: 'primary' }],
      createdAtIso: sale.createdAtIso || new Date().toISOString(),
    };

    this.documents.unshift(record);
    await insertVaultDocumentPg(record).catch(() => {});
    await this.recordAudit({
      documentId: record.id,
      actor,
      action: 'upload',
      details: `Авто-архівація чеку ${sale.receiptNumber} (${sale.source}) на ${sale.totalAmount.toFixed(2)} грн${writeRes.writtenToR2 ? ' · R2 OK' : writeRes.error ? ` · R2 err: ${writeRes.error}` : ''}`,
    });

    this.enqueueOwnerVerificationRequest({
      doc: record,
      source: sale.source === 'simsales' ? 'simsales' : 'pos',
      requestedByEmpId: actor.employeeId,
      requestedByName: actor.name,
      requestedByClassId: actor.classId,
      note:
        sale.source === 'simsales'
          ? `Simsales чек ${sale.receiptNumber} (${sale.paymentMethod}) на ${sale.totalAmount.toFixed(2)} грн`
          : `Продаж ${sale.receiptNumber} (${sale.paymentMethod}) на ${sale.totalAmount.toFixed(2)} грн`,
      r2Written: writeRes.writtenToR2,
      r2Error: writeRes.error,
    });

    return { doc: record, r2Written: writeRes.writtenToR2, r2Error: writeRes.error };
  }

  async archiveTransferWaybill(
    transfer: StoreTransfer,
    fopRnokpp: string,
    actor: VaultAccessActor & { name: string },
    options?: { source?: 'transfer' | 'simsales' }
  ): Promise<VaultDocumentRecord> {
    await this.hydrateFromPostgresIfNeeded();
    const existing = this.documents.find(
      (d) =>
        d.docCategory === 'transfer' &&
        d.entityLinks.some((l) => l.entityType === 'transfer' && l.entityId === transfer.id)
    );
    if (existing) return existing;

    const dateIso = transfer.isoDate ?? new Date().toISOString().slice(0, 10);
    const xmlBuf = buildTransferWaybillXml(transfer, fopRnokpp);
    const { cfg } = this.getS3Client();
    const locId = resolveVaultLocationId(transfer.toOutlet);
    const storageKey = applyVaultWriteSubfolder(
      buildVaultStorageKey({
        docCategory: 'transfer',
        docSubtype: 'outlet_to_outlet',
        fopRnokpp,
        documentDateIso: dateIso,
        locationId: locId,
        fileName: `${transfer.number}_${dateIso}.xml`,
      })
    );
    const retention = computeRetentionPolicy('transfer', dateIso);
    const sha256 = crypto.createHash('sha256').update(xmlBuf).digest('hex');
    const writeRes = await this.putBufferToStorage(cfg.wormBucket, storageKey, xmlBuf, 'application/xml', retention, sha256);

    const totalCost = transfer.items.reduce(
      (s, it) => s + it.qty * (it.costPriceUnit ?? 55),
      0
    );
    const isSim = options?.source === 'simsales';

    const record: VaultDocumentRecord = {
      id: crypto.randomUUID(),
      docCategory: 'transfer',
      docSubtype: 'outlet_to_outlet',
      title: `Накладна переміщення ${transfer.number} (${transfer.fromOutlet} → ${transfer.toOutlet})`,
      documentNumber: transfer.number,
      documentDateIso: dateIso,
      fopRnokpp,
      locationId: locId,
      counterpartyName: `${transfer.fromOutlet} → ${transfer.toOutlet}`,
      amountUah: Math.round(totalCost * 100) / 100,
      storageBucket: cfg.wormBucket,
      storageKey,
      mimeType: 'application/xml',
      sizeBytes: xmlBuf.length,
      sha256Checksum: sha256,
      isWormLocked: true,
      wormLockMode: 'GOVERNANCE',
      retentionUntilIso: retention.retentionUntilIso,
      verificationStatus: transfer.accountantVerified ? 'verified_by_accountant' : 'uploaded',
      ocrStatus: 'completed',
      ocrText: `${transfer.number} ${transfer.fromOutlet} ${transfer.toOutlet} ${transfer.items.map((i) => i.productName).join(' ')}`,
      tags: ['переміщення', 'авто-архів', locId, ...(isSim ? ['simsales'] : [])],
      uploadedByEmpId: actor.employeeId,
      uploadedByName: actor.name,
      entityLinks: [{ entityType: 'transfer', entityId: transfer.id, relationRole: 'primary' }],
      createdAtIso: new Date().toISOString(),
    };

    this.documents.unshift(record);
    await insertVaultDocumentPg(record).catch(() => {});
    await this.recordAudit({
      documentId: record.id,
      actor,
      action: 'upload',
      details: `Авто-архівація накладної переміщення ${transfer.number}${writeRes.writtenToR2 ? ' (R2 OK)' : writeRes.error ? ` (R2 err: ${writeRes.error})` : ''}`,
    });

    this.enqueueOwnerVerificationRequest({
      doc: record,
      source: isSim ? 'simsales' : 'transfer',
      requestedByEmpId: actor.employeeId,
      requestedByName: actor.name,
      requestedByClassId: actor.classId,
      note: isSim
        ? `Simsales переміщення ${transfer.number} (${transfer.fromOutlet} → ${transfer.toOutlet})`
        : `Накладна переміщення ${transfer.number} (${transfer.fromOutlet} → ${transfer.toOutlet})`,
      r2Written: writeRes.writtenToR2,
      r2Error: writeRes.error,
    });
    return record;
  }

  async listVerificationRequests(
    actor: VaultAccessActor,
    statusFilter?: 'pending' | 'approved' | 'rejected' | 'all'
  ): Promise<{ requests: VaultVerificationRequest[]; pendingCount: number }> {
    await this.hydrateFromPostgresIfNeeded();
    const accessibleIds = new Set(filterAccessibleVaultDocuments(actor, this.documents).map((d) => d.id));
    const visible = this.verificationRequests.filter(
      (r) => actor.classId === 'owner' || actor.classId === 'accountant' || accessibleIds.has(r.documentId)
    );
    const pendingCount = visible.filter((r) => r.status === 'pending').length;
    const filtered =
      !statusFilter || statusFilter === 'all'
        ? visible
        : visible.filter((r) => r.status === statusFilter);
    return { requests: filtered, pendingCount };
  }

  async createVerificationRequest(params: {
    documentId: string;
    actor: VaultAccessActor & { name: string };
    note?: string;
    ipAddress?: string;
  }): Promise<VaultVerificationRequest> {
    await this.hydrateFromPostgresIfNeeded();
    const doc = this.getDocumentById(params.documentId);
    if (!doc) throw new Error('Документ не знайдено.');
    if (!canAccessVaultDocument(params.actor, doc, 'read')) {
      throw new Error('Немає доступу до цього документа.');
    }
    const source: VaultVerificationRequest['source'] = doc.tags.includes('simsales')
      ? 'simsales'
      : doc.docCategory === 'z_report'
      ? 'z_report'
      : doc.docSubtype === 'pos_sale'
      ? 'pos'
      : doc.docCategory === 'transfer'
      ? 'transfer'
      : 'upload';
    const req = this.enqueueOwnerVerificationRequest({
      doc,
      source,
      requestedByEmpId: params.actor.employeeId,
      requestedByName: params.actor.name,
      requestedByClassId: params.actor.classId,
      note: params.note?.trim() || `Запит на верифікацію власником від ${params.actor.name}`,
    });
    await this.recordAudit({
      documentId: doc.id,
      actor: params.actor,
      action: 'verify',
      ipAddress: params.ipAddress,
      details: `Надіслано власнику на верифікацію (${req.id})`,
    });
    return req;
  }

  async resolveVerificationRequest(params: {
    requestId: string;
    decision: 'approved' | 'rejected';
    actor: VaultAccessActor & { name: string };
    note?: string;
    ipAddress?: string;
  }): Promise<{ request: VaultVerificationRequest; document: VaultDocumentRecord }> {
    await this.hydrateFromPostgresIfNeeded();
    const req = this.verificationRequests.find((r) => r.id === params.requestId);
    if (!req) throw new Error('Запит на верифікацію не знайдено.');
    if (params.actor.classId !== 'owner') {
      throw new Error('Підтверджувати або відхиляти запити на верифікацію може лише Власник.');
    }

    const docStatus: VaultVerificationStatus =
      params.decision === 'approved' ? 'approved_by_owner' : 'rejected';
    const updatedDoc = await this.verifyDocument({
      documentId: req.documentId,
      status: docStatus,
      actor: params.actor,
      ipAddress: params.ipAddress,
    });

    req.status = params.decision;
    req.resolvedAtIso = new Date().toISOString();
    req.resolvedByEmpId = params.actor.employeeId;
    req.resolvedByName = params.actor.name;
    if (params.note?.trim()) {
      req.note = params.note.trim();
    }
    return { request: req, document: updatedDoc };
  }

  clearSimsalesVerificationRequests(): number {
    const before = this.verificationRequests.length;
    this.verificationRequests = this.verificationRequests.filter(
      (r) => !(r.source === 'simsales' && r.status === 'pending')
    );
    return before - this.verificationRequests.length;
  }

  async createPresignedUpload(params: {
    actor: VaultAccessActor & { name: string };
    docCategory: VaultDocCategory;
    docSubtype: string;
    title: string;
    documentNumber?: string;
    documentDateIso: string;
    fopRnokpp?: string;
    locationId: VaultLocationId;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
  }): Promise<{
    document: VaultDocumentRecord;
    uploadMode: 'r2_presigned_put' | 'server_gateway';
    uploadUrl: string;
    expiresInSeconds: number;
  }> {
    await this.hydrateFromPostgresIfNeeded();
    if (!VAULT_ALLOWED_MIME_TYPES.has(params.mimeType)) {
      throw new Error(`Недозволений MIME-тип файлу: ${params.mimeType}`);
    }
    if (params.sizeBytes <= 0 || params.sizeBytes > VAULT_MAX_FILE_BYTES) {
      throw new Error('Неприпустимий розмір файлу (допустимо до 25 МБ).');
    }

    const { client, cfg } = this.getS3Client();
    const retention = computeRetentionPolicy(params.docCategory, params.documentDateIso);
    const storageBucket =
      retention.bucketKind === 'worm' ? cfg.wormBucket : cfg.operationalBucket;
    const baseKey = applyVaultWriteSubfolder(
      buildVaultStorageKey({
        docCategory: params.docCategory,
        docSubtype: params.docSubtype,
        fopRnokpp: params.fopRnokpp || DEFAULT_FOP_ENTITY_CONFIG.rnokpp,
        documentDateIso: params.documentDateIso,
        locationId: params.locationId,
        fileName: params.fileName,
        employeeId: params.actor.employeeId,
      })
    );
    const dotIdx = baseKey.lastIndexOf('.');
    const uniqueSuffix = crypto.randomBytes(3).toString('hex');
    const storageKey =
      dotIdx > 0
        ? `${baseKey.slice(0, dotIdx)}_${uniqueSuffix}${baseKey.slice(dotIdx)}`
        : `${baseKey}_${uniqueSuffix}`;

    const record: VaultDocumentRecord = {
      id: crypto.randomUUID(),
      docCategory: params.docCategory,
      docSubtype: params.docSubtype,
      title: params.title,
      documentNumber: params.documentNumber?.trim() || undefined,
      documentDateIso: params.documentDateIso,
      fopRnokpp: params.fopRnokpp || DEFAULT_FOP_ENTITY_CONFIG.rnokpp,
      locationId: params.locationId,
      storageBucket,
      storageKey,
      mimeType: params.mimeType,
      sizeBytes: params.sizeBytes,
      sha256Checksum: '0'.repeat(64),
      isWormLocked: retention.isWormLocked,
      wormLockMode: retention.wormLockMode,
      retentionUntilIso: retention.retentionUntilIso,
      verificationStatus: 'uploaded',
      ocrStatus: params.docCategory === 'primary_496' ? 'pending' : 'not_required',
      tags: ['presigned-put'],
      uploadedByEmpId: params.actor.employeeId,
      uploadedByName: params.actor.name,
      entityLinks: [],
      createdAtIso: new Date().toISOString(),
    };

    this.documents.unshift(record);
    await insertVaultDocumentPg(record).catch(() => {});

    const ttl = 180;
    if (client && cfg.configured) {
      const cmd = new PutObjectCommand({
        Bucket: storageBucket,
        Key: storageKey,
        ContentType: params.mimeType,
      });
      const uploadUrl = await getSignedUrl(client, cmd, { expiresIn: ttl });
      return {
        document: record,
        uploadMode: 'r2_presigned_put',
        uploadUrl,
        expiresInSeconds: ttl,
      };
    }

    return {
      document: record,
      uploadMode: 'server_gateway',
      uploadUrl: '/api/vault/upload',
      expiresInSeconds: ttl,
    };
  }

  async confirmPresignedUpload(
    docId: string,
    actor: VaultAccessActor & { name: string }
  ): Promise<VaultDocumentRecord> {
    const doc = this.getDocumentById(docId);
    if (!doc) throw new Error('Документ не знайдено.');
    const { client, cfg } = this.getS3Client();
    if (client && cfg.configured) {
      const head = await client.send(
        new HeadObjectCommand({ Bucket: doc.storageBucket, Key: doc.storageKey })
      );
      if (typeof head.ContentLength === 'number') {
        doc.sizeBytes = head.ContentLength;
      }
    }
    await this.recordAudit({
      documentId: doc.id,
      actor,
      action: 'upload',
      details: `Підтверджено пряме завантаження в R2 (${doc.storageKey})`,
    });
    return doc;
  }

  private signObjectToken(payload: SignedDownloadTokenPayload): string {
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(body)
      .digest('base64url');
    return `${body}.${sig}`;
  }

  verifyObjectToken(token: string): SignedDownloadTokenPayload | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    const expected = crypto
      .createHmac('sha256', this.signingSecret)
      .update(body)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    try {
      const parsed = JSON.parse(
        Buffer.from(body, 'base64url').toString('utf8')
      ) as SignedDownloadTokenPayload;
      if (!parsed.exp || Date.now() > parsed.exp) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  async createPresignedDownload(params: {
    documentId: string;
    actor: VaultAccessActor & { name: string };
    ttlSeconds?: number;
    ipAddress?: string;
  }): Promise<{
    url: string;
    expiresInSeconds: number;
    expiresAtIso: string;
    mode: 'cloudflare_r2' | 'local_preview';
    fileName: string;
    mimeType: string;
  }> {
    await this.hydrateFromPostgresIfNeeded();
    const doc = this.getDocumentById(params.documentId);
    if (!doc) {
      throw new Error('Документ не знайдено в каталозі.');
    }
    if (!canAccessVaultDocument(params.actor, doc, 'read')) {
      throw new Error('Недостатньо прав доступу до цієї категорії або локації документа.');
    }

    // Clamp strictly between 60 and 300s per Section 6.3
    const ttl = Math.min(Math.max(params.ttlSeconds ?? VAULT_PRESIGN_TTL_SECONDS, 60), 300);
    const expiresAtIso = new Date(Date.now() + ttl * 1000).toISOString();
    const fileName = doc.storageKey.split('/').pop() || `${doc.id}.bin`;

    await this.recordAudit({
      documentId: doc.id,
      actor: params.actor,
      action: 'view_presigned',
      ipAddress: params.ipAddress,
      details: `Presigned URL (TTL ${ttl}с)`,
    });

    const { client, cfg } = this.getS3Client();
    if (client && cfg.configured && !this.objectBuffers.has(doc.storageKey)) {
      const cmd = new GetObjectCommand({
        Bucket: doc.storageBucket,
        Key: doc.storageKey,
        ResponseContentDisposition: `inline; filename="${fileName}"`,
      });
      const url = await getSignedUrl(client, cmd, { expiresIn: ttl });
      return {
        url,
        expiresInSeconds: ttl,
        expiresAtIso,
        mode: 'cloudflare_r2',
        fileName,
        mimeType: doc.mimeType,
      };
    }

    if (client && cfg.configured) {
      // Check if object exists in R2; if uploaded to R2, generate genuine R2 presigned URL
      try {
        await client.send(
          new HeadObjectCommand({ Bucket: doc.storageBucket, Key: doc.storageKey })
        );
        const cmd = new GetObjectCommand({
          Bucket: doc.storageBucket,
          Key: doc.storageKey,
          ResponseContentDisposition: `inline; filename="${fileName}"`,
        });
        const url = await getSignedUrl(client, cmd, { expiresIn: ttl });
        return {
          url,
          expiresInSeconds: ttl,
          expiresAtIso,
          mode: 'cloudflare_r2',
          fileName,
          mimeType: doc.mimeType,
        };
      } catch {
        // Seeded buffer preview not yet uploaded to R2; fall through to signed gateway preview token
      }
    }

    const token = this.signObjectToken({
      kind: 'doc',
      docId: doc.id,
      storageKey: doc.storageKey,
      fileName,
      mimeType: doc.mimeType,
      exp: Date.now() + ttl * 1000,
      empId: params.actor.employeeId,
      classId: params.actor.classId,
    });

    return {
      url: `/api/vault/objects/${encodeURIComponent(token)}`,
      expiresInSeconds: ttl,
      expiresAtIso,
      mode: 'local_preview',
      fileName,
      mimeType: doc.mimeType,
    };
  }

  async resolveSignedObjectBytes(
    token: string
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string } | null> {
    const payload = this.verifyObjectToken(token);
    if (!payload) return null;

    if (payload.kind === 'bundle') {
      const entry = this.tempBundles.get(payload.fileName);
      if (!entry || Date.now() > entry.expiresAt) return null;
      return {
        buffer: entry.buffer,
        mimeType: 'application/zip',
        fileName: entry.fileName,
      };
    }

    if (!payload.docId || !payload.storageKey) return null;
    const localBuf = this.objectBuffers.get(payload.storageKey);
    if (localBuf) {
      await this.recordAudit({
        documentId: payload.docId,
        actor: { employeeId: payload.empId, classId: payload.classId },
        action: 'download',
        details: `Завантаження через підписане посилання (${payload.fileName})`,
      });
      return {
        buffer: localBuf,
        mimeType: payload.mimeType,
        fileName: payload.fileName,
      };
    }

    const doc = this.getDocumentById(payload.docId);
    const { client, cfg } = this.getS3Client();
    if (doc && client && cfg.configured) {
      const obj = await client.send(
        new GetObjectCommand({ Bucket: doc.storageBucket, Key: doc.storageKey })
      );
      if (obj.Body) {
        const bytes = await obj.Body.transformToByteArray();
        const buffer = Buffer.from(bytes);
        await this.recordAudit({
          documentId: doc.id,
          actor: { employeeId: payload.empId, classId: payload.classId },
          action: 'download',
          details: `Завантаження з R2 (${payload.fileName})`,
        });
        return {
          buffer,
          mimeType: payload.mimeType,
          fileName: payload.fileName,
        };
      }
    }

    return null;
  }

  async verifyDocument(params: {
    documentId: string;
    status: VaultVerificationStatus;
    actor: VaultAccessActor & { name: string };
    ipAddress?: string;
  }): Promise<VaultDocumentRecord> {
    await this.hydrateFromPostgresIfNeeded();
    const doc = this.getDocumentById(params.documentId);
    if (!doc) throw new Error('Документ не знайдено.');
    if (!canAccessVaultDocument(params.actor, doc, 'verify')) {
      throw new Error('Верифікувати документи цієї категорії може лише Бухгалтер або Власник.');
    }

    doc.verificationStatus = params.status;
    doc.verifiedByEmpId = params.actor.employeeId;
    doc.verifiedByName = params.actor.name;

    await updateVaultDocumentVerificationPg({
      documentId: doc.id,
      verificationStatus: params.status,
      verifiedByEmpId: params.actor.employeeId,
      verifiedByName: params.actor.name,
    }).catch(() => {});

    if (params.status === 'approved_by_owner' || params.status === 'rejected') {
      for (const vr of this.verificationRequests) {
        if (vr.documentId === doc.id && vr.status === 'pending') {
          vr.status = params.status === 'approved_by_owner' ? 'approved' : 'rejected';
          vr.resolvedAtIso = new Date().toISOString();
          vr.resolvedByEmpId = params.actor.employeeId;
          vr.resolvedByName = params.actor.name;
        }
      }
    } else if (params.status === 'verified_by_accountant') {
      this.enqueueOwnerVerificationRequest({
        doc,
        source: doc.tags.includes('simsales')
          ? 'simsales'
          : doc.docCategory === 'z_report'
          ? 'z_report'
          : doc.docSubtype === 'pos_sale'
          ? 'pos'
          : doc.docCategory === 'transfer'
          ? 'transfer'
          : 'upload',
        requestedByEmpId: params.actor.employeeId,
        requestedByName: params.actor.name,
        requestedByClassId: params.actor.classId,
        note: `Перевірено бухгалтером (${params.actor.name}) — потрібне затвердження власником`,
      });
    }

    await this.recordAudit({
      documentId: doc.id,
      actor: params.actor,
      action: 'verify',
      ipAddress: params.ipAddress,
      details: `Статус верифікації → ${params.status}`,
    });
    return doc;
  }

  // The queue can run in another process. Update only the OCR fields of cached entries.
  async readQueueDocuments(ids: string[]): Promise<VaultDocumentRecord[]> {
    if (!ids.length) return [];
    const rows = await listVaultDocumentsPg(undefined, ids);
    if (!rows) throw new Error('Queue catalog unavailable');
    for (const row of rows) {
      const cached = this.getDocumentById(row.id);
      if (!cached) this.documents.push(row);
      else if (row.ocrStatus === 'completed') {
        cached.ocrStatus = row.ocrStatus;
        cached.ocrText = row.ocrText;
        cached.ocrExtracted = row.ocrExtracted;
        cached.ocrError = undefined;
      }
    }
    return rows;
  }

  async runOcrExtraction(
    documentId: string,
    actor: VaultAccessActor & { name: string },
    ipAddress?: string,
    options?: {
      applyMetadata?: boolean;
      queued?: {
        source: VaultDocumentRecord;
        save: (text: string, data: VaultOcrExtractedData) => Promise<boolean>;
      };
    }
  ): Promise<VaultDocumentRecord> {
    if (!options?.queued) await this.hydrateFromPostgresIfNeeded();
    const doc = options?.queued?.source ?? this.getDocumentById(documentId);
    if (doc && doc.id !== documentId) throw new Error('OCR document mismatch');
    if (!doc) throw new Error('Документ не знайдено.');
    if (!canAccessVaultDocument(actor, doc, 'ocr') && actor.classId !== 'owner') {
      throw new Error('Запуск OCR-розпізнавання доступний Бухгалтеру, Керівнику або Власнику.');
    }

    const mimeNormalized = (doc.mimeType || '').split(';')[0].trim().toLowerCase();
    if (!isSupportedOcrMimeType(mimeNormalized)) {
      const msg = `Формат «${mimeNormalized || 'невідомий'}» не підтримується для OCR (дозволено PDF, JPG, PNG, WEBP, XML, CSV, TXT).`;
      doc.ocrStatus = 'failed';
      doc.ocrError = msg;
      await this.recordAudit({
        documentId: doc.id,
        actor,
        action: 'ocr_extract',
        ipAddress,
        details: `OCR відхилено: ${msg}`,
      });
      throw new Error(msg);
    }

    let buffer = this.objectBuffers.get(doc.storageKey);
    let r2ReadError: string | undefined;
    if (!buffer) {
      const { client, cfg } = this.getS3Client();
      if (client && cfg.configured) {
        try {
          const obj = await client.send(
            new GetObjectCommand({ Bucket: doc.storageBucket, Key: doc.storageKey })
          );
          if (obj.Body) {
            buffer = Buffer.from(await obj.Body.transformToByteArray());
          }
        } catch (err) {
          r2ReadError = err instanceof Error ? err.message : 'Помилка читання файлу з R2.';
        }
      }
    }

    let extracted: VaultOcrExtractedData | null = null;
    let fallbackReason: string | undefined;
    const ai = this.provideAiClient?.();
    const isMultimodal = OCR_MULTIMODAL_MIMES.has(mimeNormalized);

    if (isMultimodal) {
      if (!ai) {
        fallbackReason = 'Gemini AI не налаштований на сервері — виконано резервний текстовий аналіз метаданих.';
      } else if (!buffer) {
        fallbackReason = r2ReadError
          ? `Файл не вдалося прочитати зі сховища R2 (${r2ReadError.slice(0, 120)}) — виконано аналіз метаданих.`
          : 'Бінарний вміст файлу відсутній локально та в R2 — виконано аналіз метаданих.';
      } else if (buffer.byteLength > OCR_MAX_INLINE_BYTES) {
        fallbackReason = `Файл перевищує ліміт inline OCR (15 МБ) — виконано резервний текстовий аналіз.`;
      } else {
        const ocrModel = 'gemini-helium';
        const inputBlock =
          mimeNormalized === 'application/pdf'
            ? {
                type: 'document' as const,
                mime_type: mimeNormalized,
                data: buffer.toString('base64'),
              }
            : {
                type: 'image' as const,
                mime_type: mimeNormalized,
                data: buffer.toString('base64'),
              };

        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const interaction = await ai.interactions.create({
              model: ocrModel,
              input: [
                inputBlock,
                {
                  type: 'text',
                  text: 'Extract Ukrainian supplier invoice, waybill (Наказ №496), Z-report, license, or tax document fields strictly as JSON. Use YYYY-MM-DD for documentDateIso, 8-10 digits only for counterpartyEdrpou, numeric total for amountUah, and 4-10 digit UKT ZED codes (e.g. 2203000900) in uktzedCodes. Write rawSummary briefly in Ukrainian (max 350 chars).',
                },
              ],
              store: false,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: {
                  type: 'object',
                  properties: {
                    documentNumber: { type: 'string' },
                    documentDateIso: { type: 'string' },
                    counterpartyName: { type: 'string' },
                    counterpartyEdrpou: { type: 'string' },
                    amountUah: { type: 'number' },
                    uktzedCodes: { type: 'array', items: { type: 'string' } },
                    hasExciseGoods: { type: 'boolean' },
                    rawSummary: { type: 'string' },
                  },
                  required: ['uktzedCodes', 'hasExciseGoods', 'rawSummary'],
                },
              },
            });

            const rawJson = interaction.output_text?.trim();
            if (!rawJson) {
              fallbackReason = 'Gemini AI повернув порожню відповідь — виконано резервний аналіз.';
              break;
            }
            const parsed = JSON.parse(rawJson) as Record<string, unknown>;
            const normalized = normalizeVaultOcrFields(parsed, {
              documentNumber: doc.documentNumber,
              documentDateIso: doc.documentDateIso,
              counterpartyName: doc.counterpartyName,
              counterpartyEdrpou: doc.counterpartyEdrpou,
              amountUah: doc.amountUah,
              title: doc.title,
            });
            extracted = {
              ...normalized,
              confidencePct: 96,
              engine: 'gemini_vision',
              modelUsed: ocrModel,
              extractedAtIso: new Date().toISOString(),
            };
            fallbackReason = undefined;
            break;
          } catch (err) {
            if (isGeminiAuthFailure(err)) {
              markGeminiAuthRejected(resolveApiKey());
              fallbackReason = 'Ключ Gemini AI недійсний або не має доступу — виконано резервний текстовий аналіз.';
              break;
            }
            const status = (err as { status?: number })?.status;
            const retryable = status === 429 || (typeof status === 'number' && status >= 500);
            if (retryable && attempt === 0) {
              await new Promise((r) => setTimeout(r, 450));
              continue;
            }
            fallbackReason =
              status === 429
                ? 'Перевищено ліміт запитів Gemini AI — виконано резервний текстовий аналіз.'
                : 'Тимчасова помилка сервісу Gemini AI — виконано резервний текстовий аналіз.';
            break;
          }
        }
      }
    }

    if (!extracted) {
      const textSample = buffer
        ? isMultimodal
          ? ''
          : buffer.toString('utf8').slice(0, 200_000)
        : doc.title;
      const baseText = `${doc.title} ${doc.documentNumber ?? ''} ${doc.counterpartyName ?? ''} ${doc.counterpartyEdrpou ?? ''} ${textSample}`;
      const heuristic = extractStructuredOcrFromText(baseText, doc.title);
      const normalized = normalizeVaultOcrFields(heuristic as unknown as Record<string, unknown>, {
        documentNumber: doc.documentNumber,
        documentDateIso: doc.documentDateIso,
        counterpartyName: doc.counterpartyName,
        counterpartyEdrpou: doc.counterpartyEdrpou,
        amountUah: doc.amountUah,
        title: doc.title,
      });
      extracted = {
        ...normalized,
        confidencePct: fallbackReason ? Math.min(heuristic.confidencePct, 74) : heuristic.confidencePct,
        engine:
          !isMultimodal && textSample.trim().startsWith('<')
            ? 'xml_parser'
            : heuristic.engine,
        fallbackReason,
        extractedAtIso: new Date().toISOString(),
      };
    }

    const ocrText = [
      extracted.documentNumber,
      extracted.counterpartyName,
      extracted.counterpartyEdrpou,
      extracted.uktzedCodes.join(' '),
      extracted.rawSummary,
    ]
      .filter(Boolean)
      .join(' ');

    const shouldApply = Boolean(options?.applyMetadata);
    extracted.appliedToDocument = shouldApply;

    if (options?.queued) {
      // A title-only fallback is not a successful scan. Let the worker retry.
      if (extracted.engine !== 'gemini_vision' || extracted.fallbackReason || !buffer) throw new Error('OCR unavailable');
      const saved = await options.queued.save(ocrText, extracted);
      if (saved) {
        const updated = { ...doc, ocrStatus: 'completed' as const, ocrExtracted: extracted, ocrText };
        const cached = this.getDocumentById(doc.id);
        if (cached) Object.assign(cached, { ocrStatus: 'completed', ocrExtracted: extracted, ocrText, ocrError: undefined });
        await this.recordAudit({
          documentId: doc.id, actor, action: 'ocr_extract', ipAddress,
          details: 'Пакетне OCR · без застосування реквізитів',
          persisted: true,
        });
        return updated;
      }
      return doc;
    }

    doc.ocrStatus = 'completed';
    doc.ocrError = undefined;
    doc.ocrExtracted = extracted;
    doc.ocrText = ocrText;

    if (shouldApply) {
      if (extracted.documentDateIso) doc.documentDateIso = extracted.documentDateIso;
      if (extracted.counterpartyName) doc.counterpartyName = extracted.counterpartyName;
      if (extracted.counterpartyEdrpou) doc.counterpartyEdrpou = extracted.counterpartyEdrpou;
      if (extracted.documentNumber) doc.documentNumber = extracted.documentNumber;
      if (typeof extracted.amountUah === 'number') doc.amountUah = extracted.amountUah;
    } else {
      if (!doc.counterpartyEdrpou && extracted.counterpartyEdrpou) {
        doc.counterpartyEdrpou = extracted.counterpartyEdrpou;
      }
      if (!doc.documentNumber && extracted.documentNumber) {
        doc.documentNumber = extracted.documentNumber;
      }
    }

    await updateVaultDocumentOcrPg({
      documentId: doc.id,
      ocrStatus: 'completed',
      ocrText,
      ocrExtracted: extracted,
      documentDateIso: extracted.documentDateIso,
      counterpartyEdrpou: extracted.counterpartyEdrpou,
      counterpartyName: extracted.counterpartyName,
      documentNumber: extracted.documentNumber,
      amountUah: extracted.amountUah,
      overwriteMetadata: shouldApply,
    }).catch(() => {});

    await this.recordAudit({
      documentId: doc.id,
      actor,
      action: 'ocr_extract',
      ipAddress,
      details: `OCR (${extracted.engine}${extracted.modelUsed ? ` · ${extracted.modelUsed}` : ''})${
        extracted.fallbackReason ? ' [fallback]' : ''
      }${shouldApply ? ' [реквізити застосовано]' : ''} · УКТ ЗЕД: ${
        extracted.uktzedCodes.join(', ') || '—'
      }`,
    });

    return doc;
  }

  async applyOcrMetadataToDocument(
    documentId: string,
    actor: VaultAccessActor & { name: string },
    ipAddress?: string
  ): Promise<VaultDocumentRecord> {
    await this.hydrateFromPostgresIfNeeded();
    const doc = this.getDocumentById(documentId);
    if (!doc) throw new Error('Документ не знайдено.');
    if (!canAccessVaultDocument(actor, doc, 'ocr') && actor.classId !== 'owner') {
      throw new Error('Застосування OCR-реквізитів доступне Бухгалтеру, Керівнику або Власнику.');
    }
    if (!doc.ocrExtracted) {
      throw new Error('Спочатку виконайте OCR-розпізнавання документа.');
    }

    const ex = doc.ocrExtracted;
    if (ex.documentDateIso) doc.documentDateIso = ex.documentDateIso;
    if (ex.counterpartyName) doc.counterpartyName = ex.counterpartyName;
    if (ex.counterpartyEdrpou) doc.counterpartyEdrpou = ex.counterpartyEdrpou;
    if (ex.documentNumber) doc.documentNumber = ex.documentNumber;
    if (typeof ex.amountUah === 'number') doc.amountUah = ex.amountUah;

    doc.ocrExtracted = {
      ...ex,
      appliedToDocument: true,
    };

    await updateVaultDocumentOcrPg({
      documentId: doc.id,
      ocrStatus: doc.ocrStatus,
      ocrText: doc.ocrText ?? '',
      ocrExtracted: doc.ocrExtracted,
      documentDateIso: ex.documentDateIso,
      counterpartyEdrpou: ex.counterpartyEdrpou,
      counterpartyName: ex.counterpartyName,
      documentNumber: ex.documentNumber,
      amountUah: ex.amountUah,
      overwriteMetadata: true,
    }).catch(() => {});

    await this.recordAudit({
      documentId: doc.id,
      actor,
      action: 'ocr_extract',
      ipAddress,
      details: `Застосовано OCR-реквізити до картки документа (№ ${ex.documentNumber ?? '—'}, ЄДРПОУ ${
        ex.counterpartyEdrpou ?? '—'
      })`,
    });

    return doc;
  }

  async getAuditLogsForDocument(
    documentId: string,
    actor: VaultAccessActor
  ): Promise<VaultAuditLogEntry[]> {
    await this.hydrateFromPostgresIfNeeded();
    const doc = this.getDocumentById(documentId);
    if (!doc) throw new Error('Документ не знайдено.');
    if (!canAccessVaultDocument(actor, doc, 'read')) {
      throw new Error('Недостатньо прав для перегляду аудит-логу документа.');
    }

    const pgLogs = await listVaultAuditLogsPg(documentId).catch(() => null);
    if (pgLogs && pgLogs.length > 0) return pgLogs;
    return this.auditLogs.filter((l) => l.documentId === documentId);
  }

  /**
   * Stage-2 Prep: «Перевірка ДПС за 10 секунд» (Inspect-Ready Bundle)
   * Assembles 20-OPP + Alcohol License + Primary 496 Invoices + Store Transfers + Z-Reports into a real ZIP archive.
   */
  async buildDpsInspectBundle(params: {
    actor: VaultAccessActor & { name: string };
    locationId: VaultLocationId;
    fromIso: string;
    toIso: string;
    ipAddress?: string;
  }): Promise<{
    fileName: string;
    downloadUrl: string;
    expiresInSeconds: number;
    docsIncluded: number;
    totalBytes: number;
    bundleSha256: string;
    checklist: DpsBundleChecklistItem[];
  }> {
    await this.hydrateFromPostgresIfNeeded();

    const safeLocationId: VaultLocationId =
      params.actor.classId === 'cashier'
        ? resolveVaultLocationId(params.actor.assignedOutlet)
        : params.locationId;

    const accessible = filterAccessibleVaultDocuments(params.actor, this.documents).filter((d) =>
      canAccessVaultDocument(params.actor, d, 'export_bundle')
    );

    const checklist = buildDpsBundleChecklist({
      locationId: safeLocationId,
      fromIso: params.fromIso,
      toIso: params.toIso,
      docs: accessible,
    });

    const selectedDocs = accessible.filter((d) => {
      if (d.docCategory === 'license') {
        return d.locationId === safeLocationId || d.locationId === 'office';
      }
      if (d.docCategory === 'primary_496') {
        return (
          (d.locationId === safeLocationId || d.locationId === 'warehouse' || d.locationId === 'office') &&
          d.documentDateIso >= params.fromIso &&
          d.documentDateIso <= params.toIso
        );
      }
      if (d.docCategory === 'transfer' || d.docCategory === 'z_report') {
        return (
          d.locationId === safeLocationId &&
          d.documentDateIso >= params.fromIso &&
          d.documentDateIso <= params.toIso
        );
      }
      return false;
    });

    const zipEntries: ZipEntryInput[] = [];
    const { client, cfg } = this.getS3Client();

    for (const doc of selectedDocs) {
      let bytes = this.objectBuffers.get(doc.storageKey);
      if (!bytes && client && cfg.configured) {
        try {
          const obj = await client.send(
            new GetObjectCommand({ Bucket: doc.storageBucket, Key: doc.storageKey })
          );
          if (obj.Body) {
            bytes = Buffer.from(await obj.Body.transformToByteArray());
          }
        } catch {
          // Ignore R2 read error for individual file, record manifest entry
        }
      }
      if (!bytes) {
        bytes = Buffer.from(
          JSON.stringify(
            {
              id: doc.id,
              title: doc.title,
              storageKey: doc.storageKey,
              sha256Checksum: doc.sha256Checksum,
              note: 'R2 Object reference',
            },
            null,
            2
          ),
          'utf8'
        );
      }
      const folder =
        doc.docCategory === 'license'
          ? '01_licenses_20opp'
          : doc.docCategory === 'primary_496'
          ? '02_primary_docs_496'
          : doc.docCategory === 'transfer'
          ? '03_internal_transfers'
          : '04_fiscal_z_reports';
      const baseName = doc.storageKey.split('/').pop() || `${doc.id}.bin`;
      zipEntries.push({
        fileName: `${folder}/${baseName}`,
        content: bytes,
      });

      await this.recordAudit({
        documentId: doc.id,
        actor: params.actor,
        action: 'bundle_export',
        ipAddress: params.ipAddress,
        details: `Пакет ДПС (${safeLocationId} · ${params.fromIso}..${params.toIso})`,
      });
    }

    const manifest = {
      generatedAtIso: new Date().toISOString(),
      generatedBy: params.actor.name,
      generatedByClass: params.actor.classId,
      fopRnokpp: DEFAULT_FOP_ENTITY_CONFIG.rnokpp,
      locationId: safeLocationId,
      locationName: resolveLocationLabelFromVaultId(safeLocationId),
      period: { fromIso: params.fromIso, toIso: params.toIso },
      checklist,
      documents: selectedDocs.map((d) => ({
        id: d.id,
        docCategory: d.docCategory,
        documentNumber: d.documentNumber,
        documentDateIso: d.documentDateIso,
        storageKey: d.storageKey,
        sha256Checksum: d.sha256Checksum,
        isWormLocked: d.isWormLocked,
        retentionUntilIso: d.retentionUntilIso,
      })),
    };

    zipEntries.unshift({
      fileName: '00_INDEX_MANIFEST.json',
      content: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'),
    });

    const zipBuffer = buildZipArchive(zipEntries);
    const bundleSha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');
    const fileName = `DPS-Inspect-${safeLocationId}-${params.fromIso}_to_${params.toIso}.zip`;

    // Clean expired temporary bundles
    for (const [key, item] of this.tempBundles.entries()) {
      if (Date.now() > item.expiresAt) {
        this.tempBundles.delete(key);
      }
    }

    const ttl = 180;
    this.tempBundles.set(fileName, {
      fileName,
      buffer: zipBuffer,
      expiresAt: Date.now() + ttl * 1000,
    });

    const token = this.signObjectToken({
      kind: 'bundle',
      fileName,
      mimeType: 'application/zip',
      exp: Date.now() + ttl * 1000,
      empId: params.actor.employeeId,
      classId: params.actor.classId,
    });

    return {
      fileName,
      downloadUrl: `/api/vault/objects/${encodeURIComponent(token)}`,
      expiresInSeconds: ttl,
      docsIncluded: selectedDocs.length,
      totalBytes: zipBuffer.length,
      bundleSha256,
      checklist,
    };
  }
}

export const sharedDocumentVaultService = new DocumentVaultService();
