import type {
  BankStatementFormat,
  BankStatementRow,
  FinanceOperation,
  ZReportRecord,
} from '../types/crm.ts';
import { FOP3_2026_CONSTANTS, round2 } from './fop3Accounting.ts';
import { formatShortUkFromIso, parseFlexibleDateToIso } from './dateUtils.ts';

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function detectDelimiter(headerLine: string): string {
  const semi = (headerLine.match(/;/g) ?? []).length;
  const tab = (headerLine.match(/\t/g) ?? []).length;
  const comma = (headerLine.match(/,/g) ?? []).length;
  if (semi >= comma && semi >= tab && semi > 0) return ';';
  if (tab >= comma && tab > 0) return '\t';
  return ',';
}

function parseMoney(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw
    .replace(/\u00A0|\u202F|\s/g, '')
    .replace(/[^\d.,\-+]/g, '');
  if (!cleaned) return 0;
  const normalized =
    cleaned.includes(',') && cleaned.includes('.')
      ? cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')
        ? cleaned.replace(/\./g, '').replace(',', '.')
        : cleaned.replace(/,/g, '')
      : cleaned.replace(',', '.');
  const num = Number(normalized);
  return Number.isFinite(num) ? round2(num) : 0;
}

function detectBankFormat(headerLower: string): BankStatementFormat {
  if (headerLower.includes('сума в валюті картки') || headerLower.includes('кешбек') || headerLower.includes('mcc')) {
    return 'monobank';
  }
  if (headerLower.includes('єдрпоу') && (headerLower.includes('дебіт') || headerLower.includes('кредит') || headerLower.includes('призначення платежу'))) {
    return 'privatbank';
  }
  if (headerLower.includes('пумб') || headerLower.includes('pumb') || headerLower.includes('комісія еквайрингу')) {
    return 'pumb';
  }
  return 'generic_iban';
}

function findCol(headers: string[], candidates: string[]): number {
  for (const cand of candidates) {
    const exact = headers.findIndex((h) => h === cand);
    if (exact !== -1) return exact;
  }
  for (const cand of candidates) {
    const partial = headers.findIndex((h) => h.includes(cand));
    if (partial !== -1) return partial;
  }
  return -1;
}

export const BANK_FORMAT_LABELS: Record<BankStatementFormat, string> = {
  monobank: 'Monobank',
  privatbank: 'ПриватБанк',
  pumb: 'ПУМБ',
  generic_iban: 'IBAN CSV (універсальний)',
};

/**
 * Парсить CSV/TSV виписку з Monobank, ПриватБанк, ПУМБ або довільного IBAN-файлу.
 */
export function parseBankStatementCsv(
  rawText: string,
  defaultFeePct = 1.3
): {
  format: BankStatementFormat;
  rows: BankStatementRow[];
  skippedLines: number;
} {
  const clean = rawText.replace(/^\uFEFF/, '').trim();
  if (!clean) return { format: 'generic_iban', rows: [], skippedLines: 0 };

  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return { format: 'generic_iban', rows: [], skippedLines: 0 };

  const delimiter = detectDelimiter(lines[0]);
  const headersRaw = splitCsvLine(lines[0], delimiter);
  const headers = headersRaw.map((h) => h.toLowerCase().trim());
  const format = detectBankFormat(headers.join(' | '));

  const dateIdx = findCol(headers, ['дата операції', 'дата і час операції', 'дата', 'date', 'posting date']);
  const amountIdx = findCol(headers, [
    'зараховано',
    'сума в валюті картки',
    'сума в валюті рахунку',
    'кредит',
    'сума операції',
    'сума',
    'amount',
    'credit',
  ]);
  const feeIdx = findCol(headers, ['комісія еквайрингу', 'розмір комісії', 'комісія', 'fee', 'commission']);
  const descIdx = findCol(headers, [
    'призначення платежу',
    'деталі операції',
    'опис',
    'description',
    'purpose',
  ]);
  const cpIdx = findCol(headers, ['контрагент', 'отримувач', 'платник', 'counterparty', 'merchant']);

  if (dateIdx === -1 || amountIdx === -1) {
    return { format, rows: [], skippedLines: lines.length - 1 };
  }

  const rows: BankStatementRow[] = [];
  let skippedLines = 0;

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i], delimiter);
    const rawDate = (cols[dateIdx] ?? '').split(' ')[0];
    const dateIso = parseFlexibleDateToIso(rawDate) ?? (/^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null);
    const amountVal = parseMoney(cols[amountIdx]);
    if (!dateIso || amountVal <= 0) {
      skippedLines += 1;
      continue;
    }

    const explicitFee = feeIdx !== -1 ? Math.abs(parseMoney(cols[feeIdx])) : 0;
    const feeUah = explicitFee > 0 ? explicitFee : round2(amountVal * (defaultFeePct / (100 - defaultFeePct)));
    const grossAmountUah = round2(amountVal + feeUah);
    rows.push({
      id: `bst-${dateIso}-${i}`,
      dateIso,
      amountUah: amountVal,
      feeUah,
      grossAmountUah,
      description: descIdx !== -1 ? cols[descIdx] || 'Зарахування еквайрингу' : 'Зарахування еквайрингу',
      counterparty: cpIdx !== -1 ? cols[cpIdx] || undefined : undefined,
      detectedFormat: format,
    });
  }

  return { format, rows, skippedLines };
}

