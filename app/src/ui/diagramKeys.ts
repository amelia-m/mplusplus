/**
 * Keys that act on the diagram (design review 2026-12-15, finding 13):
 * Escape clears the selection, the arrow keys nudge the selected boxes
 * (Shift for a larger step), and Ctrl or Cmd+A selects every box. Pure so it
 * can be tested without a DOM; `main.ts` passes the event and its target,
 * and applies the action (a nudge is one undo entry per press).
 */
import { isTextEntry, type TextEntryTarget } from './textEntry.js';

/** How far one arrow press moves the selection, in diagram units; Shift multiplies it. */
export const NUDGE_STEP = 1;
export const NUDGE_SHIFT_STEP = 10;

export type DiagramKeyAction =
  | { kind: 'clear-selection' }
  | { kind: 'nudge'; dx: number; dy: number }
  | { kind: 'select-all' }
  | { kind: 'none' };

export interface DiagramKeyEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

const NONE: DiagramKeyAction = { kind: 'none' };

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Form controls that use the arrow keys themselves (a slider, a select, a number box). */
function ownsArrows(target: TextEntryTarget): boolean {
  if (isTextEntry(target)) return true;
  const tag = target.tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
}

/** How many boxes and edges are selected. */
export interface SelectionCount {
  nodes: number;
  edges: number;
}

/**
 * What a keydown does to the diagram. Escape needs a selection of any kind,
 * the arrows a selected box (they move boxes). A focused text field keeps
 * Escape and Ctrl+A for itself, and any form control keeps the arrows; Alt
 * combinations are left alone.
 */
export function classifyDiagramKey(e: DiagramKeyEvent, target: TextEntryTarget | null, selected: SelectionCount): DiagramKeyAction {
  if (e.altKey) return NONE;
  const text = target !== null && isTextEntry(target);
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'a') {
    return text ? NONE : { kind: 'select-all' };
  }
  if (e.ctrlKey || e.metaKey) return NONE;
  if (e.key === 'Escape') return !text && selected.nodes + selected.edges > 0 ? { kind: 'clear-selection' } : NONE;
  const arrow = ARROWS[e.key];
  if (arrow && selected.nodes > 0 && !(target && ownsArrows(target))) {
    const step = e.shiftKey ? NUDGE_SHIFT_STEP : NUDGE_STEP;
    return { kind: 'nudge', dx: arrow[0] * step, dy: arrow[1] * step };
  }
  return NONE;
}

/**
 * The positions of `ids` moved by `dx`, `dy`: the update a nudge writes.
 * Ids with no position (not drawn) are left out.
 */
export function nudgePositions<P extends { x: number; y: number }>(
  positions: Record<string, P>,
  ids: Iterable<string>,
  dx: number,
  dy: number,
): Record<string, P> {
  const updates: Record<string, P> = {};
  for (const id of ids) {
    const p = positions[id];
    if (p) updates[id] = { ...p, x: p.x + dx, y: p.y + dy };
  }
  return updates;
}

/**
 * The canvas's accessible name: what it shows, for a screen reader, since
 * the diagram itself is drawn, not text it can walk.
 */
export function diagramDescription(fileName: string | null, variables: number, paths: number): string {
  if (fileName === null) return 'Diagram canvas: no diagram open';
  const v = variables === 1 ? '1 variable' : `${variables} variables`;
  const p = paths === 1 ? '1 path' : `${paths} paths`;
  return `Diagram of ${fileName}: ${v}, ${p}`;
}
