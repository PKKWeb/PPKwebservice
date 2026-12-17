export type NavScreenId =
  | 'home'
  | 'orders'
  | 'leads'
  | 'chats'
  | 'clients'
  | 'products'
  | 'warehouse'
  | 'pos'
  | 'finance'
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
}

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
  paymentMethod: 'Готівка' | 'Картка';
  exportedTo1C: boolean;
  offlineSaved: boolean;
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
  method: 'Готівка' | 'Картка' | 'Рахунок';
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


