import type {
  PosCartItem,
  PosPaymentMethod,
  Product,
  RetailOutlet,
  VchasnoCashOpResult,
  VchasnoDeviceInfo,
  VchasnoDeviceListResult,
  VchasnoDmMode,
  VchasnoErrorKind,
  VchasnoFiscalReceiptResult,
  VchasnoOutletConfig,
  VchasnoPrintDocsConfig,
  VchasnoShiftStatus,
  VchasnoTerminalPayResult,
  VchasnoXReportResult,
  VchasnoZReportResult,
} from '../types/crm.ts';
import { RETAIL_OUTLETS } from './businessLogic.ts';
import { round2 } from './fop3Accounting.ts';

export const VCHASNO_DM_CONFIG_STORAGE_KEY = 'pinta_vchasno_dm_config_v1';
const EMULATOR_SHIFT_STORAGE_KEY = 'pinta_vchasno_emulator_state_v1';

export type VchasnoConfigMap = Record<RetailOutlet, VchasnoOutletConfig>;

interface EmulatorShiftState {
  shiftOpen: boolean;
  shiftNumber: number;
  docSeq: number;
  cashIn: number;
  cashOut: number;
  cashSales: number;
  cardSales: number;
  cashReturns: number;
  cardReturns: number;
  salesCount: number;
  returnsCount: number;
  lastFiscalAtIso?: string;
}

const memoryEmulatorState = new Map<RetailOutlet, EmulatorShiftState>();

export function createDefaultPrintDocsConfig(): VchasnoPrintDocsConfig {
  return {
    receipts: true,
    terminalSlips: true,
    reports: true,
    cashOps: true,
  };
}

export function createDefaultVchasnoOutletConfig(outlet: RetailOutlet): VchasnoOutletConfig {
  const shortKey =
    outlet === 'Точка «Центр»' ? 'Center' : outlet === 'Точка «Таїрова»' ? 'Tairova' : 'Privoz';
  return {
    outlet,
    enabled: false,
    mode: 'emulator',
    baseUrl: 'http://localhost:3939',
    prroDeviceName: `PRRO_${shortKey}`,
    terminalDeviceName: 'Terminal',
    useTerminal: true,
    merchantId: '',
    terminalTimeoutSec: 90,
    defaultTaxGroup: 1,
    exciseTaxGroup: 2,
    emulatorScenario: 'approve',
    autoPrintEnabled: true,
    printerDeviceName: '',
    printDocs: createDefaultPrintDocsConfig(),
  };
}

export function createDefaultVchasnoConfigMap(): VchasnoConfigMap {
  return {
    'Точка «Центр»': createDefaultVchasnoOutletConfig('Точка «Центр»'),
    'Точка «Таїрова»': createDefaultVchasnoOutletConfig('Точка «Таїрова»'),
    'Точка «Привоз»': createDefaultVchasnoOutletConfig('Точка «Привоз»'),
  };
}

export function normalizeVchasnoBaseUrl(raw: string): {
  ok: boolean;
  url: string;
  error?: string;
} {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { ok: false, url: '', error: 'Вкажіть URL сервісу Device Manager (наприклад, http://localhost:3939).' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, url: '', error: 'Дозволено лише протоколи http:// або https://.' };
    }
    if (!parsed.hostname) {
      return { ok: false, url: '', error: 'Некоректна адреса хоста Device Manager.' };
    }
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    return { ok: true, url: `${parsed.origin}${cleanPath}` };
  } catch {
    return { ok: false, url: '', error: 'Невірний формат URL. Приклад: http://localhost:3939' };
  }
}

export function loadVchasnoConfigMap(): VchasnoConfigMap {
  const defaults = createDefaultVchasnoConfigMap();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(VCHASNO_DM_CONFIG_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<RetailOutlet, Partial<VchasnoOutletConfig>>>;
    for (const ro of RETAIL_OUTLETS) {
      const saved = parsed?.[ro];
      if (!saved || typeof saved !== 'object') continue;
      const savedPrintDocs =
        saved.printDocs && typeof saved.printDocs === 'object' ? saved.printDocs : {};
      defaults[ro] = {
        ...defaults[ro],
        ...saved,
        outlet: ro,
        autoPrintEnabled:
          typeof saved.autoPrintEnabled === 'boolean'
            ? saved.autoPrintEnabled
            : defaults[ro].autoPrintEnabled,
        printerDeviceName:
          typeof saved.printerDeviceName === 'string'
            ? saved.printerDeviceName
            : defaults[ro].printerDeviceName,
        printDocs: {
          ...createDefaultPrintDocsConfig(),
          ...savedPrintDocs,
        },
        terminalTimeoutSec:
          typeof saved.terminalTimeoutSec === 'number' &&
          Number.isFinite(saved.terminalTimeoutSec) &&
          saved.terminalTimeoutSec >= 10 &&
          saved.terminalTimeoutSec <= 300
            ? Math.round(saved.terminalTimeoutSec)
            : defaults[ro].terminalTimeoutSec,
      };
    }
  } catch {
    // Ignore corrupted storage
  }
  return defaults;
}

