import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTaskKanbanColumn,
  createKanbanAnnouncements,
  getTaskKanbanColumn,
  isKanbanColumnCollapsedEmpty,
  moveKanbanItem,
  parseColumnDroppableId,
  resolveKanbanTarget,
  shouldDragOverCrossColumnMove,
  toColumnDroppableId,
} from './kanbanDnd';
import type { CrmTask } from '../types/crm';

interface DemoCard {
  id: string;
  stage: 'new' | 'working' | 'done';
  title: string;
}

const COLUMNS = ['new', 'working', 'done'] as const;

test('column droppable ID helpers roundtrip cleanly', () => {
  const droppable = toColumnDroppableId('picking');
  assert.equal(droppable, 'col:picking');
  assert.equal(parseColumnDroppableId(droppable), 'picking');
  assert.equal(parseColumnDroppableId('ord-1964'), null);
});

test('resolveKanbanTarget supports both column droppables and item IDs', () => {
  const cards: DemoCard[] = [
    { id: 'a', stage: 'new', title: 'A' },
    { id: 'b', stage: 'working', title: 'B' },
  ];

  assert.deepEqual(
    resolveKanbanTarget(cards, (c) => c.stage, COLUMNS, 'col:done'),
    { column: 'done', overItemId: null }
  );
  assert.deepEqual(
    resolveKanbanTarget(cards, (c) => c.stage, COLUMNS, 'b'),
    { column: 'working', overItemId: 'b' }
  );
  assert.equal(
    resolveKanbanTarget(cards, (c) => c.stage, COLUMNS, 'unknown'),
    null
  );
});

test('moveKanbanItem reorders within same column cleanly', () => {
  const cards: DemoCard[] = [
    { id: 'a', stage: 'new', title: 'A' },
    { id: 'b', stage: 'new', title: 'B' },
    { id: 'c', stage: 'working', title: 'C' },
  ];

  const res = moveKanbanItem({
    items: cards,
    activeId: 'a',
    overId: 'b',
    columns: COLUMNS,
    getColumn: (c) => c.stage,
    setColumn: (c, stage) => ({ ...c, stage }),
  });

  assert.ok(res);
  assert.equal(res.moved, true);
  assert.equal(res.fromCol, 'new');
  assert.equal(res.toCol, 'new');
  assert.deepEqual(
    res.nextItems.map((c) => c.id),
    ['b', 'a', 'c']
  );
});

test('moveKanbanItem moves item across columns into empty or populated column', () => {
  const cards: DemoCard[] = [
    { id: 'a', stage: 'new', title: 'A' },
    { id: 'b', stage: 'working', title: 'B' },
  ];

  const toEmpty = moveKanbanItem({
    items: cards,
    activeId: 'a',
    overId: 'col:done',
    columns: COLUMNS,
    getColumn: (c) => c.stage,
    setColumn: (c, stage) => ({ ...c, stage }),
  });

  assert.ok(toEmpty);
  assert.equal(toEmpty.moved, true);
  assert.equal(toEmpty.toCol, 'done');
  assert.equal(toEmpty.nextItems.find((c) => c.id === 'a')?.stage, 'done');

  const overSpecificCard = moveKanbanItem({
    items: cards,
    activeId: 'a',
    overId: 'b',
    columns: COLUMNS,
    getColumn: (c) => c.stage,
    setColumn: (c, stage) => ({ ...c, stage }),
  });

  assert.ok(overSpecificCard);
  assert.equal(overSpecificCard.moved, true);
  assert.equal(overSpecificCard.toCol, 'working');
  assert.equal(overSpecificCard.nextItems.find((c) => c.id === 'a')?.stage, 'working');
});

test('empty Kanban columns collapse only when empty and not the active drag origin', () => {
  assert.equal(
    isKanbanColumnCollapsedEmpty({
      columnId: 'done',
      visibleCount: 0,
      activeDragStartColumn: null,
    }),
    true
  );
  assert.equal(
    isKanbanColumnCollapsedEmpty({
      columnId: 'new',
      visibleCount: 0,
      activeDragStartColumn: 'new',
    }),
    false
  );
  assert.equal(
    isKanbanColumnCollapsedEmpty({
      columnId: 'working',
      visibleCount: 2,
      activeDragStartColumn: 'new',
    }),
    false
  );
});

test('shouldDragOverCrossColumnMove defers empty-column commits until drop', () => {
  const cards: DemoCard[] = [
    { id: 'a', stage: 'new', title: 'A' },
    { id: 'b', stage: 'working', title: 'B' },
  ];

  assert.equal(
    shouldDragOverCrossColumnMove({
      items: cards,
      activeId: 'a',
      overId: 'col:done',
      columns: COLUMNS,
      getColumn: (c) => c.stage,
    }),
    false
  );
  assert.equal(
    shouldDragOverCrossColumnMove({
      items: cards,
      activeId: 'a',
      overId: 'b',
      columns: COLUMNS,
      getColumn: (c) => c.stage,
    }),
    true
  );
  assert.equal(
    shouldDragOverCrossColumnMove({
      items: cards,
      activeId: 'a',
      overId: 'col:new',
      columns: COLUMNS,
      getColumn: (c) => c.stage,
    }),
    false
  );
});

test('task Kanban column mapping preserves priority and updates due bucket flags', () => {
  const task: CrmTask = {
    id: 't1',
    title: 'Перевірити кеги',
    clientName: 'Центр',
    tag: 'Склад',
    dueLabel: 'вчора, 14:00',
    isOverdue: true,
    isToday: false,
    isManual: true,
    priority: 'high',
    completed: false,
    location: 'Точка «Центр»',
    assignedBy: 'Даніїл',
    assignedByRole: 'Самостійно',
  };

  assert.equal(getTaskKanbanColumn(task), 'overdue');

  const movedToday = applyTaskKanbanColumn(task, 'today');
  assert.equal(getTaskKanbanColumn(movedToday), 'today');
  assert.equal(movedToday.isOverdue, false);
  assert.equal(movedToday.isToday, true);
  assert.equal(movedToday.dueLabel, 'сьогодні, 17:00');

  const movedUpcoming = applyTaskKanbanColumn(movedToday, 'upcoming');
  assert.equal(getTaskKanbanColumn(movedUpcoming), 'upcoming');
  assert.equal(movedUpcoming.isOverdue, false);
  assert.equal(movedUpcoming.isToday, false);
});

test('createKanbanAnnouncements formats Ukrainian accessible drag announcements', () => {
  const announcements = createKanbanAnnouncements({
    getItemLabel: (id) => `Замовлення ${id}`,
    getColumnLabel: (col) => (col === 'new' ? 'Новий' : 'Доставлено'),
    resolveColumnForId: (id) => (id === 'col:delivered' ? 'delivered' : 'new'),
  });

  const started = announcements.onDragStart?.({ active: { id: '№1964' } as never });
  const ended = announcements.onDragEnd?.({
    active: { id: '№1964' } as never,
    over: { id: 'col:delivered' } as never,
  });

  assert.match(started ?? '', /Піднято картку Замовлення №1964/);
  assert.match(ended ?? '', /переміщено в колонку «Доставлено»/);
});
