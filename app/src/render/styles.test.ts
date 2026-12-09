import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DEFAULT_EDGE_STYLE,
  DEFAULT_GLOBAL_STYLE,
  DEFAULT_NODE_STYLE_LATENT,
  DEFAULT_NODE_STYLE_OBSERVED,
  MAX_SCALED_EDGE_WIDTH,
  activeEstimate,
  deriveEdgeBase,
  displayNamePairs,
  displayNamePatch,
  effectiveEdgeStyle,
  effectiveNodeStyle,
  nodeLabelText,
  ownEntry,
  type GlobalStyle,
  type SignificanceInputs,
} from './styles.js';
import { buildGraph, type GraphEdge, type GraphNode } from '../model/graph.js';
import { parseDgm } from '../parser/dgm.js';

const graph = buildGraph(parseDgm(readFileSync(resolve(__dirname, '../../../dgm/syn_sem.dgm'), 'utf8')));
const fa = graph.nodes.find((n) => n.id === 'fa')!;
const node = (id: string, label: string): Pick<GraphNode, 'id' | 'label'> => ({ id, label });

describe('display names (Amelia, 2026-11-02 and 2026-11-03)', () => {
  it('draws the display name in place of the Mplus name, and leaves the node id alone', () => {
    const override = displayNamePatch(fa, 'Anxiety');
    expect(nodeLabelText(fa, effectiveNodeStyle(fa, override))).toBe('Anxiety');
    expect(fa.id).toBe('fa');
    // Without a display name the Mplus name is drawn.
    expect(nodeLabelText(fa, effectiveNodeStyle(fa, undefined))).toBe(fa.label);
  });

  it('stores nothing for an empty, whitespace-only or Mplus-equal name, and trims the rest', () => {
    const f = node('f1', 'F1');
    expect(displayNamePatch(f, '')).toEqual({ displayName: undefined });
    expect(displayNamePatch(f, '   ')).toEqual({ displayName: undefined });
    expect(displayNamePatch(f, ' F1 ')).toEqual({ displayName: undefined });
    expect(displayNamePatch(f, '  Self-efficacy ')).toEqual({ displayName: 'Self-efficacy' });
  });

  it('keeps a change of case as a display name, since case is just an alias', () => {
    expect(displayNamePatch(node('f1', 'F1'), 'f1')).toEqual({ displayName: 'f1' });
  });

  it('pairs only the renamed variables with their Mplus names, in graph order', () => {
    const nodes = [node('a', 'A'), node('b', 'B'), node('c', 'C')];
    const styles = { c: { displayName: 'Gamma' }, b: { fill: '#fff' }, a: { displayName: 'Alpha' } };
    expect(displayNamePairs(nodes, styles)).toEqual([
      { displayName: 'Alpha', mplusName: 'A' },
      { displayName: 'Gamma', mplusName: 'C' },
    ]);
  });
});

describe('ownEntry (bug: a variable named constructor read Object from a style map)', () => {
  it.each(['constructor', '__proto__', 'toString'])('reads nothing inherited for %s', (id) => {
    expect(ownEntry({ a: { fill: '#fff' } }, id)).toBeUndefined();
  });

  it('reads an own entry, even one named constructor', () => {
    const map = JSON.parse('{"constructor": {"fill": "#000"}, "__proto__": {"fill": "#111"}}') as Record<string, { fill: string }>;
    expect(ownEntry(map, 'constructor')).toEqual({ fill: '#000' });
    expect(ownEntry(map, '__proto__')).toEqual({ fill: '#111' });
  });
});

describe('magnitude scaling cap (bug: a coefficient of 40 drew a 121 px edge)', () => {
  const g: GlobalStyle = { ...DEFAULT_GLOBAL_STYLE, magnitudeScaling: true, magnitudeScale: 3, baseEdgeWidth: 1.5 };
  const sig = (magnitude: number): SignificanceInputs => ({ significant: true, sign: 1, magnitude });

  it('caps the scaled width at MAX_SCALED_EDGE_WIDTH', () => {
    expect(deriveEdgeBase(g, sig(40)).strokeWidth).toBe(MAX_SCALED_EDGE_WIDTH);
  });

  it('keeps a base width set above the cap', () => {
    expect(deriveEdgeBase({ ...g, baseEdgeWidth: 20 }, sig(1)).strokeWidth).toBe(20);
  });
});

