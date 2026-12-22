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
  Plus,
  Boxes,
  AlertTriangle,
  Truck,
  Clock,
  Trash2,
  X,
  Check,
  Printer,
} from 'lucide-react';
import type {
  Product,
  ProductCategory,
  ShipmentStage,
  WarehouseReceipt,
  WarehouseShipment,
} from '../types/crm';
import { formatCurrencyUk, formatQtyUk } from '../utils/formatters';
import { canCompleteShipment } from '../utils/businessLogic';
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
import { useConfirm } from '../components/ConfirmDialog';

interface WarehouseScreenProps {
  products: Product[];
  shipments: WarehouseShipment[];
  receipts: WarehouseReceipt[];
  initialTab?: 'stock' | 'shipments' | 'receipts' | 'inventory';
  onTogglePickingItem: (shipmentId: string, itemId: string) => void;
  onCompleteShipment: (shipmentId: string) => void;
  onUpdateShipments: (nextShipments: WarehouseShipment[], movedStageLabel?: string) => void;
  onAddReceipt: (productId: string, qty: number, supplier: string, amount: number) => void;
  onAdjustInventory: (productId: string, actualQty: number) => void;
  onCreateShipment: (outlet: WarehouseShipment['outlet']) => void;
  onMoveToTrash?: (shipmentId: string) => void;
  onOpenMobileMenu: () => void;
}

const CATEGORIES: ('Усі' | ProductCategory)[] = [
  'Усі',
  'Пиво розливне',
  'Пиво пляшкове',
  'Чипси',
  'М’ясні снеки',
  'Риба',
  'Горіхи та сухарики',
];

const SHIPMENT_COLUMNS: { stage: ShipmentStage; title: string; dotColor: string }[] = [
  { stage: 'new', title: 'Нове', dotColor: '#1FA4DC' },
  { stage: 'picking', title: 'Комплектується', dotColor: '#E5A924' },
  { stage: 'shipped', title: 'Відвантажено', dotColor: '#004B9B' },
  { stage: 'accepted', title: 'Прийнято', dotColor: '#3F9B5B' },
];

