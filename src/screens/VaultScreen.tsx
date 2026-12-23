import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  Check,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  FolderOpen,
  History,
  Loader2,
  Lock,
  RefreshCw,
  ScanText,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  Wrench,
  X,
  XCircle,
  AlertTriangle,
  Bell,
} from 'lucide-react';
import type {
  DpsBundleChecklistItem,
  UserProfile,
  VaultAuditLogEntry,
  VaultDocCategory,
  VaultDocumentRecord,
  VaultFolderSummary,
  VaultLocationId,
  VaultStatusInfo,
  VaultSyncR2Result,
  VaultVerificationRequest,
} from '../types/crm';
import {
  buildDpsBundleChecklist,
  canAccessVaultCategory,
  canAccessVaultDocument,
  getOcrEngineLabelUk,
  isSupportedOcrMimeType,
  resolveLocationLabelFromVaultId,
  resolveVaultLocationId,
  VAULT_ALLOWED_MIME_TYPES,
  VAULT_CATEGORY_META,
  VAULT_MAX_FILE_BYTES,
} from '../utils/documentVaultLogic';
import { formatDateUkFromIso, getTodayIso, addDaysIso } from '../utils/dateUtils';
import { formatCurrencyUk } from '../utils/formatters';
import {
  applyVaultOcrMetadataOnServer,
  buildDpsBundleOnServer,
  downloadVaultFolderManifestFromServer,
  ensureVaultBucketOnServer,
  fetchVaultAuditLogsFromServer,
  fetchVaultDocumentsFromServer,
  fetchVaultFoldersFromServer,
  fetchVaultStatusFromServer,
  fetchVaultVerificationRequestsFromServer,
  requestOwnerVerificationOnServer,
  requestVaultPresignedDownload,
  resolveVaultVerificationRequestOnServer,
  runVaultOcrOnServer,
  syncVaultToR2OnServer,
  uploadVaultDocumentOnServer,
  verifyVaultDocumentOnServer,
} from '../../security/clientAuth';
import { MobileHeaderButton } from '../components/Sidebar';
import { OcrQueue } from '../components/operations/OcrQueue';
import { useConfirm } from '../components/ConfirmDialog';

interface VaultScreenProps {
  currentUser: UserProfile;
  onOpenMobileMenu: () => void;
  onNotify: (message: string) => void;
  onPendingCountChange?: (count: number) => void;
}

const ALL_VAULT_CATEGORIES: VaultDocCategory[] = [
  'z_report',
  'primary_496',
  'transfer',
  'license',
  'tax_report',
  'bank',
  'hr',
  'operational',
];

const SUBTYPE_SUGGESTIONS: Record<VaultDocCategory, { value: string; label: string }[]> = {
  license: [
    { value: 'alcohol_license', label: 'Алколіцензія роздрібна' },
    { value: 'form_20_opp', label: 'Форма 20-ОПП' },
    { value: 'prro_registration', label: 'Реєстрація ПРРО' },
    { value: 'lease_contract', label: 'Договір оренди точки' },
  ],
  z_report: [
    { value: 'prro_z_report', label: 'Z-звіт ПРРО (XML/PDF)' },
    { value: 'pos_terminal_batch', label: 'Звіт POS-термінала (Z-batch)' },
  ],
  tax_report: [
    { value: 'single_tax_quarterly', label: 'Декларація ЄП (F0103309)' },
    { value: 'excise_monthly', label: 'Декларація акцизу (F0209510 + Дод. 5)' },
    { value: 'payroll_monthly', label: 'Об’єднаний звіт ЄСВ/ПДФО/ВЗ' },
  ],
  primary_496: [
    { value: 'supplier_invoice', label: 'Видаткова накладна постачальника' },
    { value: 'ttn_alcohol', label: 'ТТН на алкоголь' },
    { value: 'quality_certificate', label: 'Сертифікат якості пива' },
  ],
  transfer: [
    { value: 'outlet_to_outlet', label: 'Накладна переміщення між точками' },
    { value: 'warehouse_to_outlet', label: 'Відвантаження зі складу' },
    { value: 'beer_loss_act', label: 'Акт технологічних втрат пива' },
  ],
  bank: [
    { value: 'iban_statement', label: 'Банківська виписка IBAN' },
    { value: 'acquiring_registry', label: 'Реєстр зарахувань еквайрингу' },
    { value: 'tax_payment_order', label: 'Платіжне доручення сплати податків' },
  ],
  hr: [
    { value: 'employment_contract', label: 'Трудовий договір / Наказ про прийняття' },
    { value: 'payroll_monthly_sheet', label: 'Відомість нарахування ЗП' },
  ],
  operational: [
    { value: 'shift_photo', label: 'Фото чек-листа / зміни точки' },
    { value: 'export_1c', label: 'Вивантаження 1С / P&L (CSV/XLSX)' },
  ],
};

function formatFileBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Не вдалося прочитати файл'));
    reader.readAsDataURL(file);
  });
}

function formatVerificationLabel(status: VaultDocumentRecord['verificationStatus']): string {
  switch (status) {
    case 'approved_by_owner':
      return 'Затверджено власником';
    case 'verified_by_accountant':
      return 'Перевірено бухгалтером';
    case 'rejected':
      return 'Відхилено';
    case 'uploaded':
    default:
      return 'Завантажено';
  }
}

function formatAuditActionLabel(action: VaultAuditLogEntry['action']): string {
  switch (action) {
    case 'upload':
      return 'Завантаження в архів';
    case 'view_presigned':
      return 'Генерація Presigned URL';
    case 'download':
      return 'Завантаження файлу';
    case 'verify':
      return 'Верифікація документа';
    case 'ocr_extract':
      return 'OCR-розпізнавання';
    case 'bundle_export':
      return 'Експорт у ZIP для ДПС';
    case 'retention_extend':
      return 'Продовження WORM-ретеншну';
    default:
      return action;
  }
}

