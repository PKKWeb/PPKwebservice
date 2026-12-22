import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
  type DragCancelEvent,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import {
  Search,
  Filter,
  LayoutGrid,
  List as ListIcon,
  Plus,
  ChevronDown,
  SlidersHorizontal,
  ArrowUpDown,
  Check,
  Trash2,
  X,
} from 'lucide-react';
import type { Order, OrderStage, Client } from '../types/crm';
import { formatCurrencyUk } from '../utils/formatters';
import { getOrderProgressForStage, getOrderStageLabel } from '../utils/businessLogic';
import {
  addDaysIso,
  formatDateUkFromIso,
  formatTimeUk,
  formatTodayShortUk,
  getTodayIso,
} from '../utils/dateUtils';
import { MobileHeaderButton } from '../components/Sidebar';
import { useKanbanDragScroll } from '../hooks/useKanbanDragScroll';
import {
  DroppableKanbanColumn,
  KANBAN_AUTO_SCROLL_CONFIG,
  KANBAN_DROP_ANIMATION,
  KANBAN_MEASURING_CONFIG,
  kanbanCollisionDetection,
  KanbanGripBadge,
  SortableKanbanCard,
  useKanbanSensors,
} from '../components/KanbanDndPrimitives';
import {
  createKanbanAnnouncements,
  isKanbanColumnCollapsedEmpty,
  KANBAN_SCREEN_READER_INSTRUCTIONS,
  moveKanbanItem,
  resolveKanbanTarget,
  shouldDragOverCrossColumnMove,
} from '../utils/kanbanDnd';
import { checkEventOverTrash, setKanbanDragState } from '../utils/trashDropZone';

interface OrdersScreenProps {
  orders: Order[];
  clients: Client[];
  onOpenOrder: (orderId: string) => void;
  onChangeStage: (orderId: string, stage: OrderStage) => void;
  onUpdateOrders: (nextOrders: Order[], movedStageLabel?: string) => void;
  onAddOrder: (order: Order) => void;
  onMoveToTrash?: (orderId: string) => void;
  onOpenMobileMenu: () => void;
}

const KANBAN_COLUMNS: {
  stage: OrderStage;
  title: string;
  dotColor: string;
}[] = [
  { stage: 'new', title: 'Новий', dotColor: '#1FA4DC' },
  { stage: 'invoice', title: 'Чек передзамовлення', dotColor: '#E5A924' },
  { stage: 'awaiting_payment', title: 'Очікуємо оплату', dotColor: '#D93829' },
  { stage: 'picking', title: 'Комплектація на складі', dotColor: '#004B9B' },
  { stage: 'shipped_outlet', title: 'Передано на точку видачі', dotColor: '#12141A' },
  { stage: 'shipped_np', title: 'Відправлено Новою Поштою', dotColor: '#1FA4DC' },
  { stage: 'delivered', title: 'Доставлено', dotColor: '#3F9B5B' },
];

type FilterTab = 'all' | 'in_work' | 'unpaid' | 'done' | 'cancelled';

