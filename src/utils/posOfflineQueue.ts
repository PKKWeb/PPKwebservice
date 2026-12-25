import type {
  FopEntityConfig,
  PosCartItem,
  PosPaymentMethod,
  PosReceipt,
  Product,
  RetailOutlet,
  TradeLocationRegistry,
} from '../types/crm.ts';
import { calculateFiscalReceiptBreakdown, round2 } from './fop3Accounting.ts';
import { formatCurrencyUk, formatQtyUk } from './formatters.ts';

export const POS_OFFLINE_QUEUE_KEY = 'pinta_pos_offline_queue_v1';

export interface PosOfflineQueueItem {
  id: string;
  receiptId: string;
  outlet: RetailOutlet;
  items: PosCartItem[];
  paymentMethod: PosPaymentMethod;
  splitCashAmount?: number;
  splitCardAmount?: number;
  isReturn?: boolean;
  returnOfReceiptId?: string;
  returnReason?: string;
  discountInfo?: {
    cardNumber: string;
    holderName: string;
    matchedBy: 'card' | 'barcode' | 'phone';
    discountTotalUah: number;
  };
  total: number;
  createdAtIso: string;
  attempts: number;
  lastError?: string;
}

export function loadOfflineQueue(): PosOfflineQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(POS_OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(items: PosOfflineQueueItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(POS_OFFLINE_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueueOfflineItem(
  current: PosOfflineQueueItem[],
  item: Omit<PosOfflineQueueItem, 'attempts'>
): PosOfflineQueueItem[] {
  if (current.some((x) => x.receiptId === item.receiptId)) return current;
  return [{ ...item, attempts: 0 }, ...current];
}

export function removeOfflineItem(
  current: PosOfflineQueueItem[],
  receiptId: string
): PosOfflineQueueItem[] {
  return current.filter((x) => x.receiptId !== receiptId);
}

export function markOfflineAttemptFailed(
  current: PosOfflineQueueItem[],
  receiptId: string,
  errorMessage: string
): PosOfflineQueueItem[] {
  return current.map((x) =>
    x.receiptId === receiptId
      ? { ...x, attempts: x.attempts + 1, lastError: errorMessage }
      : x
  );
}

/**
 * Повертає розбивку оплати чека на готівкову та карткову частини
 * (із коректним урахуванням комбінованої оплати та повернень).
 */
export function getReceiptPaymentSplit(receipt: PosReceipt): {
  cashAmount: number;
  cardAmount: number;
} {
  const sign = receipt.isReturn ? -1 : 1;
  const absTotal = Math.abs(receipt.total);
  if (receipt.paymentMethod === 'Готівка') {
    return { cashAmount: round2(sign * absTotal), cardAmount: 0 };
  }
  if (receipt.paymentMethod === 'Картка') {
    return { cashAmount: 0, cardAmount: round2(sign * absTotal) };
  }
  const cashRaw = typeof receipt.splitCashAmount === 'number' ? Math.max(0, receipt.splitCashAmount) : 0;
  const cardRaw =
    typeof receipt.splitCardAmount === 'number'
      ? Math.max(0, receipt.splitCardAmount)
      : Math.max(0, absTotal - cashRaw);
  return {
    cashAmount: round2(sign * cashRaw),
    cardAmount: round2(sign * cardRaw),
  };
}

export interface XReportSummary {
  outlet: RetailOutlet;
  generatedAtIso: string;
  receiptsCount: number;
  salesCount: number;
  returnsCount: number;
  cashSalesGross: number;
  cardSalesGross: number;
  splitSalesCount: number;
  returnsCashGross: number;
  returnsCardGross: number;
  totalSalesGross: number;
  totalReturnsGross: number;
  netSalesGross: number;
  exciseSalesGross: number;
  exciseTax5Amount: number;
  nonExciseSalesGross: number;
  serviceInCash: number;
  serviceOutCash: number;
  expectedCashInDrawer: number;
  discountTotalUah: number;
  pendingSyncCount: number;
}

export function buildXReportSummary(params: {
  outlet: RetailOutlet;
  receipts: PosReceipt[];
  products: Product[];
  fopConfig: FopEntityConfig;
  serviceInCash?: number;
  serviceOutCash?: number;
}): XReportSummary {
  const { outlet, receipts, products, fopConfig } = params;
  const serviceInCash = round2(params.serviceInCash ?? 0);
  const serviceOutCash = round2(params.serviceOutCash ?? 0);

  let salesCount = 0;
  let returnsCount = 0;
  let splitSalesCount = 0;
  let cashSalesGross = 0;
  let cardSalesGross = 0;
  let returnsCashGross = 0;
  let returnsCardGross = 0;
  let exciseSalesGross = 0;
  let exciseTax5Amount = 0;
  let nonExciseSalesGross = 0;
  let discountTotalUah = 0;
  let pendingSyncCount = 0;

  for (const r of receipts) {
    if (r.syncStatus === 'pending' || r.syncStatus === 'failed') pendingSyncCount += 1;
    const { cashAmount, cardAmount } = getReceiptPaymentSplit(r);
    const bd = calculateFiscalReceiptBreakdown(r.items, products, fopConfig, {
      isReturn: r.isReturn,
    });

    if (r.isReturn) {
      returnsCount += 1;
      returnsCashGross += Math.abs(cashAmount);
      returnsCardGross += Math.abs(cardAmount);
      exciseSalesGross -= bd.exciseSalesGross;
      exciseTax5Amount -= bd.exciseTax5Amount;
      nonExciseSalesGross -= bd.nonExciseSalesGross;
    } else {
      salesCount += 1;
      if (r.paymentMethod === 'Комбінована') splitSalesCount += 1;
      cashSalesGross += cashAmount;
      cardSalesGross += cardAmount;
      exciseSalesGross += bd.exciseSalesGross;
      exciseTax5Amount += bd.exciseTax5Amount;
      nonExciseSalesGross += bd.nonExciseSalesGross;
      discountTotalUah += r.discountTotalUah ?? 0;
    }
  }

  const totalSalesGross = round2(cashSalesGross + cardSalesGross);
  const totalReturnsGross = round2(returnsCashGross + returnsCardGross);
  const expectedCashInDrawer = round2(serviceInCash + cashSalesGross - returnsCashGross - serviceOutCash);

  return {
    outlet,
    generatedAtIso: new Date().toISOString(),
    receiptsCount: receipts.length,
    salesCount,
    returnsCount,
    cashSalesGross: round2(cashSalesGross),
    cardSalesGross: round2(cardSalesGross),
    splitSalesCount,
    returnsCashGross: round2(returnsCashGross),
    returnsCardGross: round2(returnsCardGross),
    totalSalesGross,
    totalReturnsGross,
    netSalesGross: round2(totalSalesGross - totalReturnsGross),
    exciseSalesGross: round2(Math.max(0, exciseSalesGross)),
    exciseTax5Amount: round2(Math.max(0, exciseTax5Amount)),
    nonExciseSalesGross: round2(Math.max(0, nonExciseSalesGross)),
    serviceInCash,
    serviceOutCash,
    expectedCashInDrawer,
    discountTotalUah: round2(discountTotalUah),
    pendingSyncCount,
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildReceiptQrPayload(
  receipt: PosReceipt,
  fopConfig: FopEntityConfig,
  location?: TradeLocationRegistry
): string {
  if (receipt.fiscalQrUrl) {
    try {
      const parsed = new URL(receipt.fiscalQrUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      // Fallback to deterministic tax.gov.ua URL below
    }
  }
  const fn = receipt.fiscalNumber ?? `PRRO-${receipt.number}`;
  const prro = location?.prroFiscalNumber ?? '4000000000';
  const sum = Math.abs(receipt.total).toFixed(2);
  const datePart = (receipt.isoDate ?? '').replace(/-/g, '') || '00000000';
  const timePart = (receipt.time ?? '').replace(/:/g, '').slice(0, 6) || '000000';
  return `https://cabinet.tax.gov.ua/cashregs/check?id=${encodeURIComponent(fn)}&fn=${encodeURIComponent(prro)}&sm=${sum}&date=${datePart}&time=${timePart}&rnokpp=${encodeURIComponent(fopConfig.rnokpp)}`;
}

export function generateThermalReceiptHtml(params: {
  receipt: PosReceipt;
  fopConfig: FopEntityConfig;
  location?: TradeLocationRegistry;
  qrDataUrl?: string;
  widthMm: 58 | 80;
}): string {
  const { receipt, fopConfig, location, qrDataUrl, widthMm } = params;
  const pageWidth = widthMm === 58 ? '54mm' : '74mm';
  const fontSize = widthMm === 58 ? '10px' : '11.5px';
  const split = getReceiptPaymentSplit(receipt);
  const absTotal = Math.abs(receipt.total);
  const titleText = receipt.isReturn ? 'ВИДАТКОВИЙ ЧЕК (ПОВЕРНЕННЯ)' : 'ФІСКАЛЬНИЙ ЧЕК';

  const itemsHtml = receipt.items
    .map((it) => {
      const lineTotal = round2(it.price * it.qty);
      const disc = it.discountPercent
        ? `<div class="muted">Знижка ${it.discountPercent}% (${escapeHtml(it.discountRuleTitle ?? '')})</div>`
        : '';
      return `
        <div class="item">
          <div class="bold">${escapeHtml(it.name)}</div>
          <div class="row">
            <span>${formatQtyUk(it.qty, it.unit)} × ${formatCurrencyUk(it.price, 2)}</span>
            <span class="bold">${formatCurrencyUk(lineTotal, 2)}</span>
          </div>
          ${disc}
        </div>
      `;
    })
    .join('');

  const paymentDetails =
    receipt.paymentMethod === 'Комбінована'
      ? `
        <div class="row"><span>Готівка:</span><span>${formatCurrencyUk(Math.abs(split.cashAmount), 2)}</span></div>
        <div class="row"><span>Картка (термінал):</span><span>${formatCurrencyUk(Math.abs(split.cardAmount), 2)}</span></div>
      `
      : `<div class="row"><span>Форма оплати:</span><span class="bold">${escapeHtml(receipt.paymentMethod)}</span></div>`;

  const terminalSlipLines: string[] = [];
  if (receipt.bankName) terminalSlipLines.push(`<div class="muted">Еквайр: ${escapeHtml(receipt.bankName)}</div>`);
  if (receipt.terminalId) terminalSlipLines.push(`<div class="muted">Термінал: ${escapeHtml(receipt.terminalId)}</div>`);
  if (receipt.paySystem || receipt.cardMask) {
    terminalSlipLines.push(
      `<div class="muted">${escapeHtml([receipt.paySystem, receipt.cardMask].filter(Boolean).join(' · '))}</div>`
    );
  }
  if (receipt.rrn) terminalSlipLines.push(`<div class="muted">RRN: ${escapeHtml(receipt.rrn)}</div>`);
  if (receipt.authCode) terminalSlipLines.push(`<div class="muted">Код авт.: ${escapeHtml(receipt.authCode)}</div>`);
  const terminalSlipHtml = terminalSlipLines.length > 0 ? terminalSlipLines.join('') : '';

  const exciseRow =
    (receipt.exciseTax5Amount ?? 0) > 0
      ? `<div class="row"><span>Роздрібний акциз 5%:</span><span>${formatCurrencyUk(receipt.exciseTax5Amount ?? 0, 2)}</span></div>`
      : '';

  const discountRow =
    (receipt.discountTotalUah ?? 0) > 0
      ? `<div class="row"><span>Дисконт ${escapeHtml(receipt.discountCardNumber ?? '')}:</span><span>-${formatCurrencyUk(receipt.discountTotalUah ?? 0, 2)}</span></div>`
      : '';

  const returnRefRow = receipt.isReturn
    ? `<div class="muted">Повернення за чеком №${escapeHtml(String(receipt.returnOfReceiptNumber ?? '—'))}</div>
       ${receipt.returnReason ? `<div class="muted">Причина: ${escapeHtml(receipt.returnReason)}</div>` : ''}`
    : '';

  const qrBlock = qrDataUrl
    ? `<div class="center qr"><img src="${qrDataUrl}" alt="QR" width="120" height="120" /><div class="muted">Перевірка чека на cabinet.tax.gov.ua</div></div>`
    : '';

  return `<!doctype html>
<html lang="uk">
<head>
<meta charset="utf-8" />
<title>Чек №${receipt.number}</title>
<style>
  @page { size: ${widthMm}mm auto; margin: 2mm; }
  * { box-sizing: border-box; }
  body {
    width: ${pageWidth};
    margin: 0 auto;
    padding: 4px 2px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: ${fontSize};
    line-height: 1.35;
    color: #000;
    background: #fff;
  }
  .center { text-align: center; }
  .bold { font-weight: 700; }
  .muted { font-size: 0.88em; color: #333; }
  .hr { border-top: 1px dashed #000; margin: 6px 0; }
  .row { display: flex; justify-content: space-between; gap: 6px; }
  .item { margin-bottom: 4px; }
  .total { font-size: 1.25em; font-weight: 800; }
  .qr { margin-top: 8px; }
  .qr img { display: block; margin: 0 auto 4px; }
</style>
</head>
<body>
  <div class="center bold">${escapeHtml(fopConfig.legalName || 'Пивна Кают Компанія')}</div>
  <div class="center muted">РНОКПП: ${escapeHtml(fopConfig.rnokpp)}</div>
  <div class="center muted">${escapeHtml(receipt.outlet)}</div>
  ${location?.address ? `<div class="center muted">${escapeHtml(location.address)}</div>` : ''}
  ${location?.prroFiscalNumber ? `<div class="center muted">ФН ПРРО: ${escapeHtml(location.prroFiscalNumber)}</div>` : ''}
  <div class="hr"></div>
  <div class="center bold">${titleText}</div>
  <div class="row"><span>Чек № ${receipt.number}</span><span>${escapeHtml(receipt.date)} ${escapeHtml(receipt.time)}</span></div>
  ${receipt.fiscalNumber ? `<div class="muted">Фіск. №: ${escapeHtml(receipt.fiscalNumber)}</div>` : ''}
  ${returnRefRow}
  <div class="hr"></div>
  ${itemsHtml}
  <div class="hr"></div>
  ${discountRow}
  <div class="row total"><span>${receipt.isReturn ? 'ДО ПОВЕРНЕННЯ:' : 'СУМА:'}</span><span>${formatCurrencyUk(absTotal, 2)}</span></div>
  ${paymentDetails}
  ${terminalSlipHtml}
  ${exciseRow}
  ${receipt.syncStatus === 'pending' ? '<div class="center muted bold">*** ОФЛАЙН-ЧЕРГА (ОЧІКУЄ СИНХР.) ***</div>' : ''}
  <div class="hr"></div>
  ${qrBlock}
  <div class="center muted">Дякуємо за покупку!</div>
</body>
</html>`;
}

export function generateXReportHtml(summary: XReportSummary, fopConfig: FopEntityConfig, widthMm: 58 | 80): string {
  const pageWidth = widthMm === 58 ? '54mm' : '74mm';
  const fontSize = widthMm === 58 ? '10px' : '11.5px';
  const dt = new Date(summary.generatedAtIso);
  const stamp = `${String(dt.getDate()).padStart(2, '0')}.${String(dt.getMonth() + 1).padStart(2, '0')}.${dt.getFullYear()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;

  return `<!doctype html>
<html lang="uk">
<head>
<meta charset="utf-8" />
<title>X-звіт ${escapeHtml(summary.outlet)}</title>
<style>
  @page { size: ${widthMm}mm auto; margin: 2mm; }
  body {
    width: ${pageWidth};
    margin: 0 auto;
    padding: 4px 2px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: ${fontSize};
    line-height: 1.38;
    color: #000;
  }
  .center { text-align: center; }
  .bold { font-weight: 700; }
  .hr { border-top: 1px dashed #000; margin: 6px 0; }
  .row { display: flex; justify-content: space-between; gap: 6px; }
</style>
</head>
<body>
  <div class="center bold">${escapeHtml(fopConfig.legalName || 'Пивна Кают Компанія')}</div>
  <div class="center">${escapeHtml(summary.outlet)}</div>
  <div class="center bold">ПРОМІЖНИЙ X-ЗВІТ (БЕЗ ГАШЕННЯ)</div>
  <div class="center">${stamp}</div>
  <div class="hr"></div>
  <div class="row"><span>Чеків продажу:</span><span class="bold">${summary.salesCount}</span></div>
  <div class="row"><span>Комбінованих:</span><span>${summary.splitSalesCount}</span></div>
  <div class="row"><span>Чеків повернення:</span><span>${summary.returnsCount}</span></div>
  <div class="hr"></div>
  <div class="row"><span>Продаж готівка:</span><span>${formatCurrencyUk(summary.cashSalesGross, 2)}</span></div>
  <div class="row"><span>Продаж картка:</span><span>${formatCurrencyUk(summary.cardSalesGross, 2)}</span></div>
  <div class="row bold"><span>Разом продаж:</span><span>${formatCurrencyUk(summary.totalSalesGross, 2)}</span></div>
  <div class="row"><span>Повернення готівка:</span><span>${formatCurrencyUk(summary.returnsCashGross, 2)}</span></div>
  <div class="row"><span>Повернення картка:</span><span>${formatCurrencyUk(summary.returnsCardGross, 2)}</span></div>
  <div class="row bold"><span>Чистий виторг:</span><span>${formatCurrencyUk(summary.netSalesGross, 2)}</span></div>
  <div class="hr"></div>
  <div class="row"><span>Підакцизні товари:</span><span>${formatCurrencyUk(summary.exciseSalesGross, 2)}</span></div>
  <div class="row"><span>Роздрібний акциз 5%:</span><span>${formatCurrencyUk(summary.exciseTax5Amount, 2)}</span></div>
  <div class="row"><span>Непідакцизні:</span><span>${formatCurrencyUk(summary.nonExciseSalesGross, 2)}</span></div>
  <div class="row"><span>Знижки надано:</span><span>${formatCurrencyUk(summary.discountTotalUah, 2)}</span></div>
  <div class="hr"></div>
  <div class="row"><span>Службове внесення:</span><span>${formatCurrencyUk(summary.serviceInCash, 2)}</span></div>
  <div class="row"><span>Службове вилучення:</span><span>${formatCurrencyUk(summary.serviceOutCash, 2)}</span></div>
  <div class="row bold"><span>Очік. готівка в касі:</span><span>${formatCurrencyUk(summary.expectedCashInDrawer, 2)}</span></div>
  ${summary.pendingSyncCount > 0 ? `<div class="center bold">Офлайн-черга: ${summary.pendingSyncCount} чек.</div>` : ''}
</body>
</html>`;
}

/**
 * Друкує HTML через прихований iframe без window.open (працює всередині iframe preview).
 */
export function printHtmlViaIframe(html: string): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      iframe.remove();
      return false;
    }
    doc.open();
    doc.write(html);
    doc.close();
    const trigger = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => iframe.remove(), 1200);
      }
    };
    if (iframe.contentDocument?.readyState === 'complete') {
      setTimeout(trigger, 120);
    } else {
      iframe.onload = () => setTimeout(trigger, 120);
    }
    return true;
  } catch {
    return false;
  }
}
