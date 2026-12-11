/**
 * Toolbar align and distribute actions on the selected nodes. The geometry
 * is in pure functions (`alignUpdates`, `distributeUpdates`) that return
 * only the nodes that move; the actions write them in one
 * `setNodePositions` call, so each is one undo entry, and one that moves
 * nothing writes nothing. Like Arrange (`arrange.ts`), they wait out a drag
 * or slider scrub in progress.
 */
import { isGestureActive } from '../state/gesture.js';
import { useStore, type NodePosition } from '../state/store.js';
import { setOwn } from '../state/valueEqual.js';

export type AlignMode = 'left' | 'right' | 'top' | 'bottom' | 'centerX' | 'centerY';
export type DistributeMode = 'horizontal' | 'vertical';

/** A selected node and its box. */
export interface AlignItem {
  id: string;
  p: NodePosition;
}

/**
 * The selected nodes that have a position, in selection order. Looked up by
 * own property only, so a variable named like an `Object.prototype` member
 * (`constructor`) without a position is skipped, not read as a box.
 */
export function selectedBoxes(
  selection: Iterable<string>,
  positions: Readonly<Record<string, NodePosition>>,
): AlignItem[] {
  const out: AlignItem[] = [];
  for (const id of selection) {
    if (Object.hasOwn(positions, id)) out.push({ id, p: positions[id] });
  }
  return out;
}

/**
 * Whether `next` differs from `cur` by more than rounding: averaging
 * fractional coordinates can land a node already in place one unit in the
 * last place away, which must not count as a move (it would add an undo
 * entry that changes nothing visible).
 */
function moves(cur: number, next: number): boolean {
  return Math.abs(next - cur) > 1e-9 * Math.max(1, Math.abs(cur), Math.abs(next));
}

/** `updates` with `it` moved to `x` / `y`, when that is a move. */
function place(updates: Record<string, NodePosition>, it: AlignItem, x: number, y: number): void {
  // setOwn, not `updates[id] =`: an id of `__proto__` would set the prototype.
  if (moves(it.p.x, x) || moves(it.p.y, y)) setOwn(updates, it.id, { ...it.p, x, y });
}

/**
 * New positions aligning `items` along `mode`: left, right, top or bottom
 * edges to the outermost one, or centers to their average. Only the nodes
 * that move are returned. Fewer than 2 items: nothing moves.
 */
export function alignUpdates(items: readonly AlignItem[], mode: AlignMode): Record<string, NodePosition> {
  const updates: Record<string, NodePosition> = {};
  if (items.length < 2) return updates;
  const xs = items.map((it) => it.p.x);
  const ys = items.map((it) => it.p.y);
  const rights = items.map((it) => it.p.x + it.p.width);
  const bottoms = items.map((it) => it.p.y + it.p.height);
  const mean = (vs: number[]): number => vs.reduce((a, b) => a + b, 0) / vs.length;
  switch (mode) {
    case 'left': {
      const x = Math.min(...xs);
      for (const it of items) place(updates, it, x, it.p.y);
      break;
    }
    case 'right': {
      const x = Math.max(...rights);
      for (const it of items) place(updates, it, x - it.p.width, it.p.y);
      break;
    }
    case 'top': {
      const y = Math.min(...ys);
      for (const it of items) place(updates, it, it.p.x, y);
      break;
    }
    case 'bottom': {
      const y = Math.max(...bottoms);
      for (const it of items) place(updates, it, it.p.x, y - it.p.height);
      break;
    }
    case 'centerX': {
      const cx = mean(items.map((it) => it.p.x + it.p.width / 2));
      for (const it of items) place(updates, it, cx - it.p.width / 2, it.p.y);
      break;
    }
    case 'centerY': {
      const cy = mean(items.map((it) => it.p.y + it.p.height / 2));
      for (const it of items) place(updates, it, it.p.x, cy - it.p.height / 2);
      break;
    }
  }
  return updates;
}

/**
 * New positions spacing the centers of `items` evenly between the two
 * outermost centers along `mode`, in their current order along that axis
 * (ties keep selection order). Boxes of different sizes therefore get equal
 * center-to-center steps, not equal left or top edges. Only the nodes that
 * move are returned. Fewer than 3 items: nothing moves.
 */
export function distributeUpdates(items: readonly AlignItem[], mode: DistributeMode): Record<string, NodePosition> {
  const updates: Record<string, NodePosition> = {};
  if (items.length < 3) return updates;
  const horizontal = mode === 'horizontal';
  const center = (it: AlignItem): number =>
    horizontal ? it.p.x + it.p.width / 2 : it.p.y + it.p.height / 2;
  const sorted = [...items].sort((a, b) => center(a) - center(b));
  const first = center(sorted[0]);
  const step = (center(sorted[sorted.length - 1]) - first) / (sorted.length - 1);
  sorted.forEach((it, i) => {
    const c = first + step * i;
    if (horizontal) place(updates, it, c - it.p.width / 2, it.p.y);
    else place(updates, it, it.p.x, c - it.p.height / 2);
  });
  return updates;
}

/** Write `updates` as one store change, or nothing when it is empty. */
function apply(updates: Record<string, NodePosition>): void {
  if (Object.keys(updates).length > 0) useStore.getState().setNodePositions(updates);
}

/**
 * Align the selected nodes (see `alignUpdates`). False when it waited out a
 * drag or scrub in progress (like undo and Arrange, it never lands inside
 * one); true otherwise, including when nothing needed to move.
 */
export function alignSelected(mode: AlignMode): boolean {
  if (isGestureActive()) return false;
  const { selection, positions } = useStore.getState();
  apply(alignUpdates(selectedBoxes(selection, positions), mode));
  return true;
}

/** Distribute the selected nodes (see `distributeUpdates`); false as for `alignSelected`. */
export function distributeSelected(mode: DistributeMode): boolean {
  if (isGestureActive()) return false;
  const { selection, positions } = useStore.getState();
  apply(distributeUpdates(selectedBoxes(selection, positions), mode));
  return true;
}
