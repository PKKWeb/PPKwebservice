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
  Plus,
  Search,
  List as ListIcon,
  LayoutGrid,
  Check,
  ChevronDown,
  ChevronUp,
  SignalHigh,
  MapPin,
  Lock,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { CrmTask, UserProfile, WorkLocation } from '../types/crm';
import {
  canAssignTaskToLocation,
  filterTasksForUserLocation,
  WORK_LOCATIONS,
} from '../utils/businessLogic';
import {
  addDaysIso,
  formatShortUkFromIso,
  getCurrentWeekDays,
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
  applyTaskKanbanColumn,
  createKanbanAnnouncements,
  getTaskKanbanColumn,
  isKanbanColumnCollapsedEmpty,
  KANBAN_SCREEN_READER_INSTRUCTIONS,
  moveKanbanItem,
  resolveKanbanTarget,
  shouldDragOverCrossColumnMove,
  type TaskKanbanColumn,
} from '../utils/kanbanDnd';
import { checkEventOverTrash, setKanbanDragState } from '../utils/trashDropZone';

interface TasksScreenProps {
  tasks: CrmTask[];
  currentUser: UserProfile;
  employees: UserProfile[];
  onToggleTask: (taskId: string) => void;
  onUpdateTasks: (nextTasks: CrmTask[], movedColLabel?: string) => void;
  onAddTask: (task: CrmTask) => void;
  onMoveToTrash?: (taskId: string) => void;
  onOpenMobileMenu: () => void;
}

const TASK_KANBAN_COLUMNS: { id: TaskKanbanColumn; label: string; dotColor: string }[] = [
  { id: 'overdue', label: 'Прострочені', dotColor: '#D93829' },
  { id: 'today', label: 'Сьогодні', dotColor: '#1FA4DC' },
  { id: 'upcoming', label: 'Наступні', dotColor: '#3F9B5B' },
];

type TaskTab = 'all' | 'manual' | 'critical' | 'overdue' | 'today' | 'done';

const LOCATION_SHORT_LABELS: Record<string, string> = {
  'Усі локації': 'Усі локації',
  'Точка «Центр»': 'Центр',
  'Точка «Таїрова»': 'Таїрова',
  'Точка «Привоз»': 'Привоз',
  'Головний склад': 'Склад',
  'Офіс · Усі точки': 'Офіс',
};

