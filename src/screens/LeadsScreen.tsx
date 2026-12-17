import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
  type DragCancelEvent,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import {
  Search,
  LayoutGrid,
  Table2,
  Plus,
  Phone,
  CheckSquare,
  MessageSquare,
  Globe,
  Instagram,
  Send,
  X,
} from 'lucide-react';
import type { Lead, LeadStage } from '../types/crm';
import { formatCurrencyUk } from '../utils/formatters';
import { formatTodayShortUk, getTodayIso } from '../utils/dateUtils';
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

interface LeadsScreenProps {
  leads: Lead[];
  onAddLead: (lead: Lead) => void;
  onUpdateLeads: (nextLeads: Lead[], movedStageLabel?: string) => void;
  onConvertLeadToOrder: (lead: Lead) => void;
  onOpenMobileMenu: () => void;
}

const LEAD_COLUMNS: {
  stage: LeadStage;
  title: string;
  dotColor: string;
  cardStyle: 'new' | 'normal' | 'orange_outline' | 'accent_outline' | 'dashed';
}[] = [
  { stage: 'new', title: 'Новий', dotColor: '#1FA4DC', cardStyle: 'new' },
  { stage: 'in_progress', title: 'В роботі', dotColor: '#004B9B', cardStyle: 'normal' },
  {
    stage: 'quote_sent',
    title: 'Розрахунок надіслано',
    dotColor: '#D93829',
    cardStyle: 'orange_outline',
  },
  {
    stage: 'thinking',
    title: 'Клієнт думає',
    dotColor: '#E5A924',
    cardStyle: 'accent_outline',
  },
  { stage: 'postponed', title: 'Відклав', dotColor: '#8A91A3', cardStyle: 'dashed' },
];

