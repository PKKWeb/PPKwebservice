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
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  LayoutGrid,
  Package,
  Plus,
  Search,
  Store,
  Table2,
  Trash2,
  Truck,
  User,
  X,
  FileCheck2,
  Printer,
  ShieldCheck,
  Lock,
} from 'lucide-react';
import type {
  EmployeeClassId,
  Product,
  RetailOutlet,
  StoreTransfer,
  StoreTransferItem,
  StoreTransferStage,
} from '../types/crm';
import {
  getProductStockForOutlet,
  getStoreTransferStageLabel,
  RETAIL_OUTLETS,
  validateStoreTransfer,
} from '../utils/businessLogic';
import { validateTransferLegalCompliance } from '../utils/fop3Accounting';
import { formatTodayShortUk, getTodayIso } from '../utils/dateUtils';
import { formatQtyUk } from '../utils/formatters';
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

interface TransfersScreenProps {
  transfers: StoreTransfer[];
  products: Product[];
  currentUserName: string;
  userClassId: EmployeeClassId;
  fopRnokpp: string;
  userAssignedOutlet?: RetailOutlet;
  onAddTransfer: (transfer: StoreTransfer) => void;
  onUpdateTransfers: (nextTransfers: StoreTransfer[], movedStageLabel?: string) => void;
  onAdvanceTransferStage: (transferId: string, nextStage: StoreTransferStage) => void;
  onVerifyTransfer: (transferId: string) => void;
  onMoveToTrash?: (transferId: string) => void;
  onOpenMobileMenu: () => void;
}

const TRANSFER_COLUMNS: {
  stage: StoreTransferStage;
  title: string;
  dotColor: string;
  cardStyle: 'requested' | 'packing' | 'in_transit' | 'received';
}[] = [
  { stage: 'requested', title: 'Запит точки', dotColor: '#1FA4DC', cardStyle: 'requested' },
  { stage: 'packing', title: 'Збір на точці', dotColor: '#004B9B', cardStyle: 'packing' },
  { stage: 'in_transit', title: 'У дорозі', dotColor: '#E5A924', cardStyle: 'in_transit' },
  { stage: 'received', title: 'Прийнято точкою', dotColor: '#3F9B5B', cardStyle: 'received' },
];

function shortOutletName(outlet: RetailOutlet): string {
  return outlet.replace('Точка «', '').replace('»', '');
}

function getNextStageMeta(
  stage: StoreTransferStage
): { next: StoreTransferStage; label: string } | null {
  if (stage === 'requested') return { next: 'packing', label: 'Взяти в збір' };
  if (stage === 'packing') return { next: 'in_transit', label: 'Відправити' };
  if (stage === 'in_transit') return { next: 'received', label: 'Прийняти на точку' };
  return null;
}

