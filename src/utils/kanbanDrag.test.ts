import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNextScrollLeft,
  hasExceededDragThreshold,
  KANBAN_DRAG_THRESHOLD_PX,
  shouldAllowKanbanDragStart,
} from './kanbanDrag';

test('shouldAllowKanbanDragStart permits only left mouse button outside native inputs', () => {
  assert.equal(shouldAllowKanbanDragStart({ button: 0, tagName: 'DIV' }), true);
  assert.equal(shouldAllowKanbanDragStart({ button: 0, tagName: 'BUTTON' }), true);
  assert.equal(shouldAllowKanbanDragStart({ button: 1, tagName: 'DIV' }), false);
  assert.equal(shouldAllowKanbanDragStart({ button: 2, tagName: 'DIV' }), false);
  assert.equal(shouldAllowKanbanDragStart({ button: 0, tagName: 'SELECT' }), false);
  assert.equal(shouldAllowKanbanDragStart({ button: 0, tagName: 'INPUT' }), false);
  assert.equal(shouldAllowKanbanDragStart({ button: 0, tagName: 'TEXTAREA' }), false);
  assert.equal(
    shouldAllowKanbanDragStart({ button: 0, tagName: 'DIV', hasNoDragAncestor: true }),
    false
  );
});

test('hasExceededDragThreshold preserves normal clicks under threshold', () => {
  assert.equal(hasExceededDragThreshold(100, 100), false);
  assert.equal(hasExceededDragThreshold(100, 105), false);
  assert.equal(hasExceededDragThreshold(100, 100 + KANBAN_DRAG_THRESHOLD_PX), true);
  assert.equal(hasExceededDragThreshold(100, 90), true);
});

test('computeNextScrollLeft translates left-drag delta into clamped horizontal scrollLeft', () => {
  // Dragging cursor left by 120px advances scrollLeft right by 120px
  assert.equal(computeNextScrollLeft(0, 300, 180, 600), 120);
  // Dragging cursor right by 80px pulls scrollLeft left by 80px
  assert.equal(computeNextScrollLeft(200, 300, 380, 600), 120);
  // Clamps to 0 and maxScrollLeft
  assert.equal(computeNextScrollLeft(50, 300, 500, 600), 0);
  assert.equal(computeNextScrollLeft(500, 300, 50, 600), 600);
});
