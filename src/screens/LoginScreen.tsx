import React, { useState } from 'react';
import {
  ArrowRight,
  Beer,
  Boxes,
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
    <div className="pinta-canvas min-h-screen flex items-center justify-center p-4 md:p-8">
      <div className="w-full max-w-[980px] grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left desktop brand & overview glass panel */}
        <section
          aria-label="Огляд системи Пінта CRM"
          className="hidden lg:flex lg:col-span-6 hero-kpi-card rounded-[24px] p-8 flex-col justify-between min-w-0 overflow-hidden"
        >
          <div className="space-y-8">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-[12px] bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] inline-flex items-center justify-center shrink-0 shadow-sm">
                  <Beer className="w-5 h-5" strokeWidth={1.6} />
                </span>
                <div className="flex flex-col leading-tight">
                  <span className="text-[16px] font-bold tracking-tight text-[#12141A] dark:text-white">
                    Пінта
                  </span>
                  <span className="text-[11.5px] font-medium text-[#5D6475] dark:text-[#B5BDCE]">
                    CRM · Одеса
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="text-[36px] xl:text-[40px] font-bold tracking-[-0.02em] leading-[1.12] text-balance">
                <span className="text-[#12141A] dark:text-white">Керуйте бізнесом, </span>
                <span className="text-[#5D6475] dark:text-[#B5BDCE]">в одній системі</span>
              </h2>
              <p className="text-[14.5px] leading-relaxed text-[#2B303C] dark:text-[#D1D6E3] max-w-[40ch]">
                Єдина платформа з класами доступу для власника, менеджерів продажів, складу, роздрібної каси та бухгалтерії.
              </p>
            </div>

            <div className="divide-y divide-black/10 dark:divide-white/10">
              <div className="py-3.5 first:pt-0 flex items-start gap-3.5">
                <span className="w-8 h-8 rounded-[10px] bg-white/75 dark:bg-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
                  <FileText className="w-[18px] h-[18px]" strokeWidth={1.5} />
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-[#12141A] dark:text-white">
                    Замовлення, ліди та чати в Telegram
                  </p>
                  <p className="text-[13px] text-[#5D6475] dark:text-[#B5BDCE]">
                    Профіль Telegram і персональний асистент для кожного співробітника
                  </p>
                </div>
              </div>

              <div className="py-3.5 flex items-start gap-3.5">
                <span className="w-8 h-8 rounded-[10px] bg-white/75 dark:bg-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
                  <Boxes className="w-[18px] h-[18px]" strokeWidth={1.5} />
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-[#12141A] dark:text-white">
                    Склад і маршрути по точках
                  </p>
                  <p className="text-[13px] text-[#5D6475] dark:text-[#B5BDCE]">
                    Залишки у літрах, кегах та кг із листами комплектації
                  </p>
                </div>
              </div>

              <div className="py-3.5 last:pb-0 flex items-start gap-3.5">
                <span className="w-8 h-8 rounded-[10px] bg-white/75 dark:bg-white/10 flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
                  <Store className="w-[18px] h-[18px]" strokeWidth={1.5} />
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-[#12141A] dark:text-white">
                    Каса POS, облік 1С і статистика класів
                  </p>
                  <p className="text-[13px] text-[#5D6475] dark:text-[#B5BDCE]">
                    Офлайн-чеки на точках та індивідуальні KPI за посадами
                  </p>
                </div>
              </div>
            </div>
          </div>

          <p className="pt-6 text-[12.5px] text-[#5D6475] dark:text-[#B5BDCE]">
            Одеса · 3 власні точки · Бари та ресторани
          </p>
        </section>

        {/* Right glass Login form card */}
        <section className="lg:col-span-6 flex items-center justify-center min-w-0">
          <div className="glass-card rounded-[24px] p-6 sm:p-8 w-full max-w-[460px] min-w-0 overflow-hidden">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2.5 lg:hidden">
                <span className="w-9 h-9 rounded-[11px] bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] inline-flex items-center justify-center shrink-0 shadow-sm">
                  <Beer className="w-5 h-5" strokeWidth={1.6} />
                </span>
                <span className="flex flex-col leading-tight">
                  <span className="text-[15px] font-bold tracking-tight text-[#12141A] dark:text-white">
                    Пінта
                  </span>
                  <span className="text-[11px] font-medium text-[#8A91A3]">CRM</span>
                </span>
              </div>

              <span className="hidden lg:inline text-[13px] font-medium text-[#8A91A3]">
                Авторизація співробітника
              </span>

              <button
                type="button"
                onClick={onToggleDarkMode}
                aria-label={darkMode ? 'Увімкнути світлу тему' : 'Увімкнути темну тему'}
                className="w-9 h-9 rounded-full bg-white/65 dark:bg-white/10 border border-white/85 dark:border-white/15 inline-flex items-center justify-center text-[#5D6475] dark:text-[#D1D6E3] hover:text-[#12141A] dark:hover:text-white transition-colors cursor-pointer shrink-0"
              >
                {darkMode ? (
                  <Sun className="w-4 h-4" strokeWidth={1.6} />
                ) : (
                  <Moon className="w-4 h-4" strokeWidth={1.6} />
                )}
              </button>
            </div>

            <div className="space-y-1.5 mb-5">
              <h1 className="text-[32px] sm:text-[38px] font-bold tracking-[-0.02em] leading-[1.1]">
                <span className="text-[#12141A] dark:text-white">Вхід, </span>
                <span className="text-[#8A91A3]">у систему</span>
              </h1>
              <p className="text-[13.5px] text-[#5D6475] dark:text-[#9AA2B8]">
                Оберіть клас співробітника або увійдіть із порожніми полями
              </p>
            </div>

            {/* Quick Class / Employee Selector */}
            <div className="mb-4 space-y-1.5">
              <div className="text-[11.5px] font-medium text-[#8A91A3]">
                Швидкий вибір класу доступу
              </div>
              <div className="flex flex-wrap gap-1.5">
                {employees.map((emp) => {
                  const active = selectedEmployeeId === emp.employeeId;
                  const cls = classesMap[emp.classId];
                  return (
                    <button
                      key={emp.employeeId}
                      type="button"
                      onClick={() => handleSelectEmployeePreset(emp)}
                      className={`h-8 px-2.5 rounded-full text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                          : 'bg-white/75 dark:bg-white/10 border border-white/85 dark:border-white/15 text-[#2B303C] dark:text-[#D1D6E3] hover:bg-white'
                      }`}
                    >
                      <span
                        style={{ backgroundColor: cls?.badgeColor ?? '#8F94E8' }}
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                      />
                      <span>{emp.displayName}</span>
                      <span className={active ? 'opacity-75' : 'text-[#8A91A3]'}>
                        · {cls?.shortName}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Segmented control matching main CRM */}
            <div
              role="tablist"
              aria-label="Стартовий розділ"
              className="grid grid-cols-3 gap-1 p-1 rounded-full bg-white/55 dark:bg-white/10 border border-white/80 dark:border-white/10 mb-5"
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
                    className={`h-9 rounded-full text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] shadow-sm'
                        : 'text-[#5D6475] dark:text-[#B5BDCE] hover:text-[#12141A] dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="login-username"
                  className="block text-[13px] font-medium text-[#5D6475] dark:text-[#B5BDCE]"
                >
                  Логін або email
                </label>
                <div className="relative">
                  <User
                    className="w-4 h-4 text-[#8A91A3] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.6}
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
                    className="w-full h-11 pl-10 pr-4 rounded-[16px] bg-white/80 dark:bg-white/10 border border-white/95 dark:border-white/15 text-[14px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] focus:outline-none focus:ring-2 focus:ring-[#8F94E8]/60 transition"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-[13px] font-medium text-[#5D6475] dark:text-[#B5BDCE]"
                >
                  Пароль
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-[#8A91A3] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.6}
                  />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Можна залишити порожнім"
                    autoComplete="current-password"
                    className="w-full h-11 pl-10 pr-11 rounded-[16px] bg-white/80 dark:bg-white/10 border border-white/95 dark:border-white/15 text-[14px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] focus:outline-none focus:ring-2 focus:ring-[#8F94E8]/60 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Приховати пароль' : 'Показати пароль'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" strokeWidth={1.6} />
                    ) : (
                      <Eye className="w-4 h-4" strokeWidth={1.6} />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={rememberSession}
                    aria-label="Запам’ятати сесію"
                    onClick={() => setRememberSession((v) => !v)}
                    className={`w-[44px] h-[26px] rounded-full p-0.5 flex items-center transition-colors cursor-pointer shrink-0 ${
                      rememberSession
                        ? 'bg-[#12141A] dark:bg-white'
                        : 'bg-black/15 dark:bg-white/20'
                    }`}
                  >
                    <span
                      className={`block w-[22px] h-[22px] rounded-full transition-transform shadow-sm ${
                        rememberSession
                          ? 'translate-x-[18px] bg-white dark:bg-[#12141A]'
                          : 'translate-x-0 bg-white'
                      }`}
                    />
                  </button>
                  <span className="text-[13px] font-medium text-[#2B303C] dark:text-[#D1D6E3]">
                    Запам’ятати сесію
                  </span>
                </label>
              </div>

              <button
                type="submit"
                className="mt-2 w-full h-11 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[14px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 active:scale-[0.99] transition cursor-pointer whitespace-nowrap"
              >
                <span>Увійти в систему</span>
                <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={1.8} />
              </button>

              <p className="text-center text-[12px] text-[#8A91A3] pt-1">
                Поля форми можна залишити порожніми для швидкого входу
              </p>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
};