export const LeadsScreen: React.FC<LeadsScreenProps> = ({
  leads,
  onAddLead,
  onUpdateLeads,
  onConvertLeadToOrder,
  onOpenMobileMenu,
}) => {
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<string>('Усі канали');
  const [showClosed, setShowClosed] = useState(false);
  const [newLeadModalStage, setNewLeadModalStage] = useState<LeadStage | null>(null);
  const { dragProps: kanbanDragProps, dragCursorClass: kanbanDragCursorClass } =
    useKanbanDragScroll<HTMLDivElement>();

  const sensors = useKanbanSensors();
  const [activeLeadId, setActiveLeadId] = useState<string | null>(null);
  const [dragStartStage, setDragStartStage] = useState<LeadStage | null>(null);
  const dragStartLeadsRef = useRef<Lead[] | null>(null);
  const dragStartStageRef = useRef<LeadStage | null>(null);
  const lastCrossMoveRef = useRef<string | null>(null);

  const [formClient, setFormClient] = useState('');
  const [formPhone, setFormPhone] = useState('+380 67 ');
  const [formNeed, setFormNeed] = useState('');
  const [formChannel, setFormChannel] = useState<Lead['channel']>('Telegram');

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (!showClosed && (l.stage === 'won' || l.stage === 'lost')) return false;
      if (channelFilter !== 'Усі канали' && l.channel !== channelFilter) return false;
      if (!q) return true;
      return (
        l.clientName.toLowerCase().includes(q) ||
        l.need.toLowerCase().includes(q) ||
        l.phone.toLowerCase().includes(q)
      );
    });
  }, [leads, search, channelFilter, showClosed]);

  const activeCount = leads.filter((l) => l.stage !== 'won' && l.stage !== 'lost').length;

  const leadStageList = useMemo(
    () => LEAD_COLUMNS.map((c) => c.stage),
    []
  );

  const activeDragLead = activeLeadId
    ? leads.find((l) => l.id === activeLeadId) ?? null
    : null;

  const leadAnnouncements = useMemo(
    () =>
      createKanbanAnnouncements({
        getItemLabel: (id) => {
          const ld = leads.find((l) => l.id === id);
          return ld ? `${ld.clientName} (${ld.channel})` : id;
        },
        getColumnLabel: (colId) =>
          LEAD_COLUMNS.find((c) => c.stage === colId)?.title ?? colId,
        resolveColumnForId: (id) => {
          const target = resolveKanbanTarget(
            leads,
            (l) => l.stage,
            leadStageList,
            id
          );
          return target?.column ?? null;
        },
      }),
    [leads, leadStageList]
  );

  const handleDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id);
    const current = leads.find((l) => l.id === id);
    const startStage = current?.stage ?? null;
    setActiveLeadId(id);
    setDragStartStage(startStage);
    dragStartLeadsRef.current = leads;
    dragStartStageRef.current = startStage;
    lastCrossMoveRef.current = null;
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    if (
      !shouldDragOverCrossColumnMove({
        items: leads,
        activeId,
        overId,
        columns: leadStageList,
        getColumn: (l) => l.stage,
      })
    ) {
      return;
    }

    const target = resolveKanbanTarget(leads, (l) => l.stage, leadStageList, overId);
    if (!target) return;

    const moveKey = `${activeId}:${overId}:${target.column}`;
    if (lastCrossMoveRef.current === moveKey) return;
    lastCrossMoveRef.current = moveKey;

    const result = moveKanbanItem({
      items: leads,
      activeId,
      overId,
      columns: leadStageList,
      getColumn: (l) => l.stage,
      setColumn: (l, stage) => ({ ...l, stage }),
    });
    if (result?.moved) {
      onUpdateLeads(result.nextItems);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const activeId = String(active.id);
    const startStage = dragStartStageRef.current;

    setActiveLeadId(null);
    setDragStartStage(null);
    dragStartLeadsRef.current = null;
    dragStartStageRef.current = null;
    lastCrossMoveRef.current = null;

    if (!over) return;
    const overId = String(over.id);

    const result = moveKanbanItem({
      items: leads,
      activeId,
      overId,
      columns: leadStageList,
      getColumn: (l) => l.stage,
      setColumn: (l, stage) => ({ ...l, stage }),
    });

    if (result) {
      const movedAcross = startStage !== null && startStage !== result.toCol;
      const stageTitle = movedAcross
        ? LEAD_COLUMNS.find((c) => c.stage === result.toCol)?.title
        : undefined;
      if (result.moved || movedAcross) {
        onUpdateLeads(result.nextItems, stageTitle);
      }
    }
  };

  const handleDragCancel = (_event: DragCancelEvent) => {
    if (dragStartLeadsRef.current) {
      onUpdateLeads(dragStartLeadsRef.current);
    }
    setActiveLeadId(null);
    setDragStartStage(null);
    dragStartLeadsRef.current = null;
    dragStartStageRef.current = null;
    lastCrossMoveRef.current = null;
  };

  const renderChannelIcon = (ch: Lead['channel']) => {
    if (ch === 'WhatsApp') return <MessageSquare className="w-3.5 h-3.5 text-[#3F9B5B]" />;
    if (ch === 'Instagram') return <Instagram className="w-3.5 h-3.5 text-[#E85C90]" />;
    if (ch === 'Telegram') return <Send className="w-3.5 h-3.5 text-[#4A8FE7]" />;
    if (ch === 'Viber') return <Phone className="w-3.5 h-3.5 text-[#7C5CE6]" />;
    return <Globe className="w-3.5 h-3.5 text-[#5D6475] dark:text-[#B8C5D9]" />;
  };

  const handleCreateLead = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formClient.trim() || !formNeed.trim()) return;
    onAddLead({
      id: `ld-${Date.now()}`,
      channel: formChannel,
      date: formatTodayShortUk(),
      isoDate: getTodayIso(),
      clientName: formClient.trim(),
      phone: formPhone.trim(),
      need: formNeed.trim(),
      stage: newLeadModalStage ?? 'new',
      tasksCount: 1,
      estimatedAmount: 950,
    });
    setFormClient('');
    setFormNeed('');
    setNewLeadModalStage(null);
  };

  return (
    <div className="space-y-4 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-3">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none">
            <span className="text-[#12141A] dark:text-white">Ліди, </span>
            <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{activeCount} активних</span>
          </h1>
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

          <button
            type="button"
            onClick={() => setNewLeadModalStage('new')}
            className="h-11 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Лід
          </button>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[260px] max-w-[380px] glass-card rounded-full h-10 px-4 flex items-center gap-2">
          <Search className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Назва, потреба, клієнт, телефон…"
            className="w-full bg-transparent text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
          />
        </div>

        <select
          aria-label="Фільтр каналу"
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value)}
          className="glass-card rounded-full h-10 px-4 text-[13px] font-medium text-[#12141A] dark:text-white focus:outline-none cursor-pointer"
        >
          <option value="Усі канали" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Усі канали</option>
          <option value="Telegram" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Telegram</option>
          <option value="Instagram" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Instagram</option>
          <option value="Viber" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Viber</option>
          <option value="WhatsApp" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">WhatsApp</option>
          <option value="Сайт (форма)" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Сайт (форма)</option>
        </select>

        <label className="inline-flex items-center gap-2 text-[13px] text-[#4B5263] dark:text-[#C5D2E6] cursor-pointer">
          <button
            type="button"
            role="switch"
            aria-checked={showClosed}
            onClick={() => setShowClosed((v) => !v)}
            className={`w-[44px] h-[26px] rounded-full p-0.5 flex items-center transition-colors shrink-0 cursor-pointer ${
              showClosed ? 'bg-[#12141A] dark:bg-white' : 'bg-[#8A91A3]/40'
            }`}
          >
            <span
              className={`block w-[22px] h-[22px] rounded-full transition-transform ${
                showClosed ? 'translate-x-[18px] bg-white dark:bg-[#12141A]' : 'translate-x-0 bg-white'
              }`}
            />
          </button>
          Показати успішні й відмови
        </label>

        <div className="flex items-center gap-2 ml-auto">
          <span className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE]">Порядок</span>
          <span className="glass-card rounded-full h-9 px-3.5 inline-flex items-center justify-center text-[12.5px] font-medium text-[#12141A] dark:text-white">
            За активністю
          </span>
        </div>
      </div>

      {viewMode === 'kanban' ? (
        <DndContext
          sensors={sensors}
          collisionDetection={kanbanCollisionDetection}
          autoScroll={KANBAN_AUTO_SCROLL_CONFIG}
          measuring={KANBAN_MEASURING_CONFIG}
          accessibility={{
            announcements: leadAnnouncements,
            screenReaderInstructions: KANBAN_SCREEN_READER_INSTRUCTIONS,
          }}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <div
            {...kanbanDragProps}
            data-testid="leads-kanban-board"
            className={`flex items-stretch gap-3.5 overflow-x-auto pb-4 thin-scroll min-h-[580px] ${kanbanDragCursorClass}`}
          >
            {LEAD_COLUMNS.map((col) => {
              const colLeads = filteredLeads.filter((l) => l.stage === col.stage);
              const colItemIds = colLeads.map((l) => l.id);
              const isCollapsedEmpty = isKanbanColumnCollapsedEmpty({
                columnId: col.stage,
                visibleCount: colLeads.length,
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
                  data-testid={`leads-col-${col.stage}`}
                  className="glass-card rounded-[24px] w-[275px] shrink-0 p-3 flex flex-col gap-2.5 overflow-hidden"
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
                      data-testid={`leads-col-count-${col.stage}`}
                      className="w-6 h-6 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[11.5px] font-semibold leading-none inline-flex items-center justify-center shrink-0 tabular-nums"
                    >
                      {colLeads.length}
                    </span>
                  </div>

                  <SortableContext items={colItemIds} strategy={verticalListSortingStrategy}>
                    <div className="space-y-2.5 flex-1 min-w-0">
                      {colLeads.map((lead) => {
                        const cardClass =
                          col.cardStyle === 'new'
                            ? 'bg-[#DFF2FC]/85 dark:bg-[#1FA4DC]/20 border-[#1FA4DC]/35'
                            : col.cardStyle === 'orange_outline'
                            ? 'bg-white/90 dark:bg-white/10 border-[#D93829]/55'
                            : col.cardStyle === 'accent_outline'
                            ? 'bg-[#FFF5D6]/65 dark:bg-[#E5A924]/15 border-[#E5A924]/55'
                            : col.cardStyle === 'dashed'
                            ? 'bg-white/75 dark:bg-white/5 border-dashed border-[#8A91A3]/45'
                            : 'bg-white/92 dark:bg-white/10 border-white dark:border-white/12';

                        return (
                          <SortableKanbanCard
                            key={lead.id}
                            id={lead.id}
                            columnId={col.stage}
                            data-testid={`lead-card-${lead.id}`}
                            ariaLabel={`Лід ${lead.clientName}, канал ${lead.channel}, етап ${col.title}`}
                            className={`group rounded-[16px] p-3.5 border transition-shadow hover:shadow-md cursor-grab active:cursor-grabbing min-w-0 overflow-hidden ${cardClass}`}
                          >
                            {() => (
                              <>
                                <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#5D6475] dark:text-[#C5D2E6]">
                                  <span className="inline-flex items-center gap-1 font-medium min-w-0 truncate">
                                    <KanbanGripBadge />
                                    {renderChannelIcon(lead.channel)}
                                    <span className="truncate">{lead.channel}</span>
                                  </span>
                                  <span className="tabular-nums text-[#8A91A3] dark:text-[#A8B7CE]">
                                    {lead.date}
                                  </span>
                                </div>

                                <div className="text-[13.5px] font-bold text-[#12141A] dark:text-white mt-1.5">
                                  {lead.clientName}
                                </div>

                                <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] mt-1 line-clamp-2">
                                  {lead.need}
                                </div>

                                <div className="mt-3 flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5">
                                    {lead.callbackDate && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFE9A8] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A] text-[11px] font-semibold tabular-nums">
                                        <Phone className="w-3 h-3" />
                                        {lead.callbackDate}
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      data-no-dnd="true"
                                      onClick={() => onConvertLeadToOrder(lead)}
                                      className="text-[11px] font-medium text-[#004B9B] dark:text-[#7CD4F8] hover:underline cursor-pointer"
                                    >
                                      → в замовлення
                                    </button>
                                  </div>

                                  <div className="flex items-center gap-2 text-[11.5px] tabular-nums">
                                    {lead.overdueTasksCount && (
                                      <span className="inline-flex items-center gap-0.5 text-[#D93829] dark:text-[#FF8C82] font-semibold">
                                        <CheckSquare className="w-3.5 h-3.5" />
                                        {lead.overdueTasksCount}
                                      </span>
                                    )}
                                    <span className="inline-flex items-center gap-0.5 text-[#8A91A3] dark:text-[#A8B7CE]">
                                      <CheckSquare className="w-3.5 h-3.5" />
                                      {lead.tasksCount}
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

                  <button
                    type="button"
                    data-no-dnd="true"
                    onClick={() => setNewLeadModalStage(col.stage)}
                    className="w-full h-9 rounded-[12px] border border-dashed border-[#8A91A3]/45 text-[12.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9] hover:bg-white/60 dark:hover:bg-white/10 transition-colors cursor-pointer inline-flex items-center justify-center"
                  >
                    + додати
                  </button>
                </DroppableKanbanColumn>
              );
            })}
          </div>

          {createPortal(
            <DragOverlay dropAnimation={KANBAN_DROP_ANIMATION}>
              {activeDragLead ? (
                <div
                  data-testid="leads-drag-overlay"
                  className="w-[251px] rounded-[16px] p-3.5 bg-white dark:bg-[#192841] border border-[#1FA4DC] shadow-2xl scale-[1.03] rotate-[1deg] cursor-grabbing pointer-events-none"
                >
                  <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#5D6475] dark:text-[#C5D2E6]">
                    <span className="inline-flex items-center gap-1.5 font-medium truncate">
                      {renderChannelIcon(activeDragLead.channel)}
                      <span>{activeDragLead.channel}</span>
                    </span>
                    <span className="tabular-nums">{activeDragLead.date}</span>
                  </div>
                  <div className="text-[13.5px] font-bold text-[#12141A] dark:text-white mt-1.5 truncate">
                    {activeDragLead.clientName}
                  </div>
                  <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] mt-1 line-clamp-2">
                    {activeDragLead.need}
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
                <th className="py-3 px-3 font-medium">Клієнт</th>
                <th className="py-3 px-3 font-medium">Канал</th>
                <th className="py-3 px-3 font-medium">Потреба</th>
                <th className="py-3 px-3 font-medium">Оцінка</th>
                <th className="py-3 px-3 font-medium">Дія</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5 dark:divide-white/10 text-[13.5px] text-[#12141A] dark:text-white">
              {filteredLeads.map((l) => (
                <tr key={l.id} className="h-[56px]">
                  <td className="px-3 font-semibold">{l.clientName}</td>
                  <td className="px-3">{l.channel}</td>
                  <td className="px-3 text-[#5D6475] dark:text-[#B8C5D9]">{l.need}</td>
                  <td className="px-3 font-semibold tabular-nums">
                    {formatCurrencyUk(l.estimatedAmount)}
                  </td>
                  <td className="px-3">
                    <button
                      type="button"
                      onClick={() => onConvertLeadToOrder(l)}
                      className="px-3 h-8 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12px] font-medium cursor-pointer"
                    >
                      Створити замовлення
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Lead Modal */}
      {newLeadModalStage &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#12141A]/40 dark:bg-black/60 backdrop-blur-sm"
            onClick={() => setNewLeadModalStage(null)}
          >
          <form
            onSubmit={handleCreateLead}
            onClick={(e) => e.stopPropagation()}
            className="glass-card w-full max-w-[440px] rounded-[24px] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">Новий лід</h2>
              <button
                type="button"
                onClick={() => setNewLeadModalStage(null)}
                aria-label="Закрити"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[12.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="lead-client">
                Покупець
              </label>
              <input
                id="lead-client"
                type="text"
                required
                value={formClient}
                onChange={(e) => setFormClient(e.target.value)}
                placeholder="Наприклад: Андрій Коваленко"
                className="w-full h-10 px-3.5 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[14px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[12.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="lead-channel">
                  Канал
                </label>
                <select
                  id="lead-channel"
                  value={formChannel}
                  onChange={(e) => setFormChannel(e.target.value as Lead['channel'])}
                  className="w-full h-10 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none"
                >
                  <option value="Telegram" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Telegram</option>
                  <option value="Instagram" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Instagram</option>
                  <option value="Viber" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Viber</option>
                  <option value="WhatsApp" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">WhatsApp</option>
                  <option value="Сайт (форма)" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Сайт (форма)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[12.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="lead-phone">
                  Телефон
                </label>
                <input
                  id="lead-phone"
                  type="text"
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  className="w-full h-10 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[12.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="lead-need">
                Потреба
              </label>
              <textarea
                id="lead-need"
                required
                rows={3}
                value={formNeed}
                onChange={(e) => setFormNeed(e.target.value)}
                placeholder="Що саме цікавить: розливне, пляшкове, снеки, самовивіз…"
                className="w-full p-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewLeadModalStage(null)}
                className="h-10 px-4 rounded-full bg-white/70 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="submit"
                className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-medium cursor-pointer"
              >
                Додати лід
              </button>
            </div>
          </form>
        </div>,
          document.body
        )}
    </div>
  );
};
