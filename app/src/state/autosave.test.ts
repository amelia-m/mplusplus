import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseDgm } from '../parser/dgm.js';
import { outToDgm } from '../parser/outModel.js';
import { buildGraph } from '../model/graph.js';
import { placeSem } from '../layout/sem.js';
import { DEFAULT_GLOBAL_STYLE, effectiveNodeStyle, nodeLabelText } from '../render/styles.js';
import {
  clearSession,
  LEGACY_KEY,
  listSlots,
  loadSession,
  readSession,
  restoredPositions,
  restoreSession,
  sameSaveState,
  saveSession,
  slotKey,
  toSession,
} from './autosave.js';
import { memoryStorage } from './autosaveFakes.js';

const text = readFileSync(join(resolve(__dirname, '../../../dgm'), 'syn_sem.dgm'), 'utf8');
const layout = placeSem(buildGraph(parseDgm(text)), 120, 56);
const slice = {
  positions: { fa: { x: 10, y: 20, width: 120, height: 56 } },
  edgeStyles: { 'BY:fa->a1': { stroke: '#ff0000' } },
  nodeStyles: {},
  global: { ...DEFAULT_GLOBAL_STYLE, decimals: 2 },
  pValues: { 'BY:fa->a1': { unstd: 0.01, stdyx: 0.02 } },
  residualSides: { a1: 'left' as const },
  curveSides: {},
};
const session = () => toSession('syn_sem.dgm', text, 'sem', layout, slice, new Date('2026-11-03T10:00:00Z'));

const KEY = slotKey('tab-a');
const box = (x: number, y: number) => ({ x, y, width: 120, height: 56 });