export const TasksScreen: React.FC<TasksScreenProps> = ({
  tasks,
  currentUser,
  employees,
  onToggleTask,
  onUpdateTasks,
  onAddTask,
  onMoveToTrash,
  onOpenMobileMenu,
}) => {
  const isCashier = currentUser.classId === 'cashier';
  const lockedLocation: WorkLocation | undefined = isCashier
    ? currentUser.assignedOutlet ?? 'Точка «Центр»'
    : undefined;

  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');
  const [activeTab, setActiveTab] = useState<TaskTab>('all');
  const [locationFilter, setLocationFilter] = useState<string>('Усі локації');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');
  const [search, setSearch] = useState('');
  const [groupExpanded, setGroupExpanded] = useState(true);
  const [showNewModal, setShowNewModal] = useState(false);
  const { dragProps: kanbanDragProps, dragCursorClass: kanbanDragCursorClass } =
    useKanbanDragScroll<HTMLDivElement>();

  const sensors = useKanbanSensors();
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [dragStartCol, setDragStartCol] = useState<TaskKanbanColumn | null>(null);
  const dragStartTasksRef = useRef<CrmTask[] | null>(null);
  const dragStartColRef = useRef<TaskKanbanColumn | null>(null);
  const lastCrossMoveRef = useRef<string | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newClient, setNewClient] = useState(
    lockedLocation ? lockedLocation : 'Артем Коваль'
  );
  const [newLocation, setNewLocation] = useState<WorkLocation>(
    lockedLocation ??
      (currentUser.classId === 'warehouse_keeper'
        ? 'Головний склад'
        : 'Точка «Центр»')
  );
  const [newAssigneeId, setNewAssigneeId] = useState<string>(currentUser.employeeId);
  const [newPriority, setNewPriority] = useState<'high' | 'medium' | 'low'>('high');
  const [newDueDateIso, setNewDueDateIso] = useState<string>(() => getTodayIso());
  const [newDueTime, setNewDueTime] = useState<string>('17:00');

  const effectiveLocationFilter = isCashier ? 'Усі локації' : locationFilter;

  const locationScopedTasks = useMemo(
    () => filterTasksForUserLocation(tasks, currentUser, effectiveLocationFilter),
    [tasks, currentUser, effectiveLocationFilter]
  );

  const openScopedTasks = useMemo(
    () => locationScopedTasks.filter((t) => !t.completed),
    [locationScopedTasks]
  );

  const openCount = openScopedTasks.length;
  const manualCount = openScopedTasks.filter((t) => t.isManual).length;
  const criticalCount = openScopedTasks.filter((t) => t.priority === 'high').length;
  const overdueCount = openScopedTasks.filter((t) => t.isOverdue).length;
  const todayCount = openScopedTasks.filter((t) => t.isToday).length;
  const doneCount = locationScopedTasks.filter((t) => t.completed).length;

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return locationScopedTasks.filter((t) => {
      if (activeTab === 'done') {
        if (!t.completed) return false;
      } else {
        if (t.completed) return false;
        if (activeTab === 'manual' && !t.isManual) return false;
        if (activeTab === 'critical' && t.priority !== 'high') return false;
        if (activeTab === 'overdue' && !t.isOverdue) return false;
        if (activeTab === 'today' && !t.isToday) return false;
      }
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.clientName.toLowerCase().includes(q) ||
        t.location.toLowerCase().includes(q) ||
        (t.assigneeName ?? '').toLowerCase().includes(q) ||
        (t.quote ?? '').toLowerCase().includes(q)
      );
    });
  }, [locationScopedTasks, activeTab, priorityFilter, search]);

  const ungrouped = filteredTasks.filter((t) => !t.groupClient);
  const groupedItems = filteredTasks.filter((t) => t.groupClient === 'Артем Коваль');

  const tabs: { id: TaskTab; label: string; count: number; redBadge?: boolean }[] = [
    { id: 'all', label: 'Усі', count: openCount },
    { id: 'manual', label: 'Самостійні / вручну', count: manualCount },
    { id: 'critical', label: 'Критичні', count: criticalCount },
    { id: 'overdue', label: 'Прострочені', count: overdueCount, redBadge: overdueCount > 0 },
    { id: 'today', label: 'Сьогодні', count: todayCount },
    { id: 'done', label: 'Виконані', count: doneCount },
  ];

  const handleOpenCreateModal = () => {
    const defaultLoc: WorkLocation =
      lockedLocation ??
      (locationFilter !== 'Усі локації'
        ? (locationFilter as WorkLocation)
        : currentUser.classId === 'warehouse_keeper'
        ? 'Головний склад'
        : 'Точка «Центр»');
    setNewLocation(defaultLoc);
    const matchingEmp = isCashier
      ? currentUser
      : employees.find((e) => e.assignedOutlet === defaultLoc) ??
        (defaultLoc === 'Головний склад'
          ? employees.find((e) => e.classId === 'warehouse_keeper')
          : currentUser) ??
        currentUser;
    setNewAssigneeId(matchingEmp.employeeId);
    setNewClient(
      defaultLoc.startsWith('Точка')
        ? defaultLoc
        : defaultLoc === 'Головний склад'
        ? 'Головний склад'
        : 'Артем Коваль'
    );
    setShowNewModal(true);
  };

  const handleLocationChangeInModal = (loc: WorkLocation) => {
    if (!canAssignTaskToLocation(currentUser, loc)) return;
    setNewLocation(loc);
    const matched =
      employees.find((e) => e.assignedOutlet === loc) ??
      (loc === 'Головний склад'
        ? employees.find((e) => e.classId === 'warehouse_keeper')
        : loc === 'Офіс · Усі точки'
        ? employees.find((e) => e.classId === 'accountant')
        : currentUser);
    if (matched) {
      setNewAssigneeId(matched.employeeId);
    }
    if (loc.startsWith('Точка') || loc === 'Головний склад') {
      setNewClient(loc);
    }
  };

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const targetLocation: WorkLocation = lockedLocation ?? newLocation;
    if (!canAssignTaskToLocation(currentUser, targetLocation)) return;

    const assignee =
      employees.find((emp) => emp.employeeId === newAssigneeId) ?? currentUser;
    const isSelfAssigned =
      isCashier || assignee.employeeId === currentUser.employeeId;

    const todayIso = getTodayIso();
    const tomorrowIso = addDaysIso(todayIso, 1);
    const dueDateIso = newDueDateIso || todayIso;
    const dueTime = newDueTime || '17:00';
    const duePrefix =
      dueDateIso === todayIso
        ? 'сьогодні'
        : dueDateIso === tomorrowIso
        ? 'завтра'
        : formatShortUkFromIso(dueDateIso);

    onAddTask({
      id: `tsk-${Date.now()}`,
      title: newTitle.trim(),
      clientName: newClient.trim() || targetLocation,
      tag: targetLocation.startsWith('Точка')
        ? 'Каса'
        : targetLocation === 'Головний склад'
        ? 'Склад'
        : 'Чат',
      dueLabel: `${duePrefix}, ${dueTime}`,
      dueDateIso,
      dueTime,
      isOverdue: dueDateIso < todayIso,
      isToday: dueDateIso === todayIso,
      isManual: true,
      priority: newPriority,
      completed: false,
      location: targetLocation,
      assignedBy: currentUser.displayName,
      assignedByRole: isSelfAssigned ? 'Самостійно' : 'Керівник',
      assigneeEmployeeId: assignee.employeeId,
      assigneeName: assignee.displayName,
    });
    setNewTitle('');
    setNewDueDateIso(getTodayIso());
    setNewDueTime('17:00');
    setShowNewModal(false);
  };

  const todayIso = getTodayIso();
  const weekBars = getCurrentWeekDays().map((wd) => ({
    day: wd.label.toLowerCase(),
    val: locationScopedTasks.filter(
      (t) => t.dueDateIso === wd.iso || (!t.dueDateIso && t.isToday && wd.iso === todayIso)
    ).length,
  }));
  const maxBar = Math.max(...weekBars.map((b) => b.val), 1);

  const upcomingTasks = openScopedTasks.slice(0, 3);

  const taskColList = useMemo(
    () => TASK_KANBAN_COLUMNS.map((c) => c.id),
    []
  );

  const activeDragTask = activeTaskId
    ? tasks.find((t) => t.id === activeTaskId) ?? null
    : null;

  const taskAnnouncements = useMemo(
    () =>
      createKanbanAnnouncements({
        getItemLabel: (id) => {
          const tsk = tasks.find((t) => t.id === id);
          return tsk ? tsk.title : id;
        },
        getColumnLabel: (colId) =>
          TASK_KANBAN_COLUMNS.find((c) => c.id === colId)?.label ?? colId,
        resolveColumnForId: (id) => {
          const target = resolveKanbanTarget(
            tasks,
            (t) => getTaskKanbanColumn(t),
            taskColList,
            id
          );
          return target?.column ?? null;
        },
      }),
    [tasks, taskColList]
  );

  const handleDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id);
    const current = tasks.find((t) => t.id === id);
    const startCol = current ? getTaskKanbanColumn(current) : null;
    setActiveTaskId(id);
    setDragStartCol(startCol);
    dragStartTasksRef.current = tasks;
    dragStartColRef.current = startCol;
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
        items: tasks,
        activeId,
        overId,
        columns: taskColList,
        getColumn: (t) => getTaskKanbanColumn(t),
      })
    ) {
      return;
    }

    const target = resolveKanbanTarget(
      tasks,
      (t) => getTaskKanbanColumn(t),
      taskColList,
      overId
    );
    if (!target) return;

    const moveKey = `${activeId}:${overId}:${target.column}`;
    if (lastCrossMoveRef.current === moveKey) return;
    lastCrossMoveRef.current = moveKey;

    const result = moveKanbanItem({
      items: tasks,
      activeId,
      overId,
      columns: taskColList,
      getColumn: (t) => getTaskKanbanColumn(t),
      setColumn: (t, col) => applyTaskKanbanColumn(t, col),
    });
    if (result?.moved) {
      onUpdateTasks(result.nextItems);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const activeId = String(active.id);
    const startCol = dragStartColRef.current;
    const startTasks = dragStartTasksRef.current;
    const droppedOnTrash = Boolean(onMoveToTrash) && checkEventOverTrash(event);

    setKanbanDragState(false, false);
    setActiveTaskId(null);
    setDragStartCol(null);
    dragStartTasksRef.current = null;
    dragStartColRef.current = null;
    lastCrossMoveRef.current = null;

    if (droppedOnTrash) {
      if (startTasks) {
        onUpdateTasks(startTasks);
      }
      onMoveToTrash?.(activeId);
      return;
    }

    if (!over) return;
    const overId = String(over.id);

    const result = moveKanbanItem({
      items: tasks,
      activeId,
      overId,
      columns: taskColList,
      getColumn: (t) => getTaskKanbanColumn(t),
      setColumn: (t, col) => applyTaskKanbanColumn(t, col),
    });

    if (result) {
      const movedAcross = startCol !== null && startCol !== result.toCol;
      const colLabel = movedAcross
        ? TASK_KANBAN_COLUMNS.find((c) => c.id === result.toCol)?.label
        : undefined;
      if (result.moved || movedAcross) {
        onUpdateTasks(result.nextItems, colLabel);
      }
    }
  };

  const handleDragCancel = (_event: DragCancelEvent) => {
    setKanbanDragState(false, false);
    if (dragStartTasksRef.current) {
      onUpdateTasks(dragStartTasksRef.current);
    }
    setActiveTaskId(null);
    setDragStartCol(null);
    dragStartTasksRef.current = null;
    dragStartColRef.current = null;
    lastCrossMoveRef.current = null;
  };

  return (
    <div className="space-y-4 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <div className="min-w-0">
            <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none truncate">
              <span className="text-[#12141A] dark:text-white">Задачі, </span>
              <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{openCount} відкриті</span>
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="h-11 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Задача
          </button>

          <div className="glass-card rounded-full p-1 flex items-center">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 h-8 rounded-full text-[13px] font-medium cursor-pointer whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                  : 'text-[#5D6475] dark:text-[#B5BDCE]'
              }`}
            >
              <ListIcon className="w-3.5 h-3.5 shrink-0" />
              Список
            </button>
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
          </div>
        </div>
      </div>

      {/* Location Scope Strip: Locked for Cashier, Interactive Filter for Supervisors */}
      <div className="flex flex-wrap items-center gap-2">
        {isCashier && lockedLocation ? (
          <div
            data-testid="tasks-locked-location"
            className="glass-card rounded-full h-9 px-3.5 inline-flex items-center gap-2 text-[12.5px] font-semibold text-[#12141A] dark:text-white"
          >
            <Lock className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8] shrink-0" />
            <span>Локація: {lockedLocation}</span>
            <span className="text-[#8A91A3] dark:text-[#A8B7CE] font-normal">
              · задачі від керівника та самостійні
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {(['Усі локації', ...WORK_LOCATIONS] as const).map((loc) => {
              const active = locationFilter === loc;
              const locOpenCount =
                loc === 'Усі локації'
                  ? tasks.filter((t) => !t.completed).length
                  : tasks.filter((t) => !t.completed && t.location === loc).length;
              return (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setLocationFilter(loc)}
                  className={`h-8 px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                      : 'glass-card text-[#4B5263] dark:text-[#C5D2E6] hover:bg-white/90 dark:hover:bg-white/15'
                  }`}
                >
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span>{LOCATION_SHORT_LABELS[loc] ?? loc}</span>
                  <span
                    className={`tabular-nums text-[11px] ${
                      active ? 'opacity-80' : 'text-[#8A91A3] dark:text-[#A8B7CE]'
                    }`}
                  >
                    {locOpenCount}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Pill Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`h-9 px-3.5 rounded-full text-[13px] font-medium inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                  : 'glass-card text-[#4B5263] dark:text-[#C5D2E6] hover:bg-white/90 dark:hover:bg-white/15'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`inline-flex items-center justify-center px-1.5 h-4 rounded-full text-[11px] font-semibold leading-none tabular-nums ${
                  tab.redBadge
                    ? 'bg-[#D93829] text-white'
                    : active
                    ? 'text-white/75 dark:text-[#12141A]/75'
                    : 'text-[#8A91A3] dark:text-[#A8B7CE]'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex-1 min-w-[260px] glass-card rounded-full h-10 px-4 flex items-center gap-2">
          <Search className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Пошук: назва, клієнт, локація, виконавець…"
            className="w-full bg-transparent text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
          />
        </div>

        <select
          aria-label="Фільтр за пріоритетом"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as typeof priorityFilter)}
          className="glass-card rounded-full h-10 px-3.5 text-[12.5px] font-medium text-[#4B5263] dark:text-white focus:outline-none cursor-pointer"
        >
          <option value="all" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Будь-який пріоритет</option>
          <option value="high" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Високий (критичні)</option>
          <option value="medium" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Середній</option>
          <option value="low" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Низький</option>
        </select>
      </div>

      {/* Main Layout: List + Right Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-9 glass-card rounded-[24px] p-4 space-y-2 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-2 py-1.5 text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] border-b border-black/5 dark:border-white/10">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-5 h-5 rounded-full border border-[#8A91A3]/50 shrink-0" />
              <span>Показано: {filteredTasks.length} із {locationScopedTasks.length}</span>
            </div>
            <span className="hidden sm:inline truncate">
              {isCashier
                ? `Точка: ${lockedLocation}`
                : `Локація: ${effectiveLocationFilter}`}
            </span>
          </div>

          {filteredTasks.length === 0 ? (
            <div className="py-12 text-center text-[13.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
              Для обраної локації та фільтрів задач не знайдено. Натисніть «+ Задача», щоб створити нову.
            </div>
          ) : viewMode === 'list' ? (
            <div className="divide-y divide-black/5 dark:divide-white/10">
              {ungrouped.slice(0, 3).map((t) => (
                <TaskRow key={t.id} task={t} onToggle={onToggleTask} />
              ))}

              {/* Expanded Client Group */}
              {groupedItems.length > 0 && (
                <div className="py-2 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setGroupExpanded((v) => !v)}
                    className="w-full px-2 py-2 rounded-[14px] hover:bg-white/60 dark:hover:bg-white/10 flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {groupExpanded ? (
                        <ChevronDown className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                      ) : (
                        <ChevronUp className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                      )}
                      <span className="w-7 h-7 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] text-[11px] font-bold leading-none inline-flex items-center justify-center shrink-0">
                        АК
                      </span>
                      <span className="font-bold text-[13.5px] text-[#12141A] dark:text-white truncate">
                        Артем Коваль
                      </span>
                      <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] shrink-0">
                        {groupedItems.length} задачі
                      </span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FFF5D6] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A] text-[11.5px] font-medium whitespace-nowrap shrink-0">
                      Точка «Центр»
                    </span>
                  </button>

                  {groupExpanded && (
                    <div className="pl-8 space-y-1">
                      {groupedItems.map((t) => (
                        <TaskRow key={t.id} task={t} onToggle={onToggleTask} />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {ungrouped.slice(3).map((t) => (
                <TaskRow key={t.id} task={t} onToggle={onToggleTask} />
              ))}
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={kanbanCollisionDetection}
              autoScroll={KANBAN_AUTO_SCROLL_CONFIG}
              measuring={KANBAN_MEASURING_CONFIG}
              accessibility={{
                announcements: taskAnnouncements,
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
                data-testid="tasks-kanban-board"
                className={`flex items-stretch gap-3 overflow-x-auto pt-2 pb-2 thin-scroll ${kanbanDragCursorClass}`}
              >
                {TASK_KANBAN_COLUMNS.map((col) => {
                  const colItems = filteredTasks.filter(
                    (t) => getTaskKanbanColumn(t) === col.id
                  );
                  const colItemIds = colItems.map((t) => t.id);
                  const isCollapsedEmpty = isKanbanColumnCollapsedEmpty({
                    columnId: col.id,
                    visibleCount: colItems.length,
                    activeDragStartColumn: dragStartCol,
                  });

                  return (
                    <DroppableKanbanColumn
                      key={col.id}
                      columnId={col.id}
                      itemIds={colItemIds}
                      title={col.label}
                      dotColor={col.dotColor}
                      isEmptyCollapsed={isCollapsedEmpty}
                      expandedWidthClass="w-[270px]"
                      collapsedClassName="bg-white/75 dark:bg-white/8 border border-black/8 dark:border-white/10"
                      data-testid={`tasks-col-${col.id}`}
                      className="flex-1 min-w-[270px] shrink-0 rounded-[18px] bg-white/60 dark:bg-white/5 p-3 space-y-2 overflow-hidden"
                    >
                      <div className="font-semibold text-[13.5px] text-[#12141A] dark:text-white flex items-center justify-between gap-2">
                        <span className="truncate">{col.label}</span>
                        <span
                          data-testid={`tasks-col-count-${col.id}`}
                          className="w-5 h-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[11px] leading-none inline-flex items-center justify-center shrink-0 tabular-nums"
                        >
                          {colItems.length}
                        </span>
                      </div>

                      <SortableContext items={colItemIds} strategy={verticalListSortingStrategy}>
                        <div className="space-y-2 min-h-[120px]">
                          {colItems.map((t) => (
                            <SortableKanbanCard
                              key={t.id}
                              id={t.id}
                              columnId={col.id}
                              data-testid={`task-card-${t.id}`}
                              ariaLabel={`Задача ${t.title}, колонка ${col.label}`}
                              className="group rounded-[14px] bg-white dark:bg-white/10 p-3 space-y-1.5 shadow-xs hover:shadow-md cursor-grab active:cursor-grabbing min-w-0 overflow-hidden"
                            >
                              {() => (
                                <>
                                  <div className="flex items-start gap-1.5 min-w-0">
                                    <KanbanGripBadge className="mt-0.5" />
                                    <div className="text-[13px] font-semibold text-[#12141A] dark:text-white truncate flex-1">
                                      {t.title}
                                    </div>
                                    {onMoveToTrash && (
                                      <button
                                        type="button"
                                        data-no-dnd="true"
                                        data-testid={`delete-task-card-${t.id}`}
                                        aria-label={`Перемістити задачу «${t.title}» у Кошик`}
                                        title="Видалити у Кошик"
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onMoveToTrash(t.id);
                                        }}
                                        className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#8A91A3] hover:text-[#D93829] hover:bg-[#FDE8E6] dark:hover:bg-[#D93829]/25 dark:hover:text-[#FF8C82] opacity-70 group-hover:opacity-100 transition-colors cursor-pointer shrink-0"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                    <span className="px-2 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] font-medium">
                                      {LOCATION_SHORT_LABELS[t.location] ?? t.location}
                                    </span>
                                    <span className="text-[#8A91A3] dark:text-[#A8B7CE]">
                                      {t.assignedByRole === 'Самостійно'
                                        ? 'Самостійно'
                                        : `Від: ${t.assignedBy}`}
                                    </span>
                                  </div>
                                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                                    {t.dueLabel}
                                  </div>
                                </>
                              )}
                            </SortableKanbanCard>
                          ))}
                        </div>
                      </SortableContext>
                    </DroppableKanbanColumn>
                  );
                })}
              </div>

              {createPortal(
                <DragOverlay dropAnimation={KANBAN_DROP_ANIMATION}>
                  {activeDragTask ? (
                    <div
                      data-testid="tasks-drag-overlay"
                      className="w-[246px] rounded-[14px] bg-white dark:bg-[#192841] border border-[#1FA4DC] p-3 space-y-1.5 shadow-2xl scale-[1.03] rotate-[1deg] cursor-grabbing pointer-events-none"
                    >
                      <div className="text-[13px] font-semibold text-[#12141A] dark:text-white truncate">
                        {activeDragTask.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="px-2 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] font-medium">
                          {LOCATION_SHORT_LABELS[activeDragTask.location] ?? activeDragTask.location}
                        </span>
                        <span className="text-[#8A91A3] dark:text-[#A8B7CE]">
                          {activeDragTask.dueLabel}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </DragOverlay>,
                document.body
              )}
            </DndContext>
          )}
        </div>

        {/* Right Overview Card (Dynamic per Location) */}
        <div className="lg:col-span-3 glass-card rounded-[24px] p-4 space-y-4 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-bold text-[#12141A] dark:text-white">Огляд</h2>
            <span className="text-[11px] font-medium text-[#8A91A3] dark:text-[#A8B7CE] truncate">
              {isCashier
                ? LOCATION_SHORT_LABELS[lockedLocation ?? ''] ?? lockedLocation
                : LOCATION_SHORT_LABELS[effectiveLocationFilter] ?? effectiveLocationFilter}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-[14px] bg-white/80 dark:bg-white/10 p-3">
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">На сьогодні</div>
              <div className="text-[22px] font-bold text-[#12141A] dark:text-white tabular-nums">{todayCount}</div>
            </div>
            <div className="rounded-[14px] bg-[#FDE8E6] dark:bg-[#D93829]/20 p-3">
              <div className="text-[11px] text-[#D93829] dark:text-[#FF8A80]">Прострочено</div>
              <div className="text-[22px] font-bold text-[#D93829] dark:text-[#FF8A80] tabular-nums">
                {overdueCount}
              </div>
            </div>
            <div className="rounded-[14px] bg-white/80 dark:bg-white/10 p-3">
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Виконано</div>
              <div className="text-[22px] font-bold text-[#3F9B5B] dark:text-[#6EE091] tabular-nums">
                {doneCount}
              </div>
            </div>
            <div className="rounded-[14px] bg-white/80 dark:bg-white/10 p-3">
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Самостійних</div>
              <div className="text-[22px] font-bold text-[#12141A] dark:text-white tabular-nums">{manualCount}</div>
            </div>
          </div>

          {/* Mini Bar Chart by Weekday */}
          <div className="pt-1">
            <div className="h-[72px] flex items-end justify-between gap-1.5">
              {weekBars.map((b) => (
                <div
                  key={b.day}
                  className="flex-1 flex flex-col items-center justify-end h-full min-w-0"
                >
                  <span className="text-[10px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums mb-0.5">{b.val}</span>
                  <div
                    style={{
                      height: `${b.val === 0 ? 4 : Math.max(8, Math.round((b.val / maxBar) * 48))}px`,
                    }}
                    className={`w-full rounded-t-[6px] ${
                      b.val === 0 ? 'bg-black/10 dark:bg-white/15' : 'bg-[#1FA4DC]'
                    }`}
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between gap-1.5 text-[11px] text-[#8A91A3] dark:text-[#A8B7CE] mt-1">
              {weekBars.map((b) => (
                <span key={b.day} className="flex-1 text-center">
                  {b.day}
                </span>
              ))}
            </div>
          </div>

          <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9] space-y-1 pt-2 border-t border-black/5 dark:border-white/10">
            <div>У роботі по локації: {openCount} задач.</div>
            <div>Критичних задач: {criticalCount}.</div>
          </div>

          <div className="space-y-2 pt-1">
            <div className="text-[12.5px] font-semibold text-[#8A91A3] dark:text-[#A8B7CE]">Найближчі</div>
            {upcomingTasks.length === 0 ? (
              <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">Немає відкритих задач</div>
            ) : (
              upcomingTasks.map((t) => (
                <div key={t.id} className="text-[12px] text-[#12141A] dark:text-white truncate">
                  • {t.dueLabel} · {t.title}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Add Task Modal */}
      {showNewModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#12141A]/40 dark:bg-black/60 backdrop-blur-sm"
            onClick={() => setShowNewModal(false)}
          >
          <form
            onSubmit={handleCreateTask}
            onClick={(e) => e.stopPropagation()}
            className="glass-card w-full max-w-[460px] rounded-[24px] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
                  Нова задача
                </h2>
                <p className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  {isCashier
                    ? `Самостійна задача для локації ${lockedLocation}`
                    : 'Призначте задачу для потрібної локації та співробітника'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                aria-label="Закрити"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[11.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="task-title-input">
                Опис задачі *
              </label>
              <input
                id="task-title-input"
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Наприклад: Перевірити залишок кег перед вечірньою зміною"
                className="w-full h-10 px-3.5 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="task-location-select">
                  Локація
                </label>
                {isCashier && lockedLocation ? (
                  <div className="h-10 px-3 rounded-[12px] bg-white/70 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-semibold flex items-center gap-1.5 text-[#12141A] dark:text-white">
                    <Lock className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8] shrink-0" />
                    <span className="truncate">{lockedLocation}</span>
                  </div>
                ) : (
                  <select
                    id="task-location-select"
                    value={newLocation}
                    onChange={(e) => handleLocationChangeInModal(e.target.value as WorkLocation)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white cursor-pointer focus:outline-none"
                  >
                    {WORK_LOCATIONS.map((loc) => (
                      <option key={loc} value={loc} className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                        {loc}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-[11.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="task-assignee-select">
                  Виконавець
                </label>
                {isCashier ? (
                  <div className="h-10 px-3 rounded-[12px] bg-white/70 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-semibold flex items-center gap-1.5 text-[#12141A] dark:text-white">
                    <UserCheck className="w-3.5 h-3.5 text-[#3F9B5B] dark:text-[#6EE091] shrink-0" />
                    <span className="truncate">{currentUser.displayName} (Самостійно)</span>
                  </div>
                ) : (
                  <select
                    id="task-assignee-select"
                    value={newAssigneeId}
                    onChange={(e) => setNewAssigneeId(e.target.value)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white cursor-pointer focus:outline-none"
                  >
                    {employees.map((emp) => (
                      <option key={emp.employeeId} value={emp.employeeId} className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                        {emp.displayName} · {emp.assignedOutlet ? emp.assignedOutlet.replace('Точка «', '').replace('»', '') : emp.position.split('·')[0].trim()}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="task-client-input">
                  Клієнт / об’єкт
                </label>
                <input
                  id="task-client-input"
                  type="text"
                  value={newClient}
                  onChange={(e) => setNewClient(e.target.value)}
                  placeholder="Клієнт або точка"
                  className="w-full h-10 px-3.5 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9]" htmlFor="task-priority-select">
                  Пріоритет і дата
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  <select
                    id="task-priority-select"
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as typeof newPriority)}
                    className="h-10 px-2 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12px] text-[#12141A] dark:text-white cursor-pointer focus:outline-none"
                  >
                    <option value="high" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Високий</option>
                    <option value="medium" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Середній</option>
                    <option value="low" className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">Низький</option>
                  </select>
                  <input
                    type="date"
                    aria-label="Дата виконання"
                    value={newDueDateIso}
                    onChange={(e) => setNewDueDateIso(e.target.value)}
                    className="h-10 px-2 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12px] text-[#12141A] dark:text-white tabular-nums focus:outline-none"
                  />
                  <input
                    type="time"
                    aria-label="Час виконання"
                    value={newDueTime}
                    onChange={(e) => setNewDueTime(e.target.value)}
                    className="h-10 px-2 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12px] text-[#12141A] dark:text-white tabular-nums focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="h-10 px-4 rounded-full bg-white/75 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="submit"
                className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-medium cursor-pointer"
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

const TaskRow: React.FC<{ task: CrmTask; onToggle: (id: string) => void }> = ({
  task,
  onToggle,
}) => (
  <div className="min-h-[54px] py-2.5 px-2 flex items-center justify-between gap-3 hover:bg-white/45 dark:hover:bg-white/5 rounded-[12px] transition-colors">
    <div className="flex items-center gap-3 min-w-0 flex-1">
      <button
        type="button"
        role="checkbox"
        aria-checked={task.completed}
        aria-label={`Позначити задачу ${task.title}`}
        onClick={() => onToggle(task.id)}
        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 cursor-pointer ${
          task.completed
            ? 'bg-[#3F9B5B] border-[#3F9B5B] text-white'
            : 'border-[#8A91A3]/55 bg-white/80 dark:bg-white/10'
        }`}
      >
        {task.completed && <Check className="w-3 h-3" strokeWidth={2.5} />}
      </button>

      <SignalHigh
        className={`w-4 h-4 shrink-0 ${
          task.priority === 'high' ? 'text-[#D93829] dark:text-[#FF8C82]' : 'text-[#8A91A3] dark:text-[#A8B7CE]'
        }`}
      />

      <div className="min-w-0 flex-1 truncate text-[13.5px]">
        <span
          className={`font-semibold ${
            task.completed ? 'line-through text-[#8A91A3] dark:text-[#A8B7CE]' : 'text-[#12141A] dark:text-white'
          }`}
        >
          {task.title}
        </span>{' '}
        {task.quote && <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{task.quote}</span>}
      </div>
    </div>

    <div className="flex items-center gap-2 shrink-0">
      <span className="hidden xl:inline text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] max-w-[140px] truncate">
        {task.clientName}
      </span>
      <span className="px-2.5 py-0.5 rounded-full bg-[#DFF2FC]/85 dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] text-[11px] font-semibold whitespace-nowrap">
        {LOCATION_SHORT_LABELS[task.location] ?? task.location}
      </span>
      <span
        className={`hidden md:inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${
          task.assignedByRole === 'Самостійно'
            ? 'bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091]'
            : task.assignedByRole === 'Керівник'
            ? 'bg-[#FFF5D6] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A]'
            : 'bg-white/85 dark:bg-white/10 border border-black/8 dark:border-white/15 text-[#4B5263] dark:text-[#C5D2E6]'
        }`}
      >
        {task.assignedByRole === 'Самостійно'
          ? `Самостійно${task.assigneeName ? ` · ${task.assigneeName}` : ''}`
          : task.assignedByRole === 'Керівник'
          ? `Керівник: ${task.assignedBy}${task.assigneeName ? ` → ${task.assigneeName}` : ''}`
          : task.tag}
      </span>
      <span
        className={`text-[12px] font-medium tabular-nums min-w-[86px] text-right ${
          task.isOverdue ? 'text-[#D93829] dark:text-[#FF8C82]' : 'text-[#8A91A3] dark:text-[#A8B7CE]'
        }`}
      >
        {task.dueLabel}
      </span>
    </div>
  </div>
);
