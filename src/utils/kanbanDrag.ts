export const KANBAN_DRAG_THRESHOLD_PX = 6;

const BLOCKED_DRAG_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'LABEL']);

export interface KanbanDragStartInput {
  button: number;
  tagName?: string | null;
  hasNoDragAncestor?: boolean;
}

export function shouldAllowKanbanDragStart({
  button,
  tagName,
  hasNoDragAncestor = false,
}: KanbanDragStartInput): boolean {
  if (button !== 0) return false;
  if (hasNoDragAncestor) return false;
  if (tagName && BLOCKED_DRAG_TAGS.has(tagName.toUpperCase())) return false;
  return true;
}

export function hasExceededDragThreshold(
  startX: number,
  currentX: number,
  thresholdPx: number = KANBAN_DRAG_THRESHOLD_PX
): boolean {
  return Math.abs(currentX - startX) >= thresholdPx;
}

export function computeNextScrollLeft(
  startScrollLeft: number,
  startX: number,
  currentX: number,
  maxScrollLeft?: number
): number {
  const deltaX = currentX - startX;
  const rawNext = startScrollLeft - deltaX;
  if (typeof maxScrollLeft === 'number' && Number.isFinite(maxScrollLeft)) {
    return Math.max(0, Math.min(Math.max(0, maxScrollLeft), rawNext));
  }
  return Math.max(0, rawNext);
}