export function saveVchasnoConfigMap(map: VchasnoConfigMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VCHASNO_DM_CONFIG_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function generateDmTag(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `dm-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

export function toKopecks(amountUah: number): number {
  if (!Number.isFinite(amountUah)) return 0;
  return Math.max(0, Math.round(amountUah * 100));
}

export function isExciseCartItem(item: PosCartItem, products: Product[]): boolean {
  const product = products.find((p) => p.id === item.productId);
  if (!product) return false;
  return (
    product.category === 'Пиво розливне' ||
    product.category === 'Пиво пляшкове' ||
    /пиво|сидр|алк/i.test(product.name)
  );
}

export function buildDmRows(
  items: PosCartItem[],
  products: Product[],
  cfg: Pick<VchasnoOutletConfig, 'defaultTaxGroup' | 'exciseTaxGroup'>
): Array<{
  code: string;
  name: string;
  cnt: number;
  price: number;
  taxgrp: number;
}> {
  return items.map((it) => ({
    code: String(it.productId).slice(0, 64),
    name: String(it.name).slice(0, 200),
    cnt: round2(Math.max(0.001, it.qty)),
    price: round2(Math.max(0, it.price)),
    taxgrp: isExciseCartItem(it, products) ? cfg.exciseTaxGroup : cfg.defaultTaxGroup,
  }));
}

export function buildDmPays(params: {
  paymentMethod: PosPaymentMethod;
  totalAmount: number;
  splitCashAmount?: number;
  splitCardAmount?: number;
  terminalPay?: VchasnoTerminalPayResult | null;
}): Array<Record<string, unknown>> {
  const absTotal = round2(Math.abs(params.totalAmount));
  const tp = params.terminalPay;
  const cardFields: Record<string, unknown> = tp
    ? {
        ...(tp.paySystem ? { paysys: tp.paySystem } : {}),
        ...(tp.rrn ? { rrn: tp.rrn } : {}),
        ...(tp.authCode ? { auth_code: tp.authCode } : {}),
        ...(tp.cardMask ? { cardmask: tp.cardMask } : {}),
        ...(tp.terminalId ? { term_id: tp.terminalId } : {}),
        ...(tp.bankId ? { bank_id: tp.bankId } : {}),
        ...(tp.bankName ? { bank_name: tp.bankName } : {}),
      }
    : {};

  if (params.paymentMethod === 'Готівка') {
    return [{ type: 0, sum: absTotal }];
  }
  if (params.paymentMethod === 'Картка') {
    return [{ type: 2, sum: absTotal, ...cardFields }];
  }
  const cashSum = round2(Math.max(0, params.splitCashAmount ?? 0));
  const cardSum = round2(
    Math.max(0, params.splitCardAmount ?? Math.max(0, absTotal - cashSum))
  );
  const pays: Array<Record<string, unknown>> = [];
  if (cashSum > 0) pays.push({ type: 0, sum: cashSum });
  if (cardSum > 0) pays.push({ type: 2, sum: cardSum, ...cardFields });
  return pays.length > 0 ? pays : [{ type: 0, sum: absTotal }];
}

// ---------------------------------------------------------------------------
// Pure Device Manager JSON payload builders (POST {baseUrl}/dm/execute)
// ---------------------------------------------------------------------------
export function buildDmStatusPayload(cfg: VchasnoOutletConfig, tag = generateDmTag()) {
  return {
    ver: 6,
    source: 'DM_API',
    device: cfg.prroDeviceName,
    type: 1,
    tag,
    fiscal: {
      task: 18,
    },
  };
}

export function buildDmOpenShiftPayload(
  cfg: VchasnoOutletConfig,
  cashierName: string,
  tag = generateDmTag()
) {
  return {
    ver: 6,
    source: 'DM_API',
    device: cfg.prroDeviceName,
    type: 1,
    tag,
    fiscal: {
      task: 0,
      cashier: cashierName || 'Касир',
    },
  };
}

export function buildDmSaleReceiptPayload(params: {
  cfg: VchasnoOutletConfig;
  cashierName: string;
  items: PosCartItem[];
  products: Product[];
  totalAmount: number;
  paymentMethod: PosPaymentMethod;
  splitCashAmount?: number;
  splitCardAmount?: number;
  terminalPay?: VchasnoTerminalPayResult | null;
  tag?: string;
}) {
  const tag = params.tag ?? generateDmTag();
  const absTotal = round2(Math.abs(params.totalAmount));
  return {
    ver: 6,
    source: 'DM_API',
    device: params.cfg.prroDeviceName,
    type: 1,
    tag,
    fiscal: {
      task: 1,
      cashier: params.cashierName || 'Касир',
      receipt: {
        sum: absTotal,
        rows: buildDmRows(params.items, params.products, params.cfg),
        pays: buildDmPays({
          paymentMethod: params.paymentMethod,
          totalAmount: absTotal,
          splitCashAmount: params.splitCashAmount,
          splitCardAmount: params.splitCardAmount,
          terminalPay: params.terminalPay,
        }),
      },
    },
  };
}

export function buildDmReturnReceiptPayload(params: {
  cfg: VchasnoOutletConfig;
  cashierName: string;
  items: PosCartItem[];
  products: Product[];
  totalAmount: number;
  refundMethod: PosPaymentMethod;
  splitCashAmount?: number;
  splitCardAmount?: number;
  originalFiscalNumber?: string;
  terminalPay?: VchasnoTerminalPayResult | null;
  tag?: string;
}) {
  const tag = params.tag ?? generateDmTag();
  const absTotal = round2(Math.abs(params.totalAmount));
  return {
    ver: 6,
    source: 'DM_API',
    device: params.cfg.prroDeviceName,
    type: 1,
    tag,
    fiscal: {
      task: 2,
      cashier: params.cashierName || 'Касир',
      receipt: {
        sum: absTotal,
        ...(params.originalFiscalNumber ? { ret_id: params.originalFiscalNumber } : {}),
        rows: buildDmRows(params.items, params.products, params.cfg),
        pays: buildDmPays({
          paymentMethod: params.refundMethod,
          totalAmount: absTotal,
          splitCashAmount: params.splitCashAmount,
          splitCardAmount: params.splitCardAmount,
          terminalPay: params.terminalPay,
        }),
      },
    },
  };
}

export function buildDmCashOpPayload(params: {
  cfg: VchasnoOutletConfig;
  cashierName: string;
  operationType: 'cash_in' | 'cash_out';
  amountUah: number;
  comment?: string;
  tag?: string;
}) {
  const tag = params.tag ?? generateDmTag();
  return {
    ver: 6,
    source: 'DM_API',
    device: params.cfg.prroDeviceName,
    type: 1,
    tag,
    fiscal: {
      task: params.operationType === 'cash_in' ? 3 : 4,
      cashier: params.cashierName || 'Касир',
      receipt: {
        sum: round2(Math.abs(params.amountUah)),
        ...(params.comment ? { comment_up: String(params.comment).slice(0, 120) } : {}),
      },
    },
  };
}

export function buildDmXReportPayload(cfg: VchasnoOutletConfig, tag = generateDmTag()) {
  return {
    ver: 6,
    source: 'DM_API',
    device: cfg.prroDeviceName,
    type: 1,
    tag,
    fiscal: {
      task: 10,
    },
  };
}

export function buildDmZReportPayload(
  cfg: VchasnoOutletConfig,
  cashierName: string,
  tag = generateDmTag()
) {
  return {
    ver: 6,
    source: 'DM_API',
    device: cfg.prroDeviceName,
    type: 1,
    tag,
    fiscal: {
      task: 11,
      cashier: cashierName || 'Касир',
    },
  };
}

export function buildDmTerminalPayPayload(params: {
  cfg: VchasnoOutletConfig;
  amountUah: number;
  tag?: string;
}) {
  const tag = params.tag ?? generateDmTag();
  return {
    ver: 6,
    source: 'DM_API',
    device: params.cfg.terminalDeviceName,
    type: 3,
    tag,
    pay: {
      task: 6,
      ...(params.cfg.merchantId.trim() ? { merch: params.cfg.merchantId.trim() } : {}),
      sum: toKopecks(params.amountUah),
    },
  };
}

export function buildDmTerminalRefundPayload(params: {
  cfg: VchasnoOutletConfig;
  amountUah: number;
  rrn?: string;
  isSameDayCancel?: boolean;
  tag?: string;
}) {
  const tag = params.tag ?? generateDmTag();
  return {
    ver: 6,
    source: 'DM_API',
    device: params.cfg.terminalDeviceName,
    type: 3,
    tag,
    pay: {
      task: params.isSameDayCancel ? 7 : 8,
      ...(params.cfg.merchantId.trim() ? { merch: params.cfg.merchantId.trim() } : {}),
      sum: toKopecks(params.amountUah),
      ...(params.rrn ? { rrn: params.rrn } : {}),
    },
  };
}

// ---------------------------------------------------------------------------
// Error classifier (handles Mixed Content / CORS / PNA / timeout / DM codes)
// ---------------------------------------------------------------------------
export function classifyDmFetchError(
  err: unknown,
  baseUrl: string,
  pageProtocol = typeof window !== 'undefined' ? window.location.protocol : 'http:'
): { kind: VchasnoErrorKind; message: string } {
  const rawName = err instanceof Error ? err.name : '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');

  if (rawName === 'AbortError' || /abort/i.test(rawMsg)) {
    if (/timeout/i.test(rawMsg)) {
      return {
        kind: 'timeout',
        message: 'Перевищено час очікування відповіді від Device Manager / термінала.',
      };
    }
    return {
      kind: 'aborted',
      message: 'Операцію скасовано касиром.',
    };
  }

  const targetIsHttp = /^http:\/\//i.test(baseUrl);
  const isHttpsPage = pageProtocol === 'https:';
  const isLocalhostTarget = /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(baseUrl);

  if (isHttpsPage && targetIsHttp && !isLocalhostTarget) {
    return {
      kind: 'cors_or_mixed_content',
      message:
        'Браузер заблокував HTTP-запит з HTTPS-сторінки (Mixed Content). Увімкніть HTTPS у Device Manager або вкажіть http://localhost:3939 на касовому ПК.',
    };
  }

  if (err instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(rawMsg)) {
    if (isHttpsPage && targetIsHttp) {
      return {
        kind: 'cors_or_mixed_content',
        message:
          'Не вдалося підключитися до http://localhost:3939: перевірте, що Device Manager запущено, і дозвольте доступ до локальної мережі / CORS у браузері.',
      };
    }
    return {
      kind: 'network_unreachable',
      message: `Device Manager недоступний за адресою ${baseUrl}. Переконайтеся, що застосунок Вчасно.Каса запущено.`,
    };
  }

  return {
    kind: 'network_unreachable',
    message: rawMsg || 'Невідома помилка з’єднання з Device Manager.',
  };
}

// ---------------------------------------------------------------------------
// Emulator state helpers (full lifecycle simulation without hardware)
// ---------------------------------------------------------------------------
function getDefaultEmulatorState(): EmulatorShiftState {
  return {
    shiftOpen: true,
    shiftNumber: 14,
    docSeq: 100,
    cashIn: 2000,
    cashOut: 0,
    cashSales: 0,
    cardSales: 0,
    cashReturns: 0,
    cardReturns: 0,
    salesCount: 0,
    returnsCount: 0,
  };
}

function readEmulatorState(outlet: RetailOutlet): EmulatorShiftState {
  if (typeof window === 'undefined') {
    const existing = memoryEmulatorState.get(outlet);
    if (existing) return existing;
    const init = getDefaultEmulatorState();
    memoryEmulatorState.set(outlet, init);
    return init;
  }
  try {
    const raw = window.localStorage.getItem(EMULATOR_SHIFT_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<Record<RetailOutlet, EmulatorShiftState>>) : {};
    return parsed?.[outlet] ?? getDefaultEmulatorState();
  } catch {
    return getDefaultEmulatorState();
  }
}

function writeEmulatorState(outlet: RetailOutlet, next: EmulatorShiftState): void {
  if (typeof window === 'undefined') {
    memoryEmulatorState.set(outlet, next);
    return;
  }
  try {
    const raw = window.localStorage.getItem(EMULATOR_SHIFT_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<Record<RetailOutlet, EmulatorShiftState>>) : {};
    parsed[outlet] = next;
    window.localStorage.setItem(EMULATOR_SHIFT_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetEmulatorStateForTest(outlet?: RetailOutlet): void {
  if (outlet) {
    memoryEmulatorState.delete(outlet);
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(EMULATOR_SHIFT_STORAGE_KEY);
        const parsed = raw ? (JSON.parse(raw) as Record<string, EmulatorShiftState>) : {};
        delete parsed[outlet];
        window.localStorage.setItem(EMULATOR_SHIFT_STORAGE_KEY, JSON.stringify(parsed));
      } catch {
        // Ignore
      }
    }
    return;
  }
  memoryEmulatorState.clear();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(EMULATOR_SHIFT_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
}

function makeFakeDigits(len: number): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String(Math.floor(Math.random() * 10));
  }
  return out;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const abortErr = new Error('aborted');
      abortErr.name = 'AbortError';
      reject(abortErr);
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

// ---------------------------------------------------------------------------
// Low-level HTTP transport to local Device Manager
// ---------------------------------------------------------------------------
type RawDmResponse = Record<string, unknown>;

export type VchasnoPrintDocKind = keyof VchasnoPrintDocsConfig;

export function resolveDmExecuteUrl(
  baseUrl: string,
  cfg: Pick<VchasnoOutletConfig, 'autoPrintEnabled' | 'printerDeviceName' | 'printDocs'>,
  printKind?: VchasnoPrintDocKind
): { url: string; willPrint: boolean } {
  const cleanBase = String(baseUrl || '').trim().replace(/\/+$/, '');
  const shouldPrint =
    Boolean(printKind) &&
    Boolean(cfg.autoPrintEnabled) &&
    Boolean(cfg.printDocs?.[printKind as VchasnoPrintDocKind]);
  if (!shouldPrint) {
    return { url: `${cleanBase}/dm/execute`, willPrint: false };
  }
  const printerName = String(cfg.printerDeviceName || '').trim();
  const query = printerName ? `?dev_id=${encodeURIComponent(printerName)}` : '';
  return { url: `${cleanBase}/dm/execute-prn${query}`, willPrint: true };
}

export function extractDmPrintStatus(
  data: Record<string, unknown>,
  attemptedPrint: boolean
): { printed?: boolean; printWarning?: string } {
  if (!attemptedPrint) return {};
  const info = asRecord(data.info) ?? asRecord(data.fiscal) ?? asRecord(data.pay) ?? data;
  const rawFlag = info.isprint ?? data.isprint;
  if (rawFlag === 0 || rawFlag === false || rawFlag === '0') {
    return {
      printed: false,
      printWarning:
        'Документ виконано, але принтер не відповів (isprint: 0). Перевірте SoftPrinter або налаштування принтера в Device Manager.',
    };
  }
  if (rawFlag === 1 || rawFlag === true || rawFlag === '1') {
    return { printed: true };
  }
  return { printed: true };
}

export function formatDmDeviceError(resCode: number, rawErr: string): string {
  if (resCode === 1105) {
    return 'Пристрій зайнятий попередньою операцією друку або фіскалізації (код 1105). Зачекайте кілька секунд і повторіть дію.';
  }
  return rawErr;
}

function normalizeDmDeviceType(rawType: string, rawName: string): VchasnoDeviceInfo['type'] {
  const t = `${rawType} ${rawName}`.toLowerCase();
  if (t.includes('print') || t.includes('softprinter') || t.includes('screen') || t.includes('принтер')) {
    return 'printer';
  }
  if (t.includes('term') || t.includes('pos') || t.includes('bank') || t.includes('pay') || t.includes('термінал')) {
    return 'terminal';
  }
  if (t.includes('prro') || t.includes('kasa') || t.includes('fiscal') || t.includes('прро') || t.includes('каса')) {
    return 'prro';
  }
  return 'other';
}

export function parseDmDevicesResponse(raw: unknown): VchasnoDeviceInfo[] {
  const root = asRecord(raw);
  const candidates = Array.isArray(raw)
    ? raw
    : Array.isArray(root?.devices)
      ? root.devices
      : Array.isArray(root?.list)
        ? root.list
        : Array.isArray(root?.items)
          ? root.items
          : [];
  const out: VchasnoDeviceInfo[] = [];
  for (const item of candidates) {
    const rec = asRecord(item);
    if (!rec) continue;
    const name = readStr(rec, 'dev_name', 'name', 'title', 'dev_id', 'id');
    if (!name) continue;
    const id = readStr(rec, 'dev_id', 'id', 'dev_name', 'name') ?? name;
    const rawType = readStr(rec, 'type', 'dev_type', 'kind') ?? '';
    const activeRaw = rec.active;
    const active = activeRaw === undefined ? true : activeRaw !== 0 && activeRaw !== false && activeRaw !== '0';
    out.push({
      id,
      name,
      type: normalizeDmDeviceType(rawType, name),
      active,
      rawType: rawType || undefined,
    });
  }
  return out;
}

export async function dmFetchDevices(
  cfg: VchasnoOutletConfig,
  options?: CallOptions
): Promise<VchasnoDeviceListResult> {
  if (cfg.mode === 'emulator') {
    await sleep(options?.emulatorDelayMs ?? 200, options?.signal);
    return {
      ok: true,
      devices: [
        { id: 'emu-prro', name: cfg.prroDeviceName || 'PRRO_Center', type: 'prro', active: true, rawType: 'prro' },
        { id: 'emu-term', name: cfg.terminalDeviceName || 'Terminal', type: 'terminal', active: true, rawType: 'terminal' },
        {
          id: 'emu-printer',
          name: cfg.printerDeviceName || 'Printer',
          type: 'printer',
          active: true,
          rawType: 'printer',
        },
      ],
    };
  }

  const checkedUrl = normalizeVchasnoBaseUrl(cfg.baseUrl);
  if (!checkedUrl.ok) {
    return { ok: false, devices: [], errorKind: 'invalid_url', errorMessage: checkedUrl.error ?? 'Невірний URL.' };
  }

  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  options?.signal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 10_000);

  try {
    const res = await fetch(`${checkedUrl.url}/dm/api/v3/devices`, {
      method: 'GET',
      signal: controller.signal,
    });
    const text = await res.text();
    let data: unknown = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      return {
        ok: false,
        devices: [],
        errorKind: 'fiscal_error',
        errorMessage: `Device Manager повернув некоректний список пристроїв (HTTP ${res.status}).`,
      };
    }
    if (!res.ok) {
      const rec = asRecord(data);
      return {
        ok: false,
        devices: [],
        errorKind: 'fiscal_error',
        errorMessage: readStr(rec, 'error', 'errortxt') ?? `Не вдалося отримати список пристроїв (HTTP ${res.status}).`,
      };
    }
    return {
      ok: true,
      devices: parseDmDevicesResponse(data),
    };
  } catch (err) {
    if (timedOut) {
      return {
        ok: false,
        devices: [],
        errorKind: 'timeout',
        errorMessage: 'Перевищено час очікування відповіді від /dm/api/v3/devices.',
      };
    }
    const classified = classifyDmFetchError(err, checkedUrl.url);
    return { ok: false, devices: [], errorKind: classified.kind, errorMessage: classified.message };
  } finally {
    clearTimeout(timer);
    options?.signal?.removeEventListener('abort', onExternalAbort);
  }
}

async function executeDmRequest(params: {
  cfg: VchasnoOutletConfig;
  payload: Record<string, unknown>;
  timeoutMs: number;
  printKind?: VchasnoPrintDocKind;
  signal?: AbortSignal;
}): Promise<
  | { ok: true; data: RawDmResponse; willPrint: boolean }
  | { ok: false; kind: VchasnoErrorKind; message: string }
> {
  const checkedUrl = normalizeVchasnoBaseUrl(params.cfg.baseUrl);
  if (!checkedUrl.ok) {
    return { ok: false, kind: 'invalid_url', message: checkedUrl.error ?? 'Невірний URL.' };
  }

  const endpoint = resolveDmExecuteUrl(checkedUrl.url, params.cfg, params.printKind);

  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  params.signal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, params.timeoutMs);

  try {
    const res = await fetch(endpoint.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params.payload),
      signal: controller.signal,
    });
    const text = await res.text();
    let data: RawDmResponse = {};
    try {
      data = text ? (JSON.parse(text) as RawDmResponse) : {};
    } catch {
      return {
        ok: false,
        kind: 'fiscal_error',
        message: `Device Manager повернув некоректну відповідь (HTTP ${res.status}).`,
      };
    }
    if (!res.ok) {
      const errTxt = typeof data.errortxt === 'string' && data.errortxt ? data.errortxt : `HTTP ${res.status}`;
      return { ok: false, kind: 'fiscal_error', message: errTxt };
    }
    return { ok: true, data, willPrint: endpoint.willPrint };
  } catch (err) {
    if (timedOut) {
      return {
        ok: false,
        kind: 'timeout',
        message: `Перевищено час очікування (${Math.round(params.timeoutMs / 1000)} с) від Device Manager.`,
      };
    }
    const classified = classifyDmFetchError(err, checkedUrl.url);
    return { ok: false, kind: classified.kind, message: classified.message };
  } finally {
    clearTimeout(timer);
    params.signal?.removeEventListener('abort', onExternalAbort);
  }
}

function readNum(obj: Record<string, unknown> | undefined, ...keys: string[]): number | undefined {
  if (!obj) return undefined;
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v);
  }
  return undefined;
}

function readStr(obj: Record<string, unknown> | undefined, ...keys: string[]): string | undefined {
  if (!obj) return undefined;
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return undefined;
}

function asRecord(v: unknown): Record<string, unknown> | undefined {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
}

function sanitizeSafeQrUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    // Reject non-URL strings
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// High-level operations (live DM or built-in emulator)
// ---------------------------------------------------------------------------
export interface CallOptions {
  signal?: AbortSignal;
  emulatorDelayMs?: number;
}

export async function dmCheckShiftStatus(
  cfg: VchasnoOutletConfig,
  options?: CallOptions
): Promise<VchasnoShiftStatus> {
  const checkedAtIso = new Date().toISOString();
  if (cfg.mode === 'emulator') {
    await sleep(options?.emulatorDelayMs ?? 250, options?.signal);
    const st = readEmulatorState(cfg.outlet);
    return {
      ok: true,
      resCode: 0,
      shiftOpen: st.shiftOpen,
      shiftNumber: String(st.shiftNumber),
      lastDocNumber: String(st.docSeq),
      lastFiscalAtIso: st.lastFiscalAtIso,
      checkedAtIso,
      mode: 'emulator',
      rawSummary: st.shiftOpen ? 'Зміна відкрита (емуляція)' : 'Зміна закрита (емуляція)',
    };
  }

  const res = await executeDmRequest({
    cfg,
    payload: buildDmStatusPayload(cfg),
    timeoutMs: 12_000,
    signal: options?.signal,
  });
  if (!res.ok) {
    return {
      ok: false,
      errorKind: res.kind,
      errorMessage: res.message,
      resCode: -1,
      shiftOpen: false,
      checkedAtIso,
      mode: 'live',
    };
  }
  const resCode = readNum(res.data, 'res') ?? 0;
  if (resCode !== 0) {
    return {
      ok: false,
      errorKind: 'fiscal_error',
      errorMessage: readStr(res.data, 'errortxt') ?? `Код помилки ПРРО: ${resCode}`,
      resCode,
      shiftOpen: false,
      checkedAtIso,
      mode: 'live',
    };
  }
  const info = asRecord(res.data.info) ?? asRecord(res.data.fiscal) ?? res.data;
  const shiftOpen =
    info.shift_open === true ||
    info.shift_open === 1 ||
    info.is_open === true ||
    readNum(info, 'shift_state', 'status') === 1;
  return {
    ok: true,
    resCode: 0,
    shiftOpen,
    shiftNumber: readStr(info, 'shift_num', 'shift_id', 'shift'),
    lastDocNumber: readStr(info, 'last_doc', 'doc_num', 'docno'),
    lastFiscalAtIso: readStr(info, 'last_dt', 'dt'),
    checkedAtIso,
    mode: 'live',
    rawSummary: shiftOpen ? 'Зміна відкрита' : 'Зміна закрита',
  };
}

export async function dmOpenShift(
  cfg: VchasnoOutletConfig,
  cashierName: string,
  options?: CallOptions
): Promise<VchasnoShiftStatus> {
  const checkedAtIso = new Date().toISOString();
  if (cfg.mode === 'emulator') {
    await sleep(options?.emulatorDelayMs ?? 300, options?.signal);
    const st = readEmulatorState(cfg.outlet);
    const next: EmulatorShiftState = st.shiftOpen
      ? st
      : {
          ...getDefaultEmulatorState(),
          shiftOpen: true,
          shiftNumber: st.shiftNumber + 1,
          docSeq: st.docSeq + 1,
          cashIn: 0,
          lastFiscalAtIso: checkedAtIso,
        };
    writeEmulatorState(cfg.outlet, next);
    return {
      ok: true,
      resCode: 0,
      shiftOpen: true,
      shiftNumber: String(next.shiftNumber),
      lastDocNumber: String(next.docSeq),
      lastFiscalAtIso: checkedAtIso,
      checkedAtIso,
      mode: 'emulator',
      rawSummary: `Зміну №${next.shiftNumber} відкрито (емуляція)`,
    };
  }

  const res = await executeDmRequest({
    cfg,
    payload: buildDmOpenShiftPayload(cfg, cashierName),
    timeoutMs: 20_000,
    signal: options?.signal,
  });
  if (!res.ok) {
    return {
      ok: false,
      errorKind: res.kind,
      errorMessage: res.message,
      resCode: -1,
      shiftOpen: false,
      checkedAtIso,
      mode: 'live',
    };
  }
  const resCode = readNum(res.data, 'res') ?? 0;
  if (resCode !== 0) {
    return {
      ok: false,
      errorKind: 'fiscal_error',
      errorMessage: readStr(res.data, 'errortxt') ?? `Не вдалося відкрити зміну (код ${resCode}).`,
      resCode,
      shiftOpen: false,
      checkedAtIso,
      mode: 'live',
    };
  }
  const info = asRecord(res.data.info) ?? res.data;
  return {
    ok: true,
    resCode: 0,
    shiftOpen: true,
    shiftNumber: readStr(info, 'shift_num', 'shift_id', 'docno'),
    checkedAtIso,
    mode: 'live',
    rawSummary: 'Зміну відкрито',
  };
}

export async function dmPayOnTerminal(
  cfg: VchasnoOutletConfig,
  amountUah: number,
  tag = generateDmTag(),
  options?: CallOptions
): Promise<VchasnoTerminalPayResult> {
  const absAmount = round2(Math.abs(amountUah));
  if (cfg.mode === 'emulator') {
    try {
      await sleep(options?.emulatorDelayMs ?? 650, options?.signal);
    } catch {
      return {
        ok: false,
        errorKind: 'aborted',
        errorMessage: 'Очікування оплати на терміналі скасовано.',
        resCode: -2,
        amountUah: absAmount,
        tag,
        mode: 'emulator',
      };
    }
    if (cfg.emulatorScenario === 'decline') {
      return {
        ok: false,
        errorKind: 'terminal_declined',
        errorMessage: 'Банк відхилив транзакцію (недостатньо коштів · емуляція).',
        resCode: 51,
        amountUah: absAmount,
        tag,
        mode: 'emulator',
      };
    }
    if (cfg.emulatorScenario === 'timeout') {
      return {
        ok: false,
        errorKind: 'timeout',
        errorMessage: 'Таймаут відповіді від POS-терміналу (емуляція).',
        resCode: -3,
        amountUah: absAmount,
        tag,
        mode: 'emulator',
      };
    }
    return {
      ok: true,
      resCode: 0,
      rrn: makeFakeDigits(12),
      authCode: `EMU${makeFakeDigits(3)}`,
      cardMask: `411122******${makeFakeDigits(4)}`,
      paySystem: Math.random() > 0.5 ? 'VISA' : 'Mastercard',
      terminalId: 'EMU-T001',
      bankId: cfg.merchantId || 'EMU-MERCH-01',
      bankName: 'Тестовий Банк (емуляція)',
      amountUah: absAmount,
      tag,
      mode: 'emulator',
      printed: Boolean(cfg.autoPrintEnabled && cfg.printDocs?.terminalSlips),
    };
  }

  const res = await executeDmRequest({
    cfg,
    payload: buildDmTerminalPayPayload({ cfg, amountUah: absAmount, tag }),
    timeoutMs: Math.max(15, cfg.terminalTimeoutSec) * 1000,
    printKind: 'terminalSlips',
    signal: options?.signal,
  });
  if (!res.ok) {
    return {
      ok: false,
      errorKind: res.kind,
      errorMessage: res.message,
      resCode: -1,
      amountUah: absAmount,
      tag,
      mode: 'live',
    };
  }
  const resCode = readNum(res.data, 'res') ?? 0;
  const info = asRecord(res.data.pay) ?? asRecord(res.data.info) ?? res.data;
  if (resCode !== 0) {
    const rawErr =
      readStr(res.data, 'errortxt') ??
      readStr(info, 'errortxt', 'message') ??
      `Відмова POS-терміналу (код ${resCode}).`;
    const isMerchErr = /merch|мерчант/i.test(rawErr);
    return {
      ok: false,
      errorKind: 'terminal_declined',
      errorMessage: formatDmDeviceError(
        resCode,
        isMerchErr
          ? `${rawErr} (Для «Тестового Банку» у налаштуваннях ПРРО вкажіть merch: 7777778 або ACDCSSI10000000.)`
          : rawErr
      ),
      resCode,
      amountUah: absAmount,
      tag,
      mode: 'live',
    };
  }
  return {
    ok: true,
    resCode: 0,
    rrn: readStr(info, 'rrn', 'RRN'),
    authCode: readStr(info, 'auth_code', 'authcode', 'code_auth'),
    cardMask: readStr(info, 'cardmask', 'pan', 'card_mask'),
    paySystem: readStr(info, 'paysys', 'pay_sys', 'payment_system'),
    terminalId: readStr(info, 'term_id', 'terminal_id', 'tid'),
    bankId: readStr(info, 'bank_id', 'merch', 'merchant_id'),
    bankName: readStr(info, 'bank_name', 'acquirer'),
    amountUah: absAmount,
    tag,
    mode: 'live',
    ...extractDmPrintStatus(res.data, res.willPrint),
  };
}

export async function dmCancelOrRefundTerminal(params: {
  cfg: VchasnoOutletConfig;
  amountUah: number;
  rrn?: string;
  isSameDayCancel?: boolean;
  tag?: string;
  options?: CallOptions;
}): Promise<VchasnoTerminalPayResult> {
  const tag = params.tag ?? generateDmTag();
  const absAmount = round2(Math.abs(params.amountUah));
  if (params.cfg.mode === 'emulator') {
    await sleep(params.options?.emulatorDelayMs ?? 450, params.options?.signal);
    return {
      ok: true,
      resCode: 0,
      rrn: params.rrn || makeFakeDigits(12),
      authCode: `REV${makeFakeDigits(3)}`,
      cardMask: '411122******0000',
      paySystem: 'VISA',
      terminalId: 'EMU-T001',
      bankId: params.cfg.merchantId || 'EMU-MERCH-01',
      bankName: 'Тестовий Банк (емуляція)',
      amountUah: absAmount,
      tag,
      mode: 'emulator',
      printed: Boolean(params.cfg.autoPrintEnabled && params.cfg.printDocs?.terminalSlips),
    };
  }

  const res = await executeDmRequest({
    cfg: params.cfg,
    payload: buildDmTerminalRefundPayload({
      cfg: params.cfg,
      amountUah: absAmount,
      rrn: params.rrn,
      isSameDayCancel: params.isSameDayCancel,
      tag,
    }),
    timeoutMs: Math.max(15, params.cfg.terminalTimeoutSec) * 1000,
    printKind: 'terminalSlips',
    signal: params.options?.signal,
  });
  if (!res.ok) {
    return {
      ok: false,
      errorKind: res.kind,
      errorMessage: res.message,
      resCode: -1,
      amountUah: absAmount,
      tag,
      mode: 'live',
    };
  }
  const resCode = readNum(res.data, 'res') ?? 0;
  const info = asRecord(res.data.pay) ?? asRecord(res.data.info) ?? res.data;
  if (resCode !== 0) {
    const rawErr =
      readStr(res.data, 'errortxt') ??
      `Не вдалося виконати повернення на терміналі (код ${resCode}).`;
    const isMerchErr = /merch|мерчант/i.test(rawErr);
    return {
      ok: false,
      errorKind: 'terminal_declined',
      errorMessage: formatDmDeviceError(
        resCode,
        isMerchErr
          ? `${rawErr} (Для «Тестового Банку» у налаштуваннях ПРРО вкажіть merch: 7777778 або ACDCSSI10000000.)`
          : rawErr
      ),
      resCode,
      amountUah: absAmount,
      tag,
      mode: 'live',
    };
  }
  return {
    ok: true,
    resCode: 0,
    rrn: readStr(info, 'rrn', 'RRN') ?? params.rrn,
    authCode: readStr(info, 'auth_code', 'authcode'),
    cardMask: readStr(info, 'cardmask', 'pan'),
    paySystem: readStr(info, 'paysys', 'pay_sys'),
    terminalId: readStr(info, 'term_id', 'tid'),
    bankId: readStr(info, 'bank_id', 'merch'),
    bankName: readStr(info, 'bank_name'),
    amountUah: absAmount,
    tag,
    mode: 'live',
    ...extractDmPrintStatus(res.data, res.willPrint),
  };
}

export async function dmFiscalizeSaleReceipt(params: {
  cfg: VchasnoOutletConfig;
  cashierName: string;
  items: PosCartItem[];
  products: Product[];
  totalAmount: number;
  paymentMethod: PosPaymentMethod;
  splitCashAmount?: number;
  splitCardAmount?: number;
  terminalPay?: VchasnoTerminalPayResult | null;
  tag?: string;
  options?: CallOptions;
}): Promise<VchasnoFiscalReceiptResult> {
  const tag = params.tag ?? generateDmTag();
  if (params.cfg.mode === 'emulator') {
    await sleep(params.options?.emulatorDelayMs ?? 350, params.options?.signal);
    const st = readEmulatorState(params.cfg.outlet);
    const nextDoc = st.docSeq + 1;
    const nowIso = new Date().toISOString();
    const absTotal = round2(Math.abs(params.totalAmount));
    const cashPart =
      params.paymentMethod === 'Готівка'
        ? absTotal
        : params.paymentMethod === 'Комбінована'
          ? round2(Math.max(0, params.splitCashAmount ?? 0))
          : 0;
    const cardPart = round2(Math.max(0, absTotal - cashPart));
    writeEmulatorState(params.cfg.outlet, {
      ...st,
      shiftOpen: true,
      docSeq: nextDoc,
      salesCount: st.salesCount + 1,
      cashSales: round2(st.cashSales + cashPart),
      cardSales: round2(st.cardSales + cardPart),
      lastFiscalAtIso: nowIso,
    });
    const fiscalNumber = `EMU-${st.shiftNumber}-${nextDoc}`;
    return {
      ok: true,
      resCode: 0,
      fiscalNumber,
      fiscalQrUrl: `https://cabinet.tax.gov.ua/cashregs/check?id=${encodeURIComponent(fiscalNumber)}&sm=${absTotal.toFixed(2)}`,
      shiftNumber: String(st.shiftNumber),
      docTimeIso: nowIso,
      tag,
      mode: 'emulator',
      printed: Boolean(params.cfg.autoPrintEnabled && params.cfg.printDocs?.receipts),
    };
  }

  const payload = buildDmSaleReceiptPayload({ ...params, tag });
  const res = await executeDmRequest({
    cfg: params.cfg,
    payload,
    timeoutMs: 30_000,
    printKind: 'receipts',
    signal: params.options?.signal,
  });
  if (!res.ok) {
    return {
      ok: false,
      errorKind: res.kind,
      errorMessage: res.message,
      resCode: -1,
      tag,
      mode: 'live',
    };
  }
  const resCode = readNum(res.data, 'res') ?? 0;
  if (resCode !== 0) {
    return {
      ok: false,
      errorKind: 'fiscal_error',
      errorMessage: formatDmDeviceError(
        resCode,
        readStr(res.data, 'errortxt') ?? `Помилка фіскалізації чека (код ${resCode}).`
      ),
      resCode,
      tag,
      mode: 'live',
    };
  }
  const info = asRecord(res.data.info) ?? asRecord(res.data.fiscal) ?? res.data;
  const fiscalNumber = readStr(info, 'docno', 'fiscal_num', 'id', 'check_num');
  return {
    ok: true,
    resCode: 0,
    fiscalNumber,
    fiscalQrUrl: sanitizeSafeQrUrl(readStr(info, 'qr', 'qr_url', 'url', 'link')),
    shiftNumber: readStr(info, 'shift_num', 'shift_id'),
    docTimeIso: readStr(info, 'dt', 'date') ?? new Date().toISOString(),
    tag,
    mode: 'live',
    ...extractDmPrintStatus(res.data, res.willPrint),
  };
}

