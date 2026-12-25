import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Settings as SettingsIcon,
  GitBranch,
  BookOpen,
  PenTool,
  Tag,
  MessageSquare,
  Sparkles,
  Building2,
  Globe,
  Instagram,
  ShieldCheck,
  Users,
  Plus,
  Send,
  Pencil,
  X,
  Check,
  Lock,
  ArrowLeft,
  ChevronRight,
  Bell,
  Volume2,
  VolumeX,
  CheckCircle2,
  Smartphone,
  CreditCard,
} from 'lucide-react';
import type {
  AutomationRule,
  EmployeeClassDefinition,
  EmployeeClassId,
  NavScreenId,
  UserProfile,
} from '../types/crm';
import { EMPLOYEE_CLASS_ORDER } from '../data/employeesData';
import { MobileHeaderButton } from '../components/Sidebar';
import { changePasswordOnServer } from '../../security/clientAuth';
import { useConfirm } from '../components/ConfirmDialog';
import {
  DEFAULT_NOTIFICATION_PREFS,
  getBrowserNotificationPermission,
  isValidHHMM,
  playNotificationChime,
  requestBrowserNotificationPermission,
  sendBrowserNotification,
  type BrowserNotificationPermissionState,
  type NotificationPreferences,
} from '../utils/notificationPrefs';
import { useLocale } from '../contexts/LocaleContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { VchasnoPrroSettingsPanel } from '../components/settings/VchasnoPrroSettingsPanel';

interface SettingsScreenProps {
  rules: AutomationRule[];
  masterEnabled: boolean;
  onToggleMaster: () => void;
  onToggleRule: (ruleId: string) => void;
  onAddRule: (rule: AutomationRule) => void;
  onOpenMobileMenu: () => void;
  userRoleSummary?: string;
  employees: UserProfile[];
  activeEmployeeId: string;
  classesMap: Record<EmployeeClassId, EmployeeClassDefinition>;
  onToggleClassScreen: (classId: EmployeeClassId, screen: NavScreenId) => void;
  onSwitchEmployee: (employeeId: string) => void;
  onOpenEmployeeChat: (threadId: string) => void;
  passwordRequired?: boolean;
  productsCount?: number;
  canResetErpData?: boolean;
  onResetErpData?: () => Promise<void>;
  notificationPrefs?: NotificationPreferences;
  onSaveNotificationPrefs?: (
    next: Omit<NotificationPreferences, 'updatedAtIso'>
  ) => Promise<{ ok: boolean; message: string; data?: NotificationPreferences }>;
}

const SETTINGS_MENU = [
  { id: 'classes', label: 'Класи і права', icon: Users },
  { id: 'automations', label: 'Автоматизації', icon: Sparkles },
  { id: 'general', label: 'Загальні', icon: SettingsIcon },
  { id: 'stages', label: 'Етапи замовлень', icon: GitBranch },
  { id: 'directories', label: 'Довідники', icon: BookOpen },
  { id: 'fields', label: 'Додаткові поля', icon: PenTool },
  { id: 'tags', label: 'Теги', icon: Tag },
  { id: 'templates', label: 'Шаблони повідомлень', icon: MessageSquare },
  { id: 'company', label: 'Наша компанія', icon: Building2 },
  { id: 'widget', label: 'Віджет', icon: Globe },
  { id: 'social', label: 'Instagram / Facebook', icon: Instagram },
  { id: 'prro', label: 'ПРРО (Вчасно.Каса)', icon: CreditCard },
  { id: 'security', label: 'Безпека входу', icon: ShieldCheck },
];

const AUTO_CATEGORIES = [
  { label: 'Повідомлення клієнтам', count: 9 },
  { label: 'Переміщення точок', count: 1 },
  { label: 'Замовлення і етапи', count: 3 },
  { label: 'Оплати', count: 3 },
  { label: 'Доставка', count: 1 },
  { label: 'Задачі й нагадування', count: 3 },
  { label: 'Сповіщення власнику', count: 1 },
  { label: 'Службові / фон', count: 2 },
];