export interface ZReportStatementMatch {
  zReport: ZReportRecord;
  expectedCardGross: number;
  statementRow: BankStatementRow | null;
  status: 'matched' | 'mismatch' | 'unmatched';
  diffUah: number;
}

/**
 * Автоматично зіставляє рядки банківської виписки з WORM Z-звітами
 * за датою (±2 дні на зарахування еквайрингу) та сумою карткового термінала.
 */
export function matchStatementRowsToZReports(
  rows: BankStatementRow[],
  zReports: ZReportRecord[]
): ZReportStatementMatch[] {
  const usedRowIds = new Set<string>();

  return zReports.map((z) => {
    const expected = round2(Math.max(0, z.cardTerminalGross - z.returnsCardGross));
    if (expected <= 0) {
      return { zReport: z, expectedCardGross: 0, statementRow: null, status: 'unmatched', diffUah: 0 };
    }

    const zMs = new Date(`${z.shiftDateIso}T00:00:00Z`).getTime();
    let best: BankStatementRow | null = null;
    let bestDiff = Infinity;

    for (const r of rows) {
      if (usedRowIds.has(r.id)) continue;
      const rMs = new Date(`${r.dateIso}T00:00:00Z`).getTime();
      const dayDiff = Number.isNaN(zMs) || Number.isNaN(rMs) ? 0 : Math.abs(rMs - zMs) / 86400000;
      if (dayDiff > 3) continue;

      const reconstructed = round2(r.amountUah + r.feeUah);
      const diff = Math.abs(reconstructed - expected);
      const directDiff = Math.abs(r.amountUah - expected);
      const minDiff = Math.min(diff, directDiff);
      if (minDiff < bestDiff) {
        bestDiff = minDiff;
        best = r;
      }
    }

    if (!best) {
      return {
        zReport: z,
        expectedCardGross: expected,
        statementRow: null,
        status: 'unmatched',
        diffUah: 0,
      };
    }

    usedRowIds.add(best.id);
    const diffWithFee = round2(best.amountUah + best.feeUah - expected);
    const matched = Math.abs(diffWithFee) <= FOP3_2026_CONSTANTS.RECONCILIATION_TOLERANCE_UAH;
    return {
      zReport: z,
      expectedCardGross: expected,
      statementRow: best,
      status: matched ? 'matched' : 'mismatch',
      diffUah: diffWithFee,
    };
  });
}

/**
 * Парсить файл обміну з 1С (JSON або CSV) у фінансові операції ERP.
 */