export async function dmFiscalizeReturnReceipt(params: {
  cfg: VchasnoOutletConfig;
  cashierName: string;
  items: PosCartItem[];
  products: Product[];
  totalAmount: number;
  refundMethod: PosPaymentMethod;
  splitCashAmount?: number;
  splitCardAmount?: number;
  originalFiscalNumber?: string;
  terminalPay?: VchasnoTerminalPayResult | null;
  tag?: string;
  options?: CallOptions;
}): Promise<VchasnoFiscalReceiptResult> {
  const tag = params.tag ?? generateDmTag();
  if (params.cfg.mode === 'emulator') {
    await sleep(params.options?.emulatorDelayMs ?? 300, params.options?.signal);
    const st = readEmulatorState(params.cfg.outlet);
    const nextDoc = st.docSeq + 1;
    const nowIso = new Date().toISOString();
    const absTotal = round2(Math.abs(params.totalAmount));
    const cashPart =
      params.refundMethod === 'Готівка'
        ? absTotal
        : params.refundMethod === 'Комбінована'
          ? round2(Math.max(0, params.splitCashAmount ?? 0))
          : 0;
    const cardPart = round2(Math.max(0, absTotal - cashPart));
    writeEmulatorState(params.cfg.outlet, {
      ...st,
      shiftOpen: true,
      docSeq: nextDoc,
      returnsCount: st.returnsCount + 1,
      cashReturns: round2(st.cashReturns + cashPart),
      cardReturns: round2(st.cardReturns + cardPart),
      lastFiscalAtIso: nowIso,
    });
    const fiscalNumber = `EMU-RET-${st.shiftNumber}-${nextDoc}`;
    return {
      ok: true,
      resCode: 0,
      fiscalNumber,
      fiscalQrUrl: `https://cabinet.tax.gov.ua/cashregs/check?id=${encodeURIComponent(fiscalNumber)}&sm=${absTotal.toFixed(2)}`,
      shiftNumber: String(st.shiftNumber),
      docTimeIso: nowIso,
      tag,
      mode: 'emulator',
      printed: Boolean(params.cfg.autoPrintEnabled && params.cfg.printDocs?.receipts),
    };
  }

  const res = await executeDmRequest({
    cfg: params.cfg,
    payload: buildDmReturnReceiptPayload({ ...params, tag }),
    timeoutMs: 30_000,
    printKind: 'receipts',
    signal: params.options?.signal,
  });
  if (!res.ok) {
    return {
      ok: false,
      errorKind: res.kind,
      errorMessage: res.message,
      resCode: -1,
      tag,
      mode: 'live',
    };
  }
  const resCode = readNum(res.data, 'res') ?? 0;
  if (resCode !== 0) {
    return {
      ok: false,
      errorKind: 'fiscal_error',
      errorMessage: formatDmDeviceError(
        resCode,
        readStr(res.data, 'errortxt') ?? `Помилка чека повернення (код ${resCode}).`
      ),
      resCode,
      tag,
      mode: 'live',
    };
  }
  const info = asRecord(res.data.info) ?? asRecord(res.data.fiscal) ?? res.data;
  const fiscalNumber = readStr(info, 'docno', 'fiscal_num', 'id');
  return {
    ok: true,
    resCode: 0,
    fiscalNumber,
    fiscalQrUrl: sanitizeSafeQrUrl(readStr(info, 'qr', 'qr_url', 'url', 'link')),
    shiftNumber: readStr(info, 'shift_num', 'shift_id'),
    docTimeIso: readStr(info, 'dt', 'date') ?? new Date().toISOString(),
    tag,
    mode: 'live',
    ...extractDmPrintStatus(res.data, res.willPrint),
  };
}