export const TransfersScreen: React.FC<TransfersScreenProps> = ({
  transfers,
  products,
  currentUserName,
  userClassId,
  fopRnokpp,
  userAssignedOutlet,
  onAddTransfer,
  onUpdateTransfers,
  onAdvanceTransferStage,
  onVerifyTransfer,
  onMoveToTrash,
  onOpenMobileMenu,
}) => {
  const isAccountantReadOnly = userClassId === 'accountant';
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [search, setSearch] = useState('');
  const [outletFilter, setOutletFilter] = useState<string>('Усі точки');
  const [modalStage, setModalStage] = useState<StoreTransferStage | null>(null);
  const [waybillTransfer, setWaybillTransfer] = useState<StoreTransfer | null>(null);

  const { dragProps: kanbanDragProps, dragCursorClass: kanbanDragCursorClass } =
    useKanbanDragScroll<HTMLDivElement>();
  const sensors = useKanbanSensors();
  const [activeTransferId, setActiveTransferId] = useState<string | null>(null);
  const [dragStartStage, setDragStartStage] = useState<StoreTransferStage | null>(null);
  const dragStartTransfersRef = useRef<StoreTransfer[] | null>(null);
  const dragStartStageRef = useRef<StoreTransferStage | null>(null);
  const lastCrossMoveRef = useRef<string | null>(null);

  // Modal state
  const defaultToOutlet: RetailOutlet = userAssignedOutlet ?? 'Точка «Таїрова»';
  const defaultFromOutlet: RetailOutlet =
    RETAIL_OUTLETS.find((o) => o !== defaultToOutlet) ?? 'Точка «Центр»';

  const [formFromOutlet, setFormFromOutlet] = useState<RetailOutlet>(defaultFromOutlet);
  const [formToOutlet, setFormToOutlet] = useState<RetailOutlet>(defaultToOutlet);
  const [formProductId, setFormProductId] = useState<string>(products[0]?.id ?? '');
  const [formQty, setFormQty] = useState<string>('5');
  const [formItems, setFormItems] = useState<StoreTransferItem[]>([]);
  const [formCourier, setFormCourier] = useState('Кур’єр Олег');
  const [formOriginDocRef, setFormOriginDocRef] = useState('ВН-4410 від ТОВ «Одеська Пивоварня»');
  const [formNote, setFormNote] = useState('');
  const [formUrgent, setFormUrgent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const openCreateModal = (stage: StoreTransferStage) => {
    if (isAccountantReadOnly) return;
    const to = userAssignedOutlet ?? 'Точка «Таїрова»';
    const from = RETAIL_OUTLETS.find((o) => o !== to) ?? 'Точка «Центр»';
    setFormFromOutlet(from);
    setFormToOutlet(to);
    setFormProductId(products[0]?.id ?? '');
    setFormQty('5');
    setFormItems([]);
    setFormCourier('Кур’єр Олег');
    setFormOriginDocRef('ВН-4410 від ТОВ «Одеська Пивоварня»');
    setFormNote('');
    setFormUrgent(false);
    setFormError(null);
    setModalStage(stage);
  };

  const handleChangeFromOutlet = (nextFrom: RetailOutlet) => {
    setFormFromOutlet(nextFrom);
    if (nextFrom === formToOutlet) {
      const alt = RETAIL_OUTLETS.find((o) => o !== nextFrom) ?? 'Точка «Таїрова»';
      setFormToOutlet(alt);
    }
    setFormError(null);
  };

  const handleAddItemToDraft = () => {
    const prod = products.find((p) => p.id === formProductId);
    const qtyNum = Number(formQty.replace(',', '.'));
    if (!prod || !Number.isFinite(qtyNum) || qtyNum <= 0) {
      setFormError('Вкажіть товар та коректну кількість більшу за 0.');
      return;
    }
    setFormItems((prev) => {
      const existing = prev.find((i) => i.productId === prod.id);
      if (existing) {
        return prev.map((i) =>
          i.productId === prod.id ? { ...i, qty: Math.round((i.qty + qtyNum) * 100) / 100 } : i
        );
      }
      return [
        ...prev,
        {
          id: `ti-${Date.now()}-${prev.length}`,
          productId: prod.id,
          productName: prod.name,
          qty: qtyNum,
          unit: prod.unit,
          uktzedCode: prod.uktzedCode,
          isExcise: prod.isExcise,
          costPriceUnit: prod.costPrice,
        },
      ];
    });
    setFormError(null);
  };

  const handleCreateTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (isAccountantReadOnly) return;
    let finalItems = [...formItems];
    if (finalItems.length === 0) {
      const prod = products.find((p) => p.id === formProductId);
      const qtyNum = Number(formQty.replace(',', '.'));
      if (prod && Number.isFinite(qtyNum) && qtyNum > 0) {
        finalItems = [
          {
            id: `ti-${Date.now()}`,
            productId: prod.id,
            productName: prod.name,
            qty: qtyNum,
            unit: prod.unit,
            uktzedCode: prod.uktzedCode,
            isExcise: prod.isExcise,
            costPriceUnit: prod.costPrice,
          },
        ];
      }
    }

    const validation = validateStoreTransfer({
      fromOutlet: formFromOutlet,
      toOutlet: formToOutlet,
      items: finalItems,
    });
    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    const legalCheck = validateTransferLegalCompliance(
      {
        fromOutlet: formFromOutlet,
        toOutlet: formToOutlet,
        fopRnokpp,
        originSupplierDocRef: formOriginDocRef.trim(),
        items: finalItems,
      },
      fopRnokpp
    );
    if (!legalCheck.allowed) {
      setFormError(legalCheck.error ?? 'Порушення вимог ФОП 3-ї групи.');
      return;
    }

    const nextNumberNum =
      transfers.reduce((max, t) => {
        const m = t.number.match(/(\d+)/);
        return m ? Math.max(max, Number(m[1])) : max;
      }, 100) + 1;

    const targetStage = modalStage ?? 'requested';
    onAddTransfer({
      id: `tr-${Date.now()}`,
      number: `ПМ-${nextNumberNum}`,
      date: formatTodayShortUk(),
      isoDate: getTodayIso(),
      fromOutlet: formFromOutlet,
      toOutlet: formToOutlet,
      stage: targetStage,
      requestedBy: currentUserName,
      courier: formCourier.trim() || 'Власне авто',
      items: finalItems,
      note: formNote.trim() || undefined,
      urgent: formUrgent,
      stockApplied: false,
      fopRnokpp,
      originSupplierDocRef: formOriginDocRef.trim() || undefined,
      accountantVerified: false,
    });

    setModalStage(null);
  };

  const filteredTransfers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transfers.filter((t) => {
      if (
        outletFilter !== 'Усі точки' &&
        t.fromOutlet !== outletFilter &&
        t.toOutlet !== outletFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        t.number.toLowerCase().includes(q) ||
        t.fromOutlet.toLowerCase().includes(q) ||
        t.toOutlet.toLowerCase().includes(q) ||
        t.requestedBy.toLowerCase().includes(q) ||
        t.courier.toLowerCase().includes(q) ||
        (t.note ?? '').toLowerCase().includes(q) ||
        t.items.some((it) => it.productName.toLowerCase().includes(q))
      );
    });
  }, [transfers, search, outletFilter]);

  const activeCount = transfers.filter((t) => t.stage !== 'received').length;

  const stageList = useMemo(() => TRANSFER_COLUMNS.map((c) => c.stage), []);
  const activeDragTransfer = activeTransferId
    ? transfers.find((t) => t.id === activeTransferId) ?? null
    : null;

  const announcements = useMemo(
    () =>
      createKanbanAnnouncements({
        getItemLabel: (id) => {
          const tr = transfers.find((t) => t.id === id);
          return tr
            ? `${tr.number} (${shortOutletName(tr.fromOutlet)} → ${shortOutletName(tr.toOutlet)})`
            : id;
        },
        getColumnLabel: (colId) =>
          TRANSFER_COLUMNS.find((c) => c.stage === colId)?.title ?? colId,
        resolveColumnForId: (id) => {
          const target = resolveKanbanTarget(
            transfers,
            (t) => t.stage,
            stageList,
            id
          );
          return target?.column ?? null;
        },
      }),
    [transfers, stageList]
  );

  const handleDragStart = (event: DragStartEvent) => {
    if (isAccountantReadOnly) return;
    const id = String(event.active.id);
    const current = transfers.find((t) => t.id === id);
    const startStage = current?.stage ?? null;
    setActiveTransferId(id);
    setDragStartStage(startStage);
    dragStartTransfersRef.current = transfers;
    dragStartStageRef.current = startStage;
    lastCrossMoveRef.current = null;
    setKanbanDragState(true, false);
  };

  const handleDragMove = (event: DragMoveEvent) => {
    if (isAccountantReadOnly) return;
    setKanbanDragState(true, checkEventOverTrash(event));
  };

  const handleDragOver = (event: DragOverEvent) => {
    if (isAccountantReadOnly) return;
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    if (
      !shouldDragOverCrossColumnMove({
        items: transfers,
        activeId,
        overId,
        columns: stageList,
        getColumn: (t) => t.stage,
      })
    ) {
      return;
    }

    const target = resolveKanbanTarget(transfers, (t) => t.stage, stageList, overId);
    if (!target) return;

    const moveKey = `${activeId}:${overId}:${target.column}`;
    if (lastCrossMoveRef.current === moveKey) return;
    lastCrossMoveRef.current = moveKey;

    const result = moveKanbanItem({
      items: transfers,
      activeId,
      overId,
      columns: stageList,
      getColumn: (t) => t.stage,
      setColumn: (t, stage) => ({ ...t, stage }),
    });
    if (result?.moved) {
      onUpdateTransfers(result.nextItems);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    if (isAccountantReadOnly) return;
    const { active, over } = event;
    const activeId = String(active.id);
    const startStage = dragStartStageRef.current;
    const startTransfers = dragStartTransfersRef.current;
    const droppedOnTrash = Boolean(onMoveToTrash) && checkEventOverTrash(event);

    setKanbanDragState(false, false);
    setActiveTransferId(null);
    setDragStartStage(null);
    dragStartTransfersRef.current = null;
    dragStartStageRef.current = null;
    lastCrossMoveRef.current = null;

    if (droppedOnTrash) {
      if (startTransfers) {
        onUpdateTransfers(startTransfers);
      }
      onMoveToTrash?.(activeId);
      return;
    }

    if (!over) return;
    const overId = String(over.id);

    const result = moveKanbanItem({
      items: transfers,
      activeId,
      overId,
      columns: stageList,
      getColumn: (t) => t.stage,
      setColumn: (t, stage) => ({ ...t, stage }),
    });

    if (result) {
      const movedAcross = startStage !== null && startStage !== result.toCol;
      const stageTitle = movedAcross
        ? TRANSFER_COLUMNS.find((c) => c.stage === result.toCol)?.title
        : undefined;
      if (result.moved || movedAcross) {
        onUpdateTransfers(result.nextItems, stageTitle);
      }
    }
  };

  const handleDragCancel = (_event: DragCancelEvent) => {
    setKanbanDragState(false, false);
    if (dragStartTransfersRef.current) {
      onUpdateTransfers(dragStartTransfersRef.current);
    }
    setActiveTransferId(null);
    setDragStartStage(null);
    dragStartTransfersRef.current = null;
    dragStartStageRef.current = null;
    lastCrossMoveRef.current = null;
  };

  const selectedModalProduct = products.find((p) => p.id === formProductId) ?? null;
  const availableOnFromOutlet = selectedModalProduct
    ? getProductStockForOutlet(selectedModalProduct, formFromOutlet)
    : 0;

  return (
    <div className="space-y-4 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-3">
            <MobileHeaderButton onOpen={onOpenMobileMenu} />
            <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none">
              <span className="text-[#12141A] dark:text-white">Переміщення, </span>
              <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{activeCount} активних</span>
            </h1>
          </div>
          <p className="text-[13px] text-[#5D6475] dark:text-[#B8C5D9]">
            Між магазинами мережі (Центр, Таїрова, Привоз) — без участі головного складу
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="glass-card rounded-full p-1 flex items-center">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 h-8 rounded-full text-[13px] font-medium cursor-pointer whitespace-nowrap ${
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
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 h-8 rounded-full text-[13px] font-medium cursor-pointer whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                  : 'text-[#5D6475] dark:text-[#B5BDCE]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5 shrink-0" />
              Таблиця
            </button>
          </div>

          {!isAccountantReadOnly && (
            <button
              type="button"
              data-testid="add-transfer-btn"
              onClick={() => openCreateModal('requested')}
              className="h-11 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              Переміщення
            </button>
          )}
        </div>
      </div>

      {isAccountantReadOnly && (
        <div
          data-testid="accountant-readonly-transfers-banner"
          className="rounded-[16px] bg-[#EAF3FF] dark:bg-[#004B9B]/25 border border-[#004B9B]/25 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[#004B9B] dark:text-[#8CD9FA]"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <Lock className="w-4 h-4 shrink-0" />
            Режим Бухгалтера (Наказ Мінфіну № 496): перегляд переміщень, друк внутрішніх накладних та верифікація первинних документів без редагування залишків.
          </span>
          <span className="font-mono text-[11.5px] font-semibold">РНОКПП ФОП: {fopRnokpp}</span>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[260px] max-w-[380px] glass-card rounded-full h-10 px-4 flex items-center gap-2">
          <Search className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Номер, товар, точка, кур’єр…"
            className="w-full bg-transparent text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
          />
        </div>

        <select
          aria-label="Фільтр за точкою"
          value={outletFilter}
          onChange={(e) => setOutletFilter(e.target.value)}
          className="glass-card rounded-full h-10 px-4 text-[13px] font-medium text-[#12141A] dark:text-white focus:outline-none cursor-pointer"
        >
          <option value="Усі точки" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
            Усі точки (3 магазини)
          </option>
          {RETAIL_OUTLETS.map((outlet) => (
            <option
              key={outlet}
              value={outlet}
              className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white"
            >
              {outlet}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-2 ml-auto text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9]">
          <Store className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8]" />
          <span>Тільки між магазинами · склад не задіяно</span>
        </div>
      </div>

      {viewMode === 'kanban' ? (
        <DndContext
          sensors={sensors}
          collisionDetection={kanbanCollisionDetection}
          autoScroll={KANBAN_AUTO_SCROLL_CONFIG}
          measuring={KANBAN_MEASURING_CONFIG}
          accessibility={{
            announcements,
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
            data-testid="transfers-kanban-board"
            className={`flex items-stretch gap-3.5 overflow-x-auto pb-4 thin-scroll min-h-[580px] ${kanbanDragCursorClass}`}
          >
            {TRANSFER_COLUMNS.map((col) => {
              const colTransfers = filteredTransfers.filter((t) => t.stage === col.stage);
              const colItemIds = colTransfers.map((t) => t.id);
              const isCollapsedEmpty = isKanbanColumnCollapsedEmpty({
                columnId: col.stage,
                visibleCount: colTransfers.length,
                activeDragStartColumn: dragStartStage,
              });

              return (
                <DroppableKanbanColumn
                  key={col.stage}
                  columnId={col.stage}
                  itemIds={colItemIds}
                  title={col.title}
                  dotColor={col.dotColor}
                  isEmptyCollapsed={isCollapsedEmpty}
                  expandedWidthClass="w-[272px] xl:flex-1 xl:min-w-[260px]"
                  data-testid={`transfers-col-${col.stage}`}
                  className="glass-card rounded-[24px] w-[272px] xl:flex-1 xl:min-w-[260px] shrink-0 p-3 flex flex-col gap-2.5 overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-2 px-1.5 pt-1">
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
                      data-testid={`transfers-col-count-${col.stage}`}
                      className="w-6 h-6 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[11.5px] font-semibold leading-none inline-flex items-center justify-center shrink-0 tabular-nums"
                    >
                      {colTransfers.length}
                    </span>
                  </div>

                  <SortableContext items={colItemIds} strategy={verticalListSortingStrategy}>
                    <div className="space-y-2.5 flex-1 min-w-0">
                      {colTransfers.map((transfer) => {
                        const cardClass =
                          col.cardStyle === 'requested'
                            ? 'bg-[#DFF2FC]/85 dark:bg-[#1FA4DC]/18 border-[#1FA4DC]/35'
                            : col.cardStyle === 'packing'
                            ? 'bg-white/92 dark:bg-white/10 border-[#004B9B]/30 dark:border-white/15'
                            : col.cardStyle === 'in_transit'
                            ? 'bg-[#FFF5D6]/65 dark:bg-[#E5A924]/15 border-[#E5A924]/50'
                            : 'bg-[#E9F7EE]/70 dark:bg-[#3F9B5B]/15 border-[#3F9B5B]/40';
                        const nextMeta = getNextStageMeta(transfer.stage);

                        return (
                          <SortableKanbanCard
                            key={transfer.id}
                            id={transfer.id}
                            columnId={col.stage}
                            data-testid={`transfer-card-${transfer.id}`}
                            ariaLabel={`Переміщення ${transfer.number}: ${transfer.fromOutlet} до ${transfer.toOutlet}, етап ${col.title}`}
                            className={`group rounded-[16px] p-3.5 border transition-shadow hover:shadow-md cursor-grab active:cursor-grabbing min-w-0 overflow-hidden ${cardClass}`}
                          >
                            {() => (
                              <div className="space-y-2.5">
                                <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#5D6475] dark:text-[#C5D2E6]">
                                  <span className="inline-flex items-center gap-1.5 font-semibold min-w-0">
                                    <KanbanGripBadge />
                                    <span className="text-[#12141A] dark:text-white tabular-nums">
                                      {transfer.number}
                                    </span>
                                    {transfer.urgent && (
                                      <span className="text-[#D93829] dark:text-[#FF8C82] font-bold">
                                        · Терміново
                                      </span>
                                    )}
                                  </span>
                                  <div className="inline-flex items-center gap-1.5 shrink-0">
                                    <span className="tabular-nums text-[#8A91A3] dark:text-[#A8B7CE]">
                                      {transfer.date}
                                    </span>
                                    {!isAccountantReadOnly && onMoveToTrash && (
                                      <button
                                        type="button"
                                        data-no-dnd="true"
                                        data-testid={`delete-transfer-card-${transfer.id}`}
                                        aria-label={`Перемістити переміщення ${transfer.number} у Кошик`}
                                        title="Видалити у Кошик"
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onMoveToTrash(transfer.id);
                                        }}
                                        className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#8A91A3] hover:text-[#D93829] hover:bg-[#FDE8E6] dark:hover:bg-[#D93829]/25 dark:hover:text-[#FF8C82] opacity-70 group-hover:opacity-100 transition-colors cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {/* Store-to-Store Route */}
                                <div className="flex items-center gap-1.5 text-[13.5px] font-bold text-[#12141A] dark:text-white">
                                  <span className="truncate">{shortOutletName(transfer.fromOutlet)}</span>
                                  <ArrowRight className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8] shrink-0" />
                                  <span className="truncate">{shortOutletName(transfer.toOutlet)}</span>
                                </div>

                                {/* Items list */}
                                <div className="space-y-1 text-[12px] text-[#353C4A] dark:text-[#CBD5E1]">
                                  {transfer.items.slice(0, 3).map((item) => (
                                    <div
                                      key={item.id}
                                      className="flex items-baseline justify-between gap-2"
                                    >
                                      <span className="truncate flex items-center gap-1 min-w-0">
                                        <Package className="w-3 h-3 text-[#8A91A3] shrink-0" />
                                        <span className="truncate">{item.productName}</span>
                                      </span>
                                      <span className="font-semibold text-[#12141A] dark:text-white tabular-nums shrink-0">
                                        {formatQtyUk(item.qty, item.unit)}
                                      </span>
                                    </div>
                                  ))}
                                  {transfer.items.length > 3 && (
                                    <div className="text-[11px] text-[#8A91A3]">
                                      + ще {transfer.items.length - 3} поз.
                                    </div>
                                  )}
                                </div>

                                {transfer.originSupplierDocRef && (
                                  <div className="text-[11px] font-mono text-[#004B9B] dark:text-[#7CD4F8] truncate">
                                    № 496: {transfer.originSupplierDocRef}
                                  </div>
                                )}

                                {transfer.note && (
                                  <p className="text-[11.5px] text-[#5D6475] dark:text-[#A8B7CE] line-clamp-2">
                                    {transfer.note}
                                  </p>
                                )}

                                <div className="pt-2 border-t border-black/[0.06] dark:border-white/10 space-y-2 text-[11.5px]">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 text-[#5D6475] dark:text-[#A8B7CE] min-w-0 truncate">
                                      <span className="inline-flex items-center gap-1 truncate">
                                        <Truck className="w-3 h-3 shrink-0" />
                                        <span className="truncate">{transfer.courier}</span>
                                      </span>
                                    </div>

                                    {!isAccountantReadOnly && nextMeta ? (
                                      <button
                                        type="button"
                                        data-no-dnd="true"
                                        data-testid={`transfer-advance-${transfer.id}`}
                                        onClick={() =>
                                          onAdvanceTransferStage(transfer.id, nextMeta.next)
                                        }
                                        className="text-[11.5px] font-semibold text-[#004B9B] dark:text-[#7CD4F8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                                      >
                                        {nextMeta.label} →
                                      </button>
                                    ) : transfer.stage === 'received' ? (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3F9B5B] dark:text-[#6EE091] shrink-0">
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        Залишки оновлено
                                      </span>
                                    ) : null}
                                  </div>

                                  <div className="flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      data-no-dnd="true"
                                      data-testid={`print-waybill-btn-${transfer.id}`}
                                      onClick={() => setWaybillTransfer(transfer)}
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4B5263] dark:text-[#C5D2E6] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
                                    >
                                      <Printer className="w-3 h-3 shrink-0" />
                                      Накладна
                                    </button>

                                    {transfer.accountantVerified ? (
                                      <span
                                        data-testid={`transfer-verified-badge-${transfer.id}`}
                                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#16A34A] dark:text-[#6EE091]"
                                      >
                                        <ShieldCheck className="w-3.5 h-3.5" />
                                        Верифіковано № 496
                                      </span>
                                    ) : isAccountantReadOnly || userClassId === 'owner' ? (
                                      <button
                                        type="button"
                                        data-no-dnd="true"
                                        data-testid={`verify-transfer-btn-${transfer.id}`}
                                        onClick={() => onVerifyTransfer(transfer.id)}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] bg-[#004B9B] hover:bg-[#063B7A] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                      >
                                        <FileCheck2 className="w-3 h-3 shrink-0" />
                                        Верифікувати № 496
                                      </button>
                                    ) : (
                                      <span className="text-[10.5px] text-[#8A91A3] dark:text-[#9AA8BE]">
                                        Очікує Бухгалтера
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}
                          </SortableKanbanCard>
                        );
                      })}
                    </div>
                  </SortableContext>

                  {!isAccountantReadOnly && (
                    <button
                      type="button"
                      data-no-dnd="true"
                      onClick={() => openCreateModal(col.stage)}
                      className="w-full h-9 rounded-[12px] border border-dashed border-[#8A91A3]/45 text-[12.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9] hover:bg-white/60 dark:hover:bg-white/10 transition-colors cursor-pointer inline-flex items-center justify-center"
                    >
                      + додати переміщення
                    </button>
                  )}
                </DroppableKanbanColumn>
              );
            })}
          </div>

          {createPortal(
            <DragOverlay dropAnimation={KANBAN_DROP_ANIMATION}>
              {activeDragTransfer ? (
                <div
                  data-testid="transfers-drag-overlay"
                  className="w-[286px] rounded-[16px] p-3.5 bg-white dark:bg-[#192841] border border-[#1FA4DC] shadow-2xl scale-[1.03] rotate-[1deg] cursor-grabbing pointer-events-none space-y-2"
                >
                  <div className="flex items-center justify-between text-[11.5px] text-[#5D6475] dark:text-[#C5D2E6]">
                    <span className="font-bold text-[#12141A] dark:text-white">
                      {activeDragTransfer.number}
                    </span>
                    <span className="tabular-nums">{activeDragTransfer.date}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[13.5px] font-bold text-[#12141A] dark:text-white">
                    <span>{shortOutletName(activeDragTransfer.fromOutlet)}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8]" />
                    <span>{shortOutletName(activeDragTransfer.toOutlet)}</span>
                  </div>
                  <div className="text-[12px] text-[#5D6475] dark:text-[#A8B7CE] truncate">
                    {activeDragTransfer.items[0]?.productName}{' '}
                    {activeDragTransfer.items.length > 1
                      ? `(+${activeDragTransfer.items.length - 1})`
                      : ''}
                  </div>
                </div>
              ) : null}
            </DragOverlay>,
            document.body
          )}
        </DndContext>
      ) : (
        <div className="glass-card rounded-[24px] p-4 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] border-b border-black/5 dark:border-white/10">
                <th className="py-3 px-3 font-medium">Номер</th>
                <th className="py-3 px-3 font-medium">Маршрут</th>
                <th className="py-3 px-3 font-medium">Позиції</th>
                <th className="py-3 px-3 font-medium">Кур’єр / Автор</th>
                <th className="py-3 px-3 font-medium">Етап</th>
                <th className="py-3 px-3 font-medium">Дія</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5 dark:divide-white/10 text-[13.5px] text-[#12141A] dark:text-white">
              {filteredTransfers.map((t) => {
                const nextMeta = getNextStageMeta(t.stage);
                return (
                  <tr key={t.id} className="h-[58px]">
                    <td className="px-3 font-semibold tabular-nums">
                      <div>{t.number}</div>
                      <div className="text-[11px] text-[#8A91A3] font-normal">{t.date}</div>
                    </td>
                    <td className="px-3 font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        <span>{shortOutletName(t.fromOutlet)}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8]" />
                        <span>{shortOutletName(t.toOutlet)}</span>
                      </span>
                    </td>
                    <td className="px-3 text-[#5D6475] dark:text-[#B8C5D9]">
                      {t.items.map((it) => `${it.productName} (${formatQtyUk(it.qty, it.unit)})`).join(', ')}
                    </td>
                    <td className="px-3 text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9]">
                      <div>{t.courier}</div>
                      <div className="inline-flex items-center gap-1 text-[11px] text-[#8A91A3]">
                        <User className="w-3 h-3" />
                        {t.requestedBy}
                      </div>
                    </td>
                    <td className="px-3 font-medium">{getStoreTransferStageLabel(t.stage)}</td>
                    <td className="px-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {!isAccountantReadOnly && nextMeta ? (
                          <button
                            type="button"
                            onClick={() => onAdvanceTransferStage(t.id, nextMeta.next)}
                            className="px-3 h-8 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12px] font-medium whitespace-nowrap cursor-pointer"
                          >
                            {nextMeta.label}
                          </button>
                        ) : t.stage === 'received' ? (
                          <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#3F9B5B] dark:text-[#6EE091]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Прийнято
                          </span>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => setWaybillTransfer(t)}
                          className="px-2.5 h-8 rounded-[10px] border border-black/10 dark:border-white/15 text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Накладна
                        </button>

                        {!t.accountantVerified && (isAccountantReadOnly || userClassId === 'owner') && (
                          <button
                            type="button"
                            onClick={() => onVerifyTransfer(t.id)}
                            className="px-2.5 h-8 rounded-[10px] bg-[#004B9B] text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Верифікувати № 496
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Store Transfer Modal */}
      {modalStage &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#12141A]/40 dark:bg-black/60 backdrop-blur-sm"
            onClick={() => setModalStage(null)}
          >
            <form
              onSubmit={handleCreateTransfer}
              onClick={(e) => e.stopPropagation()}
              data-testid="create-transfer-modal"
              className="glass-card w-full max-w-[520px] rounded-[24px] p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-[12px] bg-[#004B9B]/12 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center">
                    <ArrowLeftRight className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-[19px] font-bold text-[#12141A] dark:text-white leading-tight">
                      Нове переміщення між точками
                    </h2>
                    <p className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9]">
                      Тільки між магазинами (без головного складу)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalStage(null)}
                  aria-label="Закрити"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="transfer-from-outlet"
                    className="text-[12.5px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    З точки (відправник)
                  </label>
                  <select
                    id="transfer-from-outlet"
                    data-testid="transfer-from-outlet"
                    value={formFromOutlet}
                    onChange={(e) => handleChangeFromOutlet(e.target.value as RetailOutlet)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none"
                  >
                    {RETAIL_OUTLETS.map((outlet) => (
                      <option
                        key={outlet}
                        value={outlet}
                        className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white"
                      >
                        {outlet}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="transfer-to-outlet"
                    className="text-[12.5px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    На точку (отримувач)
                  </label>
                  <select
                    id="transfer-to-outlet"
                    data-testid="transfer-to-outlet"
                    value={formToOutlet}
                    onChange={(e) => setFormToOutlet(e.target.value as RetailOutlet)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none"
                  >
                    {RETAIL_OUTLETS.filter((o) => o !== formFromOutlet).map((outlet) => (
                      <option
                        key={outlet}
                        value={outlet}
                        className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white"
                      >
                        {outlet}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-[16px] bg-white/70 dark:bg-white/[0.04] border border-black/10 dark:border-white/10 p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_92px_auto] gap-2 items-end">
                  <div className="space-y-1">
                    <label
                      htmlFor="transfer-product"
                      className="text-[12px] font-medium text-[#5D6475] dark:text-[#B8C5D9]"
                    >
                      Товар (залишок на «{shortOutletName(formFromOutlet)}»:{' '}
                      <strong className="text-[#12141A] dark:text-white tabular-nums">
                        {formatQtyUk(availableOnFromOutlet, selectedModalProduct?.unit ?? '')}
                      </strong>
                      )
                    </label>
                    <select
                      id="transfer-product"
                      value={formProductId}
                      onChange={(e) => setFormProductId(e.target.value)}
                      className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none"
                    >
                      {products.map((p) => (
                        <option
                          key={p.id}
                          value={p.id}
                          className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white"
                        >
                          {p.name} ({formatQtyUk(getProductStockForOutlet(p, formFromOutlet), p.unit)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="transfer-qty"
                      className="text-[12px] font-medium text-[#5D6475] dark:text-[#B8C5D9]"
                    >
                      К-сть
                    </label>
                    <input
                      id="transfer-qty"
                      type="number"
                      min="0.5"
                      step="0.5"
                      value={formQty}
                      onChange={(e) => setFormQty(e.target.value)}
                      className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white tabular-nums focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleAddItemToDraft}
                    className="h-10 px-3.5 rounded-[12px] bg-[#004B9B] hover:bg-[#063B7A] text-white text-[12.5px] font-semibold whitespace-nowrap cursor-pointer"
                  >
                    + Позиція
                  </button>
                </div>

                {formItems.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-black/5 dark:border-white/10">
                    {formItems.map((it) => (
                      <div
                        key={it.id}
                        className="flex items-center justify-between gap-2 text-[12.5px] text-[#12141A] dark:text-white"
                      >
                        <span className="truncate">{it.productName}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-semibold tabular-nums">
                            {formatQtyUk(it.qty, it.unit)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setFormItems((prev) => prev.filter((x) => x.id !== it.id))
                            }
                            aria-label="Видалити позицію"
                            className="p-1 text-[#8A91A3] hover:text-[#D93829] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="transfer-courier"
                    className="text-[12.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    Хто везе (кур’єр / авто)
                  </label>
                  <input
                    id="transfer-courier"
                    type="text"
                    value={formCourier}
                    onChange={(e) => setFormCourier(e.target.value)}
                    placeholder="Наприклад: Кур’єр Олег"
                    className="w-full h-10 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-[13px] text-[#12141A] dark:text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formUrgent}
                      onChange={(e) => setFormUrgent(e.target.checked)}
                      className="w-4 h-4 accent-[#D93829]"
                    />
                    <span>Термінове переміщення</span>
                  </label>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="transfer-origin-doc"
                  className="text-[12.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9]"
                >
                  Первинна накладна постачальника (Наказ Мінфіну № 496)
                </label>
                <input
                  id="transfer-origin-doc"
                  type="text"
                  value={formOriginDocRef}
                  onChange={(e) => setFormOriginDocRef(e.target.value)}
                  placeholder="Наприклад: ВН-4410 від ТОВ «Одеська Пивоварня»"
                  className="w-full h-10 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="transfer-note"
                  className="text-[12.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9]"
                >
                  Коментар
                </label>
                <textarea
                  id="transfer-note"
                  rows={2}
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="Наприклад: Закінчився Хмільний Бриз на вечірній пік, підхопити до 17:00"
                  className="w-full p-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] focus:outline-none"
                />
              </div>

              {formError && (
                <div className="rounded-[12px] bg-[#D93829]/10 border border-[#D93829]/25 px-3.5 py-2 text-[12.5px] font-medium text-[#D93829] dark:text-[#FF8C82]">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setModalStage(null)}
                  className="h-10 px-4 rounded-full bg-white/70 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  data-testid="submit-transfer-btn"
                  className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-medium cursor-pointer"
                >
                  Створити переміщення
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Printable Internal Transfer Waybill Modal (MoF Order 496) */}
      {waybillTransfer &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[#12141A]/45 dark:bg-black/65 backdrop-blur-sm"
            onClick={() => setWaybillTransfer(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Внутрішня накладна ${waybillTransfer.number}`}
              data-testid="transfer-waybill-modal"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[640px] rounded-[24px] p-6 space-y-4 shadow-2xl bg-white dark:bg-[#162235] border border-black/10 dark:border-white/15 max-h-[90vh] overflow-y-auto text-[#12141A] dark:text-white"
            >
              <div className="flex items-start justify-between gap-3 border-b border-black/10 dark:border-white/10 pb-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#004B9B] dark:text-[#7CD4F8]">
                    Внутрішнє переміщення в межах одного ФОП (Наказ Мінфіну № 496)
                  </div>
                  <h2 className="text-[20px] font-bold mt-0.5">
                    Накладна на внутрішнє переміщення № {waybillTransfer.number}
                  </h2>
                  <div className="text-[12px] text-[#6C788C] dark:text-[#A8B7CE] font-mono tabular-nums">
                    Дата: {waybillTransfer.isoDate} · РНОКПП ФОП: {waybillTransfer.fopRnokpp ?? fopRnokpp}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setWaybillTransfer(null)}
                  aria-label="Закрити накладну"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px] bg-[#F4F7FB] dark:bg-white/5 rounded-[14px] p-3.5">
                <div>
                  <div className="text-[#6C788C] dark:text-[#A8B7CE]">Точка-відправник</div>
                  <div className="font-bold">{waybillTransfer.fromOutlet}</div>
                </div>
                <div>
                  <div className="text-[#6C788C] dark:text-[#A8B7CE]">Точка-отримувач</div>
                  <div className="font-bold">{waybillTransfer.toOutlet}</div>
                </div>
                <div>
                  <div className="text-[#6C788C] dark:text-[#A8B7CE]">Первинний документ (№ 496)</div>
                  <div className="font-mono font-semibold text-[#004B9B] dark:text-[#7CD4F8]">
                    {waybillTransfer.originSupplierDocRef || 'Не вказано (потрібно заповнити)'}
                  </div>
                </div>
                <div>
                  <div className="text-[#6C788C] dark:text-[#A8B7CE]">Перевізник / Ініціатор</div>
                  <div className="font-medium">
                    {waybillTransfer.courier} · {waybillTransfer.requestedBy}
                  </div>
                </div>
              </div>

              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead>
                  <tr className="border-b border-black/10 dark:border-white/10 text-[#6C788C] dark:text-[#A8B7CE]">
                    <th className="py-2 pr-2 font-semibold">№</th>
                    <th className="py-2 px-2 font-semibold">Найменування товару</th>
                    <th className="py-2 px-2 font-semibold">Код УКТ ЗЕД</th>
                    <th className="py-2 pl-2 font-semibold text-right">Кількість</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/6 dark:divide-white/10">
                  {waybillTransfer.items.map((it, idx) => {
                    const catalogProduct = products.find(
                      (p) => p.id === it.productId || p.name === it.productName
                    );
                    const uktzed = it.uktzedCode || catalogProduct?.uktzedCode;
                    const isExcise = it.isExcise ?? catalogProduct?.isExcise;
                    return (
                      <tr key={it.id}>
                        <td className="py-2 pr-2 tabular-nums">{idx + 1}</td>
                        <td className="py-2 px-2 font-medium">{it.productName}</td>
                        <td className="py-2 px-2 font-mono text-[11.5px] tabular-nums whitespace-nowrap">
                          {uktzed || '—'} {isExcise ? '(Акциз 5%)' : ''}
                        </td>
                        <td className="py-2 pl-2 text-right font-bold tabular-nums whitespace-nowrap">
                          {formatQtyUk(it.qty, it.unit)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-black/10 dark:border-white/10 text-[12px] text-[#6C788C] dark:text-[#A8B7CE]">
                <div className="flex items-end gap-2">
                  <span className="whitespace-nowrap">Відпустив (відправник):</span>
                  <span className="flex-1 border-b border-dashed border-[#8A91A3]/60 mb-0.5" />
                </div>
                <div className="flex items-end gap-2">
                  <span className="whitespace-nowrap">Прийняв (отримувач):</span>
                  <span className="flex-1 border-b border-dashed border-[#8A91A3]/60 mb-0.5" />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
                  {waybillTransfer.accountantVerified
                    ? 'Верифіковано Бухгалтером для Форми № 496'
                    : 'Очікує верифікації Бухгалтера'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setWaybillTransfer(null)}
                    className="h-9 px-4 rounded-full border border-black/12 dark:border-white/15 text-[12.5px] font-medium cursor-pointer"
                  >
                    Закрити
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="h-9 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Друк накладної
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
