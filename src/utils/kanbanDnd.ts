import { arrayMove } from '@dnd-kit/sortable';
import type { Announcements, ScreenReaderInstructions } from '@dnd-kit/core';
import type { CrmTask } from '../types/crm';

export const KANBAN_COLUMN_PREFIX = 'col:';

export type TaskKanbanColumn = 'overdue' | 'today' | 'upcoming';

export function toColumnDroppableId(columnId: string): string {
  return `${KANBAN_COLUMN_PREFIX}${columnId}`;
}

export function parseColumnDroppableId(id: string): string | null {
  return id.startsWith(KANBAN_COLUMN_PREFIX)
    ? id.slice(KANBAN_COLUMN_PREFIX.length)
    : null;
}

export function resolveKanbanTarget<Item extends { id: string }, Col extends string>(
  items: readonly Item[],
  getColumn: (item: Item) => Col,
  columns: readonly Col[],
  overId: string
): { column: Col; overItemId: string | null } | null {
  const maybeCol = parseColumnDroppableId(overId);
  if (maybeCol && (columns as readonly string[]).includes(maybeCol)) {
    return { column: maybeCol as Col, overItemId: null };
  }

  const overItem = items.find((item) => item.id === overId);
  if (overItem) {
    const col = getColumn(overItem);
    if ((columns as readonly string[]).includes(col)) {
      return { column: col, overItemId: overItem.id };
    }
  }

  if ((columns as readonly string[]).includes(overId)) {
    return { column: overId as Col, overItemId: null };
  }

  return null;
}

export interface MoveKanbanItemParams<Item extends { id: string }, Col extends string> {
  items: readonly Item[];
  activeId: string;
  overId: string;
  columns: readonly Col[];
  getColumn: (item: Item) => Col;
  setColumn: (item: Item, targetCol: Col) => Item;
}

export function moveKanbanItem<Item extends { id: string }, Col extends string>({
  items,
  activeId,
  overId,
  columns,
  getColumn,
  setColumn,
}: MoveKanbanItemParams<Item, Col>): {
  nextItems: Item[];
  moved: boolean;
  fromCol: Col;
  toCol: Col;
} | null {
  const activeIndex = items.findIndex((it) => it.id === activeId);
  if (activeIndex === -1) return null;

  const activeItem = items[activeIndex];
  const fromCol = getColumn(activeItem);

  const target = resolveKanbanTarget(items, getColumn, columns, overId);
  if (!target) return null;

  const { column: toCol, overItemId } = target;

  if (fromCol === toCol) {
    if (!overItemId || overItemId === activeId) {
      return { nextItems: [...items], moved: false, fromCol, toCol };
    }
    const overIndex = items.findIndex((it) => it.id === overItemId);
    if (overIndex === -1 || overIndex === activeIndex) {
      return { nextItems: [...items], moved: false, fromCol, toCol };
    }
    return {
      nextItems: arrayMove([...items], activeIndex, overIndex),
      moved: true,
      fromCol,
      toCol,
    };
  }

  // Moving across columns: update item column and place it at target position
  const updatedActive = setColumn(activeItem, toCol);
  const withoutActive = items.filter((it) => it.id !== activeId);

  if (overItemId) {
    const targetIdx = withoutActive.findIndex((it) => it.id === overItemId);
    if (targetIdx !== -1) {
      const nextItems = [...withoutActive];
      nextItems.splice(targetIdx, 0, updatedActive);
      return { nextItems, moved: true, fromCol, toCol };
    }
  }

  // Dropped directly on column container: append after last item of that column (or end)
  let insertAt = withoutActive.length;
  for (let i = withoutActive.length - 1; i >= 0; i -= 1) {
    if (getColumn(withoutActive[i]) === toCol) {
      insertAt = i + 1;
      break;
    }
  }
  const nextItems = [...withoutActive];
  nextItems.splice(insertAt, 0, updatedActive);
  return { nextItems, moved: true, fromCol, toCol };
}

/**
 * Empty columns collapse into a slim vertical tube unless the column is the active
 * drag's origin (keeping the board layout stable under the pointer until drop).
 */
