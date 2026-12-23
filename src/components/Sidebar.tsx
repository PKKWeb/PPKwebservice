import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  Home,
  FileText,
  ArrowLeftRight,
  MessageCircle,
  Users,
  UserCog,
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
  Archive,
  BadgePercent,
} from 'lucide-react';
import type { EmployeeClassId, NavScreenId } from '../types/crm';
import { getOrderedMainNavIds } from '../utils/businessLogic';
import { registerTrashDropButton, useTrashDropState } from '../utils/trashDropZone';
import { BrandLogo } from './BrandLogo';
import { useLocale } from '../contexts/LocaleContext';

export type SidebarNavKey = NavScreenId | 'shipments';

interface SidebarProps {
  activeScreen: NavScreenId;
  activeNavKey?: SidebarNavKey;
  classId: EmployeeClassId;
  allowedScreens: NavScreenId[];
  onSelectScreen: (screen: NavScreenId) => void;
  onOpenShipments?: () => void;
  transfersBadge: number;
  chatsBadge: number;
  vaultBadge?: number;
  trashBadge?: number;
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
  transfersBadge,
  chatsBadge,
  vaultBadge = 0,
  trashBadge = 0,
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
  const { locale, setLocale, t } = useLocale();
  const nextLocale = locale === 'uk' ? 'en' : 'uk';

