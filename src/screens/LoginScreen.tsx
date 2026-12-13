import React, { useState } from 'react';
import {
  ArrowRight,
  Boxes,
  Check,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Moon,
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
  onLogin: (payload: {
    login: string;
    password: string;
    rememberSession: boolean;
    initialScreen: NavScreenId;
    selectedEmployeeId?: string;
  }) => void;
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
  onLogin,
}) => {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);
  const [workspace, setWorkspace] = useState<NavScreenId>('home');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');

  const handleSelectEmployeePreset = (emp: UserProfile) => {
    setSelectedEmployeeId(emp.employeeId);
    setLogin(emp.email);
    if (emp.classId === 'warehouse_keeper') {
      setWorkspace('warehouse');
    } else if (emp.classId === 'cashier') {
      setWorkspace('pos');
    } else {
      setWorkspace('home');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onLogin({
      login,
      password,
      rememberSession,
      initialScreen: workspace,
      selectedEmployeeId: selectedEmployeeId || undefined,
    });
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
                Єдина платформа з ролями доступу для власника, складу, роздрібної каси та бухгалтерії.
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
                    Замовлення, ліди та чати в Telegram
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
            <p className="text-[12px] text-[#A8C7E8]">
              Одеса · 3 власні роздрібні точки · Склад і доставка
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

              <span className="hidden lg:inline text-[12.5px] font-medium text-[#6C788C] dark:text-[#9FB2CC]">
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
                Вхід у систему
              </h1>
              <p className="text-[13px] sm:text-[13.5px] text-[#5D6475] dark:text-[#96A7C2]">
                Оберіть профіль доступу або увійдіть із порожніми полями
              </p>
            </div>

            {/* Quick Class / Employee Grid Selector (horizontal strip on mobile, 2-col grid on sm+) */}
            <div className="mb-4 space-y-1.5 sm:space-y-2">
              <div className="text-[12px] font-semibold text-[#5D6475] dark:text-[#9FB2CC]">
                Швидкий вибір класу доступу
              </div>
              <div className="flex sm:grid sm:grid-cols-2 gap-2 overflow-x-auto sm:overflow-visible no-scrollbar pb-0.5 sm:pb-0">
                {employees.map((emp, idx) => {
                  const active = selectedEmployeeId === emp.employeeId;
                  const cls = classesMap[emp.classId];
                  const roleOrOutlet = emp.assignedOutlet
                    ? emp.assignedOutlet.replace('Точка «', '').replace('»', '')
                    : cls?.shortName;
                  const spanLast = idx === employees.length - 1 && employees.length % 2 === 1;

                  return (
                    <button
                      key={emp.employeeId}
                      type="button"
                      onClick={() => handleSelectEmployeePreset(emp)}
                      className={`h-10 px-2.5 rounded-full border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer shrink-0 sm:shrink min-w-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1FA4DC] ${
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

                      {active && (
                        <Check
                          className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#F4C44E] shrink-0"
                          strokeWidth={2.4}
                        />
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
                    }}
                    placeholder="Даніїл або daniil.kovalenko@pinta.ua"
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
                  Пароль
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
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Можна залишити порожнім"
                    autoComplete="current-password"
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

              <div className="flex items-center justify-between pt-0.5">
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

                <span className="text-[11.5px] font-medium text-[#D93829] dark:text-[#F4C44E]">
                  Демо-доступ
                </span>
              </div>

              <button
                type="submit"
                className="mt-1 w-full h-11 px-5 rounded-full bg-[#004B9B] hover:bg-[#053A75] dark:bg-[#1FA4DC] dark:hover:bg-[#36B6EC] text-white dark:text-[#041324] text-[14px] font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.99] transition cursor-pointer whitespace-nowrap shadow-[0_8px_20px_-6px_rgba(0,75,155,0.45)] dark:shadow-[0_8px_22px_-6px_rgba(31,164,220,0.40)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1FA4DC]"
              >
                <span>Увійти в систему</span>
                <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={1.9} />
              </button>

              <p className="text-center text-[12px] text-[#6C788C] dark:text-[#9FB2CC] pt-0.5">
                Поля форми можна залишити порожніми для швидкого входу
              </p>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
};
