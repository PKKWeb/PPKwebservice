import React, { useMemo } from 'react';
import {
  closestCorners,
  defaultDropAnimationSideEffects,
  KeyboardCode,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DropAnimation,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import {
  KANBAN_COLUMN_PREFIX,
  toColumnDroppableId,
} from '../utils/kanbanDnd';

function isInteractiveDndTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      '[data-no-dnd="true"], select, option, input, textarea, [contenteditable="true"]'
    )
  );
}

export class SmartMouseSensor extends MouseSensor {
  static activators = [
    {
      eventName: 'onMouseDown' as const,
      handler: ({ nativeEvent }: React.MouseEvent) => {
        if (nativeEvent.button !== 0) return false;
        return !isInteractiveDndTarget(nativeEvent.target);
      },
    },
  ];
}

export class SmartTouchSensor extends TouchSensor {
  static activators = [
    {
      eventName: 'onTouchStart' as const,
      handler: ({ nativeEvent }: React.TouchEvent) => {
        if (nativeEvent.touches.length > 1) return false;
        return !isInteractiveDndTarget(nativeEvent.target);
      },
    },
  ];
}

export const KANBAN_AUTO_SCROLL_CONFIG = {
  threshold: { x: 0.18, y: 0.15 },
  acceleration: 12,
  interval: 8,
};

export const KANBAN_DROP_ANIMATION: DropAnimation = {
  duration: 240,
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: {
        opacity: '0.38',
      },
    },
  }),
};

export function useKanbanSensors() {
  return useSensors(
    useSensor(SmartMouseSensor, {
      activationConstraint: {
        distance: 6,
      },
    }),
    useSensor(SmartTouchSensor, {
      activationConstraint: {
        delay: 160,
        tolerance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: {
        start: [KeyboardCode.Space],
        cancel: [KeyboardCode.Esc],
        end: [KeyboardCode.Space],
      },
    })
  );
}

/**
 * Multi-container collision detection tuned for Kanban boards:
 * 1) Uses pointerWithin when dragging with mouse/touch so collapsed or sparse columns
 *    respond immediately, while resolving to closest card inside a populated column.
 * 2) Falls back to rectIntersection -> closestCorners for keyboard dragging.
 */
export const kanbanCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  const candidateCollisions =
    pointerCollisions.length > 0 ? pointerCollisions : rectIntersection(args);

  if (candidateCollisions.length > 0) {
    // Prefer card targets over container targets if pointer is directly over a card
    const cardHits = candidateCollisions.filter(
      (c) => !String(c.id).startsWith(KANBAN_COLUMN_PREFIX)
    );
    if (cardHits.length > 0) {
      return cardHits;
    }

    // Over a column container: check if closestCorners picks a card inside that same column
    const colHit = candidateCollisions[0];
    const colDroppable = args.droppableContainers.find((d) => d.id === colHit.id);
    const colItemIds = (colDroppable?.data.current?.itemIds as string[] | undefined) ?? [];

    if (colItemIds.length > 0) {
      const itemIdSet = new Set(colItemIds);
      const scopedContainers = args.droppableContainers.filter((d) =>
        itemIdSet.has(String(d.id))
      );
      if (scopedContainers.length > 0) {
        const innerHits = closestCorners({
          ...args,
          droppableContainers: scopedContainers,
        });
        if (innerHits.length > 0) {
          return innerHits;
        }
      }
    }

    return candidateCollisions;
  }

  return closestCorners(args);
};

interface DroppableKanbanColumnProps {
  columnId: string;
  itemIds: string[];
  className?: string;
  overClassName?: string;
  children: React.ReactNode;
  'data-testid'?: string;
}

export const DroppableKanbanColumn: React.FC<DroppableKanbanColumnProps> = ({
  columnId,
  itemIds,
  className = '',
  overClassName = 'ring-2 ring-[#1FA4DC]/75 bg-[#DFF2FC]/35 dark:bg-[#1FA4DC]/15',
  children,
  'data-testid': dataTestId,
}) => {
  const { setNodeRef, isOver } = useDroppable({
    id: toColumnDroppableId(columnId),
    data: {
      type: 'column',
      columnId,
      itemIds,
    },
  });

  return (
    <div
      ref={setNodeRef}
      data-testid={dataTestId}
      data-kanban-column={columnId}
      data-kanban-over={isOver ? 'true' : 'false'}
      className={`transition-all duration-200 ${className} ${isOver ? overClassName : ''}`}
    >
      {children}
    </div>
  );
};

interface SortableKanbanCardProps {
  id: string;
  columnId: string;
  ariaLabel: string;
  onActivate?: () => void;
  className?: string;
  draggingClassName?: string;
  children: (ctx: { isDragging: boolean }) => React.ReactNode;
  'data-testid'?: string;
}

export const SortableKanbanCard: React.FC<SortableKanbanCardProps> = ({
  id,
  columnId,
  ariaLabel,
  onActivate,
  className = '',
  draggingClassName = 'opacity-35 scale-[0.98] ring-2 ring-dashed ring-[#1FA4DC]/70',
  children,
  'data-testid': dataTestId,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id,
    data: {
      type: 'card',
      columnId,
    },
  });

  const style: React.CSSProperties = useMemo(
    () => ({
      transform: CSS.Transform.toString(transform),
      transition:
        transition ?? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease',
    }),
    [transform, transition]
  );

  const handleKeyDown: React.KeyboardEventHandler<HTMLDivElement> = (e) => {
    listeners?.onKeyDown?.(e);
    if (
      onActivate &&
      e.key === 'Enter' &&
      !e.defaultPrevented &&
      !isInteractiveDndTarget(e.target)
    ) {
      e.preventDefault();
      onActivate();
    }
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-no-kanban-drag="true"
      data-testid={dataTestId ?? `kanban-card-${id}`}
      data-dragging={isDragging ? 'true' : 'false'}
      {...attributes}
      {...listeners}
      onKeyDown={handleKeyDown}
      onClick={(e) => {
        if (!onActivate) return;
        if (isDragging) return;
        if (isInteractiveDndTarget(e.target)) return;
        onActivate();
      }}
      aria-label={ariaLabel}
      aria-roledescription="Картка канбану для перетягування"
      className={`touch-manipulation select-none focus-visible:outline-2 focus-visible:outline-[#1FA4DC] focus-visible:outline-offset-2 ${className} ${
        isDragging ? draggingClassName : ''
      }`}
    >
      {children({ isDragging })}
    </div>
  );
};

export const KanbanGripBadge: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span
    aria-hidden="true"
    className={`inline-flex items-center justify-center w-5 h-5 rounded-md text-[#8A91A3]/75 dark:text-[#A8B7CE]/75 group-hover:text-[#12141A] dark:group-hover:text-white transition-colors shrink-0 ${className}`}
  >
    <GripVertical className="w-3.5 h-3.5" />
  </span>
);
