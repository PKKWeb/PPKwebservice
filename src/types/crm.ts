export type NavScreenId =
  | 'home'
  | 'orders'
  | 'transfers'
  | 'chats'
  | 'clients'
  | 'products'
  | 'warehouse'
  | 'pos'
  | 'discounts'
  | 'finance'
  | 'staff'
  | 'vault'
  | 'tasks'
  | 'assistant'
  | 'errors'
  | 'trash'
  | 'settings';

export type DashboardPeriod = 'today' | 'week' | 'month' | 'quarter' | 'year';

export type OrderStage =
  | 'new'
  | 'invoice'
  | 'awaiting_payment'
  | 'picking'
  | 'shipped_outlet'
  | 'shipped_np'
  | 'shipped_courier'
  | 'ready_warehouse'
  | 'ready_pickup'
  | 'delivered'
  | 'defect'
  | 'cancelled';

export type PaymentStatus = 'unpaid' | 'paid' | 'debt';

export type ProductUnit = 'л' | 'кг' | '50 г' | 'шт' | 'уп';

export type ProductCategory =
  | 'Пиво розливне'
  | 'Пиво пляшкове'
  | 'Чипси'
  | 'М’ясні снеки'
  | 'Риба'
  | 'Горіхи та сухарики';

export type ProductTaxCategory =
  | 'excise_beer'
  | 'excise_cider'
  | 'non_excise_snacks'
  | 'non_excise_tare'
  | 'prohibited_strong_alcohol';

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  unit: ProductUnit;
  packDescription: string;
  packSize: number;
  price: number;
  costPrice: number;
  code1C: string;
  barcode: string;
  /** 10-значний код УКТ ЗЕД (обов’язковий у фіскальному чеку для підакцизних товарів) */
  uktzedCode?: string;
  /** Чи підлягає товар 5% роздрібному акцизу (пиво 2203, сидр 2206) */
  isExcise?: boolean;
  taxCategory?: ProductTaxCategory;
  zone: string;
  minStock: number;
  stockWarehouse: number;
  stockCenter: number;
  stockPrivoz: number;
  stockTairova: number;
  daysWithoutMove?: number;
}

export interface OrderLine {
  productId: string;
  productName: string;
  qty: number;
  unit: ProductUnit;
  price: number;
}

export interface OrderComment {
  id: string;
  author: string;
  isClientRequest?: boolean;
  text: string;
  timestamp: string;
}

export interface Order {
  id: string;
  number: string;
  date: string;
  isoDate?: string;
  readinessDate: string;
  clientId: string;
  clientName: string;
  stage: OrderStage;
  progress: number;
  amount: number;
  debtAmount: number;
  paymentStatus: PaymentStatus;
  ttn?: string;
  source: 'Telegram' | 'Instagram' | 'Viber' | 'WhatsApp' | 'Сайт (форма)';
  deliveryMethod: 'Кур’єр' | 'Нова Пошта' | 'Самовивіз';
  city: string;
  address: string;
  recipient: string;
  phone: string;
  tags: string[];
  highlighted?: boolean;
  lines: OrderLine[];
  comments: OrderComment[];
  warehouseSteps: {
    checkCount: number;
    pickCount: number;
    packingDone: boolean;
  };
}

export type LeadStage = 'new' | 'in_progress' | 'quote_sent' | 'thinking' | 'postponed' | 'won' | 'lost';

export interface Lead {
  id: string;
  channel: 'WhatsApp' | 'Сайт (форма)' | 'Instagram' | 'Telegram' | 'Viber';
  date: string;
  isoDate?: string;
  clientName: string;
  phone: string;
  need: string;
  stage: LeadStage;
  tasksCount: number;
  overdueTasksCount?: number;
  callbackDate?: string;
  estimatedAmount: number;
}

export type StoreTransferStage = 'requested' | 'packing' | 'in_transit' | 'received';

export interface StoreTransferItem {
  id: string;
  productId: string;
  productName: string;
  qty: number;
  unit: ProductUnit;
  uktzedCode?: string;
  isExcise?: boolean;
  costPriceUnit?: number;
}

export interface StoreTransfer {
  id: string;
  number: string;
  date: string;
  isoDate?: string;
  fromOutlet: RetailOutlet;
  toOutlet: RetailOutlet;
  stage: StoreTransferStage;
  requestedBy: string;
  courier: string;
  items: StoreTransferItem[];
  note?: string;
  urgent?: boolean;
  stockApplied?: boolean;
  /** Юридичний контур ФОП (має збігатися для внутрішнього переміщення) */
  fopRnokpp?: string;
  /** Посилання на первинну видаткову накладну постачальника (Наказ Мінфіну № 496) */
  originSupplierDocRef?: string;
  /** Підтвердження бухгалтером для Реєстру № 496 */
  accountantVerified?: boolean;
  accountantVerifiedBy?: string;
  accountantVerifiedAtIso?: string;
  discrepancyNote?: string;
}

