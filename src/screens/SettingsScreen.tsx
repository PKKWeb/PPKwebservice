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
  { id: 'security', label: 'Безпека входу', icon: ShieldCheck },
];

const AUTO_CATEGORIES = [
  { label: 'Повідомлення клієнтам', count: 9 },
  { label: 'Ліди', count: 1 },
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
  { id: 'leads', label: 'Ліди' },
  { id: 'chats', label: 'Чати (TG)' },
  { id: 'clients', label: 'Клієнти' },
  { id: 'products', label: 'Товари' },
  { id: 'warehouse', label: 'Склад' },
  { id: 'pos', label: 'Каса' },
  { id: 'finance', label: 'Фінанси' },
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
}) => {
  const [activeSection, setActiveSection] = useState('classes');
  const [mobilePanel, setMobilePanel] = useState<'list' | 'detail'>('list');
  const [activeAutoCat, setActiveAutoCat] = useState('Повідомлення клієнтам');
  const [showAddRuleModal, setShowAddRuleModal] = useState(false);

  const [newRuleTitle, setNewRuleTitle] = useState('');
  const [newRuleWhen, setNewRuleWhen] = useState('Замовлення перейшло на етап «Доставлено»');
  const rootRef = React.useRef<HTMLDivElement | null>(null);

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
          Налаштування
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
                              {def.allowedScreens.length} з 14 модулів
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
                                  <button
                                    type="button"
                                    onClick={() => onOpenEmployeeChat(emp.telegramThreadId)}
                                    className="h-8 px-2.5 rounded-full bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[11.5px] font-medium text-[#12141A] dark:text-white inline-flex items-center gap-1 cursor-pointer hover:bg-white dark:hover:bg-white/15"
                                  >
                                    <Send className="w-3 h-3 text-[#004B9B] dark:text-[#7CD4F8]" />
                                    <span>Telegram</span>
                                  </button>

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
                                onClick={() => onToggleClassScreen(classId, sc.id)}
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
                        {cat.count}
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
                    {rules.length + 4}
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
          ) : (
            <div className="glass-card rounded-[24px] p-6 space-y-4 min-w-0 overflow-hidden">
              <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
                {SETTINGS_MENU.find((m) => m.id === activeSection)?.label}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13.5px]">
                <div className="rounded-[16px] bg-white/80 dark:bg-white/10 p-4 space-y-1 min-w-0 overflow-hidden">
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">Назва компанії</div>
                  <div className="font-semibold text-[#12141A] dark:text-white">ТОВ «Пивна Кают Компанія» (Одеса)</div>
                </div>
                <div className="rounded-[16px] bg-white/80 dark:bg-white/10 p-4 space-y-1 min-w-0 overflow-hidden">
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">Роль поточного користувача</div>
                  <div className="font-semibold text-[#12141A] dark:text-white">{userRoleSummary}</div>
                </div>
                <div className="rounded-[16px] bg-white/80 dark:bg-white/10 p-4 space-y-1 min-w-0 overflow-hidden">
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">Роздрібні точки (Каса POS)</div>
                  <div className="font-semibold text-[#12141A] dark:text-white">Точка «Центр», Точка «Привоз», Точка «Таїрова»</div>
                </div>
                <div className="rounded-[16px] bg-white/80 dark:bg-white/10 p-4 space-y-1 min-w-0 overflow-hidden">
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">Інтеграція 1С</div>
                  <div className="font-semibold text-[#12141A] dark:text-white">CSV (UTF-8) · Автовивантаження чеків</div>
                </div>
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
