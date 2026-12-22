import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Lock,
  Scale,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type {
  EmployeeClassId,
  FopEntityConfig,
  ZReportRecord,
} from '../../types/crm';
import {
  exportZReportsTo1CCsv,
  FOP3_2026_CONSTANTS,
  round2,
} from '../../utils/fop3Accounting';
import {
  BANK_FORMAT_LABELS,
  matchStatementRowsToZReports,
  parseBankStatementCsv,
} from '../../utils/bankStatementParser';
import { formatCurrencyUk } from '../../utils/formatters';
import { getTodayIso } from '../../utils/dateUtils';
import { RETAIL_OUTLETS } from '../../utils/businessLogic';
import { useConfirm } from '../ConfirmDialog';

interface ZReportsReconciliationTabProps {
  zReports: ZReportRecord[];
  fopConfig: FopEntityConfig;
  userClassId: EmployeeClassId;
  onReconcileZReport: (
    zId: string,
    payload: {
      bankNetCreditedAmount: number;
      acquiringFeeAmount: number;
      bankStatementDateIso: string;
    }
  ) => Promise<void> | void;
}

export const ZReportsReconciliationTab: React.FC<ZReportsReconciliationTabProps> = ({
  zReports,
  fopConfig,
  userClassId,
  onReconcileZReport,
}) => {
  const [outletFilter, setOutletFilter] = useState<string>('Усі точки');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'reconciled' | 'mismatch'>('all');
  const [reconcileTarget, setReconcileTarget] = useState<ZReportRecord | null>(null);
  const [bankNetInput, setBankNetInput] = useState('');
  const [feeInput, setFeeInput] = useState('');
  const [statementDateInput, setStatementDateInput] = useState(() => getTodayIso());
  const [submitting, setSubmitting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [statementRaw, setStatementRaw] = useState('');
  const [statementFileName, setStatementFileName] = useState('');
  const [batchApplying, setBatchApplying] = useState(false);
  const confirm = useConfirm();

  const canReconcile = userClassId === 'accountant' || userClassId === 'owner';

  const filtered = useMemo(() => {
    return zReports.filter((z) => {
      if (outletFilter !== 'Усі точки' && z.outlet !== outletFilter) return false;
      if (statusFilter !== 'all' && z.reconciliationStatus !== statusFilter) return false;
      return true;
    });
  }, [zReports, outletFilter, statusFilter]);

  const metrics = useMemo(() => {
    const pending = zReports.filter((z) => z.reconciliationStatus === 'pending').length;
    const mismatch = zReports.filter((z) => z.reconciliationStatus === 'mismatch').length;
    const totalGross = round2(zReports.reduce((s, z) => s + z.totalSalesGross, 0));
    const totalExcise = round2(zReports.reduce((s, z) => s + z.exciseTax5Amount, 0));
    return { pending, mismatch, totalGross, totalExcise };
  }, [zReports]);

  const openReconcileModal = (z: ZReportRecord) => {
    const netCard = round2(Math.max(0, z.cardTerminalGross - z.returnsCardGross));
    const expectedFee = round2(netCard * (fopConfig.acquiringFeeDefaultPct / 100));
    const expectedNet = round2(netCard - expectedFee);
    setReconcileTarget(z);
    setBankNetInput(
      String(typeof z.bankNetCreditedAmount === 'number' ? z.bankNetCreditedAmount : expectedNet)
    );
    setFeeInput(
      String(typeof z.acquiringFeeAmount === 'number' ? z.acquiringFeeAmount : expectedFee)
    );
    setStatementDateInput(z.bankStatementDateIso ?? getTodayIso());
  };

  const handleDownloadZ1C = () => {
    const csv = exportZReportsTo1CCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pinta-z-reports-worm-${getTodayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmReconcile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconcileTarget) return;
    const bankNet = Number(bankNetInput.replace(',', '.')) || 0;
    const fee = Number(feeInput.replace(',', '.')) || 0;
    const expected = round2(Math.max(0, reconcileTarget.cardTerminalGross - reconcileTarget.returnsCardGross));
    const diff = round2(bankNet + fee - expected);
    const matches = Math.abs(diff) <= FOP3_2026_CONSTANTS.RECONCILIATION_TOLERANCE_UAH;

    const ok = await confirm({
      title: matches ? 'Підтвердження звірки Z-звіту з IBAN' : 'Увага: виявлено розбіжність Z-звіту!',
      message: matches
        ? `Зафіксувати банківську звірку для WORM Z-звіту ${reconcileTarget.fiscalZNumber}?`
        : `Сума зарахування + комісія відрізняється від термінала на ${formatCurrencyUk(Math.abs(diff), 2)}. Зафіксувати розбіжність?`,
      details: [
        `Z-звіт: ${reconcileTarget.fiscalZNumber} · ${reconcileTarget.outlet}`,
        `Картковий термінал: ${formatCurrencyUk(expected, 2)}`,
        `Зараховано на IBAN: ${formatCurrencyUk(bankNet, 2)} · Комісія: ${formatCurrencyUk(fee, 2)}`,
        `Дата виписки: ${statementDateInput || getTodayIso()}`,
      ],
      confirmLabel: matches ? 'Підтвердити звірку' : 'Зафіксувати розбіжність',
      tone: matches ? 'primary' : 'danger',
      irreversible: true,
      requireAckCheckbox: !matches,
      ackLabel: 'Підтверджую фіксацію розбіжності між банківською випискою та Z-звітом',
    });
    if (!ok) return;

    setSubmitting(true);
    try {
      await onReconcileZReport(reconcileTarget.id, {
        bankNetCreditedAmount: bankNet,
        acquiringFeeAmount: fee,
        bankStatementDateIso: statementDateInput || getTodayIso(),
      });
      setReconcileTarget(null);
    } finally {
      setSubmitting(false);
    }
  };

  const modalExpectedCard = reconcileTarget
    ? round2(Math.max(0, reconcileTarget.cardTerminalGross - reconcileTarget.returnsCardGross))
    : 0;
  const modalReconstructed = round2(
    (Number(bankNetInput.replace(',', '.')) || 0) + (Number(feeInput.replace(',', '.')) || 0)
  );
  const modalDiff = round2(modalReconstructed - modalExpectedCard);
  const modalWillMatch = Math.abs(modalDiff) <= FOP3_2026_CONSTANTS.RECONCILIATION_TOLERANCE_UAH;

  const parsedStatement = useMemo(
    () => parseBankStatementCsv(statementRaw, fopConfig.acquiringFeeDefaultPct),
    [statementRaw, fopConfig.acquiringFeeDefaultPct]
  );

  const statementMatches = useMemo(
    () =>
      parsedStatement.rows.length > 0
        ? matchStatementRowsToZReports(parsedStatement.rows, zReports)
        : [],
    [parsedStatement.rows, zReports]
  );

  const applicableMatches = useMemo(
    () => statementMatches.filter((m) => m.statementRow !== null && m.status !== 'unmatched'),
    [statementMatches]
  );

  const handleStatementFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatementFileName(file.name);
    const text = await file.text();
    setStatementRaw(text);
    e.target.value = '';
  };

  const handleLoadSampleStatement = () => {
    const pendingWithCard = zReports.filter((z) => z.cardTerminalGross > 0).slice(0, 5);
    const rows = pendingWithCard.map((z) => {
      const cardNet = round2(Math.max(0, z.cardTerminalGross - z.returnsCardGross));
      const fee = round2(cardNet * (fopConfig.acquiringFeeDefaultPct / 100));
      const credited = round2(cardNet - fee);
      return `${z.shiftDateIso};${credited.toFixed(2).replace('.', ',')};${fee.toFixed(2).replace('.', ',')};Еквайринг ${z.fiscalZNumber} ${z.outlet};Банк-Еквайр`;
    });
    setStatementFileName('sample-iban-statement.csv');
    setStatementRaw(
      ['Дата;Зараховано;Комісія еквайрингу;Призначення платежу;Контрагент', ...rows].join('\n')
    );
  };

  const handleApplyBatchImport = async () => {
    if (applicableMatches.length === 0) return;
    const matchedCount = applicableMatches.filter((m) => m.status === 'matched').length;
    const mismatchCount = applicableMatches.filter((m) => m.status === 'mismatch').length;

    const ok = await confirm({
      title: 'Застосувати масову звірку IBAN?',
      message: `Знайдено ${applicableMatches.length} збігів із банківською випискою (${BANK_FORMAT_LABELS[parsedStatement.format]}).`,
      details: [
        `Повних збігів (±1 грн): ${matchedCount}`,
        `Розбіжностей: ${mismatchCount}`,
        statementFileName ? `Файл: ${statementFileName}` : 'Вставлений текст CSV',
      ],
      confirmLabel: 'Застосувати звірку',
      tone: mismatchCount > 0 ? 'warning' : 'primary',
      irreversible: true,
      requireAckCheckbox: mismatchCount > 0,
      ackLabel: 'Підтверджую фіксацію звірки включно з виявленими розбіжностями',
    });
    if (!ok) return;

    setBatchApplying(true);
    try {
      for (const m of applicableMatches) {
        if (!m.statementRow) continue;
        await onReconcileZReport(m.zReport.id, {
          bankNetCreditedAmount: m.statementRow.amountUah,
          acquiringFeeAmount: m.statementRow.feeUah,
          bankStatementDateIso: m.statementRow.dateIso,
        });
      }
      setImportOpen(false);
      setStatementRaw('');
      setStatementFileName('');
    } finally {
      setBatchApplying(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="glass-card rounded-[20px] p-4 space-y-1">
          <div className="text-[12px] text-[#6C788C] dark:text-[#A8B7CE] flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8]" />
            Архів WORM Z-звітів
          </div>
          <div className="text-[24px] font-bold tabular-nums text-[#12141A] dark:text-white">
            {zReports.length}
          </div>
          <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
            Видалення заблоковано · зберігання 5 років
          </div>
        </div>

        <div className="glass-card rounded-[20px] p-4 space-y-1">
          <div className="text-[12px] text-[#6C788C] dark:text-[#A8B7CE] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#D97706]" />
            Очікують звірки IBAN
          </div>
          <div
            data-testid="zreports-pending-count"
            className="text-[24px] font-bold tabular-nums text-[#12141A] dark:text-white"
          >
            {metrics.pending}
          </div>
          <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
            Розбіжностей (&gt; 1 грн): <strong className="tabular-nums">{metrics.mismatch}</strong>
          </div>
        </div>

        <div className="glass-card rounded-[20px] p-4 space-y-1">
          <div className="text-[12px] text-[#6C788C] dark:text-[#A8B7CE]">
            Виторг за Z-звітами (брутто)
          </div>
          <div className="text-[24px] font-bold tabular-nums text-[#12141A] dark:text-white">
            {formatCurrencyUk(metrics.totalGross, 2)}
          </div>
          <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
            100% брутто в базі ЄП (п. 292.1 ПКУ)
          </div>
        </div>

        <div className="glass-card rounded-[20px] p-4 space-y-1">
          <div className="text-[12px] text-[#6C788C] dark:text-[#A8B7CE]">
            Роздрібний акциз 5% (Дод. 5)
          </div>
          <div className="text-[24px] font-bold tabular-nums text-[#004B9B] dark:text-[#7CD4F8]">
            {formatCurrencyUk(metrics.totalExcise, 2)}
          </div>
          <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
            Формула P − P / 1,05 з пива та сидру
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Фільтр Z-звітів за точкою"
            value={outletFilter}
            onChange={(e) => setOutletFilter(e.target.value)}
            className="glass-card h-10 px-3.5 rounded-full text-[13px] font-medium text-[#12141A] dark:text-white focus:outline-none cursor-pointer"
          >
            <option value="Усі точки" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
              Усі точки (3 магазини)
            </option>
            {RETAIL_OUTLETS.map((o) => (
              <option key={o} value={o} className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                {o}
              </option>
            ))}
          </select>

          <div className="glass-card rounded-full p-1 inline-flex items-center">
            {(
              [
                { id: 'all', label: 'Усі' },
                { id: 'pending', label: 'Очікує IBAN' },
                { id: 'reconciled', label: 'Звірено' },
                { id: 'mismatch', label: 'Розбіжність' },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={`h-8 px-3 rounded-full text-[12.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  statusFilter === st.id
                    ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                    : 'text-[#5D6475] dark:text-[#B5BDCE]'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canReconcile && (
            <button
              type="button"
              data-testid="open-bank-import-btn"
              onClick={() => setImportOpen(true)}
              className="h-10 px-4 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              Імпорт виписки IBAN
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadZ1C}
            className="h-10 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            Експорт Z-звітів (1С CSV)
          </button>
        </div>
      </div>

      {/* WORM Z-Reports Table */}
      <div className="glass-card rounded-[24px] p-5 overflow-x-auto space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-bold text-[#12141A] dark:text-white">
              Реєстр незмінних Z-звітів ПРРО та 3-стороння звірка IBAN
            </h2>
            <p className="text-[12.5px] text-[#6C788C] dark:text-[#A8B7CE]">
              Кожен Z-звіт має SHA-256 хеш цілісності, КАТОТТГ громади та захист WORM (1 825 днів за ст. 44 ПКУ).
            </p>
          </div>
          {!canReconcile && (
            <span className="text-[12px] font-medium text-[#6C788C] dark:text-[#A8B7CE]">
              Звірку IBAN проводить Бухгалтер або Власник
            </span>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="py-10 text-center text-[13.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
            За обраними фільтрами Z-звітів не знайдено.
          </div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[940px]">
            <thead>
              <tr className="text-[11.5px] uppercase tracking-wider text-[#6C788C] dark:text-[#A8B7CE] border-b border-black/8 dark:border-white/10">
                <th className="py-2.5 px-3 font-semibold">Z-звіт / Зміна</th>
                <th className="py-2.5 px-3 font-semibold">Точка / ПРРО / КАТОТТГ</th>
                <th className="py-2.5 px-3 font-semibold text-right">Готівка / Картка</th>
                <th className="py-2.5 px-3 font-semibold text-right">Акциз 5% / База ЄП</th>
                <th className="py-2.5 px-3 font-semibold text-right">IBAN / Еквайринг</th>
                <th className="py-2.5 px-3 font-semibold">WORM / SHA-256</th>
                <th className="py-2.5 px-3 font-semibold text-right">Статус / Дія</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/6 dark:divide-white/10 text-[13px] text-[#12141A] dark:text-white">
              {filtered.map((z) => (
                <tr
                  key={z.id}
                  data-testid={`zreport-row-${z.id}`}
                  className="hover:bg-white/45 dark:hover:bg-white/5"
                >
                  <td className="py-3 px-3 align-top">
                    <div className="font-mono font-bold text-[12.5px] tabular-nums">
                      {z.fiscalZNumber}
                    </div>
                    <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE] tabular-nums">
                      {z.shiftDateIso} · {z.receiptsCount} чек.
                    </div>
                    <div className="text-[11px] text-[#8A91A3] dark:text-[#9AA8BE]">
                      Закрив: {z.closedByName}
                    </div>
                  </td>

                  <td className="py-3 px-3 align-top">
                    <div className="font-semibold">{z.outlet}</div>
                    <div className="font-mono text-[11px] text-[#6C788C] dark:text-[#A8B7CE] tabular-nums">
                      ФН {z.prroFiscalNumber}
                    </div>
                    <div className="font-mono text-[10.5px] text-[#8A91A3] dark:text-[#9AA8BE] tabular-nums">
                      {z.katottgCode}
                    </div>
                  </td>

                  <td className="py-3 px-3 align-top text-right tabular-nums">
                    <div className="font-bold">{formatCurrencyUk(z.totalSalesGross, 2)}</div>
                    <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
                      Гот: {formatCurrencyUk(z.cashSalesGross, 2)}
                    </div>
                    <div className="text-[11.5px] text-[#004B9B] dark:text-[#7CD4F8]">
                      Карт: {formatCurrencyUk(z.cardTerminalGross, 2)}
                    </div>
                  </td>

                  <td className="py-3 px-3 align-top text-right tabular-nums">
                    <div className="font-semibold text-[#004B9B] dark:text-[#7CD4F8]">
                      {formatCurrencyUk(z.exciseTax5Amount, 2)}
                    </div>
                    <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
                      База ЄП: {formatCurrencyUk(z.singleTaxIncomeBase, 2)}
                    </div>
                  </td>

                  <td className="py-3 px-3 align-top text-right tabular-nums">
                    {typeof z.bankNetCreditedAmount === 'number' ? (
                      <>
                        <div className="font-semibold text-[#16A34A] dark:text-[#6EE091]">
                          {formatCurrencyUk(z.bankNetCreditedAmount, 2)}
                        </div>
                        <div className="text-[11px] text-[#6C788C] dark:text-[#A8B7CE]">
                          Комісія: {formatCurrencyUk(z.acquiringFeeAmount ?? 0, 2)}
                        </div>
                        {typeof z.reconciliationDiffUah === 'number' && Math.abs(z.reconciliationDiffUah) > 0.01 && (
                          <div className="text-[11px] font-semibold text-[#DC2626] dark:text-[#FF8C82]">
                            Різн.: {formatCurrencyUk(z.reconciliationDiffUah, 2)}
                          </div>
                        )}
                      </>
                    ) : (
                      <span className="text-[12px] text-[#D97706] dark:text-[#FCD36A]">
                        Очікує виписку
                      </span>
                    )}
                  </td>

                  <td className="py-3 px-3 align-top">
                    <div className="inline-flex items-center gap-1 font-mono text-[11px] text-[#5D6475] dark:text-[#B8C5D9]">
                      <Lock className="w-3 h-3 shrink-0 text-[#16A34A] dark:text-[#6EE091]" />
                      {z.payloadSha256.slice(0, 12)}…
                    </div>
                    <div className="text-[11px] text-[#8A91A3] dark:text-[#9AA8BE] tabular-nums">
                      WORM до {z.retentionUntilIso}
                    </div>
                  </td>

                  <td className="py-3 px-3 align-top text-right">
                    <div className="flex flex-col items-end gap-1.5">
                      {z.reconciliationStatus === 'reconciled' ? (
                        <span
                          data-testid={`zreport-status-${z.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-[8px] bg-[#16A34A]/12 text-[#15803D] dark:text-[#6EE091] text-[11.5px] font-semibold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Звірено
                        </span>
                      ) : z.reconciliationStatus === 'mismatch' ? (
                        <span
                          data-testid={`zreport-status-${z.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-[8px] bg-[#DC2626]/12 text-[#DC2626] dark:text-[#FF8C82] text-[11.5px] font-semibold"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Розбіжність
                        </span>
                      ) : (
                        <span
                          data-testid={`zreport-status-${z.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-[8px] bg-[#D97706]/12 text-[#B45309] dark:text-[#FCD36A] text-[11.5px] font-semibold"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          Очікує IBAN
                        </span>
                      )}

                      {canReconcile && z.cardTerminalGross > 0 && (
                        <button
                          type="button"
                          data-testid={`reconcile-zreport-btn-${z.id}`}
                          onClick={() => openReconcileModal(z)}
                          className="h-8 px-3 rounded-[10px] bg-[#004B9B] hover:bg-[#063B7A] text-white text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <Scale className="w-3.5 h-3.5 shrink-0" />
                          {z.reconciliationStatus === 'reconciled' ? 'Оновити звірку' : 'Звірити з IBAN'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* 3-Way IBAN Reconciliation Modal */}
      {reconcileTarget &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[#12141A]/45 dark:bg-black/65 backdrop-blur-sm"
            onClick={() => setReconcileTarget(null)}
          >
            <form
              onSubmit={handleConfirmReconcile}
              onClick={(e) => e.stopPropagation()}
              data-testid="zreport-reconcile-modal"
              className="glass-card w-full max-w-[490px] rounded-[24px] p-6 space-y-4 shadow-2xl bg-white dark:bg-[#162235]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11.5px] font-semibold text-[#004B9B] dark:text-[#7CD4F8] uppercase tracking-wider">
                    3-стороння звірка Z-звіт ↔ Термінал ↔ IBAN
                  </div>
                  <h3 className="text-[19px] font-bold text-[#12141A] dark:text-white mt-0.5">
                    {reconcileTarget.fiscalZNumber} · {reconcileTarget.outlet}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setReconcileTarget(null)}
                  aria-label="Закрити вікно звірки"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-[14px] bg-[#F4F7FB] dark:bg-white/5 border border-black/8 dark:border-white/10 p-3.5 grid grid-cols-2 gap-3 text-[12.5px]">
                <div>
                  <div className="text-[#6C788C] dark:text-[#A8B7CE]">Термінал за Z-звітом</div>
                  <div className="text-[16px] font-bold tabular-nums text-[#12141A] dark:text-white">
                    {formatCurrencyUk(modalExpectedCard, 2)}
                  </div>
                </div>
                <div>
                  <div className="text-[#6C788C] dark:text-[#A8B7CE]">База ЄП (100% брутто)</div>
                  <div className="text-[16px] font-bold tabular-nums text-[#004B9B] dark:text-[#7CD4F8]">
                    {formatCurrencyUk(reconcileTarget.singleTaxIncomeBase, 2)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="recon-bank-net"
                    className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    Зараховано на IBAN (нетто, грн)
                  </label>
                  <input
                    id="recon-bank-net"
                    data-testid="recon-bank-net-input"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={bankNetInput}
                    onChange={(e) => setBankNetInput(e.target.value)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[14px] font-semibold tabular-nums text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="recon-fee"
                    className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    Комісія еквайрингу ({fopConfig.acquiringFeeDefaultPct}%, грн)
                  </label>
                  <input
                    id="recon-fee"
                    data-testid="recon-fee-input"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={feeInput}
                    onChange={(e) => setFeeInput(e.target.value)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[14px] font-semibold tabular-nums text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="recon-date"
                  className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                >
                  Дата виписки IBAN (Т+1 банківський день)
                </label>
                <input
                  id="recon-date"
                  type="date"
                  required
                  value={statementDateInput}
                  onChange={(e) => setStatementDateInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[13.5px] tabular-nums text-[#12141A] dark:text-white focus:outline-none"
                />
              </div>

              <div
                className={`rounded-[12px] p-3 border text-[12.5px] flex items-start gap-2 ${
                  modalWillMatch
                    ? 'bg-[#16A34A]/10 border-[#16A34A]/25 text-[#15803D] dark:text-[#6EE091]'
                    : 'bg-[#DC2626]/10 border-[#DC2626]/25 text-[#DC2626] dark:text-[#FF8C82]'
                }`}
              >
                {modalWillMatch ? (
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5">
                  <div className="font-semibold tabular-nums">
                    IBAN + Комісія = {formatCurrencyUk(modalReconstructed, 2)} · Різниця:{' '}
                    {formatCurrencyUk(modalDiff, 2)}
                  </div>
                  <div className="text-[11.5px] opacity-90">
                    Комісія еквайрингу не зменшує оподатковувану базу ЄП та ВЗ 1% (п. 292.1 ПКУ).
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setReconcileTarget(null)}
                  className="h-10 px-4 rounded-full bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  data-testid="confirm-reconcile-btn"
                  className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Збереження…' : 'Підтвердити звірку'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Automated Bank Statement CSV Import Modal */}
      {importOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[#12141A]/45 dark:bg-black/65 backdrop-blur-sm"
            onClick={() => setImportOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              data-testid="bank-statement-import-modal"
              className="glass-card w-full max-w-[780px] max-h-[90vh] overflow-y-auto rounded-[24px] p-6 space-y-4 shadow-2xl bg-white dark:bg-[#162235]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11.5px] font-semibold text-[#004B9B] dark:text-[#7CD4F8] uppercase tracking-wider">
                    Monobank · ПриватБанк · ПУМБ · IBAN CSV
                  </div>
                  <h3 className="text-[19px] font-bold text-[#12141A] dark:text-white mt-0.5">
                    Автоматичний імпорт банківської виписки
                  </h3>
                  <p className="text-[12.5px] text-[#6C788C] dark:text-[#A8B7CE]">
                    Система автоматично визначає формат банку та зіставляє зарахування з WORM Z-звітами (±3 дні).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  aria-label="Закрити імпорт виписки"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="h-10 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer">
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Завантажити CSV / TSV
                  <input
                    type="file"
                    accept=".csv,.tsv,.txt"
                    onChange={(e) => void handleStatementFileChange(e)}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleLoadSampleStatement}
                  className="h-10 px-4 rounded-full bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12.5px] font-medium text-[#12141A] dark:text-white cursor-pointer"
                >
                  Підставити тестову виписку
                </button>
                {statementFileName && (
                  <span className="text-[12px] font-mono text-[#6C788C] dark:text-[#A8B7CE]">
                    {statementFileName}
                  </span>
                )}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="bank-statement-raw"
                  className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                >
                  Або вставте рядки виписки (CSV / TSV)
                </label>
                <textarea
                  id="bank-statement-raw"
                  rows={5}
                  value={statementRaw}
                  onChange={(e) => setStatementRaw(e.target.value)}
                  placeholder="Дата;Зараховано;Комісія еквайрингу;Призначення платежу"
                  className="w-full p-3 rounded-[12px] bg-[#F4F7FB] dark:bg-white/5 border border-black/10 dark:border-white/15 font-mono text-[12px] text-[#12141A] dark:text-white focus:outline-none"
                />
              </div>

              {statementRaw.trim() && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    <span className="px-2.5 py-0.5 rounded-[8px] bg-[#DFF2FC] dark:bg-[#1FA4DC]/20 text-[#004B9B] dark:text-[#7CD4F8] font-semibold">
                      Формат: {BANK_FORMAT_LABELS[parsedStatement.format]}
                    </span>
                    <span className="text-[#5D6475] dark:text-[#B8C5D9]">
                      Розпізнано рядків: <strong>{parsedStatement.rows.length}</strong>
                    </span>
                    {parsedStatement.skippedLines > 0 && (
                      <span className="text-[#D97706]">
                        Пропущено: {parsedStatement.skippedLines}
                      </span>
                    )}
                    <span className="text-[#15803D] dark:text-[#6EE091]">
                      Збігів із Z-звітами: <strong>{applicableMatches.length}</strong>
                    </span>
                  </div>

                  {statementMatches.length > 0 && (
                    <div className="rounded-[14px] border border-black/8 dark:border-white/10 overflow-x-auto max-h-[260px]">
                      <table className="w-full text-left border-collapse text-[12.5px]">
                        <thead className="bg-[#F4F7FB] dark:bg-white/5 text-[11px] uppercase tracking-wider text-[#6C788C] dark:text-[#A8B7CE]">
                          <tr>
                            <th className="py-2 px-3">Z-звіт</th>
                            <th className="py-2 px-3 text-right">Термінал</th>
                            <th className="py-2 px-3 text-right">Зараховано / Комісія</th>
                            <th className="py-2 px-3 text-right">Різниця</th>
                            <th className="py-2 px-3 text-right">Статус</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-black/6 dark:divide-white/10 text-[#12141A] dark:text-white">
                          {statementMatches
                            .filter((m) => m.expectedCardGross > 0)
                            .map((m) => (
                              <tr key={m.zReport.id}>
                                <td className="py-2 px-3">
                                  <div className="font-mono font-semibold">{m.zReport.fiscalZNumber}</div>
                                  <div className="text-[11px] text-[#6C788C] dark:text-[#A8B7CE]">
                                    {m.zReport.shiftDateIso} · {m.zReport.outlet}
                                  </div>
                                </td>
                                <td className="py-2 px-3 text-right tabular-nums font-medium">
                                  {formatCurrencyUk(m.expectedCardGross, 2)}
                                </td>
                                <td className="py-2 px-3 text-right tabular-nums">
                                  {m.statementRow ? (
                                    <>
                                      <div>{formatCurrencyUk(m.statementRow.amountUah, 2)}</div>
                                      <div className="text-[11px] text-[#6C788C] dark:text-[#A8B7CE]">
                                        ком. {formatCurrencyUk(m.statementRow.feeUah, 2)} · {m.statementRow.dateIso}
                                      </div>
                                    </>
                                  ) : (
                                    <span className="text-[#8A91A3]">—</span>
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right tabular-nums">
                                  {m.statementRow ? formatCurrencyUk(m.diffUah, 2) : '—'}
                                </td>
                                <td className="py-2 px-3 text-right">
                                  {m.status === 'matched' ? (
                                    <span className="text-[11.5px] font-semibold text-[#15803D] dark:text-[#6EE091]">
                                      Збіг
                                    </span>
                                  ) : m.status === 'mismatch' ? (
                                    <span className="text-[11.5px] font-semibold text-[#DC2626] dark:text-[#FF8C82]">
                                      Розбіжність
                                    </span>
                                  ) : (
                                    <span className="text-[11.5px] text-[#8A91A3]">Не знайдено</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="h-10 px-4 rounded-full bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="button"
                  disabled={batchApplying || applicableMatches.length === 0}
                  data-testid="apply-bank-import-btn"
                  onClick={() => void handleApplyBatchImport()}
                  className="h-10 px-5 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {batchApplying
                    ? 'Застосування…'
                    : `Застосувати звірку (${applicableMatches.length})`}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