export type ChatMessageDeliveryStatus = 'sent' | 'delivered' | 'read';

export type ChatPresenceActivity = 'idle' | 'typing' | 'sending_file' | 'sending_media';

export interface ChatAttachment {
  type: 'file' | 'media';
  name: string;
  meta: string;
  caption?: string;
  mediaKind?: 'photo' | 'video';
}

export interface ChatMessage {
  id: string;
  sender: 'client' | 'manager';
  text: string;
  time: string;
  dateGroup: string;
  read: boolean;
  status?: ChatMessageDeliveryStatus;
  edited?: boolean;
  attachment?: ChatAttachment;
}

export interface ChatThread {
  id: string;
  clientName: string;
  initials: string;
  avatarColor: string;
  channel: 'Telegram' | 'Instagram' | 'WhatsApp' | 'Viber' | 'Email' | 'Site';
  phone: string;
  telegramHandle?: string;
  employeeId?: string;
  employeeClassLabel?: string;
  isTeamThread?: boolean;
  online?: boolean;
  lastSeenText?: string;
  activity?: ChatPresenceActivity;
  lastMessage: string;
  lastTime: string;
  unreadCount: number;
  linkedClientId?: string;
  linkedLeadId?: string;
  autoReplyToChat: boolean;
  messages: ChatMessage[];
}

export interface Client {
  id: string;
  name: string;
  type: 'VIP-картка' | 'Постійний гість' | 'Клуб лояльності' | 'Передзамовлення';
  loyaltyCard: string;
  contactName: string;
  phone: string;
  email: string;
  telegram: string;
  city: string;
  address: string;
  preferredOutlet: RetailOutlet;
  ordersCount: number;
  totalRevenue: number;
  totalProfit: number;
  avgCheck: number;
  debt: number;
  firstOrderDate: string;
  lastOrderDate: string;
  comment: string;
}

export type ShipmentStage = 'new' | 'picking' | 'shipped' | 'accepted';

export interface PickingItem {
  id: string;
  productId: string;
  productName: string;
  location: string;
  packingInstruction: string;
  qty: number;
  unit: ProductUnit;
  checked: boolean;
  lowStockWarning?: string;
}

export interface WarehouseShipment {
  id: string;
  number: string;
  outlet: 'Точка «Таїрова»' | 'Точка «Центр»' | 'Точка «Привоз»';
  outletShort: string;
  stage: ShipmentStage;
  summary: string;
  totalMetric: string;
  items: PickingItem[];
}

export interface WarehouseReceipt {
  id: string;
  number: string;
  date: string;
  isoDate?: string;
  supplier: string;
  itemsSummary: string;
  amount: number;
  status: 'Проведено' | 'Очікується';
}

export interface PosCartItem {
  productId: string;
  name: string;
  unit: ProductUnit;
  price: number;
  qty: number;
  originalPrice?: number;
  discountPercent?: number;
  discountRuleId?: string;
  discountRuleTitle?: string;
}

export type PosPaymentMethod = 'Готівка' | 'Картка' | 'Комбінована';

export interface PosReceipt {
  id: string;
  receiptId?: string;
  transactionId?: string;
  invoiceId?: string;
  authCode?: string;
  source?: 'pos' | 'simsales';
  number: number;
  outlet: string;
  date: string;
  isoDate?: string;
  time: string;
  items: PosCartItem[];
  total: number;
  paymentMethod: PosPaymentMethod;
  /** Для комбінованої оплати: частка готівкою та карткою */
  splitCashAmount?: number;
  splitCardAmount?: number;
  exportedTo1C: boolean;
  offlineSaved: boolean;
  /** Статус синхронізації з сервером / ПРРО */
  syncStatus?: 'synced' | 'pending' | 'failed';
  syncError?: string;
  /** Фіскальний номер чека ПРРО */
  fiscalNumber?: string;
  /** Виділений 5% роздрібний акциз у чеку */
  exciseTax5Amount?: number;
  /** Чи є операцією повернення */
  isReturn?: boolean;
  /** Посилання на вихідний чек продажу для повернення */
  returnOfReceiptId?: string;
  returnOfReceiptNumber?: number;
  returnReason?: string;
  /** Ознака наявності акта про повернення (> 100 грн) */
  returnActNumber?: string;
  /** Застосований дисконт (картка / штрихкод / телефон) */
  discountCardNumber?: string;
  discountCardHolder?: string;
  discountLookupType?: DiscountIdentificationMode;
  discountTotalUah?: number;
  /** Реквізити банківського POS-терміналу та ПРРО Вчасно.Каса */
  rrn?: string;
  cardMask?: string;
  paySystem?: string;
  terminalId?: string;
  bankId?: string;
  bankName?: string;
  fiscalQrUrl?: string;
  fiscalTag?: string;
  prroMode?: VchasnoDmMode;
}

