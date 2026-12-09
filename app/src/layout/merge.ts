/**
 * The layout as drawn: the engine's result with the user's edits laid
 * over it. Stored positions replace the computed boxes, and stored
 * residual and curve sides (set in the inspector or by a rotation,
 * `layout/transform.ts`) replace the computed sides. The engine's result
 * stays the initial placement; the store is authoritative after it.
 */
import type { NodePosition } from '../state/store.js';
import type { LayoutResult, Side } from './index.js';

export interface LayoutEdits {
  positions: Record<string, NodePosition>;
  residualSides: Record<string, Side>;
  curveSides: Record<string, Side>;
}

/**
 * `map[key]` when `map` has `key` as its own property, else undefined. Ids
 * are variable names, and `constructor` is a legal one: a plain lookup
 * would find `Object` on the prototype, and `__proto__` the prototype.
 */
export function own<T>(map: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(map, key) ? map[key] : undefined;
}

export function mergeLayout(layout: LayoutResult, edits: LayoutEdits): LayoutResult {
  const { positions, residualSides, curveSides } = edits;
  return {
    ...layout,
    nodes: layout.nodes.map((n) => {
      const p = own(positions, n.id);
      return p ? { ...n, ...p } : n;
    }),
    residuals: layout.residuals?.map((r) => {
      const side = own(residualSides, r.id);
      return side ? { ...r, side } : r;
    }),
    edges: layout.edges.map((e) => {
      const side = e.curve ? own(curveSides, e.id) : undefined;
      return e.curve && side ? { ...e, curve: { ...e.curve, side } } : e;
    }),
  };
}
