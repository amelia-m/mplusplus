/**
 * The app store: Zustand wrapped in zundo's `temporal` middleware for undo
 * and redo. Holds the graph, layout, authoritative node `positions`,
 * selection, sparse style overrides, global style and `.out` p-values.
 * `historySlice` and `historyEqual` define what an undo entry is;
 * continuous interactions go through `gesture.ts`, and undo and redo
 * through `history.ts`.
 */
import { create } from 'zustand';
import { temporal } from 'zundo';
import type { ModelGraph, GraphEdge, GraphNode } from '../model/graph.js';
import type { LayoutResult, Side } from '../layout/index.js';
import { curveSidesFollowingResiduals, transformGroup, type TransformOp } from '../layout/transform.js';
import {
  DEFAULT_GLOBAL_STYLE,
  type EdgeStyleOverride,
  type GlobalStyle,
  type NodeStyleOverride,
} from '../render/styles.js';
import { getOwn, mergeRecord, setOwn, valueEqual } from './valueEqual.js';

export interface NodePosition {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PValueEntry {
  unstd: number | null;
  stdyx: number | null;
}

export interface AppState {
  graph: ModelGraph | null;
  layout: LayoutResult | null;
  /** Authoritative node positions; these supersede the layout result once a
   *  layout has been "loaded". Drag and align operations mutate these. */
  positions: Record<string, NodePosition>;
  /** Selected node ids. */
  selection: Set<string>;
  /** Selected edge ids. */
  edgeSelection: Set<string>;
  /** Per-object style overrides; sparse. */
  edgeStyles: Record<string, EdgeStyleOverride>;
  nodeStyles: Record<string, NodeStyleOverride>;
  /** Global styling + significance preferences. */
  global: GlobalStyle;
  /** P-values attached from a parsed `.out` file, keyed by edge id. */
  pValues: Record<string, PValueEntry>;
  /** Residual sides chosen by the user or a rotation, by node id; sparse, over the layout's. */
  residualSides: Record<string, Side>;
  /** Covariance curve sides set by a rotation, by edge id; sparse, over the layout's. */
  curveSides: Record<string, Side>;
}

export interface AppActions {
  loadGraph(graph: ModelGraph, layout: LayoutResult): void;
  setNodePosition(id: string, pos: NodePosition): void;
  setNodePositions(updates: Record<string, NodePosition>): void;
  setSelection(ids: Iterable<string>): void;
  addToSelection(id: string): void;
  clearSelection(): void;
  setEdgeSelection(ids: Iterable<string>): void;
  toggleEdgeSelection(id: string): void;
  addToEdgeSelection(id: string): void;
  clearEdgeSelection(): void;
  clearAllSelection(): void;
  setEdgeStyle(id: string, patch: EdgeStyleOverride): void;
  setEdgeStyles(ids: Iterable<string>, patch: EdgeStyleOverride): void;
  setNodeStyle(id: string, patch: NodeStyleOverride): void;
  setNodeStyles(ids: Iterable<string>, patch: NodeStyleOverride): void;
  resetStyles(): void;
  setGlobal(patch: Partial<GlobalStyle>): void;
  setPValues(map: Record<string, PValueEntry>): void;
  /** Put the residuals of `ids` on `side`, or back on the layout's side when `side` is null. */
  setResidualSides(ids: Iterable<string>, side: Side | null): void;
  /** Rotate or flip the nodes `ids` around their center, with their residuals and curves (`layout/transform.ts`). */
  transformNodes(ids: Iterable<string>, op: TransformOp): void;
}

/** The part of the state that undo/redo tracks. */
export type HistorySlice = Pick<
  AppState,
  'positions' | 'edgeStyles' | 'nodeStyles' | 'global' | 'pValues' | 'residualSides' | 'curveSides'
>;

/** Maximum number of undo entries kept. */
export const HISTORY_LIMIT = 100;

/**
 * The undo-relevant slice of the state. Selection state and graph identity
 * are not undo-relevant; style maps, positions, global style and p-values
 * all participate in history. Shared by the temporal options and
 * `state/gesture.ts` so both agree on what an entry is.
 */
export function historySlice(s: AppState): HistorySlice {
  return {
    positions: s.positions,
    edgeStyles: s.edgeStyles,
    nodeStyles: s.nodeStyles,
    global: s.global,
    pValues: s.pValues,
    residualSides: s.residualSides,
    curveSides: s.curveSides,
  };
}

/**
 * True when two history slices hold the same values. Actions keep a field's
 * object when no value in it changes, so the reference check settles the
 * common case (selection-only updates, no-op writes) cheaply; the value
 * comparison catches a slice that changed and came back, such as a drag
 * that ends where it started, so it adds no undo entry either.
 */
export function historyEqual(a: HistorySlice, b: HistorySlice): boolean {
  const same = <K extends keyof HistorySlice>(k: K): boolean => a[k] === b[k] || valueEqual(a[k], b[k]);
  return (
    same('positions') &&
    same('edgeStyles') &&
    same('nodeStyles') &&
    same('global') &&
    same('pValues') &&
    same('residualSides') &&
    same('curveSides')
  );
}

/**
 * `override` without its `undefined` fields, or `null` when nothing is left.
 * An `undefined` field means "not overridden", so it is not stored (merged
 * over a base style it would replace the base value with `undefined`).
 */
function compactOverride<T extends object>(override: T): T | null {
  const out: Record<string, unknown> = {};
  let empty = true;
  for (const [k, v] of Object.entries(override)) {
    if (v === undefined) continue;
    out[k] = v;
    empty = false;
  }
  return empty ? null : (out as T);
}

/**
 * Apply `patch` to the overrides of each id in `ids`. A field set to
 * `undefined` in `patch` clears that field, and an override left with no
 * fields is deleted, so the map never holds an empty record. Returns
 * `styles` itself when no value changes, so the action can skip the write.
 */
function patchStyles<T extends object>(
  styles: Record<string, T>,
  ids: Iterable<string>,
  patch: T,
): Record<string, T> {
  let next: Record<string, T> | null = null;
  for (const id of ids) {
    const has = Object.hasOwn(styles, id);
    const merged = compactOverride({ ...(getOwn(styles, id) ?? {}), ...patch } as T);
    if (merged === null) {
      if (!has) continue;
      next ??= { ...styles };
      delete next[id];
    } else if (!has || !valueEqual(styles[id], merged)) {
      next ??= { ...styles };
      setOwn(next, id, merged);
    }
  }
  return next ?? styles;
}

/**
 * The sparse side map `cur` with `updates` laid over it: a side equal to
 * the layout's default (`defaults`) is removed rather than stored, and one
 * equal to the stored side is left alone. Returns `cur` itself when nothing
 * changes, so the action can skip the write.
 */
function overSides(
  cur: Record<string, Side>,
  updates: Record<string, Side>,
  defaults: ReadonlyMap<string, Side>,
): Record<string, Side> {
  let next: Record<string, Side> | null = null;
  for (const [id, side] of Object.entries(updates)) {
    if (side === defaults.get(id)) {
      if (!Object.hasOwn(cur, id)) continue;
      next ??= { ...cur };
      delete next[id];
    } else if (getOwn(cur, id) !== side) {
      next ??= { ...cur };
      setOwn(next, id, side);
    }
  }
  return next ?? cur;
}

export const useStore = create<AppState & AppActions>()(
  // zundo's temporal middleware wraps the store and exposes a separate
  // `temporal` API for undo/redo.
  temporal(
    (set, get) => ({
      graph: null,
      layout: null,
      positions: {},
      selection: new Set<string>(),
      edgeSelection: new Set<string>(),
      edgeStyles: {},
      nodeStyles: {},
      global: { ...DEFAULT_GLOBAL_STYLE },
      pValues: {},
      residualSides: {},
      curveSides: {},

      loadGraph(graph, layout) {
        // fromEntries makes every id an own key, `__proto__` included.
        const positions: Record<string, NodePosition> = Object.fromEntries(
          layout.nodes.map((n) => [n.id, { x: n.x, y: n.y, width: n.width, height: n.height }]),
        );
        set({
          graph,
          layout,
          positions,
          selection: new Set(),
          edgeSelection: new Set(),
          edgeStyles: {},
          nodeStyles: {},
          pValues: {},
          residualSides: {},
          curveSides: {},
        });
      },

      // Every history action below writes nothing when no value changes, so
      // a no-op (an identical align, Reset with no overrides, a clamped
      // value equal to the current one) adds no undo entry and wakes no
      // subscriber.
      setNodePosition(id, pos) {
        get().setNodePositions({ [id]: pos });
      },

      setNodePositions(updates) {
        const cur = get().positions;
        const positions = mergeRecord(cur, updates);
        if (positions !== cur) set({ positions });
      },

      setSelection(ids) {
        set({ selection: new Set(ids) });
      },

      addToSelection(id) {
        const next = new Set(get().selection);
        next.add(id);
        set({ selection: next });
      },

      clearSelection() {
        set({ selection: new Set() });
      },

      setEdgeSelection(ids) {
        set({ edgeSelection: new Set(ids) });
      },

      toggleEdgeSelection(id) {
        const next = new Set(get().edgeSelection);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        set({ edgeSelection: next });
      },

      addToEdgeSelection(id) {
        const next = new Set(get().edgeSelection);
        next.add(id);
        set({ edgeSelection: next });
      },

      clearEdgeSelection() {
        set({ edgeSelection: new Set() });
      },

      clearAllSelection() {
        set({ selection: new Set(), edgeSelection: new Set() });
      },

      setEdgeStyle(id, patch) {
        get().setEdgeStyles([id], patch);
      },

      setEdgeStyles(ids, patch) {
        const cur = get().edgeStyles;
        const edgeStyles = patchStyles(cur, ids, patch);
        if (edgeStyles !== cur) set({ edgeStyles });
      },

      setNodeStyle(id, patch) {
        get().setNodeStyles([id], patch);
      },

      setNodeStyles(ids, patch) {
        const cur = get().nodeStyles;
        const nodeStyles = patchStyles(cur, ids, patch);
        if (nodeStyles !== cur) set({ nodeStyles });
      },

      resetStyles() {
        const { edgeStyles, nodeStyles } = get();
        if (valueEqual(edgeStyles, {}) && valueEqual(nodeStyles, {})) return;
        set({ edgeStyles: {}, nodeStyles: {} });
      },

      setGlobal(patch) {
        const cur = get().global;
        const global = { ...cur, ...patch };
        if (!valueEqual(global, cur)) set({ global });
      },

      setPValues(map) {
        const cur = get().pValues;
        const pValues = mergeRecord(cur, map);
        if (pValues !== cur) set({ pValues });
      },

      setResidualSides(ids, side) {
        const { residualSides: cur, layout, graph, curveSides } = get();
        let next: Record<string, Side> | null = null;
        const changed = new Set<string>();
        for (const id of ids) {
          if (side === null ? !Object.hasOwn(cur, id) : getOwn(cur, id) === side) continue;
          next ??= { ...cur };
          if (side === null) delete next[id];
          else setOwn(next, id, side);
          changed.add(id);
        }
        if (!next) return;
        // Curves drawn between residual tails follow their residuals.
        const sides = next;
        const layoutSide = new Map((layout?.residuals ?? []).map((r) => [r.id, r.side]));
        const ends = new Map((graph?.edges ?? []).map((e) => [e.id, e]));
        const curves = (layout?.edges ?? []).flatMap((e) => {
          const edge = ends.get(e.id);
          return e.curve && edge ? [{ id: e.id, from: edge.from, to: edge.to, attach: e.curve.attach }] : [];
        });
        const follow = curveSidesFollowingResiduals(
          curves,
          (id) => getOwn(sides, id) ?? layoutSide.get(id),
          changed,
          new Set(Object.keys(sides)),
        );
        let nextCurves = curveSides;
        for (const [id, side] of Object.entries(follow)) {
          if (side === null ? !Object.hasOwn(nextCurves, id) : getOwn(nextCurves, id) === side) continue;
          if (nextCurves === curveSides) nextCurves = { ...curveSides };
          if (side === null) delete nextCurves[id];
          else setOwn(nextCurves, id, side);
        }
        set({ residualSides: sides, curveSides: nextCurves });
      },

      transformNodes(ids, op) {
        const { layout, positions, residualSides, curveSides } = get();
        if (!layout) return;
        const drawnResiduals: Record<string, Side> = Object.fromEntries(
          (layout.residuals ?? []).map((r) => [r.id, getOwn(residualSides, r.id) ?? r.side]),
        );
        const edges = new Map((get().graph?.edges ?? []).map((e) => [e.id, e]));
        const curves = layout.edges.flatMap((e) => {
          const edge = edges.get(e.id);
          return e.curve && edge ? [{ id: e.id, from: edge.from, to: edge.to, side: getOwn(curveSides, e.id) ?? e.curve.side }] : [];
        });
        const r = transformGroup({ ids, positions, residualSides: drawnResiduals, curves }, op);
        const residualDefault = new Map((layout.residuals ?? []).map((res) => [res.id, res.side]));
        const curveDefault = new Map(layout.edges.flatMap((e) => (e.curve ? [[e.id, e.curve.side] as const] : [])));
        const next = {
          positions: mergeRecord(positions, r.positions),
          residualSides: overSides(residualSides, r.residualSides, residualDefault),
          curveSides: overSides(curveSides, r.curveSides, curveDefault),
        };
        // A turn that moves nothing (one node flipped across its own center,
        // its residual on the flip's axis) writes nothing and adds no undo entry.
        if (next.positions === positions && next.residualSides === residualSides && next.curveSides === curveSides) {
          return;
        }
        set(next);
      },
    }),
    {
      // Arrow wrapper keeps the store type inferred from the creator.
      partialize: (s) => historySlice(s),
      equality: historyEqual,
      limit: HISTORY_LIMIT,
    },
  ),
);

export type GraphLookups = {
  nodes: Map<string, GraphNode>;
  edges: Map<string, GraphEdge>;
};

export function buildLookups(graph: ModelGraph): GraphLookups {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const edges = new Map(graph.edges.map((e) => [e.id, e]));
  return { nodes, edges };
}
