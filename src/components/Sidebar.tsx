import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  Home,
  FileText,
  Target,
  MessageCircle,
  Users,
  Package,
  Boxes,
  Truck,
  Store,
  BarChart2,
  CheckSquare,
  Sparkles,
  Search,
  AlertTriangle,
  Trash2,
  Settings,
  ChevronLeft,
  Sun,
  Moon,
  Menu,
  X,
  LogOut,
} from 'lucide-react';
import type { EmployeeClassId, NavScreenId } from '../types/crm';
import { getOrderedMainNavIds } from '../utils/businessLogic';
import { BrandLogo } from './BrandLogo';

export type SidebarNavKey = NavScreenId | 'shipments';

interface SidebarProps {
  activeScreen: NavScreenId;
  activeNavKey?: SidebarNavKey;
  classId: EmployeeClassId;
  allowedScreens: NavScreenId[];
  onSelectScreen: (screen: NavScreenId) => void;
  onOpenShipments?: () => void;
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

interface MainNavItem {
  key: SidebarNavKey;
  screenId: NavScreenId;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  badge?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeScreen,
  activeNavKey,
  classId,
  allowedScreens,
  onSelectScreen,
  onOpenShipments,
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
  const mainNavMap: Record<NavScreenId, Omit<MainNavItem, 'key' | 'screenId'>> = {
    home: { label: 'Головна', icon: Home },
    orders: { label: 'Замовлення', icon: FileText },
    leads: { label: 'Ліди', icon: Target, badge: leadsBadge },
    chats: { label: 'Чати', icon: MessageCircle, badge: chatsBadge },
    clients: { label: 'Клієнти', icon: Users },
    products: { label: 'Товари', icon: Package },
    warehouse: { label: 'Склад', icon: Boxes },
    pos: { label: 'Каса', icon: Store },
    finance: { label: 'Фінанси', icon: BarChart2 },
    tasks: { label: 'Задачі', icon: CheckSquare },
    assistant: { label: 'Асистент', icon: Sparkles },
    errors: { label: 'Помилки', icon: AlertTriangle },
    trash: { label: 'Кошик', icon: Trash2 },
    settings: { label: 'Налаштування', icon: Settings },
  };

  const orderedIds = getOrderedMainNavIds(classId, allowedScreens);
  const visibleMainNav: MainNavItem[] = [];
  for (const id of orderedIds) {
    const meta = mainNavMap[id];
    if (meta) {
      visibleMainNav.push({
        key: id,
        screenId: id,
        ...meta,
      });
    }
    if (id === 'warehouse') {
      visibleMainNav.push({
        key: 'shipments',
        screenId: 'warehouse',
        label: 'Відвантаження',
        icon: Truck,
      });
    }
  }

  const footerNav: {
    id: NavScreenId;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }[] = [
    { id: 'errors', label: 'Помилки', icon: AlertTriangle },
    { id: 'trash', label: 'Кошик', icon: Trash2 },
    { id: 'settings', label: 'Налаштування', icon: Settings },
  ];
  const visibleFooterNav = footerNav.filter((item) => allowedScreens.includes(item.id));

  const mobileDockItems = visibleMainNav.filter((item) => item.key !== 'assistant');

  const resolvedActiveKey: SidebarNavKey = activeNavKey ?? activeScreen;

  const asideRef = useRef<HTMLElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const bridgeYRef = useRef<HTMLDivElement | null>(null);
  const bridgeDropRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [bridgeTargetKey, setBridgeTargetKey] = useState<SidebarNavKey>(resolvedActiveKey);
  const [dropletPhase, setDropletPhase] = useState<'idle' | 'collapsing' | 'emerging'>('idle');
  const [pinnedSide, setPinnedSide] = useState<'none' | 'top' | 'bottom'>('none');
  const prevPinnedSideRef = useRef<'none' | 'top' | 'bottom'>('none');
  const pinAnimTimerRef = useRef<number | null>(null);
  const prevCollapsedRef = useRef(collapsed);
  const phaseTimersRef = useRef<number[]>([]);

  const [bridgeMetrics, setBridgeMetrics] = useState<{
    height: number;
    visible: boolean;
  }>({ height: 44, visible: false });

  const [collapsedTooltip, setCollapsedTooltip] = useState<{
    label: string;
    top: number;
  } | null>(null);

  const clearPhaseTimers = useCallback(() => {
    for (const id of phaseTimersRef.current) {
      window.clearTimeout(id);
    }
    phaseTimersRef.current = [];
  }, []);

