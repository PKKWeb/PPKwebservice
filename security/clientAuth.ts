import type {
  AssistantEnvironmentContextSnapshot,
  AssistantMessage,
  BeerTechLossAct,
  EmployeeClassId,
  EmployeeSalaryConfig,
  EmployeeShiftCashRecord,
  ErpActivityLogEntry,
  FinanceOperation,
  FopEntityConfig,
  FopTaxSystem,
  MonthlySalesPlan,
  PayrollMonthlyCompliance,
  PosReceipt,
  PrimaryInventoryDocument496,
  RetailOutlet,
  TradeLocationRegistry,
  UserProfile,
  ZReportRecord,
} from '../src/types/crm';
import { sanitizePlainText, sanitizeSafeUrl, escapeHtml } from './xss';
import {
  formatDateUkFromIso,
  formatTimeUk,
} from '../src/utils/dateUtils';

export { sanitizePlainText, sanitizeSafeUrl, escapeHtml };

export interface ClientAuthSessionInfo {
  authenticated: boolean;
  user: UserProfile | null;
  canSwitchEmployees: boolean;
  actorClassId: EmployeeClassId | null;
  actorEmployeeId: string | null;
  passwordStatus: Record<string, boolean>;
  passwordRequired: boolean;
}

export interface ApiErrorResponse {
  ok: false;
  error: string;
  message: string;
  retryAfterSeconds?: number;
}

export interface AssistantWorkspaceMetrics {
  ordersCount: number;
  leadsCount: number;
  tasksOpenCount: number;
  lowStockCount: number;
  productsCount: number;
  clientsCount: number;
  localReceiptsCount: number;
  localReceiptsTotalUah: number;
}

export interface ErpDbLedgerPayload {
  posReceipts: PosReceipt[];
  financeOperations: FinanceOperation[];
  logs: ErpActivityLogEntry[];
  databaseConfigured: boolean;
}

// Held strictly in JS memory (never persisted to localStorage/sessionStorage)
// so authentication stays reliable inside cross-site iframes that block 3P cookies.
let inMemoryAccessToken: string | null = null;

export function getInMemoryAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function clearInMemoryAccessToken(): void {
  inMemoryAccessToken = null;
}

export function getAuthHeaders(includeJsonContentType = false): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemoryAccessToken) {
    headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }
  return headers;
}

async function safeParseJson<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchAuthSession(): Promise<ClientAuthSessionInfo> {
  const res = await fetch('/api/auth/session', {
    method: 'GET',
    credentials: 'same-origin',
    headers: getAuthHeaders(false),
  });

  const data = await safeParseJson<ClientAuthSessionInfo & { ok?: boolean }>(res);
  if (!res.ok || !data) {
    return {
      authenticated: false,
      user: null,
      canSwitchEmployees: false,
      actorClassId: null,
      actorEmployeeId: null,
      passwordStatus: {},
      passwordRequired: false,
    };
  }

  return {
    authenticated: Boolean(data.authenticated),
    user: data.user ?? null,
    canSwitchEmployees: Boolean(data.canSwitchEmployees),
    actorClassId: data.actorClassId ?? null,
    actorEmployeeId: data.actorEmployeeId ?? null,
    passwordStatus: data.passwordStatus ?? {},
    passwordRequired: Boolean(data.passwordRequired),
  };
}

export async function authenticateEmployee(payload: {
  mode: 'login' | 'setup';
  login: string;
  password: string;
  rememberSession: boolean;
  selectedEmployeeId?: string;
}): Promise<
  | { ok: true; session: ClientAuthSessionInfo }
  | { ok: false; message: string; errorCode?: string; retryAfterSeconds?: number }
> {
  const endpoint = payload.mode === 'setup' ? '/api/auth/setup' : '/api/auth/login';
  const body = {
    login: payload.login,
    password: payload.password,
    rememberSession: payload.rememberSession,
    ...(payload.selectedEmployeeId ? { selectedEmployeeId: payload.selectedEmployeeId } : {}),
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers: getAuthHeaders(true),
    body: JSON.stringify(body),
  });

  const data = await safeParseJson<
    ClientAuthSessionInfo & ApiErrorResponse & { accessToken?: string }
  >(res);
  if (!res.ok || !data || data.ok === false || !data.user) {
    return {
      ok: false,
      message: data?.message || 'Не вдалося виконати вхід у систему.',
      errorCode: data?.error,
      retryAfterSeconds: data?.retryAfterSeconds,
    };
  }

  if (typeof data.accessToken === 'string' && data.accessToken.includes('.')) {
    inMemoryAccessToken = data.accessToken;
  }

  return {
    ok: true,
    session: {
      authenticated: true,
      user: data.user,
      canSwitchEmployees: Boolean(data.canSwitchEmployees),
      actorClassId: data.actorClassId ?? null,
      actorEmployeeId: data.actorEmployeeId ?? null,
      passwordStatus: data.passwordStatus ?? {},
      passwordRequired: Boolean(data.passwordRequired),
    },
  };
}

