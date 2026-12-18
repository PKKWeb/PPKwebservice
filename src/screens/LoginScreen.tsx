import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Boxes,
  Check,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  Moon,
  ShieldCheck,
  Store,
  Sun,
  User,
} from 'lucide-react';
import type {
  EmployeeClassDefinition,
  EmployeeClassId,
  NavScreenId,
  UserProfile,
} from '../types/crm';
import { BrandLogo } from '../components/BrandLogo';

interface LoginScreenProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  employees: UserProfile[];
  classesMap: Record<EmployeeClassId, EmployeeClassDefinition>;
  passwordStatus?: Record<string, boolean>;
  passwordRequired?: boolean;
  onLogin: (payload: {
    mode: 'login' | 'setup';
    login: string;
    password: string;
    rememberSession: boolean;
    initialScreen: NavScreenId;
    selectedEmployeeId?: string;
  }) => Promise<{ ok: boolean; errorMessage?: string }>;
}

const WORKSPACE_OPTIONS: { id: NavScreenId; label: string }[] = [
  { id: 'home', label: 'Офіс' },
  { id: 'warehouse', label: 'Склад' },
  { id: 'pos', label: 'Каса' },
];

export const LoginScreen: React.FC<LoginScreenProps> = ({
  darkMode,
  onToggleDarkMode,
  employees,
  classesMap,
  passwordStatus = {},
  passwordRequired = false,
  onLogin,
}) => {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);
  const [workspace, setWorkspace] = useState<NavScreenId>('home');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [manualMode, setManualMode] = useState<'auto' | 'login' | 'setup'>('auto');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const matchedEmployee = useMemo(() => {
    if (selectedEmployeeId) {
      return employees.find((e) => e.employeeId === selectedEmployeeId) ?? null;
    }
    const norm = login.trim().toLowerCase();
    if (!norm) return null;
    return (
      employees.find(
        (e) =>
          e.email.toLowerCase() === norm ||
          e.displayName.toLowerCase() === norm ||
          e.fullName.toLowerCase() === norm ||
          e.telegram.toLowerCase() === norm
      ) ?? null
    );
  }, [employees, login, selectedEmployeeId]);

  const effectiveMode: 'login' | 'setup' = useMemo(() => {
    if (manualMode !== 'auto') return manualMode;
    if (passwordRequired && matchedEmployee && passwordStatus[matchedEmployee.employeeId] === false) {
      return 'setup';
    }
    return 'login';
  }, [manualMode, matchedEmployee, passwordRequired, passwordStatus]);

  const getDefaultWorkspaceForEmployee = (emp: UserProfile): NavScreenId => {
    if (emp.classId === 'warehouse_keeper') return 'warehouse';
    if (emp.classId === 'cashier') return 'pos';
    return 'home';
  };

  const handleQuickDemoLogin = async (emp: UserProfile) => {
    if (submitting) return;
    setSelectedEmployeeId(emp.employeeId);
    setLogin(emp.email);
    setErrorMessage(null);
    setManualMode('auto');
    const targetWorkspace = getDefaultWorkspaceForEmployee(emp);
    setWorkspace(targetWorkspace);

    setSubmitting(true);
    try {
      const result = await onLogin({
        mode: 'login',
        login: emp.email,
        password: '',
        rememberSession,
        initialScreen: targetWorkspace,
        selectedEmployeeId: emp.employeeId,
      });
      if (!result.ok) {
        setErrorMessage(result.errorMessage || 'Не вдалося виконати демо-вхід.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectEmployeePreset = (emp: UserProfile) => {
    if (!passwordRequired && effectiveMode === 'login') {
      void handleQuickDemoLogin(emp);
      return;
    }
    setSelectedEmployeeId(emp.employeeId);
    setLogin(emp.email);
    setErrorMessage(null);
    setManualMode('auto');
    setWorkspace(getDefaultWorkspaceForEmployee(emp));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    const fallbackOwner = !passwordRequired && effectiveMode === 'login' ? employees[0] : undefined;
    const resolvedLogin = login.trim() || (!selectedEmployeeId && fallbackOwner ? fallbackOwner.email : '');
    const resolvedSelectedId =
      selectedEmployeeId || (!login.trim() && fallbackOwner ? fallbackOwner.employeeId : undefined);

    if (!resolvedLogin && !resolvedSelectedId) {
      setErrorMessage('Вкажіть логін або оберіть співробітника зі списку.');
      return;
    }

    if (effectiveMode === 'setup') {
      if (password.length < 6) {
        setErrorMessage('Для активації профілю пароль має містити щонайменше 6 символів.');
        return;
      }
      if (confirmPassword && confirmPassword !== password) {
        setErrorMessage('Паролі не збігаються. Перевірте підтвердження.');
        return;
      }
    } else if (passwordRequired && password.length === 0) {
      setErrorMessage('Введіть пароль співробітника для входу.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await onLogin({
        mode: effectiveMode,
        login: resolvedLogin,
        password,
        rememberSession,
        initialScreen: workspace,
        selectedEmployeeId: resolvedSelectedId,
      });
      if (!result.ok) {
        setErrorMessage(result.errorMessage || 'Не вдалося виконати вхід.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-shell-canvas min-h-screen flex items-center justify-center p-4 sm:p-6 md:p-8">
      <div className="relative z-10 w-full max-w-[1040px] rounded-[32px] overflow-hidden grid grid-cols-1 lg:grid-cols-12 border border-black/8 dark:border-white/14 shadow-[0_24px_64px_-16px_rgba(0,30,72,0.18)] dark:shadow-[0_28px_72px_-12px_rgba(0,2,12,0.78)]">
        {/* Left Brand Showcase Panel matching the Nautical Aside Capsule */}
        <section
          aria-label="Огляд системи Пивна Кают Компанія"
          className="hidden lg:flex lg:col-span-5 relative overflow-hidden bg-gradient-to-b from-[#0E5EB8] via-[#074185] to-[#021936] dark:from-[#0A4791] dark:via-[#052D60] dark:to-[#011126] text-white p-8 xl:p-9 flex-col justify-between min-w-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]"
        >
          {/* Ambient nautical light accents */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full bg-[#1FA4DC]/25 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-20 w-64 h-64 rounded-full bg-[#E5A924]/18 blur-3xl"
          />

          <div className="relative space-y-6">
            {/* Brand Lockup */}
            <div className="flex items-center gap-3.5 min-w-0">
              <BrandLogo
                variant="full"
                className="w-[76px] h-[76px] shrink-0 drop-shadow-[0_8px_18px_rgba(0,8,24,0.38)]"
              />
              <div className="flex flex-col leading-tight min-w-0">
                <span className="text-[18px] font-bold tracking-normal [word-spacing:0.06em] text-white">
                  Пивна Кают Компанія
                </span>
                <span className="text-[12px] font-semibold text-[#F4C44E] mt-1">
                  Одеса · Система управління бізнесом
                </span>
              </div>
            </div>

            {/* Hero Headline */}
            <div className="space-y-2.5 pt-1">
              <h2 className="text-[30px] xl:text-[34px] font-bold tracking-[-0.025em] leading-[1.15] text-balance text-white">
                Керуйте бізнесом{' '}
                <span className="text-[#8AD7FA]">в одній системі</span>
              </h2>
              <p className="text-[13.5px] leading-relaxed text-[#D7E8FA] max-w-[38ch]">
                Єдина платформа із серверною авторизацією, захищеними сесіями та розмежуванням прав доступу.
              </p>
            </div>

            {/* Domain Capabilities */}
            <div className="divide-y divide-white/12 pt-1">
              <div className="py-3.5 first:pt-0 flex items-start gap-3.5">
                <span className="w-9 h-9 rounded-full bg-white/10 border border-white/15 flex items-center justify-center shrink-0 text-[#F4C44E]">
                  <FileText className="w-[18px] h-[18px]" strokeWidth={1.65} />
                </span>
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold text-white">
                    Замовлення, переміщення та чати в Telegram
                  </p>
                  <p className="text-[12.5px] text-[#BDD7F3] mt-0.5 leading-snug">
                    Профіль Telegram і персональний асистент для кожного співробітника
                  </p>
                </div>
              </div>

              <div className="py-3.5 flex items-start gap-3.5">
                <span className="w-9 h-9 rounded-full bg-white/10 border border-white/15 flex items-center justify-center shrink-0 text-[#7CD4F8]">
                  <Boxes className="w-[18px] h-[18px]" strokeWidth={1.65} />
                </span>
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold text-white">
                    Склад і маршрути по точках
                  </p>
                  <p className="text-[12.5px] text-[#BDD7F3] mt-0.5 leading-snug">
                    Залишки у літрах, кегах та кг із листами комплектації
                  </p>
                </div>
              </div>

              <div className="py-3.5 last:pb-0 flex items-start gap-3.5">
                <span className="w-9 h-9 rounded-full bg-white/10 border border-white/15 flex items-center justify-center shrink-0 text-[#F4C44E]">
                  <Store className="w-[18px] h-[18px]" strokeWidth={1.65} />
                </span>
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold text-white">
                    Каса POS, фінанси та статистика ролей
                  </p>
                  <p className="text-[12.5px] text-[#BDD7F3] mt-0.5 leading-snug">
                    Офлайн-чеки на точках, каса й індивідуальні KPI за посадами
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="relative pt-5 mt-5 border-t border-white/12 flex items-center justify-between gap-3">
            <p className="text-[12px] text-[#A8C7E8] inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#6EE091] shrink-0" />
              <span>Захищено scrypt · HttpOnly · CSRF Origin Guard</span>
            </p>
            <span
              aria-hidden="true"
              className="w-10 h-1 rounded-full bg-gradient-to-r from-[#D93829] via-[#E5A924] to-[#1FA4DC] shrink-0"
            />
          </div>
        </section>

        {/* Right Workspace Auth Canvas */}
        <section className="lg:col-span-7 bg-white dark:bg-[#0D1522] p-5 sm:p-8 xl:p-9 flex flex-col justify-center min-w-0">
          <div className="w-full max-w-[490px] mx-auto">
            {/* Top Header Row */}
            <div className="flex items-center justify-between gap-3 mb-4 sm:mb-5">
              <div className="flex items-center gap-2.5 lg:hidden min-w-0">
                <BrandLogo variant="compact" className="w-10 h-10 shrink-0" />
                <span className="flex flex-col leading-tight min-w-0">
                  <span className="text-[14px] font-bold tracking-normal [word-spacing:0.06em] text-[#004B9B] dark:text-white truncate">
                    Пивна Кают Компанія
                  </span>
                  <span className="text-[11px] font-semibold text-[#D93829] dark:text-[#F4C44E]">
                    Одеса
                  </span>
                </span>
              </div>

              <span className="hidden lg:inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#6C788C] dark:text-[#9FB2CC]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#3F9B5B]" />
                Авторизація співробітника
              </span>

              <button
                type="button"
                onClick={onToggleDarkMode}
                aria-pressed={darkMode}
                aria-label={darkMode ? 'Увімкнути світлу тему' : 'Увімкнути темну тему'}
                className="h-9 px-3.5 rounded-full bg-[#F4F7FB] dark:bg-[#142033] border border-[#E2E8F2] dark:border-white/14 inline-flex items-center gap-2 text-[12.5px] font-medium text-[#2B303C] dark:text-[#E5ECF7] hover:bg-[#E9F0F8] dark:hover:bg-[#1B2B44] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1FA4DC]"
              >
                {darkMode ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-[#F4C44E] shrink-0" strokeWidth={1.8} />
                    <span>Світла</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-[#004B9B] shrink-0" strokeWidth={1.8} />
                    <span>Темна</span>
                  </>
                )}
              </button>
            </div>

            {/* Form Title */}
            <div className="space-y-1 mb-4 sm:mb-5">
              <h1 className="text-[26px] sm:text-[32px] font-bold tracking-[-0.02em] leading-[1.12] text-[#12141A] dark:text-white text-balance">
                {effectiveMode === 'setup' ? 'Активація профілю' : 'Вхід у систему'}
              </h1>
              <p className="text-[13px] sm:text-[13.5px] text-[#5D6475] dark:text-[#96A7C2]">
                {effectiveMode === 'setup'
                  ? 'Задайте персональний пароль співробітника (від 6 символів).'
                  : passwordRequired
                  ? 'Оберіть співробітника або введіть логін та персональний пароль.'
                  : 'Оберіть співробітника або введіть логін — на час демонстрації пароль не обов’язковий.'}
              </p>
            </div>

            {/* Instant 1-Click Demo Entry Banner */}
            {!passwordRequired && effectiveMode === 'login' && employees[0] && (
              <div className="mb-4">
                <button
                  type="button"
                  disabled={submitting}
                  data-testid="demo-quick-login-btn"
                  onClick={() => void handleQuickDemoLogin(employees[0])}
                  className="w-full h-11 px-4 rounded-full bg-[#004B9B] hover:bg-[#053A75] dark:bg-[#1FA4DC] dark:hover:bg-[#36B6EC] text-white dark:text-[#041324] text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition cursor-pointer shadow-[0_8px_20px_-6px_rgba(0,75,155,0.45)] dark:shadow-[0_8px_22px_-6px_rgba(31,164,220,0.40)] disabled:opacity-65 disabled:cursor-not-allowed"
                >
                  <span>
                    {submitting
                      ? 'Вхід у демо…'
                      : `Демо-вхід в 1 клік (${employees[0].displayName} · Власник)`}
                  </span>
                  <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={2} />
                </button>
              </div>
            )}

            {/* Quick Class / Employee Grid Selector */}
            <div className="mb-4 space-y-1.5 sm:space-y-2">
              <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-[#5D6475] dark:text-[#9FB2CC]">
                <span>
                  {!passwordRequired && effectiveMode === 'login'
                    ? 'Або миттєвий демо-вхід за роллю (1 клік)'
                    : 'Оберіть обліковий запис співробітника'}
                </span>
              </div>
              <div className="flex sm:grid sm:grid-cols-2 gap-2 overflow-x-auto sm:overflow-visible no-scrollbar pb-0.5 sm:pb-0">
                {employees.map((emp, idx) => {
                  const active = selectedEmployeeId === emp.employeeId;
                  const cls = classesMap[emp.classId];
                  const roleOrOutlet = emp.assignedOutlet
                    ? emp.assignedOutlet.replace('Точка «', '').replace('»', '')
                    : cls?.shortName;
                  const spanLast = idx === employees.length - 1 && employees.length % 2 === 1;
                  const isActivated = passwordStatus[emp.employeeId] === true;
                  const isDemoQuickClick = !passwordRequired && effectiveMode === 'login';

                  return (
                    <button
                      key={emp.employeeId}
                      type="button"
                      disabled={submitting}
                      data-testid={`login-emp-${emp.employeeId}`}
                      onClick={() => handleSelectEmployeePreset(emp)}
                      className={`h-10 px-2.5 rounded-full border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer shrink-0 sm:shrink min-w-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1FA4DC] disabled:opacity-60 ${
                        spanLast ? 'sm:col-span-2' : ''
                      } ${
                        active
                          ? 'bg-[#EAF4FD] dark:bg-[#1FA4DC]/18 border-[#004B9B]/55 dark:border-[#1FA4DC] text-[#003670] dark:text-white'
                          : 'bg-[#F8FAFD] dark:bg-[#142033] border-[#E3EAF3] dark:border-white/10 text-[#1E2430] dark:text-[#DCE5F2] hover:bg-[#EEF4FB] dark:hover:bg-[#1B2B44] hover:border-[#C9D8EC] dark:hover:border-white/20'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-full text-[11px] font-bold inline-flex items-center justify-center shrink-0 ${
                            active
                              ? 'bg-[#004B9B] dark:bg-[#1FA4DC] text-white dark:text-[#041324]'
                              : 'bg-[#E2EDF9] dark:bg-white/10 text-[#004B9B] dark:text-[#8AD7FA]'
                          }`}
                        >
                          {emp.initial}
                        </span>
                        <span className="text-[12.5px] font-semibold truncate">
                          {emp.displayName}
                        </span>
                        <span
                          className={`text-[11.5px] truncate ${
                            active
                              ? 'text-[#004B9B]/80 dark:text-[#B9E6FC]'
                              : 'text-[#6C788C] dark:text-[#9FB2CC]'
                          }`}
                        >
                          · {roleOrOutlet}
                        </span>
                      </span>

                      {active ? (
                        <Check
                          className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#F4C44E] shrink-0"
                          strokeWidth={2.4}
                        />
                      ) : isDemoQuickClick ? (
                        <ArrowRight className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8] shrink-0" />
                      ) : isActivated ? (
                        <Lock className="w-3 h-3 text-[#3F9B5B] shrink-0" />
                      ) : (
                        <KeyRound className="w-3 h-3 text-[#8A91A3] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Segmented Start Workspace Selector */}
            <div
              role="tablist"
              aria-label="Стартовий розділ"
              className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#F2F6FA] dark:bg-[#131F32] border border-[#E2E8F2] dark:border-white/10 mb-4"
            >
              {WORKSPACE_OPTIONS.map((opt) => {
                const active = workspace === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setWorkspace(opt.id)}
                    className={`h-8.5 rounded-full text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1FA4DC] ${
                      active
                        ? 'bg-white dark:bg-[#1E3250] text-[#004B9B] dark:text-white font-semibold shadow-xs border border-black/6 dark:border-white/14'
                        : 'text-[#5D6475] dark:text-[#92A3BE] hover:text-[#12141A] dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {errorMessage && (
              <div
                role="alert"
                data-testid="login-error-alert"
                className="mb-3.5 px-3.5 py-2.5 rounded-[16px] bg-[#FDE8E6] dark:bg-[#D93829]/20 border border-[#D93829]/25 text-[#A82419] dark:text-[#FF9E96] text-[12.5px] font-medium flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="login-username"
                  className="block text-[12.5px] font-medium text-[#4B5568] dark:text-[#B5C4DA]"
                >
                  Логін або email
                </label>
                <div className="relative">
                  <User
                    className="w-4 h-4 text-[#8A91A3] dark:text-[#96A8C2] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.65}
                  />
                  <input
                    id="login-username"
                    type="text"
                    value={login}
                    onChange={(e) => {
                      setLogin(e.target.value);
                      if (selectedEmployeeId) setSelectedEmployeeId('');
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="daniil.kovalenko@pinta.ua"
                    autoComplete="username"
                    className="w-full h-11 pl-11 pr-4 rounded-full bg-[#F7FAFD] dark:bg-[#131F32] border border-[#DCE4EF] dark:border-white/12 text-[14px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none focus:ring-2 focus:ring-[#1FA4DC]/55 focus:border-[#1FA4DC] transition"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-[12.5px] font-medium text-[#4B5568] dark:text-[#B5C4DA]"
                >
                  {effectiveMode === 'setup'
                    ? 'Новий пароль (мін. 6 символів)'
                    : passwordRequired
                    ? 'Пароль'
                    : 'Пароль (необов’язково на час демо)'}
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-[#8A91A3] dark:text-[#96A8C2] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.65}
                  />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder={
                      effectiveMode === 'setup'
                        ? 'Встановіть надійний пароль (від 6 символів)'
                        : passwordRequired
                        ? 'Введіть ваш пароль'
                        : 'Можна залишити порожнім'
                    }
                    autoComplete={effectiveMode === 'setup' ? 'new-password' : 'current-password'}
                    className="w-full h-11 pl-11 pr-12 rounded-full bg-[#F7FAFD] dark:bg-[#131F32] border border-[#DCE4EF] dark:border-white/12 text-[14px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none focus:ring-2 focus:ring-[#1FA4DC]/55 focus:border-[#1FA4DC] transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Приховати пароль' : 'Показати пароль'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] dark:text-[#9FB2CC] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" strokeWidth={1.65} />
                    ) : (
                      <Eye className="w-4 h-4" strokeWidth={1.65} />
                    )}
                  </button>
                </div>
              </div>

              {effectiveMode === 'setup' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-password-confirm"
                    className="block text-[12.5px] font-medium text-[#4B5568] dark:text-[#B5C4DA]"
                  >
                    Підтвердження пароля
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-[#8A91A3] dark:text-[#96A8C2] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                      strokeWidth={1.65}
                    />
                    <input
                      id="login-password-confirm"
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (errorMessage) setErrorMessage(null);
                      }}
                      placeholder="Повторіть пароль"
                      autoComplete="new-password"
                      className="w-full h-11 pl-11 pr-4 rounded-full bg-[#F7FAFD] dark:bg-[#131F32] border border-[#DCE4EF] dark:border-white/12 text-[14px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none focus:ring-2 focus:ring-[#1FA4DC]/55 focus:border-[#1FA4DC] transition"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-0.5 gap-2">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={rememberSession}
                    aria-label="Запам’ятати сесію"
                    onClick={() => setRememberSession((v) => !v)}
                    className={`w-[42px] h-[24px] rounded-full p-0.5 flex items-center transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1FA4DC] ${
                      rememberSession
                        ? 'bg-[#004B9B] dark:bg-[#1FA4DC]'
                        : 'bg-[#CBD5E1] dark:bg-white/20'
                    }`}
                  >
                    <span
                      className={`block w-[20px] h-[20px] rounded-full transition-transform shadow-xs ${
                        rememberSession
                          ? 'translate-x-[18px] bg-white dark:bg-[#041324]'
                          : 'translate-x-0 bg-white'
                      }`}
                    />
                  </button>
                  <span className="text-[13px] font-medium text-[#2B303C] dark:text-[#D1DCEE]">
                    Запам’ятати сесію
                  </span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setManualMode(effectiveMode === 'setup' ? 'login' : 'setup');
                    setErrorMessage(null);
                  }}
                  className="text-[12px] font-medium text-[#004B9B] dark:text-[#7CD4F8] hover:underline cursor-pointer shrink-0"
                >
                  {effectiveMode === 'setup'
                    ? passwordRequired
                      ? 'Вже є пароль?'
                      : 'Увійти без пароля'
                    : passwordRequired
                    ? 'Перший вхід?'
                    : 'Задати пароль?'}
                </button>
              </div>

              <button
                type="submit"
                disabled={submitting}
                data-testid="login-submit-btn"
                className="mt-1 w-full h-11 px-5 rounded-full bg-[#004B9B] hover:bg-[#053A75] dark:bg-[#1FA4DC] dark:hover:bg-[#36B6EC] text-white dark:text-[#041324] text-[14px] font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.99] transition cursor-pointer whitespace-nowrap shadow-[0_8px_20px_-6px_rgba(0,75,155,0.45)] dark:shadow-[0_8px_22px_-6px_rgba(31,164,220,0.40)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1FA4DC] disabled:opacity-65 disabled:cursor-not-allowed"
              >
                <span>
                  {submitting
                    ? 'Перевірка…'
                    : effectiveMode === 'setup'
                    ? 'Активувати та увійти'
                    : 'Увійти в систему'}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={1.9} />
              </button>

              <p className="text-center text-[11.5px] text-[#6C788C] dark:text-[#9FB2CC] pt-0.5">
                {passwordRequired
                  ? 'Паролі зберігаються у вигляді scrypt-хешу з унікальною сіллю, сесія захищена HttpOnly cookie.'
                  : 'Демо-режим: пароль не обов’язковий · сесія захищена HttpOnly cookie та scrypt-модулем.'}
              </p>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
};
