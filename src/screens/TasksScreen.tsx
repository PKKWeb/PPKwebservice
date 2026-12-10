import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  List as ListIcon,
  LayoutGrid,
  Check,
  ChevronDown,
  ChevronUp,
  SignalHigh,
  X,
} from 'lucide-react';
import type { CrmTask } from '../types/crm';
import { MobileHeaderButton } from '../components/Sidebar';

interface TasksScreenProps {
  tasks: CrmTask[];
  onToggleTask: (taskId: string) => void;
  onAddTask: (task: CrmTask) => void;
  onOpenMobileMenu: () => void;
}

type TaskTab = 'all' | 'manual' | 'critical' | 'overdue' | 'today' | 'done';

export const TasksScreen: React.FC<TasksScreenProps> = ({
  tasks,
  onToggleTask,
  onAddTask,
  onOpenMobileMenu,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');
  const [activeTab, setActiveTab] = useState<TaskTab>('all');
  const [search, setSearch] = useState('');
  const [groupExpanded, setGroupExpanded] = useState(true);
  const [showNewModal, setShowNewModal] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newClient, setNewClient] = useState('Бар «Хмільна гавань»');

  const openCount = tasks.filter((t) => !t.completed).length + 25;

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (activeTab === 'done') {
        if (!t.completed) return false;
      } else {
        if (t.completed) return false;
        if (activeTab === 'manual' && !t.isManual) return false;
        if (activeTab === 'critical' && t.priority !== 'high') return false;
        if (activeTab === 'overdue' && !t.isOverdue) return false;
        if (activeTab === 'today' && !t.isToday) return false;
      }
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.clientName.toLowerCase().includes(q) ||
        (t.quote ?? '').toLowerCase().includes(q)
      );
    });
  }, [tasks, activeTab, search]);

  const ungrouped = filteredTasks.filter((t) => !t.groupClient);
  const groupedItems = filteredTasks.filter((t) => t.groupClient === 'Бар «Хмільна гавань»');

  const tabs: { id: TaskTab; label: string; count: number; redBadge?: boolean }[] = [
    { id: 'all', label: 'Усі', count: openCount },
    { id: 'manual', label: 'Мої / вручну', count: 6 },
    { id: 'critical', label: 'Критичні', count: 20 },
    { id: 'overdue', label: 'Прострочені', count: 19, redBadge: true },
    { id: 'today', label: 'Сьогодні', count: 15 },
    { id: 'done', label: 'Виконані', count: 117 },
  ];

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    onAddTask({
      id: `tsk-${Date.now()}`,
      title: newTitle.trim(),
      clientName: newClient,
      tag: 'Чат',
      dueLabel: 'сьогодні, 17:00',
      isOverdue: false,
      isToday: true,
      isManual: true,
      priority: 'high',
      completed: false,
    });
    setNewTitle('');
    setShowNewModal(false);
  };

  const weekBars = [
    { day: 'ср', val: 6 },
    { day: 'чт', val: 4 },
    { day: 'пт', val: 5 },
    { day: 'сб', val: 10 },
    { day: 'нд', val: 8 },
    { day: 'пн', val: 8 },
    { day: 'вт', val: 4 },
  ];

  return (
    <div className="space-y-4 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-3">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none">
            <span className="text-[#12141A] dark:text-white">Задачі, </span>
            <span className="text-[#8A91A3]">{openCount} відкриті</span>
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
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
                viewMode === 'list' ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]' : 'text-[#5D6475] dark:text-[#B5BDCE]'
              }`}
            >
              <ListIcon className="w-3.5 h-3.5 shrink-0" />
              Список
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 h-8 rounded-full text-[13px] font-medium cursor-pointer whitespace-nowrap ${
                viewMode === 'kanban' ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]' : 'text-[#5D6475] dark:text-[#B5BDCE]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              Канбан
            </button>
          </div>
        </div>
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
                active ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]' : 'glass-card text-[#4B5263] dark:text-[#B5BDCE]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`inline-flex items-center justify-center px-1.5 h-4 rounded-full text-[11px] font-semibold leading-none tabular-nums ${
                  tab.redBadge
                    ? 'bg-[#E0642B] text-white'
                    : active
                    ? 'text-white/75 dark:text-[#12141A]/75'
                    : 'text-[#8A91A3]'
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
          <Search className="w-4 h-4 text-[#8A91A3]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Пошук: назва, клієнт, №, текст повідомлення…"
            className="w-full bg-transparent text-[13.5px] focus:outline-none"
          />
        </div>
        {[
          'Усе: ліди, замовлення, чати…',
          'Будь-який пріоритет',
          'Вручну й автоматичні',
          'Групи: за клієнтом',
        ].map((lbl) => (
          <span
            key={lbl}
            className="glass-card rounded-full h-10 px-3.5 hidden xl:inline-flex items-center gap-1.5 text-[12.5px] text-[#4B5263]"
          >
            {lbl}
            <ChevronDown className="w-3.5 h-3.5 text-[#8A91A3]" />
          </span>
        ))}
      </div>

      {/* Main Layout: List + Right Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-9 glass-card rounded-[24px] p-4 space-y-2 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 px-2 py-1.5 text-[12px] text-[#8A91A3] border-b border-black/5 dark:border-white/10">
            <span className="w-5 h-5 rounded-full border border-[#8A91A3]/50 shrink-0" />
            <span>Вибрати всі ({openCount})</span>
            <span className="hidden sm:inline">Shift — вибрати кілька поспіль · Пробіл — рядок</span>
          </div>

          {viewMode === 'list' ? (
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
                        <ChevronDown className="w-4 h-4 text-[#8A91A3] shrink-0" />
                      ) : (
                        <ChevronUp className="w-4 h-4 text-[#8A91A3] shrink-0" />
                      )}
                      <span className="w-7 h-7 rounded-full bg-[#DADCF7] text-[#3B408C] text-[11px] font-bold leading-none inline-flex items-center justify-center shrink-0">
                        ХГ
                      </span>
                      <span className="font-bold text-[13.5px] text-[#12141A] dark:text-white truncate">
                        Бар «Хмільна гавань»
                      </span>
                      <span className="text-[12px] text-[#8A91A3] shrink-0">
                        {groupedItems.length} задачі ·{' '}
                        <span className="text-[#E0642B]">1 прострочена</span>
                      </span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#F2C2D2]/50 text-[#8F3A59] text-[11.5px] font-medium whitespace-nowrap shrink-0">
                      Клієнт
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
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
              {[
                { label: 'Прострочені', items: filteredTasks.filter((t) => t.isOverdue) },
                {
                  label: 'Сьогодні',
                  items: filteredTasks.filter((t) => t.isToday && !t.isOverdue),
                },
                { label: 'Наступні', items: filteredTasks.filter((t) => !t.isToday && !t.isOverdue) },
              ].map((col) => (
                <div key={col.label} className="rounded-[18px] bg-white/60 dark:bg-white/5 p-3 space-y-2 min-w-0 overflow-hidden">
                  <div className="font-semibold text-[13.5px] flex items-center justify-between gap-2">
                    <span className="truncate">{col.label}</span>
                    <span className="w-5 h-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[11px] leading-none inline-flex items-center justify-center shrink-0 tabular-nums">
                      {col.items.length}
                    </span>
                  </div>
                  {col.items.map((t) => (
                    <div key={t.id} className="rounded-[14px] bg-white dark:bg-white/10 p-3 space-y-1 shadow-xs min-w-0 overflow-hidden">
                      <div className="text-[13px] font-semibold truncate">{t.title}</div>
                      <div className="text-[11.5px] text-[#8A91A3]">{t.dueLabel}</div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Overview Card */}
        <div className="lg:col-span-3 glass-card rounded-[24px] p-4 space-y-4 min-w-0 overflow-hidden">
          <h2 className="text-[16px] font-bold">Огляд</h2>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-[14px] bg-white/80 dark:bg-white/10 p-3">
              <div className="text-[11px] text-[#8A91A3]">На сьогодні</div>
              <div className="text-[22px] font-bold tabular-nums">15</div>
            </div>
            <div className="rounded-[14px] bg-[#FDE7DC] p-3">
              <div className="text-[11px] text-[#E0642B]">Прострочено</div>
              <div className="text-[22px] font-bold text-[#E0642B] tabular-nums">19</div>
            </div>
            <div className="rounded-[14px] bg-white/80 dark:bg-white/10 p-3">
              <div className="text-[11px] text-[#8A91A3]">Виконано сьогодні</div>
              <div className="text-[22px] font-bold text-[#3F9B5B] tabular-nums">4</div>
            </div>
            <div className="rounded-[14px] bg-white/80 dark:bg-white/10 p-3">
              <div className="text-[11px] text-[#8A91A3]">За 7 днів</div>
              <div className="text-[22px] font-bold tabular-nums">45</div>
            </div>
          </div>

          {/* Mini Bar Chart by Weekday */}
          <div className="pt-1">
            <div className="h-[72px] flex items-end justify-between gap-1.5">
              {weekBars.map((b) => (
                <div key={b.day} className="flex-1 flex flex-col items-center justify-end h-full min-w-0">
                  <span className="text-[10px] text-[#8A91A3] tabular-nums mb-0.5">{b.val}</span>
                  <div
                    style={{ height: `${b.val * 5}px` }}
                    className="w-full rounded-t-[6px] bg-[#8F94E8]"
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between gap-1.5 text-[11px] text-[#8A91A3] mt-1">
              {weekBars.map((b) => (
                <span key={b.day} className="flex-1 text-center">
                  {b.day}
                </span>
              ))}
            </div>
          </div>

          <div className="text-[12px] text-[#5D6475] space-y-1 pt-2 border-t border-black/5">
            <div>Сьогодні створено 151 задачу.</div>
            <div>28 клієнтів чекають відповіді в чаті.</div>
          </div>

          <div className="space-y-2 pt-1">
            <div className="text-[12.5px] font-semibold text-[#8A91A3]">Найближчі</div>
            {[
              'сьогодні · Прорахувати КП: Пивниця «Хміль»',
              'завтра · Передзвонити: Марія Остапчук',
              'завтра, 09:00 · Відповісти: Ігор Савченко',
            ].map((item, i) => (
              <div key={i} className="text-[12px] text-[#12141A] dark:text-white truncate">
                • {item}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Add Task Modal */}
      {showNewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#12141A]/30 backdrop-blur-xs"
          onClick={() => setShowNewModal(false)}
        >
          <form
            onSubmit={handleCreateTask}
            onClick={(e) => e.stopPropagation()}
            className="glass-card w-full max-w-[420px] rounded-[24px] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[20px] font-bold">Нова задача</h2>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                aria-label="Закрити"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Назва задачі…"
              className="w-full h-10 px-3.5 rounded-[12px] bg-white/85 border border-black/10 text-[14px]"
            />
            <input
              type="text"
              value={newClient}
              onChange={(e) => setNewClient(e.target.value)}
              placeholder="Клієнт"
              className="w-full h-10 px-3.5 rounded-[12px] bg-white/85 border border-black/10 text-[14px]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="h-10 px-4 rounded-full bg-white/75 border border-black/10 text-[13px] cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="submit"
                className="h-10 px-5 rounded-full bg-[#12141A] text-white text-[13px] font-medium cursor-pointer"
              >
                Створити
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

const TaskRow: React.FC<{ task: CrmTask; onToggle: (id: string) => void }> = ({
  task,
  onToggle,
}) => (
  <div className="min-h-[54px] py-2.5 px-2 flex items-center justify-between gap-3 hover:bg-white/45 rounded-[12px] transition-colors">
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
            : 'border-[#8A91A3]/55 bg-white/80'
        }`}
      >
        {task.completed && <Check className="w-3 h-3" strokeWidth={2.5} />}
      </button>

      <SignalHigh
        className={`w-4 h-4 shrink-0 ${
          task.priority === 'high' ? 'text-[#E0642B]' : 'text-[#8A91A3]'
        }`}
      />

      <div className="min-w-0 flex-1 truncate text-[13.5px]">
        <span
          className={`font-semibold ${
            task.completed ? 'line-through text-[#8A91A3]' : 'text-[#12141A] dark:text-white'
          }`}
        >
          {task.title}
        </span>{' '}
        {task.quote && <span className="text-[#8A91A3]">{task.quote}</span>}
      </div>
    </div>

    <div className="flex items-center gap-3 shrink-0">
      <span className="hidden md:inline text-[12.5px] text-[#8A91A3]">{task.clientName}</span>
      <span className="px-2.5 py-0.5 rounded-full bg-white/85 border border-black/8 text-[11.5px] font-medium text-[#4B5263]">
        {task.tag}
      </span>
      <span
        className={`text-[12px] font-medium tabular-nums min-w-[92px] text-right ${
          task.isOverdue ? 'text-[#E0642B]' : 'text-[#8A91A3]'
        }`}
      >
        {task.dueLabel}
      </span>
    </div>
  </div>
);