export type VchasnoDmMode = 'live' | 'emulator';
export type VchasnoEmulatorScenario = 'approve' | 'decline' | 'timeout';

export interface VchasnoPrintDocsConfig {
  receipts: boolean;
  terminalSlips: boolean;
  reports: boolean;
  cashOps: boolean;
}

export interface VchasnoDeviceInfo {
  id: string;
  name: string;
  type: 'printer' | 'terminal' | 'prro' | 'other';
  active: boolean;
  rawType?: string;
}

export interface VchasnoDeviceListResult {
  ok: boolean;
  devices: VchasnoDeviceInfo[];
  errorKind?: VchasnoErrorKind;
  errorMessage?: string;
}

export interface VchasnoOutletConfig {
  outlet: RetailOutlet;
  enabled: boolean;
  mode: VchasnoDmMode;
  baseUrl: string;
  prroDeviceName: string;
  terminalDeviceName: string;
  useTerminal: boolean;
  merchantId: string;
  terminalTimeoutSec: number;
  defaultTaxGroup: number;
  exciseTaxGroup: number;
  emulatorScenario: VchasnoEmulatorScenario;
  autoPrintEnabled: boolean;
  printerDeviceName: string;
  printDocs: VchasnoPrintDocsConfig;
}

export type VchasnoErrorKind =
  | 'invalid_url'
  | 'cors_or_mixed_content'
  | 'network_unreachable'
  | 'timeout'
  | 'aborted'
  | 'terminal_declined'
  | 'fiscal_error';

export interface VchasnoTerminalPayResult {
  ok: boolean;
  errorKind?: VchasnoErrorKind;
  errorMessage?: string;
  resCode: number;
  rrn?: string;
  authCode?: string;
  cardMask?: string;
  paySystem?: string;
  terminalId?: string;
  bankId?: string;
  bankName?: string;
  amountUah: number;
  tag: string;
  mode: VchasnoDmMode;
  printed?: boolean;
  printWarning?: string;
}

export interface VchasnoFiscalReceiptResult {
  ok: boolean;
  errorKind?: VchasnoErrorKind;
  errorMessage?: string;
  resCode: number;
  fiscalNumber?: string;
  fiscalQrUrl?: string;
  shiftNumber?: string;
  docTimeIso?: string;
  tag: string;
  mode: VchasnoDmMode;
  printed?: boolean;
  printWarning?: string;
}

export interface VchasnoShiftStatus {
  ok: boolean;
  errorKind?: VchasnoErrorKind;
  errorMessage?: string;
  resCode: number;
  shiftOpen: boolean;
  shiftNumber?: string;
  lastDocNumber?: string;
  lastFiscalAtIso?: string;
  checkedAtIso: string;
  mode: VchasnoDmMode;
  rawSummary?: string;
}

export interface VchasnoCashOpResult {
  ok: boolean;
  errorKind?: VchasnoErrorKind;
  errorMessage?: string;
  resCode: number;
  operationType: 'cash_in' | 'cash_out';
  amountUah: number;
  fiscalNumber?: string;
  tag: string;
  mode: VchasnoDmMode;
  printed?: boolean;
  printWarning?: string;
}

export interface VchasnoXReportResult {
  ok: boolean;
  errorKind?: VchasnoErrorKind;
  errorMessage?: string;
  resCode: number;
  mode: VchasnoDmMode;
  generatedAtIso: string;
  salesCount?: number;
  returnsCount?: number;
  cashSalesGross?: number;
  cardSalesGross?: number;
  returnsCashGross?: number;
  returnsCardGross?: number;
  serviceInCash?: number;
  serviceOutCash?: number;
  cashInDrawer?: number;
  rawText?: string;
  printed?: boolean;
  printWarning?: string;
}

export interface VchasnoZReportResult {
  ok: boolean;
  errorKind?: VchasnoErrorKind;
  errorMessage?: string;
  resCode: number;
  fiscalZNumber?: string;
  shiftNumber?: string;
  closedAtIso: string;
  mode: VchasnoDmMode;
  tag: string;
  printed?: boolean;
  printWarning?: string;
}

export interface FinanceOperation {
  id: string;
  receiptId?: string | null;
  transactionId?: string;
  invoiceId?: string;
  authCode?: string;
  terminalStatus?: 'APPROVED' | 'DECLINED' | 'CASH' | 'MANUAL';
  source?: 'pos' | 'simsales' | 'erp';
  outlet?: string;
  date: string;
  isoDate?: string;
  document: string;
  counterparty: string;
  type: 'Дохід' | 'Витрата';
  method: 'Готівка' | 'Картка' | 'Рахунок' | 'Комбінована';
  amount: number;
  exported1C: boolean;
}

export type TaskPriority = 'high' | 'medium' | 'low';