export async function logoutSession(): Promise<void> {
  const headers = getAuthHeaders(true);
  inMemoryAccessToken = null;
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify({}),
  });
}

export async function switchEmployeeOnServer(employeeId: string): Promise<
  | { ok: true; session: ClientAuthSessionInfo }
  | { ok: false; message: string }
> {
  const res = await fetch('/api/auth/switch-employee', {
    method: 'POST',
    credentials: 'same-origin',
    headers: getAuthHeaders(true),
    body: JSON.stringify({ employeeId }),
  });

  const data = await safeParseJson<
    ClientAuthSessionInfo & ApiErrorResponse & { accessToken?: string }
  >(res);
  if (!res.ok || !data || data.ok === false || !data.user) {
    return {
      ok: false,
      message: data?.message || 'Не вдалося перемкнути профіль співробітника.',
    };
  }

  if (typeof data.accessToken === 'string' && data.accessToken.includes('.')) {
    inMemoryAccessToken = data.accessToken;
  }

  return {
    ok: true,
    session: {
      authenticated: true,
      user: data.user,
      canSwitchEmployees: Boolean(data.canSwitchEmployees),
      actorClassId: data.actorClassId ?? null,
      actorEmployeeId: data.actorEmployeeId ?? null,
      passwordStatus: data.passwordStatus ?? {},
      passwordRequired: Boolean(data.passwordRequired),
    },
  };
}

export async function changePasswordOnServer(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  const res = await fetch('/api/auth/change-password', {
    method: 'POST',
    credentials: 'same-origin',
    headers: getAuthHeaders(true),
    body: JSON.stringify({ currentPassword, newPassword }),
  });

  const data = await safeParseJson<{ ok?: boolean; message?: string }>(res);
  if (!res.ok || !data?.ok) {
    return {
      ok: false,
      message: data?.message || 'Не вдалося оновити пароль.',
    };
  }

  return {
    ok: true,
    message: data.message || 'Пароль успішно оновлено.',
  };
}

export async function fetchAssistantContext(): Promise<AssistantEnvironmentContextSnapshot | null> {
  try {
    const res = await fetch('/api/assistant/context', {
      method: 'GET',
      credentials: 'same-origin',
      headers: getAuthHeaders(false),
    });
    const json = await safeParseJson<{ ok?: boolean; data?: AssistantEnvironmentContextSnapshot }>(res);
    if (!res.ok || !json?.ok || !json.data) return null;
    return json.data;
  } catch {
    return null;
  }
}

export async function sendAssistantChatRequest(payload: {
  prompt: string;
  mode: 'fast' | 'normal' | 'smart';
  conversationHistory: Array<{ role: 'user' | 'assistant'; text: string }>;
  workspaceContext?: AssistantWorkspaceMetrics;
}): Promise<
  | { ok: true; data: AssistantMessage }
  | { ok: false; message: string; status: number }
> {
  const res = await fetch('/api/assistant/chat', {
    method: 'POST',
    credentials: 'same-origin',
    headers: getAuthHeaders(true),
    body: JSON.stringify({
      prompt: payload.prompt,
      mode: payload.mode,
      conversationHistory: payload.conversationHistory.slice(-12).map((m) => ({
        role: m.role,
        text: m.text,
      })),
      ...(payload.workspaceContext ? { workspaceContext: payload.workspaceContext } : {}),
    }),
  });

  const json = await safeParseJson<{ ok?: boolean; data?: AssistantMessage; message?: string }>(res);
  if (res.ok && json?.data) {
    return { ok: true, data: json.data };
  }

  return {
    ok: false,
    status: res.status,
    message: json?.message || 'ШІ тимчасово недоступний',
  };
}

interface RawLedgerApiSnapshot {
  receipts: Array<{
    receiptId: string;
    receiptNumber: string;
    outletName: string;
    source: 'pos' | 'simsales';
    paymentMethod: 'Готівка' | 'Картка' | 'Комбінована';
    totalAmount: number;
    exportedTo1C: boolean;
    recordedAtIso: string;
    transactionId: string | null;
    items: Array<{
      productCode: string | null;
      crmProductId: string | null;
      productName: string;
      unit: string;
      unitPrice: number;
      quantity: number;
    }>;
  }>;
  transactions: Array<{
    transactionId: string;
    receiptId: string | null;
    invoiceId: string | null;
    authCode: string | null;
    terminalStatus: 'APPROVED' | 'DECLINED' | 'CASH' | 'MANUAL';
    direction: 'INFLOW' | 'OUTFLOW' | 'DECLINED';
    paymentMethod: 'Готівка' | 'Картка' | 'Комбінована' | 'Рахунок';
    amount: number;
    documentRef: string;
    counterparty: string;
    outletName: string;
    source?: 'pos' | 'simsales' | 'erp';
    exportedTo1C: boolean;
    occurredAtIso: string;
  }>;
  logs: ErpActivityLogEntry[];
}