export async function dmCashOperation(params: {
  cfg: VchasnoOutletConfig;
  cashierName: string;
  operationType: 'cash_in' | 'cash_out';
  amountUah: number;
  comment?: string;
  tag?: string;
  options?: CallOptions;
}): Promise<VchasnoCashOpResult> {
  const tag = params.tag ?? generateDmTag();
  const absAmount = round2(Math.abs(params.amountUah));
  if (absAmount <= 0) {
    return {
      ok: false,
      errorKind: 'fiscal_error',
      errorMessage: 'Сума службової операції має бути більшою за 0.',
      resCode: -1,
      operationType: params.operationType,
      amountUah: absAmount,
      tag,
      mode: params.cfg.mode,
    };
  }
  if (params.cfg.mode === 'emulator') {
    await sleep(params.options?.emulatorDelayMs ?? 250, params.options?.signal);
    const st = readEmulatorState(params.cfg.outlet);
    const nextDoc = st.docSeq + 1;
    writeEmulatorState(params.cfg.outlet, {
      ...st,
      shiftOpen: true,
      docSeq: nextDoc,
      cashIn: params.operationType === 'cash_in' ? round2(st.cashIn + absAmount) : st.cashIn,
      cashOut: params.operationType === 'cash_out' ? round2(st.cashOut + absAmount) : st.cashOut,
      lastFiscalAtIso: new Date().toISOString(),
    });
    return {
      ok: true,
      resCode: 0,
      operationType: params.operationType,
      amountUah: absAmount,
      fiscalNumber: `EMU-${params.operationType === 'cash_in' ? 'IN' : 'OUT'}-${nextDoc}`,
      tag,
      mode: 'emulator',
      printed: Boolean(params.cfg.autoPrintEnabled && params.cfg.printDocs?.cashOps),
    };
  }

  const res = await executeDmRequest({
    cfg: params.cfg,
    payload: buildDmCashOpPayload({ ...params, tag }),
    timeoutMs: 20_000,
    printKind: 'cashOps',
    signal: params.options?.signal,
  });
  if (!res.ok) {
    return {
      ok: false,
      errorKind: res.kind,
      errorMessage: res.message,
      resCode: -1,
      operationType: params.operationType,
      amountUah: absAmount,
      tag,
      mode: 'live',
    };
  }
  const resCode = readNum(res.data, 'res') ?? 0;
  if (resCode !== 0) {
    return {
      ok: false,
      errorKind: 'fiscal_error',
      errorMessage: formatDmDeviceError(
        resCode,
        readStr(res.data, 'errortxt') ?? `Помилка службової операції (код ${resCode}).`
      ),
      resCode,
      operationType: params.operationType,
      amountUah: absAmount,
      tag,
      mode: 'live',
    };
  }
  const info = asRecord(res.data.info) ?? res.data;
  return {
    ok: true,
    resCode: 0,
    operationType: params.operationType,
    amountUah: absAmount,
    fiscalNumber: readStr(info, 'docno', 'fiscal_num', 'id'),
    tag,
    mode: 'live',
    ...extractDmPrintStatus(res.data, res.willPrint),
  };
}

