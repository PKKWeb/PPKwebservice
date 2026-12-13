import React, { useEffect, useMemo, useState } from 'react';
import {
  closestCorners,
  defaultDropAnimationSideEffects,
  KeyboardCode,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useDndContext,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DropAnimation,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDownToLine, GripVertical } from 'lucide-react';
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

export const KANBAN_MEASURING_CONFIG = {
  droppable: {
    strategy: MeasuringStrategy.Always,
  },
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

/**
 * Custom keyboard coordinate getter for horizontal Kanban boards:
 * - ArrowLeft / ArrowRight step deterministically column-by-column (including slim
 *   collapsed empty tubes!) using live DOM geometry so expanding/collapsing tubes
 *   never trap or skip focus.
 * - ArrowUp / ArrowDown delegate to sortableKeyboardCoordinates within the column.
 */
export const kanbanKeyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
  const {
    context: { active, collisionRect, droppableRects, droppableContainers, over },
  } = args;

  if (event.code === KeyboardCode.Left || event.code === KeyboardCode.Right) {
    event.preventDefault();
    if (!active || !collisionRect) return undefined;

    const overId = over ? String(over.id) : String(active.id);
    const overContainer = droppableContainers.get(overId);
    const currentColId: string | undefined =
      (overContainer?.data.current?.columnId as string | undefined) ??
      (active.data.current?.columnId as string | undefined);

    const currentColDroppableId = currentColId
      ? toColumnDroppableId(currentColId)
      : null;
    const currentColEntry = currentColDroppableId
      ? droppableContainers.get(currentColDroppableId)
      : undefined;
    const anchorRect =
      currentColEntry?.node.current?.getBoundingClientRect() ??
      (currentColDroppableId ? droppableRects.get(currentColDroppableId) : undefined) ??
      collisionRect;

    const isRight = event.code === KeyboardCode.Right;
    const anchorCenterX = (anchorRect.left + anchorRect.right) / 2;

    const candidateColumns: Array<{
      id: string;
      rect: { left: number; top: number; right: number; width: number; height: number };
      distance: number;
    }> = [];

    droppableContainers.getEnabled().forEach((entry) => {
      if (!entry || entry.disabled) return;
      if (entry.data.current?.type !== 'column') return;
      const colId = entry.data.current?.columnId as string | undefined;
      if (colId && colId === currentColId) return;

      const liveRect =
        entry.node.current?.getBoundingClientRect() ?? droppableRects.get(entry.id);
      if (!liveRect) return;

      const targetCenterX = (liveRect.left + liveRect.right) / 2;

      if (isRight && targetCenterX > anchorCenterX + 4) {
        candidateColumns.push({
          id: String(entry.id),
          rect: liveRect,
          distance: liveRect.left - anchorRect.left,
        });
      } else if (!isRight && targetCenterX < anchorCenterX - 4) {
        candidateColumns.push({
          id: String(entry.id),
          rect: liveRect,
          distance: anchorRect.left - liveRect.left,
        });
      }
    });

    if (candidateColumns.length === 0) {
      return undefined;
    }

    candidateColumns.sort((a, b) => a.distance - b.distance);
    const targetCol = candidateColumns[0];

    const targetEntry = droppableContainers.get(targetCol.id);
    const targetItemIds =
      (targetEntry?.data.current?.itemIds as string[] | undefined) ?? [];

    if (targetItemIds.length > 0) {
      const firstCardEntry = droppableContainers.get(targetItemIds[0]);
      const firstCardRect =
        firstCardEntry?.node.current?.getBoundingClientRect() ??
        droppableRects.get(targetItemIds[0]);
      if (firstCardRect) {
        return {
          x: firstCardRect.left,
          y: firstCardRect.top,
        };
      }
    }

    return {
      x: targetCol.rect.left,
      y: targetCol.rect.top,
    };
  }

  return sortableKeyboardCoordinates(event, args);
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
      coordinateGetter: kanbanKeyboardCoordinates,
      keyboardCodes: {
        start: [KeyboardCode.Space],
        cancel: [KeyboardCode.Esc],
        end: [KeyboardCode.Space],
      },
    })
  );
}

/**
 * Multi-container collision detection tuned for Kanban boards with collapsible empty tubes:
 * 1) For pointer/touch: uses pointerWithin so even a 54px collapsed tube expands on exact hover.
 * 2) For keyboard (pointerCoordinates === null): probes the top-left anchor of collisionRect
 *    against column droppables first so wide cards don't accidentally collide past an empty tube
 *    into a neighbor column two slots away.
 */