export async function fetchErpLedgerState(): Promise<ErpDbLedgerPayload | null> {
  try {
    const res = await fetch('/api/erp/state', {
      method: 'GET',
      credentials: 'same-origin',
      headers: getAuthHeaders(false),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      databaseConfigured?: boolean;
      data?: RawLedgerApiSnapshot;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) return null;

    const posReceipts: PosReceipt[] = json.data.receipts.map((r, idx) => {
      const dt = new Date(r.recordedAtIso);
      const isoDate = Number.isNaN(dt.getTime()) ? r.recordedAtIso.slice(0, 10) : dt.toISOString().slice(0, 10);
      const parsedNum = Number(r.receiptNumber.replace(/\D/g, '')) || json.data!.receipts.length - idx;
      return {
        id: r.receiptId,
        receiptId: r.receiptId,
        transactionId: r.transactionId ?? undefined,
        source: r.source,
        number: parsedNum,
        outlet: r.outletName,
        date: formatDateUkFromIso(isoDate),
        isoDate,
        time: Number.isNaN(dt.getTime()) ? '00:00' : formatTimeUk(dt),
        items: r.items.map((i) => ({
          productId: i.crmProductId || i.productCode || 'sku',
          name: i.productName,
          unit: (i.unit as PosReceipt['items'][number]['unit']) || 'шт',
          price: i.unitPrice,
          qty: i.quantity,
        })),
        total: r.totalAmount,
        paymentMethod: r.paymentMethod,
        exportedTo1C: r.exportedTo1C,
        offlineSaved: true,
      };
    });

    const financeOperations: FinanceOperation[] = json.data.transactions.map((t) => {
      const isoDate = t.occurredAtIso.slice(0, 10);
      return {
        id: t.transactionId,
        transactionId: t.transactionId,
        receiptId: t.receiptId,
        invoiceId: t.invoiceId ?? undefined,
        authCode: t.authCode ?? undefined,
        terminalStatus: t.terminalStatus,
        source: t.receiptId?.startsWith('SIMREC-') ? 'simsales' : 'pos',
        outlet: t.outletName,
        date: formatDateUkFromIso(isoDate),
        isoDate,
        document: t.documentRef,
        counterparty: t.counterparty,
        type: t.direction === 'OUTFLOW' ? 'Витрата' : 'Дохід',
        method: t.paymentMethod,
        amount: t.amount,
        exported1C: t.exportedTo1C,
      };
    });

    return {
      posReceipts,
      financeOperations,
      logs: json.data.logs,
      databaseConfigured: Boolean(json.databaseConfigured),
    };
  } catch {
    return null;
  }
}

export async function recordPosSaleOnServer(payload: {
  receiptId: string;
  receiptNumber: string;
  outlet: string;
  paymentMethod: 'Готівка' | 'Картка' | 'Комбінована';
  discountCardNumber?: string;
  discountTotalUah?: number;
  items: Array<{
    productIdOrCode: string;
    name: string;
    unit: string;
    unitPrice: number;
    quantity: number;
  }>;
}): Promise<{ receiptId: string; transactionId: string } | null> {
  try {
    const res = await fetch('/api/erp/pos/sale', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: { receiptId: string; transactionId: string } | null;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) return null;
    return json.data;
  } catch {
    return null;
  }
}

export async function exportLedgerTo1COnServer(): Promise<void> {
  try {
    await fetch('/api/erp/1c/export', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify({}),
    });
  } catch {
    // Ігноруємо помилку мережі, локальне CSV уже зформовано
  }
}

export async function logErpActivityOnServer(payload: {
  eventType: string;
  summary: string;
  outlet?: string;
  receiptId?: string;
  transactionId?: string;
}): Promise<void> {
  try {
    await fetch('/api/erp/log', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
  } catch {
    // Не блокуємо інтерфейс при логуванні
  }
}

export async function resetErpOperationalDataOnServer(): Promise<boolean> {
  try {
    const res = await fetch('/api/erp/reset', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify({}),
    });
    const json = await safeParseJson<{ ok?: boolean }>(res);
    return Boolean(res.ok && json?.ok);
  } catch {
    return false;
  }
}

export interface Fop3ServerStatePayload {
  fopConfig: FopEntityConfig;
  zReports: ZReportRecord[];
  locations: TradeLocationRegistry[];
  payrolls: PayrollMonthlyCompliance[];
  form496Docs: PrimaryInventoryDocument496[];
  techLossActs: BeerTechLossAct[];
}