export async function dmRunXReport(
  cfg: VchasnoOutletConfig,
  options?: CallOptions
): Promise<VchasnoXReportResult> {
  const generatedAtIso = new Date().toISOString();
  if (cfg.mode === 'emulator') {
    await sleep(options?.emulatorDelayMs ?? 250, options?.signal);
    const st = readEmulatorState(cfg.outlet);
    const cashInDrawer = round2(st.cashIn + st.cashSales - st.cashReturns - st.cashOut);
    return {
      ok: true,
      resCode: 0,
      mode: 'emulator',
      generatedAtIso,
      salesCount: st.salesCount,
      returnsCount: st.returnsCount,
      cashSalesGross: st.cashSales,
      cardSalesGross: st.cardSales,
      returnsCashGross: st.cashReturns,
      returnsCardGross: st.cardReturns,
      serviceInCash: st.cashIn,
      serviceOutCash: st.cashOut,
      cashInDrawer,
      rawText: `X-звіт зміни №${st.shiftNumber} (емуляція): продажів ${st.salesCount}, повернень ${st.returnsCount}, у касі ${cashInDrawer.toFixed(2)} грн.`,
      printed: Boolean(cfg.autoPrintEnabled && cfg.printDocs?.reports),
    };
  }

  const res = await executeDmRequest({
    cfg,
    payload: buildDmXReportPayload(cfg),
    timeoutMs: 25_000,
    printKind: 'reports',
    signal: options?.signal,
  });
  if (!res.ok) {
    return {
      ok: false,
      errorKind: res.kind,
      errorMessage: res.message,
      resCode: -1,
      mode: 'live',
      generatedAtIso,
    };
  }
  const resCode = readNum(res.data, 'res') ?? 0;
  if (resCode !== 0) {
    return {
      ok: false,
      errorKind: 'fiscal_error',
      errorMessage: formatDmDeviceError(
        resCode,
        readStr(res.data, 'errortxt') ?? `Не вдалося сформувати X-звіт (код ${resCode}).`
      ),
      resCode,
      mode: 'live',
      generatedAtIso,
    };
  }
  const info = asRecord(res.data.info) ?? res.data;
  return {
    ok: true,
    resCode: 0,
    mode: 'live',
    generatedAtIso,
    salesCount: readNum(info, 'sales_cnt', 'cnt_sale'),
    returnsCount: readNum(info, 'ret_cnt', 'cnt_ret'),
    cashSalesGross: readNum(info, 'cash_sum', 'sum_cash'),
    cardSalesGross: readNum(info, 'card_sum', 'sum_card'),
    returnsCashGross: readNum(info, 'ret_cash_sum'),
    returnsCardGross: readNum(info, 'ret_card_sum'),
    serviceInCash: readNum(info, 'in_sum', 'cash_in'),
    serviceOutCash: readNum(info, 'out_sum', 'cash_out'),
    cashInDrawer: readNum(info, 'drawer_sum', 'balance'),
    rawText: readStr(info, 'text', 'check_text'),
    ...extractDmPrintStatus(res.data, res.willPrint),
  };
}