export function parse1CImportContent(
  rawText: string,
  fileName: string
): { operations: FinanceOperation[]; skipped: number } {
  const clean = rawText.replace(/^\uFEFF/, '').trim();
  if (!clean) return { operations: [], skipped: 0 };

  if (fileName.toLowerCase().endsWith('.json') || clean.startsWith('[') || clean.startsWith('{')) {
    try {
      const parsed = JSON.parse(clean);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.operations)
          ? parsed.operations
          : [];
      const operations: FinanceOperation[] = [];
      let skipped = 0;
      list.forEach((row: Record<string, unknown>, idx: number) => {
        const amount = Number(row.amount ?? row.sum ?? 0);
        if (!Number.isFinite(amount) || amount <= 0) {
          skipped += 1;
          return;
        }
        const isoDate =
          typeof row.isoDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.isoDate)
            ? row.isoDate
            : typeof row.date === 'string'
              ? parseFlexibleDateToIso(row.date) ?? '2026-12-22'
              : '2026-12-22';
        const methodRaw = String(row.method ?? 'Рахунок');
        const method: FinanceOperation['method'] =
          methodRaw === 'Готівка' || methodRaw === 'Картка' || methodRaw === 'Комбінована'
            ? methodRaw
            : 'Рахунок';
        operations.push({
          id: `1c-imp-${Date.now()}-${idx}`,
          source: 'erp',
          date: formatShortUkFromIso(isoDate),
          isoDate,
          document: String(row.document ?? row.docNumber ?? `1С-ІМП-${idx + 1}`),
          counterparty: String(row.counterparty ?? row.partner ?? 'Контрагент 1С'),
          type: String(row.type ?? '').toLowerCase().includes('витр') ? 'Витрата' : 'Дохід',
          method,
          amount: round2(amount),
          exported1C: true,
        });
      });
      return { operations, skipped };
    } catch {
      return { operations: [], skipped: 1 };
    }
  }

  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return { operations: [], skipped: 0 };

  const delimiter = detectDelimiter(lines[0]);
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.toLowerCase());
  const dateIdx = findCol(headers, ['дата', 'date']);
  const docIdx = findCol(headers, ['документ', 'номер', 'doc']);
  const cpIdx = findCol(headers, ['контрагент', 'постачальник', 'counterparty']);
  const typeIdx = findCol(headers, ['тип', 'type']);
  const methodIdx = findCol(headers, ['оплата', 'метод', 'method']);
  const sumIdx = findCol(headers, ['сума', 'amount', 'sum']);

  if (sumIdx === -1) return { operations: [], skipped: lines.length - 1 };

  const operations: FinanceOperation[] = [];
  let skipped = 0;

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i], delimiter);
    const amount = parseMoney(cols[sumIdx]);
    if (amount <= 0) {
      skipped += 1;
      continue;
    }
    const rawDate = dateIdx !== -1 ? (cols[dateIdx] ?? '').split(' ')[0] : '';
    const isoDate = parseFlexibleDateToIso(rawDate) ?? '2026-12-22';
    const typeRaw = typeIdx !== -1 ? (cols[typeIdx] ?? '').toLowerCase() : 'дохід';
    const methodRaw = methodIdx !== -1 ? (cols[methodIdx] ?? '') : 'Рахунок';
    const method: FinanceOperation['method'] =
      methodRaw.includes('Готів')
        ? 'Готівка'
        : methodRaw.includes('Карт')
          ? 'Картка'
          : methodRaw.includes('Комб')
            ? 'Комбінована'
            : 'Рахунок';

    operations.push({
      id: `1c-csv-${Date.now()}-${i}`,
      source: 'erp',
      date: formatShortUkFromIso(isoDate),
      isoDate,
      document: docIdx !== -1 && cols[docIdx] ? cols[docIdx] : `1С-${i}`,
      counterparty: cpIdx !== -1 && cols[cpIdx] ? cols[cpIdx] : 'Імпорт 1С',
      type: typeRaw.includes('витр') || typeRaw.includes('expense') ? 'Витрата' : 'Дохід',
      method,
      amount: round2(amount),
      exported1C: true,
    });
  }

  return { operations, skipped };
}