export const kanbanCollisionDetection: CollisionDetection = (args) => {
  if (!args.pointerCoordinates) {
    const columnContainers = args.droppableContainers.filter((d) =>
      String(d.id).startsWith(KANBAN_COLUMN_PREFIX)
    );
    const probePoint = {
      x: args.collisionRect.left + 12,
      y: args.collisionRect.top + 12,
    };
    const columnHits = pointerWithin({
      ...args,
      droppableContainers: columnContainers,
      pointerCoordinates: probePoint,
    });

    if (columnHits.length > 0) {
      const colHit = columnHits[0];
      const colDroppable = args.droppableContainers.find((d) => d.id === colHit.id);
      const colItemIds = (colDroppable?.data.current?.itemIds as string[] | undefined) ?? [];

      if (colItemIds.length === 0) {
        return [colHit];
      }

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

      return [colHit];
    }

    const rectHits = rectIntersection(args);
    return rectHits.length > 0 ? rectHits : closestCorners(args);
  }

  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) {
    const cardHits = pointerCollisions.filter(
      (c) => !String(c.id).startsWith(KANBAN_COLUMN_PREFIX)
    );
    if (cardHits.length > 0) {
      return cardHits;
    }

    const colHit = pointerCollisions[0];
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

    return pointerCollisions;
  }

  // If the pointer is inside a narrow inter-column gap within the board bounds,
  // return [] instead of falling back to wide-card rectIntersection (which would
  // prematurely jump past an adjacent 54px empty tube to a wider populated column).
  const columnContainers = args.droppableContainers.filter((d) =>
    String(d.id).startsWith(KANBAN_COLUMN_PREFIX)
  );
  if (columnContainers.length > 0) {
    let minLeft = Infinity;
    let maxRight = -Infinity;
    let minTop = Infinity;
    let maxBottom = -Infinity;
    for (const col of columnContainers) {
      const rect = args.droppableRects.get(col.id) ?? col.rect.current;
      if (!rect) continue;
      if (rect.left < minLeft) minLeft = rect.left;
      if (rect.right > maxRight) maxRight = rect.right;
      if (rect.top < minTop) minTop = rect.top;
      if (rect.bottom > maxBottom) maxBottom = rect.bottom;
    }
    const { x, y } = args.pointerCoordinates;
    if (x >= minLeft && x <= maxRight && y >= minTop && y <= maxBottom) {
      return [];
    }
  }

  return closestCorners(args);
};

interface DroppableKanbanColumnProps {
  columnId: string;
  itemIds: string[];
  title?: string;
  dotColor?: string;
  subHeaderText?: string;
  isEmptyCollapsed?: boolean;
  expandedWidthClass?: string;
  collapsedWidthClass?: string;
  collapsedClassName?: string;
  className?: string;
  overClassName?: string;
  children?: React.ReactNode;
  'data-testid'?: string;
}