  const mainNavMap: Record<NavScreenId, Omit<MainNavItem, 'key' | 'screenId'>> = {
    home: { label: t('nav.home'), icon: Home },
    orders: { label: t('nav.orders'), icon: FileText },
    transfers: { label: t('nav.transfers'), icon: ArrowLeftRight, badge: transfersBadge },
    chats: { label: t('nav.chats'), icon: MessageCircle, badge: chatsBadge },
    clients: { label: t('nav.clients'), icon: Users },
    products: { label: t('nav.products'), icon: Package },
    warehouse: { label: t('nav.warehouse'), icon: Boxes },
    pos: { label: t('nav.pos'), icon: Store },
    discounts: { label: t('nav.discounts'), icon: BadgePercent },
    finance: { label: t('nav.finance'), icon: BarChart2 },
    vault: { label: t('nav.vault'), icon: Archive, badge: vaultBadge },
    staff: { label: t('nav.staff'), icon: UserCog },
    tasks: { label: t('nav.tasks'), icon: CheckSquare },
    assistant: { label: t('nav.assistant'), icon: Sparkles },
    errors: { label: t('nav.errors'), icon: AlertTriangle },
    trash: { label: t('nav.trash'), icon: Trash2 },
    settings: { label: t('nav.settings'), icon: Settings },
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
        label: locale === 'en' ? 'Shipments' : 'Відвантаження',
        icon: Truck,
      });
    }
  }

  const footerNav: {
    id: NavScreenId;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }[] = [
    { id: 'errors', label: t('nav.errors'), icon: AlertTriangle },
    { id: 'trash', label: t('nav.trash'), icon: Trash2 },
    { id: 'settings', label: t('nav.settings'), icon: Settings },
  ];
  const visibleFooterNav = footerNav.filter((item) => allowedScreens.includes(item.id));

  const mobileDockItems = visibleMainNav.filter((item) => item.key !== 'assistant');

  const resolvedActiveKey: SidebarNavKey = activeNavKey ?? activeScreen;
  const { isDraggingCard, isOverTrash } = useTrashDropState();

  const asideRef = useRef<HTMLElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const bridgeYRef = useRef<HTMLDivElement | null>(null);
  const bridgeDropRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [bridgeTargetKey, setBridgeTargetKey] = useState<SidebarNavKey>(resolvedActiveKey);
  const [dropletPhase, setDropletPhase] = useState<'idle' | 'collapsing' | 'emerging'>('idle');
  const [pinnedSide, setPinnedSide] = useState<'none' | 'top' | 'bottom'>('none');
  const pinnedSideRef = useRef<'none' | 'top' | 'bottom'>('none');
  const prevCollapsedRef = useRef(collapsed);
  const hasMountedRef = useRef(false);
  const phaseTimersRef = useRef<number[]>([]);
  const morphTimerRef = useRef<number | null>(null);
  const wheelTargetRef = useRef<number | null>(null);
  const wheelPosRef = useRef<number>(0);
  const wheelRafRef = useRef<number | null>(null);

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

  const clearMorphTimer = useCallback(() => {
    if (morphTimerRef.current !== null) {
      window.clearTimeout(morphTimerRef.current);
      morphTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    const wasCollapsed = prevCollapsedRef.current;
    prevCollapsedRef.current = collapsed;

    if (collapsed || wasCollapsed) {
      clearPhaseTimers();
      clearMorphTimer();
      if (bridgeYRef.current) bridgeYRef.current.style.transition = 'none';
      if (bridgeDropRef.current) bridgeDropRef.current.style.transition = 'none';
      pinnedSideRef.current = 'none';
      setPinnedSide('none');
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
  }, [collapsed, resolvedActiveKey, bridgeTargetKey, clearPhaseTimers, clearMorphTimer]);

  React.useEffect(() => {
    return () => {
      clearPhaseTimers();
      clearMorphTimer();
    };
  }, [clearPhaseTimers, clearMorphTimer]);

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
    const asideEl = asideRef.current;
    const navEl = navRef.current;
    const activeEl = itemRefs.current[bridgeTargetKey];

    const resetSiblingStyles = () => {
      for (const el of Object.values(itemRefs.current)) {
        if (!el) continue;
        if (el.style.opacity) el.style.opacity = '';
        if (el.style.transform) el.style.transform = '';
        if (el.style.pointerEvents) el.style.pointerEvents = '';
      }
    };

    if (!asideEl || !navEl || !activeEl || asideEl.offsetHeight === 0) {
      resetSiblingStyles();
      setBridgeMetrics((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const asideRect = asideEl.getBoundingClientRect();
    const navRect = navEl.getBoundingClientRect();
    const btnRect = activeEl.getBoundingClientRect();

    if (btnRect.height === 0) {
      resetSiblingStyles();
      setBridgeMetrics((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const navTop = Math.round(navRect.top - asideRect.top);
    const navBottom = Math.round(navRect.bottom - asideRect.top);
    const navStyle = window.getComputedStyle(navEl);
    const navPadTop = Math.round(parseFloat(navStyle.paddingTop) || 0);
    const navPadBottom = Math.round(parseFloat(navStyle.paddingBottom) || 0);
    const stickyTop = navTop + navPadTop;
    const stickyBottom = navBottom - navPadBottom;
    const rawTop = Math.round(btnRect.top - asideRect.top);
    const btnHeight = Math.round(btnRect.height);
    const itemBottom = rawTop + btnHeight;
    const isScrollable = navEl.scrollHeight > navEl.clientHeight + 2;

    // Hide if active item is scrolled completely outside the <nav> viewport
    if (itemBottom <= navTop || rawTop >= navBottom) {
      resetSiblingStyles();
      if (pinnedSideRef.current !== 'none') {
        pinnedSideRef.current = 'none';
        setPinnedSide('none');
      }
      setBridgeMetrics((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    // When the active item pins against the top or bottom edge of a scrollable <nav>,
    // let the white droplet stick & flow onto the adjacent header or footer block.
    let nextPinned: 'none' | 'top' | 'bottom' = 'none';
    if (isScrollable) {
      const prevEl = activeEl.previousElementSibling as HTMLElement | null;
      const nextEl = activeEl.nextElementSibling as HTMLElement | null;
      const maxScroll = Math.max(0, navEl.scrollHeight - navEl.clientHeight);
      const isTopPinned =
        rawTop <= stickyTop + 2 &&
        (prevEl
          ? btnRect.top - prevEl.getBoundingClientRect().bottom > 8
          : navEl.scrollTop > 10);
      const isBottomPinned =
        itemBottom >= stickyBottom - 2 &&
        (nextEl
          ? nextEl.getBoundingClientRect().top - btnRect.bottom > 8
          : maxScroll - navEl.scrollTop > 10);
      if (isTopPinned) {
        nextPinned = 'top';
      } else if (isBottomPinned) {
        nextPinned = 'bottom';
      }
    }

    const prevPinned = pinnedSideRef.current;
    if (prevPinned !== nextPinned) {
      pinnedSideRef.current = nextPinned;
      setPinnedSide(nextPinned);
      if (yEl) {
        const reduceMotion =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        clearMorphTimer();
        if (reduceMotion) {
          yEl.style.transition = 'none';
        } else {
          yEl.style.transition =
            'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), height 220ms cubic-bezier(0.22, 1, 0.36, 1), left 220ms cubic-bezier(0.22, 1, 0.36, 1), right 220ms cubic-bezier(0.22, 1, 0.36, 1), clip-path 220ms cubic-bezier(0.22, 1, 0.36, 1)';
          morphTimerRef.current = window.setTimeout(() => {
            if (bridgeYRef.current) {
              bridgeYRef.current.style.transition = 'none';
            }
            morphTimerRef.current = null;
          }, 235);
        }
      }
    }

    let targetTop = rawTop;
    let targetHeight = btnHeight;
    let targetLeft = collapsed ? '16px' : '12px';
    const targetRight = collapsed ? (nextPinned === 'none' ? '16px' : '0px') : '0px';
    let targetClip = 'inset(0px)';

    if (collapsed) {
      if (nextPinned === 'top') {
        targetTop = 0;
        targetHeight = itemBottom + 6;
        targetLeft = '0px';
        targetClip = 'inset(0px)';
      } else if (nextPinned === 'bottom') {
        targetTop = Math.max(0, rawTop - 6);
        targetHeight = Math.max(btnHeight, Math.round(asideRect.height - targetTop));
        targetLeft = '0px';
        targetClip = 'inset(0px)';
      } else {
        const clipTop = Math.round(Math.max(0, navTop - rawTop));
        const clipBottom = Math.round(Math.max(0, itemBottom - navBottom));
        targetClip = `inset(${clipTop}px 0px ${clipBottom}px 0px)`;
      }
    } else if (nextPinned === 'top') {
      targetTop = 0;
      targetHeight = itemBottom;
      targetLeft = '0px';
      targetClip = 'inset(0px 0px -20px 0px)';
    } else if (nextPinned === 'bottom') {
      targetTop = rawTop;
      targetHeight = Math.max(btnHeight, Math.round(asideRect.height - rawTop));
      targetLeft = '0px';
      targetClip = 'inset(-20px 0px 0px 0px)';
    } else {
      // Allow the 20px top/bottom concave scoop inside <nav>'s 8px vertical padding,
      // and smoothly tuck & clip it at navTop / navBottom until pinned spreading takes over.
      let clipTop: number;
      if (rawTop >= navTop + 8) {
        clipTop = -20;
      } else if (rawTop >= navTop) {
        const t = (navTop + 8 - rawTop) / 8;
        clipTop = Math.round(-20 * (1 - t));
      } else {
        clipTop = Math.round(navTop - rawTop);
      }

      let clipBottom: number;
      if (itemBottom <= navBottom - 8) {
        clipBottom = -20;
      } else if (itemBottom <= navBottom) {
        const b = (itemBottom - (navBottom - 8)) / 8;
        clipBottom = Math.round(-20 * (1 - b));
      } else {
        clipBottom = Math.round(itemBottom - navBottom);
      }

      targetClip = `inset(${clipTop}px 0px ${clipBottom}px 0px)`;
    }

    if (yEl) {
      yEl.style.left = targetLeft;
      yEl.style.right = targetRight;
      yEl.style.height = `${targetHeight}px`;
      yEl.style.transform = `translate3d(0, ${targetTop}px, 0)`;
      yEl.style.clipPath = targetClip;
    }

    // Smoothly fade and tuck any sibling item sliding into/behind the sticky active tab.
    if (!isScrollable) {
      resetSiblingStyles();
    } else {
      const pad = 10;
      const guardTop = nextPinned === 'top' ? Math.min(rawTop - pad, navTop) : rawTop - pad;
      const guardBottom =
        nextPinned === 'bottom' ? Math.max(itemBottom + pad, navBottom) : itemBottom + pad;
      for (const [key, el] of Object.entries(itemRefs.current)) {
        if (!el) continue;
        if (key === bridgeTargetKey) {
          if (el.style.opacity) el.style.opacity = '';
          if (el.style.transform) el.style.transform = '';
          if (el.style.pointerEvents) el.style.pointerEvents = '';
          continue;
        }
        const r = el.getBoundingClientRect();
        const elTop = r.top - asideRect.top;
        const elBottom = r.bottom - asideRect.top;
        const overlap = Math.max(
          0,
          Math.min(elBottom, guardBottom) - Math.max(elTop, guardTop)
        );
        if (overlap > 0 && r.height > 0) {
          const ratio = Math.min(1, overlap / (r.height * 0.65));
          el.style.opacity = String(Math.max(0, +(1 - ratio).toFixed(3)));
          el.style.transform = `scale(${+(1 - ratio * 0.08).toFixed(3)})`;
          el.style.pointerEvents = ratio > 0.35 ? 'none' : '';
        } else {
          if (el.style.opacity) el.style.opacity = '';
          if (el.style.transform) el.style.transform = '';
          if (el.style.pointerEvents) el.style.pointerEvents = '';
        }
      }
    }

    setBridgeMetrics((prev) =>
      prev.height === targetHeight && prev.visible
        ? prev
        : { height: targetHeight, visible: true }
    );
  }, [collapsed, bridgeTargetKey, clearMorphTimer]);

  const stopWheelInertia = useCallback(() => {
    if (wheelRafRef.current !== null) {
      cancelAnimationFrame(wheelRafRef.current);
      wheelRafRef.current = null;
    }
    wheelTargetRef.current = null;
  }, []);

  React.useEffect(() => {
    const navEl = navRef.current;
    if (!navEl) return;

    let lastTime = 0;
    const step = (now: number) => {
      const target = wheelTargetRef.current;
      if (target === null) {
        wheelRafRef.current = null;
        return;
      }
      const dt = lastTime ? Math.min(32, now - lastTime) : 16;
      lastTime = now;
      const alpha = 1 - Math.exp(-dt * 0.015);
      const next = wheelPosRef.current + (target - wheelPosRef.current) * alpha;
      const done = Math.abs(target - next) < 0.45;
      wheelPosRef.current = done ? target : next;
      navEl.scrollTop = wheelPosRef.current;
      if (collapsed) setCollapsedTooltip((prev) => (prev ? null : prev));
      syncBridgePosition();

      if (done) {
        wheelTargetRef.current = null;
        wheelRafRef.current = null;
      } else {
        wheelRafRef.current = requestAnimationFrame(step);
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (navEl.scrollHeight <= navEl.clientHeight + 2) return;
      if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      e.preventDefault();
      const rawDelta =
        e.deltaMode === 1
          ? e.deltaY * 32
          : e.deltaMode === 2
          ? e.deltaY * navEl.clientHeight
          : e.deltaY;
      const maxScroll = Math.max(0, navEl.scrollHeight - navEl.clientHeight);
      if (wheelTargetRef.current === null) {
        wheelPosRef.current = navEl.scrollTop;
        wheelTargetRef.current = navEl.scrollTop;
      }
      wheelTargetRef.current = Math.max(
        0,
        Math.min(maxScroll, wheelTargetRef.current + rawDelta)
      );
      if (wheelRafRef.current === null) {
        lastTime = 0;
        wheelRafRef.current = requestAnimationFrame(step);
      }
    };

    navEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      navEl.removeEventListener('wheel', handleWheel);
      stopWheelInertia();
    };
  }, [collapsed, syncBridgePosition, stopWheelInertia]);

  useLayoutEffect(() => {
    stopWheelInertia();
    const activeEl = itemRefs.current[resolvedActiveKey];
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({
        behavior: hasMountedRef.current ? 'smooth' : 'auto',
        block: 'nearest',
      });
    }
    hasMountedRef.current = true;
    syncBridgePosition();
  }, [resolvedActiveKey, collapsed, syncBridgePosition, stopWheelInertia]);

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

  const isHeaderPinned = pinnedSide === 'top' && dropletPhase !== 'collapsing';
  const isFooterPinned = pinnedSide === 'bottom' && dropletPhase !== 'collapsing';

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

        {/* Desktop Active Tab Sliding Bridge / Droplet (expanded merges to main; collapsed flows inside the 72px capsule) */}
        <div
          ref={bridgeYRef}
          aria-hidden="true"
          data-testid="active-nav-bridge"
          style={{
            height: `${bridgeMetrics.height}px`,
          }}
          className={`hidden min-[860px]:block pointer-events-none absolute top-0 z-[15] ${
            collapsed
              ? pinnedSide === 'none'
                ? 'left-[16px] right-[16px]'
                : 'left-0 right-0'
              : 'left-[12px] right-0'
          } ${bridgeMetrics.visible ? 'opacity-100' : 'opacity-0'}`}
        >
          <div
            ref={bridgeDropRef}
            data-testid="active-nav-bridge-drop"
            key={`${bridgeTargetKey}-${collapsed ? 'c' : dropletPhase}`}
            style={{
              borderRadius: collapsed
                ? pinnedSide === 'top'
                  ? '32px 32px 34px 34px'
                  : pinnedSide === 'bottom'
                  ? '34px 34px 32px 32px'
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
            className="relative w-full h-full bg-white dark:bg-[#0D1522] transition-[border-radius] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
          >
            {!collapsed && (
              <>
                <span
                  className={`emerald-tab-scoop-top absolute right-[28px] -top-[20px] w-[20px] h-[20px] pointer-events-none transition-opacity duration-150 ${
                    pinnedSide === 'top' ? 'opacity-0' : 'opacity-100'
                  }`}
                />
                <span
                  className={`emerald-tab-scoop-bottom absolute right-[28px] -bottom-[20px] w-[20px] h-[20px] pointer-events-none transition-opacity duration-150 ${
                    pinnedSide === 'bottom' ? 'opacity-0' : 'opacity-100'
                  }`}
                />
              </>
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
          <div
            data-pinned={isHeaderPinned ? 'top' : 'none'}
            className={`relative flex items-center shrink-0 bg-transparent transition-colors duration-150 ${
              isHeaderPinned ? 'z-[18]' : 'z-[12]'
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
              className={`inline-flex items-center gap-2 min-w-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 ${
                isHeaderPinned
                  ? 'focus-visible:outline-[#004B9B] dark:focus-visible:outline-white'
                  : 'focus-visible:outline-white'
              }`}
            >
              <span
                className={`w-10 h-10 rounded-full p-0.5 inline-flex items-center justify-center shrink-0 shadow-xs transition-colors duration-150 ${
                  isHeaderPinned ? 'bg-[#004B9B]/10 dark:bg-white/15' : 'bg-white/15'
                }`}
              >
                <BrandLogo variant="compact" className="w-9 h-9" />
              </span>
              {!collapsed && (
                <span className="flex flex-col leading-[1.15] text-left min-w-0 animate-[fadeIn_160ms_ease-out_120ms_both]">
                  <span
                    className={`text-[13px] font-bold tracking-normal [word-spacing:0.06em] truncate transition-colors duration-150 ${
                      isHeaderPinned ? 'text-[#0B0F0D] dark:text-white' : 'text-white'
                    }`}
                  >
                    Пивна Кают
                  </span>
                  <span
                    className={`text-[12px] font-bold tracking-normal truncate transition-colors duration-150 ${
                      isHeaderPinned ? 'text-[#004B9B] dark:text-[#F4C44E]' : 'text-[#F4C44E]'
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
              className={`w-7 h-7 rounded-full border inline-flex items-center justify-center cursor-pointer transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                isHeaderPinned
                  ? 'bg-[#F1F5F9] hover:bg-[#E2E8F0] border-[#DCE4EE] text-[#0B0F0D] dark:bg-white/15 dark:hover:bg-white/25 dark:border-white/20 dark:text-white focus-visible:outline-[#004B9B] dark:focus-visible:outline-white'
                  : 'bg-white/15 hover:bg-white/25 border-white/20 text-white focus-visible:outline-white'
              }`}
            >
              <ChevronLeft
                className="w-4 h-4 transition-transform duration-[260ms] ease-[cubic-bezier(0.4,0,0.2,1)]"
                style={{ transform: collapsed ? 'rotate(180deg)' : 'rotate(0deg)' }}
                strokeWidth={1.75}
              />
            </button>

            <span
              aria-hidden="true"
              className={`pointer-events-none absolute bottom-0 h-px bg-[#E6EAE8]/90 dark:bg-white/10 transition-opacity duration-150 ${
                collapsed ? 'left-3 right-3' : 'left-3 right-[36px]'
              } ${isHeaderPinned ? 'opacity-100' : 'opacity-0'}`}
            />
          </div>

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
                        ? 'sticky top-0 bottom-0 z-[18] bg-transparent'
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
                      ? 'sticky top-0 bottom-0 z-[18] bg-transparent'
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

        <div
          data-pinned={isFooterPinned ? 'bottom' : 'none'}
          className={`hidden min-[860px]:flex relative flex-col shrink-0 bg-transparent transition-colors duration-150 ${
            isFooterPinned ? 'z-[18]' : 'z-[12]'
          } ${
            collapsed
              ? 'items-center gap-1.5 px-1.5 pt-2 pb-2.5'
              : 'gap-2 pl-3 pr-[40px] pt-2.5 pb-3'
          }`}
        >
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
                className={`w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  isFooterPinned
                    ? 'bg-[#F1F5F9] hover:bg-[#E2E8F0] border border-[#DCE4EE] text-[#0B0F0D] dark:bg-white/12 dark:hover:bg-white/20 dark:border-white/15 dark:text-white focus-visible:outline-[#004B9B] dark:focus-visible:outline-white'
                    : 'bg-white/10 hover:bg-white/[0.18] text-white focus-visible:outline-white'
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
                  className={`w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    activeScreen === 'settings'
                      ? isFooterPinned
                        ? 'bg-[#004B9B] text-white dark:bg-white dark:text-[#0B0F0D]'
                        : 'bg-white text-[#0B0F0D]'
                      : isFooterPinned
                      ? 'bg-[#F1F5F9] hover:bg-[#E2E8F0] border border-[#DCE4EE] text-[#0B0F0D] dark:bg-white/12 dark:hover:bg-white/20 dark:border-white/15 dark:text-white'
                      : 'bg-white/10 hover:bg-white/[0.18] text-white'
                  } ${
                    isFooterPinned
                      ? 'focus-visible:outline-[#004B9B] dark:focus-visible:outline-white'
                      : 'focus-visible:outline-white'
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
                className={`flex items-center justify-between h-8 px-2.5 rounded-full border text-[12.5px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  isFooterPinned
                    ? 'bg-[#F4F6F9] hover:bg-[#E9EEF5] border-[#DCE4EE] text-[#12141A] dark:bg-white/10 dark:hover:bg-white/[0.18] dark:border-white/15 dark:text-white/90 focus-visible:outline-[#004B9B] dark:focus-visible:outline-white'
                    : 'bg-white/10 hover:bg-white/[0.18] border-white/15 text-white/85 focus-visible:outline-white'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Search
                    className={`w-3.5 h-3.5 shrink-0 transition-colors duration-150 ${
                      isFooterPinned ? 'text-[#004B9B] dark:text-white' : 'text-white'
                    }`}
                    strokeWidth={1.75}
                  />
                  <span className="truncate">Пошук…</span>
                </span>
                <kbd
                  className={`text-[10px] font-medium leading-none px-1.5 py-0.5 rounded shrink-0 transition-colors duration-150 ${
                    isFooterPinned
                      ? 'bg-white border border-[#DCE4EE] text-[#475569] dark:bg-white/15 dark:border-transparent dark:text-white/90'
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
                    const isTrash = item.id === 'trash';
                    const highlightDrop = isTrash && isDraggingCard;
                    const dropHover = isTrash && isOverTrash;
                    return (
                      <button
                        key={item.id}
                        ref={isTrash ? (el) => registerTrashDropButton(el) : undefined}
                        data-testid={isTrash ? 'sidebar-trash-dropzone' : undefined}
                        type="button"
                        onClick={() => handleFooterSelect(item.id)}
                        title={
                          dropHover
                            ? 'Відпустіть для переміщення у Кошик'
                            : isTrash && isDraggingCard
                            ? 'Перетягніть сюди, щоб видалити у Кошик'
                            : item.label
                        }
                        aria-label={item.label}
                        aria-current={isActive ? 'page' : undefined}
                        className={`relative flex-1 h-8 rounded-full inline-flex items-center justify-center gap-1 text-[11px] font-semibold transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${
                          dropHover
                            ? 'bg-[#D93829] text-white scale-105 ring-2 ring-[#FF8C82] shadow-lg'
                            : highlightDrop
                            ? 'bg-[#D93829]/80 text-white ring-1 ring-dashed ring-white/90'
                            : isActive
                            ? isFooterPinned
                              ? 'bg-[#004B9B] text-white dark:bg-white dark:text-[#0B0F0D]'
                              : 'bg-white text-[#0B0F0D]'
                            : isFooterPinned
                            ? 'bg-[#F4F6F9] hover:bg-[#E9EEF5] text-[#12141A] border border-[#E3E8EF] dark:bg-white/10 dark:hover:bg-white/[0.18] dark:text-white/90 dark:border-white/15'
                            : 'bg-white/10 hover:bg-white/[0.18] text-white/90'
                        } ${
                          isFooterPinned
                            ? 'focus-visible:outline-[#004B9B] dark:focus-visible:outline-white'
                            : 'focus-visible:outline-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        {visibleFooterNav.length <= 2 && (
                          <span className="truncate">{item.label}</span>
                        )}
                        {isTrash && trashBadge > 0 && !dropHover && (
                          <span
                            data-testid="sidebar-trash-badge"
                            className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#D93829] text-white text-[9.5px] font-bold leading-none tabular-nums inline-flex items-center justify-center shadow-xs pointer-events-none"
                          >
                            {trashBadge > 99 ? '99+' : trashBadge}
                          </span>
                        )}
                        {dropHover && (
                          <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-lg bg-[#D93829] text-white text-[10.5px] font-semibold whitespace-nowrap shadow-xl z-50">
                            Відпустіть у Кошик
                          </span>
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
              isFooterPinned ? 'border-[#E6EAE8] dark:border-white/15' : 'border-white/15'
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
              className={`flex items-center min-w-0 rounded-full p-0.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${
                isFooterPinned
                  ? 'hover:bg-black/[0.05] dark:hover:bg-white/15 focus-visible:outline-[#004B9B] dark:focus-visible:outline-white'
                  : 'hover:bg-white/15 focus-visible:outline-white'
              } ${collapsed ? 'justify-center' : 'gap-2 flex-1 text-left p-1'}`}
            >
              <span
                className={`w-7 h-7 rounded-full border text-[12px] font-bold leading-none inline-flex items-center justify-center shrink-0 transition-colors duration-150 ${
                  isFooterPinned
                    ? 'bg-[#004B9B]/10 border-[#004B9B]/20 text-[#004B9B] dark:bg-white/25 dark:border-white/30 dark:text-white'
                    : 'bg-white/25 border-white/30 text-white'
                }`}
              >
                {userInitial}
              </span>
              {!collapsed && (
                <span className="flex flex-col min-w-0 leading-tight">
                  <span
                    className={`text-[12.5px] font-semibold truncate transition-colors duration-150 ${
                      isFooterPinned ? 'text-[#0B0F0D] dark:text-white' : 'text-white'
                    }`}
                  >
                    {userName}
                  </span>
                  <span
                    className={`text-[10.5px] truncate transition-colors duration-150 ${
                      isFooterPinned
                        ? 'text-[#5A6577] dark:text-white/75'
                        : 'text-white/70'
                    }`}
                  >
                    {userClassLabel}
                  </span>
                </span>
              )}
            </button>

            <div className={`flex items-center shrink-0 ${collapsed ? 'flex-col gap-1' : 'gap-0.5'}`}>
              <button
                type="button"
                data-testid="sidebar-locale-toggle"
                onClick={() => setLocale(nextLocale)}
                onMouseEnter={(e) =>
                  showCollapsedTooltip(
                    e.currentTarget,
                    locale === 'uk' ? 'Switch to English (EN)' : 'Перемкнути на українську (UA)'
                  )
                }
                onMouseLeave={hideCollapsedTooltip}
                onFocus={(e) =>
                  showCollapsedTooltip(
                    e.currentTarget,
                    locale === 'uk' ? 'Switch to English (EN)' : 'Перемкнути на українську (UA)'
                  )
                }
                onBlur={hideCollapsedTooltip}
                aria-label={
                  locale === 'uk' ? 'Switch language to English' : 'Перемкнути мову на українську'
                }
                className={`h-7 min-w-[28px] px-1.5 rounded-full inline-flex items-center justify-center text-[10px] font-bold tracking-tight transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  isFooterPinned
                    ? 'text-[#475569] hover:text-[#0B0F0D] hover:bg-black/[0.06] dark:text-white/80 dark:hover:text-white dark:hover:bg-white/15 focus-visible:outline-[#004B9B] dark:focus-visible:outline-white'
                    : 'text-white/85 hover:text-white hover:bg-white/15 focus-visible:outline-white'
                }`}
              >
                {locale === 'uk' ? 'UA' : 'EN'}
              </button>
              <button
                type="button"
                onClick={onToggleDarkMode}
                onMouseEnter={(e) =>
                  showCollapsedTooltip(
                    e.currentTarget,
                    darkMode ? t('nav.themeLight') : t('nav.themeDark')
                  )
                }
                onMouseLeave={hideCollapsedTooltip}
                onFocus={(e) =>
                  showCollapsedTooltip(
                    e.currentTarget,
                    darkMode ? t('nav.themeLight') : t('nav.themeDark')
                  )
                }
                onBlur={hideCollapsedTooltip}
                aria-label={darkMode ? t('nav.themeLight') : t('nav.themeDark')}
                className={`w-7 h-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  isFooterPinned
                    ? 'text-[#475569] hover:text-[#0B0F0D] hover:bg-black/[0.06] dark:text-white/75 dark:hover:text-white dark:hover:bg-white/15 focus-visible:outline-[#004B9B] dark:focus-visible:outline-white'
                    : 'text-white/75 hover:text-white hover:bg-white/15 focus-visible:outline-white'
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
                  onMouseEnter={(e) => showCollapsedTooltip(e.currentTarget, t('nav.logout'))}
                  onMouseLeave={hideCollapsedTooltip}
                  onFocus={(e) => showCollapsedTooltip(e.currentTarget, t('nav.logout'))}
                  onBlur={hideCollapsedTooltip}
                  aria-label={t('nav.logout')}
                  className={`w-7 h-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    isFooterPinned
                      ? 'text-[#475569] hover:text-[#0B0F0D] hover:bg-black/[0.06] dark:text-white/75 dark:hover:text-white dark:hover:bg-white/15 focus-visible:outline-[#004B9B] dark:focus-visible:outline-white'
                      : 'text-white/75 hover:text-white hover:bg-white/15 focus-visible:outline-white'
                  }`}
                >
                  <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </div>
        </div>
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
                  aria-label={t('nav.closeMenu')}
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
                <span>{t('nav.searchPlaceholder')}</span>
              </button>
            </div>

            {/* Consolidated Full Navigation List */}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar my-3 pr-0.5 space-y-3">
              <div className="space-y-1.5">
                <div className="px-2 text-[10.5px] font-semibold uppercase tracking-wider text-white/55">
                  {t('nav.sectionCrm')}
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
                    {t('nav.sectionSystem')}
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
                  <div className="text-[11px] text-white/70 truncate">{t('nav.profile')}</div>
                </div>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="mobile-locale-toggle"
                  onClick={() => setLocale(nextLocale)}
                  aria-label={
                    locale === 'uk' ? 'Switch language to English' : 'Перемкнути мову на українську'
                  }
                  className="h-10 px-3.5 rounded-full bg-white/10 hover:bg-white/[0.18] inline-flex items-center justify-center text-[12px] font-bold tracking-wide cursor-pointer transition-colors shrink-0"
                >
                  {locale === 'uk' ? 'UA' : 'EN'}
                </button>
                <button
                  type="button"
                  onClick={onToggleDarkMode}
                  className="flex-1 h-10 rounded-full bg-white/10 hover:bg-white/[0.18] inline-flex items-center justify-center gap-1.5 text-[12.5px] font-medium cursor-pointer transition-colors"
                >
                  {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                  <span>{darkMode ? t('nav.themeLight') : t('nav.themeDark')}</span>
                </button>
                {onLogout && (
                  <button
                    type="button"
                    onClick={onLogout}
                    className="flex-1 h-10 rounded-full bg-white/10 hover:bg-white/[0.18] inline-flex items-center justify-center gap-1.5 text-[12.5px] font-medium cursor-pointer transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{t('nav.logout')}</span>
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