export type RetailOutlet = 'Точка «Центр»' | 'Точка «Таїрова»' | 'Точка «Привоз»';

export type WorkLocation =
  | RetailOutlet
  | 'Головний склад'
  | 'Офіс · Усі точки';

export interface CrmTask {
  id: string;
  title: string;
  quote?: string;
  clientName: string;
  tag: string;
  dueLabel: string;
  dueDateIso?: string;
  dueTime?: string;
  isOverdue: boolean;
  isToday: boolean;
  isManual: boolean;
  priority: TaskPriority;
  completed: boolean;
  groupClient?: string;
  location: WorkLocation;
  assignedBy: string;
  assignedByRole: 'Керівник' | 'Самостійно' | 'Система';
  assigneeEmployeeId?: string;
  assigneeName?: string;
}

export interface ErpActivityLogEntry {
  logId: string;
  receiptId: string | null;
  transactionId: string | null;
  shiftId: string | null;
  outletId: string | null;
  employeeId: string | null;
  actorType: string;
  actorId: string;
  eventType: string;
  summary: string;
  createdAtIso: string;
}

export interface AssistantEnvironmentContextSnapshot {
  generatedAtIso: string;
  databaseConnected: boolean;
  catalogTotalSkus: number;
  catalogWeighted50gCount: number;
  receiptsCount: number;
  receiptsTotalUah: number;
  transactionsCount: number;
  approvedTransactionsCount: number;
  declinedTransactionsCount: number;
  cashTotalUah: number;
  cardTotalUah: number;
  outlets: Array<{
    outletId: string;
    name: string;
    receiptsCount: number;
    totalUah: number;
  }>;
  recentLogs: Array<{
    logId: string;
    eventType: string;
    summary: string;
    createdAtIso: string;
  }>;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  table?: {
    headers: string[];
    rows: string[][];
  };
  note?: string;
  clientQuote?: string;
  footerAction?: string;
  model?: string;
}

export interface AssistantConversation {
  id: string;
  title: string;
  preview: string;
  time: string;
  status: 'open' | 'closed';
  messages: AssistantMessage[];
}

export interface AutomationRule {
  id: string;
  category: string;
  title: string;
  preparesText: boolean;
  whenText: string;
  actionText: string;
  templateName: string;
  enabled: boolean;
}

export type EmployeeClassId =
  | 'owner'
  | 'manager'
  | 'warehouse_keeper'
  | 'cashier'
  | 'accountant';

export interface EmployeeClassDefinition {
  id: EmployeeClassId;
  name: string;
  shortName: string;
  badgeColor: string;
  description: string;
  accessSummary: string;
  allowedScreens: NavScreenId[];
  permissions: string[];
  restrictedAreas: string[];
}

export interface UserProfile {
  employeeId: string;
  classId: EmployeeClassId;
  fullName: string;
  displayName: string;
  initial: string;
  position: string;
  department: string;
  accessLevel: string;
  email: string;
  phone: string;
  telegram: string;
  telegramThreadId: string;
  city: string;
  birthDate: string;
  hireDate: string;
  workSchedule: string;
  primaryOutlet: string;
  assignedOutlet?: RetailOutlet;
  shiftStatus: 'На зміні' | 'У виїзді' | 'Поза офісом';
  telegramAlerts: boolean;
  /** Індивідуальні умови оплати праці: Ставка + % від кас на відпрацьованих змінах + перерахунок ставки при виконанні місячного плану */
  salaryConfig: EmployeeSalaryConfig;
}

export interface SparklineDataPoint {
  label: string;
  value: number;
  formattedValue: string;
}

export interface ClassHomeKpi {
  id: string;
  label: string;
  valueText: string;
  deltaText?: string;
  subText: string;
  isHero?: boolean;
  sparkline?: number[];
  sparklinePoints?: SparklineDataPoint[];
  tone?: 'default' | 'accent' | 'warning' | 'success';
}

export interface ClassHomeBreakdownItem {
  label: string;
  subLabel?: string;
  amountText: string;
  pct: number;
  color: string;
}

export interface ClassHomeStats {
  classId: EmployeeClassId;
  activeLocation: string;
  sectionTitle: string;
  sectionSubtitle: string;
  periodLabel: string;
  chartTitle: string;
  chartTargetScreen: NavScreenId;
  chartSummary: { label: string; valueText: string }[];
  chartBars: { label: string; value: number; isCurrent?: boolean }[];
  kpis: ClassHomeKpi[];
  panelTitle: string;
  panelSubtitle: string;
  panelTargetScreen: NavScreenId;
  panelSummaryText: string;
  breakdown: ClassHomeBreakdownItem[];
}

// ============================================================================
// FOP Group 3 (2026 Ukrainian Tax, PRRO Z-Reports, Licenses, Payroll & Audit)
// ============================================================================

