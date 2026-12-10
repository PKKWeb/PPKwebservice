import React from 'react';
import {
  Home,
  FileText,
  Target,
  MessageCircle,
  Users,
  Package,
  Boxes,
  Store,
  BarChart2,
  CheckSquare,
  Sparkles,
  Search,
  AlertTriangle,
  Trash2,
  Settings,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  Beer,
  Menu,
  X,
  LogOut,
} from 'lucide-react';
import type { NavScreenId } from '../types/crm';

interface SidebarProps {
  activeScreen: NavScreenId;
  allowedScreens: NavScreenId[];
  onSelectScreen: (screen: NavScreenId) => void;
  leadsBadge: number;
  chatsBadge: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenSearch: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  userName?: string;
  userInitial?: string;
  userClassLabel?: string;
  onOpenProfile?: () => void;
  onLogout?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeScreen,
  allowedScreens,
  onSelectScreen,
  leadsBadge,
  chatsBadge,
  collapsed,
  onToggleCollapse,
  darkMode,
  onToggleDarkMode,
  onOpenSearch,
  mobileOpen,
  onCloseMobile,
  userName = 'Даніїл',
  userInitial = 'Д',
  userClassLabel = 'Власник',
  onOpenProfile,
  onLogout,
}) => {
  const mainNav: {
    id: NavScreenId;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    badge?: number;
  }[] = [
    { id: 'home', label: 'Головна', icon: Home },
    { id: 'orders', label: 'Замовлення', icon: FileText },
    { id: 'leads', label: 'Ліди', icon: Target, badge: leadsBadge },
    { id: 'chats', label: 'Чати', icon: MessageCircle, badge: chatsBadge },
    { id: 'clients', label: 'Клієнти', icon: Users },
    { id: 'products', label: 'Товари', icon: Package },
    { id: 'warehouse', label: 'Склад', icon: Boxes },
    { id: 'pos', label: 'Каса', icon: Store },
    { id: 'finance', label: 'Фінанси', icon: BarChart2 },
    { id: 'tasks', label: 'Задачі', icon: CheckSquare },
    { id: 'assistant', label: 'Асистент', icon: Sparkles },
  ];

  const footerNav: {
    id: NavScreenId;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }[] = [
    { id: 'errors', label: 'Помилки', icon: AlertTriangle },
    { id: 'trash', label: 'Кошик', icon: Trash2 },
    { id: 'settings', label: 'Налаштування', icon: Settings },
  ];

  const visibleMainNav = mainNav.filter(
    (item) => item.id === 'home' || allowedScreens.includes(item.id)
  );
  const visibleFooterNav = footerNav.filter((item) => allowedScreens.includes(item.id));

  const handleNav = (id: NavScreenId) => {
    onSelectScreen(id);
    onCloseMobile();
  };

  const sidebarContent = (
    <aside
      aria-label="Головна навігація"
      className={`glass-card flex flex-col justify-between rounded-[24px] p-2.5 h-full select-none transition-all duration-200 ${
        collapsed ? 'w-[74px]' : 'w-[210px]'
      }`}
    >
      {/* Top logo + primary nav */}
      <div className="flex flex-col min-h-0 overflow-y-auto no-scrollbar">
        <div
          className={`flex items-center pt-1 pb-3 ${
            collapsed ? 'flex-col gap-2 px-0' : 'justify-between px-1.5'
          }`}
        >
          <button
            type="button"
            onClick={() => handleNav('home')}
            aria-label="Пінта CRM — на головну"
            className={`inline-flex items-center cursor-pointer ${
              collapsed ? 'justify-center' : 'gap-2.5 text-left min-w-0'
            }`}
          >
            <span className="w-9 h-9 rounded-[11px] bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] inline-flex items-center justify-center shrink-0 shadow-sm">
              <Beer className="w-5 h-5" strokeWidth={1.6} />
            </span>
            {!collapsed && (
              <span className="flex flex-col leading-tight min-w-0">
                <span className="text-[15px] font-bold tracking-tight text-[#12141A] dark:text-white truncate">
                  Пінта
                </span>
                <span className="text-[11px] font-medium text-[#8A91A3]">CRM</span>
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Розгорнути меню' : 'Згорнути меню'}
            className="hidden md:inline-flex w-6 h-6 rounded-full items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" strokeWidth={1.6} />
            ) : (
              <ChevronLeft className="w-4 h-4" strokeWidth={1.6} />
            )}
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Закрити меню"
            className="md:hidden w-7 h-7 rounded-full inline-flex items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex flex-col gap-0.5">
          {visibleMainNav.map((item) => {
            const Icon = item.icon;
            const isActive = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                title={collapsed ? item.label : undefined}
                aria-label={collapsed ? item.label : undefined}
                aria-current={isActive ? 'page' : undefined}
                className={`group relative flex items-center h-[40px] rounded-[12px] text-[13.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  collapsed ? 'justify-center px-0' : 'justify-between px-3'
                } ${
                  isActive
                    ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] shadow-sm'
                    : 'text-[#2B303C] dark:text-[#D1D6E3] hover:bg-white/55 dark:hover:bg-white/10'
                }`}
              >
                <span
                  className={`flex items-center ${
                    collapsed ? 'justify-center' : 'gap-2.5 min-w-0'
                  }`}
                >
                  <Icon
                    className={`w-[18px] h-[18px] shrink-0 ${
                      isActive
                        ? 'text-white dark:text-[#12141A]'
                        : 'text-[#5D6475] dark:text-[#9AA2B8]'
                    }`}
                    strokeWidth={1.6}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>

                {!collapsed && typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="ml-2 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#E0642B] text-white text-[11px] font-semibold leading-none tabular-nums shrink-0">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom pinned section */}
      <div className="flex flex-col gap-1 pt-2 border-t border-white/60 dark:border-white/10 mt-2">
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Відкрити пошук"
          className={`flex items-center h-9 rounded-[12px] bg-white/55 dark:bg-white/10 border border-white/80 dark:border-white/10 text-[13px] text-[#8A91A3] hover:bg-white/80 dark:hover:bg-white/15 transition-colors cursor-pointer ${
            collapsed ? 'justify-center px-0' : 'justify-between px-2.5'
          }`}
        >
          <span
            className={`flex items-center ${
              collapsed ? 'justify-center' : 'gap-2 min-w-0'
            }`}
          >
            <Search className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
            {!collapsed && <span className="truncate">Пошук…</span>}
          </span>
          {!collapsed && (
            <kbd className="text-[10px] font-medium leading-none px-1.5 py-1 rounded bg-white/80 dark:bg-white/15 text-[#5D6475] dark:text-[#B5BDCE] border border-black/5 shrink-0">
              Ctrl K
            </kbd>
          )}
        </button>

        {visibleFooterNav.length > 0 && (
          <div className="flex flex-col gap-0.5 mt-0.5">
            {visibleFooterNav.map((item) => {
              const Icon = item.icon;
              const isActive = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  title={collapsed ? item.label : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center h-9 rounded-[12px] text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    collapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
                  } ${
                    isActive
                      ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                      : 'text-[#4B5263] dark:text-[#B5BDCE] hover:bg-white/55 dark:hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-[17px] h-[17px] shrink-0" strokeWidth={1.5} />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>
        )}

        {/* User row */}
        <div
          className={`flex items-center pt-2 mt-1 border-t border-white/50 dark:border-white/10 ${
            collapsed ? 'flex-col gap-1.5 justify-center px-0' : 'justify-between gap-1 px-1'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onOpenProfile?.();
            }}
            aria-label={`Профіль користувача ${userName}`}
            title={`Профіль: ${userName} (${userClassLabel})`}
            className={`flex items-center min-w-0 rounded-[12px] p-1 hover:bg-white/60 dark:hover:bg-white/10 transition-colors cursor-pointer ${
              collapsed ? 'justify-center' : 'gap-2 flex-1 text-left'
            }`}
          >
            <span className="w-7 h-7 rounded-full bg-[#DADCF7] dark:bg-[#8F94E8]/30 text-[#12141A] dark:text-white text-[12px] font-semibold leading-none inline-flex items-center justify-center shrink-0">
              {userInitial}
            </span>
            {!collapsed && (
              <span className="flex flex-col min-w-0 leading-tight">
                <span className="text-[13px] font-medium text-[#12141A] dark:text-white truncate">
                  {userName}
                </span>
                <span className="text-[10.5px] text-[#8A91A3] truncate">{userClassLabel}</span>
              </span>
            )}
          </button>
          <div className={`flex items-center gap-0.5 shrink-0 ${collapsed ? 'flex-col' : ''}`}>
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? 'Увімкнути світлу тему' : 'Увімкнути темну тему'}
              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              {darkMode ? (
                <Sun className="w-4 h-4" strokeWidth={1.6} />
              ) : (
                <Moon className="w-4 h-4" strokeWidth={1.6} />
              )}
            </button>
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                aria-label="Вийти із системи"
                title="Вийти із системи"
                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#8A91A3] hover:text-[#E0642B] hover:bg-white/60 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" strokeWidth={1.7} />
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop fixed floating sidebar */}
      <div className="hidden md:block shrink-0 h-[calc(100vh-20px)] sticky top-[10px]">
        {sidebarContent}
      </div>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/25 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 p-2.5 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};

export const MobileHeaderButton: React.FC<{ onOpen: () => void }> = ({ onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    aria-label="Відкрити навігацію"
    className="md:hidden w-9 h-9 rounded-full glass-card inline-flex items-center justify-center text-[#12141A] dark:text-white cursor-pointer shrink-0"
  >
    <Menu className="w-4 h-4" />
  </button>
);