export async function fetchFop3StateFromServer(): Promise<Fop3ServerStatePayload | null> {
  try {
    const res = await fetch('/api/erp/fop3/state', {
      method: 'GET',
      credentials: 'same-origin',
      headers: getAuthHeaders(false),
    });
    const json = await safeParseJson<{ ok?: boolean; data?: Fop3ServerStatePayload }>(res);
    if (!res.ok || !json?.ok || !json.data) return null;
    return json.data;
  } catch {
    return null;
  }
}

export async function updateFopConfigOnServer(payload: {
  taxSystem?: FopTaxSystem;
  esvExempt?: boolean;
  acquiringFeeDefaultPct?: number;
  priorYearToDateIncomeUah?: number;
}): Promise<{ ok: true; data: FopEntityConfig } | { ok: false; message: string }> {
  try {
    const res = await fetch('/api/erp/fop3/config', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{ ok?: boolean; data?: FopEntityConfig; message?: string }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося оновити конфігурацію ФОП.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при збереженні конфігурації ФОП.' };
  }
}

export async function createZReportOnServer(payload: {
  outlet: RetailOutlet;
  shiftDateIso: string;
  receiptsCount: number;
  returnsCount?: number;
  cashSalesGross: number;
  cardTerminalGross: number;
  returnsCashGross?: number;
  returnsCardGross?: number;
  exciseSalesGross: number;
  exciseTax5Amount: number;
  nonExciseSalesGross: number;
  singleTaxIncomeBase: number;
  vatAmount?: number;
  serviceInCash?: number;
  serviceOutCash?: number;
  offlineHoursInShift?: number;
}): Promise<
  | { ok: true; data: ZReportRecord; r2Archived?: boolean; r2Error?: string }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch('/api/erp/z-reports', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: ZReportRecord;
      r2Archived?: boolean;
      r2Error?: string;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося зафіксувати Z-звіт.' };
    }
    return { ok: true, data: json.data, r2Archived: json.r2Archived, r2Error: json.r2Error };
  } catch {
    return { ok: false, message: 'Помилка мережі при закритті зміни ПРРО.' };
  }
}

export async function reconcileZReportOnServer(
  zReportId: string,
  payload: {
    bankNetCreditedAmount: number;
    acquiringFeeAmount: number;
    bankStatementDateIso: string;
  }
): Promise<{ ok: true; data: ZReportRecord } | { ok: false; message: string }> {
  try {
    const res = await fetch(`/api/erp/z-reports/${encodeURIComponent(zReportId)}/reconcile`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{ ok?: boolean; data?: ZReportRecord; message?: string }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося виконати звірку Z-звіту.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при звірці Z-звіту.' };
  }
}

export async function approveTechLossOnServer(
  actId: string
): Promise<{ ok: true; data: BeerTechLossAct } | { ok: false; message: string }> {
  try {
    const res = await fetch(`/api/erp/tech-loss/${encodeURIComponent(actId)}/approve`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify({}),
    });
    const json = await safeParseJson<{ ok?: boolean; data?: BeerTechLossAct; message?: string }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося погодити акт втрат.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при погодженні акта втрат.' };
  }
}

export interface StaffServerStatePayload {
  employees: UserProfile[];
  monthlyPlans: MonthlySalesPlan[];
  shiftRecords: EmployeeShiftCashRecord[];
}

export interface MyPayrollServerPayload {
  employee: UserProfile;
  monthlyPlans: MonthlySalesPlan[];
  shiftRecords: EmployeeShiftCashRecord[];
  outletActualsByMonth: Record<string, Record<RetailOutlet, number>>;
}

export async function fetchStaffStateFromServer(): Promise<StaffServerStatePayload | null> {
  try {
    const res = await fetch('/api/erp/staff/state', {
      method: 'GET',
      credentials: 'same-origin',
      headers: getAuthHeaders(false),
    });
    const json = await safeParseJson<{ ok?: boolean; data?: StaffServerStatePayload }>(res);
    if (!res.ok || !json?.ok || !json.data) return null;
    return json.data;
  } catch {
    return null;
  }
}

export async function fetchMyPayrollFromServer(): Promise<MyPayrollServerPayload | null> {
  try {
    const res = await fetch('/api/erp/payroll/my', {
      method: 'GET',
      credentials: 'same-origin',
      headers: getAuthHeaders(false),
    });
    const json = await safeParseJson<{ ok?: boolean; data?: MyPayrollServerPayload }>(res);
    if (!res.ok || !json?.ok || !json.data) return null;
    return json.data;
  } catch {
    return null;
  }
}