export type FopTaxSystem = 'SINGLE_TAX_3_5_NO_VAT' | 'SINGLE_TAX_3_3_WITH_VAT';

export interface FopEntityConfig {
  id: string;
  legalName: string;
  rnokpp: string;
  taxSystem: FopTaxSystem;
  vatRate: number; // 0 | 20
  singleTaxRate: number; // 5 | 3
  militaryLevyRate: number; // 1
  retailExciseRate: number; // 5
  annualIncomeLimit2026: number; // 10_091_049
  priorYearToDateIncomeUah: number; // накопичений дохід попередніх місяців року для реалістичного прогресу ліміту
  esvMonthly2026: number; // 1_902.34
  esvExempt: boolean;
  acquiringFeeDefaultPct: number; // 1.5
  kvedCodes: string[];
  updatedAtIso?: string;
  updatedBy?: string;
}

export interface TradeLocationRegistry {
  id: string;
  outletName: RetailOutlet;
  address: string;
  katottgCode: string; // 19-значний КАТОТТГ для Додатка 5 акцизу
  communityName: string;
  form20OppId: string;
  areaSqm: number;
  isRemoteVillage: boolean;
  prroFiscalNumber: string;
  prroProvider: 'Checkbox' | 'Вчасно.Каса' | 'Cashalot';
  prroStatus: 'ONLINE' | 'OFFLINE' | 'SHIFT_OPEN';
  offlineHoursUsedMonth: number; // ліміт 168 год/міс
  offlineHoursCurrentSession: number; // ліміт 36 год поспіль
  alcoholLicenseNumber: string;
  alcoholLicenseValidFrom: string;
  alcoholLicenseValidTo: string;
  alcoholLicenseQuarterlyFeeUah: number; // 3 242.63 (місто) або 172.94 (село)
  alcoholLicenseNextPaymentDue: string;
  alcoholLicenseStatus: 'ACTIVE' | 'PAYMENT_DUE' | 'SUSPENDED';
}

export type ZReportReconciliationStatus = 'pending' | 'reconciled' | 'mismatch';

export interface ZReportRecord {
  id: string;
  outlet: RetailOutlet;
  fopRnokpp: string;
  katottgCode: string;
  prroFiscalNumber: string;
  fiscalZNumber: string;
  shiftDateIso: string; // YYYY-MM-DD
  openedAtIso: string;
  closedAtIso: string;
  closedByEmployeeId: string;
  closedByName: string;
  receiptsCount: number;
  returnsCount: number;
  cashSalesGross: number;
  cardTerminalGross: number;
  totalSalesGross: number;
  returnsCashGross: number;
  returnsCardGross: number;
  totalReturnsGross: number;
  /** Виторг підакцизних товарів (пиво 2203, сидр 2206) з урахуванням акцизу */
  exciseSalesGross: number;
  /** База акцизу (exciseSalesGross / 1.05) */
  exciseBaseAmount: number;
  /** Сума 5% роздрібного акцизу (exciseSalesGross - exciseSalesGross / 1.05) */
  exciseTax5Amount: number;
  /** Непідакцизні товари (снеки, риба, ПЕТ-тара) */
  nonExciseSalesGross: number;
  /** База єдиного податку та ВЗ 1% (брутто з 5% акцизом, без ПДВ якщо 3%+ПДВ) */
  singleTaxIncomeBase: number;
  vatAmount: number;
  serviceInCash: number;
  serviceOutCash: number;
  offlineModeUsed: boolean;
  offlineHoursInShift: number;
  /** 3-стороння звірка Z-звіт картка ↔ POS Batch ↔ IBAN виписка */
  reconciliationStatus: ZReportReconciliationStatus;
  bankNetCreditedAmount?: number;
  acquiringFeeAmount?: number;
  bankStatementDateIso?: string;
  reconciliationDiffUah?: number;
  reconciledBy?: string;
  reconciledAtIso?: string;
  /** WORM-захист (незмінність 5 років / 1 825 днів) */
  payloadSha256: string;
  retentionUntilIso: string;
  immutable: true;
}

export interface PayrollMonthlyCompliance {
  id: string;
  monthIso: string; // YYYY-MM
  monthLabel: string;
  employeesCount: number;
  grossPayrollTotalUah: number;
  averageSalaryUah: number;
  requiredMinAvgUah: number; // 17 294 грн (2 МЗП) або 12 970.50 (1.5 МЗП)
  pdfo18Uah: number;
  militaryLevy5Uah: number;
  esv22Uah: number;
  netPaidUah: number;
  compliant: boolean;
  unifiedReportSubmitted: boolean;
  unifiedReportDueIso: string;
}

