import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeNextScrollLeft,
  hasExceededDragThreshold,
  shouldAllowKanbanDragStart,
} from '../utils/kanbanDrag';

export function useKanbanDragScroll<T extends HTMLElement = HTMLDivElement>() {
  const containerRef = useRef<T | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const dragSessionRef = useRef<{
    active: boolean;
    startX: number;
    startScrollLeft: number;
    hasDragged: boolean;
  }>({
    active: false,
    startX: 0,
    startScrollLeft: 0,
    hasDragged: false,
  });

  const suppressNextClickRef = useRef(false);

  const finishDrag = useCallback(() => {
    const session = dragSessionRef.current;
    if (!session.active) return;

    const didDrag = session.hasDragged;
    session.active = false;
    session.hasDragged = false;
    setIsDragging(false);

    if (didDrag) {
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 60);
    }
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const session = dragSessionRef.current;
      const el = containerRef.current;
      if (!session.active || !el) return;

      // Stop if left mouse button was released outside viewport
      if ((e.buttons & 1) !== 1) {
        finishDrag();
        return;
      }

      if (!session.hasDragged) {
        if (!hasExceededDragThreshold(session.startX, e.clientX)) {
          return;
        }
        session.hasDragged = true;
        setIsDragging(true);
        window.getSelection()?.removeAllRanges();
      }

      e.preventDefault();
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      el.scrollLeft = computeNextScrollLeft(
        session.startScrollLeft,
        session.startX,
        e.clientX,
        maxScroll
      );
    };

    const handleMouseUp = () => {
      finishDrag();
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: false });
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('blur', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('blur', handleMouseUp);
    };
  }, [finishDrag]);

  const onMouseDown = useCallback((e: React.MouseEvent<T>) => {
    const target = e.target as HTMLElement | null;
    const hasNoDragAncestor = Boolean(
      target?.closest('[data-no-kanban-drag], [contenteditable="true"], select, option, input, textarea')
    );

    if (
      !shouldAllowKanbanDragStart({
        button: e.button,
        tagName: target?.tagName,
        hasNoDragAncestor,
      })
    ) {
      return;
    }

    const el = containerRef.current;
    if (!el) return;

    suppressNextClickRef.current = false;
    dragSessionRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      hasDragged: false,
    };
  }, []);

  const onClickCapture = useCallback((e: React.MouseEvent<T>) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      e.preventDefault();
      e.stopPropagation();
    }
  }, []);

  const dragProps = {
    ref: containerRef,
    onMouseDown,
    onClickCapture,
    'data-kanban-dragging': isDragging ? 'true' : 'false',
  };

  const dragCursorClass = isDragging
    ? 'cursor-grabbing [&_*]:!cursor-grabbing select-none'
    : 'cursor-grab';

  return {
    containerRef,
    isDragging,
    dragProps,
    dragCursorClass,
  };
}