describe('display names drop characters XML does not allow (bug: they broke the SVG export)', () => {
  it('draws the name without them', () => {
    expect(nodeLabelText(node('x', 'X'), { displayName: 'An\u0000xi\u001bety' })).toBe('Anxiety');
  });

  it('lists the name without them, and a name that is Mplus\'s once stripped not at all', () => {
    const styles = { a: { displayName: 'Be\u0007ta' }, b: { displayName: 'B\u0002' } };
    expect(displayNamePairs([node('a', 'A'), node('b', 'B')], styles)).toEqual([{ displayName: 'Beta', mplusName: 'A' }]);
  });
});

describe('deriveEdgeBase', () => {
  const g: GlobalStyle = { ...DEFAULT_GLOBAL_STYLE, baseEdgeWidth: 2, magnitudeScale: 3 };
  const scaled: GlobalStyle = { ...g, magnitudeScaling: true };
  const sig = (significant: boolean | null, sign: 1 | -1 | 0 | null, magnitude: number | null): SignificanceInputs => ({
    significant,
    sign,
    magnitude,
  });

  it.each([
    ['significant positive', g, sig(true, 1, 0.5), { stroke: DEFAULT_EDGE_STYLE.stroke, strokeWidth: 2, strokeStyle: 'solid' }],
    ['significant negative', g, sig(true, -1, 0.5), { stroke: g.negativeColor, strokeWidth: 2, strokeStyle: 'solid' }],
    ['indeterminate, drawn as significant', g, sig(null, -1, 0.5), { stroke: g.negativeColor, strokeWidth: 2, strokeStyle: 'solid' }],
    ['not significant, whatever the sign and scaling', scaled, sig(false, -1, 2), { stroke: g.nsColor, strokeWidth: g.nsStrokeWidth, strokeStyle: 'dashed' }],
    ['scaled by magnitude', scaled, sig(true, 1, 0.5), { stroke: DEFAULT_EDGE_STYLE.stroke, strokeWidth: 3.5, strokeStyle: 'solid' }],
    ['scaling on, no magnitude', scaled, sig(true, 1, null), { stroke: DEFAULT_EDGE_STYLE.stroke, strokeWidth: 2, strokeStyle: 'solid' }],
    ['scaling on, magnitude not finite', scaled, sig(true, 1, Number.NaN), { stroke: DEFAULT_EDGE_STYLE.stroke, strokeWidth: 2, strokeStyle: 'solid' }],
  ] as const)('%s', (_name, global, inputs, expected) => {
    expect(deriveEdgeBase(global, inputs)).toEqual({ ...DEFAULT_EDGE_STYLE, ...expected });
  });

  it('lays a sparse override over the derived base (effectiveEdgeStyle)', () => {
    const derived = deriveEdgeBase(g, sig(true, -1, 0.5));
    expect(effectiveEdgeStyle(g, sig(true, -1, 0.5), undefined)).toEqual(derived);
    expect(effectiveEdgeStyle(g, sig(true, -1, 0.5), { strokeWidth: 5 })).toEqual({ ...derived, strokeWidth: 5 });
  });
});

describe('effectiveNodeStyle', () => {
  const latent: GraphNode = { ...fa, kind: 'latent' };
  const observed: GraphNode = { ...fa, kind: 'observed' };

  it.each([
    ['latent', latent, undefined, DEFAULT_NODE_STYLE_LATENT],
    ['observed', observed, undefined, DEFAULT_NODE_STYLE_OBSERVED],
    ['observed with an override', observed, { fill: '#000000' }, { ...DEFAULT_NODE_STYLE_OBSERVED, fill: '#000000' }],
  ] as const)('%s', (_name, n, override, expected) => {
    expect(effectiveNodeStyle(n, override)).toEqual(expected);
  });
});

describe('activeEstimate', () => {
  const u = { value: 1, se: 0.1 };
  const s = { value: 0.5, se: 0.05 };
  const edge = (unstd: typeof u | null, stdyx: typeof s | null): GraphEdge =>
    ({ id: 'ON:x->y', from: 'x', to: 'y', kind: 'ON', free: true, fixed: null, constraint: null, unstd, stdyx }) as GraphEdge;

  it.each([
    ['unstd', edge(u, s), u],
    ['stdyx', edge(u, s), s],
    ['unstd', edge(null, s), s],
    ['stdyx', edge(u, null), u],
    ['stdyx', edge(null, null), null],
  ] as const)('in mode %s', (mode, e, expected) => {
    expect(activeEstimate(e, mode)).toEqual(expected);
  });
});
