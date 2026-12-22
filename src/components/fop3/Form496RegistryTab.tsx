import React from 'react';
import {
  CheckCircle2,
  Download,
  Droplets,
  FileSpreadsheet,
  Lock,
  ShieldAlert,
} from 'lucide-react';
import type {
  BeerTechLossAct,
  EmployeeClassId,
  PrimaryInventoryDocument496,
  StoreTransfer,
} from '../../types/crm';
import { formatCurrencyUk } from '../../utils/formatters';
import { useConfirm } from '../ConfirmDialog';

interface Form496RegistryTabProps {
  userClassId: EmployeeClassId;
  form496Docs: PrimaryInventoryDocument496[];
  transfers: StoreTransfer[];
  techLossActs: BeerTechLossAct[];
  onApproveTechLoss: (actId: string) => Promise<void> | void;
  onVerifyForm496Doc?: (docId: string, docNumber: string) => Promise<void> | void;
  onExportForm496: () => void;
}

export const Form496RegistryTab: React.FC<Form496RegistryTabProps> = ({
  userClassId,
  form496Docs,
  transfers,
  techLossActs,
  onApproveTechLoss,
  onVerifyForm496Doc,
  onExportForm496,
}) => {
  const confirm = useConfirm();
  const isOwner = userClassId === 'owner';
  const isManager = userClassId === 'manager';
  const canVerifyPrimary = userClassId === 'accountant' || userClassId === 'owner';

  // Merge primary supplier docs with live received inter-store transfers if not already present
  const existingDocNumbers = new Set(form496Docs.map((d) => d.docNumber));
  const derivedTransferDocs: PrimaryInventoryDocument496[] = transfers
    .filter((t) => t.stage === 'received' && !existingDocNumbers.has(t.number))
    .map((t) => ({
      id: `f496-tr-${t.id}`,
      docDateIso: t.isoDate ?? new Date().toISOString().slice(0, 10),
      docType: 'INTERNAL_TRANSFER',
      docNumber: t.number,
      supplierOrRoute: `${t.fromOutlet} → ${t.toOutlet}`,
      outlet: t.toOutlet,
      totalCostUah: Math.round(
        t.items.reduce((s, it) => s + it.qty * (it.costPriceUnit ?? 55), 0) * 100
      ) / 100,
      hasExciseGoods: t.items.some((it) => it.isExcise),
      uktzedSummary:
        t.items
          .map((it) => it.uktzedCode)
          .filter(Boolean)
          .join(', ') || '2203000900',
      paymentStatus: 'INTERNAL',
      verifiedByAccountant: Boolean(t.accountantVerified),
    }));

  const allDocs = [...form496Docs, ...derivedTransferDocs];

  return (
    <div className="space-y-4">
      {/* 1. Primary Inventory Documents Form № 496 */}
      <div className="glass-card rounded-[24px] p-5 space-y-4 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-[12px] bg-[#004B9B]/12 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-[16.5px] font-bold text-[#12141A] dark:text-white">
                Форма обліку товарних запасів (Наказ Мінфіну № 496)
              </h2>
              <p className="text-[12px] text-[#6C788C] dark:text-[#A8B7CE]">
                Обов’язкова наявність первинних накладних на підакцизне пиво та сидр на точках (ст. 20 Закону про РРО — штраф 100% вартості без первинних документів).
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="export-form496-btn"
            onClick={onExportForm496}
            className="h-9 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            Експорт Форми № 496 (CSV)
          </button>
        </div>

        <table className="w-full text-left border-collapse min-w-[820px]">
          <thead>
            <tr className="text-[11.5px] uppercase tracking-wider text-[#6C788C] dark:text-[#A8B7CE] border-b border-black/8 dark:border-white/10">
              <th className="py-2.5 px-3 font-semibold">Дата / Номер</th>
              <th className="py-2.5 px-3 font-semibold">Тип запису</th>
              <th className="py-2.5 px-3 font-semibold">Постачальник або маршрут</th>
              <th className="py-2.5 px-3 font-semibold">Точка / УКТ ЗЕД</th>
              <th className="py-2.5 px-3 font-semibold text-right">Вартість (собів.)</th>
              <th className="py-2.5 px-3 font-semibold text-right">Верифікація</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/6 dark:divide-white/10 text-[13px] text-[#12141A] dark:text-white">
            {allDocs.map((doc) => {
              const typeLabel =
                doc.docType === 'SUPPLIER_INVOICE'
                  ? 'Видаткова накладна'
                  : doc.docType === 'INTERNAL_TRANSFER'
                  ? 'Внутрішнє переміщення'
                  : doc.docType === 'TECH_LOSS_ACT'
                  ? 'Акт тех. втрат'
                  : 'Акт списання';
              return (
                <tr key={doc.id} className="hover:bg-white/45 dark:hover:bg-white/5">
                  <td className="py-2.5 px-3 align-top tabular-nums">
                    <div className="font-semibold">{doc.docNumber}</div>
                    <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
                      {doc.docDateIso}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 align-top">
                    <span className="px-2 py-0.5 rounded-[7px] bg-black/5 dark:bg-white/10 text-[11.5px] font-medium">
                      {typeLabel}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 align-top">
                    <div className="font-medium">{doc.supplierOrRoute}</div>
                    {doc.supplierEdrpou && (
                      <div className="text-[11px] font-mono text-[#6C788C] dark:text-[#A8B7CE]">
                        ЄДРПОУ {doc.supplierEdrpou}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 align-top">
                    <div>{doc.outlet}</div>
                    <div className="text-[11px] font-mono text-[#004B9B] dark:text-[#7CD4F8]">
                      {doc.uktzedSummary} {doc.hasExciseGoods ? '· Акциз 5%' : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 align-top text-right font-bold tabular-nums">
                    {formatCurrencyUk(doc.totalCostUah, 2)}
                  </td>
                  <td className="py-2.5 px-3 align-top text-right">
                    {doc.verifiedByAccountant ? (
                      <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#16A34A] dark:text-[#6EE091]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Перевірено
                      </span>
                    ) : canVerifyPrimary && onVerifyForm496Doc ? (
                      <button
                        type="button"
                        data-testid={`verify-form496-btn-${doc.id}`}
                        onClick={async () => {
                          const ok = await confirm({
                            title: 'Верифікація первинного документа № 496',
                            message: `Підтвердити юридичну відповідність накладної ${doc.docNumber} для податкового обліку ДПС?`,
                            details: [
                              `Тип: ${typeLabel}`,
                              `Маршрут / постачальник: ${doc.supplierOrRoute}`,
                              `Точка: ${doc.outlet} · УКТ ЗЕД: ${doc.uktzedSummary}`,
                              `Сума (собівартість): ${formatCurrencyUk(doc.totalCostUah, 2)}`,
                            ],
                            confirmLabel: 'Верифікувати',
                            tone: 'primary',
                            irreversible: true,
                            requireAckCheckbox: true,
                            ackLabel: 'Підтверджую наявність оригіналу первинного документа та правильність кодів УКТ ЗЕД',
                          });
                          if (ok) await onVerifyForm496Doc(doc.id, doc.docNumber);
                        }}
                        className="h-7 px-3 rounded-[8px] bg-[#004B9B] hover:bg-[#063B7A] text-white text-[11.5px] font-semibold whitespace-nowrap cursor-pointer"
                      >
                        Верифікувати
                      </button>
                    ) : (
                      <span className="text-[12px] font-semibold text-[#D97706] dark:text-[#FCD36A]">
                        Очікує Бухгалтера
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* 2. Beer Tech Loss Acts (1.5% - 3.0% Norm & Separation of Duties) */}
      <div className="glass-card rounded-[24px] p-5 space-y-4 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-[12px] bg-[#E5A924]/15 text-[#B45309] dark:text-[#FCD36A] inline-flex items-center justify-center shrink-0">
              <Droplets className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">
                Акти технологічних втрат розливного пива (норма 1,5% – 3,0%)
              </h3>
              <p className="text-[12px] text-[#6C788C] dark:text-[#A8B7CE]">
                Розподіл повноважень: втрати ≤ 3,0% затверджує Керівник або Власник; понаднормові втрати &gt; 3,0% — виключно Власник.
              </p>
            </div>
          </div>
        </div>

        <table className="w-full text-left border-collapse min-w-[780px]">
          <thead>
            <tr className="text-[11.5px] uppercase tracking-wider text-[#6C788C] dark:text-[#A8B7CE] border-b border-black/8 dark:border-white/10">
              <th className="py-2.5 px-3 font-semibold">Дата / Точка</th>
              <th className="py-2.5 px-3 font-semibold">Позиція / Причина</th>
              <th className="py-2.5 px-3 font-semibold text-right">Пролито / Втрата</th>
              <th className="py-2.5 px-3 font-semibold text-right">% втрат</th>
              <th className="py-2.5 px-3 font-semibold text-right">Собівартість</th>
              <th className="py-2.5 px-3 font-semibold text-right">Статус / Погодження</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/6 dark:divide-white/10 text-[13px] text-[#12141A] dark:text-white">
            {techLossActs.map((act) => {
              const overNorm = act.lossPct > 3.0;
              const canApprove =
                act.status !== 'APPROVED' &&
                (isOwner || (isManager && !overNorm));

              return (
                <tr
                  key={act.id}
                  data-testid={`techloss-row-${act.id}`}
                  className="hover:bg-white/45 dark:hover:bg-white/5"
                >
                  <td className="py-3 px-3 align-top">
                    <div className="font-semibold">{act.outlet}</div>
                    <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE] tabular-nums">
                      {act.dateIso} · {act.actNumber}
                    </div>
                  </td>
                  <td className="py-3 px-3 align-top">
                    <div className="font-semibold">{act.productName}</div>
                    <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
                      {act.reason}
                    </div>
                  </td>
                  <td className="py-3 px-3 align-top text-right tabular-nums">
                    <div>{act.soldLitresPeriod.toFixed(1).replace('.', ',')} л</div>
                    <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
                      −{act.lossLitres.toFixed(2).replace('.', ',')} л
                    </div>
                  </td>
                  <td className="py-3 px-3 align-top text-right font-bold tabular-nums">
                    <span
                      className={
                        overNorm
                          ? 'text-[#DC2626] dark:text-[#FF8C82]'
                          : 'text-[#16A34A] dark:text-[#6EE091]'
                      }
                    >
                      {act.lossPct.toFixed(1).replace('.', ',')}%
                    </span>
                  </td>
                  <td className="py-3 px-3 align-top text-right font-semibold tabular-nums">
                    {formatCurrencyUk(act.costAmountUah, 2)}
                  </td>
                  <td className="py-3 px-3 align-top text-right">
                    {act.status === 'APPROVED' ? (
                      <div className="inline-flex flex-col items-end">
                        <span
                          data-testid={`techloss-status-${act.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-[8px] bg-[#16A34A]/12 text-[#15803D] dark:text-[#6EE091] text-[11.5px] font-semibold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Затверджено
                        </span>
                        {act.approvedBy && (
                          <span className="text-[10.5px] text-[#6C788C] dark:text-[#A8B7CE] mt-0.5">
                            {act.approvedBy}
                          </span>
                        )}
                      </div>
                    ) : canApprove ? (
                      <button
                        type="button"
                        data-testid={`approve-techloss-btn-${act.id}`}
                        onClick={async () => {
                          const ok = await confirm({
                            title: overNorm
                              ? 'Понаднормове списання (> 3%) — підпис Власника'
                              : 'Затвердження акта технологічних втрат',
                            message: overNorm
                              ? `Акт ${act.actNumber} перевищує технологічну норму (3,0%). Після затвердження списання фіксується в обліку та не підлягає скасуванню.`
                              : `Затвердити акт технологічних втрат ${act.actNumber} та списати пиво з обліку?`,
                            details: [
                              `Точка: ${act.outlet} · Дата: ${act.dateIso}`,
                              `Позиція: ${act.productName}`,
                              `Втрата: ${act.lossLitres.toFixed(2).replace('.', ',')} л (${act.lossPct.toFixed(1).replace('.', ',')}%)`,
                              `Собівартість списання: ${formatCurrencyUk(act.costAmountUah, 2)}`,
                              `Причина: ${act.reason}`,
                            ],
                            confirmLabel: 'Затвердити акт',
                            tone: overNorm ? 'danger' : 'warning',
                            irreversible: true,
                            requireAckCheckbox: overNorm,
                            ackLabel: 'Як Власник, підтверджую понаднормове списання пива (> 3,0%)',
                          });
                          if (ok) await onApproveTechLoss(act.id);
                        }}
                        className="h-8 px-3 rounded-[10px] bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12px] font-semibold whitespace-nowrap cursor-pointer"
                      >
                        {overNorm ? 'Затвердити (> 3% · Власник)' : 'Затвердити акт'}
                      </button>
                    ) : overNorm && isManager ? (
                      <span
                        data-testid={`techloss-locked-${act.id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] bg-[#D97706]/12 text-[#B45309] dark:text-[#FCD36A] text-[11.5px] font-semibold whitespace-nowrap"
                      >
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        Потрібен підпис Власника (&gt; 3%)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#D97706] dark:text-[#FCD36A]">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Очікує Власника
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