export const OrdersScreen: React.FC<OrdersScreenProps> = ({
  orders,
  clients,
  onOpenOrder,
  onChangeStage,
  onUpdateOrders,
  onAddOrder,
  onMoveToTrash,
  onOpenMobileMenu,
}) => {
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<FilterTab>('in_work');
  const [sortBy, setSortBy] = useState<'activity' | 'amount'>('activity');
  const [showNewModal, setShowNewModal] = useState(false);
  const { dragProps: kanbanDragProps, dragCursorClass: kanbanDragCursorClass } =
    useKanbanDragScroll<HTMLDivElement>();

  const sensors = useKanbanSensors();
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [dragStartStage, setDragStartStage] = useState<OrderStage | null>(null);
  const dragStartOrdersRef = useRef<Order[] | null>(null);
  const dragStartStageRef = useRef<OrderStage | null>(null);
  const lastCrossMoveRef = useRef<string | null>(null);

  // New order form
  const [newClientId, setNewClientId] = useState(clients[0]?.id ?? 'cl-1');
  const [newAmount, setNewAmount] = useState('950');
  const [newComment, setNewComment] = useState('Львівське світле 5 л, вобла 1 кг (самовивіз Центр)');

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = orders.filter((o) => {
      const matchesSearch =
        !q ||
        o.number.toLowerCase().includes(q) ||
        o.clientName.toLowerCase().includes(q) ||
        o.phone.toLowerCase().includes(q) ||
        (o.ttn ?? '').toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (activeTab === 'in_work') {
        return o.stage !== 'cancelled';
      }
      if (activeTab === 'unpaid') return o.paymentStatus !== 'paid';
      if (activeTab === 'done') return o.stage === 'delivered';
      if (activeTab === 'cancelled') return o.stage === 'cancelled';
      return true;
    });

    if (sortBy === 'amount') {
      list = [...list].sort((a, b) => b.amount - a.amount);
    }
    return list;
  }, [orders, search, activeTab, sortBy]);

  const inWorkCount = orders.filter((o) => o.stage !== 'delivered' && o.stage !== 'cancelled').length;

  const kanbanStageList = useMemo(
    () => KANBAN_COLUMNS.map((c) => c.stage),
    []
  );

  const activeDragOrder = activeOrderId
    ? orders.find((o) => o.id === activeOrderId) ?? null
    : null;

  const orderAnnouncements = useMemo(
    () =>
      createKanbanAnnouncements({
        getItemLabel: (id) => {
          const ord = orders.find((o) => o.id === id);
          return ord ? `${ord.number} (${ord.clientName})` : id;
        },
        getColumnLabel: (colId) =>
          KANBAN_COLUMNS.find((c) => c.stage === colId)?.title ?? colId,
        resolveColumnForId: (id) => {
          const target = resolveKanbanTarget(
            orders,
            (o) => o.stage,
            kanbanStageList,
            id
          );
          return target?.column ?? null;
        },
      }),
    [orders, kanbanStageList]
  );

  const handleDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id);
    const current = orders.find((o) => o.id === id);
    const startStage = current?.stage ?? null;
    setActiveOrderId(id);
    setDragStartStage(startStage);
    dragStartOrdersRef.current = orders;
    dragStartStageRef.current = startStage;
    lastCrossMoveRef.current = null;
    setKanbanDragState(true, false);
  };

  const handleDragMove = (event: DragMoveEvent) => {
    setKanbanDragState(true, checkEventOverTrash(event));
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    if (
      !shouldDragOverCrossColumnMove({
        items: orders,
        activeId,
        overId,
        columns: kanbanStageList,
        getColumn: (o) => o.stage,
      })
    ) {
      return;
    }

    const target = resolveKanbanTarget(orders, (o) => o.stage, kanbanStageList, overId);
    if (!target) return;

    const moveKey = `${activeId}:${overId}:${target.column}`;
    if (lastCrossMoveRef.current === moveKey) return;
    lastCrossMoveRef.current = moveKey;

    const result = moveKanbanItem({
      items: orders,
      activeId,
      overId,
      columns: kanbanStageList,
      getColumn: (o) => o.stage,
      setColumn: (o, stage) => ({
        ...o,
        stage,
        progress: getOrderProgressForStage(stage),
      }),
    });
    if (result?.moved) {
      onUpdateOrders(result.nextItems);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const activeId = String(active.id);
    const startStage = dragStartStageRef.current;
    const startOrders = dragStartOrdersRef.current;
    const droppedOnTrash = Boolean(onMoveToTrash) && checkEventOverTrash(event);

    setKanbanDragState(false, false);
    setActiveOrderId(null);
    setDragStartStage(null);
    dragStartOrdersRef.current = null;
    dragStartStageRef.current = null;
    lastCrossMoveRef.current = null;

    if (droppedOnTrash) {
      if (startOrders) {
        onUpdateOrders(startOrders);
      }
      onMoveToTrash?.(activeId);
      return;
    }

    if (!over) return;
    const overId = String(over.id);

    const result = moveKanbanItem({
      items: orders,
      activeId,
      overId,
      columns: kanbanStageList,
      getColumn: (o) => o.stage,
      setColumn: (o, stage) => ({
        ...o,
        stage,
        progress: getOrderProgressForStage(stage),
      }),
    });

    if (result) {
      const movedAcross = startStage !== null && startStage !== result.toCol;
      const stageTitle = movedAcross
        ? KANBAN_COLUMNS.find((c) => c.stage === result.toCol)?.title
        : undefined;
      if (result.moved || movedAcross) {
        onUpdateOrders(result.nextItems, stageTitle);
      }
    }
  };

  const handleDragCancel = (_event: DragCancelEvent) => {
    setKanbanDragState(false, false);
    if (dragStartOrdersRef.current) {
      onUpdateOrders(dragStartOrdersRef.current);
    }
    setActiveOrderId(null);
    setDragStartStage(null);
    dragStartOrdersRef.current = null;
    dragStartStageRef.current = null;
    lastCrossMoveRef.current = null;
  };

  const tabs: { id: FilterTab; label: string; count: number }[] = [
    { id: 'all', label: 'Усі', count: orders.length },
    { id: 'in_work', label: 'В роботі', count: inWorkCount },
    { id: 'unpaid', label: 'Не оплачені', count: orders.filter((o) => o.paymentStatus !== 'paid').length },
    { id: 'done', label: 'Виконані', count: orders.filter((o) => o.stage === 'delivered').length },
    { id: 'cancelled', label: 'Скасовані', count: orders.filter((o) => o.stage === 'cancelled').length },
  ];

  const handleCreateOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const client = clients.find((c) => c.id === newClientId) ?? clients[0];
    const parsedAmount = Math.max(150, Number(newAmount) || 950);
    const todayIso = getTodayIso();
    const maxNum = orders.reduce(
      (m, o) => Math.max(m, Number(o.number.replace(/\D/g, '')) || 0),
      0
    );
    const created: Order = {
      id: `ord-${Date.now()}`,
      number: `№${maxNum + 1}`,
      date: formatTodayShortUk(),
      isoDate: todayIso,
      readinessDate: formatDateUkFromIso(addDaysIso(todayIso, 3)),
      clientId: client.id,
      clientName: client.name,
      stage: 'new',
      progress: 9,
      amount: parsedAmount,
      debtAmount: parsedAmount,
      paymentStatus: 'unpaid',
      ttn: `2045${Math.floor(1000000000 + Math.random() * 8999999999)}`,
      source: 'Telegram',
      deliveryMethod: 'Кур’єр',
      city: client.city,
      address: client.address,
      recipient: client.contactName,
      phone: client.phone,
      tags: ['Новий'],
      highlighted: true,
      lines: [],
      comments: [
        {
          id: `cm-${Date.now()}`,
          author: client.contactName,
          isClientRequest: true,
          text: newComment,
          timestamp: `${formatTodayShortUk()} · ${formatTimeUk()}`,
        },
      ],
      warehouseSteps: { checkCount: 1, pickCount: 0, packingDone: false },
    };
    onAddOrder(created);
    setShowNewModal(false);
  };

  return (
    <div className="space-y-4 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-3">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none">
            <span className="text-[#12141A] dark:text-white">Замовлення, </span>
            <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{inWorkCount} в роботі</span>
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="glass-card rounded-full p-1 flex items-center">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 h-8 rounded-full text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'kanban'
                  ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                  : 'text-[#5D6475] dark:text-[#B5BDCE]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              Канбан
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 h-8 rounded-full text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                  : 'text-[#5D6475] dark:text-[#B5BDCE]'
              }`}
            >
              <ListIcon className="w-3.5 h-3.5 shrink-0" />
              Список
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="h-11 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13.5px] font-medium inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Замовлення
          </button>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex-1 min-w-[260px] glass-card rounded-full h-10 px-4 flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="№, клієнт, телефон, ТТН…"
            className="w-full min-w-0 bg-transparent text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={() => setActiveTab(activeTab === 'unpaid' ? 'in_work' : 'unpaid')}
          className="glass-card rounded-full h-10 px-4 inline-flex items-center justify-center gap-2 text-[13px] font-medium text-[#12141A] dark:text-white hover:bg-white/90 dark:hover:bg-white/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Filter className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
          Фільтри
        </button>

        <button
          type="button"
          className="glass-card rounded-full h-10 px-4 inline-flex items-center justify-center gap-2 text-[13px] font-medium text-[#12141A] dark:text-white hover:bg-white/90 dark:hover:bg-white/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
          Поля картки
        </button>

        <div className="flex items-center gap-2 ml-1">
          <span className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE] inline-flex items-center gap-1 whitespace-nowrap">
            <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
            Порядок
          </span>
          <button
            type="button"
            onClick={() => setSortBy(sortBy === 'activity' ? 'amount' : 'activity')}
            className="glass-card rounded-full h-9 px-3.5 inline-flex items-center justify-center text-[12.5px] font-medium text-[#12141A] dark:text-white hover:bg-white/90 dark:hover:bg-white/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {sortBy === 'activity' ? 'За активністю' : 'За сумою'}
          </button>
        </div>
      </div>

      {/* Filter Pill Tab Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`h-9 px-4 rounded-full text-[13px] font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                  : 'glass-card text-[#4B5263] dark:text-[#C5D2E6] hover:bg-white/90 dark:hover:bg-white/15'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`text-[11.5px] tabular-nums ${
                  active ? 'text-white/75 dark:text-[#12141A]/75' : 'text-[#8A91A3] dark:text-[#A8B7CE]'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Kanban or List */}
      {viewMode === 'kanban' ? (
        <DndContext
          sensors={sensors}
          collisionDetection={kanbanCollisionDetection}
          autoScroll={KANBAN_AUTO_SCROLL_CONFIG}
          measuring={KANBAN_MEASURING_CONFIG}
          accessibility={{
            announcements: orderAnnouncements,
            screenReaderInstructions: KANBAN_SCREEN_READER_INSTRUCTIONS,
          }}
          onDragStart={handleDragStart}
          onDragMove={handleDragMove}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <div
            {...kanbanDragProps}
            data-testid="orders-kanban-board"
            className={`flex items-stretch gap-3.5 overflow-x-auto pb-4 thin-scroll min-h-[580px] ${kanbanDragCursorClass}`}
          >
            {KANBAN_COLUMNS.map((col) => {
              const colOrders = filteredOrders.filter((o) => o.stage === col.stage);
              const colTotal = colOrders.reduce((sum, o) => sum + o.amount, 0);
              const colItemIds = colOrders.map((o) => o.id);
              const isCollapsedEmpty = isKanbanColumnCollapsedEmpty({
                columnId: col.stage,
                visibleCount: colOrders.length,
                activeDragStartColumn: dragStartStage,
              });

              return (
                <DroppableKanbanColumn
                  key={col.stage}
                  columnId={col.stage}
                  itemIds={colItemIds}
                  title={col.title}
                  dotColor={col.dotColor}
                  subHeaderText={formatCurrencyUk(colTotal, 2)}
                  isEmptyCollapsed={isCollapsedEmpty}
                  expandedWidthClass="w-[285px]"
                  data-testid={`orders-col-${col.stage}`}
                  className="glass-card rounded-[24px] w-[285px] shrink-0 p-3 flex flex-col gap-2.5 overflow-hidden"
                >
                  {/* Column Header */}
                  <div className="px-1.5 pt-1 pb-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: col.dotColor }}
                        />
                        <span className="text-[13.5px] font-semibold text-[#12141A] dark:text-white truncate">
                          {col.title}
                        </span>
                      </div>
                      <span
                        data-testid={`orders-col-count-${col.stage}`}
                        className="w-6 h-6 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[11.5px] font-semibold leading-none inline-flex items-center justify-center shrink-0 tabular-nums"
                      >
                        {colOrders.length}
                      </span>
                    </div>
                    <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] mt-0.5 tabular-nums truncate">
                      {formatCurrencyUk(colTotal, 2)}
                    </div>
                  </div>

                  {/* Cards */}
                  <SortableContext items={colItemIds} strategy={verticalListSortingStrategy}>
                    <div className="space-y-2.5 flex-1 min-w-0">
                      {colOrders.map((order) => (
                        <SortableKanbanCard
                          key={order.id}
                          id={order.id}
                          columnId={col.stage}
                          data-testid={`order-card-${order.id}`}
                          ariaLabel={`Замовлення ${order.number}, ${order.clientName}, етап ${col.title}`}
                          onActivate={() => onOpenOrder(order.id)}
                          className={`group rounded-[16px] p-3.5 transition-shadow cursor-grab active:cursor-grabbing border min-w-0 overflow-hidden ${
                            order.highlighted
                              ? 'bg-[#DFF2FC]/85 dark:bg-[#1FA4DC]/20 border-[#1FA4DC]/40'
                              : 'bg-white/90 dark:bg-white/10 border-white dark:border-white/12 dark:hover:bg-white/[0.13] hover:shadow-md'
                          }`}
                        >
                          {() => (
                            <>
                              <div className="flex items-center justify-between gap-2 text-[12px]">
                                <div className="inline-flex items-center gap-1 min-w-0">
                                  <KanbanGripBadge />
                                  <span className="font-semibold text-[#4B5263] dark:text-[#C5D2E6] tabular-nums">
                                    {order.number}
                                  </span>
                                </div>
                                <div className="inline-flex items-center gap-1.5 shrink-0">
                                  <span className="text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                                    {order.date}
                                  </span>
                                  {onMoveToTrash && (
                                    <button
                                      type="button"
                                      data-no-dnd="true"
                                      data-testid={`delete-order-card-${order.id}`}
                                      aria-label={`Перемістити замовлення ${order.number} у Кошик`}
                                      title="Видалити у Кошик"
                                      onPointerDown={(e) => e.stopPropagation()}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onMoveToTrash(order.id);
                                      }}
                                      className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#8A91A3] hover:text-[#D93829] hover:bg-[#FDE8E6] dark:hover:bg-[#D93829]/25 dark:hover:text-[#FF8C82] opacity-70 group-hover:opacity-100 transition-colors cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className="text-[14px] font-bold text-[#12141A] dark:text-white mt-0.5 truncate">
                                {order.clientName}
                              </div>

                              {/* Stage dropdown pill */}
                              <div
                                className="mt-2 max-w-full"
                                data-no-dnd="true"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="relative inline-flex items-center max-w-full">
                                  <select
                                    aria-label={`Етап замовлення ${order.number}`}
                                    value={order.stage}
                                    onChange={(e) =>
                                      onChangeStage(order.id, e.target.value as OrderStage)
                                    }
                                    className={`appearance-none max-w-full truncate pl-6 pr-6 py-1 rounded-full text-[11.5px] font-medium cursor-pointer focus:outline-none ${
                                      order.stage === 'new'
                                        ? 'bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA]'
                                        : order.stage === 'picking' ||
                                          order.stage === 'shipped_outlet'
                                        ? 'bg-[#004B9B] text-white'
                                        : 'bg-black/5 dark:bg-white/15 text-[#12141A] dark:text-white'
                                    }`}
                                  >
                                    {KANBAN_COLUMNS.map((opt) => (
                                      <option
                                        key={opt.stage}
                                        value={opt.stage}
                                        className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white"
                                      >
                                        {opt.title}
                                      </option>
                                    ))}
                                  </select>
                                  <span
                                    className="w-1.5 h-1.5 rounded-full absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                                    style={{
                                      backgroundColor:
                                        order.stage === 'picking' ||
                                        order.stage === 'shipped_outlet'
                                          ? '#F4C44E'
                                          : col.dotColor,
                                    }}
                                  />
                                  <ChevronDown className="w-3 h-3 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none opacity-70" />
                                </div>
                              </div>

                              {/* Progress bar */}
                              <div className="mt-2.5 flex items-center gap-2">
                                <div className="flex-1 h-[5px] rounded-full bg-black/8 dark:bg-white/15 overflow-hidden">
                                  <div
                                    style={{ width: `${order.progress}%` }}
                                    className={`h-full rounded-full ${
                                      order.progress >= 60 ? 'bg-[#3F9B5B]' : 'bg-[#1FA4DC]'
                                    }`}
                                  />
                                </div>
                                <span className="text-[11px] font-medium text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                                  {order.progress}%
                                </span>
                              </div>

                              {/* Amount + Payment status chip */}
                              <div className="mt-2.5 flex items-center justify-between gap-1.5">
                                <span className="text-[13.5px] font-bold text-[#12141A] dark:text-white tabular-nums">
                                  {formatCurrencyUk(order.amount, 2)}
                                </span>

                                {order.paymentStatus === 'unpaid' && (
                                  <span className="px-2 py-0.5 rounded-full bg-[#D93829] text-white text-[10.5px] font-semibold whitespace-nowrap">
                                    не оплачено
                                  </span>
                                )}
                                {order.paymentStatus === 'paid' && (
                                  <span className="inline-flex items-center gap-1 text-[#3F9B5B] dark:text-[#6EE091] text-[11px] font-semibold whitespace-nowrap">
                                    <Check className="w-3 h-3" />
                                    оплачено
                                  </span>
                                )}
                                {order.paymentStatus === 'debt' && (
                                  <span className="px-2 py-0.5 rounded-full bg-[#FFF5D6] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A] text-[10.5px] font-semibold whitespace-nowrap tabular-nums">
                                    післяплата {formatCurrencyUk(order.debtAmount, 2)}
                                  </span>
                                )}
                              </div>

                              {/* TTN & Readiness */}
                              <div className="mt-2.5 space-y-1 text-[11.5px]">
                                {order.readinessDate && order.stage !== 'new' && (
                                  <div className="flex items-center justify-between">
                                    <span className="text-[#8A91A3] dark:text-[#A8B7CE]">
                                      Готовність
                                    </span>
                                    <span className="font-medium text-[#D93829] dark:text-[#FF8C82] tabular-nums">
                                      {order.readinessDate}
                                    </span>
                                  </div>
                                )}
                                {order.ttn && (
                                  <div className="flex items-center justify-between">
                                    <span className="text-[#8A91A3] dark:text-[#A8B7CE]">ТТН</span>
                                    <span className="font-medium text-[#12141A] dark:text-white tabular-nums">
                                      {order.ttn}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* Dashed action pills */}
                              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                <span className="px-2.5 py-0.5 rounded-full border border-dashed border-[#8A91A3]/50 text-[11px] text-[#5D6475] dark:text-[#B8C5D9]">
                                  + Готовність
                                </span>
                                <span className="px-2.5 py-0.5 rounded-full border border-dashed border-[#8A91A3]/50 text-[11px] text-[#5D6475] dark:text-[#B8C5D9]">
                                  + тег
                                </span>
                              </div>
                            </>
                          )}
                        </SortableKanbanCard>
                      ))}
                    </div>
                  </SortableContext>

                  {col.stage === 'new' && (
                    <button
                      type="button"
                      data-no-dnd="true"
                      onClick={() => setShowNewModal(true)}
                      className="w-full h-9 rounded-[12px] border border-dashed border-[#8A91A3]/45 text-[12.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9] hover:bg-white/60 dark:hover:bg-white/10 transition-colors cursor-pointer inline-flex items-center justify-center"
                    >
                      + додати
                    </button>
                  )}
                </DroppableKanbanColumn>
              );
            })}
          </div>

          {createPortal(
            <DragOverlay dropAnimation={KANBAN_DROP_ANIMATION}>
              {activeDragOrder ? (
                <div
                  data-testid="orders-drag-overlay"
                  className="w-[261px] rounded-[16px] p-3.5 bg-white dark:bg-[#192841] border border-[#1FA4DC] shadow-2xl scale-[1.03] rotate-[1deg] cursor-grabbing pointer-events-none"
                >
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="font-semibold text-[#4B5263] dark:text-[#C5D2E6] tabular-nums">
                      {activeDragOrder.number}
                    </span>
                    <span className="text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                      {activeDragOrder.date}
                    </span>
                  </div>
                  <div className="text-[14px] font-bold text-[#12141A] dark:text-white mt-0.5 truncate">
                    {activeDragOrder.clientName}
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-bold text-[#12141A] dark:text-white tabular-nums">
                      {formatCurrencyUk(activeDragOrder.amount, 2)}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#004B9B] text-white text-[11px] font-medium truncate">
                      {getOrderStageLabel(activeDragOrder.stage)}
                    </span>
                  </div>
                </div>
              ) : null}
            </DragOverlay>,
            document.body
          )}
        </DndContext>
      ) : (
        /* List View */
        <div className="glass-card rounded-[24px] p-4 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] border-b border-black/5 dark:border-white/10">
                <th className="py-3 px-3 font-medium">№</th>
                <th className="py-3 px-3 font-medium">Клієнт</th>
                <th className="py-3 px-3 font-medium">Етап</th>
                <th className="py-3 px-3 font-medium">Прогрес</th>
                <th className="py-3 px-3 font-medium">ТТН</th>
                <th className="py-3 px-3 font-medium">Сума</th>
                <th className="py-3 px-3 font-medium">Оплата</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5 dark:divide-white/10 text-[13.5px] text-[#12141A] dark:text-white">
              {filteredOrders.map((o) => (
                <tr
                  key={o.id}
                  onClick={() => onOpenOrder(o.id)}
                  className="h-[56px] hover:bg-white/50 dark:hover:bg-white/5 cursor-pointer transition-colors"
                >
                  <td className="px-3 font-semibold tabular-nums">{o.number}</td>
                  <td className="px-3 font-semibold text-[#12141A] dark:text-white">
                    {o.clientName}
                  </td>
                  <td className="px-3 text-[#5D6475] dark:text-[#B8C5D9]">
                    {getOrderStageLabel(o.stage)}
                  </td>
                  <td className="px-3 tabular-nums">{getOrderProgressForStage(o.stage)}%</td>
                  <td className="px-3 tabular-nums text-[#8A91A3] dark:text-[#A8B7CE]">{o.ttn ?? '—'}</td>
                  <td className="px-3 font-semibold tabular-nums">
                    {formatCurrencyUk(o.amount, 2)}
                  </td>
                  <td className="px-3">
                    {o.paymentStatus === 'paid' ? (
                      <span className="text-[#3F9B5B] dark:text-[#6EE091] font-medium">Оплачено</span>
                    ) : o.paymentStatus === 'debt' ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#FFE9A8] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A] text-[12px] font-medium">
                        Післяплата {formatCurrencyUk(o.debtAmount, 2)}
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#D93829] text-white text-[12px] font-medium">
                        Не оплачено
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* New Order Modal */}
      {showNewModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#12141A]/40 dark:bg-black/60 backdrop-blur-sm"
            onClick={() => setShowNewModal(false)}
          >
          <form
            onSubmit={handleCreateOrder}
            onClick={(e) => e.stopPropagation()}
            className="glass-card w-full max-w-[460px] rounded-[24px] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
                Нове замовлення
              </h2>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                aria-label="Закрити форму"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-[12.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="new-order-client">
                Клієнт
              </label>
              <select
                id="new-order-client"
                value={newClientId}
                onChange={(e) => setNewClientId(e.target.value)}
                className="w-full h-11 px-3.5 rounded-[14px] bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 text-[14px] text-[#12141A] dark:text-white focus:outline-none"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id} className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[12.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="new-order-amount">
                Сума (грн)
              </label>
              <input
                id="new-order-amount"
                type="number"
                min={100}
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
                className="w-full h-11 px-3.5 rounded-[14px] bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 text-[14px] text-[#12141A] dark:text-white tabular-nums focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[12.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="new-order-note">
                Склад замовлення
              </label>
              <textarea
                id="new-order-note"
                rows={3}
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                className="w-full p-3 rounded-[14px] bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 text-[14px] text-[#12141A] dark:text-white focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="h-10 px-4 rounded-full bg-white/70 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] font-medium text-[#12141A] dark:text-white cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="submit"
                className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13.5px] font-medium cursor-pointer"
              >
                Створити
              </button>
            </div>
          </form>
        </div>,
          document.body
        )}
    </div>
  );
};
