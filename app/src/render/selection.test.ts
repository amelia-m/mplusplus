/**
 * Selection wiring (`selection.ts`) driven with plain events in Vitest's
 * node environment. A fake canvas built on Node's `EventTarget` stands in
 * for the SVG: with no screen CTM, client points map one to one. The pure
 * rules are tested in `interaction.test.ts`; these tests cover only how the
 * wiring ends a press or a selection box.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { select } from 'd3-selection';
import { wireSelection, type SelectionWiring } from './selection.js';
import type { GroupSelection } from './svg.js';
import { useStore } from '../state/store.js';

class FakeSvg extends EventTarget {
  createSVGPoint() {
    return { x: 0, y: 0, matrixTransform: () => ({ x: 0, y: 0 }) };
  }
  getScreenCTM(): null {
    return null;
  }
  setPointerCapture(): void {}
}

/** An event target that `closest('g.node')` finds as node `id`, or as empty canvas. */
const nodeTarget = (id: string) => ({
  closest: (sel: string) => (sel === 'g.node' ? { getAttribute: () => id } : null),
});
const canvasTarget = { closest: () => null };

function pointer(
  on: EventTarget,
  type: string,
  fields: { target?: unknown; x?: number; y?: number; pointerId?: number },
): void {
  const ev = new Event(type);
  const props = {
    pointerId: fields.pointerId ?? 1,
    pointerType: 'touch',
    isPrimary: true,
    button: 0,
    shiftKey: false,
    clientX: fields.x ?? 0,
    clientY: fields.y ?? 0,
  };
  for (const [k, v] of Object.entries(props)) Object.defineProperty(ev, k, { value: v });
  if (fields.target) Object.defineProperty(ev, 'target', { value: fields.target });
  on.dispatchEvent(ev);
}

const view = new EventTarget();
const savedWindow = (globalThis as { window?: unknown }).window;
let svg: FakeSvg;
let wiring: SelectionWiring;

beforeAll(() => {
  (globalThis as { window?: unknown }).window = view;
});

afterAll(() => {
  (globalThis as { window?: unknown }).window = savedWindow;
});

beforeEach(() => {
  wiring?.destroy();
  useStore.setState({ selection: new Set(['a', 'b']), edgeSelection: new Set(), positions: {} });
  svg = new FakeSvg();
  const marqueeG = select({ querySelectorAll: () => [] } as unknown as SVGGElement) as unknown as GroupSelection;
  wiring = wireSelection(svg as unknown as SVGSVGElement, marqueeG, () => {});
});

const selected = (): string[] => [...useStore.getState().selection].sort();

describe('a node press interrupted by a pinch', () => {
  it('keeps the group selected when the first finger lifts unmoved (the lift collapsed the selection to one node)', () => {
    pointer(svg, 'pointerdown', { target: nodeTarget('a') });
    wiring.cancelNodePress(); // what the zoom hook does when a second finger lands
    pointer(view, 'pointerup', {});
    expect(selected()).toEqual(['a', 'b']);
  });
});

describe('a selection box whose pointer never comes up', () => {
  it.each(['blur', 'lostpointercapture'])(
    'ends on %s, so a later release of that pointer does not clear the selection (the box stayed live)',
    (type) => {
      pointer(svg, 'pointerdown', { target: canvasTarget });
      if (type === 'blur') view.dispatchEvent(new Event('blur'));
      else pointer(svg, 'lostpointercapture', {});
      pointer(svg, 'pointerup', {});
      expect(selected()).toEqual(['a', 'b']);
    },
  );

  it('a click on empty canvas still clears the selection', () => {
    pointer(svg, 'pointerdown', { target: canvasTarget });
    pointer(svg, 'pointerup', {});
    expect(selected()).toEqual([]);
  });
});