const ALL_SCREEN_OPTIONS: { id: NavScreenId; label: string }[] = [
  { id: 'home', label: 'Головна' },
  { id: 'orders', label: 'Замовлення' },
  { id: 'transfers', label: 'Переміщення' },
  { id: 'chats', label: 'Чати (TG)' },
  { id: 'clients', label: 'Клієнти' },
  { id: 'products', label: 'Товари' },
  { id: 'warehouse', label: 'Склад' },
  { id: 'pos', label: 'Каса' },
  { id: 'discounts', label: 'Дисконти (Власник/Керівник)' },
  { id: 'finance', label: 'Фінанси' },
  { id: 'vault', label: 'Е-Архів (R2)' },
  { id: 'staff', label: 'Персонал' },
  { id: 'tasks', label: 'Задачі' },
  { id: 'assistant', label: 'Асистент' },
  { id: 'errors', label: 'Помилки' },
  { id: 'trash', label: 'Кошик' },
  { id: 'settings', label: 'Налаштування' },
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  rules,
  masterEnabled,
  onToggleMaster,
  onToggleRule,
  onAddRule,
  onOpenMobileMenu,
  userRoleSummary = 'Даніїл · Власник',
  employees,
  activeEmployeeId,
  classesMap,
  onToggleClassScreen,
  onSwitchEmployee,
  onOpenEmployeeChat,
  passwordRequired = false,
  productsCount = 0,
  canResetErpData = false,
  onResetErpData,
  notificationPrefs,
  onSaveNotificationPrefs,
}) => {
  const confirm = useConfirm();
  const { locale, setLocale, saveStatus: localeSaveStatus, t } = useLocale();
  const { isInstalled } = usePWAInstall();
  const [activeSection, setActiveSection] = useState('classes');
  const [mobilePanel, setMobilePanel] = useState<'list' | 'detail'>('list');
  const [activeAutoCat, setActiveAutoCat] = useState('Повідомлення клієнтам');
  const [showAddRuleModal, setShowAddRuleModal] = useState(false);

  const [newRuleTitle, setNewRuleTitle] = useState('');
  const [newRuleWhen, setNewRuleWhen] = useState('Замовлення перейшло на етап «Доставлено»');
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdStatus, setPwdStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [pwdSaving, setPwdSaving] = useState(false);
  const [resettingData, setResettingData] = useState(false);
  const [notifDraft, setNotifDraft] = useState<NotificationPreferences>(
    () => notificationPrefs ?? { ...DEFAULT_NOTIFICATION_PREFS }
  );
  const [notifPermission, setNotifPermission] = useState<BrowserNotificationPermissionState>(() =>
    getBrowserNotificationPermission()
  );
  const [notifSaving, setNotifSaving] = useState(false);
  const [notifStatus, setNotifStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const rootRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (notificationPrefs) {
      setNotifDraft(notificationPrefs);
    }
  }, [notificationPrefs]);

  const handleRequestPushPermission = async () => {
    const perm = await requestBrowserNotificationPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      setNotifDraft((prev) => ({ ...prev, browserPushEnabled: true }));
      setNotifStatus({ ok: true, text: 'Дозвіл на браузерні сповіщення надано. Не забудьте зберегти.' });
    } else if (perm === 'denied') {
      setNotifDraft((prev) => ({ ...prev, browserPushEnabled: false }));
      setNotifStatus({ ok: false, text: 'Сповіщення заблоковано в налаштуваннях браузера.' });
    } else if (perm === 'unsupported') {
      setNotifStatus({ ok: false, text: 'Цей браузер не підтримує Web Notifications API.' });
    }
  };

  const handleSaveNotifPrefs = async () => {
    setNotifStatus(null);
    if (notifDraft.quietHoursEnabled) {
      if (!isValidHHMM(notifDraft.quietStart) || !isValidHHMM(notifDraft.quietEnd)) {
        setNotifStatus({
          ok: false,
          text: 'Вкажіть коректний час тихих годин у форматі HH:MM (наприклад, 20:00 та 08:00).',
        });
        return;
      }
    }
    const payload = {
      browserPushEnabled: notifDraft.browserPushEnabled,
      soundEnabled: notifDraft.soundEnabled,
      soundVolume: Math.max(0, Math.min(100, Math.round(notifDraft.soundVolume))),
      quietHoursEnabled: notifDraft.quietHoursEnabled,
      quietStart: notifDraft.quietStart.trim(),
      quietEnd: notifDraft.quietEnd.trim(),
      notifyNewOrder: notifDraft.notifyNewOrder,
      notifyChatMessage: notifDraft.notifyChatMessage,
      notifySystemError: notifDraft.notifySystemError,
      notifyDailyReport: notifDraft.notifyDailyReport,
      syncTelegramStock: notifDraft.syncTelegramStock,
      offlineReceiptCache: notifDraft.offlineReceiptCache,
    };
    setNotifSaving(true);
    try {
      if (onSaveNotificationPrefs) {
        const res = await onSaveNotificationPrefs(payload);
        setNotifStatus({ ok: res.ok, text: res.message });
      } else {
        setNotifStatus({ ok: true, text: 'Параметри сповіщень оновлено.' });
      }
    } finally {
      setNotifSaving(false);
    }
  };

  const activeMenuItem = SETTINGS_MENU.find((m) => m.id === activeSection) ?? SETTINGS_MENU[0];
  const ActiveSectionIcon = activeMenuItem?.icon;

  const scrollContainerToTop = () => {
    const scrollParent = rootRef.current?.closest('[data-testid="main-scroll-body"]');
    if (scrollParent) {
      scrollParent.scrollTop = 0;
    }
  };

  const handleCreateRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleTitle.trim()) return;
    onAddRule({
      id: `aut-${Date.now()}`,
      category: activeAutoCat,
      title: newRuleTitle.trim(),
      preparesText: true,
      whenText: newRuleWhen,
      actionText: 'Надіслати клієнту автоматично',
      templateName: 'Подяка за замовлення',
      enabled: true,
    });
    setNewRuleTitle('');
    setShowAddRuleModal(false);
  };

  return (
    <div ref={rootRef} className="space-y-4 pb-16">
      <div
        className={`${
          mobilePanel === 'detail' ? 'hidden lg:flex' : 'flex'
        } items-center gap-3`}
      >
        <MobileHeaderButton onOpen={onOpenMobileMenu} />
        <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none text-[#12141A] dark:text-white">
          {t('settings.title')}
        </h1>
      </div>

      <div className="flex flex-col lg:flex-row gap-4 items-start">
        {/* Second Glass Menu Card (240px desktop, Step 1 list on mobile) */}
        <div
          data-testid="settings-list-panel"
          className={`${
            mobilePanel === 'list' ? 'block' : 'hidden lg:block'
          } w-full lg:w-[240px] shrink-0 glass-card rounded-[24px] p-2.5 space-y-0.5 min-w-0 overflow-hidden`}
        >
          {SETTINGS_MENU.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`settings-menu-${item.id}`}
                onClick={() => {
                  setActiveSection(item.id);
                  setMobilePanel('detail');
                  scrollContainerToTop();
                }}
                className={`w-full min-h-[44px] lg:min-h-0 lg:h-10 px-3 rounded-[14px] lg:rounded-[12px] flex items-center justify-between gap-2.5 text-[13.5px] lg:text-[13px] font-medium cursor-pointer transition-colors ${
                  active
                    ? 'bg-white/90 dark:bg-white/15 text-[#12141A] dark:text-white lg:bg-[#12141A] lg:dark:bg-white lg:text-white lg:dark:text-[#12141A]'
                    : 'text-[#4B5263] dark:text-[#C5D2E6] hover:bg-white/60 dark:hover:bg-white/10'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" strokeWidth={1.6} />
                  <span className="truncate">{item.label}</span>
                </span>
                <ChevronRight
                  className="w-4 h-4 shrink-0 lg:hidden opacity-55"
                  strokeWidth={1.75}
                />
              </button>
            );
          })}
        </div>

        {/* Right Content (Step 2 detail on mobile with Back Arrow) */}
        <div
          data-testid="settings-detail-panel"
          className={`${
            mobilePanel === 'detail' ? 'block' : 'hidden lg:block'
          } flex-1 min-w-0 space-y-4 w-full`}
        >
          <div className="lg:hidden flex items-center gap-2.5 pb-1">
            <button
              type="button"
              onClick={() => {
                setMobilePanel('list');
                scrollContainerToTop();
              }}
              aria-label="Назад до розділів налаштувань"
              data-testid="settings-mobile-back"
              className="w-9 h-9 rounded-full bg-white/85 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 border border-black/8 dark:border-white/15 inline-flex items-center justify-center text-[#12141A] dark:text-white cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2.5 min-w-0">
              {ActiveSectionIcon && (
                <span className="w-8 h-8 rounded-[10px] bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center shrink-0">
                  <ActiveSectionIcon className="w-4 h-4" strokeWidth={1.75} />
                </span>
              )}
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[#8A91A3] dark:text-[#A8B7CE] leading-none">
                  Налаштування
                </div>
                <div className="text-[16px] font-bold text-[#12141A] dark:text-white truncate mt-0.5">
                  {activeMenuItem?.label}
                </div>
              </div>
            </div>
          </div>
          {activeSection === 'classes' ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[22px] font-bold text-[#12141A] dark:text-white">
                    Класи співробітників та права доступу
                  </h2>
                  <p className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                    Кожен клас має окрему матрицю доступу, власний Telegram-профіль, асистента та індивідуальну статистику на Головній.
                  </p>
                </div>
              </div>

              <div className="space-y-3.5">
                {EMPLOYEE_CLASS_ORDER.map((classId) => {
                  const def = classesMap[classId];
                  const classEmployees = employees.filter((e) => e.classId === classId);
                  const isOwnerClass = classId === 'owner';

                  return (
                    <div
                      key={classId}
                      className="glass-card rounded-[24px] p-5 space-y-4 min-w-0 overflow-hidden"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              style={{ backgroundColor: def.badgeColor }}
                              className="w-3 h-3 rounded-full shrink-0"
                            />
                            <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">
                              {def.name}
                            </h3>
                            <span className="px-2.5 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] text-[11px] font-semibold">
                              {def.allowedScreens.length} з 17 модулів
                            </span>
                          </div>
                          <p className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9]">
                            {def.description}
                          </p>
                        </div>
                      </div>

                      {/* Assigned Employees with Telegram Profile & Switch */}
                      <div className="space-y-2">
                        <div className="text-[11.5px] font-semibold text-[#8A91A3] dark:text-[#A8B7CE]">
                          Співробітники класу ({classEmployees.length})
                        </div>
                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
                          {classEmployees.map((emp) => {
                            const isCurrent = emp.employeeId === activeEmployeeId;
                            return (
                              <div
                                key={emp.employeeId}
                                className="rounded-[16px] bg-white/85 dark:bg-white/10 border border-white dark:border-white/15 p-3 flex flex-wrap items-center justify-between gap-2.5 min-w-0"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="w-9 h-9 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-bold inline-flex items-center justify-center shrink-0">
                                    {emp.initial}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="text-[13px] font-bold text-[#12141A] dark:text-white truncate">
                                      {emp.fullName}
                                    </div>
                                    <div className="text-[11.5px] text-[#5D6475] dark:text-[#B8C5D9] truncate">
                                      {emp.assignedOutlet ? `${emp.assignedOutlet} · ` : ''}
                                      {emp.telegram} · {emp.email}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {!isCurrent && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenEmployeeChat(emp.employeeId)}
                                      className="h-8 px-2.5 rounded-full bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[11.5px] font-medium text-[#12141A] dark:text-white inline-flex items-center gap-1 cursor-pointer hover:bg-white dark:hover:bg-white/15"
                                    >
                                      <Send className="w-3 h-3 text-[#004B9B] dark:text-[#7CD4F8]" />
                                      <span>Написати</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => onSwitchEmployee(emp.employeeId)}
                                    disabled={isCurrent}
                                    className={`h-8 px-3 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                                      isCurrent
                                        ? 'bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091] cursor-default'
                                        : 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] cursor-pointer hover:opacity-90'
                                    }`}
                                  >
                                    {isCurrent ? 'Активний' : 'Увійти як клас'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Screen Access Toggles */}
                      <div className="space-y-2 pt-1 border-t border-black/5 dark:border-white/10">
                        <div className="flex items-center justify-between text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                          <span>Доступні модулі меню (натисніть щоб змінити)</span>
                          {isOwnerClass && (
                            <span className="inline-flex items-center gap-1">
                              <Lock className="w-3 h-3" />
                              Системний повний доступ
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {ALL_SCREEN_OPTIONS.map((sc) => {
                            const allowed = def.allowedScreens.includes(sc.id);
                            const locked = isOwnerClass || sc.id === 'home';
                            return (
                              <button
                                key={sc.id}
                                type="button"
                                disabled={locked}
                                onClick={async () => {
                                  const ok = await confirm({
                                    title: allowed
                                      ? `Забрати доступ до «${sc.label}»?`
                                      : `Надати доступ до «${sc.label}»?`,
                                    message: `Зміна прав доступу негайно вплине на клас «${def.name}».`,
                                    details: [
                                      `Клас: ${def.name}`,
                                      `Модуль: ${sc.label}`,
                                      `Новий стан: ${allowed ? 'Заборонено' : 'Дозволено'}`,
                                    ],
                                    confirmLabel: allowed ? 'Забрати доступ' : 'Надати доступ',
                                    cancelLabel: 'Скасувати',
                                    tone: 'warning',
                                  });
                                  if (ok) onToggleClassScreen(classId, sc.id);
                                }}
                                className={`h-7 px-2.5 rounded-full text-[11.5px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                                  allowed
                                    ? 'bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091] border border-[#3F9B5B]/25'
                                    : 'bg-black/5 dark:bg-white/10 text-[#8A91A3] dark:text-[#A8B7CE] border border-transparent'
                                } ${locked ? 'opacity-80 cursor-default' : 'cursor-pointer hover:opacity-80'}`}
                              >
                                {allowed && <Check className="w-3 h-3 shrink-0" />}
                                <span>{sc.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : activeSection === 'automations' ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[22px] font-bold text-[#12141A] dark:text-white">
                    Автоматизації
                  </h2>
                  <p className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                    Що CRM робить сама. Кожне правило можна вимкнути перемикачем ліворуч, «Змінити» — відкрити умови й дії.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAddRuleModal(true)}
                  className="h-10 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Автоматизація</span>
                </button>
              </div>

              {/* Category Chips with Counts */}
              <div className="flex flex-wrap items-center gap-2">
                {AUTO_CATEGORIES.map((cat) => {
                  const active = activeAutoCat === cat.label;
                  const realCount = rules.filter((r) => r.category === cat.label).length;
                  return (
                    <button
                      key={cat.label}
                      type="button"
                      onClick={() => setActiveAutoCat(cat.label)}
                      className={`h-8 px-3 rounded-full text-[12px] font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                        active ? 'bg-white shadow-xs text-[#12141A] font-semibold' : 'glass-card text-[#5D6475] dark:text-[#C5D2E6] hover:bg-white/90 dark:hover:bg-white/15'
                      }`}
                    >
                      <span>{cat.label}</span>
                      <span className={`px-1.5 rounded-full text-[11px] tabular-nums leading-tight ${active ? 'bg-black/8' : 'bg-black/8 dark:bg-white/15'}`}>
                        {realCount}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Glass Card: Повідомлення клієнтам (автовідправка) */}
              <div className="glass-card rounded-[24px] p-5 space-y-3 min-w-0 overflow-hidden">
                <div className="flex items-center justify-between gap-3 pb-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-[10px] bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center shrink-0">
                      <Send className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-bold text-[#12141A] dark:text-white truncate">
                        Повідомлення клієнтам (автовідправка)
                      </h3>
                      <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">
                        Що CRM пише клієнтам сама — лише коли увімкнено головний вимикач, і лише 08:00–20:00
                      </div>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-white/80 dark:bg-white/10 text-[12px] font-semibold text-[#5D6475] dark:text-[#C5D2E6] shrink-0 leading-none">
                    {rules.length}
                  </span>
                </div>

                {/* Master Toggle Row */}
                <div className="rounded-[16px] bg-white/85 dark:bg-white/10 p-3.5 flex items-center gap-3.5 border border-white dark:border-white/15 min-w-0 overflow-hidden">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={masterEnabled}
                    aria-label="Головний вимикач автовідправки"
                    onClick={onToggleMaster}
                    className={`w-[44px] h-[26px] rounded-full p-0.5 flex items-center transition-colors shrink-0 cursor-pointer ${
                      masterEnabled ? 'bg-[#12141A] dark:bg-[#1FA4DC]' : 'bg-[#8A91A3]/40'
                    }`}
                  >
                    <span
                      className={`block w-[22px] h-[22px] rounded-full bg-white transition-transform ${
                        masterEnabled ? 'translate-x-[18px]' : 'translate-x-0'
                      }`}
                    />
                  </button>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-bold text-[#12141A] dark:text-white">
                      Головний вимикач — {masterEnabled ? 'увімкнено' : 'вимкнено'}
                    </div>
                    <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">
                      CRM сама надсилає клієнтам повідомлення за правилами нижче — тільки з 08:00 до 20:00.
                    </div>
                  </div>
                </div>

                {/* Rule Rows */}
                <div className="space-y-2.5">
                  {rules.map((rule) => (
                    <div
                      key={rule.id}
                      className="rounded-[16px] bg-white/85 dark:bg-white/10 p-4 border border-white dark:border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0 overflow-hidden"
                    >
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={rule.enabled}
                          aria-label={rule.title}
                          onClick={() => onToggleRule(rule.id)}
                          className={`mt-0.5 w-[44px] h-[26px] rounded-full p-0.5 flex items-center transition-colors shrink-0 cursor-pointer ${
                            rule.enabled && masterEnabled ? 'bg-[#12141A] dark:bg-[#1FA4DC]' : 'bg-[#8A91A3]/40'
                          }`}
                        >
                          <span
                            className={`block w-[22px] h-[22px] rounded-full bg-white transition-transform ${
                              rule.enabled ? 'translate-x-[18px]' : 'translate-x-0'
                            }`}
                          />
                        </button>

                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[14px] font-bold text-[#12141A] dark:text-white">
                              {rule.title}
                            </span>
                            {rule.preparesText && (
                              <span className="inline-flex items-center gap-1 text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                                <Send className="w-3 h-3 shrink-0" />
                                готує текст
                              </span>
                            )}
                          </div>
                          <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9]">
                            <strong className="text-[#12141A] dark:text-white">Коли:</strong>{' '}
                            {rule.whenText}
                          </div>
                          <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9]">
                            <strong className="text-[#12141A] dark:text-white">Що робить:</strong>{' '}
                            {rule.actionText}
                          </div>
                          <div className="pt-0.5">
                            <span className="inline-block px-2.5 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-[11px] text-[#5D6475] dark:text-[#B8C5D9]">
                              {rule.templateName}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        className="h-8 px-3.5 rounded-full bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12px] font-medium text-[#12141A] dark:text-white hover:bg-white dark:hover:bg-white/15 inline-flex items-center justify-center gap-1.5 whitespace-nowrap self-start sm:self-center cursor-pointer shrink-0"
                      >
                        <Pencil className="w-3 h-3 shrink-0" />
                        <span>Змінити</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : activeSection === 'general' ? (
            <div className="glass-card rounded-[24px] p-5 md:p-6 space-y-5 min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
                    {t('settings.generalTitle')}
                  </h2>
                  <p className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                    {t('settings.generalDesc')}
                  </p>
                </div>
              </div>

              {/* Interface Language & PWA App Cards (core-099..core-110) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div
                  data-testid="settings-language-card"
                  className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 md:p-5 space-y-3 border border-white dark:border-white/15 min-w-0"
                >
                  <div className="flex items-start gap-2.5">
                    <Globe className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[14.5px] font-bold text-[#12141A] dark:text-white">
                        {t('settings.languageTitle')}
                      </div>
                      <p className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9] mt-0.5">
                        {t('settings.languageDesc')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="settings-lang-uk"
                      onClick={() => setLocale('uk')}
                      className={`flex-1 h-9 px-3 rounded-full text-[12.5px] font-semibold transition-colors cursor-pointer ${
                        locale === 'uk'
                          ? 'bg-[#004B9B] text-white dark:bg-white dark:text-[#12141A]'
                          : 'bg-black/5 dark:bg-white/10 text-[#12141A] dark:text-white hover:bg-black/10 dark:hover:bg-white/15'
                      }`}
                    >
                      UA · Українська
                    </button>
                    <button
                      type="button"
                      data-testid="settings-lang-en"
                      onClick={() => setLocale('en')}
                      className={`flex-1 h-9 px-3 rounded-full text-[12.5px] font-semibold transition-colors cursor-pointer ${
                        locale === 'en'
                          ? 'bg-[#004B9B] text-white dark:bg-white dark:text-[#12141A]'
                          : 'bg-black/5 dark:bg-white/10 text-[#12141A] dark:text-white hover:bg-black/10 dark:hover:bg-white/15'
                      }`}
                    >
                      EN · English
                    </button>
                  </div>
                  {localeSaveStatus !== 'idle' && (
                    <div
                      data-testid="settings-lang-status"
                      className="text-[12px] font-medium text-[#2C7B45] dark:text-[#6EE091] flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {localeSaveStatus === 'saving'
                          ? t('common.loading')
                          : localeSaveStatus === 'server'
                          ? t('settings.languageSavedServer')
                          : t('settings.languageSavedLocal')}
                      </span>
                    </div>
                  )}
                </div>

                <div
                  data-testid="settings-pwa-card"
                  className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 md:p-5 space-y-3 border border-white dark:border-white/15 min-w-0 flex flex-col justify-between"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Smartphone className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-[14.5px] font-bold text-[#12141A] dark:text-white">
                          {t('settings.pwaTitle')}
                        </div>
                        <p className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9] mt-0.5">
                          {t('settings.pwaDesc')}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span
                      className={`text-[12px] font-semibold ${
                        isInstalled
                          ? 'text-[#2C7B45] dark:text-[#6EE091]'
                          : 'text-[#004B9B] dark:text-[#7CD4F8]'
                      }`}
                    >
                      {isInstalled ? t('settings.pwaInstalled') : t('settings.pwaReady')}
                    </span>
                    <PWAInstallButton />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13.5px]">
                <div className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 space-y-1.5 border border-white dark:border-white/15 min-w-0">
                  <label className="block text-[12px] font-semibold text-[#8A91A3] dark:text-[#A8B7CE]">
                    Назва організації / бізнесу
                  </label>
                  <input
                    type="text"
                    defaultValue="ТОВ «Пивна Кают Компанія»"
                    className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] font-medium text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>

                <div className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 space-y-1.5 border border-white dark:border-white/15 min-w-0">
                  <label className="block text-[12px] font-semibold text-[#8A91A3] dark:text-[#A8B7CE]">
                    Основна валюта
                  </label>
                  <select
                    defaultValue="UAH"
                    className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] font-medium text-[#12141A] dark:text-white focus:outline-none cursor-pointer"
                  >
                    <option value="UAH">Гривня (₴ / UAH)</option>
                    <option value="USD">Долар США ($ / USD)</option>
                    <option value="EUR">Євро (€ / EUR)</option>
                  </select>
                </div>

                <div className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 space-y-1.5 border border-white dark:border-white/15 min-w-0">
                  <label className="block text-[12px] font-semibold text-[#8A91A3] dark:text-[#A8B7CE]">
                    Часовий пояс системи
                  </label>
                  <select
                    defaultValue="Europe/Kyiv"
                    className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] font-medium text-[#12141A] dark:text-white focus:outline-none cursor-pointer"
                  >
                    <option value="Europe/Kyiv">Східноєвропейський час (Київ, EET/EEST)</option>
                  </select>
                </div>

                <div className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 space-y-1.5 border border-white dark:border-white/15 min-w-0">
                  <label className="block text-[12px] font-semibold text-[#8A91A3] dark:text-[#A8B7CE]">
                    Тихі години сповіщень (HH:MM)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={notifDraft.quietStart}
                      onChange={(e) =>
                        setNotifDraft((prev) => ({ ...prev, quietStart: e.target.value }))
                      }
                      placeholder="20:00"
                      maxLength={5}
                      data-testid="notif-quiet-start"
                      className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] font-mono font-medium text-[#12141A] dark:text-white text-center focus:outline-none"
                    />
                    <span className="text-[#8A91A3]">—</span>
                    <input
                      type="text"
                      value={notifDraft.quietEnd}
                      onChange={(e) =>
                        setNotifDraft((prev) => ({ ...prev, quietEnd: e.target.value }))
                      }
                      placeholder="08:00"
                      maxLength={5}
                      data-testid="notif-quiet-end"
                      className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] font-mono font-medium text-[#12141A] dark:text-white text-center focus:outline-none"
                    />
                  </div>
                  <label className="flex items-center gap-2 pt-1 text-[12px] text-[#5D6475] dark:text-[#B8C5D9] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifDraft.quietHoursEnabled}
                      onChange={(e) =>
                        setNotifDraft((prev) => ({ ...prev, quietHoursEnabled: e.target.checked }))
                      }
                      className="accent-[#12141A] dark:accent-[#1FA4DC] rounded"
                    />
                    <span>Не турбувати у тихі години</span>
                  </label>
                </div>
              </div>

              {/* Real Push & Sound Notifications Block (#95–#98) */}
              <div
                data-testid="settings-notifications-card"
                className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 md:p-5 space-y-4 border border-white dark:border-white/15"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Bell className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[14.5px] font-bold text-[#12141A] dark:text-white">
                        Push та звукові сповіщення
                      </div>
                      <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9]">
                        Зберігаються на сервері для вашого профілю та в локальному кеші браузера.
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                      notifPermission === 'granted'
                        ? 'bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091]'
                        : notifPermission === 'denied'
                        ? 'bg-[#FEE2E2] dark:bg-[#7F1D1D]/40 text-[#991B1B] dark:text-[#FCA5A5]'
                        : 'bg-black/6 dark:bg-white/12 text-[#5D6475] dark:text-[#C5D2E6]'
                    }`}
                  >
                    {notifPermission === 'granted'
                      ? 'Дозволено'
                      : notifPermission === 'denied'
                      ? 'Заблоковано'
                      : notifPermission === 'unsupported'
                      ? 'Не підтримується'
                      : 'Не запитано'}
                  </span>
                </div>

                {/* Browser Push Toggle + Test */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[14px] bg-black/4 dark:bg-white/6 p-3.5">
                  <label className="flex items-center gap-2.5 cursor-pointer text-[13px] font-medium text-[#12141A] dark:text-white min-w-0">
                    <input
                      type="checkbox"
                      data-testid="notif-push-toggle"
                      checked={notifDraft.browserPushEnabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        if (checked && notifPermission === 'default') {
                          void handleRequestPushPermission();
                          return;
                        }
                        setNotifDraft((prev) => ({ ...prev, browserPushEnabled: checked }));
                      }}
                      className="accent-[#12141A] dark:accent-[#1FA4DC] rounded shrink-0"
                    />
                    <span>Браузерні push-сповіщення (Web Notifications)</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {notifPermission !== 'granted' && notifPermission !== 'unsupported' && (
                      <button
                        type="button"
                        onClick={() => void handleRequestPushPermission()}
                        className="h-8 px-3 rounded-full bg-white dark:bg-white/12 border border-black/10 dark:border-white/15 text-[12px] font-semibold text-[#12141A] dark:text-white cursor-pointer hover:opacity-90"
                      >
                        Запитати дозвіл
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="notif-test-push"
                      onClick={() => {
                        const ok = sendBrowserNotification(
                          'Пивна Кают Компанія',
                          'Тестове браузерне сповіщення працює коректно.',
                          { ...notifDraft, browserPushEnabled: true },
                          { bypassQuietHours: true, tag: 'pkk-test' }
                        );
                        setNotifStatus(
                          ok
                            ? { ok: true, text: 'Тестове сповіщення надіслано в систему.' }
                            : {
                                ok: false,
                                text:
                                  notifPermission === 'granted'
                                    ? 'Не вдалося показати сповіщення у поточному середовищі.'
                                    : 'Спочатку надайте дозвіл на сповіщення у браузері.',
                              }
                        );
                      }}
                      className="h-8 px-3 rounded-full bg-white dark:bg-white/12 border border-black/10 dark:border-white/15 text-[12px] font-medium text-[#004B9B] dark:text-[#7CD4F8] cursor-pointer hover:opacity-90"
                    >
                      Тест push
                    </button>
                  </div>
                </div>

                {/* Sound Toggle + Volume Slider */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[14px] bg-black/4 dark:bg-white/6 p-3.5">
                  <label className="flex items-center gap-2.5 cursor-pointer text-[13px] font-medium text-[#12141A] dark:text-white min-w-0">
                    <input
                      type="checkbox"
                      data-testid="notif-sound-toggle"
                      checked={notifDraft.soundEnabled}
                      onChange={(e) =>
                        setNotifDraft((prev) => ({ ...prev, soundEnabled: e.target.checked }))
                      }
                      className="accent-[#12141A] dark:accent-[#1FA4DC] rounded shrink-0"
                    />
                    {notifDraft.soundEnabled ? (
                      <Volume2 className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8] shrink-0" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-[#8A91A3] shrink-0" />
                    )}
                    <span>Звукові сигнали подій</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={notifDraft.soundVolume}
                      disabled={!notifDraft.soundEnabled}
                      onChange={(e) =>
                        setNotifDraft((prev) => ({
                          ...prev,
                          soundVolume: Number(e.target.value),
                        }))
                      }
                      aria-label="Гучність сповіщень"
                      className="w-28 accent-[#004B9B] dark:accent-[#1FA4DC] disabled:opacity-40 cursor-pointer"
                    />
                    <span className="text-[12px] font-mono tabular-nums text-[#5D6475] dark:text-[#B8C5D9] w-9 text-right">
                      {notifDraft.soundVolume}%
                    </span>
                    <button
                      type="button"
                      data-testid="notif-test-sound"
                      onClick={() => {
                        const played = playNotificationChime(notifDraft.soundVolume, 'info');
                        setNotifStatus(
                          played
                            ? { ok: true, text: 'Звуковий сигнал відтворено.' }
                            : { ok: false, text: 'Увімкніть гучність > 0% для перевірки звуку.' }
                        );
                      }}
                      className="h-8 px-3 rounded-full bg-white dark:bg-white/12 border border-black/10 dark:border-white/15 text-[12px] font-medium text-[#12141A] dark:text-white cursor-pointer hover:opacity-90"
                    >
                      Тест звуку
                    </button>
                  </div>
                </div>

                {/* Event Categories */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[13px]">
                  <label className="flex items-center gap-2.5 cursor-pointer text-[#12141A] dark:text-white">
                    <input
                      type="checkbox"
                      checked={notifDraft.notifyNewOrder}
                      onChange={(e) =>
                        setNotifDraft((prev) => ({ ...prev, notifyNewOrder: e.target.checked }))
                      }
                      className="accent-[#12141A] dark:accent-[#1FA4DC] rounded"
                    />
                    <span>Нові замовлення та переміщення</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer text-[#12141A] dark:text-white">
                    <input
                      type="checkbox"
                      checked={notifDraft.notifyChatMessage}
                      onChange={(e) =>
                        setNotifDraft((prev) => ({ ...prev, notifyChatMessage: e.target.checked }))
                      }
                      className="accent-[#12141A] dark:accent-[#1FA4DC] rounded"
                    />
                    <span>Нові повідомлення у чатах</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer text-[#12141A] dark:text-white">
                    <input
                      type="checkbox"
                      checked={notifDraft.notifySystemError}
                      onChange={(e) =>
                        setNotifDraft((prev) => ({ ...prev, notifySystemError: e.target.checked }))
                      }
                      className="accent-[#12141A] dark:accent-[#1FA4DC] rounded"
                    />
                    <span>Помилки інтеграцій, ПРРО та R2</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer text-[#12141A] dark:text-white">
                    <input
                      type="checkbox"
                      checked={notifDraft.notifyDailyReport}
                      onChange={(e) =>
                        setNotifDraft((prev) => ({ ...prev, notifyDailyReport: e.target.checked }))
                      }
                      className="accent-[#12141A] dark:accent-[#1FA4DC] rounded"
                    />
                    <span>Щоденний звіт власнику о 21:00</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer text-[#12141A] dark:text-white">
                    <input
                      type="checkbox"
                      checked={notifDraft.offlineReceiptCache}
                      onChange={(e) =>
                        setNotifDraft((prev) => ({
                          ...prev,
                          offlineReceiptCache: e.target.checked,
                        }))
                      }
                      className="accent-[#12141A] dark:accent-[#1FA4DC] rounded"
                    />
                    <span>Зберігати офлайн-чеки локально</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer text-[#12141A] dark:text-white">
                    <input
                      type="checkbox"
                      checked={notifDraft.syncTelegramStock}
                      onChange={(e) =>
                        setNotifDraft((prev) => ({
                          ...prev,
                          syncTelegramStock: e.target.checked,
                        }))
                      }
                      className="accent-[#12141A] dark:accent-[#1FA4DC] rounded"
                    />
                    <span>Синхронізувати залишки з Telegram</span>
                  </label>
                </div>

                {notifStatus && (
                  <div
                    data-testid="notif-status-message"
                    className={`text-[12.5px] font-medium flex items-center gap-1.5 ${
                      notifStatus.ok
                        ? 'text-[#2C7B45] dark:text-[#6EE091]'
                        : 'text-[#A82419] dark:text-[#FF9E96]'
                    }`}
                  >
                    {notifStatus.ok && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                    <span>{notifStatus.text}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-black/6 dark:border-white/10">
                  <span className="text-[11.5px] text-[#6C788C] dark:text-[#96A8C2]">
                    {notifDraft.updatedAtIso
                      ? `Оновлено: ${notifDraft.updatedAtIso.slice(0, 16).replace('T', ' ')}`
                      : 'Використовуються стандартні налаштування'}
                  </span>
                  <button
                    type="button"
                    disabled={notifSaving}
                    data-testid="notif-save-btn"
                    onClick={() => void handleSaveNotifPrefs()}
                    className="h-9 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-semibold inline-flex items-center justify-center cursor-pointer hover:opacity-90 disabled:opacity-50"
                  >
                    {notifSaving ? 'Збереження…' : 'Зберегти налаштування'}
                  </button>
                </div>
              </div>
            </div>
           ) : activeSection === 'stages' ? (
            <div className="glass-card rounded-[24px] p-5 md:p-6 space-y-5 min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
                    Етапи замовлень (Kanban)
                  </h2>
                  <p className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                    Налаштування колонок та послідовності статусів для обробки роздрібних та гуртових замовлень.
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {[
                  { title: 'Нове замовлення', desc: 'Щойно створене замовлення із сайту або POS-каси', color: '#1FA4DC' },
                  { title: 'Збирається на складі', desc: 'Комплектація літрів, ПЕТ, кег та снеків', color: '#E5A924' },
                  { title: 'Готово до видачі', desc: 'Очікує клієнта на точці або кур’єра', color: '#3F9B5B' },
                  { title: 'Доставляється', desc: 'Маршрут по роздрібних точках / адресах', color: '#004B9B' },
                  { title: 'Виконано / Архів', desc: 'Успішно видано та передано в 1С', color: '#6C788C' },
                ].map((st, idx) => (
                  <div
                    key={st.title}
                    className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 border border-white dark:border-white/15 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-black/5 dark:bg-white/10 font-bold text-[12px] inline-flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span
                        style={{ backgroundColor: st.color }}
                        className="w-3 h-3 rounded-full shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[14px] font-bold text-[#12141A] dark:text-white truncate">
                          {st.title}
                        </div>
                        <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">
                          {st.desc}
                        </div>
                      </div>
                    </div>
                    <span className="text-[12px] font-medium px-2.5 py-1 rounded-full bg-black/5 dark:bg-white/10 text-[#5D6475] dark:text-[#C5D2E6] shrink-0">
                      Активний етап
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : activeSection === 'directories' ? (
            <div className="glass-card rounded-[24px] p-5 md:p-6 space-y-5 min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
                    Довідники (Номенклатура та довідники)
                  </h2>
                  <p className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                    Керування видами розливного пива, снеків, тари (кеги, ПЕТ 1л/2л) та роздрібними точками.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {[
                  { title: 'Пиво та напої', count: `${productsCount} позицій`, desc: 'Світле, темне, сидр, квас' },
                  { title: 'Тара та об’єми', count: '6 видів', desc: 'Кеги 30л/50л, ПЕТ 1л/2л' },
                  { title: 'Роздрібні точки', count: '3 магазини', desc: 'Центр, Привоз, Таїрова' },
                ].map((dir) => (
                  <div
                    key={dir.title}
                    className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 border border-white dark:border-white/15 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[14px] font-bold text-[#12141A] dark:text-white truncate">
                        {dir.title}
                      </div>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA]">
                        {dir.count}
                      </span>
                    </div>
                    <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">
                      {dir.desc}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : activeSection === 'fields' ? (
            <div className="glass-card rounded-[24px] p-5 md:p-6 space-y-5 min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
                    Додаткові поля (Кастомні поля)
                  </h2>
                  <p className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                    Налаштування додаткових параметрів для клієнтів, лідів та замовлень (наприклад, номер дисконтної картки, улюблений сорт пива).
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {[
                  { name: 'Номер дисконтної карти', entity: 'Клієнти', type: 'Текст', required: 'Ні' },
                  { name: 'Улюблений сорт пива', entity: 'Клієнти', type: 'Випадаючий список', required: 'Ні' },
                  { name: 'Побажання по охолодженню', entity: 'Замовлення', type: 'Текст', required: 'Ні' },
                ].map((f) => (
                  <div key={f.name} className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 border border-white dark:border-white/15 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[14px] font-bold text-[#12141A] dark:text-white truncate">{f.name}</div>
                      <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">Сутність: {f.entity} · Тип: {f.type}</div>
                    </div>
                    <span className="text-[11.5px] font-medium px-2.5 py-1 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] shrink-0">
                      Активне поле
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : activeSection === 'tags' ? (
            <div className="glass-card rounded-[24px] p-5 md:p-6 space-y-5 min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
                    Теги (Мітки та категорії)
                  </h2>
                  <p className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                    Система міток для швидкої фільтрації клієнтів, лідів і замовлень за інтересами або статусом.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {[
                  { label: 'VIP клієнт', color: 'bg-[#E5A924]/20 text-[#B87C0C]' },
                  { label: 'Опт / Ресторан', color: 'bg-[#004B9B]/15 text-[#004B9B] dark:text-[#7CD4F8]' },
                  { label: 'Самовивіз', color: 'bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091]' },
                  { label: 'Кеги 50л', color: 'bg-[#1FA4DC]/20 text-[#0077B6] dark:text-[#7CD4F8]' },
                  { label: 'Проблемний лід', color: 'bg-[#D93829]/15 text-[#D93829] dark:text-[#FF8C82]' },
                  { label: 'Знижка 10%', color: 'bg-black/5 dark:bg-white/10 text-[#5D6475] dark:text-[#C5D2E6]' },
                ].map((tg) => (
                  <span key={tg.label} className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold ${tg.color}`}>
                    {tg.label}
                  </span>
                ))}
              </div>
            </div>
          ) : activeSection === 'templates' ? (
            <div className="glass-card rounded-[24px] p-5 md:p-6 space-y-5 min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
                    Шаблони повідомлень
                  </h2>
                  <p className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                    Готові тексти для автоматичних та ручних розсилак у Telegram, Instagram, Viber та WhatsApp.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {[
                  { title: 'Подяка за замовлення', text: 'Дякуємо за замовлення в Пивній Кают Компанії! Ваше замовлення №{id} передано в роботу.' },
                  { title: 'Готово до видачі', text: 'Ваше замовлення №{id} готове до видачі на точці «{outlet}». Чекаємо на вас!' },
                  { title: 'Нагадування про самовивіз', text: 'Добрий день! Нагадуємо про ваше замовлення на точці «{outlet}». Звертайтесь!' },
                ].map((tpl) => (
                  <div key={tpl.title} className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 border border-white dark:border-white/15 space-y-1.5">
                    <div className="text-[14px] font-bold text-[#12141A] dark:text-white">{tpl.title}</div>
                    <div className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9] bg-black/4 dark:bg-white/5 p-3 rounded-[12px] font-mono">
                      {tpl.text}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : activeSection === 'company' ? (
            <div className="glass-card rounded-[24px] p-5 md:p-6 space-y-5 min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
                    Наша компанія
                  </h2>
                  <p className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                    Реквізити організації, адреси складів та контактна інформація мережі в Одесі.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13.5px]">
                <div className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 space-y-1 border border-white dark:border-white/15">
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">Юридична назва</div>
                  <div className="font-semibold text-[#12141A] dark:text-white">ТОВ «Пивна Кают Компанія»</div>
                </div>
                <div className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 space-y-1 border border-white dark:border-white/15">
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">Місто бази</div>
                  <div className="font-semibold text-[#12141A] dark:text-white">Одеса, Україна</div>
                </div>
                <div className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 space-y-1 border border-white dark:border-white/15">
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">Складський комплекс</div>
                  <div className="font-semibold text-[#12141A] dark:text-white">Центральний склад (Холодна зона А)</div>
                </div>
                <div className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 space-y-1 border border-white dark:border-white/15">
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">Роздрібні точки</div>
                  <div className="font-semibold text-[#12141A] dark:text-white">Центр, Привоз, Таїрова</div>
                </div>
              </div>
            </div>
          ) : activeSection === 'widget' ? (
            <div className="glass-card rounded-[24px] p-5 md:p-6 space-y-5 min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
                    Віджет для сайту та замовлень
                  </h2>
                  <p className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                    Інтерактивна кнопка зв'язку та каталог розливного пива для вбудовування на ваш веб-сайт.
                  </p>
                </div>
              </div>

              <div className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 space-y-3 border border-white dark:border-white/15">
                <div className="text-[13.5px] font-bold text-[#12141A] dark:text-white">HTML-код віджета для сайту</div>
                <div className="p-3 rounded-[12px] bg-black/5 dark:bg-white/5 font-mono text-[12px] text-[#5D6475] dark:text-[#B8C5D9] select-all">
                  &lt;script src="https://pinta.ua/widget.js" data-company="pinta-odessa" async&gt;&lt;/script&gt;
                </div>
              </div>
            </div>
          ) : activeSection === 'social' ? (
            <div className="glass-card rounded-[24px] p-5 md:p-6 space-y-5 min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
                    Instagram / Facebook інтеграція
                  </h2>
                  <p className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                    Підключення Direct та Messenger для автоматичного прийому лідів і повідомлень у загальний список чатів.
                  </p>
                </div>
              </div>

              <div className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 space-y-3 border border-white dark:border-white/15 flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-[14px] font-bold text-[#12141A] dark:text-white">@pinta.beer.odessa</div>
                  <div className="text-[12px] text-[#3F9B5B] font-semibold">Підключено та синхронізовано (Webhook активний)</div>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091] text-[12px] font-semibold shrink-0">
                  Працює
                </span>
              </div>
            </div>
          ) : activeSection === 'prro' ? (
            <VchasnoPrroSettingsPanel />
          ) : activeSection === 'security' ? (
            <div className="glass-card rounded-[24px] p-5 md:p-6 space-y-5 min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
                    Безпека входу та сесії
                  </h2>
                  <p className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
                    {passwordRequired
                      ? 'Обов’язкова перевірка пароля (scrypt + сіль), HttpOnly сесії та контроль доступу.'
                      : 'На час демонстрації вхід без пароля дозволено; scrypt-хешування та HttpOnly захист сесій залишаються підключеними (увімкнути суворий режим: REQUIRE_EMPLOYEE_PASSWORDS=true).'}
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091] text-[12px] font-semibold shrink-0">
                  {passwordRequired ? 'Суворий режим' : 'Демо · без пароля'}
                </span>
              </div>

              <div className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 space-y-2.5 border border-white dark:border-white/15 text-[13px] text-[#12141A] dark:text-white">
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-[#3F9B5B] shrink-0" />
                  <span>Хешування паролів scrypt з індивідуальною 16-байтною сіллю та timingSafeEqual</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-[#3F9B5B] shrink-0" />
                  <span>HttpOnly, SameSite, Secure сесійні cookie з перевіркою Origin та CSRF-заголовка</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-[#3F9B5B] shrink-0" />
                  <span>Обмеження спроб входу (захист від підбору паролів) та серверна перевірка ролі</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-[#3F9B5B] shrink-0" />
                  <span>Сувора валідація JSON, захист від prototype pollution, XSS та витоку стек-трейсів</span>
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setPwdStatus(null);
                  if (newPwd.length < 6) {
                    setPwdStatus({ ok: false, text: 'Новий пароль має містити щонайменше 6 символів.' });
                    return;
                  }
                  setPwdSaving(true);
                  try {
                    const res = await changePasswordOnServer(currentPwd, newPwd);
                    setPwdStatus({ ok: res.ok, text: res.message });
                    if (res.ok) {
                      setCurrentPwd('');
                      setNewPwd('');
                    }
                  } finally {
                    setPwdSaving(false);
                  }
                }}
                className="rounded-[18px] bg-white/85 dark:bg-white/10 p-4 space-y-3 border border-white dark:border-white/15"
              >
                <div className="text-[13.5px] font-bold text-[#12141A] dark:text-white">
                  Зміна пароля активного акаунта
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="password"
                    required
                    value={currentPwd}
                    onChange={(e) => setCurrentPwd(e.target.value)}
                    placeholder="Поточний пароль"
                    autoComplete="current-password"
                    className="h-10 px-3.5 rounded-[12px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none"
                  />
                  <input
                    type="password"
                    required
                    value={newPwd}
                    onChange={(e) => setNewPwd(e.target.value)}
                    placeholder="Новий пароль (мін. 6 символів)"
                    autoComplete="new-password"
                    className="h-10 px-3.5 rounded-[12px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
                {pwdStatus && (
                  <p className={`text-[12.5px] font-medium ${pwdStatus.ok ? 'text-[#2C7B45] dark:text-[#6EE091]' : 'text-[#A82419] dark:text-[#FF9E96]'}`}>
                    {pwdStatus.text}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={pwdSaving}
                  className="h-9 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-semibold inline-flex items-center justify-center cursor-pointer disabled:opacity-60"
                >
                  {pwdSaving ? 'Збереження…' : 'Оновити пароль'}
                </button>
              </form>

              {canResetErpData && onResetErpData && (
                <div className="rounded-[18px] bg-[#FDE8E6]/75 dark:bg-[#3A1B1E]/60 p-4 space-y-2.5 border border-[#D93829]/25">
                  <div className="text-[13.5px] font-bold text-[#12141A] dark:text-white">
                    Скидання операційних лічильників та БД до нуля
                  </div>
                  <p className="text-[12px] text-[#5D6475] dark:text-[#E5B8B5]">
                    Очищає чеки, транзакції, журнали подій, замовлення, ліди та задачі (довідник товарів і 1 000 SKU в PostgreSQL зберігаються).
                  </p>
                  <button
                    type="button"
                    disabled={resettingData}
                    data-testid="reset-erp-data-btn"
                    onClick={async () => {
                      const ok = await confirm({
                        title: 'Обнулити всі операційні дані та БД?',
                        message:
                          'Буде безповоротно очищено чеки, транзакції, журнали подій, замовлення, переміщення, відвантаження, ліди та задачі.',
                        details: [
                          `Каталог товарів (${productsCount} SKU) та ролі зберігаються`,
                          'Дія виконується на сервері та в локальному кеші браузера',
                        ],
                        confirmLabel: 'Остаточно обнулити БД',
                        cancelLabel: 'Скасувати',
                        tone: 'danger',
                        irreversible: true,
                        requireAckCheckbox: true,
                        ackLabel: 'Я усвідомлюю, що всі операційні дані буде знищено без можливості відновлення',
                      });
                      if (!ok) return;
                      setResettingData(true);
                      try {
                        await onResetErpData();
                      } finally {
                        setResettingData(false);
                      }
                    }}
                    className="h-9 px-4 rounded-full bg-[#D93829] text-white text-[12.5px] font-semibold cursor-pointer hover:opacity-90 disabled:opacity-60"
                  >
                    {resettingData ? 'Очищення…' : 'Обнулити операційні дані та БД'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="glass-card rounded-[24px] p-6 space-y-4 min-w-0 overflow-hidden">
              <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
                {SETTINGS_MENU.find((m) => m.id === activeSection)?.label}
              </h2>
              <div className="text-[13.5px] text-[#5D6475] dark:text-[#B8C5D9]">
                Цей розділ налаштувань налаштовується відповідно до ваших інструкцій.
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add Automation Modal */}
      {showAddRuleModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#12141A]/40 dark:bg-black/60 backdrop-blur-sm"
            onClick={() => setShowAddRuleModal(false)}
          >
          <form
            onSubmit={handleCreateRule}
            onClick={(e) => e.stopPropagation()}
            className="glass-card w-full max-w-[440px] rounded-[24px] p-6 space-y-4 shadow-2xl min-w-0 overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">Нова автоматизація</h2>
              <button
                type="button"
                onClick={() => setShowAddRuleModal(false)}
                aria-label="Закрити"
                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={newRuleTitle}
              onChange={(e) => setNewRuleTitle(e.target.value)}
              placeholder="Назва правила…"
              className="w-full min-w-0 h-10 px-3.5 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
            />
            <input
              type="text"
              value={newRuleWhen}
              onChange={(e) => setNewRuleWhen(e.target.value)}
              placeholder="Умова спрацювання"
              className="w-full min-w-0 h-10 px-3.5 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddRuleModal(false)}
                className="h-10 px-4 rounded-full bg-white/75 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="submit"
                className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-medium inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
              >
                Додати
              </button>
            </div>
          </form>
        </div>,
          document.body
        )}
    </div>
  );
};