export async function dmCloseShiftZReport(
  cfg: VchasnoOutletConfig,
  cashierName: string,
  tag = generateDmTag(),
  options?: CallOptions
): Promise<VchasnoZReportResult> {
  const closedAtIso = new Date().toISOString();
  if (cfg.mode === 'emulator') {
    await sleep(options?.emulatorDelayMs ?? 350, options?.signal);
    const st = readEmulatorState(cfg.outlet);
    const fiscalZNumber = `EMU-Z-${st.shiftNumber}-${st.docSeq + 1}`;
    writeEmulatorState(cfg.outlet, {
      ...getDefaultEmulatorState(),
      shiftOpen: false,
      shiftNumber: st.shiftNumber,
      docSeq: st.docSeq + 1,
      cashIn: 0,
      lastFiscalAtIso: closedAtIso,
    });
    return {
      ok: true,
      resCode: 0,
      fiscalZNumber,
      shiftNumber: String(st.shiftNumber),
      closedAtIso,
      mode: 'emulator',
      tag,
      printed: Boolean(cfg.autoPrintEnabled && cfg.printDocs?.reports),
    };
  }

  const res = await executeDmRequest({
    cfg,
    payload: buildDmZReportPayload(cfg, cashierName, tag),
    timeoutMs: 30_000,
    printKind: 'reports',
    signal: options?.signal,
  });
  if (!res.ok) {
    return {
      ok: false,
      errorKind: res.kind,
      errorMessage: res.message,
      resCode: -1,
      closedAtIso,
      mode: 'live',
      tag,
    };
  }
  const resCode = readNum(res.data, 'res') ?? 0;
  if (resCode !== 0) {
    return {
      ok: false,
      errorKind: 'fiscal_error',
      errorMessage: formatDmDeviceError(
        resCode,
        readStr(res.data, 'errortxt') ?? `Не вдалося закрити зміну (код ${resCode}).`
      ),
      resCode,
      closedAtIso,
      mode: 'live',
      tag,
    };
  }
  const info = asRecord(res.data.info) ?? res.data;
  return {
    ok: true,
    resCode: 0,
    fiscalZNumber: readStr(info, 'docno', 'z_num', 'fiscal_num'),
    shiftNumber: readStr(info, 'shift_num', 'shift_id'),
    closedAtIso,
    mode: 'live',
    tag,
    ...extractDmPrintStatus(res.data, res.willPrint),
  };
}