  React.useEffect(() => {
    const wasCollapsed = prevCollapsedRef.current;
    prevCollapsedRef.current = collapsed;

    if (collapsed || wasCollapsed) {
      clearPhaseTimers();
      if (bridgeYRef.current) bridgeYRef.current.style.transition = 'none';
      if (bridgeDropRef.current) bridgeDropRef.current.style.transition = 'none';
      setBridgeTargetKey(resolvedActiveKey);
      setDropletPhase('idle');
      return;
    }

    if (resolvedActiveKey === bridgeTargetKey) return;

    clearPhaseTimers();
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reduceMotion) {
      setBridgeTargetKey(resolvedActiveKey);
      setDropletPhase('idle');
      return;
    }

    setDropletPhase('collapsing');
    const t1 = window.setTimeout(() => {
      setBridgeTargetKey(resolvedActiveKey);
      setDropletPhase('emerging');
      const t2 = window.setTimeout(() => {
        setDropletPhase('idle');
      }, 220);
      phaseTimersRef.current.push(t2);
    }, 130);
    phaseTimersRef.current.push(t1);
  }, [collapsed, resolvedActiveKey, bridgeTargetKey, clearPhaseTimers]);

  React.useEffect(() => {
    return () => {
      clearPhaseTimers();
      if (pinAnimTimerRef.current !== null) {
        window.clearTimeout(pinAnimTimerRef.current);
      }
    };
  }, [clearPhaseTimers]);

  const showCollapsedTooltip = useCallback(
    (el: HTMLElement | null, label: string) => {
      if (!collapsed || !el || !asideRef.current) return;
      const asideRect = asideRef.current.getBoundingClientRect();
      const btnRect = el.getBoundingClientRect();
      setCollapsedTooltip({
        label,
        top: Math.round(btnRect.top - asideRect.top + btnRect.height / 2),
      });
    },
    [collapsed]
  );

  const hideCollapsedTooltip = useCallback(() => {
    setCollapsedTooltip(null);
  }, []);