export async function createEmployeeOnServer(payload: {
  fullName: string;
  displayName?: string;
  classId: EmployeeClassId;
  position: string;
  department?: string;
  email: string;
  phone: string;
  telegram?: string;
  primaryOutlet: string;
  assignedOutlet?: RetailOutlet;
  workSchedule?: string;
  city?: string;
  salaryConfig: EmployeeSalaryConfig;
}): Promise<{ ok: true; data: UserProfile } | { ok: false; message: string }> {
  try {
    const res = await fetch('/api/erp/staff/employees', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{ ok?: boolean; data?: UserProfile; message?: string }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося додати співробітника.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при додаванні співробітника.' };
  }
}

export async function updateEmployeeOnServer(
  employeeId: string,
  payload: {
    fullName?: string;
    displayName?: string;
    classId?: EmployeeClassId;
    position?: string;
    department?: string;
    email?: string;
    phone?: string;
    telegram?: string;
    primaryOutlet?: string;
    assignedOutlet?: RetailOutlet | null;
    workSchedule?: string;
    shiftStatus?: 'На зміні' | 'У виїзді' | 'Поза офісом';
    salaryConfig?: EmployeeSalaryConfig;
  }
): Promise<{ ok: true; data: UserProfile } | { ok: false; message: string }> {
  try {
    const res = await fetch(`/api/erp/staff/employees/${encodeURIComponent(employeeId)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{ ok?: boolean; data?: UserProfile; message?: string }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося оновити дані співробітника.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при оновленні даних співробітника.' };
  }
}

export async function upsertMonthlyPlanOnServer(
  monthIso: string,
  payload: {
    outletTargetsUah: Record<RetailOutlet, number>;
    networkTargetCashUah?: number;
    note?: string;
  }
): Promise<{ ok: true; data: MonthlySalesPlan } | { ok: false; message: string }> {
  try {
    const res = await fetch(`/api/erp/staff/plans/${encodeURIComponent(monthIso)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{ ok?: boolean; data?: MonthlySalesPlan; message?: string }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося зберегти місячний план.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при збереженні місячного плану.' };
  }
}

export async function addEmployeeShiftOnServer(payload: {
  employeeId: string;
  shiftDateIso: string;
  outlet: RetailOutlet | 'Головний склад' | 'Офіс · Усі точки';
  cashRegisterTotalUah: number;
  receiptsCount: number;
  note?: string;
}): Promise<{ ok: true; data: EmployeeShiftCashRecord } | { ok: false; message: string }> {
  try {
    const res = await fetch('/api/erp/staff/shifts', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: EmployeeShiftCashRecord;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося додати зміну співробітника.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при записі зміни.' };
  }
}

export async function fetchVaultStatusFromServer(): Promise<
  import('../src/types/crm').VaultStatusInfo | null
> {
  try {
    const res = await fetch('/api/vault/status', {
      method: 'GET',
      credentials: 'same-origin',
      headers: getAuthHeaders(false),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').VaultStatusInfo;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) return null;
    return json.data;
  } catch {
    return null;
  }
}

export async function syncVaultToR2OnServer(): Promise<
  | {
      ok: true;
      data: import('../src/types/crm').VaultSyncR2Result;
    }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch('/api/vault/sync-r2', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify({}),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').VaultSyncR2Result;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося синхронізувати документи з Cloudflare R2.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при синхронізації з Cloudflare R2.' };
  }
}

export async function ensureVaultBucketOnServer(): Promise<
  | { ok: true; data: import('../src/types/crm').VaultBucketEnsureResult }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch('/api/vault/ensure-bucket', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify({}),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').VaultBucketEnsureResult;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося зібрати бакет Cloudflare R2.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при збиранні бакета Cloudflare R2.' };
  }
}

export async function fetchVaultVerificationRequestsFromServer(
  status: 'pending' | 'approved' | 'rejected' | 'all' = 'all'
): Promise<{
  requests: import('../src/types/crm').VaultVerificationRequest[];
  pendingCount: number;
} | null> {
  try {
    const res = await fetch(`/api/vault/verification-requests?status=${encodeURIComponent(status)}`, {
      method: 'GET',
      credentials: 'same-origin',
      headers: getAuthHeaders(false),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').VaultVerificationRequest[];
      pendingCount?: number;
    }>(res);
    if (!res.ok || !json?.ok || !Array.isArray(json.data)) return null;
    return { requests: json.data, pendingCount: json.pendingCount ?? 0 };
  } catch {
    return null;
  }
}

export async function requestOwnerVerificationOnServer(
  documentId: string,
  note?: string
): Promise<
  | { ok: true; data: import('../src/types/crm').VaultVerificationRequest }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch(
      `/api/vault/documents/${encodeURIComponent(documentId)}/request-verification`,
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: getAuthHeaders(true),
        body: JSON.stringify(note ? { note } : {}),
      }
    );
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').VaultVerificationRequest;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося надіслати запит власнику.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при надсиланні запиту на верифікацію.' };
  }
}