export const VaultScreen: React.FC<VaultScreenProps> = ({
  currentUser,
  onOpenMobileMenu,
  onNotify,
  onPendingCountChange,
}) => {
  const confirm = useConfirm();
  const actor = useMemo(
    () => ({
      employeeId: currentUser.employeeId,
      classId: currentUser.classId,
      assignedOutlet: currentUser.assignedOutlet,
    }),
    [currentUser.employeeId, currentUser.classId, currentUser.assignedOutlet]
  );

  const readableCategories = useMemo(
    () => ALL_VAULT_CATEGORIES.filter((c) => canAccessVaultCategory(actor, c, 'read')),
    [actor]
  );
  const uploadableCategories = useMemo(
    () => ALL_VAULT_CATEGORIES.filter((c) => canAccessVaultCategory(actor, c, 'upload')),
    [actor]
  );

  const canExportDps =
    currentUser.classId === 'owner' ||
    currentUser.classId === 'accountant' ||
    currentUser.classId === 'cashier';

  const cashierLocationId: VaultLocationId | null =
    currentUser.classId === 'cashier'
      ? resolveVaultLocationId(currentUser.assignedOutlet)
      : null;

  const [statusInfo, setStatusInfo] = useState<VaultStatusInfo | null>(null);
  const [docs, setDocs] = useState<VaultDocumentRecord[]>([]);
  const mergeQueuedOcr = useCallback((completed: VaultDocumentRecord[]) => {
    const results = new Map(completed.map((doc) => [doc.id, doc]));
    setDocs((prev) => prev.map((doc) => {
      const result = results.get(doc.id);
      return result ? { ...doc, ocrStatus: result.ocrStatus, ocrText: result.ocrText,
        ocrExtracted: result.ocrExtracted, ocrError: undefined } : doc;
    }));
  }, []);
  const [folders, setFolders] = useState<VaultFolderSummary[]>([]);
  const [verifRequests, setVerifRequests] = useState<VaultVerificationRequest[]>([]);
  const [pendingVerifCount, setPendingVerifCount] = useState(0);
  const [verifFilter, setVerifFilter] = useState<'pending' | 'all' | 'approved' | 'rejected'>('pending');
  const [viewMode, setViewMode] = useState<'files' | 'folders' | 'verifications'>('files');
  const [lastSyncResult, setLastSyncResult] = useState<VaultSyncR2Result | null>(null);
  const [ensuringBucket, setEnsuringBucket] = useState(false);
  const [busyReqId, setBusyReqId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeCategory, setActiveCategory] = useState<VaultDocCategory | 'all'>('all');
  const [locationFilter, setLocationFilter] = useState<VaultLocationId | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Upload modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<VaultDocCategory>(
    uploadableCategories[0] ?? 'primary_496'
  );
  const [uploadSubtype, setUploadSubtype] = useState(
    SUBTYPE_SUGGESTIONS[uploadableCategories[0] ?? 'primary_496'][0].value
  );
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadDocNumber, setUploadDocNumber] = useState('');
  const [uploadDateIso, setUploadDateIso] = useState(() => getTodayIso());
  const [uploadLocationId, setUploadLocationId] = useState<VaultLocationId>(
    cashierLocationId ?? 'center'
  );
  const [uploadCounterparty, setUploadCounterparty] = useState('');
  const [uploadEdrpou, setUploadEdrpou] = useState('');
  const [uploadAmount, setUploadAmount] = useState('');
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [uploadRunOcr, setUploadRunOcr] = useState(true);
  const [uploadSubmitting, setUploadSubmitting] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // DPS 10-second Bundle Modal
  const [dpsOpen, setDpsOpen] = useState(false);
  const [dpsLocationId, setDpsLocationId] = useState<VaultLocationId>(
    cashierLocationId ?? 'center'
  );
  const todayIso = useMemo(() => getTodayIso(), []);
  const [dpsFromIso, setDpsFromIso] = useState(() => addDaysIso(getTodayIso(), -30));
  const [dpsToIso, setDpsToIso] = useState(() => todayIso);
  const [dpsLoading, setDpsLoading] = useState(false);
  const [dpsError, setDpsError] = useState<string | null>(null);
  const [dpsResult, setDpsResult] = useState<{
    fileName: string;
    downloadUrl: string;
    expiresInSeconds: number;
    docsIncluded: number;
    totalBytes: number;
    bundleSha256: string;
    checklist: DpsBundleChecklistItem[];
  } | null>(null);

  // Audit & OCR Inspection Modal
  const [inspectDoc, setInspectDoc] = useState<VaultDocumentRecord | null>(null);
  const [inspectAuditLogs, setInspectAuditLogs] = useState<VaultAuditLogEntry[]>([]);
  const [inspectLoading, setInspectLoading] = useState(false);

  // Active row actions loading
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [ocrBusyDocId, setOcrBusyDocId] = useState<string | null>(null);
  const [syncingR2, setSyncingR2] = useState(false);

  const loadVaultData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const [status, list, folderList, verifData] = await Promise.all([
      fetchVaultStatusFromServer(),
      fetchVaultDocumentsFromServer(),
      fetchVaultFoldersFromServer(),
      fetchVaultVerificationRequestsFromServer('all'),
    ]);
    if (!status && !list) {
      setLoadError('Не вдалося завантажити каталог Е-Архіву. Перевірте підключення до сервера.');
    }
    if (status) setStatusInfo(status);
    if (list) setDocs(list);
    if (folderList) setFolders(folderList);
    if (verifData) {
      setVerifRequests(verifData.requests);
      setPendingVerifCount(verifData.pendingCount);
      onPendingCountChange?.(verifData.pendingCount);
    }
    setLoading(false);
  }, [onPendingCountChange]);

  useEffect(() => {
    void loadVaultData();
  }, [loadVaultData]);

  useEffect(() => {
    if (uploadableCategories.length > 0 && !uploadableCategories.includes(uploadCategory)) {
      const next = uploadableCategories[0];
      setUploadCategory(next);
      setUploadSubtype(SUBTYPE_SUGGESTIONS[next][0].value);
    }
  }, [uploadableCategories, uploadCategory]);

  useEffect(() => {
    if (cashierLocationId) {
      setUploadLocationId(cashierLocationId);
      setDpsLocationId(cashierLocationId);
    }
  }, [cashierLocationId]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return docs.filter((d) => {
      if (!canAccessVaultDocument(actor, d, 'read')) return false;
      if (activeCategory !== 'all' && d.docCategory !== activeCategory) return false;
      if (locationFilter !== 'all' && d.locationId !== locationFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        (d.documentNumber ?? '').toLowerCase().includes(q) ||
        (d.counterpartyName ?? '').toLowerCase().includes(q) ||
        (d.counterpartyEdrpou ?? '').toLowerCase().includes(q) ||
        d.storageKey.toLowerCase().includes(q) ||
        (d.ocrText ?? '').toLowerCase().includes(q) ||
        d.sha256Checksum.toLowerCase().includes(q)
      );
    });
  }, [docs, actor, activeCategory, locationFilter, searchQuery]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0 };
    for (const d of docs) {
      if (!canAccessVaultDocument(actor, d, 'read')) continue;
      counts.all += 1;
      counts[d.docCategory] = (counts[d.docCategory] ?? 0) + 1;
    }
    return counts;
  }, [docs, actor]);

  const dpsLiveChecklist = useMemo(
    () =>
      buildDpsBundleChecklist({
        locationId: dpsLocationId,
        fromIso: dpsFromIso,
        toIso: dpsToIso,
        docs,
      }),
    [dpsLocationId, dpsFromIso, dpsToIso, docs]
  );

  const handleOpenPresigned = async (doc: VaultDocumentRecord) => {
    setBusyDocId(doc.id);
    const res = await requestVaultPresignedDownload(doc.id, 120);
    setBusyDocId(null);
    if (!res.ok) {
      onNotify(res.message);
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = res.data.url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.download = res.data.fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    onNotify(`Видано Presigned URL (діє ${res.data.expiresInSeconds} с) · аудит зафіксовано`);
  };

  const handleVerifyDoc = async (doc: VaultDocumentRecord) => {
    const targetStatus =
      currentUser.classId === 'owner' ? 'approved_by_owner' : 'verified_by_accountant';
    const targetLabel =
      targetStatus === 'approved_by_owner' ? 'Затверджено власником' : 'Перевірено бухгалтером';
    const ok = await confirm({
      title: 'Верифікувати документ в Е-Архіві?',
      message:
        'Верифікація записується у незмінний WORM журнал аудиту Е-Архіву з прив’язкою до SHA-256 контрольної суми файлу.',
      details: [
        `Документ: ${doc.title}`,
        `Номер: ${doc.documentNumber || '—'}`,
        `SHA-256: ${doc.sha256Checksum.slice(0, 20)}…`,
        `Новий статус: ${targetLabel}`,
      ],
      confirmLabel: 'Підтвердити верифікацію',
      cancelLabel: 'Скасувати',
      tone: 'warning',
      irreversible: true,
      requireAckCheckbox: true,
      ackLabel: 'Я перевірив(ла) файл та підтверджую його достовірність для податкової звітності',
    });
    if (!ok) return;

    setBusyDocId(doc.id);
    const res = await verifyVaultDocumentOnServer(doc.id, targetStatus);
    setBusyDocId(null);
    if (!res.ok) {
      onNotify(res.message);
      return;
    }
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? res.data : d)));
    if (inspectDoc?.id === doc.id) setInspectDoc(res.data);
    onNotify(`Документ «${doc.title}» верифіковано`);
    void loadVaultData();
  };

  const handleRunOcr = async (doc: VaultDocumentRecord) => {
    if (!isSupportedOcrMimeType(doc.mimeType)) {
      onNotify(
        `Формат ${doc.mimeType || 'невідомий'} не підтримується для OCR. Доступні PDF, JPG, PNG, WEBP, XML, CSV, TXT.`
      );
      return;
    }

    const isVerified =
      doc.verificationStatus === 'approved_by_owner' ||
      doc.verificationStatus === 'verified_by_accountant';
    const isReRun = doc.ocrStatus === 'completed' && Boolean(doc.ocrExtracted);

    if (isReRun || isVerified) {
      const ok = await confirm({
        title: isReRun ? 'Повторно запустити OCR-аналіз?' : 'Запустити OCR на верифікованому документі?',
        message: isReRun
          ? 'Попередні результати OCR будуть оновлені новими даними розпізнавання. Зміна зафіксується у журналі аудиту.'
          : 'Документ уже верифікований. Результати OCR збережуться окремо від основних реквізитів, доки ви їх явно не застосуєте.',
        details: [
          `Документ: ${doc.title}`,
          `Формат: ${doc.mimeType}`,
          `Поточний рушій: ${getOcrEngineLabelUk(doc.ocrExtracted?.engine)}`,
          `Статус верифікації: ${formatVerificationLabel(doc.verificationStatus)}`,
        ],
        confirmLabel: 'Запустити OCR',
        cancelLabel: 'Скасувати',
        tone: isVerified ? 'warning' : 'primary',
      });
      if (!ok) return;
    }

    setBusyDocId(doc.id);
    setOcrBusyDocId(doc.id);
    const res = await runVaultOcrOnServer(doc.id);
    setBusyDocId(null);
    setOcrBusyDocId(null);
    if (!res.ok) {
      onNotify(res.message);
      void loadVaultData();
      if (inspectDoc?.id === doc.id) {
        const audit = await fetchVaultAuditLogsFromServer(doc.id);
        if (audit) setInspectAuditLogs(audit);
      }
      return;
    }
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? res.data : d)));
    setInspectDoc(res.data);
    const audit = await fetchVaultAuditLogsFromServer(doc.id);
    if (audit) setInspectAuditLogs(audit);
    const engineLabel = getOcrEngineLabelUk(res.data.ocrExtracted?.engine);
    const fallbackNote = res.data.ocrExtracted?.fallbackReason
      ? ` (резервний режим: ${res.data.ocrExtracted.fallbackReason})`
      : '';
    onNotify(`OCR завершено: ${engineLabel}${fallbackNote}`);
  };

  const handleApplyOcrMetadata = async (doc: VaultDocumentRecord) => {
    const ext = doc.ocrExtracted;
    if (!ext) return;

    const isVerified =
      doc.verificationStatus === 'approved_by_owner' ||
      doc.verificationStatus === 'verified_by_accountant';

    const ok = await confirm({
      title: 'Застосувати OCR-реквізити до документа?',
      message:
        'Поля картки документа будуть оновлені значеннями з останнього OCR-розпізнавання (порожні OCR-поля не затирають поточні дані).',
      details: [
        `Номер: ${doc.documentNumber || '—'} → ${ext.documentNumber || doc.documentNumber || '—'}`,
        `Дата: ${doc.documentDateIso} → ${ext.documentDateIso || doc.documentDateIso}`,
        `Контрагент: ${doc.counterpartyName || '—'} → ${ext.counterpartyName || doc.counterpartyName || '—'}`,
        `ЄДРПОУ: ${doc.counterpartyEdrpou || '—'} → ${ext.counterpartyEdrpou || doc.counterpartyEdrpou || '—'}`,
        `Сума: ${typeof doc.amountUah === 'number' ? formatCurrencyUk(doc.amountUah, 2) : '—'} → ${typeof ext.amountUah === 'number' ? formatCurrencyUk(ext.amountUah, 2) : typeof doc.amountUah === 'number' ? formatCurrencyUk(doc.amountUah, 2) : '—'}`,
      ],
      confirmLabel: 'Застосувати реквізити',
      cancelLabel: 'Скасувати',
      tone: isVerified ? 'warning' : 'primary',
      requireAckCheckbox: isVerified,
      ackLabel: 'Я підтверджую оновлення реквізитів уже верифікованого документа',
    });
    if (!ok) return;

    setBusyDocId(doc.id);
    setOcrBusyDocId(doc.id);
    const res = await applyVaultOcrMetadataOnServer(doc.id);
    setBusyDocId(null);
    setOcrBusyDocId(null);
    if (!res.ok) {
      onNotify(res.message);
      return;
    }
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? res.data : d)));
    if (inspectDoc?.id === doc.id) setInspectDoc(res.data);
    const audit = await fetchVaultAuditLogsFromServer(doc.id);
    if (audit) setInspectAuditLogs(audit);
    onNotify(`OCR-реквізити застосовано до «${doc.title}»`);
  };

  const handleOpenInspect = async (doc: VaultDocumentRecord) => {
    setInspectDoc(doc);
    setInspectLoading(true);
    const logs = await fetchVaultAuditLogsFromServer(doc.id);
    setInspectAuditLogs(logs ?? []);
    setInspectLoading(false);
  };

  const inferMimeForFile = (file: File): string => {
    if (file.type) return file.type;
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.xml')) return 'application/xml';
    if (lower.endsWith('.csv')) return 'text/csv';
    if (lower.endsWith('.p7s')) return 'application/pkcs7-signature';
    if (lower.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.webp')) return 'image/webp';
    return 'application/pdf';
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    if (!uploadTitle.trim() && uploadFiles.length <= 1) {
      setUploadError('Вкажіть назву документа.');
      return;
    }
    if (uploadFiles.length === 0) {
      setUploadError('Оберіть хоча б один файл для завантаження в сховище.');
      return;
    }
    for (const f of uploadFiles) {
      if (f.size > VAULT_MAX_FILE_BYTES) {
        setUploadError(`Файл «${f.name}» перевищує ліміт 25 МБ.`);
        return;
      }
      if (!VAULT_ALLOWED_MIME_TYPES.has(inferMimeForFile(f))) {
        setUploadError(
          `Файл «${f.name}» має недозволений формат. Дозволено: PDF, XML, JPG, PNG, WEBP, CSV, XLSX, P7S.`
        );
        return;
      }
    }

    setUploadSubmitting(true);
    const createdDocs: VaultDocumentRecord[] = [];
    const failedFiles: string[] = [];
    try {
      const parsedAmt = uploadAmount.trim() ? Number(uploadAmount.replace(',', '.')) : undefined;
      for (let i = 0; i < uploadFiles.length; i += 1) {
        const file = uploadFiles[i];
        setUploadProgress(
          uploadFiles.length > 1
            ? `Завантаження ${i + 1} з ${uploadFiles.length}: ${file.name}…`
            : `Завантаження: ${file.name}…`
        );
        const fileBase64 = await fileToBase64(file);
        const baseName = file.name.replace(/\.[^.]+$/, '');
        const resolvedTitle =
          uploadFiles.length === 1
            ? uploadTitle.trim()
            : uploadTitle.trim()
              ? `${uploadTitle.trim()} — ${baseName}`
              : baseName;

        const res = await uploadVaultDocumentOnServer({
          docCategory: uploadCategory,
          docSubtype: uploadSubtype,
          title: resolvedTitle,
          documentNumber: uploadDocNumber.trim() || undefined,
          documentDateIso: uploadDateIso,
          locationId: uploadLocationId,
          counterpartyName: uploadCounterparty.trim() || undefined,
          counterpartyEdrpou: uploadEdrpou.trim() || undefined,
          amountUah:
            uploadFiles.length === 1 && parsedAmt && Number.isFinite(parsedAmt)
              ? parsedAmt
              : undefined,
          fileName: file.name,
          mimeType: inferMimeForFile(file),
          fileBase64,
          runOcr: uploadRunOcr,
        });
        if (res.ok) {
          createdDocs.push(res.data);
        } else {
          failedFiles.push(`${file.name}: ${res.message}`);
        }
      }

      if (createdDocs.length > 0) {
        setDocs((prev) => [...createdDocs, ...prev]);
        onNotify(
          createdDocs.length === 1
            ? `Файл заархівовано в ${createdDocs[0].storageKey} (журнал папки оновлено)`
            : `Завантажено файлів: ${createdDocs.length} · журнали папок оновлено`
        );
      }

      if (failedFiles.length > 0) {
        setUploadError(failedFiles.join(' | '));
        await loadVaultData();
        return;
      }

      setUploadOpen(false);
      setUploadTitle('');
      setUploadDocNumber('');
      setUploadCounterparty('');
      setUploadEdrpou('');
      setUploadAmount('');
      setUploadFiles([]);
      void loadVaultData();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Помилка читання файлу.');
    } finally {
      setUploadProgress(null);
      setUploadSubmitting(false);
    }
  };

  const handleBuildDpsBundle = async () => {
    setDpsLoading(true);
    setDpsError(null);
    const res = await buildDpsBundleOnServer({
      locationId: dpsLocationId,
      fromIso: dpsFromIso,
      toIso: dpsToIso,
    });
    setDpsLoading(false);
    if (!res.ok) {
      setDpsError(res.message);
      return;
    }
    setDpsResult(res.data);
    onNotify(`Пакет для перевірки ДПС сформовано (${res.data.docsIncluded} док.)`);
  };

  return (
    <div className="space-y-5 pb-16">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-3">
            <MobileHeaderButton onOpen={onOpenMobileMenu} />
            <h1 className="text-[32px] md:text-[42px] font-bold tracking-[-0.02em] leading-none text-[#12141A] dark:text-white">
              Е-Архів документів
            </h1>
          </div>
          <p className="text-[13px] text-[#5D6475] dark:text-[#B8C5D9]">
            Єдина файлова база компанії (Cloudflare R2 WORM + каталог PostgreSQL) · ретеншн 5–75 років і пакет перевірки ДПС
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadVaultData()}
            className="h-10 px-3.5 rounded-full glass-card text-[13px] font-medium text-[#12141A] dark:text-white inline-flex items-center gap-1.5 cursor-pointer hover:bg-white/90 dark:hover:bg-white/15"
            title="Оновити статус R2 та перелік файлів"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Оновити
          </button>

          {(currentUser.classId === 'owner' || currentUser.classId === 'accountant') && (
            <button
              type="button"
              disabled={ensuringBucket || syncingR2}
              data-testid="vault-ensure-bucket-btn"
              onClick={async () => {
                setEnsuringBucket(true);
                try {
                  const res = await ensureVaultBucketOnServer();
                  if (!res.ok) {
                    onNotify(res.message);
                  } else if (!res.data.configured) {
                    onNotify(res.data.errors[0] || 'Для створення бакета задайте змінні R2_* у середовищі.');
                  } else {
                    if (res.data.syncResult) setLastSyncResult(res.data.syncResult);
                    if (res.data.wormReady) {
                      const createdText = res.data.wormCreated ? 'створено та зібрано' : 'перевірено та синхронізовано';
                      onNotify(
                        `Бакет «${res.data.wormBucket}» ${createdText}${res.data.errors.length ? ` (попереджень: ${res.data.errors.length})` : ''}.`
                      );
                    } else {
                      onNotify(res.data.errors[0] || 'Не вдалося зібрати бакет R2.');
                    }
                  }
                  await loadVaultData();
                } finally {
                  setEnsuringBucket(false);
                }
              }}
              className="h-10 px-3.5 rounded-full glass-card text-[13px] font-medium text-[#12141A] dark:text-white inline-flex items-center gap-1.5 cursor-pointer hover:bg-white/90 dark:hover:bg-white/15 disabled:opacity-50"
              title="Автоматично створити відсутній Cloudflare R2 бакет і розгорнути структуру папок 00–10"
            >
              <Wrench className="w-3.5 h-3.5 text-[#3F9B5B]" />
              {ensuringBucket ? 'Збирання…' : 'Зібрати бакет'}
            </button>
          )}

          {(currentUser.classId === 'owner' || currentUser.classId === 'accountant') && (
            <button
              type="button"
              disabled={syncingR2 || ensuringBucket}
              data-testid="vault-sync-r2-btn"
              onClick={async () => {
                setSyncingR2(true);
                try {
                  const res = await syncVaultToR2OnServer();
                  if (!res.ok) {
                    onNotify(res.message);
                  } else {
                    setLastSyncResult(res.data);
                    if (res.data.failed > 0) {
                      onNotify(
                        `Вивантаження R2: +${res.data.uploaded} файлів, ${res.data.manifestsWritten} маніфестів, помилок ${res.data.failed}`
                      );
                    } else if (res.data.storageMode === 'cloudflare_r2') {
                      onNotify(
                        `Вивантажено в R2: +${res.data.uploaded} файлів, вже було ${res.data.alreadyExists}, маніфестів ${res.data.manifestsWritten}, журналів ${res.data.logsWritten}.`
                      );
                    } else {
                      onNotify(
                        `Сформовано маніфестів: ${res.data.manifestsWritten} і журналів: ${res.data.logsWritten} (${res.data.logKey}). Для реального запису в R2 перевірте змінні R2_*.`
                      );
                    }
                    setViewMode('folders');
                  }
                  await loadVaultData();
                } finally {
                  setSyncingR2(false);
                }
              }}
              className="h-10 px-3.5 rounded-full glass-card text-[13px] font-medium text-[#12141A] dark:text-white inline-flex items-center gap-1.5 cursor-pointer hover:bg-white/90 dark:hover:bg-white/15 disabled:opacity-50"
              title="Вивантажити всі відсутні файли у Cloudflare R2 та записати маніфести й журнали роботи у кожну папку"
            >
              <Cloud className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8]" />
              {syncingR2
                ? 'Вивантаження…'
                : statusInfo?.r2Configured
                  ? 'Вивантажити в R2 + журнали'
                  : 'Зібрати папки й журнали'}
            </button>
          )}

          {canExportDps && (
            <button
              type="button"
              data-testid="vault-open-dps-bundle-btn"
              onClick={() => {
                setDpsResult(null);
                setDpsError(null);
                setDpsOpen(true);
              }}
              className="h-10 px-4 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
            >
              <FolderArchive className="w-4 h-4 shrink-0" />
              Перевірка ДПС за 10 с (ZIP)
            </button>
          )}

          {uploadableCategories.length > 0 && (
            <button
              type="button"
              data-testid="vault-open-upload-btn"
              onClick={() => {
                setUploadError(null);
                setUploadOpen(true);
              }}
              className="h-10 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4 shrink-0" />
              Завантажити файл
            </button>
          )}
        </div>
      </div>

      {/* Infrastructure Readiness & Metrics Strip (Stage 1 + Stage 2 Prep) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="glass-card rounded-[20px] p-4 space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-[#5D6475] dark:text-[#A8B7CE]">
            <span>Об’єктне сховище R2</span>
            <Cloud className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8]" />
          </div>
          <div className="text-[16px] font-bold text-[#12141A] dark:text-white truncate">
            {statusInfo?.r2Configured
              ? statusInfo.r2Reachable
                ? 'Cloudflare R2 підключено'
                : 'Помилка підключення R2'
              : 'Режим локального прев’ю'}
          </div>
          <div className="text-[11.5px] text-[#5D6475] dark:text-[#B8C5D9] font-mono truncate">
            Бакет: {statusInfo?.wormBucket ?? 'pinta-vault-worm'}
          </div>
          {statusInfo?.writeSubfolder && (
            <div
              data-testid="vault-write-subfolder-badge"
              className="text-[11px] font-mono text-[#004B9B] dark:text-[#7CD4F8] truncate"
            >
              Підпапка запису: /{statusInfo.writeSubfolder}/
            </div>
          )}
          {statusInfo?.lastError && (
            <div
              className="text-[11px] text-[#A82419] dark:text-[#FF8C82] leading-snug break-words"
              title={statusInfo.lastError}
            >
              {statusInfo.lastError}
            </div>
          )}
        </div>

        <div className="glass-card rounded-[20px] p-4 space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-[#5D6475] dark:text-[#A8B7CE]">
            <span>Каталог PostgreSQL</span>
            <Database className="w-4 h-4 text-[#3F9B5B]" />
          </div>
          <div className="text-[16px] font-bold text-[#12141A] dark:text-white truncate">
            {statusInfo?.postgresConfigured
              ? statusInfo.postgresReachable
                ? '4 таблиці активні'
                : 'Очікує міграцію БД'
              : 'Готовий до підключення БД'}
          </div>
          <div className="text-[11.5px] text-[#5D6475] dark:text-[#B8C5D9] tabular-nums">
            Документів у каталозі: {statusInfo?.totalDocuments ?? docs.length}
          </div>
        </div>

        <div className="glass-card rounded-[20px] p-4 space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-[#5D6475] dark:text-[#A8B7CE]">
            <span>Незмінність WORM</span>
            <Lock className="w-4 h-4 text-[#7C3AED] dark:text-[#C4B5FD]" />
          </div>
          <div className="text-[16px] font-bold text-[#12141A] dark:text-white tabular-nums">
            {statusInfo?.wormLockedCount ?? docs.filter((d) => d.isWormLocked).length} захищених файлів
          </div>
          <div className="text-[11.5px] text-[#5D6475] dark:text-[#B8C5D9]">
            Object Lock ({statusInfo?.wormLockMode ?? 'COMPLIANCE'}) · заборона видалення
          </div>
        </div>

        <div className="glass-card rounded-[20px] p-4 space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-[#5D6475] dark:text-[#A8B7CE]">
            <span>Етап 2 · OCR та ДПС ZIP</span>
            <Sparkles className="w-4 h-4 text-[#E5A924]" />
          </div>
          <div className="text-[16px] font-bold text-[#12141A] dark:text-white tabular-nums">
            {docs.filter((d) => d.ocrStatus === 'completed').length}{' '}
            розпізнано
          </div>
          <div className="text-[11.5px] text-[#5D6475] dark:text-[#B8C5D9]">
            {statusInfo?.ocrAiEnabled ? 'Gemini Vision + XML-парсер' : 'XML-парсер + ДПС-пакувальник'}
          </div>
        </div>
      </div>

      {/* Cashier location scope notice */}
      {cashierLocationId && (
        <div
          data-testid="vault-cashier-scope-banner"
          className="rounded-[16px] bg-[#EAF3FF] dark:bg-[#004B9B]/25 border border-[#004B9B]/20 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[#004B9B] dark:text-[#8CD9FA]"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            Доступ за точкою «{currentUser.assignedOutlet}»: показані ліцензії/20-ОПП, ваші Z-звіти, накладні переміщень, прихід та ваш трудовий договір.
          </span>
        </div>
      )}

      {/* Sync Result Summary Banner */}
      {lastSyncResult && (
        <div
          data-testid="vault-sync-result-banner"
          className={`rounded-[16px] border px-4 py-3 text-[12.5px] flex flex-wrap items-start justify-between gap-2 ${
            lastSyncResult.failed > 0
              ? 'bg-[#FDE8E6] dark:bg-[#D93829]/20 border-[#D93829]/25 text-[#A82419] dark:text-[#FF8C82]'
              : 'bg-[#E9F7EF] dark:bg-[#16A34A]/15 border-[#16A34A]/25 text-[#15803D] dark:text-[#6EE091]'
          }`}
        >
          <div className="space-y-0.5 min-w-0">
            <div className="font-semibold">
              {lastSyncResult.storageMode === 'cloudflare_r2'
                ? 'Вивантаження у Cloudflare R2 завершено'
                : 'Локальна підготовка папок і журналів (R2 очікує ключі)'}
            </div>
            <div className="opacity-90">
              Нових файлів: <strong>{lastSyncResult.uploaded}</strong> · Вже було:{' '}
              <strong>{lastSyncResult.alreadyExists}</strong> · Маніфестів:{' '}
              <strong>{lastSyncResult.manifestsWritten}</strong> · Журналів роботи:{' '}
              <strong>{lastSyncResult.logsWritten}</strong>
              {lastSyncResult.failed > 0 && (
                <>
                  {' '}
                  · Помилок: <strong>{lastSyncResult.failed}</strong>
                </>
              )}
            </div>
            <div className="font-mono text-[11px] opacity-85 break-all">
              Глобальний журнал: {lastSyncResult.logKey}
            </div>
            {lastSyncResult.errors.length > 0 && (
              <div className="text-[11.5px] mt-1">{lastSyncResult.errors[0]}</div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setLastSyncResult(null)}
            aria-label="Приховати звіт синхронізації"
            className="w-7 h-7 rounded-full flex items-center justify-center opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* View Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="glass-card rounded-full p-1 inline-flex items-center gap-1">
          <button
            type="button"
            data-testid="vault-tab-files"
            onClick={() => setViewMode('files')}
            className={`h-8 px-4 rounded-full text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'files'
                ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                : 'text-[#5D6475] dark:text-[#B5BDCE]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Файли ({filteredDocs.length})
          </button>
          <button
            type="button"
            data-testid="vault-tab-folders"
            onClick={() => setViewMode('folders')}
            className={`h-8 px-4 rounded-full text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'folders'
                ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                : 'text-[#5D6475] dark:text-[#B5BDCE]'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Папки та журнали R2 ({folders.length})
          </button>
          <button
            type="button"
            data-testid="vault-tab-verifications"
            onClick={() => setViewMode('verifications')}
            className={`h-8 px-4 rounded-full text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'verifications'
                ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                : 'text-[#5D6475] dark:text-[#B5BDCE]'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Запити власнику</span>
            {pendingVerifCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#D93829] text-white text-[10.5px] font-bold leading-none tabular-nums">
                {pendingVerifCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Owner Verification Requests Queue */}
      {viewMode === 'verifications' && (
        <div className="glass-card rounded-[24px] p-4 space-y-3" data-testid="vault-verifications-panel">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-bold text-[#12141A] dark:text-white">
                Запити на верифікацію від імені Власника
              </h2>
              <p className="text-[12.5px] text-[#5D6475] dark:text-[#A8B7CE]">
                Автоматично створюються для нових Z-звітів, чеків продажів, накладних переміщень, завантажених файлів і кроків Simsales.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'pending', label: `Очікують (${pendingVerifCount})` },
                  { id: 'all', label: `Усі (${verifRequests.length})` },
                  { id: 'approved', label: 'Затверджені' },
                  { id: 'rejected', label: 'Відхилені' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setVerifFilter(tab.id)}
                  className={`h-8 px-3 rounded-full text-[12px] font-medium cursor-pointer transition-colors ${
                    verifFilter === tab.id
                      ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                      : 'bg-black/5 dark:bg-white/10 text-[#5D6475] dark:text-[#C5D2E6]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {(() => {
            const visibleReqs = verifRequests.filter((r) =>
              verifFilter === 'all' ? true : r.status === verifFilter
            );
            if (visibleReqs.length === 0) {
              return (
                <div className="py-10 text-center text-[13px] text-[#8A91A3]">
                  Немає запитів на верифікацію у вибраній категорії.
                </div>
              );
            }
            return (
              <div className="space-y-2">
                {visibleReqs.map((req) => {
                  const sourceLabel =
                    req.source === 'z_report'
                      ? 'Z-звіт ПРРО'
                      : req.source === 'pos'
                      ? 'Продаж POS'
                      : req.source === 'transfer'
                      ? 'Переміщення'
                      : req.source === 'simsales'
                      ? 'Simsales бот'
                      : 'Завантаження';
                  const isBusy = busyReqId === req.id;
                  return (
                    <div
                      key={req.id}
                      data-testid={`vault-vreq-${req.id}`}
                      className="rounded-[16px] border border-black/8 dark:border-white/10 bg-white/80 dark:bg-white/5 p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-[7px] text-[10.5px] font-semibold bg-[#004B9B]/10 text-[#004B9B] dark:bg-[#1FA4DC]/20 dark:text-[#7CD4F8]">
                            {sourceLabel}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-[7px] text-[10.5px] font-semibold ${
                              req.r2Written
                                ? 'bg-[#16A34A]/15 text-[#15803D] dark:text-[#6EE091]'
                                : 'bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FBBF24]'
                            }`}
                            title={req.r2Error || req.storageKey}
                          >
                            {req.r2Written ? 'Записано в R2' : 'Очікує R2'}
                          </span>
                          <span className="text-[11px] font-mono text-[#8A91A3]">
                            {formatDateUkFromIso(req.documentDateIso)} · {resolveLocationLabelFromVaultId(req.locationId)}
                          </span>
                        </div>
                        <div className="font-bold text-[13.5px] text-[#12141A] dark:text-white leading-snug">
                          {req.docTitle}
                          {typeof req.amountUah === 'number' && (
                            <span className="ml-2 font-semibold text-[#004B9B] dark:text-[#7CD4F8] tabular-nums">
                              {formatCurrencyUk(req.amountUah, 2)}
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9]">
                          Від: <strong>{req.requestedByName}</strong>
                          {req.note ? ` · ${req.note}` : ''}
                        </div>
                        <div className="text-[10.5px] font-mono text-[#8A91A3] truncate" title={req.storageKey}>
                          {req.storageKey}
                        </div>
                        {req.r2Error && (
                          <div className="text-[11px] text-[#A82419] dark:text-[#FF8C82]">
                            Помилка R2: {req.r2Error}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {req.status === 'pending' && currentUser.classId === 'owner' ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              data-testid={`vault-vreq-approve-${req.id}`}
                              onClick={async () => {
                                setBusyReqId(req.id);
                                const res = await resolveVaultVerificationRequestOnServer(req.id, 'approved');
                                setBusyReqId(null);
                                if (!res.ok) {
                                  onNotify(res.message);
                                  return;
                                }
                                onNotify(`Затверджено власником: ${req.docTitle}`);
                                await loadVaultData();
                              }}
                              className="h-8 px-3 rounded-[10px] bg-[#16A34A] hover:bg-[#15803D] text-white text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Затвердити
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              data-testid={`vault-vreq-reject-${req.id}`}
                              onClick={async () => {
                                setBusyReqId(req.id);
                                const res = await resolveVaultVerificationRequestOnServer(req.id, 'rejected');
                                setBusyReqId(null);
                                if (!res.ok) {
                                  onNotify(res.message);
                                  return;
                                }
                                onNotify(`Відхилено: ${req.docTitle}`);
                                await loadVaultData();
                              }}
                              className="h-8 px-3 rounded-[10px] bg-[#FDE8E6] hover:bg-[#FCD2CE] text-[#A82419] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Відхилити
                            </button>
                          </>
                        ) : req.status === 'pending' ? (
                          <span className="px-2.5 py-1 rounded-[10px] bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FBBF24] text-[11.5px] font-semibold">
                            Очікує Власника
                          </span>
                        ) : req.status === 'approved' ? (
                          <span className="px-2.5 py-1 rounded-[10px] bg-[#16A34A]/15 text-[#15803D] dark:text-[#6EE091] text-[11.5px] font-semibold">
                            Затверджено{req.resolvedByName ? ` · ${req.resolvedByName}` : ''}
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-[10px] bg-[#D93829]/15 text-[#A82419] dark:text-[#FF8C82] text-[11.5px] font-semibold">
                            Відхилено{req.resolvedByName ? ` · ${req.resolvedByName}` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* Folders & Activity Logs View */}
      {viewMode === 'folders' && (
        <div className="glass-card rounded-[24px] p-4 space-y-3">
          <div>
            <h2 className="text-[16px] font-bold text-[#12141A] dark:text-white">
              Структура папок Cloudflare R2 та журнали роботи
            </h2>
            <p className="text-[12.5px] text-[#5D6475] dark:text-[#A8B7CE]">
              Кожна дія (завантаження, синхронізація, верифікація, OCR, ZIP для ДПС) записується у{' '}
              <code className="font-mono text-[11.5px]">_activity_logs/</code> та{' '}
              <code className="font-mono text-[11.5px]">_folder_index.json</code> відповідної папки
              {statusInfo?.writeSubfolder ? (
                <>
                  {' '}
                  усередині підпапки{' '}
                  <code className="font-mono text-[11.5px] text-[#004B9B] dark:text-[#7CD4F8]">
                    /{statusInfo.writeSubfolder}/
                  </code>
                </>
              ) : null}
              .
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {folders.map((folder) => (
              <div
                key={folder.folderPrefix}
                data-testid={`vault-folder-${folder.folderPrefix}`}
                className="rounded-[18px] border border-black/8 dark:border-white/10 bg-white/75 dark:bg-white/5 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-[13.5px] text-[#12141A] dark:text-white leading-snug">
                      {folder.label}
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-[8px] text-[10.5px] font-semibold ${
                        folder.bucketKind === 'worm'
                          ? 'bg-[#7C3AED]/12 text-[#6D28D9] dark:text-[#C4B5FD]'
                          : 'bg-[#004B9B]/12 text-[#004B9B] dark:text-[#7CD4F8]'
                      }`}
                    >
                      {folder.bucketKind === 'worm' ? 'WORM' : 'OPS'}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-[#6C788C] dark:text-[#A8B7CE] truncate">
                    {statusInfo?.writeSubfolder
                      ? `${folder.folderPrefix}/${statusInfo.writeSubfolder}/`
                      : `${folder.folderPrefix}/`}
                  </div>
                  <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9] tabular-nums">
                    Файлів: <strong>{folder.filesCount}</strong> · {formatFileBytes(folder.totalBytes)} ·
                    Записів журналу: <strong>{folder.recentLogsCount}</strong>
                  </div>
                  <div className="font-mono text-[10.5px] text-[#8A91A3] truncate" title={folder.manifestKey}>
                    Маніфест: {folder.manifestKey}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/6 dark:border-white/10">
                  {folder.category !== 'system' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCategory(folder.category as VaultDocCategory);
                        setViewMode('files');
                      }}
                      className="h-8 px-3 rounded-full bg-black/5 dark:bg-white/10 text-[12px] font-medium text-[#12141A] dark:text-white cursor-pointer"
                    >
                      Відкрити файли
                    </button>
                  ) : (
                    <span className="text-[11px] font-medium text-[#6C788C] dark:text-[#A8B7CE]">
                      {folder.r2Synced ? 'Записано в R2' : 'Локальний журнал'}
                    </span>
                  )}
                  <button
                    type="button"
                    data-testid={`vault-folder-manifest-${folder.folderPrefix}`}
                    onClick={async () => {
                      const res = await downloadVaultFolderManifestFromServer(folder.folderPrefix);
                      if (res.ok) {
                        onNotify(`Завантажено журнал папки: ${res.fileName}`);
                      } else {
                        onNotify(res.message);
                      }
                    }}
                    className="h-8 px-3 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    Журнал JSON
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Tabs + Search */}
      {viewMode === 'files' && (
      <div className="glass-card rounded-[24px] p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className={`h-8 px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeCategory === 'all'
                ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                : 'bg-black/5 dark:bg-white/10 text-[#5D6475] dark:text-[#C5D2E6] hover:bg-black/10 dark:hover:bg-white/15'
            }`}
          >
            <span>Усі розділи</span>
            <span className="tabular-nums opacity-80">{categoryCounts.all ?? 0}</span>
          </button>

          {readableCategories.map((cat) => {
            const meta = VAULT_CATEGORY_META[cat];
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                data-testid={`vault-cat-${cat}`}
                onClick={() => setActiveCategory(cat)}
                className={`h-8 px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                    : 'bg-black/5 dark:bg-white/10 text-[#5D6475] dark:text-[#C5D2E6] hover:bg-black/10 dark:hover:bg-white/15'
                }`}
              >
                <span>{meta.shortLabel}</span>
                <span className="tabular-nums opacity-80">{categoryCounts[cat] ?? 0}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[240px] h-10 px-3.5 rounded-full bg-white/85 dark:bg-white/10 border border-black/8 dark:border-white/15 flex items-center gap-2">
            <Search className="w-4 h-4 text-[#8A91A3] shrink-0" />
            <input
              type="text"
              data-testid="vault-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Пошук за назвою, номером, ЄДРПОУ, R2-ключем, SHA-256 або OCR-текстом…"
              className="w-full bg-transparent text-[13px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] focus:outline-none"
            />
          </div>

          {!cashierLocationId && (
            <select
              aria-label="Фільтр за локацією"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value as VaultLocationId | 'all')}
              className="h-10 px-3.5 rounded-full bg-white/85 dark:bg-white/10 border border-black/8 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white focus:outline-none cursor-pointer"
            >
              <option value="all" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                Усі локації компанії
              </option>
              <option value="center" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                Точка «Центр»
              </option>
              <option value="tairova" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                Точка «Таїрова»
              </option>
              <option value="privoz" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                Точка «Привоз»
              </option>
              <option value="warehouse" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                Головний склад
              </option>
              <option value="office" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                Офіс · Усі точки
              </option>
            </select>
          )}
        </div>
      </div>
      )}

      {/* Main Catalog Table */}
      {viewMode === 'files' && (
      <div className="glass-card rounded-[24px] p-4 overflow-hidden">
        {ALL_VAULT_CATEGORIES.some((c) => canAccessVaultCategory(actor, c, 'ocr')) && (
          <OcrQueue key={actor.employeeId} docs={filteredDocs} actor={actor} onCompleted={mergeQueuedOcr} />
        )}
        {loadError && (
          <div className="mb-3 rounded-[14px] bg-[#FDE8E6] dark:bg-[#D93829]/20 px-4 py-3 text-[13px] text-[#A82419] dark:text-[#FF8C82] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}

        {loading && docs.length === 0 ? (
          <div className="py-12 text-center text-[13.5px] text-[#8A91A3]">
            Завантаження каталогу Е-Архіву…
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Archive className="w-8 h-8 text-[#8A91A3] mx-auto" />
            <div className="text-[14px] font-semibold text-[#12141A] dark:text-white">
              Документів за вибраними параметрами не знайдено
            </div>
            <div className="text-[12.5px] text-[#8A91A3]">
              Змініть фільтр або завантажте новий первинний чи фіскальний документ у WORM-сховище.
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[900px]">
              <thead>
                <tr className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] border-b border-black/8 dark:border-white/10">
                  <th className="py-3 px-3 font-semibold">Документ і ключ у R2</th>
                  <th className="py-3 px-3 font-semibold">Дата / Локація</th>
                  <th className="py-3 px-3 font-semibold">Ретеншн WORM</th>
                  <th className="py-3 px-3 font-semibold">Статус та OCR</th>
                  <th className="py-3 px-3 font-semibold text-right">Дії</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/6 dark:divide-white/10 text-[13px]">
                {filteredDocs.map((doc) => {
                  const canVerify =
                    canAccessVaultDocument(actor, doc, 'verify') &&
                    doc.verificationStatus !== 'approved_by_owner';
                  const canRunOcr = canAccessVaultDocument(actor, doc, 'ocr');
                  const ocrSupported = isSupportedOcrMimeType(doc.mimeType);
                  const isBusy = busyDocId === doc.id;
                  const isOcrBusy = ocrBusyDocId === doc.id;
                  const meta = VAULT_CATEGORY_META[doc.docCategory];

                  return (
                    <tr
                      key={doc.id}
                      data-testid={`vault-row-${doc.id}`}
                      className="hover:bg-white/60 dark:hover:bg-white/5 transition-colors"
                    >
                      <td className="py-3.5 px-3 align-top max-w-[360px]">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-[10px] bg-[#004B9B]/10 dark:bg-[#1FA4DC]/20 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center shrink-0 mt-0.5">
                            {doc.mimeType.includes('xml') || doc.mimeType.includes('csv') ? (
                              <FileSpreadsheet className="w-4 h-4" />
                            ) : (
                              <FileText className="w-4 h-4" />
                            )}
                          </span>
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-bold text-[#12141A] dark:text-white leading-snug">
                              {doc.title}
                            </div>
                            <div className="text-[11.5px] text-[#5D6475] dark:text-[#B8C5D9]">
                              {meta.shortLabel}
                              {doc.documentNumber ? ` · № ${doc.documentNumber}` : ''}
                              {doc.counterpartyName ? ` · ${doc.counterpartyName}` : ''}
                              {typeof doc.amountUah === 'number'
                                ? ` · ${formatCurrencyUk(doc.amountUah, 2)}`
                                : ''}
                            </div>
                            <div
                              className="text-[11px] font-mono text-[#6C788C] dark:text-[#96A8C2] truncate max-w-[310px]"
                              title={doc.storageKey}
                            >
                              {doc.storageKey}
                            </div>
                            <div className="text-[10.5px] font-mono text-[#8A91A3] tabular-nums">
                              SHA-256: {doc.sha256Checksum.slice(0, 14)}… ·{' '}
                              {formatFileBytes(doc.sizeBytes)}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <div className="font-semibold text-[#12141A] dark:text-white tabular-nums">
                          {formatDateUkFromIso(doc.documentDateIso)}
                        </div>
                        <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9]">
                          {resolveLocationLabelFromVaultId(doc.locationId)}
                        </div>
                        {doc.counterpartyEdrpou && (
                          <div className="text-[11px] font-mono text-[#8A91A3] tabular-nums">
                            ЄДРПОУ: {doc.counterpartyEdrpou}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        {doc.isWormLocked ? (
                          <div className="space-y-0.5">
                            <div className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#7C3AED] dark:text-[#C4B5FD]">
                              <Lock className="w-3.5 h-3.5 shrink-0" />
                              <span>WORM · {doc.wormLockMode}</span>
                            </div>
                            <div className="text-[11.5px] text-[#5D6475] dark:text-[#B8C5D9] tabular-nums">
                              До {formatDateUkFromIso(doc.retentionUntilIso)}
                            </div>
                          </div>
                        ) : (
                          <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9]">
                            Стандарт · до {formatDateUkFromIso(doc.retentionUntilIso)}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 align-top">
                        <div className="space-y-1">
                          <div
                            className={`text-[12px] font-semibold inline-flex items-center gap-1 ${
                              doc.verificationStatus === 'approved_by_owner' ||
                              doc.verificationStatus === 'verified_by_accountant'
                                ? 'text-[#2C7B45] dark:text-[#6EE091]'
                                : doc.verificationStatus === 'rejected'
                                ? 'text-[#D93829]'
                                : 'text-[#5D6475] dark:text-[#B8C5D9]'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            {formatVerificationLabel(doc.verificationStatus)}
                          </div>

                          {isOcrBusy ? (
                            <div className="text-[11.5px] font-medium text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center gap-1">
                              <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                              Аналіз OCR…
                            </div>
                          ) : doc.ocrStatus === 'completed' && doc.ocrExtracted ? (
                            <div className="space-y-0.5">
                              <div className="text-[11.5px] text-[#004B9B] dark:text-[#7CD4F8] inline-flex flex-wrap items-center gap-1">
                                <span className="font-semibold">OCR OK</span>
                                <span className="text-[#5D6475] dark:text-[#B8C5D9]">
                                  ·{' '}
                                  {doc.ocrExtracted.engine === 'gemini_vision'
                                    ? 'Gemini AI'
                                    : doc.ocrExtracted.engine === 'xml_parser'
                                    ? 'XML'
                                    : 'Евристика'}
                                </span>
                                {doc.ocrExtracted.hasExciseGoods && (
                                  <span className="text-[#B45309] dark:text-[#FBBF24] font-medium">
                                    · Акциз
                                  </span>
                                )}
                              </div>
                              {doc.ocrExtracted.uktzedCodes.length > 0 && (
                                <div className="text-[11px] font-mono text-[#6C788C] dark:text-[#96A8C2]">
                                  УКТ ЗЕД {doc.ocrExtracted.uktzedCodes.join(', ')}
                                </div>
                              )}
                              {doc.ocrExtracted.fallbackReason && (
                                <div
                                  className="text-[10.5px] text-[#B45309] dark:text-[#FBBF24] inline-flex items-center gap-1"
                                  title={doc.ocrExtracted.fallbackReason}
                                >
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  Резервний режим
                                </div>
                              )}
                            </div>
                          ) : doc.ocrStatus === 'failed' ? (
                            <div
                              className="text-[11.5px] font-medium text-[#D93829] dark:text-[#FCA5A5] inline-flex items-center gap-1"
                              title={doc.ocrError || 'Помилка OCR-обробки'}
                            >
                              <XCircle className="w-3 h-3 shrink-0" />
                              OCR помилка
                            </div>
                          ) : (
                            <div className="text-[11.5px] text-[#8A91A3] dark:text-[#94A3B8]">
                              OCR: {doc.ocrStatus === 'pending' ? 'очікує' : 'не виконано'}
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 align-top text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            data-testid={`vault-download-${doc.id}`}
                            onClick={() => void handleOpenPresigned(doc)}
                            className="h-8 px-2.5 rounded-[10px] bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:opacity-90 disabled:opacity-50"
                            title="Отримати тимчасове Presigned посилання (120 с)"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            Відкрити
                          </button>

                          {canVerify && (
                            <button
                              type="button"
                              disabled={isBusy}
                              data-testid={`vault-verify-${doc.id}`}
                              onClick={() => void handleVerifyDoc(doc)}
                              className="h-8 px-2.5 rounded-[10px] bg-[#004B9B] hover:bg-[#063B7A] text-white text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <FileCheck2 className="w-3 h-3 shrink-0" />
                              Верифікувати
                            </button>
                          )}

                          {currentUser.classId !== 'owner' &&
                            doc.verificationStatus !== 'approved_by_owner' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                data-testid={`vault-request-owner-${doc.id}`}
                                onClick={async () => {
                                  setBusyDocId(doc.id);
                                  const res = await requestOwnerVerificationOnServer(doc.id);
                                  setBusyDocId(null);
                                  if (!res.ok) {
                                    onNotify(res.message);
                                    return;
                                  }
                                  onNotify(`Запит надіслано власнику: ${doc.title}`);
                                  await loadVaultData();
                                }}
                                className="h-8 px-2.5 rounded-[10px] bg-[#EAF3FF] hover:bg-[#D8E9FF] text-[#004B9B] dark:bg-[#004B9B]/30 dark:text-[#8CD9FA] text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                title="Надіслати власнику запит на верифікацію цього документа"
                              >
                                <Send className="w-3 h-3 shrink-0" />
                                Власнику
                              </button>
                            )}

                          {canRunOcr && (
                            <button
                              type="button"
                              disabled={isBusy || isOcrBusy || !ocrSupported}
                              data-testid={`vault-ocr-${doc.id}`}
                              onClick={() => void handleRunOcr(doc)}
                              className="h-8 px-2.5 rounded-[10px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[#12141A] dark:text-white text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer hover:bg-white dark:hover:bg-white/15 disabled:opacity-50 disabled:cursor-not-allowed"
                              title={
                                ocrSupported
                                  ? 'Екстрагувати номер, дату, ЄДРПОУ, суму та УКТ ЗЕД'
                                  : `Формат ${doc.mimeType} не підтримується для OCR`
                              }
                            >
                              {isOcrBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                              ) : (
                                <ScanText className="w-3 h-3 shrink-0" />
                              )}
                              {isOcrBusy ? 'Аналіз…' : 'OCR'}
                            </button>
                          )}

                          <button
                            type="button"
                            data-testid={`vault-audit-${doc.id}`}
                            onClick={() => void handleOpenInspect(doc)}
                            className="h-8 px-2.5 rounded-[10px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[#5D6475] dark:text-[#C5D2E6] text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer hover:text-[#12141A] dark:hover:text-white"
                            title="Історія доступу та OCR-метадані"
                          >
                            <History className="w-3 h-3 shrink-0" />
                            Аудит
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {/* Upload Modal */}
      {uploadOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#12141A]/45 dark:bg-black/65 backdrop-blur-sm"
            onClick={() => setUploadOpen(false)}
          >
            <form
              onSubmit={handleUploadSubmit}
              onClick={(e) => e.stopPropagation()}
              data-testid="vault-upload-modal"
              className="glass-card w-full max-w-[540px] rounded-[24px] p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-[12px] bg-[#004B9B]/12 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center">
                    <Upload className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="text-[18px] font-bold text-[#12141A] dark:text-white">
                      Завантаження документа в R2 WORM
                    </h2>
                    <p className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9]">
                      Валідація сигнатури файлу, SHA-256 та автоматичний ретеншн 5–75 років
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  aria-label="Закрити"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                    Категорія архіву
                  </label>
                  <select
                    value={uploadCategory}
                    onChange={(e) => {
                      const next = e.target.value as VaultDocCategory;
                      setUploadCategory(next);
                      setUploadSubtype(SUBTYPE_SUGGESTIONS[next][0].value);
                    }}
                    className="w-full h-10 px-3 rounded-[12px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none"
                  >
                    {uploadableCategories.map((cat) => (
                      <option
                        key={cat}
                        value={cat}
                        className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white"
                      >
                        {VAULT_CATEGORY_META[cat].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                    Підтип документа
                  </label>
                  <select
                    value={uploadSubtype}
                    onChange={(e) => setUploadSubtype(e.target.value)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none"
                  >
                    {SUBTYPE_SUGGESTIONS[uploadCategory].map((sub) => (
                      <option
                        key={sub.value}
                        value={sub.value}
                        className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white"
                      >
                        {sub.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                  {uploadFiles.length > 1
                    ? 'Префікс назви (необовʼязково для пакетного завантаження)'
                    : 'Назва документа *'}
                </label>
                <input
                  type="text"
                  data-testid="vault-upload-title"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="Напр.: Видаткова накладна № ВН-8812 від пивоварні"
                  className="w-full h-10 px-3.5 rounded-[12px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                    Номер документа
                  </label>
                  <input
                    type="text"
                    value={uploadDocNumber}
                    onChange={(e) => setUploadDocNumber(e.target.value)}
                    placeholder="ВН-8812"
                    className="w-full h-10 px-3 rounded-[12px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                    Дата документа
                  </label>
                  <input
                    type="date"
                    value={uploadDateIso}
                    onChange={(e) => setUploadDateIso(e.target.value)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                    Локація / Точка
                  </label>
                  <select
                    value={uploadLocationId}
                    disabled={Boolean(cashierLocationId)}
                    onChange={(e) => setUploadLocationId(e.target.value as VaultLocationId)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none disabled:opacity-75"
                  >
                    <option value="center" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                      Точка «Центр»
                    </option>
                    <option value="tairova" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                      Точка «Таїрова»
                    </option>
                    <option value="privoz" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                      Точка «Привоз»
                    </option>
                    <option value="warehouse" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                      Головний склад
                    </option>
                    <option value="office" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                      Офіс · Усі точки
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                    Контрагент
                  </label>
                  <input
                    type="text"
                    value={uploadCounterparty}
                    onChange={(e) => setUploadCounterparty(e.target.value)}
                    placeholder="ТОВ «Одеська Пивоварня»"
                    className="w-full h-10 px-3 rounded-[12px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                    ЄДРПОУ / РНОКПП
                  </label>
                  <input
                    type="text"
                    value={uploadEdrpou}
                    onChange={(e) => setUploadEdrpou(e.target.value)}
                    placeholder="40192837"
                    className="w-full h-10 px-3 rounded-[12px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-mono text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                    Сума, грн
                  </label>
                  <input
                    type="text"
                    value={uploadAmount}
                    onChange={(e) => setUploadAmount(e.target.value)}
                    placeholder="18500.00"
                    className="w-full h-10 px-3 rounded-[12px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] tabular-nums text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-[16px] border border-dashed border-[#004B9B]/35 bg-white/75 dark:bg-white/5 p-3.5 space-y-2">
                <label className="block text-[12.5px] font-semibold text-[#12141A] dark:text-white">
                  Файл(и) документа — можна обрати декілька (PDF, XML, JPG, PNG, WEBP, CSV, XLSX, P7S · до 25 МБ кожен)
                </label>
                <input
                  type="file"
                  multiple
                  data-testid="vault-upload-file"
                  accept=".pdf,.xml,.jpg,.jpeg,.png,.webp,.csv,.xlsx,.p7s"
                  onChange={(e) => setUploadFiles(Array.from(e.target.files ?? []))}
                  className="block w-full text-[12.5px] text-[#5D6475] dark:text-[#C5D2E6] file:mr-3 file:h-8 file:px-3 file:rounded-full file:border-0 file:bg-[#12141A] file:text-white file:text-[12px] file:font-semibold file:cursor-pointer"
                />
                {uploadFiles.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11.5px] text-[#2C7B45] dark:text-[#6EE091] font-medium">
                      Обрано файлів: {uploadFiles.length} (
                      {formatFileBytes(uploadFiles.reduce((s, f) => s + f.size, 0))})
                    </div>
                    <div className="text-[11px] text-[#6C788C] dark:text-[#A8B7CE] font-mono truncate">
                      Папка запису: {VAULT_CATEGORY_META[uploadCategory].folderPrefix}/ + _activity_logs/
                    </div>
                  </div>
                )}
                {uploadProgress && (
                  <div className="text-[11.5px] text-[#004B9B] dark:text-[#7CD4F8] font-medium">
                    {uploadProgress}
                  </div>
                )}
              </div>

              {canAccessVaultCategory(actor, uploadCategory, 'ocr') && (
                <label className="flex items-center gap-2 text-[12.5px] text-[#12141A] dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uploadRunOcr}
                    onChange={(e) => setUploadRunOcr(e.target.checked)}
                    className="accent-[#004B9B]"
                  />
                  <span>Запустити OCR одразу після завантаження. Для пакетного OCR зніміть позначку й додайте скани в чергу на вкладці «Файли».</span>
                </label>
              )}

              {uploadError && (
                <div className="rounded-[12px] bg-[#FDE8E6] dark:bg-[#D93829]/20 px-3.5 py-2 text-[12.5px] text-[#A82419] dark:text-[#FF8C82]">
                  {uploadError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/5 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="h-10 px-4 rounded-full bg-white/80 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  data-testid="vault-upload-submit"
                  disabled={uploadSubmitting}
                  className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Lock className="w-3.5 h-3.5" />
                  {uploadSubmitting ? 'Завантаження…' : 'Зберегти у WORM'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* 10-Second DPS Inspection Bundle Modal */}
      {dpsOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#12141A]/45 dark:bg-black/65 backdrop-blur-sm"
            onClick={() => setDpsOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              data-testid="vault-dps-bundle-modal"
              className="glass-card w-full max-w-[560px] rounded-[24px] p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-[12px] bg-[#004B9B] text-white inline-flex items-center justify-center">
                    <FolderArchive className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="text-[18px] font-bold text-[#12141A] dark:text-white">
                      Пакет «Перевірка ДПС за 10 секунд»
                    </h2>
                    <p className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9]">
                      Автоматичний ZIP-архів: 20-ОПП, алколіцензія, первинка № 496, переміщення та Z-звіти
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDpsOpen(false)}
                  aria-label="Закрити"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                    Торгова точка
                  </label>
                  <select
                    value={dpsLocationId}
                    disabled={Boolean(cashierLocationId)}
                    onChange={(e) => setDpsLocationId(e.target.value as VaultLocationId)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none disabled:opacity-75"
                  >
                    <option value="center" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                      Точка «Центр»
                    </option>
                    <option value="tairova" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                      Точка «Таїрова»
                    </option>
                    <option value="privoz" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                      Точка «Привоз»
                    </option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                    Період з
                  </label>
                  <input
                    type="date"
                    value={dpsFromIso}
                    onChange={(e) => setDpsFromIso(e.target.value)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                    по
                  </label>
                  <input
                    type="date"
                    value={dpsToIso}
                    onChange={(e) => setDpsToIso(e.target.value)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Checklist preview */}
              <div className="rounded-[16px] bg-white/80 dark:bg-white/8 border border-black/8 dark:border-white/12 p-3.5 space-y-2">
                <div className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                  Перелік комплектності для інспектора ДПС:
                </div>
                {(dpsResult?.checklist ?? dpsLiveChecklist).map((item) => (
                  <div
                    key={item.category}
                    className="flex items-center justify-between gap-2 text-[12.5px]"
                  >
                    <span className="flex items-center gap-2 text-[#12141A] dark:text-white">
                      {item.ready ? (
                        <CheckCircle2 className="w-4 h-4 text-[#3F9B5B] shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-[#E5A924] shrink-0" />
                      )}
                      {item.label}
                    </span>
                    <span className="font-semibold tabular-nums text-[#5D6475] dark:text-[#B8C5D9]">
                      {item.foundCount} файл(ів)
                    </span>
                  </div>
                ))}
              </div>

              {dpsError && (
                <div className="rounded-[12px] bg-[#FDE8E6] dark:bg-[#D93829]/20 px-3.5 py-2 text-[12.5px] text-[#A82419] dark:text-[#FF8C82]">
                  {dpsError}
                </div>
              )}

              {dpsResult && (
                <div
                  data-testid="vault-dps-bundle-ready"
                  className="rounded-[16px] bg-[#E9F7EE] dark:bg-[#3F9B5B]/20 border border-[#3F9B5B]/35 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-bold text-[#1B5E32] dark:text-[#6EE091]">
                      ZIP-пакет готовий ({dpsResult.docsIncluded} документів ·{' '}
                      {formatFileBytes(dpsResult.totalBytes)})
                    </span>
                    <span className="text-[11px] font-mono text-[#2C7B45] dark:text-[#9AF0B5]">
                      TTL: {dpsResult.expiresInSeconds} с
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-[#2C7B45] dark:text-[#9AF0B5] break-all">
                    SHA-256 пакета: {dpsResult.bundleSha256}
                  </div>
                  <a
                    href={dpsResult.downloadUrl}
                    download={dpsResult.fileName}
                    data-testid="vault-dps-download-link"
                    className="h-10 px-4 rounded-full bg-[#1B5E32] hover:bg-[#144726] text-white text-[13px] font-semibold inline-flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    Завантажити {dpsResult.fileName}
                  </a>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/5 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setDpsOpen(false)}
                  className="h-10 px-4 rounded-full bg-white/80 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white cursor-pointer"
                >
                  Закрити
                </button>
                <button
                  type="button"
                  data-testid="vault-dps-generate-btn"
                  disabled={dpsLoading}
                  onClick={() => void handleBuildDpsBundle()}
                  className="h-10 px-5 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <FolderArchive className="w-4 h-4" />
                  {dpsLoading ? 'Збирання ZIP…' : 'Сформувати пакет ДПС'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Audit & OCR Details Modal */}
      {inspectDoc &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#12141A]/45 dark:bg-black/65 backdrop-blur-sm"
            onClick={() => setInspectDoc(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              data-testid="vault-inspect-modal"
              className="glass-card w-full max-w-[600px] rounded-[24px] p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[18px] font-bold text-[#12141A] dark:text-white">
                    {inspectDoc.title}
                  </h2>
                  <p className="text-[11.5px] font-mono text-[#6C788C] dark:text-[#96A8C2] break-all">
                    {inspectDoc.storageBucket} / {inspectDoc.storageKey}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectDoc(null)}
                  aria-label="Закрити"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* OCR Metadata Block */}
              <div
                aria-busy={ocrBusyDocId === inspectDoc.id}
                className="rounded-[16px] bg-white/85 dark:bg-white/8 border border-black/10 dark:border-white/12 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13px] font-bold text-[#12141A] dark:text-white inline-flex items-center gap-1.5 min-w-0">
                    <ScanText className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8] shrink-0" />
                    OCR та структуровані реквізити
                  </span>
                  {canAccessVaultDocument(actor, inspectDoc, 'ocr') && (
                    <div className="flex flex-wrap items-center gap-2">
                      {inspectDoc.ocrExtracted && !inspectDoc.ocrExtracted.appliedToDocument && (
                        <button
                          type="button"
                          disabled={ocrBusyDocId === inspectDoc.id || busyDocId === inspectDoc.id}
                          data-testid="vault-ocr-apply-btn"
                          onClick={() => void handleApplyOcrMetadata(inspectDoc)}
                          className="h-7 px-2.5 rounded-[8px] bg-[#004B9B] hover:bg-[#063B7A] text-white text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3 h-3 shrink-0" />
                          Застосувати реквізити
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={
                          ocrBusyDocId === inspectDoc.id ||
                          busyDocId === inspectDoc.id ||
                          !isSupportedOcrMimeType(inspectDoc.mimeType)
                        }
                        data-testid="vault-ocr-rerun-btn"
                        onClick={() => void handleRunOcr(inspectDoc)}
                        className="h-7 px-2.5 rounded-[8px] bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[#004B9B] dark:text-[#7CD4F8] text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-black/5 dark:hover:bg-white/15 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {ocrBusyDocId === inspectDoc.id ? (
                          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                        ) : (
                          <RefreshCw className="w-3 h-3 shrink-0" />
                        )}
                        {ocrBusyDocId === inspectDoc.id ? 'Розпізнавання…' : 'Перерахувати OCR'}
                      </button>
                    </div>
                  )}
                </div>

                {!isSupportedOcrMimeType(inspectDoc.mimeType) && (
                  <div className="rounded-[12px] bg-[#FEF3C7] dark:bg-[#78350F]/30 border border-[#F59E0B]/30 px-3 py-2 text-[11.5px] text-[#92400E] dark:text-[#FDE68A] flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Формат <strong className="font-mono">{inspectDoc.mimeType}</strong> не
                      підтримується для OCR. Завантажте PDF, JPG, PNG, WEBP, XML, CSV або TXT.
                    </span>
                  </div>
                )}

                {(inspectDoc.ocrStatus === 'failed' || inspectDoc.ocrError) && (
                  <div
                    data-testid="vault-ocr-error-banner"
                    className="rounded-[12px] bg-[#FEE2E2] dark:bg-[#7F1D1D]/30 border border-[#EF4444]/30 px-3 py-2 text-[12px] text-[#991B1B] dark:text-[#FCA5A5] flex items-start gap-2 break-words"
                  >
                    <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="font-semibold">Помилка OCR-обробки</div>
                      <div className="text-[11.5px] opacity-90">
                        {inspectDoc.ocrError || 'Не вдалося розпізнати вміст документа.'}
                      </div>
                    </div>
                  </div>
                )}

                {inspectDoc.ocrExtracted?.fallbackReason && (
                  <div
                    data-testid="vault-ocr-fallback-banner"
                    className="rounded-[12px] bg-[#FEF3C7] dark:bg-[#78350F]/30 border border-[#F59E0B]/30 px-3 py-2 text-[11.5px] text-[#92400E] dark:text-[#FDE68A] flex items-start gap-2 break-words"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <strong>Резервний режим:</strong> {inspectDoc.ocrExtracted.fallbackReason}
                    </div>
                  </div>
                )}

                {inspectDoc.ocrExtracted ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                      <div className="text-[#5D6475] dark:text-[#B8C5D9] min-w-0 break-words">
                        Рушій:{' '}
                        <strong className="text-[#12141A] dark:text-white">
                          {getOcrEngineLabelUk(inspectDoc.ocrExtracted.engine)}
                        </strong>
                        {inspectDoc.ocrExtracted.modelUsed && (
                          <span className="font-mono text-[11px] text-[#6C788C] dark:text-[#96A8C2]">
                            {' '}
                            ({inspectDoc.ocrExtracted.modelUsed})
                          </span>
                        )}
                      </div>
                      {inspectDoc.ocrExtracted.appliedToDocument && (
                        <span className="text-[#166534] dark:text-[#6EE091] font-semibold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Застосовано до документа
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px]">
                      <div className="min-w-0 break-words">
                        <span className="text-[#6C788C] dark:text-[#96A8C2]">Номер:</span>{' '}
                        <strong className="text-[#12141A] dark:text-white">
                          {inspectDoc.ocrExtracted.documentNumber ?? '—'}
                        </strong>
                      </div>
                      <div className="min-w-0 break-words">
                        <span className="text-[#6C788C] dark:text-[#96A8C2]">Дата документа:</span>{' '}
                        <strong className="tabular-nums text-[#12141A] dark:text-white">
                          {inspectDoc.ocrExtracted.documentDateIso
                            ? formatDateUkFromIso(inspectDoc.ocrExtracted.documentDateIso)
                            : '—'}
                        </strong>
                      </div>
                      <div className="min-w-0 break-words">
                        <span className="text-[#6C788C] dark:text-[#96A8C2]">Контрагент:</span>{' '}
                        <strong className="text-[#12141A] dark:text-white">
                          {inspectDoc.ocrExtracted.counterpartyName ?? '—'}
                        </strong>
                      </div>
                      <div className="min-w-0 break-words">
                        <span className="text-[#6C788C] dark:text-[#96A8C2]">ЄДРПОУ:</span>{' '}
                        <strong className="font-mono text-[#12141A] dark:text-white">
                          {inspectDoc.ocrExtracted.counterpartyEdrpou ?? '—'}
                        </strong>
                      </div>
                      <div className="min-w-0 break-words">
                        <span className="text-[#6C788C] dark:text-[#96A8C2]">Сума:</span>{' '}
                        <strong className="tabular-nums text-[#12141A] dark:text-white">
                          {typeof inspectDoc.ocrExtracted.amountUah === 'number'
                            ? formatCurrencyUk(inspectDoc.ocrExtracted.amountUah, 2)
                            : '—'}
                        </strong>
                      </div>
                      <div className="min-w-0 break-words">
                        <span className="text-[#6C788C] dark:text-[#96A8C2]">Підакцизний:</span>{' '}
                        <strong
                          className={
                            inspectDoc.ocrExtracted.hasExciseGoods
                              ? 'text-[#B45309] dark:text-[#FBBF24]'
                              : 'text-[#12141A] dark:text-white'
                          }
                        >
                          {inspectDoc.ocrExtracted.hasExciseGoods ? 'Підакцизний товар' : 'Непідакцизний'}
                        </strong>
                      </div>
                      <div className="sm:col-span-2 min-w-0 break-words">
                        <span className="text-[#6C788C] dark:text-[#96A8C2]">Коди УКТ ЗЕД:</span>{' '}
                        <strong className="font-mono text-[#12141A] dark:text-white">
                          {inspectDoc.ocrExtracted.uktzedCodes.length > 0
                            ? inspectDoc.ocrExtracted.uktzedCodes.join(', ')
                            : 'Немає'}
                        </strong>
                      </div>
                    </div>

                    {/* Confidence bar */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-[#5D6475] dark:text-[#B8C5D9]">
                        <span>Точність розпізнавання</span>
                        <span className="font-semibold tabular-nums text-[#12141A] dark:text-white">
                          {Math.max(0, Math.min(100, inspectDoc.ocrExtracted.confidencePct))}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            inspectDoc.ocrExtracted.confidencePct >= 80
                              ? 'bg-[#2C7B45] dark:bg-[#4ADE80]'
                              : inspectDoc.ocrExtracted.confidencePct >= 50
                              ? 'bg-[#D97706] dark:bg-[#FBBF24]'
                              : 'bg-[#D93829] dark:bg-[#F87171]'
                          }`}
                          style={{
                            width: `${Math.max(0, Math.min(100, inspectDoc.ocrExtracted.confidencePct))}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div className="text-[11.5px] text-[#5D6475] dark:text-[#B8C5D9] break-words border-t border-black/6 dark:border-white/10 pt-2">
                      {inspectDoc.ocrExtracted.rawSummary}
                    </div>
                  </div>
                ) : (
                  <div className="text-[12px] text-[#6C788C] dark:text-[#96A8C2]">
                    {ocrBusyDocId === inspectDoc.id
                      ? 'Виконується розпізнавання документа…'
                      : 'OCR-метадані ще не сформовано.'}
                  </div>
                )}
              </div>

              {/* Immutable Audit Trail */}
              <div className="space-y-2">
                <div className="text-[12.5px] font-bold text-[#12141A] dark:text-white inline-flex items-center gap-1.5">
                  <History className="w-4 h-4 text-[#7C3AED] dark:text-[#C4B5FD]" />
                  Журнал доступу та подій (Audit Trail)
                </div>

                {inspectLoading ? (
                  <div className="text-[12.5px] text-[#8A91A3]">Завантаження журналу…</div>
                ) : inspectAuditLogs.length === 0 ? (
                  <div className="text-[12.5px] text-[#8A91A3]">Поки немає записів.</div>
                ) : (
                  <div className="space-y-1.5 max-h-[240px] overflow-y-auto pr-1">
                    {inspectAuditLogs.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-[12px] bg-white/75 dark:bg-white/6 border border-black/6 dark:border-white/10 px-3 py-2 text-[12px] flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#12141A] dark:text-white">
                            {formatAuditActionLabel(entry.action)}
                          </div>
                          <div className="text-[11.5px] text-[#5D6475] dark:text-[#B8C5D9]">
                            {entry.actorName ?? entry.actorEmployeeId}
                            {entry.details ? ` · ${entry.details}` : ''}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono text-[#8A91A3] shrink-0 tabular-nums">
                          {entry.createdAtIso.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