export const DroppableKanbanColumn: React.FC<DroppableKanbanColumnProps> = ({
  columnId,
  itemIds,
  title,
  dotColor,
  subHeaderText,
  isEmptyCollapsed = false,
  expandedWidthClass = 'w-[285px]',
  collapsedWidthClass = 'w-[54px]',
  collapsedClassName = 'glass-card',
  className = '',
  overClassName = 'ring-2 ring-[#1FA4DC]/75 bg-[#DFF2FC]/35 dark:bg-[#1FA4DC]/15',
  children,
  'data-testid': dataTestId,
}) => {
  const droppableId = toColumnDroppableId(columnId);
  const { setNodeRef, isOver } = useDroppable({
    id: droppableId,
    data: {
      type: 'column',
      columnId,
      itemIds,
    },
  });
  const { active, over, measureDroppableContainers } = useDndContext();

  const isDirectlyOver = Boolean(
    isOver || (over && String(over.id) === droppableId)
  );
  const [stickyExpanded, setStickyExpanded] = useState(false);

  useEffect(() => {
    if (!active || !isEmptyCollapsed) {
      setStickyExpanded(false);
      return;
    }
    if (isDirectlyOver) {
      setStickyExpanded(true);
      return;
    }
    if (over && String(over.id) !== droppableId) {
      setStickyExpanded(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setStickyExpanded(false);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [active, over, isEmptyCollapsed, isDirectlyOver, droppableId]);

  const showExpandedEmpty = isEmptyCollapsed && (isDirectlyOver || stickyExpanded);
  const showCollapsedTube = isEmptyCollapsed && !showExpandedEmpty;

  useEffect(() => {
    if (!active) return;
    const rafId = requestAnimationFrame(() => {
      measureDroppableContainers([]);
    });
    return () => cancelAnimationFrame(rafId);
  }, [active, showExpandedEmpty, isEmptyCollapsed, measureDroppableContainers]);

  const containerStateClass = showCollapsedTube
    ? `${collapsedClassName} ${collapsedWidthClass} rounded-[27px] shrink-0 py-4 px-1.5 flex flex-col items-center justify-start gap-4 overflow-hidden`
    : showExpandedEmpty
    ? `${collapsedClassName} ${expandedWidthClass} rounded-[24px] shrink-0 p-3 flex flex-col gap-2.5 overflow-hidden ring-2 ring-[#1FA4DC] bg-[#DFF2FC]/70 dark:bg-[#1FA4DC]/20 shadow-[0_14px_34px_-10px_rgba(31,164,220,0.42)]`
    : `${className} ${isDirectlyOver ? overClassName : ''}`;

  return (
    <div
      ref={setNodeRef}
      data-testid={dataTestId}
      data-kanban-column={columnId}
      data-kanban-over={isDirectlyOver ? 'true' : 'false'}
      data-collapsed={showCollapsedTube ? 'true' : 'false'}
      data-expanded-empty={showExpandedEmpty ? 'true' : 'false'}
      onTransitionEnd={(e) => {
        if (active && e.target === e.currentTarget && e.propertyName === 'width') {
          measureDroppableContainers([]);
        }
      }}
      className={`transition-[width,border-radius,padding,background-color,box-shadow,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${containerStateClass}`}
    >
      {showCollapsedTube ? (
        <div
          data-testid={`kanban-col-tube-${columnId}`}
          className="flex flex-col items-center justify-start gap-4 w-full"
        >
          <span className="w-6 h-6 rounded-full bg-white/85 dark:bg-white/15 border border-black/10 dark:border-white/15 text-[11px] font-semibold leading-none text-[#8A91A3] dark:text-[#C8D4E6] inline-flex items-center justify-center shrink-0 tabular-nums">
            0
          </span>
          <div className="flex items-center gap-2 [writing-mode:vertical-rl] rotate-180 text-[12.5px] font-medium text-[#5D6475] dark:text-[#C8D4E6] whitespace-nowrap py-2 select-none">
            <span>{title ?? columnId}</span>
            {dotColor && (
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: dotColor }}
              />
            )}
          </div>
        </div>
      ) : showExpandedEmpty ? (
        <div
          data-testid={`kanban-col-expanded-preview-${columnId}`}
          className="w-full min-w-[228px] flex-1 flex flex-col gap-2.5 animate-[kanbanExpandFade_220ms_cubic-bezier(0.22,1,0.36,1)]"
        >
          <div className="px-1.5 pt-1 pb-0.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {dotColor && (
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: dotColor }}
                  />
                )}
                <span className="text-[13.5px] font-semibold text-[#12141A] dark:text-white truncate">
                  {title ?? columnId}
                </span>
              </div>
              <span className="w-6 h-6 rounded-full bg-[#1FA4DC] text-white text-[11.5px] font-semibold leading-none inline-flex items-center justify-center shrink-0 tabular-nums">
                0
              </span>
            </div>
            {subHeaderText && (
              <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9] mt-0.5 tabular-nums truncate">
                {subHeaderText}
              </div>
            )}
          </div>

          <div className="flex-1 min-h-[160px] rounded-[16px] border-2 border-dashed border-[#1FA4DC]/75 bg-white/65 dark:bg-white/10 p-4 flex flex-col items-center justify-center gap-2 text-center">
            <div className="w-9 h-9 rounded-full bg-[#1FA4DC]/15 text-[#004B9B] dark:text-[#8CD9FA] inline-flex items-center justify-center">
              <ArrowDownToLine className="w-4 h-4 animate-bounce" />
            </div>
            <span className="text-[12.5px] font-semibold text-[#12141A] dark:text-white">
              Перенести в «{title ?? columnId}»
            </span>
            <span className="text-[11px] text-[#5D6475] dark:text-[#B8C5D9]">
              Відпустіть картку, щоб додати
            </span>
          </div>
        </div>
      ) : (
        children
      )}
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