describe('autosave', () => {
  it('saves a session and loads the same one back', () => {
    const storage = memoryStorage();
    expect(saveSession(storage, KEY, session())).toBe(true);
    expect(loadSession(storage, KEY)).toEqual(session());
  });

  it('restores the graph from the saved text, with the saved layout, positions, styles and p-values', () => {
    const r = restoreSession(session(), 'sem');
    expect(r.graph.nodes.map((n) => n.id).sort()).toEqual(buildGraph(parseDgm(text)).nodes.map((n) => n.id).sort());
    expect(r.layout).toEqual(layout);
    expect(r.slice).toEqual(slice);
  });

  it('restores a diagram opened from a .out on its own from the saved .out text', () => {
    const outText = readFileSync(resolve(__dirname, '../../test/fixtures/sample.out'), 'utf8');
    const graph = buildGraph(outToDgm(outText));
    const outLayout = placeSem(graph, 120, 56);
    const saved = toSession('syn_sem.out', outText, 'sem', outLayout, slice, new Date('2026-11-04T10:00:00Z'), 'tab-a', 'out');
    const storage = memoryStorage();
    saveSession(storage, KEY, saved);
    const loaded = loadSession(storage, KEY)!;
    expect(loaded.sourceKind).toBe('out');
    const r = restoreSession(loaded, 'sem');
    expect(r.graph.source.origin).toBe('out');
    expect(r.graph.edges.map((e) => e.id).sort()).toEqual(graph.edges.map((e) => e.id).sort());
    expect(r.layout).toEqual(outLayout);
  });

  it('drops a saved layout that no longer fits the graph, so the model is laid out again', () => {
    const withNodes = (nodes: unknown[]) => {
      const s = session();
      s.layout = { ...s.layout, nodes: nodes as typeof layout.nodes };
      return restoreSession(s, 'sem').layout;
    };
    const [first, ...rest] = layout.nodes;
    expect(withNodes(rest)).toBeNull(); // a node missing (ids changed)
    expect(withNodes([{ ...first, id: 'renamed' }, ...rest])).toBeNull();
    expect(withNodes([null, ...rest])).toBeNull();
    expect(withNodes([{ ...first, x: Number.NaN }, ...rest])).toBeNull();
    expect(withNodes([first, first, ...rest])).toBeNull(); // a node twice
    const s = session();
    s.layout = { ...s.layout, edges: [...s.layout.edges, { id: 'ON:gone->away' }] };
    expect(restoreSession(s, 'sem').layout).toBeNull();
  });

  it('keeps the saved positions of surviving nodes when a same-engine layout no longer fits', () => {
    const s = session();
    s.layout = { ...s.layout, nodes: s.layout.nodes.slice(1) }; // ids changed: the layout cannot be reused
    s.slice = {
      ...s.slice,
      positions: {
        ...s.slice.positions,
        gone: { x: 1, y: 2, width: 3, height: 4 },
        // JSON turns NaN into null; a box like this must not survive into the new layout.
        fb: { x: null as unknown as number, y: 2, width: 3, height: 4 },
      },
    };
    const r = restoreSession(s, 'sem');
    expect(r.layout).toBeNull();
    expect(r.slice.positions).toEqual(slice.positions); // fa kept; the vanished node and fb's broken box dropped
  });

  it('drops a broken saved box even when the saved layout is reused', () => {
    const s = session();
    s.slice = { ...s.slice, positions: { ...s.slice.positions, fb: { x: null as unknown as number, y: 2, width: 3, height: 4 } } };
    const r = restoreSession(s, 'sem');
    expect(r.layout).toEqual(layout);
    expect(r.slice.positions).toEqual(slice.positions);
  });

  it('lays restored positions over the fresh layout, so a node new since the save keeps its fresh box', () => {
    const fresh = { fa: box(0, 0), added: box(5, 5) };
    expect(restoredPositions(fresh, { fa: box(10, 20) })).toEqual({ fa: box(10, 20), added: box(5, 5) });
  });

  it('lays out again, without the saved boxes, a diagram saved with another engine (ELK, dropped)', () => {
    const r = restoreSession({ ...session(), engine: 'elk-layered' }, 'sem');
    expect(r.layout).toBeNull();
    expect(r.slice.positions).toBeUndefined();
    expect(r.slice.residualSides).toEqual({}); // its residual sides went with its boxes
    expect(r.slice.edgeStyles).toEqual(slice.edgeStyles); // styles still come back
  });

  it('fills global style fields added since the save with their defaults', () => {
    const old = session();
    const { decimals } = old.slice.global;
    old.slice = { ...old.slice, global: { decimals } as typeof old.slice.global };
    expect(restoreSession(old, 'sem').slice.global).toEqual({ ...DEFAULT_GLOBAL_STYLE, decimals: 2 });
  });

  it('restores a node style saved before display names existed, drawing the Mplus name, and keeps a saved display name', () => {
    const storage = memoryStorage();
    const old = { ...session(), slice: { ...slice, nodeStyles: { fa: { fill: '#ffffff' } } } };
    saveSession(storage, KEY, old);
    const r = restoreSession(loadSession(storage, KEY)!, 'sem');
    const fa = r.graph.nodes.find((n) => n.id === 'fa')!;
    expect(r.slice.nodeStyles).toEqual({ fa: { fill: '#ffffff' } });
    expect(nodeLabelText(fa, effectiveNodeStyle(fa, r.slice.nodeStyles?.fa))).toBe(fa.label);
    const renamed = { ...session(), slice: { ...slice, nodeStyles: { fa: { displayName: 'Anxiety' } } } };
    saveSession(storage, KEY, renamed);
    const back = restoreSession(loadSession(storage, KEY)!, 'sem');
    expect(nodeLabelText(fa, effectiveNodeStyle(fa, back.slice.nodeStyles?.fa))).toBe('Anxiety');
  });

  it('reads nothing from missing, malformed or other-version data', () => {
    expect(readSession(null)).toBeNull();
    expect(readSession('{not json')).toBeNull();
    expect(readSession(JSON.stringify({ ...session(), version: 2 }))).toBeNull();
    expect(readSession(JSON.stringify({ ...session(), dgmText: undefined }))).toBeNull();
    expect(readSession(JSON.stringify({ ...session(), tabId: 7 }))).toBeNull();
  });

  it('lists the per-tab slots and the legacy shared one, newest first, skipping unreadable ones', () => {
    const at = (iso: string, tabId?: string) => toSession('m.dgm', text, 'sem', layout, slice, new Date(iso), tabId);
    const storage = memoryStorage({ unrelated: 'x', [slotKey('broken')]: '{not json' });
    saveSession(storage, slotKey('a'), at('2026-11-03T10:00:00Z', 'a'));
    saveSession(storage, LEGACY_KEY, at('2026-11-02T10:00:00Z'));
    saveSession(storage, slotKey('b'), at('2026-11-03T12:00:00Z', 'b'));
    expect(listSlots(storage).map((s) => [s.key, s.tabId])).toEqual([
      [slotKey('b'), 'b'],
      [slotKey('a'), 'a'],
      [LEGACY_KEY, null],
    ]);
  });

  it('drops only the damaged slice fields of a saved session (null global fields overrode the defaults)', () => {
    const damaged = {
      ...session(),
      slice: {
        positions: 5,
        edgeStyles: [1],
        nodeStyles: { fa: null, fb: { fill: '#ffffff' } },
        global: { decimals: null, showSE: 'yes', magnitudeScale: 'big', coefMode: 'stdyx' },
        pValues: { 'BY:fa->a1': { unstd: 'low', stdyx: 0.02 }, 'BY:fa->a2': { unstd: null, stdyx: 0.5 } },
        residualSides: { a1: 'diagonal', a2: 'left' },
        // curveSides missing
      },
    };
    const read = readSession(JSON.stringify(damaged));
    expect(read).not.toBeNull();
    const r = restoreSession(read!, 'sem');
    expect(r.slice).toEqual({
      positions: {},
      edgeStyles: {},
      nodeStyles: { fb: { fill: '#ffffff' } },
      global: { ...DEFAULT_GLOBAL_STYLE, coefMode: 'stdyx' },
      pValues: { 'BY:fa->a2': { unstd: null, stdyx: 0.5 } },
      residualSides: { a2: 'left' },
      curveSides: {},
    });
  });

  it('drops saved values that drawing would throw on (a numeric displayName crashed nodeLabelText, decimals 1000 crashed toFixed)', () => {
    const damaged = {
      ...session(),
      slice: {
        ...session().slice,
        nodeStyles: { fa: { displayName: 5 }, fb: { displayName: 'Factor B', fill: '#ffffff' } },
        edgeStyles: { 'BY:fa->a1': { decimals: 1000, stroke: '#000000' }, 'BY:fa->a2': { decimals: null } },
        global: { ...DEFAULT_GLOBAL_STYLE, decimals: 1000, coefMode: 'xyz', alpha: 0.5, pSource: 'out', showSE: false },
      },
    };
    const r = restoreSession(readSession(JSON.stringify(damaged))!, 'sem');
    expect(r.slice.nodeStyles).toEqual({ fb: { displayName: 'Factor B', fill: '#ffffff' } });
    expect(r.slice.edgeStyles).toEqual({ 'BY:fa->a1': { stroke: '#000000' }, 'BY:fa->a2': { decimals: null } });
    expect(r.slice.global).toEqual({ ...DEFAULT_GLOBAL_STYLE, showSE: false });
  });

  it('keeps a saved diagram whose slice is missing, with an empty slice (the whole session was unreadable)', () => {
    const read = readSession(JSON.stringify({ ...session(), slice: null }));
    expect(read?.dgmText).toBe(text);
    expect(read?.slice).toEqual({
      positions: {},
      edgeStyles: {},
      nodeStyles: {},
      global: DEFAULT_GLOBAL_STYLE,
      pValues: {},
      residualSides: {},
      curveSides: {},
    });
  });

  it('reads the writing tab id, and still reads a session saved before tabs had ids', () => {
    const withTab = toSession('syn_sem.dgm', text, 'sem', layout, slice, new Date('2026-11-03T10:00:00Z'), 'tab-a');
    expect(readSession(JSON.stringify(withTab))?.tabId).toBe('tab-a');
    const old = readSession(JSON.stringify(session()));
    expect(old).not.toBeNull();
    expect(old?.tabId).toBeUndefined();
  });

  it('reports a refused save (storage full) and clears the older diagram left in the slot', () => {
    const storage = memoryStorage();
    saveSession(storage, KEY, session());
    const full = {
      ...storage,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(saveSession(full, KEY, { ...session(), fileName: 'other.dgm' })).toBe(false);
    expect(loadSession(storage, KEY)).toBeNull();
  });

  it('treats a save as unchanged only when the file, engine, layout and undoable slice are all the same', () => {
    const file = { fileName: 'syn_sem.dgm' };
    const base = { file, engine: 'sem', layout, slice };
    expect(sameSaveState(base, { ...base, slice: { ...slice } })).toBe(true);
    expect(sameSaveState(base, { ...base, file: { ...file } })).toBe(false); // the same file loaded again
    expect(sameSaveState(base, { ...base, engine: 'another-engine' })).toBe(false);
    expect(sameSaveState(base, { ...base, layout: { ...layout } })).toBe(false);
    expect(sameSaveState(base, { ...base, slice: { ...slice, positions: {} } })).toBe(false);
  });

  it('clears one slot and leaves the others', () => {
    const storage = memoryStorage();
    saveSession(storage, KEY, session());
    saveSession(storage, slotKey('tab-b'), session());
    clearSession(storage, KEY);
    expect(loadSession(storage, KEY)).toBeNull();
    expect(loadSession(storage, slotKey('tab-b'))).not.toBeNull();
  });
});