export interface PrimaryInventoryDocument496 {
  id: string;
  docNumber: string;
  docDateIso: string;
  docType: 'SUPPLIER_INVOICE' | 'INTERNAL_TRANSFER' | 'TECH_LOSS_ACT' | 'WRITE_OFF_ACT';
  supplierOrRoute: string;
  supplierEdrpou?: string;
  outlet: string;
  hasExciseGoods: boolean;
  uktzedSummary: string;
  totalCostUah: number;
  verifiedByAccountant: boolean;
  verifiedByName?: string;
  paymentStatus: 'PAID' | 'DEFERRED' | 'INTERNAL';
  linkedTransferId?: string;
  storageKeyHint?: string;
}

export interface BeerTechLossAct {
  id: string;
  actNumber: string;
  dateIso: string;
  outlet: RetailOutlet;
  productId: string;
  productName: string;
  uktzedCode: string;
  soldLitresPeriod: number;
  lossLitres: number;
  lossPct: number;
  costAmountUah: number;
  reason: 'Промивка пивних ліній' | 'Піногасіння та заміна кег' | 'Списання прострочки';
  status: 'APPROVED' | 'PENDING_OWNER' | 'REJECTED';
  approvedBy?: string;
}

export type AuditSeverity = 'PASS' | 'WARNING' | 'CRITICAL';

export interface LegislativeAuditFinding {
  id: string;
  code: string;
  category:
    | 'УКТ ЗЕД та чеки'
    | 'Податковий ліміт ФОП'
    | 'ПРРО та Z-звіти'
    | 'Ліцензії та 20-ОПП'
    | 'Зарплата (2 МЗП)'
    | 'Облік № 496 та переміщення';
  severity: AuditSeverity;
  title: string;
  details: string;
  legalBasis: string;
  recommendation: string;
}

export interface LegislativeAuditReport {
  generatedAtIso: string;
  criticalCount: number;
  warningCount: number;
  passCount: number;
  complianceScorePct: number;
  findings: LegislativeAuditFinding[];
}

// ============================================================================
// Staff Directory, Shifts, Monthly Plans & Payroll Engine (Ставка + 5% від кас)
// ============================================================================

export interface EmployeeSalaryConfig {
  /** Базова ставка на календарний місяць (грн) */
  baseRateUah: number;
  /** Перерахована ставка на місяць у разі виконання плану (грн) */
  planBonusRateUah: number;
  /** Відсоток від загальних кас на відпрацьованих змінах (за замовчуванням 5%) */
  shiftCommissionPct: number;
  /** Чи враховувати план точки (для касирів) чи загальний план мережі (офіс/склад/керівництво) */
  planScope: 'outlet' | 'network';
  updatedAtIso?: string;
  updatedBy?: string;
}

export interface EmployeeShiftCashRecord {
  id: string;
  employeeId: string;
  outlet: RetailOutlet | 'Головний склад' | 'Офіс · Усі точки';
  monthIso: string; // YYYY-MM
  shiftDateIso: string; // YYYY-MM-DD
  /** Загальна каса на відпрацьованій зміні (готівка + термінал, грн) */
  cashRegisterTotalUah: number;
  receiptsCount: number;
  source: 'historical' | 'z_report' | 'live_pos' | 'manual';
  note?: string;
}

export interface MonthlySalesPlan {
  monthIso: string; // YYYY-MM
  monthLabel: string; // e.g. 'Грудень 2026'
  shortLabel: string; // e.g. 'Груд'
  /** Загальний план кас по всій мережі на календарний місяць (грн) */
  networkTargetCashUah: number;
  /** План кас по кожній роздрібній точці на календарний місяць (грн) */
  outletTargetsUah: Record<RetailOutlet, number>;
  /** Коли план встановлено / оновлено */
  updatedAtIso: string;
  updatedBy: string;
  note?: string;
}

export interface EmployeeMonthlyPayrollRow {
  employeeId: string;
  fullName: string;
  displayName: string;
  initial: string;
  position: string;
  classId: EmployeeClassId;
  outletLabel: string;
  assignedOutlet?: RetailOutlet;
  monthIso: string;
  monthLabel: string;
  shiftsWorkedCount: number;
  /** Сума загальних кас на відпрацьованих змінах співробітника за місяць */
  workedShiftsCashUah: number;
  /** Факт каси за контуром плану (точки або мережі) */
  planActualCashUah: number;
  /** Цільовий план (точки або мережі) */
  planTargetCashUah: number;
  planProgressPct: number;
  planAchieved: boolean;
  baseRateUah: number;
  planBonusRateUah: number;
  /** Фактично застосована ставка (перерахована при виконанні плану або базова) */
  appliedRateUah: number;
  /** Доплата за перерахунком ставки при виконанні плану (appliedRateUah - baseRateUah) */
  planRecalcDeltaUah: number;
  shiftCommissionPct: number;
  /** 5% (або індивідуальний %) від загальних кас на відпрацьованих змінах */
  commissionAmountUah: number;
  /** Нараховано всього за календарний місяць (Ставка + % від кас) */
  totalSalaryUah: number;
  /** Орієнтовно на руки після ПДФО 18% та ВЗ 5% (для довідки ФОП-3 2026) */
  estimatedNetUah: number;
  /** Чи виконує ФОП-критерій 2 МЗП (17 294 грн) */
  meets2Mzp2026: boolean;
  /** Чи враховані живі чеки поточної відкритої зміни */
  includesLivePos: boolean;
}