export const WarehouseScreen: React.FC<WarehouseScreenProps> = ({
  products,
  shipments,
  receipts,
  initialTab = 'stock',
  onTogglePickingItem,
  onCompleteShipment,
  onUpdateShipments,
  onAddReceipt,
  onAdjustInventory,
  onCreateShipment,
  onMoveToTrash,
  onOpenMobileMenu,
}) => {
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState<'stock' | 'shipments' | 'receipts' | 'inventory'>(
    initialTab
  );
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'Усі' | ProductCategory>('Усі');
  const [locationFilter, setLocationFilter] = useState('Усі склади і точки');
  const [openShipmentId, setOpenShipmentId] = useState<string | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const { dragProps: kanbanDragProps, dragCursorClass: kanbanDragCursorClass } =
    useKanbanDragScroll<HTMLDivElement>();

  const sensors = useKanbanSensors();
  const [activeShipmentId, setActiveShipmentId] = useState<string | null>(null);
  const [dragStartStage, setDragStartStage] = useState<ShipmentStage | null>(null);
  const dragStartShipmentsRef = useRef<WarehouseShipment[] | null>(null);
  const dragStartStageRef = useRef<ShipmentStage | null>(null);
  const lastCrossMoveRef = useRef<string | null>(null);

  // Receipt modal state
  const [recProductId, setRecProductId] = useState(products[0]?.id ?? 'prod-1');
  const [recQty, setRecQty] = useState('120');
  const [recSupplier, setRecSupplier] = useState('ТОВ «Пивзавод Південь»');
  const [recAmount, setRecAmount] = useState('4560');

  // Inventory counted map
  const [countedMap, setCountedMap] = useState<Record<string, string>>({});

  const openShipment = shipments.find((s) => s.id === openShipmentId) ?? null;

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (category !== 'Усі' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code1C.toLowerCase().includes(q) ||
        p.barcode.includes(q)
      );
    });
  }, [products, search, category]);

  const totalStockValue = useMemo(
    () =>
      products.reduce(
        (sum, p) =>
          sum +
          (p.stockWarehouse + p.stockCenter + p.stockPrivoz + p.stockTairova) * p.price,
        0
      ),
    [products]
  );

  const shipmentsInWork = shipments.filter(
    (s) => s.stage === 'new' || s.stage === 'picking'
  ).length;

  const lowStockPositionsCount = products.filter(
    (p) => p.stockCenter <= p.minStock || p.stockPrivoz <= p.minStock || p.stockTairova <= p.minStock
  ).length;

  const staleProductsCount = products.filter((p) => (p.daysWithoutMove ?? 0) >= 30).length;

  const shipmentStageList = useMemo(
    () => SHIPMENT_COLUMNS.map((c) => c.stage),
    []
  );

  const activeDragShipment = activeShipmentId
    ? shipments.find((s) => s.id === activeShipmentId) ?? null
    : null;

  const shipmentAnnouncements = useMemo(
    () =>
      createKanbanAnnouncements({
        getItemLabel: (id) => {
          const sh = shipments.find((s) => s.id === id);
          return sh ? `${sh.number} · ${sh.outletShort}` : id;
        },
        getColumnLabel: (colId) =>
          SHIPMENT_COLUMNS.find((c) => c.stage === colId)?.title ?? colId,
        resolveColumnForId: (id) => {
          const target = resolveKanbanTarget(
            shipments,
            (s) => s.stage,
            shipmentStageList,
            id
          );
          return target?.column ?? null;
        },
      }),
    [shipments, shipmentStageList]
  );

  const handleDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id);
    const current = shipments.find((s) => s.id === id);
    const startStage = current?.stage ?? null;
    setActiveShipmentId(id);
    setDragStartStage(startStage);
    dragStartShipmentsRef.current = shipments;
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
        items: shipments,
        activeId,
        overId,
        columns: shipmentStageList,
        getColumn: (s) => s.stage,
      })
    ) {
      return;
    }

    const target = resolveKanbanTarget(
      shipments,
      (s) => s.stage,
      shipmentStageList,
      overId
    );
    if (!target) return;

    const moveKey = `${activeId}:${overId}:${target.column}`;
    if (lastCrossMoveRef.current === moveKey) return;
    lastCrossMoveRef.current = moveKey;

    const result = moveKanbanItem({
      items: shipments,
      activeId,
      overId,
      columns: shipmentStageList,
      getColumn: (s) => s.stage,
      setColumn: (s, stage) => ({ ...s, stage }),
    });
    if (result?.moved) {
      onUpdateShipments(result.nextItems);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const activeId = String(active.id);
    const startStage = dragStartStageRef.current;
    const startShipments = dragStartShipmentsRef.current;
    const droppedOnTrash = Boolean(onMoveToTrash) && checkEventOverTrash(event);

    setKanbanDragState(false, false);
    setActiveShipmentId(null);
    setDragStartStage(null);
    dragStartShipmentsRef.current = null;
    dragStartStageRef.current = null;
    lastCrossMoveRef.current = null;

    if (droppedOnTrash) {
      if (startShipments) {
        onUpdateShipments(startShipments);
      }
      onMoveToTrash?.(activeId);
      return;
    }

    if (!over) return;
    const overId = String(over.id);

    const result = moveKanbanItem({
      items: shipments,
      activeId,
      overId,
      columns: shipmentStageList,
      getColumn: (s) => s.stage,
      setColumn: (s, stage) => ({ ...s, stage }),
    });

    if (result) {
      const movedAcross = startStage !== null && startStage !== result.toCol;
      const stageTitle = movedAcross
        ? SHIPMENT_COLUMNS.find((c) => c.stage === result.toCol)?.title
        : undefined;
      if (result.moved || movedAcross) {
        onUpdateShipments(result.nextItems, stageTitle);
      }
    }
  };

  const handleDragCancel = (_event: DragCancelEvent) => {
    setKanbanDragState(false, false);
    if (dragStartShipmentsRef.current) {
      onUpdateShipments(dragStartShipmentsRef.current);
    }
    setActiveShipmentId(null);
    setDragStartStage(null);
    dragStartShipmentsRef.current = null;
    dragStartStageRef.current = null;
    lastCrossMoveRef.current = null;
  };

  const handleReceiptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qtyNum = Number(recQty) || 0;
    const amtNum = Number(recAmount) || 0;
    if (qtyNum <= 0) return;
    const prod = products.find((p) => p.id === recProductId);
    const ok = await confirm({
      title: 'Провести прихід товару на склад?',
      message:
        'Залишок товару на головному складі буде збільшено, а накладну зафіксовано в журналі надходжень.',
      details: [
        `Товар: ${prod?.name ?? recProductId}`,
        `Кількість: +${formatQtyUk(qtyNum, prod?.unit ?? '')}`,
        `Постачальник: ${recSupplier}`,
        `Сума: ${formatCurrencyUk(amtNum, 2)}`,
      ],
      confirmLabel: 'Провести прихід',
      cancelLabel: 'Скасувати',
      tone: 'primary',
    });
    if (!ok) return;
    onAddReceipt(recProductId, qtyNum, recSupplier, amtNum);
    setShowReceiptModal(false);
  };

  return (
    <div className="relative space-y-5 pb-16">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <h1 className="text-[28px] md:text-[36px] xl:text-[40px] font-bold tracking-[-0.02em] leading-none md:whitespace-nowrap">
            {activeTab === 'shipments' ? (
              <>
                <span className="text-[#12141A] dark:text-white">Відвантаження, </span>
                <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{shipmentsInWork} у роботі</span>
              </>
            ) : (
              <>
                <span className="text-[#12141A] dark:text-white">Склад, </span>
                <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{products.length} позицій</span>
              </>
            )}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="glass-card rounded-full p-1 flex items-center overflow-x-auto no-scrollbar max-w-full">
            {[
              { id: 'stock', label: 'Залишки' },
              { id: 'shipments', label: 'Відвантаження на точки' },
              { id: 'receipts', label: 'Прихід' },
              { id: 'inventory', label: 'Інвентаризація' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  setActiveTab(tab.id as 'stock' | 'shipments' | 'receipts' | 'inventory')
                }
                className={`px-3.5 h-8 rounded-full text-[13px] font-medium inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                    : 'text-[#5D6475] dark:text-[#B5BDCE]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'shipments' ? (
            <button
              type="button"
              onClick={() => onCreateShipment('Точка «Таїрова»')}
              className="h-11 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              Заявка зі складу
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowReceiptModal(true)}
              className="h-11 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              Прихід
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: Залишки */}
      {activeTab === 'stock' && (
        <>
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="glass-card rounded-[24px] p-5 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 text-[13px] text-[#8A91A3] dark:text-[#A8B7CE] min-w-0">
                <span className="w-8 h-8 rounded-[10px] bg-white/80 dark:bg-white/10 inline-flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
                  <Boxes className="w-4 h-4" />
                </span>
                <span className="truncate">Вартість залишків</span>
              </div>
              <div className="text-[clamp(22px,1.8vw,28px)] font-semibold text-[#12141A] dark:text-white tabular-nums whitespace-nowrap truncate">
                {formatCurrencyUk(Math.round(totalStockValue))}
              </div>
            </div>

            <div className="glass-card rounded-[24px] p-5 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 text-[13px] text-[#8A91A3] dark:text-[#A8B7CE] min-w-0">
                <span className="w-8 h-8 rounded-[10px] bg-white/80 dark:bg-white/10 inline-flex items-center justify-center shrink-0 text-[#D93829] dark:text-[#FF8C82]">
                  <AlertTriangle className="w-4 h-4" />
                </span>
                <span className="truncate">Закінчується на точках</span>
              </div>
              <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
                <span className="text-[clamp(22px,1.8vw,28px)] font-semibold text-[#12141A] dark:text-white tabular-nums whitespace-nowrap">
                  {lowStockPositionsCount} позицій
                </span>
                {lowStockPositionsCount > 0 && (
                  <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full bg-[#D93829] text-white text-[11px] font-semibold whitespace-nowrap shrink-0">
                    поповнити
                  </span>
                )}
              </div>
            </div>

            <div className="glass-card rounded-[24px] p-5 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 text-[13px] text-[#8A91A3] dark:text-[#A8B7CE] min-w-0">
                <span className="w-8 h-8 rounded-[10px] bg-white/80 dark:bg-white/10 inline-flex items-center justify-center shrink-0 text-[#12141A] dark:text-white">
                  <Truck className="w-4 h-4" />
                </span>
                <span className="truncate">Відвантажень у роботі</span>
              </div>
              <div className="text-[clamp(22px,1.8vw,28px)] font-semibold text-[#12141A] dark:text-white tabular-nums whitespace-nowrap truncate">
                {shipmentsInWork}
              </div>
            </div>

            <div className="glass-card rounded-[24px] p-5 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center gap-2 text-[13px] text-[#8A91A3] dark:text-[#A8B7CE] min-w-0">
                <span className="w-8 h-8 rounded-[10px] bg-white/80 dark:bg-white/10 inline-flex items-center justify-center shrink-0 text-[#8A91A3] dark:text-[#A8B7CE]">
                  <Clock className="w-4 h-4" />
                </span>
                <span className="truncate">Без руху 30+ днів</span>
              </div>
              <div className="text-[clamp(22px,1.8vw,28px)] font-semibold text-[#12141A] dark:text-white tabular-nums whitespace-nowrap truncate">
                {staleProductsCount} позицій
              </div>
            </div>
          </div>

          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex-1 min-w-[240px] max-w-[320px] glass-card rounded-full h-10 px-4 flex items-center gap-2">
              <Search className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Назва, код, штрихкод…"
                className="w-full bg-transparent text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`h-9 px-3.5 rounded-full text-[12.5px] font-medium cursor-pointer transition-colors ${
                    category === cat
                      ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                      : 'glass-card text-[#5D6475] dark:text-[#C5D2E6] hover:bg-white/90 dark:hover:bg-white/15'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <select
              aria-label="Фільтр складу"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="glass-card rounded-full h-10 px-4 text-[13px] font-medium text-[#12141A] dark:text-white ml-auto focus:outline-none cursor-pointer"
            >
              <option value="Усі склади і точки" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Усі склади і точки</option>
              <option value="Головний склад" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Головний склад</option>
              <option value="Точка «Центр»" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Точка «Центр»</option>
              <option value="Точка «Привоз»" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Точка «Привоз»</option>
            </select>
          </div>

          {/* Table */}
          <div className="glass-card rounded-[24px] p-4 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] border-b border-black/5 dark:border-white/10">
                  <th className="py-3 px-3 font-medium">Товар</th>
                  <th className="py-3 px-3 font-medium">Категорія</th>
                  <th className="py-3 px-3 font-medium">Од.</th>
                  <th className="py-3 px-3 font-medium text-right">Склад</th>
                  <th className="py-3 px-3 font-medium text-right">Точка «Центр»</th>
                  <th className="py-3 px-3 font-medium text-right">Точка «Привоз»</th>
                  <th className="py-3 px-3 font-medium text-right">Мінімум</th>
                  <th className="py-3 px-3 font-medium">Статус</th>
                  <th className="py-3 px-3 font-medium text-right">Ціна</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5 dark:divide-white/10 text-[13.5px] text-[#12141A] dark:text-white">
                {filteredProducts.map((p) => {
                  const status =
                    p.stockTairova === 0 || p.stockWarehouse === 0
                      ? 'Немає'
                      : p.stockCenter < p.minStock || p.stockWarehouse <= p.minStock
                      ? 'Мало'
                      : 'Ок';

                  return (
                    <tr
                      key={p.id}
                      className="h-[56px] hover:bg-white/50 dark:hover:bg-white/5 transition-colors"
                    >
                      <td className="px-3">
                        <div className="font-semibold text-[#12141A] dark:text-white">{p.name}</div>
                        <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                          {p.code1C} · {p.packDescription}
                        </div>
                      </td>
                      <td className="px-3 text-[#5D6475] dark:text-[#B8C5D9]">{p.category}</td>
                      <td className="px-3 font-medium">{p.unit}</td>
                      <td className="px-3 text-right font-semibold tabular-nums">
                        {formatQtyUk(p.stockWarehouse, '').trim()}
                      </td>
                      <td className="px-3 text-right tabular-nums">
                        {formatQtyUk(p.stockCenter, '').trim()}
                      </td>
                      <td className="px-3 text-right tabular-nums">
                        {formatQtyUk(p.stockPrivoz, '').trim()}
                      </td>
                      <td className="px-3 text-right text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                        {formatQtyUk(p.minStock, '').trim()}
                      </td>
                      <td className="px-3">
                        {status === 'Ок' && (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#3F9B5B]/15 text-[#3F9B5B] dark:text-[#6EE091] text-[12px] font-semibold">
                            Ок
                          </span>
                        )}
                        {status === 'Мало' && (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#FFF5D6] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A] text-[12px] font-semibold">
                            Мало
                          </span>
                        )}
                        {status === 'Немає' && (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#FDE8E6] dark:bg-[#3A1B1E] text-[#D93829] dark:text-[#FF8C82] text-[12px] font-semibold">
                            Немає
                          </span>
                        )}
                      </td>
                      <td className="px-3 text-right font-semibold tabular-nums">
                        {formatCurrencyUk(p.price, 2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* TAB 2: Відвантаження на точки (Kanban + 480px Sliding Drawer) */}
      {activeTab === 'shipments' && (
        <DndContext
          sensors={sensors}
          collisionDetection={kanbanCollisionDetection}
          autoScroll={KANBAN_AUTO_SCROLL_CONFIG}
          measuring={KANBAN_MEASURING_CONFIG}
          accessibility={{
            announcements: shipmentAnnouncements,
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
            data-testid="warehouse-kanban-board"
            className={`flex items-stretch gap-4 overflow-x-auto pb-2 thin-scroll transition-all ${kanbanDragCursorClass} ${
              openShipment ? 'blur-[2px] opacity-85 pointer-events-none select-none' : ''
            }`}
          >
            {SHIPMENT_COLUMNS.map((col) => {
              const colItems = shipments.filter((s) => s.stage === col.stage);
              const colItemIds = colItems.map((s) => s.id);
              const isCollapsedEmpty = isKanbanColumnCollapsedEmpty({
                columnId: col.stage,
                visibleCount: colItems.length,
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
                  expandedWidthClass="w-[275px]"
                  collapsedClassName="glass-card min-h-[540px]"
                  data-testid={`warehouse-col-${col.stage}`}
                  className="flex-1 min-w-[275px] shrink-0 glass-card rounded-[24px] p-3.5 min-h-[540px] flex flex-col gap-3 overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-2 px-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: col.dotColor }}
                      />
                      <span className="text-[14px] font-semibold text-[#12141A] dark:text-white truncate">
                        {col.title}
                      </span>
                    </div>
                    <span
                      data-testid={`warehouse-col-count-${col.stage}`}
                      className="w-6 h-6 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[11.5px] font-semibold leading-none inline-flex items-center justify-center shrink-0 tabular-nums"
                    >
                      {colItems.length}
                    </span>
                  </div>

                  <SortableContext items={colItemIds} strategy={verticalListSortingStrategy}>
                    <div className="space-y-3 min-w-0 flex-1">
                      {colItems.map((sh) => {
                        const checkedCount = sh.items.filter((i) => i.checked).length;
                        const totalCount = sh.items.length;
                        const pct =
                          totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0;

                        return (
                          <SortableKanbanCard
                            key={sh.id}
                            id={sh.id}
                            columnId={col.stage}
                            data-testid={`shipment-card-${sh.id}`}
                            ariaLabel={`Заявка ${sh.number} для ${sh.outletShort}, етап ${col.title}`}
                            onActivate={() => setOpenShipmentId(sh.id)}
                            className="group w-full text-left rounded-[16px] bg-white/92 dark:bg-white/10 border border-white dark:border-white/12 p-4 space-y-2.5 hover:shadow-md dark:hover:bg-white/[0.13] transition-shadow cursor-grab active:cursor-grabbing min-w-0 overflow-hidden"
                          >
                            {() => (
                              <>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1 min-w-0">
                                    <KanbanGripBadge />
                                    <span className="text-[14.5px] font-bold text-[#12141A] dark:text-white truncate">
                                      {sh.number} · {sh.outletShort}
                                    </span>
                                  </span>
                                  <div className="inline-flex items-center gap-1.5 shrink-0">
                                    <span className="px-2.5 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] text-[11px] font-semibold whitespace-nowrap shrink-0">
                                      {sh.outletShort}
                                    </span>
                                    {onMoveToTrash && (
                                      <button
                                        type="button"
                                        data-no-dnd="true"
                                        data-testid={`delete-shipment-card-${sh.id}`}
                                        aria-label={`Перемістити заявку ${sh.number} у Кошик`}
                                        title="Видалити у Кошик"
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onMoveToTrash(sh.id);
                                        }}
                                        className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#8A91A3] hover:text-[#D93829] hover:bg-[#FDE8E6] dark:hover:bg-[#D93829]/25 dark:hover:text-[#FF8C82] opacity-70 group-hover:opacity-100 transition-colors cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <div className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE] line-clamp-2">
                                  {sh.summary}
                                </div>

                                <div className="space-y-1">
                                  <div className="h-[6px] rounded-full bg-black/8 dark:bg-white/15 overflow-hidden">
                                    <div
                                      style={{ width: `${pct}%` }}
                                      className={`h-full rounded-full ${
                                        pct === 100 ? 'bg-[#3F9B5B]' : 'bg-[#1FA4DC]'
                                      }`}
                                    />
                                  </div>
                                  <div className="flex items-center justify-between text-[11.5px] text-[#5D6475] dark:text-[#B8C5D9] tabular-nums">
                                    <span>
                                      Зібрано {checkedCount} з {totalCount}
                                    </span>
                                    <span className="font-medium text-[#12141A] dark:text-white">
                                      {sh.totalMetric}
                                    </span>
                                  </div>
                                </div>
                              </>
                            )}
                          </SortableKanbanCard>
                        );
                      })}
                    </div>
                  </SortableContext>
                </DroppableKanbanColumn>
              );
            })}
          </div>

          {createPortal(
            <DragOverlay dropAnimation={KANBAN_DROP_ANIMATION}>
              {activeDragShipment ? (
                <div
                  data-testid="warehouse-drag-overlay"
                  className="w-[251px] rounded-[16px] bg-white dark:bg-[#192841] border border-[#1FA4DC] p-4 space-y-2 shadow-2xl scale-[1.03] rotate-[1deg] cursor-grabbing pointer-events-none"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14.5px] font-bold text-[#12141A] dark:text-white truncate">
                      {activeDragShipment.number} · {activeDragShipment.outletShort}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] text-[11px] font-semibold">
                      {activeDragShipment.outletShort}
                    </span>
                  </div>
                  <div className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE] line-clamp-2">
                    {activeDragShipment.summary}
                  </div>
                </div>
              ) : null}
            </DragOverlay>,
            document.body
          )}
        </DndContext>
      )}

      {/* TAB 3: Прихід */}
      {activeTab === 'receipts' && (
        <div className="glass-card rounded-[24px] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[18px] font-bold text-[#12141A] dark:text-white">
              Надходження від постачальників
            </h2>
            <span className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">Всього {receipts.length} накладних</span>
          </div>

          <div className="divide-y divide-black/5 dark:divide-white/10">
            {receipts.map((r) => (
              <div
                key={r.id}
                className="min-h-[60px] py-3 flex flex-wrap items-center justify-between gap-4 text-[13.5px]"
              >
                <div className="space-y-0.5">
                  <div className="font-bold text-[#12141A] dark:text-white">
                    {r.number} · {r.supplier}
                  </div>
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">{r.itemsSummary}</div>
                </div>
                <div className="flex items-center gap-4 tabular-nums">
                  <span className="text-[#8A91A3] dark:text-[#A8B7CE] text-[12.5px]">{r.date}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#3F9B5B]/15 text-[#3F9B5B] dark:text-[#6EE091] text-[12px] font-semibold">
                    {r.status}
                  </span>
                  <span className="font-bold text-[#12141A] dark:text-white">
                    {formatCurrencyUk(r.amount, 2)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: Інвентаризація */}
      {activeTab === 'inventory' && (
        <div className="glass-card rounded-[24px] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[18px] font-bold text-[#12141A] dark:text-white">
                Інвентаризація головного складу
              </h2>
              <p className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                Звіряйте фактичну наявність по зонах і фіксуйте розбіжності
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] border-b border-black/5 dark:border-white/10">
                  <th className="py-3 px-3 font-medium">Товар</th>
                  <th className="py-3 px-3 font-medium">Зона</th>
                  <th className="py-3 px-3 font-medium text-right">За системою</th>
                  <th className="py-3 px-3 font-medium text-right">Фактично</th>
                  <th className="py-3 px-3 font-medium text-right">Дія</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5 dark:divide-white/10 text-[13.5px] text-[#12141A] dark:text-white">
                {products.slice(0, 7).map((p) => {
                  const val = countedMap[p.id] ?? String(p.stockWarehouse);
                  return (
                    <tr key={p.id} className="h-[56px]">
                      <td className="px-3 font-semibold">{p.name}</td>
                      <td className="px-3 text-[#8A91A3] dark:text-[#A8B7CE]">{p.zone}</td>
                      <td className="px-3 text-right tabular-nums">
                        {formatQtyUk(p.stockWarehouse, p.unit)}
                      </td>
                      <td className="px-3 text-right">
                        <input
                          type="number"
                          step="0.1"
                          value={val}
                          onChange={(e) =>
                            setCountedMap((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          aria-label={`Фактичний залишок ${p.name}`}
                          className="w-24 h-8 px-2.5 rounded-[10px] bg-white/80 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[#12141A] dark:text-white text-right tabular-nums text-[13px] focus:outline-none"
                        />
                      </td>
                      <td className="px-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            const actual = Math.max(0, Number(val) || 0);
                            const delta = Math.round((actual - p.stockWarehouse) * 100) / 100;
                            const ok = await confirm({
                              title: `Зафіксувати інвентаризацію «${p.name}»?`,
                              message:
                                'Системний залишок на головному складі буде перезаписано фактичним значенням із записом у журнал подій.',
                              details: [
                                `За системою: ${formatQtyUk(p.stockWarehouse, p.unit)}`,
                                `Фактично: ${formatQtyUk(actual, p.unit)}`,
                                `Відхилення: ${delta > 0 ? '+' : ''}${formatQtyUk(delta, p.unit)}`,
                              ],
                              confirmLabel: 'Зафіксувати залишок',
                              cancelLabel: 'Скасувати',
                              tone: delta === 0 ? 'primary' : 'warning',
                              irreversible: true,
                            });
                            if (ok) onAdjustInventory(p.id, actual);
                          }}
                          className="h-8 px-3 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12px] font-medium cursor-pointer"
                        >
                          Зафіксувати
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 480px Right Glass Drawer for Picking List */}
      {openShipment &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex justify-end bg-[#12141A]/35 dark:bg-black/55 backdrop-blur-xs"
            onClick={() => setOpenShipmentId(null)}
          >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Заявка ${openShipment.number}`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] h-full glass-card rounded-l-[24px] p-6 flex flex-col justify-between shadow-2xl overflow-y-auto"
          >
            <div className="space-y-5">
              {/* Drawer Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-[22px] font-bold text-[#12141A] dark:text-white leading-tight">
                    Заявка {openShipment.number} · {openShipment.outlet}
                  </h2>
                  <div className="flex items-center gap-2.5 mt-2">
                    <span className="px-3 py-0.5 rounded-full bg-[#FFE9A8] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A] text-[12px] font-semibold">
                      {openShipment.stage === 'shipped'
                        ? 'Відвантажено'
                        : openShipment.stage === 'accepted'
                        ? 'Прийнято'
                        : 'Комплектується'}
                    </span>
                    <span className="text-[12.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9] tabular-nums">
                      Зібрано {openShipment.items.filter((i) => i.checked).length} з{' '}
                      {openShipment.items.length}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setOpenShipmentId(null)}
                  aria-label="Закрити панель збору"
                  className="w-9 h-9 rounded-full bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 flex items-center justify-center text-[#12141A] dark:text-white cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Checklist Rows (64px height, 24px round checkboxes) */}
              <div className="divide-y divide-black/6 dark:divide-white/10">
                {openShipment.items.map((item) => (
                  <div
                    key={item.id}
                    className="min-h-[68px] py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={item.checked}
                        aria-label={`Позначити ${item.productName}`}
                        onClick={() => onTogglePickingItem(openShipment.id, item.id)}
                        className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          item.checked
                            ? 'bg-[#12141A] dark:bg-white border-[#12141A] dark:border-white text-white dark:text-[#12141A]'
                            : 'bg-white/90 dark:bg-white/10 border-[#8A91A3]/50 hover:border-[#12141A] dark:hover:border-white'
                        }`}
                      >
                        {item.checked && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                      </button>

                      <div className="min-w-0">
                        <div
                          className={`text-[14px] font-semibold truncate ${
                            item.checked
                              ? 'line-through text-[#8A91A3] dark:text-[#A8B7CE]'
                              : 'text-[#12141A] dark:text-white'
                          }`}
                        >
                          {item.productName}
                        </div>
                        <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">
                          {item.location} · {item.packingInstruction}
                        </div>
                        {item.lowStockWarning && (
                          <div className="text-[11.5px] font-semibold text-[#D93829] dark:text-[#FF8C82] mt-0.5">
                            {item.lowStockWarning}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-[14px] font-bold text-[#12141A] dark:text-white tabular-nums shrink-0">
                      {formatQtyUk(item.qty, item.unit)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="pt-4 border-t border-black/8 dark:border-white/10 space-y-2.5">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-11 px-4 rounded-full bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] font-medium text-[#12141A] dark:text-white hover:bg-white dark:hover:bg-white/15 inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  Друкувати лист
                </button>

                <button
                  type="button"
                  disabled={
                    !canCompleteShipment(openShipment) || openShipment.stage === 'shipped'
                  }
                  onClick={async () => {
                    const ok = await confirm({
                      title: `Підтвердити відвантаження заявки ${openShipment.number}?`,
                      message:
                        'Товари буде остаточно списано з головного складу та зараховано на залишок вибраної точки продажу.',
                      details: [
                        `Напрямок: Головний склад → ${openShipment.outlet}`,
                        `Позицій: ${openShipment.items.length} (${openShipment.totalMetric})`,
                      ],
                      confirmLabel: 'Відвантажити зі складу',
                      cancelLabel: 'Скасувати',
                      tone: 'warning',
                      irreversible: true,
                    });
                    if (!ok) return;
                    onCompleteShipment(openShipment.id);
                    setOpenShipmentId(null);
                  }}
                  className="flex-1 h-11 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13.5px] font-medium inline-flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                >
                  {openShipment.stage === 'shipped' ? 'Вже відвантажено' : 'Відвантажити'}
                </button>
              </div>
              <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] text-center">
                Після відвантаження склад зменшиться
              </div>
            </div>
          </aside>
        </div>,
          document.body
        )}

      {/* + Прихід Modal */}
      {showReceiptModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#12141A]/40 dark:bg-black/60 backdrop-blur-sm"
            onClick={() => setShowReceiptModal(false)}
          >
          <form
            onSubmit={handleReceiptSubmit}
            onClick={(e) => e.stopPropagation()}
            className="glass-card w-full max-w-[440px] rounded-[24px] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">Новий прихід на склад</h2>
              <button
                type="button"
                onClick={() => setShowReceiptModal(false)}
                aria-label="Закрити"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="rec-prod">
                Товар
              </label>
              <select
                id="rec-prod"
                value={recProductId}
                onChange={(e) => setRecProductId(e.target.value)}
                className="w-full h-10 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id} className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                    {p.name} ({p.unit})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="rec-qty">
                  Кількість
                </label>
                <input
                  id="rec-qty"
                  type="number"
                  value={recQty}
                  onChange={(e) => setRecQty(e.target.value)}
                  className="w-full h-10 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white tabular-nums focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="rec-amt">
                  Сума (грн)
                </label>
                <input
                  id="rec-amt"
                  type="number"
                  value={recAmount}
                  onChange={(e) => setRecAmount(e.target.value)}
                  className="w-full h-10 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white tabular-nums focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="rec-sup">
                Постачальник
              </label>
              <input
                id="rec-sup"
                type="text"
                value={recSupplier}
                onChange={(e) => setRecSupplier(e.target.value)}
                className="w-full h-10 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowReceiptModal(false)}
                className="h-10 px-4 rounded-full bg-white/75 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="submit"
                className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-medium cursor-pointer"
              >
                Провести прихід
              </button>
            </div>
          </form>
        </div>,
          document.body
        )}
    </div>
  );
};
