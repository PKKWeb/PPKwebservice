import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  Download,
  FileBarChart2,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import type {
  FopEntityConfig,
  PosCartItem,
  PosPaymentMethod,
  PosReceipt,
  TradeLocationRegistry,
} from '../../types/crm';
import { formatCurrencyUk, formatQtyUk } from '../../utils/formatters';
import { round2 } from '../../utils/fop3Accounting';
import {
  buildReceiptQrPayload,
  generateThermalReceiptHtml,
  generateXReportHtml,
  getReceiptPaymentSplit,
  printHtmlViaIframe,
  type XReportSummary,
} from '../../utils/posOfflineQueue';
import { useConfirm } from '../ConfirmDialog';

// ---------------------------------------------------------------------------
// 1. Thermal Receipt Print / PDF / QR Modal (58 мм / 80 мм)
// ---------------------------------------------------------------------------
export const ReceiptPrintModal: React.FC<{
  receipt: PosReceipt;
  fopConfig: FopEntityConfig;
  location?: TradeLocationRegistry;
  onClose: () => void;
}> = ({ receipt, fopConfig, location, onClose }) => {
  const [widthMm, setWidthMm] = useState<58 | 80>(80);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const qrPayload = useMemo(
    () => buildReceiptQrPayload(receipt, fopConfig, location),
    [receipt, fopConfig, location]
  );

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrPayload, { width: 140, margin: 1 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrPayload]);

  const split = getReceiptPaymentSplit(receipt);
  const absTotal = Math.abs(receipt.total);

  const handlePrint = () => {
    const html = generateThermalReceiptHtml({
      receipt,
      fopConfig,
      location,
      qrDataUrl: qrDataUrl || undefined,
      widthMm,
    });
    printHtmlViaIframe(html);
  };

  const handleDownloadHtml = () => {
    const html = generateThermalReceiptHtml({
      receipt,
      fopConfig,
      location,
      qrDataUrl: qrDataUrl || undefined,
      widthMm,
    });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `check-${receipt.number}-${widthMm}mm.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9990] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[460px] max-h-[90vh] flex flex-col rounded-[24px] bg-white dark:bg-[#131F32] border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-black/8 dark:border-white/10">
          <div>
            <div className="text-[16px] font-bold text-[#12141A] dark:text-white">
              {receipt.isReturn ? 'Друк чека повернення' : 'Друк / PDF чека'} №{receipt.number}
            </div>
            <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">
              Термопринтер {widthMm} мм · QR-код ДПС
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4 text-[#5D6475] dark:text-[#B8C5D9]" />
          </button>
        </div>

        <div className="px-5 pt-3 flex items-center gap-2">
          {([58, 80] as const).map((mm) => (
            <button
              key={mm}
              type="button"
              onClick={() => setWidthMm(mm)}
              className={`h-8 px-3.5 rounded-full text-[12.5px] font-semibold cursor-pointer transition ${
                widthMm === mm
                  ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                  : 'bg-black/5 dark:bg-white/10 text-[#5D6475] dark:text-[#B8C5D9]'
              }`}
            >
              Стрічка {mm} мм
            </button>
          ))}
        </div>

        <div className="p-5 overflow-y-auto flex justify-center">
          <div
            className={`bg-white text-[#111] font-mono text-[11px] leading-[1.4] p-4 rounded-[12px] border border-dashed border-black/25 shadow-inner ${
              widthMm === 58 ? 'w-[240px]' : 'w-[310px]'
            }`}
          >
            <div className="text-center font-bold">{fopConfig.legalName || 'Пивна Кают Компанія'}</div>
            <div className="text-center text-[10px] text-[#444]">РНОКПП: {fopConfig.rnokpp}</div>
            <div className="text-center text-[10px] text-[#444]">{receipt.outlet}</div>
            {location?.prroFiscalNumber && (
              <div className="text-center text-[10px] text-[#444]">ФН ПРРО: {location.prroFiscalNumber}</div>
            )}
            <div className="border-t border-dashed border-black/40 my-2" />
            <div className="text-center font-bold">
              {receipt.isReturn ? 'ВИДАТКОВИЙ ЧЕК (ПОВЕРНЕННЯ)' : 'ФІСКАЛЬНИЙ ЧЕК'}
            </div>
            <div className="flex justify-between">
              <span>Чек №{receipt.number}</span>
              <span>
                {receipt.date} {receipt.time}
              </span>
            </div>
            {receipt.fiscalNumber && (
              <div className="text-[10px] text-[#444]">Фіск. №: {receipt.fiscalNumber}</div>
            )}
            {receipt.isReturn && (
              <div className="text-[10px] text-[#A82419]">
                Повернення за чеком №{receipt.returnOfReceiptNumber ?? '—'}
                {receipt.returnReason ? ` · ${receipt.returnReason}` : ''}
              </div>
            )}
            <div className="border-t border-dashed border-black/40 my-2" />
            <div className="space-y-1.5">
              {receipt.items.map((it, idx) => (
                <div key={`${it.productId}-${idx}`}>
                  <div className="font-bold">{it.name}</div>
                  <div className="flex justify-between tabular-nums">
                    <span>
                      {formatQtyUk(it.qty, it.unit)} × {formatCurrencyUk(it.price, 2)}
                    </span>
                    <span className="font-bold">{formatCurrencyUk(round2(it.price * it.qty), 2)}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t border-dashed border-black/40 my-2" />
            {(receipt.discountTotalUah ?? 0) > 0 && (
              <div className="flex justify-between text-[10px]">
                <span>Дисконт {receipt.discountCardNumber ?? ''}:</span>
                <span>-{formatCurrencyUk(receipt.discountTotalUah ?? 0, 2)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-[13px] tabular-nums">
              <span>{receipt.isReturn ? 'ДО ПОВЕРН.:' : 'СУМА:'}</span>
              <span>{formatCurrencyUk(absTotal, 2)}</span>
            </div>
            {receipt.paymentMethod === 'Комбінована' ? (
              <>
                <div className="flex justify-between text-[10px] tabular-nums">
                  <span>Готівка:</span>
                  <span>{formatCurrencyUk(Math.abs(split.cashAmount), 2)}</span>
                </div>
                <div className="flex justify-between text-[10px] tabular-nums">
                  <span>Картка:</span>
                  <span>{formatCurrencyUk(Math.abs(split.cardAmount), 2)}</span>
                </div>
              </>
            ) : (
              <div className="flex justify-between text-[10px]">
                <span>Оплата:</span>
                <span className="font-bold">{receipt.paymentMethod}</span>
              </div>
            )}
            {(receipt.rrn || receipt.authCode || receipt.cardMask || receipt.bankName) && (
              <div className="border-t border-dashed border-black/30 my-1.5 pt-1 text-[9.5px] text-[#333] space-y-0.5 tabular-nums">
                {receipt.bankName && <div>Еквайр: {receipt.bankName}</div>}
                {receipt.terminalId && <div>Термінал: {receipt.terminalId}</div>}
                {(receipt.paySystem || receipt.cardMask) && (
                  <div>{[receipt.paySystem, receipt.cardMask].filter(Boolean).join(' · ')}</div>
                )}
                {receipt.rrn && <div>RRN: {receipt.rrn}</div>}
                {receipt.authCode && <div>Код авт.: {receipt.authCode}</div>}
              </div>
            )}
            {(receipt.exciseTax5Amount ?? 0) > 0 && (
              <div className="flex justify-between text-[10px] tabular-nums">
                <span>Акциз 5%:</span>
                <span>{formatCurrencyUk(receipt.exciseTax5Amount ?? 0, 2)}</span>
              </div>
            )}
            {receipt.syncStatus === 'pending' && (
              <div className="text-center text-[10px] font-bold text-[#A85F00] mt-1">
                ОФЛАЙН-ЧЕРГА (ОЧІКУЄ СИНХР.)
              </div>
            )}
            <div className="border-t border-dashed border-black/40 my-2" />
            {qrDataUrl && (
              <div className="text-center">
                <img src={qrDataUrl} alt="QR чека" className="w-28 h-28 mx-auto mb-1" />
                <div className="text-[9.5px] text-[#555]">Перевірка на cabinet.tax.gov.ua</div>
              </div>
            )}
            <div className="text-center text-[10px] text-[#444] mt-1">Дякуємо за покупку!</div>
          </div>
        </div>

        <div className="px-5 py-4 border-t border-black/8 dark:border-white/10 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleDownloadHtml}
            className="h-10 px-4 rounded-full bg-black/5 dark:bg-white/10 text-[13px] font-semibold text-[#12141A] dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            HTML-чек
          </button>
          <button
            type="button"
            data-testid="pos-print-receipt-btn"
            onClick={handlePrint}
            className="h-10 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Друк / PDF ({widthMm} мм)
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

// ---------------------------------------------------------------------------
// 2. Intermediate X-Report Modal (без гашення зміни)
// ---------------------------------------------------------------------------
export const XReportModal: React.FC<{
  summary: XReportSummary;
  fopConfig: FopEntityConfig;
  prroNote?: string;
  onClose: () => void;
}> = ({ summary, fopConfig, prroNote, onClose }) => {
  const [widthMm, setWidthMm] = useState<58 | 80>(80);

  const handlePrint = () => {
    const html = generateXReportHtml(summary, fopConfig, widthMm);
    printHtmlViaIframe(html);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9990] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[480px] max-h-[90vh] flex flex-col rounded-[24px] bg-white dark:bg-[#131F32] border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-black/8 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-[12px] bg-[#DFF2FC] dark:bg-[#1FA4DC]/20 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center">
              <FileBarChart2 className="w-4.5 h-4.5" />
            </span>
            <div>
              <div className="text-[16px] font-bold text-[#12141A] dark:text-white">
                Проміжний X-звіт (без гашення)
              </div>
              <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">
                {summary.outlet} · зміна залишається відкритою
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4 text-[#5D6475] dark:text-[#B8C5D9]" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-3 text-[13px]">
          {prroNote && (
            <div className="rounded-[12px] bg-[#EAF3FF] dark:bg-[#004B9B]/20 px-3 py-2 text-[12px] text-[#004B9B] dark:text-[#7CD4F8]">
              {prroNote}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-[14px] bg-black/4 dark:bg-white/6 p-3">
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Продажів</div>
              <div className="text-[20px] font-bold tabular-nums text-[#12141A] dark:text-white">
                {summary.salesCount}
              </div>
              <div className="text-[10.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                комбо: {summary.splitSalesCount}
              </div>
            </div>
            <div className="rounded-[14px] bg-black/4 dark:bg-white/6 p-3">
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Повернень</div>
              <div className="text-[20px] font-bold tabular-nums text-[#A82419] dark:text-[#FF8C82]">
                {summary.returnsCount}
              </div>
              <div className="text-[10.5px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                {formatCurrencyUk(summary.totalReturnsGross, 2)}
              </div>
            </div>
            <div className="rounded-[14px] bg-black/4 dark:bg-white/6 p-3">
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Офлайн-черга</div>
              <div className="text-[20px] font-bold tabular-nums text-[#12141A] dark:text-white">
                {summary.pendingSyncCount}
              </div>
              <div className="text-[10.5px] text-[#8A91A3] dark:text-[#A8B7CE]">очік. синхр.</div>
            </div>
          </div>

          <div className="rounded-[16px] border border-black/8 dark:border-white/10 p-3.5 space-y-1.5 tabular-nums">
            <div className="flex justify-between">
              <span className="text-[#5D6475] dark:text-[#B8C5D9]">Продаж готівкою</span>
              <span className="font-semibold text-[#12141A] dark:text-white">{formatCurrencyUk(summary.cashSalesGross, 2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5D6475] dark:text-[#B8C5D9]">Продаж карткою (термінал)</span>
              <span className="font-semibold text-[#12141A] dark:text-white">{formatCurrencyUk(summary.cardSalesGross, 2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5D6475] dark:text-[#B8C5D9]">Повернення (готівка / картка)</span>
              <span className="font-semibold text-[#A82419] dark:text-[#FF8C82]">
                -{formatCurrencyUk(summary.returnsCashGross, 2)} / -{formatCurrencyUk(summary.returnsCardGross, 2)}
              </span>
            </div>
            <div className="border-t border-black/8 dark:border-white/10 pt-1.5 flex justify-between text-[14.5px] font-bold text-[#12141A] dark:text-white">
              <span>Чистий виторг</span>
              <span>{formatCurrencyUk(summary.netSalesGross, 2)}</span>
            </div>
          </div>

          <div className="rounded-[16px] border border-black/8 dark:border-white/10 p-3.5 space-y-1.5 tabular-nums">
            <div className="flex justify-between">
              <span className="text-[#5D6475] dark:text-[#B8C5D9]">Підакцизний виторг</span>
              <span className="font-semibold">{formatCurrencyUk(summary.exciseSalesGross, 2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5D6475] dark:text-[#B8C5D9]">Роздрібний акциз 5%</span>
              <span className="font-semibold">{formatCurrencyUk(summary.exciseTax5Amount, 2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5D6475] dark:text-[#B8C5D9]">Непідакцизні товари</span>
              <span className="font-semibold">{formatCurrencyUk(summary.nonExciseSalesGross, 2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5D6475] dark:text-[#B8C5D9]">Знижки надано</span>
              <span className="font-semibold">{formatCurrencyUk(summary.discountTotalUah, 2)}</span>
            </div>
          </div>

          <div className="rounded-[16px] bg-[#E8F4FC] dark:bg-[#1FA4DC]/15 p-3.5 space-y-1 tabular-nums">
            <div className="flex justify-between text-[12px] text-[#004B9B] dark:text-[#8CD9FA]">
              <span>Служб. внесення / вилучення</span>
              <span>
                {formatCurrencyUk(summary.serviceInCash, 2)} / {formatCurrencyUk(summary.serviceOutCash, 2)}
              </span>
            </div>
            <div className="flex justify-between text-[15px] font-bold text-[#004B9B] dark:text-white">
              <span>Очікувана готівка в скриньці</span>
              <span>{formatCurrencyUk(summary.expectedCashInDrawer, 2)}</span>
            </div>
          </div>
        </div>

        <div className="px-5 py-4 border-t border-black/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {([58, 80] as const).map((mm) => (
              <button
                key={mm}
                type="button"
                onClick={() => setWidthMm(mm)}
                className={`h-8 px-3 rounded-full text-[12px] font-semibold cursor-pointer ${
                  widthMm === mm
                    ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                    : 'bg-black/5 dark:bg-white/10 text-[#5D6475] dark:text-[#B8C5D9]'
                }`}
              >
                {mm} мм
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-full bg-black/5 dark:bg-white/10 text-[13px] font-semibold cursor-pointer"
            >
              Закрити
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="h-9 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Друк X-звіту
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

// ---------------------------------------------------------------------------
// 3. Refund / Post-Sale Item Cancellation Modal
// ---------------------------------------------------------------------------
export const RefundReceiptModal: React.FC<{
  originalReceipt: PosReceipt;
  onConfirmRefund: (payload: {
    originalReceipt: PosReceipt;
    items: PosCartItem[];
    refundMethod: PosPaymentMethod;
    splitCashAmount?: number;
    splitCardAmount?: number;
    reason: string;
  }) => Promise<void> | void;
  onClose: () => void;
}> = ({ originalReceipt, onConfirmRefund, onClose }) => {
  const confirm = useConfirm();
  const [qtys, setQtys] = useState<number[]>(() => originalReceipt.items.map((it) => it.qty));
  const [reason, setReason] = useState('Відмова гостя / заміна товару');
  const [refundMethod, setRefundMethod] = useState<PosPaymentMethod>(originalReceipt.paymentMethod);
  const [splitCash, setSplitCash] = useState<string>(() =>
    String(originalReceipt.splitCashAmount ?? 0)
  );
  const [submitting, setSubmitting] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);

  const selectedItems = useMemo(() => {
    const out: PosCartItem[] = [];
    originalReceipt.items.forEach((it, idx) => {
      const q = Math.max(0, Math.min(it.qty, round2(qtys[idx] ?? 0)));
      if (q > 0) out.push({ ...it, qty: q });
    });
    return out;
  }, [originalReceipt.items, qtys]);

  const refundTotal = useMemo(
    () => round2(selectedItems.reduce((s, it) => s + it.price * it.qty, 0)),
    [selectedItems]
  );

  const parsedSplitCash = Math.max(0, Math.min(refundTotal, Number(splitCash.replace(',', '.')) || 0));
  const parsedSplitCard = round2(Math.max(0, refundTotal - parsedSplitCash));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedItems.length === 0 || refundTotal <= 0) return;

    const ok = await confirm({
      title: `Оформити повернення за чеком №${originalReceipt.number}?`,
      message:
        'Буде сформовано видатковий фіскальний чек повернення, кошти буде повернуто покупцю, а вибрані позиції повернено на залишки точки.' +
        (refundTotal > 100 ? ' Оскільки сума > 100 грн, автоматично присвоюється номер акта про повернення.' : ''),
      details: [
        `Вихідний чек: №${originalReceipt.number} (${originalReceipt.outlet})`,
        `Позицій до повернення: ${selectedItems.length}`,
        `Сума повернення: ${formatCurrencyUk(refundTotal, 2)}`,
        `Спосіб: ${refundMethod}${
          refundMethod === 'Комбінована'
            ? ` (готівка ${formatCurrencyUk(parsedSplitCash, 2)} / картка ${formatCurrencyUk(parsedSplitCard, 2)})`
            : ''
        }`,
        `Причина: ${reason}`,
      ],
      confirmLabel: 'Сформувати повернення',
      cancelLabel: 'Скасувати',
      tone: 'danger',
      irreversible: true,
      requireAckCheckbox: true,
      ackLabel: 'Підтверджую повернення товару/коштів та створення фіскального чека повернення',
    });
    if (!ok) return;

    setSubmitting(true);
    setRefundError(null);
    try {
      await onConfirmRefund({
        originalReceipt,
        items: selectedItems,
        refundMethod,
        splitCashAmount: refundMethod === 'Комбінована' ? parsedSplitCash : undefined,
        splitCardAmount: refundMethod === 'Комбінована' ? parsedSplitCard : undefined,
        reason,
      });
      onClose();
    } catch (err) {
      setRefundError(
        err instanceof Error && err.message
          ? err.message
          : 'Не вдалося виконати повернення через ПРРО / термінал.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9990] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-[520px] max-h-[90vh] flex flex-col rounded-[24px] bg-white dark:bg-[#131F32] border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-black/8 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-[12px] bg-[#FDE8E6] dark:bg-[#D93829]/25 text-[#A82419] dark:text-[#FF8C82] inline-flex items-center justify-center">
              <RotateCcw className="w-4.5 h-4.5" />
            </span>
            <div>
              <div className="text-[16px] font-bold text-[#12141A] dark:text-white">
                Повернення / скасування позицій
              </div>
              <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">
                Чек №{originalReceipt.number} · {originalReceipt.date} {originalReceipt.time}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4 text-[#5D6475] dark:text-[#B8C5D9]" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {originalReceipt.rrn && (
            <div className="rounded-[12px] bg-[#EAF3FF] dark:bg-[#004B9B]/20 px-3.5 py-2 text-[12px] text-[#004B9B] dark:text-[#7CD4F8] font-mono tabular-nums">
              Повернення на термінал за RRN: {originalReceipt.rrn}
              {originalReceipt.authCode ? ` · Код ${originalReceipt.authCode}` : ''}
            </div>
          )}
          <div className="space-y-2">
            <div className="text-[12.5px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
              Оберіть позиції та кількість для повернення (0 — залишити в чеку):
            </div>
            {originalReceipt.items.map((it, idx) => (
              <div
                key={`${it.productId}-${idx}`}
                className="flex items-center justify-between gap-3 p-3 rounded-[14px] bg-black/4 dark:bg-white/6"
              >
                <div className="min-w-0">
                  <div className="text-[13.5px] font-semibold text-[#12141A] dark:text-white truncate">
                    {it.name}
                  </div>
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                    У чеку: {formatQtyUk(it.qty, it.unit)} × {formatCurrencyUk(it.price, 2)}
                  </div>
                </div>
                <input
                  type="number"
                  min={0}
                  max={it.qty}
                  step={it.unit === 'шт' || it.unit === 'уп' ? 1 : 0.1}
                  value={qtys[idx] ?? 0}
                  onChange={(e) => {
                    const val = Math.max(0, Math.min(it.qty, Number(e.target.value) || 0));
                    setQtys((prev) => prev.map((v, i) => (i === idx ? val : v)));
                  }}
                  className="w-24 h-9 px-2.5 rounded-[10px] bg-white dark:bg-[#0B1422] border border-black/15 dark:border-white/15 text-right text-[13.5px] font-bold tabular-nums"
                />
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <label className="text-[12.5px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
              Причина повернення
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full h-10 px-3.5 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15 text-[13.5px]"
              placeholder="Наприклад: відмова гостя, невірний сорт"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[12.5px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
              Спосіб повернення коштів
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['Готівка', 'Картка', 'Комбінована'] as PosPaymentMethod[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setRefundMethod(m)}
                  className={`h-9 rounded-full text-[12.5px] font-semibold cursor-pointer ${
                    refundMethod === m
                      ? 'bg-[#D93829] text-white'
                      : 'bg-black/5 dark:bg-white/10 text-[#5D6475] dark:text-[#B8C5D9]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            {refundMethod === 'Комбінована' && (
              <div className="grid grid-cols-2 gap-2 pt-1.5">
                <div>
                  <div className="text-[11px] text-[#8A91A3] mb-1">Готівкою, ₴</div>
                  <input
                    type="number"
                    min={0}
                    max={refundTotal}
                    step="0.01"
                    value={splitCash}
                    onChange={(e) => setSplitCash(e.target.value)}
                    className="w-full h-9 px-3 rounded-[10px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15 text-[13px] tabular-nums"
                  />
                </div>
                <div>
                  <div className="text-[11px] text-[#8A91A3] mb-1">На картку, ₴</div>
                  <div className="h-9 px-3 rounded-[10px] bg-black/4 dark:bg-white/5 flex items-center text-[13px] font-bold tabular-nums">
                    {formatCurrencyUk(parsedSplitCard, 2)}
                  </div>
                </div>
              </div>
            )}
          </div>
          {refundError && (
            <div
              data-testid="refund-prro-error"
              className="rounded-[12px] bg-[#FDE8E6] dark:bg-[#D93829]/20 px-3.5 py-2.5 text-[12.5px] font-medium text-[#A82419] dark:text-[#FF8C82]"
            >
              {refundError}
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-black/8 dark:border-white/10 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">До повернення</div>
            <div className="text-[20px] font-bold tabular-nums text-[#A82419] dark:text-[#FF8C82]">
              {formatCurrencyUk(refundTotal, 2)}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-full bg-black/5 dark:bg-white/10 text-[13px] font-semibold cursor-pointer"
            >
              Скасувати
            </button>
            <button
              type="submit"
              disabled={submitting || selectedItems.length === 0 || refundTotal <= 0}
              className="h-10 px-4 rounded-full bg-[#D93829] hover:bg-[#B8281C] disabled:opacity-45 text-white text-[13px] font-semibold cursor-pointer"
            >
              Оформити повернення
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body
  );
};
