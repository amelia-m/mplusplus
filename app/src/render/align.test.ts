import { beforeEach, describe, expect, it } from 'vitest';
import {
  alignSelected,
  alignUpdates,
  distributeSelected,
  distributeUpdates,
  selectedBoxes,
  type AlignItem,
  type AlignMode,
} from './align.js';
import { useStore, type NodePosition } from '../state/store.js';
import { beginGesture, endActiveGesture, endGesture } from '../state/gesture.js';

const temporal = (useStore as unknown as {
  temporal: { getState(): { pastStates: unknown[]; clear(): void } };
}).temporal;
const past = (): number => temporal.getState().pastStates.length;

const box = (x: number, y: number, width: number, height: number): NodePosition => ({ x, y, width, height });
const items = (boxes: Record<string, NodePosition>): AlignItem[] =>
  Object.entries(boxes).map(([id, p]) => ({ id, p }));

beforeEach(() => {
  endActiveGesture();
  useStore.setState({ positions: {}, selection: new Set(), edgeSelection: new Set() });
  temporal.getState().clear();
});

describe('alignUpdates', () => {
  // a: x 10..130, y 0..56; b: x 40..100, y 100..180.
  const two = items({ a: box(10, 0, 120, 56), b: box(40, 100, 60, 80) });
  it.each<[AlignMode, Record<string, NodePosition>]>([
    ['left', { b: box(10, 100, 60, 80) }],
    ['right', { b: box(70, 100, 60, 80) }],
    ['top', { b: box(40, 0, 60, 80) }],
    ['bottom', { a: box(10, 124, 120, 56) }],
    // Centers 70 and 70: already in line, nothing moves.
    ['centerX', {}],
    // Centers 28 and 140 average to 84.
    ['centerY', { a: box(10, 56, 120, 56), b: box(40, 44, 60, 80) }],
  ])('%s moves only the nodes not yet in line', (mode, expected) => {
    expect(alignUpdates(two, mode)).toEqual(expected);
  });

  it('moves nothing for fewer than 2 nodes', () => {
    expect(alignUpdates(items({ a: box(10, 0, 120, 56) }), 'left')).toEqual({});
  });

  it('returns a node named __proto__ as an own key (assignment set the prototype and lost it)', () => {
    const updates = alignUpdates([{ id: 'a', p: box(10, 0, 120, 56) }, { id: '__proto__', p: box(40, 100, 60, 80) }], 'left');
    expect(Object.keys(updates)).toEqual(['__proto__']);
    expect(Object.getPrototypeOf(updates)).toBe(Object.prototype);
  });
});

describe('distributeUpdates', () => {
  it('spaces centers evenly between the outermost centers, for boxes of different widths', () => {
    // Centers 60, 100, 300: the middle one goes to 180.
    const got = distributeUpdates(
      items({ a: box(0, 0, 120, 50), c: box(280, 0, 40, 50), b: box(90, 0, 20, 50) }),
      'horizontal',
    );
    expect(got).toEqual({ b: box(170, 0, 20, 50) });
  });

  it('spaces vertical centers evenly the same way', () => {
    // Centers 25, 50, 225: the middle one goes to 125.
    const got = distributeUpdates(
      items({ a: box(0, 0, 50, 50), b: box(0, 40, 50, 20), c: box(0, 200, 50, 50) }),
      'vertical',
    );
    expect(got).toEqual({ b: box(0, 115, 50, 20) });
  });

  it('moves nothing for fewer than 3 nodes', () => {
    expect(distributeUpdates(items({ a: box(0, 0, 10, 10), b: box(50, 0, 10, 10) }), 'horizontal')).toEqual({});
  });
});

describe('alignSelected and distributeSelected on the store', () => {
  it('an already-aligned selection at fractional positions keeps positions and adds no undo entry (averaging moved them by rounding)', () => {
    // Centers all at 12.7; averaging three of them in floating point does
    // not give back exactly 12.7, so a naive write moved two nodes by 1 ulp.
    const widths = { a: 120, b: 56, c: 57.3 };
    const positions = Object.fromEntries(
      Object.entries(widths).map(([id, w]) => [id, box(12.7 - w / 2, 0, w, 40)]),
    );
    useStore.setState({ positions, selection: new Set(['a', 'b', 'c']) });
    temporal.getState().clear();
    expect(alignSelected('centerX')).toBe(true);
    expect(useStore.getState().positions).toBe(positions);
    expect(past()).toBe(0);
  });

  it('writes one undo entry for a move', () => {
    useStore.setState({
      positions: { a: box(0, 0, 10, 10), b: box(20, 0, 10, 10), c: box(100, 0, 10, 10) },
      selection: new Set(['a', 'b', 'c']),
    });
    temporal.getState().clear();
    expect(distributeSelected('horizontal')).toBe(true);
    expect(useStore.getState().positions.b.x).toBe(50);
    expect(past()).toBe(1);
  });

  it('refuses during a drag or scrub, changing nothing (align landed inside the gesture)', () => {
    const positions = { a: box(0, 0, 10, 10), b: box(20, 30, 10, 10), c: box(100, 0, 10, 10) };
    useStore.setState({ positions, selection: new Set(['a', 'b', 'c']) });
    const g = beginGesture();
    try {
      expect(alignSelected('left')).toBe(false);
      expect(distributeSelected('vertical')).toBe(false);
      expect(useStore.getState().positions).toBe(positions);
    } finally {
      endGesture(g);
    }
  });
});

describe('selectedBoxes', () => {
  it('skips a selected id without its own position, even one named like an Object member (constructor was read as a box)', () => {
    const positions = { a: box(0, 0, 10, 10) };
    expect(selectedBoxes(['a', 'constructor', 'toString'], positions)).toEqual([{ id: 'a', p: positions.a }]);
  });
});