export async function resolveVaultVerificationRequestOnServer(
  requestId: string,
  decision: 'approved' | 'rejected',
  note?: string
): Promise<
  | {
      ok: true;
      data: {
        request: import('../src/types/crm').VaultVerificationRequest;
        document: import('../src/types/crm').VaultDocumentRecord;
      };
    }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch(
      `/api/vault/verification-requests/${encodeURIComponent(requestId)}/resolve`,
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: getAuthHeaders(true),
        body: JSON.stringify(note ? { decision, note } : { decision }),
      }
    );
    const json = await safeParseJson<{
      ok?: boolean;
      data?: {
        request: import('../src/types/crm').VaultVerificationRequest;
        document: import('../src/types/crm').VaultDocumentRecord;
      };
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося опрацювати запит на верифікацію.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при затвердженні запиту.' };
  }
}

export async function fetchVaultFoldersFromServer(): Promise<
  import('../src/types/crm').VaultFolderSummary[] | null
> {
  try {
    const res = await fetch('/api/vault/folders', {
      method: 'GET',
      credentials: 'same-origin',
      headers: getAuthHeaders(false),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').VaultFolderSummary[];
    }>(res);
    if (!res.ok || !json?.ok || !json.data) return null;
    return json.data;
  } catch {
    return null;
  }
}

export async function downloadVaultFolderManifestFromServer(
  folderPrefix: string
): Promise<{ ok: true; fileName: string } | { ok: false; message: string }> {
  try {
    const res = await fetch(
      `/api/vault/folders/manifest?prefix=${encodeURIComponent(folderPrefix)}`,
      {
        method: 'GET',
        credentials: 'same-origin',
        headers: getAuthHeaders(false),
      }
    );
    if (!res.ok) {
      const errJson = await safeParseJson<{ message?: string }>(res);
      return { ok: false, message: errJson?.message || 'Не вдалося завантажити журнал папки.' };
    }
    const blob = await res.blob();
    const disp = res.headers.get('Content-Disposition') || '';
    const match = /filename="([^"]+)"/i.exec(disp);
    const fileName = match?.[1] || `${folderPrefix}_manifest.json`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return { ok: true, fileName };
  } catch {
    return { ok: false, message: 'Помилка мережі при завантаженні журналу папки.' };
  }
}

export async function fetchVaultDocumentsFromServer(filters?: {
  category?: import('../src/types/crm').VaultDocCategory;
  locationId?: import('../src/types/crm').VaultLocationId;
  search?: string;
  edrpou?: string;
}): Promise<import('../src/types/crm').VaultDocumentRecord[] | null> {
  try {
    const qs = new URLSearchParams();
    if (filters?.category) qs.set('category', filters.category);
    if (filters?.locationId) qs.set('locationId', filters.locationId);
    if (filters?.search) qs.set('search', filters.search);
    if (filters?.edrpou) qs.set('edrpou', filters.edrpou);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await fetch(`/api/vault/documents${suffix}`, {
      method: 'GET',
      credentials: 'same-origin',
      headers: getAuthHeaders(false),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').VaultDocumentRecord[];
    }>(res);
    if (!res.ok || !json?.ok || !json.data) return null;
    return json.data;
  } catch {
    return null;
  }
}

export async function uploadVaultDocumentOnServer(payload: {
  docCategory: import('../src/types/crm').VaultDocCategory;
  docSubtype: string;
  title: string;
  documentNumber?: string;
  documentDateIso: string;
  locationId?: import('../src/types/crm').VaultLocationId;
  counterpartyName?: string;
  counterpartyEdrpou?: string;
  amountUah?: number;
  fileName: string;
  mimeType: string;
  fileBase64: string;
  tags?: string[];
  runOcr?: boolean;
}): Promise<
  | { ok: true; data: import('../src/types/crm').VaultDocumentRecord }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch('/api/vault/upload', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').VaultDocumentRecord;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося завантажити файл у сховище.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при завантаженні документа.' };
  }
}

export async function requestVaultPresignedDownload(
  documentId: string,
  ttlSeconds = 120
): Promise<
  | {
      ok: true;
      data: {
        url: string;
        expiresInSeconds: number;
        expiresAtIso: string;
        mode: 'cloudflare_r2' | 'local_preview';
        fileName: string;
        mimeType: string;
      };
    }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch(`/api/vault/documents/${encodeURIComponent(documentId)}/presign-download`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify({ ttlSeconds }),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: {
        url: string;
        expiresInSeconds: number;
        expiresAtIso: string;
        mode: 'cloudflare_r2' | 'local_preview';
        fileName: string;
        mimeType: string;
      };
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося отримати підписане посилання.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при запиті Presigned URL.' };
  }
}

export async function verifyVaultDocumentOnServer(
  documentId: string,
  status: import('../src/types/crm').VaultVerificationStatus
): Promise<
  | { ok: true; data: import('../src/types/crm').VaultDocumentRecord }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch(`/api/vault/documents/${encodeURIComponent(documentId)}/verify`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify({ status }),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').VaultDocumentRecord;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося оновити статус верифікації.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при верифікації документа.' };
  }
}