export function isKanbanColumnCollapsedEmpty<Col extends string>(params: {
  columnId: Col;
  visibleCount: number;
  activeDragStartColumn: Col | null;
}): boolean {
  const { columnId, visibleCount, activeDragStartColumn } = params;
  return visibleCount === 0 && columnId !== activeDragStartColumn;
}

/**
 * During drag-over, immediately reorder/move into populated columns so sortable cards
 * make room, while deferring drops into empty columns until drag-end so the empty tube
 * can smoothly expand on hover/keyboard focus without collapsing or shifting neighbors.
 */
export function shouldDragOverCrossColumnMove<Item extends { id: string }, Col extends string>(params: {
  items: readonly Item[];
  activeId: string;
  overId: string;
  columns: readonly Col[];
  getColumn: (item: Item) => Col;
}): boolean {
  const { items, activeId, overId, columns, getColumn } = params;
  const activeItem = items.find((item) => item.id === activeId);
  if (!activeItem) return false;

  const target = resolveKanbanTarget(items, getColumn, columns, overId);
  if (!target || getColumn(activeItem) === target.column) return false;

  return items.some((item) => getColumn(item) === target.column);
}


export function getTaskKanbanColumn(
  task: Pick<CrmTask, 'isOverdue' | 'isToday'>
): TaskKanbanColumn {
  if (task.isOverdue) return 'overdue';
  if (task.isToday) return 'today';
  return 'upcoming';
}

export function applyTaskKanbanColumn(
  task: CrmTask,
  targetCol: TaskKanbanColumn
): CrmTask {
  if (targetCol === 'overdue') {
    return {
      ...task,
      isOverdue: true,
      isToday: false,
      dueLabel: task.dueLabel.startsWith('вчора') ? task.dueLabel : 'вчора, 18:00',
    };
  }
  if (targetCol === 'today') {
    return {
      ...task,
      isOverdue: false,
      isToday: true,
      dueLabel: task.dueLabel.startsWith('сьогодні') ? task.dueLabel : 'сьогодні, 17:00',
    };
  }
  return {
    ...task,
    isOverdue: false,
    isToday: false,
    dueLabel: task.dueLabel.startsWith('завтра') ? task.dueLabel : 'завтра, 12:00',
  };
}

export const KANBAN_SCREEN_READER_INSTRUCTIONS: ScreenReaderInstructions = {
  draggable:
    'Щоб підняти картку канбану, натисніть Пробіл. Під час перетягування використовуйте клавіші зі стрілками для переміщення між колонками чи позиціями. Натисніть Пробіл, щоб опустити картку, або Escape, щоб скасувати.',
};

export function createKanbanAnnouncements(params: {
  getItemLabel: (id: string) => string;
  getColumnLabel: (colId: string) => string;
  resolveColumnForId: (id: string) => string | null;
}): Announcements {
  const { getItemLabel, getColumnLabel, resolveColumnForId } = params;

  return {
    onDragStart({ active }) {
      const colId = resolveColumnForId(String(active.id));
      const colSuffix = colId ? ` з колонки «${getColumnLabel(colId)}»` : '';
      return `Піднято картку ${getItemLabel(String(active.id))}${colSuffix}.`;
    },
    onDragOver({ active, over }) {
      if (!over) {
        return `Картка ${getItemLabel(String(active.id))} не над зоною скидання.`;
      }
      const colId = resolveColumnForId(String(over.id));
      if (colId) {
        return `Картка ${getItemLabel(String(active.id))} переміщена над колонкою «${getColumnLabel(colId)}».`;
      }
      return `Картка ${getItemLabel(String(active.id))} над ${getItemLabel(String(over.id))}.`;
    },
    onDragEnd({ active, over }) {
      if (!over) {
        return `Переміщення картки ${getItemLabel(String(active.id))} скасовано.`;
      }
      const colId = resolveColumnForId(String(over.id));
      if (colId) {
        return `Картку ${getItemLabel(String(active.id))} переміщено в колонку «${getColumnLabel(colId)}».`;
      }
      return `Картку ${getItemLabel(String(active.id))} опустили.`;
    },
    onDragCancel({ active }) {
      return `Переміщення картки ${getItemLabel(String(active.id))} скасовано.`;
    },
  };
}
