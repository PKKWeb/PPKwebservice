import React, { useEffect, useState } from 'react';
import {
  Bell,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  Clock,
  FileText,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Store,
  User,
  Users,
  X,
} from 'lucide-react';
import type { EmployeeClassDefinition, NavScreenId, UserProfile } from '../types/crm';
import {
  extractDisplayAndInitial,
  validateUserProfileDraft,
  type UserProfileDraft,
} from '../utils/businessLogic';
import { sanitizePlainText } from '../../security/clientAuth';

const SCREEN_LABELS: Record<NavScreenId, string> = {
  home: 'Головна',
  orders: 'Замовлення',
  transfers: 'Переміщення',
  chats: 'Чати',
  clients: 'Клієнти',
  products: 'Товари',
  warehouse: 'Склад',
  pos: 'Каса',
  discounts: 'Дисконти',
  finance: 'Фінанси',
  vault: 'Е-Архів',
  staff: 'Персонал',
  tasks: 'Задачі',
  assistant: 'Асистент',
  errors: 'Помилки',
  trash: 'Кошик',
  settings: 'Налаштування',
};

interface UserProfileModalProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  classDefinition: EmployeeClassDefinition;
  employees: UserProfile[];
  canOpenSettings: boolean;
  canSwitchEmployees?: boolean;
  onSwitchEmployee: (employeeId: string) => void;
  onSaveProfile: (updated: UserProfile) => void;
  onToggleTelegramAlerts: () => void;
  onOpenMyTelegramChat: () => void;
  onOpenAssistant: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
  activeOrdersCount: number;
  openTasksCount: number;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  open,
  onClose,
  profile,
  classDefinition,
  employees,
  canOpenSettings,
  canSwitchEmployees = false,
  onSwitchEmployee,
  onSaveProfile,
  onToggleTelegramAlerts,
  onOpenMyTelegramChat,
  onOpenAssistant,
  onOpenSettings,
  onLogout,
  activeOrdersCount,
  openTasksCount,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<UserProfileDraft>({
    fullName: profile.fullName,
    position: profile.position,
    department: profile.department,
    email: profile.email,
    phone: profile.phone,
    telegram: profile.telegram,
    city: profile.city,
    birthDate: profile.birthDate,
    workSchedule: profile.workSchedule,
    primaryOutlet: profile.primaryOutlet,
    shiftStatus: profile.shiftStatus,
  });
  const [errors, setErrors] = useState<Partial<Record<keyof UserProfileDraft, string>>>({});

  useEffect(() => {
    if (open) {
      setEditing(false);
      setErrors({});
      setDraft({
        fullName: profile.fullName,
        position: profile.position,
        department: profile.department,
        email: profile.email,
        phone: profile.phone,
        telegram: profile.telegram,
        city: profile.city,
        birthDate: profile.birthDate,
        workSchedule: profile.workSchedule,
        primaryOutlet: profile.primaryOutlet,
        shiftStatus: profile.shiftStatus,
      });
    }
  }, [open, profile]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editing) {
          setEditing(false);
          setErrors({});
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, editing, onClose]);

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedDraft: UserProfileDraft = {
      ...draft,
      fullName: sanitizePlainText(draft.fullName, 120),
      position: sanitizePlainText(draft.position, 120),
      department: sanitizePlainText(draft.department, 120),
      email: sanitizePlainText(draft.email, 160),
      phone: sanitizePlainText(draft.phone, 40),
      telegram: sanitizePlainText(draft.telegram, 64),
      city: sanitizePlainText(draft.city, 160),
      birthDate: sanitizePlainText(draft.birthDate, 40),
      workSchedule: sanitizePlainText(draft.workSchedule, 100),
      primaryOutlet: sanitizePlainText(draft.primaryOutlet, 120),
    };
    const validation = validateUserProfileDraft(cleanedDraft);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }
    const { displayName, initial } = extractDisplayAndInitial(validation.normalized.fullName);
    onSaveProfile({
      ...profile,
      ...validation.normalized,
      displayName,
      initial,
    });
    setEditing(false);
    setErrors({});
  };

  const shiftBadgeClass =
    profile.shiftStatus === 'На зміні'
      ? 'bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091]'
      : profile.shiftStatus === 'У виїзді'
      ? 'bg-[#DFF2FC] text-[#004B9B] dark:bg-[#1FA4DC]/25 dark:text-[#7CD4F8]'
      : 'bg-black/8 text-[#5D6475] dark:bg-white/10 dark:text-[#B5BDCE]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#12141A]/35 dark:bg-black/55 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-profile-modal-title"
        className="glass-card w-full max-w-[740px] max-h-[90vh] flex flex-col rounded-[24px] shadow-2xl min-w-0 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Hero Header */}
        <div className="hero-kpi-card px-5 py-5 sm:px-6 border-b border-black/5 dark:border-white/10 shrink-0 min-w-0 overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-w-0">
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="w-14 h-14 rounded-[18px] bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[22px] font-bold leading-none inline-flex items-center justify-center shrink-0 shadow-sm">
                {profile.initial}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h2
                    id="user-profile-modal-title"
                    className="text-[20px] sm:text-[22px] font-bold tracking-[-0.01em] text-[#12141A] dark:text-white truncate"
                  >
                    {profile.fullName}
                  </h2>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/85 dark:bg-white/15 text-[#12141A] dark:text-white text-[11px] font-semibold leading-none whitespace-nowrap shrink-0">
                    <span
                      style={{ backgroundColor: classDefinition.badgeColor }}
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                    />
                    {classDefinition.shortName}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold leading-none whitespace-nowrap shrink-0 ${shiftBadgeClass}`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
                    {profile.shiftStatus}
                  </span>
                </div>
                <p className="text-[13.5px] font-medium text-[#2B303C] dark:text-[#D1D6E3] truncate">
                  {profile.position}
                </p>
                <p className="text-[12px] text-[#5D6475] dark:text-[#B5BDCE] truncate">
                  {profile.email} · Telegram: {profile.telegram}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-start shrink-0">
              {!editing && (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="h-9 px-3.5 rounded-full bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 text-[#12141A] dark:text-white text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer hover:bg-white dark:hover:bg-white/15 transition-colors shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5 shrink-0" strokeWidth={1.7} />
                  <span>Редагувати</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрити профіль"
                className="w-9 h-9 rounded-full bg-white/75 dark:bg-white/10 border border-white/90 dark:border-white/15 inline-flex items-center justify-center text-[#5D6475] dark:text-[#D1D6E3] hover:text-[#12141A] dark:hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.8} />
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        {editing ? (
          <form onSubmit={handleSave} noValidate className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4 min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1 min-w-0">
                <label htmlFor="profile-fullname" className="block text-[12px] font-medium text-[#5D6475] dark:text-[#B5BDCE]">
                  Ім’я та прізвище *
                </label>
                <input
                  id="profile-fullname"
                  type="text"
                  value={draft.fullName}
                  onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
                  className="w-full min-w-0 h-10 px-3.5 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1FA4DC]/60"
                />
                {errors.fullName && (
                  <p className="text-[11.5px] text-[#D93829]">{errors.fullName}</p>
                )}
              </div>

              <div className="space-y-1 min-w-0">
                <label htmlFor="profile-position" className="block text-[12px] font-medium text-[#5D6475] dark:text-[#B5BDCE]">
                  Посада *
                </label>
                <input
                  id="profile-position"
                  type="text"
                  value={draft.position}
                  onChange={(e) => setDraft({ ...draft, position: e.target.value })}
                  className="w-full min-w-0 h-10 px-3.5 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1FA4DC]/60"
                />
                {errors.position && (
                  <p className="text-[11.5px] text-[#D93829]">{errors.position}</p>
                )}
              </div>

              <div className="space-y-1 min-w-0">
                <label htmlFor="profile-email" className="block text-[12px] font-medium text-[#5D6475] dark:text-[#B5BDCE]">
                  Електронна пошта *
                </label>
                <input
                  id="profile-email"
                  type="email"
                  value={draft.email}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  className="w-full min-w-0 h-10 px-3.5 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1FA4DC]/60"
                />
                {errors.email && (
                  <p className="text-[11.5px] text-[#D93829]">{errors.email}</p>
                )}
              </div>

              <div className="space-y-1 min-w-0">
                <label htmlFor="profile-phone" className="block text-[12px] font-medium text-[#5D6475] dark:text-[#B5BDCE]">
                  Телефон *
                </label>
                <input
                  id="profile-phone"
                  type="text"
                  value={draft.phone}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  className="w-full min-w-0 h-10 px-3.5 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1FA4DC]/60"
                />
                {errors.phone && (
                  <p className="text-[11.5px] text-[#D93829]">{errors.phone}</p>
                )}
              </div>

              <div className="space-y-1 min-w-0">
                <label htmlFor="profile-department" className="block text-[12px] font-medium text-[#5D6475] dark:text-[#B5BDCE]">
                  Підрозділ
                </label>
                <input
                  id="profile-department"
                  type="text"
                  value={draft.department}
                  onChange={(e) => setDraft({ ...draft, department: e.target.value })}
                  className="w-full min-w-0 h-10 px-3.5 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1FA4DC]/60"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label htmlFor="profile-outlet" className="block text-[12px] font-medium text-[#5D6475] dark:text-[#B5BDCE]">
                  Робоча точка / зона
                </label>
                <input
                  id="profile-outlet"
                  type="text"
                  value={draft.primaryOutlet}
                  onChange={(e) => setDraft({ ...draft, primaryOutlet: e.target.value })}
                  className="w-full min-w-0 h-10 px-3.5 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1FA4DC]/60"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label htmlFor="profile-telegram" className="block text-[12px] font-medium text-[#5D6475] dark:text-[#B5BDCE]">
                  Telegram
                </label>
                <input
                  id="profile-telegram"
                  type="text"
                  value={draft.telegram}
                  onChange={(e) => setDraft({ ...draft, telegram: e.target.value })}
                  className="w-full min-w-0 h-10 px-3.5 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1FA4DC]/60"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label htmlFor="profile-city" className="block text-[12px] font-medium text-[#5D6475] dark:text-[#B5BDCE]">
                  Місто та адреса офісу
                </label>
                <input
                  id="profile-city"
                  type="text"
                  value={draft.city}
                  onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                  className="w-full min-w-0 h-10 px-3.5 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1FA4DC]/60"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label htmlFor="profile-birthdate" className="block text-[12px] font-medium text-[#5D6475] dark:text-[#B5BDCE]">
                  Дата народження
                </label>
                <input
                  id="profile-birthdate"
                  type="text"
                  value={draft.birthDate}
                  onChange={(e) => setDraft({ ...draft, birthDate: e.target.value })}
                  className="w-full min-w-0 h-10 px-3.5 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1FA4DC]/60"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label htmlFor="profile-schedule" className="block text-[12px] font-medium text-[#5D6475] dark:text-[#B5BDCE]">
                  Графік роботи
                </label>
                <input
                  id="profile-schedule"
                  type="text"
                  value={draft.workSchedule}
                  onChange={(e) => setDraft({ ...draft, workSchedule: e.target.value })}
                  className="w-full min-w-0 h-10 px-3.5 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1FA4DC]/60"
                />
              </div>

              <div className="space-y-1 min-w-0 sm:col-span-2">
                <label htmlFor="profile-shift" className="block text-[12px] font-medium text-[#5D6475] dark:text-[#B5BDCE]">
                  Статус зміни
                </label>
                <div className="relative">
                  <select
                    id="profile-shift"
                    value={draft.shiftStatus}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        shiftStatus: e.target.value as UserProfile['shiftStatus'],
                      })
                    }
                    className="w-full min-w-0 h-10 pl-3.5 pr-9 appearance-none rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1FA4DC]/60 cursor-pointer"
                  >
                    <option value="На зміні" className="bg-white text-[#12141A] dark:bg-[#1B1E2B] dark:text-white">
                      На зміні
                    </option>
                    <option value="У виїзді" className="bg-white text-[#12141A] dark:bg-[#1B1E2B] dark:text-white">
                      У виїзді
                    </option>
                    <option value="Поза офісом" className="bg-white text-[#12141A] dark:bg-[#1B1E2B] dark:text-white">
                      Поза офісом
                    </option>
                  </select>
                  <ChevronDown
                    className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                    strokeWidth={1.7}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-black/5 dark:border-white/10">
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setErrors({});
                }}
                className="h-10 px-4 rounded-full bg-white/80 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="submit"
                className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Check className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>Зберегти</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4 min-w-0">
            {/* Switch Employee / Class Strip (Owner authority only) */}
            {canSwitchEmployees && (
              <div className="rounded-[18px] bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 p-3.5 space-y-2.5 min-w-0 overflow-hidden">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[12.5px] font-bold text-[#12141A] dark:text-white">
                    <Users className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8] shrink-0" />
                    <span>Перемкнути співробітника (Клас доступу)</span>
                  </div>
                  <span className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">одразу змінює права та статистику</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {employees.map((emp) => {
                    const active = emp.employeeId === profile.employeeId;
                    const roleLabel = emp.assignedOutlet
                      ? `Каса ${emp.assignedOutlet.replace('Точка «', '').replace('»', '')}`
                      : emp.accessLevel.split(' · ')[0];
                    return (
                      <button
                        key={emp.employeeId}
                        type="button"
                        onClick={() => onSwitchEmployee(emp.employeeId)}
                        className={`h-8 px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] shadow-xs'
                            : 'bg-white/85 dark:bg-white/10 text-[#4B5263] dark:text-[#D1D6E3] border border-black/8 dark:border-white/15 hover:bg-white dark:hover:bg-white/15'
                        }`}
                      >
                        <span className="font-bold">{emp.displayName}</span>
                        <span className={active ? 'text-white/75 dark:text-[#12141A]/75' : 'text-[#8A91A3] dark:text-[#A8B7CE]'}>
                          · {roleLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Services Quick Actions: Personal Telegram & Personal Assistant */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenMyTelegramChat();
                }}
                className="rounded-[16px] bg-[#DFF2FC]/80 dark:bg-[#1FA4DC]/20 border border-white dark:border-white/15 p-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#DFF2FC] dark:hover:bg-[#1FA4DC]/30 transition-colors cursor-pointer min-w-0"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-[10px] bg-white/85 dark:bg-white/15 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center shrink-0">
                    <Send className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold text-[#12141A] dark:text-white truncate">
                      Telegram у сервісі
                    </div>
                    <div className="text-[11.5px] text-[#004B9B] dark:text-[#7CD4F8] truncate">
                      Усі чати через MTProto
                    </div>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAssistant();
                }}
                className="rounded-[16px] bg-white/85 dark:bg-white/10 border border-white dark:border-white/15 p-3.5 flex items-center justify-between gap-3 text-left hover:bg-white dark:hover:bg-white/15 transition-colors cursor-pointer min-w-0"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-[10px] bg-[#FFF5D6] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#F4C44E] inline-flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold text-[#12141A] dark:text-white truncate">
                      Персональний асистент
                    </div>
                    <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">
                      Підказки для класу «{classDefinition.shortName}»
                    </div>
                  </div>
                </div>
              </button>
            </div>

            {/* Compact Live Activity Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-[16px] bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 p-3.5 flex items-center gap-3 min-w-0 overflow-hidden">
                <span className="w-9 h-9 rounded-[10px] bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" strokeWidth={1.6} />
                </span>
                <div className="min-w-0">
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">Замовлень у роботі</div>
                  <div className="text-[18px] font-bold text-[#12141A] dark:text-white tabular-nums leading-tight">
                    {activeOrdersCount}
                  </div>
                </div>
              </div>

              <div className="rounded-[16px] bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 p-3.5 flex items-center gap-3 min-w-0 overflow-hidden">
                <span className="w-9 h-9 rounded-[10px] bg-[#FFE9A8]/70 dark:bg-[#FFE9A8]/20 text-[#7A5400] dark:text-[#FFE9A8] inline-flex items-center justify-center shrink-0">
                  <CheckSquare className="w-4 h-4" strokeWidth={1.6} />
                </span>
                <div className="min-w-0">
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">Відкритих задач</div>
                  <div className="text-[18px] font-bold text-[#12141A] dark:text-white tabular-nums leading-tight">
                    {openTasksCount}
                  </div>
                </div>
              </div>

              <div className="rounded-[16px] bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 p-3.5 flex items-center gap-3 min-w-0 overflow-hidden">
                <span className="w-9 h-9 rounded-[10px] bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091] inline-flex items-center justify-center shrink-0">
                  <Calendar className="w-4 h-4" strokeWidth={1.6} />
                </span>
                <div className="min-w-0">
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">У команді з</div>
                  <div className="text-[16px] font-bold text-[#12141A] dark:text-white tabular-nums leading-tight">
                    {profile.hireDate}
                  </div>
                </div>
              </div>
            </div>

            {/* Class & Access Matrix inside Modal */}
            <div className="rounded-[18px] bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 p-4 space-y-3 min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#3F9B5B] shrink-0" />
                  <h3 className="text-[14px] font-bold text-[#12141A] dark:text-white">
                    Клас: {classDefinition.name}
                  </h3>
                </div>
                <span className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  Доступно {classDefinition.allowedScreens.length} з 17 модулів
                </span>
              </div>

              <p className="text-[12.5px] text-[#5D6475] dark:text-[#B5BDCE]">
                {classDefinition.description}
              </p>

              <div className="flex flex-wrap gap-1.5">
                {classDefinition.allowedScreens.map((sc) => (
                  <span
                    key={sc}
                    className="px-2.5 py-0.5 rounded-full bg-[#3F9B5B]/12 text-[#2C7B45] dark:text-[#6EE091] text-[11px] font-semibold"
                  >
                    {SCREEN_LABELS[sc]}
                  </span>
                ))}
              </div>

              {classDefinition.restrictedAreas.length > 0 && (
                <div className="pt-1 border-t border-black/5 dark:border-white/10 text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] flex items-start gap-1.5">
                  <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>Обмежено: {classDefinition.restrictedAreas.join(' · ')}</span>
                </div>
              )}
            </div>

            {/* Position & Personal Info Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Посада та робочі параметри */}
              <div className="rounded-[18px] bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 p-4 space-y-3 min-w-0 overflow-hidden">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-[9px] bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center shrink-0">
                    <Briefcase className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </span>
                  <h3 className="text-[14px] font-bold text-[#12141A] dark:text-white truncate">
                    Посада та відповідальність
                  </h3>
                </div>

                <dl className="space-y-2.5 text-[12.5px] min-w-0">
                  <div className="min-w-0">
                    <dt className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Посада</dt>
                    <dd className="font-semibold text-[#12141A] dark:text-white break-words">
                      {profile.position}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Підрозділ</dt>
                    <dd className="text-[#2B303C] dark:text-[#D1D6E3] flex items-center gap-1.5 min-w-0">
                      <Building2 className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                      <span className="truncate">{profile.department}</span>
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Робоча точка</dt>
                    <dd className="text-[#2B303C] dark:text-[#D1D6E3] flex items-center gap-1.5 min-w-0">
                      <Store className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                      <span className="truncate">{profile.primaryOutlet}</span>
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Графік роботи</dt>
                    <dd className="text-[#2B303C] dark:text-[#D1D6E3] flex items-center gap-1.5 min-w-0">
                      <Clock className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                      <span className="truncate">{profile.workSchedule}</span>
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Особисті дані та контакти */}
              <div className="rounded-[18px] bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 p-4 space-y-3 min-w-0 overflow-hidden">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-[9px] bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center shrink-0">
                    <User className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </span>
                  <h3 className="text-[14px] font-bold text-[#12141A] dark:text-white truncate">
                    Особисті дані та контакти
                  </h3>
                </div>

                <dl className="space-y-2.5 text-[12.5px] min-w-0">
                  <div className="min-w-0">
                    <dt className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Повне ім’я</dt>
                    <dd className="font-semibold text-[#12141A] dark:text-white truncate">
                      {profile.fullName}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Електронна пошта</dt>
                    <dd className="text-[#2B303C] dark:text-[#D1D6E3] flex items-center gap-1.5 min-w-0">
                      <Mail className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                      <span className="truncate">{profile.email}</span>
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Телефон</dt>
                    <dd className="text-[#2B303C] dark:text-[#D1D6E3] flex items-center gap-1.5 min-w-0 tabular-nums">
                      <Phone className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                      <span className="truncate">{profile.phone}</span>
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Telegram</dt>
                    <dd className="text-[#2B303C] dark:text-[#D1D6E3] flex items-center gap-1.5 min-w-0">
                      <Send className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                      <span className="truncate">{profile.telegram || 'Не вказано'}</span>
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Місто та адреса</dt>
                    <dd className="text-[#2B303C] dark:text-[#D1D6E3] flex items-center gap-1.5 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                      <span className="truncate">{profile.city}</span>
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Operational Preferences */}
            <div className="rounded-[18px] bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0 overflow-hidden">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-8 h-8 rounded-[10px] bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4" strokeWidth={1.6} />
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[#12141A] dark:text-white truncate">
                    Сповіщення про задачі та нагадування класу
                  </div>
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">
                    Щоденний підсумок у Telegram ({profile.telegram})
                  </div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={profile.telegramAlerts}
                aria-label="Сповіщення в Telegram"
                onClick={onToggleTelegramAlerts}
                className={`w-[44px] h-[26px] rounded-full p-0.5 flex items-center transition-colors cursor-pointer shrink-0 ${
                  profile.telegramAlerts ? 'bg-[#12141A] dark:bg-white' : 'bg-[#8A91A3]/40'
                }`}
              >
                <span
                  className={`block w-[22px] h-[22px] rounded-full transition-transform ${
                    profile.telegramAlerts
                      ? 'translate-x-[18px] bg-white dark:bg-[#12141A]'
                      : 'translate-x-0 bg-white'
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              {canOpenSettings ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="h-9 px-4 rounded-full bg-white/80 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12.5px] font-medium text-[#12141A] dark:text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer hover:bg-white dark:hover:bg-white/15 transition-colors"
                >
                  <Settings className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
                  <span>Класи і налаштування</span>
                </button>
              ) : (
                <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Налаштування системи доступні власнику</span>
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLogout();
                }}
                className="h-9 px-4 rounded-full bg-[#FDE8E6] dark:bg-[#D93829]/20 text-[#A82419] dark:text-[#FF8C82] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer hover:opacity-90 transition-opacity"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" strokeWidth={1.7} />
                <span>Вийти із системи</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