export async function runVaultOcrOnServer(
  documentId: string,
  options?: { applyMetadata?: boolean }
): Promise<
  | { ok: true; data: import('../src/types/crm').VaultDocumentRecord }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch(`/api/vault/documents/${encodeURIComponent(documentId)}/ocr`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify({ applyMetadata: Boolean(options?.applyMetadata) }),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').VaultDocumentRecord;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося виконати OCR-розпізнавання.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при запуску OCR.' };
  }
}

export async function applyVaultOcrMetadataOnServer(
  documentId: string
): Promise<
  | { ok: true; data: import('../src/types/crm').VaultDocumentRecord }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch(`/api/vault/documents/${encodeURIComponent(documentId)}/ocr/apply`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify({}),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').VaultDocumentRecord;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося застосувати OCR-реквізити.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при застосуванні реквізитів.' };
  }
}

export async function fetchVaultAuditLogsFromServer(
  documentId: string
): Promise<import('../src/types/crm').VaultAuditLogEntry[] | null> {
  try {
    const res = await fetch(`/api/vault/documents/${encodeURIComponent(documentId)}/audit`, {
      method: 'GET',
      credentials: 'same-origin',
      headers: getAuthHeaders(false),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').VaultAuditLogEntry[];
    }>(res);
    if (!res.ok || !json?.ok || !json.data) return null;
    return json.data;
  } catch {
    return null;
  }
}

export async function buildDpsBundleOnServer(payload: {
  locationId: import('../src/types/crm').VaultLocationId;
  fromIso: string;
  toIso: string;
}): Promise<
  | {
      ok: true;
      data: {
        fileName: string;
        downloadUrl: string;
        expiresInSeconds: number;
        docsIncluded: number;
        totalBytes: number;
        bundleSha256: string;
        checklist: import('../src/types/crm').DpsBundleChecklistItem[];
      };
    }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch('/api/vault/dps-bundle', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: {
        fileName: string;
        downloadUrl: string;
        expiresInSeconds: number;
        docsIncluded: number;
        totalBytes: number;
        bundleSha256: string;
        checklist: import('../src/types/crm').DpsBundleChecklistItem[];
      };
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося сформувати пакет для перевірки ДПС.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при формуванні ZIP-пакета ДПС.' };
  }
}

export async function archiveTransferToVaultOnServer(
  transfer: import('../src/types/crm').StoreTransfer
): Promise<import('../src/types/crm').VaultDocumentRecord | null> {
  try {
    const res = await fetch('/api/erp/transfers/archive', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify({ transfer }),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').VaultDocumentRecord;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) return null;
    return json.data;
  } catch {
    return null;
  }
}

export async function fetchDiscountStateFromServer(): Promise<
  import('../src/types/crm').DiscountSystemState | null
> {
  try {
    const res = await fetch('/api/erp/discounts', {
      method: 'GET',
      credentials: 'same-origin',
      headers: getAuthHeaders(false),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').DiscountSystemState;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) return null;
    return json.data;
  } catch {
    return null;
  }
}

export async function createDiscountOutletOnServer(payload: {
  outletName: string;
  address?: string;
  enabled?: boolean;
}): Promise<
  | { ok: true; data: import('../src/types/crm').DiscountOutletConfig }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch('/api/erp/discounts/outlets', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').DiscountOutletConfig;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося додати точку до дисконтної програми.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при додаванні точки.' };
  }
}

export async function updateDiscountOutletOnServer(
  outletId: string,
  payload: { outletName?: string; address?: string; enabled?: boolean }
): Promise<
  | { ok: true; data: import('../src/types/crm').DiscountOutletConfig }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch(`/api/erp/discounts/outlets/${encodeURIComponent(outletId)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').DiscountOutletConfig;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося оновити точку дисконту.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при оновленні точки.' };
  }
}

export async function deleteDiscountOutletOnServer(
  outletId: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await fetch(`/api/erp/discounts/outlets/${encodeURIComponent(outletId)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
    });
    const json = await safeParseJson<{ ok?: boolean; message?: string }>(res);
    if (!res.ok || !json?.ok) {
      return { ok: false, message: json?.message || 'Не вдалося видалити точку з дисконтної програми.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: 'Помилка мережі при видаленні точки.' };
  }
}

export async function createDiscountRuleOnServer(payload: {
  outletId: string;
  title: string;
  discountPercent: number;
  categories: import('../src/types/crm').ProductCategory[];
  identificationModes?: import('../src/types/crm').DiscountIdentificationMode[];
  minReceiptAmountUah?: number;
  validFromIso?: string;
  validToIso?: string;
  conditionsText?: string;
  enabled?: boolean;
}): Promise<
  | { ok: true; data: import('../src/types/crm').OutletDiscountRule }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch('/api/erp/discounts/rules', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').OutletDiscountRule;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося додати дисконт на точку.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при додаванні дисконту.' };
  }
}

