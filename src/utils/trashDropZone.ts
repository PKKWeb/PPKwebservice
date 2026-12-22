import { useEffect, useState } from 'react';
import type { DragEndEvent, DragMoveEvent } from '@dnd-kit/core';

let trashButtonEl: HTMLElement | null = null;
let dragHoverActive = false;
let dragActiveAny = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const fn of listeners) fn();
}

export function registerTrashDropButton(el: HTMLElement | null): void {
  trashButtonEl = el;
}

export function setKanbanDragState(active: boolean, overTrash: boolean): void {
  if (dragActiveAny === active && dragHoverActive === overTrash) return;
  dragActiveAny = active;
  dragHoverActive = overTrash;
  emit();
}

export function useTrashDropState(): { isDraggingCard: boolean; isOverTrash: boolean } {
  const [state, setState] = useState(() => ({
    isDraggingCard: dragActiveAny,
    isOverTrash: dragHoverActive,
  }));

  useEffect(() => {
    const sync = () =>
      setState({
        isDraggingCard: dragActiveAny,
        isOverTrash: dragHoverActive,
      });
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);

  return state;
}

export function extractDragPointerCoords(
  event: DragMoveEvent | DragEndEvent
): { x: number; y: number } | null {
  const activator = event.activatorEvent as MouseEvent | TouchEvent | PointerEvent | null;
  if (!activator) return null;

  let startX = 0;
  let startY = 0;

  if ('clientX' in activator && typeof activator.clientX === 'number') {
    startX = activator.clientX;
    startY = activator.clientY;
  } else if ('touches' in activator && activator.touches.length > 0) {
    startX = activator.touches[0].clientX;
    startY = activator.touches[0].clientY;
  } else if ('changedTouches' in activator && activator.changedTouches.length > 0) {
    startX = activator.changedTouches[0].clientX;
    startY = activator.changedTouches[0].clientY;
  } else {
    return null;
  }

  return {
    x: startX + (event.delta?.x ?? 0),
    y: startY + (event.delta?.y ?? 0),
  };
}

export function isPointOverTrashButton(
  coords: { x: number; y: number } | null,
  paddingPx = 12
): boolean {
  if (!coords || !trashButtonEl) return false;
  const rect = trashButtonEl.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;
  return (
    coords.x >= rect.left - paddingPx &&
    coords.x <= rect.right + paddingPx &&
    coords.y >= rect.top - paddingPx &&
    coords.y <= rect.bottom + paddingPx
  );
}

export function checkEventOverTrash(event: DragMoveEvent | DragEndEvent): boolean {
  return isPointOverTrashButton(extractDragPointerCoords(event));
}