export interface EmployeeSalaryHistoryPoint {
  monthIso: string;
  monthLabel: string;
  shortLabel: string;
  shiftsWorkedCount: number;
  workedShiftsCashUah: number;
  appliedRateUah: number;
  baseRateUah: number;
  planBonusRateUah: number;
  planRecalcDeltaUah: number;
  commissionAmountUah: number;
  totalSalaryUah: number;
  planAchieved: boolean;
  planProgressPct: number;
  planActualCashUah: number;
  planTargetCashUah: number;
  isCurrent: boolean;
}

// ============================================================================
// Company Document Vault (Cloudflare R2 WORM + PostgreSQL Catalog)
// ============================================================================

export type VaultDocCategory =
  | 'license'
  | 'z_report'
  | 'tax_report'
  | 'primary_496'
  | 'transfer'
  | 'bank'
  | 'hr'
  | 'operational';

export type VaultLocationId = 'office' | 'warehouse' | 'center' | 'tairova' | 'privoz';

export type VaultVerificationStatus =
  | 'uploaded'
  | 'verified_by_accountant'
  | 'approved_by_owner'
  | 'rejected';

export type VaultOcrStatus = 'not_required' | 'pending' | 'completed' | 'failed';

export type VaultAuditAction =
  | 'upload'
  | 'view_presigned'
  | 'download'
  | 'verify'
  | 'ocr_extract'
  | 'bundle_export'
  | 'retention_extend';

export interface VaultEntityLink {
  entityType:
    | 'z_report'
    | 'transfer'
    | 'shipment'
    | 'order'
    | 'license'
    | 'employee'
    | 'tax_period'
    | 'receipt';
  entityId: string;
  relationRole: 'primary' | 'origin_supplier_invoice' | 'kep_signature' | 'discrepancy_photo';
}

export interface VaultOcrExtractedData {
  documentNumber?: string;
  documentDateIso?: string;
  counterpartyName?: string;
  counterpartyEdrpou?: string;
  amountUah?: number;
  uktzedCodes: string[];
  hasExciseGoods: boolean;
  confidencePct: number;
  engine: 'gemini_vision' | 'xml_parser' | 'filename_heuristic';
  modelUsed?: string;
  fallbackReason?: string;
  errorMessage?: string;
  appliedToDocument?: boolean;
  extractedAtIso: string;
  rawSummary: string;
}

export interface VaultDocumentRecord {
  id: string;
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
  storageBucket: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  sha256Checksum: string;
  isWormLocked: boolean;
  wormLockMode: 'COMPLIANCE' | 'GOVERNANCE' | 'NONE';
  retentionUntilIso: string;
  verificationStatus: VaultVerificationStatus;
  ocrStatus: VaultOcrStatus;
  ocrText?: string;
  ocrExtracted?: VaultOcrExtractedData;
  ocrError?: string;
  tags: string[];
  uploadedByEmpId: string;
  uploadedByName?: string;
  verifiedByEmpId?: string;
  verifiedByName?: string;
  entityLinks: VaultEntityLink[];
  createdAtIso: string;
  archivedAtIso?: string;
}

export interface VaultAuditLogEntry {
  id: string;
  documentId: string;
  actorEmployeeId: string;
  actorName?: string;
  actorClassId: EmployeeClassId;
  action: VaultAuditAction;
  ipAddress?: string;
  details?: string;
  createdAtIso: string;
}

export interface VaultStatusInfo {
  storageMode: 'cloudflare_r2' | 'local_preview';
  r2Configured: boolean;
  r2Reachable: boolean;
  wormBucket: string;
  operationalBucket: string;
  wormLockMode: string;
  postgresConfigured: boolean;
  postgresReachable: boolean;
  totalDocuments: number;
  wormLockedCount: number;
  verifiedCount: number;
  ocrCompletedCount: number;
  stage1Ready: boolean;
  stage2PrepReady: boolean;
  ocrAiEnabled: boolean;
  lastError?: string;
  bucketAutoCreated?: boolean;
  operationalBucketReady?: boolean;
  pendingOwnerVerifications?: number;
  writeSubfolder?: string;
}

export interface VaultBucketEnsureResult {
  configured: boolean;
  wormBucket: string;
  operationalBucket: string;
  wormReady: boolean;
  wormCreated: boolean;
  operationalReady: boolean;
  operationalCreated: boolean;
  syncResult?: VaultSyncR2Result;
  errors: string[];
}