export async function updateDiscountRuleOnServer(
  ruleId: string,
  payload: {
    title?: string;
    discountPercent?: number;
    categories?: import('../src/types/crm').ProductCategory[];
    identificationModes?: import('../src/types/crm').DiscountIdentificationMode[];
    minReceiptAmountUah?: number;
    validFromIso?: string | null;
    validToIso?: string | null;
    conditionsText?: string;
    enabled?: boolean;
  }
): Promise<
  | { ok: true; data: import('../src/types/crm').OutletDiscountRule }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch(`/api/erp/discounts/rules/${encodeURIComponent(ruleId)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').OutletDiscountRule;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося оновити правило дисконту.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при оновленні правила дисконту.' };
  }
}

export async function deleteDiscountRuleOnServer(
  ruleId: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await fetch(`/api/erp/discounts/rules/${encodeURIComponent(ruleId)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
    });
    const json = await safeParseJson<{ ok?: boolean; message?: string }>(res);
    if (!res.ok || !json?.ok) {
      return { ok: false, message: json?.message || 'Не вдалося видалити дисконт.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: 'Помилка мережі при видаленні дисконту.' };
  }
}

export async function createDiscountCardOnServer(payload: {
  holderName: string;
  phone: string;
  cardNumber: string;
  barcode: string;
  tierLabel?: string;
  preferredOutlet?: string;
}): Promise<
  | { ok: true; data: import('../src/types/crm').DiscountCardRecord }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch('/api/erp/discounts/cards', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').DiscountCardRecord;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося зареєструвати дисконтну картку.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при створенні дисконтної картки.' };
  }
}

export async function updateDiscountCardOnServer(
  cardId: string,
  payload: { active?: boolean; tierLabel?: string }
): Promise<
  | { ok: true; data: import('../src/types/crm').DiscountCardRecord }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch(`/api/erp/discounts/cards/${encodeURIComponent(cardId)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/types/crm').DiscountCardRecord;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося оновити дисконтну картку.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при оновленні картки.' };
  }
}

export async function deleteDiscountCardOnServer(
  cardId: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await fetch(`/api/erp/discounts/cards/${encodeURIComponent(cardId)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
    });
    const json = await safeParseJson<{ ok?: boolean; message?: string }>(res);
    if (!res.ok || !json?.ok) {
      return { ok: false, message: json?.message || 'Не вдалося видалити дисконтну картку.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: 'Помилка мережі при видаленні картки.' };
  }
}

export async function fetchNotificationPrefsFromServer(): Promise<
  import('../src/utils/notificationPrefs').NotificationPreferences | null
> {
  try {
    const res = await fetch('/api/erp/preferences/notifications', {
      method: 'GET',
      credentials: 'same-origin',
      headers: getAuthHeaders(false),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/utils/notificationPrefs').NotificationPreferences | null;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) return null;
    return json.data;
  } catch {
    return null;
  }
}

export async function saveNotificationPrefsOnServer(
  prefs: Omit<import('../src/utils/notificationPrefs').NotificationPreferences, 'updatedAtIso'>
): Promise<
  | { ok: true; data: import('../src/utils/notificationPrefs').NotificationPreferences }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch('/api/erp/preferences/notifications', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify(prefs),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: import('../src/utils/notificationPrefs').NotificationPreferences;
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data) {
      return { ok: false, message: json?.message || 'Не вдалося зберегти налаштування сповіщень.' };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, message: 'Помилка мережі при збереженні налаштувань.' };
  }
}

export async function fetchLocalePrefFromServer(): Promise<
  import('../src/utils/i18n').AppLocale | null
> {
  try {
    const res = await fetch('/api/erp/preferences/locale', {
      method: 'GET',
      credentials: 'same-origin',
      headers: getAuthHeaders(false),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: { locale?: import('../src/utils/i18n').AppLocale } | null;
    }>(res);
    if (!res.ok || !json?.ok || !json.data?.locale) return null;
    return json.data.locale;
  } catch {
    return null;
  }
}

export async function saveLocalePrefOnServer(
  locale: import('../src/utils/i18n').AppLocale
): Promise<
  | { ok: true; locale: import('../src/utils/i18n').AppLocale }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch('/api/erp/preferences/locale', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: getAuthHeaders(true),
      body: JSON.stringify({ locale }),
    });
    const json = await safeParseJson<{
      ok?: boolean;
      data?: { locale?: import('../src/utils/i18n').AppLocale };
      message?: string;
    }>(res);
    if (!res.ok || !json?.ok || !json.data?.locale) {
      return { ok: false, message: json?.message || 'Не вдалося зберегти мову інтерфейсу.' };
    }
    return { ok: true, locale: json.data.locale };
  } catch {
    return { ok: false, message: 'Помилка мережі при збереженні мови.' };
  }
}





