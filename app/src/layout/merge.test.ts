import { describe, it, expect } from 'vitest';
import { mergeLayout } from './merge.js';
import type { LayoutResult } from './index.js';

const layout: LayoutResult = {
  nodes: [{ id: 'a', x: 0, y: 0, width: 10, height: 10 }],
  edges: [
    { id: 'WITH:a->b', curve: { side: 'bottom', attach: 'residual' } },
    { id: 'ON:a->b', bend: [] },
  ],
  residuals: [
    { id: 'a', side: 'right' },
    { id: 'b', side: 'right' },
  ],
  width: 10,
  height: 10,
};

describe('mergeLayout', () => {
  it('draws stored positions and stored residual and curve sides over the computed ones', () => {
    const m = mergeLayout(layout, {
      positions: { a: { x: 5, y: 6, width: 10, height: 10 } },
      residualSides: { a: 'top' },
      curveSides: { 'WITH:a->b': 'left' },
    });
    expect(m.nodes[0]).toMatchObject({ x: 5, y: 6 });
    expect(m.residuals).toEqual([
      { id: 'a', side: 'top' },
      { id: 'b', side: 'right' },
    ]);
    expect(m.edges[0].curve).toEqual({ side: 'left', attach: 'residual' });
    expect(m.edges[1]).toBe(layout.edges[1]);
  });

  it('keeps the layout for variables named constructor and __proto__ with no stored edits (Object.prototype was read as an edit)', () => {
    const named: LayoutResult = {
      nodes: [
        { id: 'constructor', x: 0, y: 0, width: 10, height: 10 },
        { id: '__proto__', x: 20, y: 0, width: 10, height: 10 },
      ],
      edges: [{ id: 'constructor', curve: { side: 'bottom', attach: 'node' } }],
      residuals: [
        { id: 'constructor', side: 'right' },
        { id: '__proto__', side: 'left' },
      ],
      width: 30,
      height: 10,
    };
    const m = mergeLayout(named, { positions: {}, residualSides: {}, curveSides: {} });
    expect(m.nodes).toEqual(named.nodes);
    expect(m.residuals).toEqual(named.residuals);
    expect(m.edges).toEqual(named.edges);
  });
});
