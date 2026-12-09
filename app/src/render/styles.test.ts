import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DEFAULT_GLOBAL_STYLE,
  MAX_SCALED_EDGE_WIDTH,
  deriveEdgeBase,
  displayNamePairs,
  displayNamePatch,
  effectiveNodeStyle,
  nodeLabelText,
  ownEntry,
  type GlobalStyle,
  type SignificanceInputs,
} from './styles.js';
import { buildGraph, type GraphNode } from '../model/graph.js';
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