  const syncBridgePosition = useCallback(() => {
    const yEl = bridgeYRef.current;
    const dropEl = bridgeDropRef.current;
    const asideEl = asideRef.current;
    const navEl = navRef.current;
    const activeEl = itemRefs.current[bridgeTargetKey];
    if (!asideEl || !navEl || !activeEl || asideEl.offsetHeight === 0) {
      if (prevPinnedSideRef.current !== 'none') {
        prevPinnedSideRef.current = 'none';
        setPinnedSide('none');
      }
      setBridgeMetrics((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const asideRect = asideEl.getBoundingClientRect();
    const navRect = navEl.getBoundingClientRect();
    const btnRect = activeEl.getBoundingClientRect();

    if (btnRect.height === 0) {
      setBridgeMetrics((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const asideHeight = asideRect.height;
    const navTop = navRect.top - asideRect.top;
    const navBottom = navRect.bottom - asideRect.top;
    const isScrollable = navEl.scrollHeight > navEl.clientHeight + 2;
    const idx = visibleMainNav.findIndex((it) => it.key === bridgeTargetKey);
    const atTopScrollEdge = navEl.scrollTop <= 10;
    const atBottomScrollEdge =
      navEl.scrollTop + navEl.clientHeight >= navEl.scrollHeight - 10;

    let nextPinned: 'none' | 'top' | 'bottom' = 'none';
    if (isScrollable) {
      if (idx === 0) {
        if (!atTopScrollEdge) nextPinned = 'top';
      } else if (idx === visibleMainNav.length - 1) {
        if (!atBottomScrollEdge) nextPinned = 'bottom';
      } else if (idx > 0 && idx < visibleMainNav.length - 1) {
        const prevEl = itemRefs.current[visibleMainNav[idx - 1].key];
        const nextEl = itemRefs.current[visibleMainNav[idx + 1].key];
        if (prevEl && btnRect.top - prevEl.getBoundingClientRect().bottom > 8) {
          nextPinned = 'top';
        } else if (nextEl && nextEl.getBoundingClientRect().top - btnRect.bottom > 8) {
          nextPinned = 'bottom';
        }
      }
    }

    const minTop = navTop;
    const maxTop = navBottom - btnRect.height;
    const rawTop = btnRect.top - asideRect.top;
    const clampedTop = Math.round(
      maxTop >= minTop ? Math.max(minTop, Math.min(rawTop, maxTop)) : rawTop
    );

    let targetTop = clampedTop;
    let targetHeight = Math.round(btnRect.height);
    let targetLeft = collapsed ? '16px' : '12px';
    let targetRight = collapsed ? '16px' : '0px';
    let targetClip = 'inset(0px)';

    if (collapsed) {
      const clipTop = Math.round(Math.max(0, navTop - clampedTop));
      const clipBottom = Math.round(Math.max(0, clampedTop + btnRect.height - navBottom));
      targetClip = `inset(${clipTop}px 0px ${clipBottom}px 0px)`;

      if (nextPinned === 'top') {
        targetTop = 2;
        targetHeight = Math.round(clampedTop + btnRect.height - 2);
        targetLeft = '2px';
        targetRight = '2px';
        targetClip = 'inset(0px)';
      } else if (nextPinned === 'bottom') {
        targetTop = clampedTop;
        targetHeight = Math.round(asideHeight - targetTop - 2);
        targetLeft = '2px';
        targetRight = '2px';
        targetClip = 'inset(0px)';
      }
    } else {
      const allowFullTopScoop = idx === 0 && (!isScrollable || atTopScrollEdge);
      const allowFullBottomScoop =
        idx === visibleMainNav.length - 1 && (!isScrollable || atBottomScrollEdge);
      const clipTop = allowFullTopScoop
        ? -20
        : Math.round(Math.max(-20, navTop - clampedTop));
      const clipBottom = allowFullBottomScoop
        ? -20
        : Math.round(Math.max(-20, clampedTop + btnRect.height - navBottom));
      targetClip = `inset(${clipTop}px 0px ${clipBottom}px 0px)`;

      if (nextPinned === 'top') {
        targetTop = 0;
        targetHeight = Math.round(clampedTop + btnRect.height);
        targetLeft = '0px';
        targetRight = '0px';
        targetClip = 'inset(0px 0px -20px 0px)';
      } else if (nextPinned === 'bottom') {
        targetTop = clampedTop;
        targetHeight = Math.round(asideHeight - targetTop);
        targetLeft = '0px';
        targetRight = '0px';
        targetClip = 'inset(-20px 0px 0px 0px)';
      }
    }

    if (nextPinned !== prevPinnedSideRef.current) {
      prevPinnedSideRef.current = nextPinned;
      setPinnedSide(nextPinned);
      if (yEl) {
        yEl.style.transition =
          'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), height 180ms cubic-bezier(0.22, 1, 0.36, 1), left 180ms cubic-bezier(0.22, 1, 0.36, 1), right 180ms cubic-bezier(0.22, 1, 0.36, 1)';
      }
      if (dropEl) {
        dropEl.style.transition = 'border-radius 180ms cubic-bezier(0.22, 1, 0.36, 1)';
      }
      if (pinAnimTimerRef.current !== null) {
        window.clearTimeout(pinAnimTimerRef.current);
      }
      pinAnimTimerRef.current = window.setTimeout(() => {
        if (bridgeYRef.current) bridgeYRef.current.style.transition = 'none';
        if (bridgeDropRef.current) bridgeDropRef.current.style.transition = 'none';
      }, 200);
    }

    if (yEl) {
      yEl.style.left = targetLeft;
      yEl.style.right = targetRight;
      yEl.style.height = `${targetHeight}px`;
      yEl.style.transform = `translate3d(0, ${targetTop}px, 0)`;
      yEl.style.clipPath = targetClip;
    }

    setBridgeMetrics((prev) =>
      prev.height === targetHeight && prev.visible
        ? prev
        : { height: targetHeight, visible: true }
    );
  }, [collapsed, bridgeTargetKey, visibleMainNav]);

  useLayoutEffect(() => {
    if (!collapsed) {
      setCollapsedTooltip(null);
    }
    syncBridgePosition();
    const raf = requestAnimationFrame(syncBridgePosition);
    const timer = window.setTimeout(syncBridgePosition, 270);

    const handleResize = () => syncBridgePosition();
    window.addEventListener('resize', handleResize);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      window.removeEventListener('resize', handleResize);
    };
  }, [collapsed, syncBridgePosition, classId, visibleMainNav.length, dropletPhase]);

  const handleSelectItem = (item: MainNavItem) => {
    if (item.key === 'shipments' && onOpenShipments) {
      onOpenShipments();
    } else {
      onSelectScreen(item.screenId);
    }
    onCloseMobile();
  };

  const handleFooterSelect = (id: NavScreenId) => {
    onSelectScreen(id);
    onCloseMobile();
  };

  return (
    <div className="relative shrink-0 min-[860px]:h-[calc(100vh-32px)] min-[860px]:static">
      <aside
        ref={asideRef}
        aria-label="Головна навігація"
        className={`relative overflow-visible select-none flex flex-row min-[860px]:flex-col min-[860px]:justify-between transition-[width] duration-[260ms] ease-[cubic-bezier(0.4,0,0.2,1)]
          max-[859px]:fixed max-[859px]:bottom-3 max-[859px]:left-3 max-[859px]:right-3 max-[859px]:z-40 max-[859px]:h-[64px] max-[859px]:px-3 max-[859px]:items-center
          min-[860px]:h-full ${
            collapsed ? 'min-[860px]:w-[72px]' : 'min-[860px]:w-[232px]'
          }`}
      >
        {/* Emerald frosted glass capsule background layer (square right corners on expanded desktop hide under main's 28px corner radius) */}
        <div
          aria-hidden="true"
          className={`emerald-aside-glass pointer-events-none absolute inset-0 rounded-[24px] overflow-hidden z-0 transition-[border-radius] duration-[260ms] ease-[cubic-bezier(0.4,0,0.2,1)] ${
            collapsed
              ? 'min-[860px]:rounded-[32px]'
              : 'min-[860px]:rounded-l-[32px] min-[860px]:rounded-r-none'
          }`}
        />

        {/* Desktop Active Tab Sliding Bridge / Droplet (expanded merges to main; collapsed stays isolated inside the 72px capsule) */}
        <div
          ref={bridgeYRef}
          aria-hidden="true"
          data-testid="active-nav-bridge"
          data-pinned-side={pinnedSide}
          style={{
            height: `${bridgeMetrics.height}px`,
          }}
          className={`hidden min-[860px]:block pointer-events-none absolute top-0 z-[28] ${
            collapsed ? 'left-[16px] right-[16px]' : 'left-[12px] right-0'
          } ${bridgeMetrics.visible ? 'opacity-100' : 'opacity-0'}`}
        >
          <div
            ref={bridgeDropRef}
            data-testid="active-nav-bridge-drop"
            key={`${bridgeTargetKey}-${collapsed ? 'c' : dropletPhase}`}
            style={{
              borderRadius: collapsed
                ? pinnedSide === 'top'
                  ? '30px 30px 20px 20px'
                  : pinnedSide === 'bottom'
                  ? '20px 20px 30px 30px'
                  : '20px'
                : pinnedSide === 'top'
                ? '32px 0 0 22px'
                : pinnedSide === 'bottom'
                ? '22px 0 0 32px'
                : '22px 0 0 22px',
              transformOrigin: 'calc(100% - 28px) 50%',
              animation:
                !collapsed && dropletPhase === 'collapsing'
                  ? 'dropletCollapseRight 130ms cubic-bezier(0.4, 0, 1, 1) forwards'
                  : !collapsed && dropletPhase === 'emerging'
                  ? 'dropletEmergeLeft 220ms cubic-bezier(0.16, 1, 0.3, 1) forwards'
                  : 'none',
            }}
            className="relative w-full h-full bg-white dark:bg-[#0D1522]"
          >
            {!collapsed && pinnedSide !== 'top' && (
              <span className="emerald-tab-scoop-top absolute right-[28px] -top-[20px] w-[20px] h-[20px] pointer-events-none" />
            )}
            {!collapsed && pinnedSide !== 'bottom' && (
              <span className="emerald-tab-scoop-bottom absolute right-[28px] -bottom-[20px] w-[20px] h-[20px] pointer-events-none" />
            )}
          </div>
        </div>

        {/* Desktop Collapsed Floating Dark-Glass Tooltip (outside nav so never clipped) */}
        {collapsed && collapsedTooltip && (
          <div
            role="tooltip"
            data-testid="collapsed-nav-tooltip"
            style={{ top: `${collapsedTooltip.top}px` }}
            className="hidden min-[860px]:block pointer-events-none absolute left-[calc(100%+12px)] -translate-y-1/2 z-50 px-2.5 py-1 rounded-lg bg-[#021630]/95 backdrop-blur-md border border-white/20 text-white text-[12px] font-semibold whitespace-nowrap shadow-lg"
          >
            {collapsedTooltip.label}
          </div>
        )}

        {/* MOBILE (<860px): Floating bottom circular icon strip (Assistant lives in the separate floating pill above) */}
        <nav
          aria-label="Мобільна навігація"
          className={`relative z-10 flex min-[860px]:hidden w-full items-center gap-2 px-2 py-1.5 overflow-x-auto no-scrollbar ${
            mobileDockItems.length <= 5 ? 'justify-around' : 'justify-between'
          }`}
        >
          {mobileDockItems.map((item) => {
            const Icon = item.icon;
            const isActive = resolvedActiveKey === item.key;
            const hasBadge = typeof item.badge === 'number' && item.badge > 0;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleSelectItem(item)}
                aria-label={
                  hasBadge ? `${item.label} (${item.badge} непрочитаних)` : item.label
                }
                aria-current={isActive ? 'page' : undefined}
                className={`relative w-11 h-11 rounded-full inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 ${
                  isActive
                    ? 'bg-white text-[#0B0F0D] shadow-sm'
                    : 'bg-white/10 text-white hover:bg-white/[0.18]'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={1.75} />
                {hasBadge && (
                  <span
                    data-testid={`mobile-nav-badge-${item.key}`}
                    className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D93829] text-white text-[10px] font-bold leading-none tabular-nums inline-flex items-center justify-center border-2 border-[#084691] shadow-xs pointer-events-none"
                  >
                    {item.badge! > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* DESKTOP (>=860px): Top Logo Row + Navigation Stack */}
        <div className="hidden min-[860px]:flex flex-col flex-1 min-h-0 relative">
          {/* Top Logo + Collapse Toggle */}
          {(() => {
            const isHeaderPinned =
              pinnedSide === 'top' && (collapsed || dropletPhase !== 'collapsing');
            return (
              <div
                className={`relative flex items-center shrink-0 bg-transparent transition-colors duration-150 ${
                  isHeaderPinned ? 'z-[35]' : 'z-[12]'
                } ${
                  collapsed
                    ? 'flex-col gap-1.5 pt-2.5 pb-2 px-0 justify-center'
                    : 'justify-between gap-1.5 pl-3 pr-[40px] pt-3.5 pb-2.5'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleFooterSelect('home')}
                  onMouseEnter={(e) =>
                    showCollapsedTooltip(e.currentTarget, 'Пивна Кают Компанія — Головна')
                  }
                  onMouseLeave={hideCollapsedTooltip}
                  onFocus={(e) =>
                    showCollapsedTooltip(e.currentTarget, 'Пивна Кают Компанія — Головна')
                  }
                  onBlur={hideCollapsedTooltip}
                  aria-label="Пивна Кают Компанія — на головну"
                  className="inline-flex items-center gap-2 min-w-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
                >
                  <span
                    className={`w-10 h-10 rounded-full p-0.5 inline-flex items-center justify-center shrink-0 shadow-xs transition-colors duration-150 ${
                      isHeaderPinned
                        ? 'bg-black/[0.05] dark:bg-white/15'
                        : 'bg-white/15'
                    }`}
                  >
                    <BrandLogo variant="compact" className="w-9 h-9" />
                  </span>
                  {!collapsed && (
                    <span className="flex flex-col leading-[1.15] text-left min-w-0 animate-[fadeIn_160ms_ease-out_120ms_both]">
                      <span
                        className={`text-[13px] font-bold tracking-normal [word-spacing:0.06em] truncate transition-colors duration-150 ${
                          isHeaderPinned ? 'text-[#004B9B] dark:text-white' : 'text-white'
                        }`}
                      >
                        Пивна Кают
                      </span>
                      <span
                        className={`text-[12px] font-bold tracking-normal truncate transition-colors duration-150 ${
                          isHeaderPinned
                            ? 'text-[#D93829] dark:text-[#F4C44E]'
                            : 'text-[#F4C44E]'
                        }`}
                      >
                        Компанія
                      </span>
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    hideCollapsedTooltip();
                    onToggleCollapse();
                  }}
                  aria-label={collapsed ? 'Розгорнути меню' : 'Згорнути меню'}
                  data-testid="sidebar-collapse-toggle"
                  className={`w-7 h-7 rounded-full border inline-flex items-center justify-center cursor-pointer transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 ${
                    isHeaderPinned
                      ? 'bg-black/[0.06] hover:bg-black/[0.12] border-black/10 text-[#0B0F0D] dark:bg-white/15 dark:hover:bg-white/25 dark:border-white/20 dark:text-white'
                      : 'bg-white/15 hover:bg-white/25 border-white/20 text-white'
                  }`}
                >
                  <ChevronLeft
                    className="w-4 h-4 transition-transform duration-[260ms] ease-[cubic-bezier(0.4,0,0.2,1)]"
                    style={{ transform: collapsed ? 'rotate(180deg)' : 'rotate(0deg)' }}
                    strokeWidth={1.75}
                  />
                </button>

                {isHeaderPinned && (
                  <hr
                    className={`pointer-events-none absolute bottom-0 border-0 h-px bg-black/10 dark:bg-white/15 ${
                      collapsed ? 'left-3 right-3' : 'left-3 right-[28px]'
                    }`}
                  />
                )}
              </div>
            );
          })()}

          {/* Primary Navigation List */}
          <nav
            ref={navRef}
            onScroll={() => {
              syncBridgePosition();
              if (collapsed) hideCollapsedTooltip();
            }}
            className={`relative flex-1 min-h-0 overflow-y-auto no-scrollbar flex flex-col ${
              collapsed
                ? 'items-center gap-[12px] px-0 py-1.5'
                : 'gap-[4px] pl-[12px] pr-[40px] py-2'
            }`}
          >
            {visibleMainNav.map((item) => {
              const Icon = item.icon;
              const isActive = resolvedActiveKey === item.key;
              const isDropletAttached =
                bridgeTargetKey === item.key && (collapsed || dropletPhase !== 'collapsing');

              if (collapsed) {
                return (
                  <button
                    key={item.key}
                    ref={(el) => {
                      itemRefs.current[item.key] = el;
                    }}
                    type="button"
                    onClick={() => handleSelectItem(item)}
                    onMouseEnter={(e) => showCollapsedTooltip(e.currentTarget, item.label)}
                    onMouseLeave={hideCollapsedTooltip}
                    onFocus={(e) => showCollapsedTooltip(e.currentTarget, item.label)}
                    onBlur={hideCollapsedTooltip}
                    aria-label={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    data-nav-key={item.key}
                    className={`group w-10 h-10 rounded-full inline-flex items-center justify-center shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 ${
                      isActive
                        ? 'sticky top-0 bottom-0 z-[35] bg-transparent'
                        : 'relative z-[12] bg-[rgba(255,255,255,0.10)] hover:bg-[rgba(255,255,255,0.18)]'
                    } ${
                      isDropletAttached
                        ? 'text-[#0B0F0D] dark:text-white'
                        : 'text-white'
                    }`}
                  >
                    <Icon className="w-5 h-5" strokeWidth={1.75} />
                    {typeof item.badge === 'number' && item.badge > 0 && !isActive && (
                      <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#D93829] text-white text-[9.5px] font-bold leading-none tabular-nums inline-flex items-center justify-center border-2 border-[#084691] shadow-xs pointer-events-none">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    )}
                  </button>
                );
              }

              return (
                <button
                  key={item.key}
                  ref={(el) => {
                    itemRefs.current[item.key] = el;
                  }}
                  type="button"
                  onClick={() => handleSelectItem(item)}
                  aria-current={isActive ? 'page' : undefined}
                  data-nav-key={item.key}
                  className={`group flex items-center justify-between h-[44px] w-full rounded-full pl-1.5 pr-3 shrink-0 transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 ${
                    isActive
                      ? 'sticky top-0 bottom-0 z-[35] bg-transparent'
                      : 'relative z-[12] bg-[rgba(255,255,255,0.10)] hover:bg-[rgba(255,255,255,0.18)]'
                  } ${
                    isDropletAttached
                      ? 'text-[#0B0F0D] dark:text-white'
                      : 'text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0 transition-colors duration-150 ${
                        isDropletAttached
                          ? 'bg-black/[0.06] dark:bg-white/15'
                          : 'bg-[rgba(255,255,255,0.12)]'
                      }`}
                    >
                      <Icon
                        className={`w-5 h-5 shrink-0 transition-colors duration-150 ${
                          isDropletAttached ? 'text-[#004B9B] dark:text-[#7CD4F8]' : 'text-white'
                        }`}
                        strokeWidth={1.75}
                      />
                    </span>
                    <span
                      className={`text-[14px] font-bold truncate animate-[fadeIn_160ms_ease-out_120ms_both] transition-colors duration-150 ${
                        isDropletAttached ? 'text-[#0B0F0D] dark:text-white' : 'text-white'
                      }`}
                    >
                      {item.label}
                    </span>
                  </span>

                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="ml-1.5 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#D93829] text-white text-[11px] font-semibold leading-none tabular-nums shrink-0">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {(() => {
          const isFooterPinned =
            pinnedSide === 'bottom' && (collapsed || dropletPhase !== 'collapsing');
          return (
            <div
              className={`hidden min-[860px]:flex relative flex-col shrink-0 bg-transparent transition-colors duration-150 ${
                isFooterPinned ? 'z-[35]' : 'z-[12]'
              } ${
                collapsed
                  ? 'items-center gap-1.5 px-1.5 pt-2 pb-2.5'
                  : 'gap-2 pl-3 pr-[40px] pt-2.5 pb-3'
              }`}
            >
              {isFooterPinned && (
                <hr
                  className={`pointer-events-none absolute top-0 border-0 h-px bg-black/10 dark:bg-white/15 ${
                    collapsed ? 'left-3 right-3' : 'left-3 right-[28px]'
                  }`}
                />
              )}

              {/* Search + Utility Buttons */}
              {collapsed ? (
                <div className="flex items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={onOpenSearch}
                    onMouseEnter={(e) => showCollapsedTooltip(e.currentTarget, 'Пошук (Ctrl K)')}
                    onMouseLeave={hideCollapsedTooltip}
                    onFocus={(e) => showCollapsedTooltip(e.currentTarget, 'Пошук (Ctrl K)')}
                    onBlur={hideCollapsedTooltip}
                    aria-label="Відкрити пошук"
                    className={`w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 ${
                      isFooterPinned
                        ? 'bg-black/[0.06] hover:bg-black/[0.12] text-[#12141A] dark:bg-white/15 dark:hover:bg-white/25 dark:text-white'
                        : 'bg-white/10 hover:bg-white/[0.18] text-white'
                    }`}
                  >
                    <Search className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>

                  {visibleFooterNav.some((f) => f.id === 'settings') && (
                    <button
                      type="button"
                      onClick={() => handleFooterSelect('settings')}
                      onMouseEnter={(e) => showCollapsedTooltip(e.currentTarget, 'Налаштування')}
                      onMouseLeave={hideCollapsedTooltip}
                      onFocus={(e) => showCollapsedTooltip(e.currentTarget, 'Налаштування')}
                      onBlur={hideCollapsedTooltip}
                      aria-label="Налаштування"
                      className={`w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 ${
                        activeScreen === 'settings'
                          ? isFooterPinned
                            ? 'bg-[#12141A] text-white dark:bg-white dark:text-[#0B0F0D]'
                            : 'bg-white text-[#0B0F0D]'
                          : isFooterPinned
                          ? 'bg-black/[0.06] hover:bg-black/[0.12] text-[#12141A] dark:bg-white/15 dark:hover:bg-white/25 dark:text-white'
                          : 'bg-white/10 hover:bg-white/[0.18] text-white'
                      }`}
                    >
                      <Settings className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              ) : (
                  <>
                    <button
                      type="button"
                      onClick={onOpenSearch}
                      aria-label="Відкрити пошук"
                      className={`flex items-center justify-between h-8 px-2.5 rounded-full border text-[12.5px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 ${
                        isFooterPinned
                          ? 'bg-black/[0.05] hover:bg-black/[0.09] border-black/10 text-[#12141A] dark:bg-white/10 dark:hover:bg-white/[0.18] dark:border-white/15 dark:text-white/85'
                          : 'bg-white/10 hover:bg-white/[0.18] border-white/15 text-white/85'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Search
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isFooterPinned ? 'text-[#12141A] dark:text-white' : 'text-white'
                          }`}
                          strokeWidth={1.75}
                        />
                        <span className="truncate">Пошук…</span>
                      </span>
                      <kbd
                        className={`text-[10px] font-medium leading-none px-1.5 py-0.5 rounded shrink-0 ${
                          isFooterPinned
                            ? 'bg-black/[0.08] text-[#12141A] dark:bg-white/15 dark:text-white/90'
                            : 'bg-white/15 text-white/90'
                        }`}
                      >
                        Ctrl K
                      </kbd>
                    </button>

                    {visibleFooterNav.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        {visibleFooterNav.map((item) => {
                          const Icon = item.icon;
                          const isActive = activeScreen === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => handleFooterSelect(item.id)}
                              title={item.label}
                              aria-label={item.label}
                              aria-current={isActive ? 'page' : undefined}
                              className={`flex-1 h-8 rounded-full inline-flex items-center justify-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 ${
                                isActive
                                  ? isFooterPinned
                                    ? 'bg-[#12141A] text-white dark:bg-white dark:text-[#0B0F0D]'
                                    : 'bg-white text-[#0B0F0D]'
                                  : isFooterPinned
                                  ? 'bg-black/[0.05] hover:bg-black/[0.09] text-[#12141A] dark:bg-white/10 dark:hover:bg-white/[0.18] dark:text-white/90'
                                  : 'bg-white/10 hover:bg-white/[0.18] text-white/90'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                              {visibleFooterNav.length <= 2 && (
                                <span className="truncate">{item.label}</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                {/* User Row */}
                <div
                  className={`flex items-center pt-1.5 border-t transition-colors duration-150 ${
                    isFooterPinned
                      ? 'border-black/10 dark:border-white/15'
                      : 'border-white/15'
                  } ${
                    collapsed ? 'flex-col gap-1.5 justify-center w-full' : 'justify-between gap-1'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onCloseMobile();
                      onOpenProfile?.();
                    }}
                    onMouseEnter={(e) =>
                      showCollapsedTooltip(e.currentTarget, `${userName} (${userClassLabel})`)
                    }
                    onMouseLeave={hideCollapsedTooltip}
                    onFocus={(e) =>
                      showCollapsedTooltip(e.currentTarget, `${userName} (${userClassLabel})`)
                    }
                    onBlur={hideCollapsedTooltip}
                    aria-label={`Профіль користувача ${userName}`}
                    className={`flex items-center min-w-0 rounded-full p-0.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 ${
                      isFooterPinned
                        ? 'hover:bg-black/[0.06] dark:hover:bg-white/15'
                        : 'hover:bg-white/15'
                    } ${collapsed ? 'justify-center' : 'gap-2 flex-1 text-left p-1'}`}
                  >
                    <span
                      className={`w-7 h-7 rounded-full border text-[12px] font-bold leading-none inline-flex items-center justify-center shrink-0 transition-colors duration-150 ${
                        isFooterPinned
                          ? 'bg-black/[0.08] border-black/15 text-[#12141A] dark:bg-white/25 dark:border-white/30 dark:text-white'
                          : 'bg-white/25 border-white/30 text-white'
                      }`}
                    >
                      {userInitial}
                    </span>
                    {!collapsed && (
                      <span className="flex flex-col min-w-0 leading-tight">
                        <span
                          className={`text-[12.5px] font-semibold truncate transition-colors duration-150 ${
                            isFooterPinned ? 'text-[#12141A] dark:text-white' : 'text-white'
                          }`}
                        >
                          {userName}
                        </span>
                        <span
                          className={`text-[10.5px] truncate transition-colors duration-150 ${
                            isFooterPinned ? 'text-[#6B7280] dark:text-white/70' : 'text-white/70'
                          }`}
                        >
                          {userClassLabel}
                        </span>
                      </span>
                    )}
                  </button>

                  <div className={`flex items-center shrink-0 ${collapsed ? 'gap-1.5' : 'gap-0.5'}`}>
                    <button
                      type="button"
                      onClick={onToggleDarkMode}
                      onMouseEnter={(e) =>
                        showCollapsedTooltip(e.currentTarget, darkMode ? 'Світла тема' : 'Темна тема')
                      }
                      onMouseLeave={hideCollapsedTooltip}
                      onFocus={(e) =>
                        showCollapsedTooltip(e.currentTarget, darkMode ? 'Світла тема' : 'Темна тема')
                      }
                      onBlur={hideCollapsedTooltip}
                      aria-label={darkMode ? 'Увімкнути світлу тему' : 'Увімкнути темну тему'}
                      className={`w-7 h-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 ${
                        isFooterPinned
                          ? 'text-[#4B5563] hover:text-[#12141A] hover:bg-black/[0.06] dark:text-white/75 dark:hover:text-white dark:hover:bg-white/15'
                          : 'text-white/75 hover:text-white hover:bg-white/15'
                      }`}
                    >
                      {darkMode ? (
                        <Sun className="w-3.5 h-3.5" strokeWidth={1.75} />
                      ) : (
                        <Moon className="w-3.5 h-3.5" strokeWidth={1.75} />
                      )}
                    </button>
                    {onLogout && (
                      <button
                        type="button"
                        onClick={onLogout}
                        onMouseEnter={(e) => showCollapsedTooltip(e.currentTarget, 'Вийти із системи')}
                        onMouseLeave={hideCollapsedTooltip}
                        onFocus={(e) => showCollapsedTooltip(e.currentTarget, 'Вийти із системи')}
                        onBlur={hideCollapsedTooltip}
                        aria-label="Вийти із системи"
                        className={`w-7 h-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 ${
                          isFooterPinned
                            ? 'text-[#4B5563] hover:text-[#12141A] hover:bg-black/[0.06] dark:text-white/75 dark:hover:text-white dark:hover:bg-white/15'
                            : 'text-white/75 hover:text-white hover:bg-white/15'
                        }`}
                      >
                        <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
      </aside>

      {/* Mobile Full Navigation Drawer (when <860px menu button clicked) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[60] min-[860px]:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Меню навігації"
            className="emerald-aside-glass relative z-10 w-[276px] max-w-[calc(100vw-24px)] m-3 rounded-[28px] p-4 flex flex-col text-white overflow-hidden"
          >
            {/* Header + Search */}
            <div className="shrink-0 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-white/15 inline-flex items-center justify-center shrink-0">
                    <BrandLogo variant="compact" className="w-9 h-9" />
                  </span>
                  <div className="leading-tight min-w-0">
                    <div className="text-[13px] font-bold truncate">Пивна Кают Компанія</div>
                    <div className="text-[11px] font-semibold text-[#F4C44E] truncate">
                      {userClassLabel}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onCloseMobile}
                  aria-label="Закрити меню"
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onOpenSearch();
                }}
                className="w-full h-10 px-3.5 rounded-full bg-white/15 hover:bg-white/20 flex items-center gap-2 text-[13px] cursor-pointer transition-colors"
              >
                <Search className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>Пошук по CRM…</span>
              </button>
            </div>

            {/* Consolidated Full Navigation List */}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar my-3 pr-0.5 space-y-3">
              <div className="space-y-1.5">
                <div className="px-2 text-[10.5px] font-semibold uppercase tracking-wider text-white/55">
                  Розділи CRM
                </div>
                {visibleMainNav.map((item) => {
                  const Icon = item.icon;
                  const active = resolvedActiveKey === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full min-h-[42px] px-3 rounded-full flex items-center justify-between gap-2.5 text-[13.5px] font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'bg-white text-[#0B0F0D] shadow-xs'
                          : 'bg-white/10 hover:bg-white/[0.18] text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-[#004B9B]' : 'text-white/90'
                          }`}
                          strokeWidth={1.85}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#D93829] text-white text-[11px] font-bold leading-none tabular-nums shrink-0">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {visibleFooterNav.length > 0 && (
                <div className="space-y-1.5 pt-2.5 border-t border-white/15">
                  <div className="px-2 text-[10.5px] font-semibold uppercase tracking-wider text-white/55">
                    Система
                  </div>
                  {visibleFooterNav.map((item) => {
                    const Icon = item.icon;
                    const active = activeScreen === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleFooterSelect(item.id)}
                        aria-current={active ? 'page' : undefined}
                        className={`w-full min-h-[42px] px-3 rounded-full flex items-center gap-2.5 text-[13.5px] font-semibold cursor-pointer transition-colors ${
                          active
                            ? 'bg-white text-[#0B0F0D] shadow-xs'
                            : 'bg-white/10 hover:bg-white/[0.18] text-white'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-[#004B9B]' : 'text-white/90'
                          }`}
                          strokeWidth={1.85}
                        />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Profile, Theme & Logout Footer */}
            <div className="shrink-0 space-y-2 pt-3 border-t border-white/15">
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onOpenProfile?.();
                }}
                className="w-full flex items-center gap-2.5 p-2 rounded-full bg-white/10 hover:bg-white/[0.18] text-left cursor-pointer transition-colors"
              >
                <span className="w-8 h-8 rounded-full bg-white/25 inline-flex items-center justify-center font-bold text-[12px] shrink-0">
                  {userInitial}
                </span>
                <div className="min-w-0 leading-tight">
                  <div className="text-[13px] font-semibold truncate">{userName}</div>
                  <div className="text-[11px] text-white/70 truncate">Профіль</div>
                </div>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleDarkMode}
                  className="flex-1 h-10 rounded-full bg-white/10 hover:bg-white/[0.18] inline-flex items-center justify-center gap-1.5 text-[12.5px] font-medium cursor-pointer transition-colors"
                >
                  {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                  <span>{darkMode ? 'Світла' : 'Темна'}</span>
                </button>
                {onLogout && (
                  <button
                    type="button"
                    onClick={onLogout}
                    className="flex-1 h-10 rounded-full bg-white/10 hover:bg-white/[0.18] inline-flex items-center justify-center gap-1.5 text-[12.5px] font-medium cursor-pointer transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Вийти</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const MobileHeaderButton: React.FC<{ onOpen: () => void }> = ({ onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    aria-label="Відкрити навігацію"
    className="min-[860px]:hidden w-9 h-9 rounded-[10px] border border-[#E6EAE8] bg-[#F1F3F2] dark:bg-white/10 dark:border-white/15 inline-flex items-center justify-center text-[#12141A] dark:text-white cursor-pointer shrink-0"
  >
    <Menu className="w-4 h-4" />
  </button>
);