export interface VaultVerificationRequest {
  id: string;
  documentId: string;
  docCategory: VaultDocCategory;
  docSubtype: string;
  docTitle: string;
  documentNumber?: string;
  documentDateIso: string;
  locationId: VaultLocationId;
  amountUah?: number;
  storageKey: string;
  r2Written: boolean;
  r2Error?: string;
  source: 'pos' | 'z_report' | 'transfer' | 'upload' | 'simsales';
  requestedByEmpId: string;
  requestedByName: string;
  requestedByClassId: EmployeeClassId;
  note?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAtIso: string;
  resolvedAtIso?: string;
  resolvedByEmpId?: string;
  resolvedByName?: string;
}

export interface DpsBundleChecklistItem {
  category: VaultDocCategory;
  label: string;
  requiredCount: number;
  foundCount: number;
  ready: boolean;
}

export interface VaultFolderSummary {
  folderPrefix: string;
  label: string;
  category: VaultDocCategory | 'system';
  bucketKind: 'worm' | 'operational';
  filesCount: number;
  totalBytes: number;
  wormLockedCount: number;
  manifestKey: string;
  logPrefix: string;
  recentLogsCount: number;
  lastActivityAtIso?: string;
  r2Synced: boolean;
  sampleKeys: string[];
}

export interface VaultSyncR2Result {
  storageMode: 'cloudflare_r2' | 'local_preview';
  uploaded: number;
  alreadyExists: number;
  failed: number;
  manifestsWritten: number;
  logsWritten: number;
  folderCount: number;
  syncedAtIso: string;
  logKey: string;
  errors: string[];
}

// ============================================================================
// Дисконтна система (картки, штрихкоди, телефон, категорії товарів і точки)
// ============================================================================

export type DiscountIdentificationMode = 'card' | 'barcode' | 'phone';

export interface DiscountOutletConfig {
  id: string;
  outletName: string;
  address?: string;
  enabled: boolean;
  createdAtIso: string;
  createdBy: string;
}

export interface OutletDiscountRule {
  id: string;
  outletId: string;
  outletName: string;
  title: string;
  discountPercent: number;
  categories: ProductCategory[];
  identificationModes: DiscountIdentificationMode[];
  minReceiptAmountUah: number;
  validFromIso?: string;
  validToIso?: string;
  conditionsText?: string;
  enabled: boolean;
  createdBy: string;
  updatedAtIso: string;
}

export interface DiscountCardRecord {
  id: string;
  clientId?: string;
  holderName: string;
  phone: string;
  cardNumber: string;
  barcode: string;
  tierLabel: string;
  preferredOutlet?: string;
  active: boolean;
  issuedAtIso: string;
}

export interface DiscountSystemState {
  outlets: DiscountOutletConfig[];
  rules: OutletDiscountRule[];
  cards: DiscountCardRecord[];
}

export interface CartDiscountEvaluation {
  matchedCard: DiscountCardRecord | null;
  matchedBy: DiscountIdentificationMode | null;
  outletConfigured: boolean;
  outletEnabled: boolean;
  subtotalBeforeDiscount: number;
  discountTotalUah: number;
  finalTotal: number;
  appliedRules: OutletDiscountRule[];
  ineligibleReasons: string[];
  discountedItems: PosCartItem[];
}

export type TrashItemEntityType = 'order' | 'task' | 'transfer' | 'shipment';

export interface TrashItemRecord {
  id: string;
  entityType: TrashItemEntityType;
  entityId: string;
  title: string;
  subtitle: string;
  deletedAtIso: string;
  deletedBy: string;
  payload: Order | CrmTask | StoreTransfer | WarehouseShipment;
}

export interface Supplier {
  id: string;
  name: string;
  edrpou: string;
  contactName: string;
  phone: string;
  email: string;
  category: string;
  paymentTerms: string;
  notes?: string;
  active: boolean;
  createdAtIso: string;
}

export interface SystemErrorEntry {
  id: string;
  source: 'pos_sync' | 'telegram' | 'vault_r2' | 'catalog' | 'finance_1c' | 'runtime' | 'integration';
  severity: 'error' | 'warning' | 'info';
  title: string;
  message: string;
  timestampIso: string;
  resolved?: boolean;
}

export type BankStatementFormat = 'monobank' | 'privatbank' | 'pumb' | 'generic_iban';

export interface BankStatementRow {
  id: string;
  dateIso: string;
  amountUah: number;
  feeUah: number;
  grossAmountUah: number;
  description: string;
  counterparty?: string;
  detectedFormat: BankStatementFormat;
}

export interface OneCExchangeLogEntry {
  id: string;
  direction: 'export' | 'import';
  fileName: string;
  recordsCount: number;
  totalAmountUah: number;
  timestampIso: string;
  actor: string;
  status: 'ok' | 'warning' | 'error';
  note?: string;
}
