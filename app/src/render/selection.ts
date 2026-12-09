/**
 * Pointer selection on the canvas: node press and release (rules in
 * `interaction.ts`), edge clicks, and marquee selection on empty canvas.
 * `wireSelection` lists the gestures.
 */
import { useStore } from '../state/store.js';
import type { Point } from '../layout/index.js';
import type { GroupSelection } from './svg.js';
import {
  exceedsClickThreshold,
  marqueeHits,
  marqueeSelection,
  nodePointerSelection,
  type SelectionChange,
} from './interaction.js';

export interface SelectionWiring {
  /**
   * End a selection box in progress without changing the selection: a
   * second finger turned the touch into a pinch or pan (`render/zoom.ts`).
   */
  cancelMarquee(): void;
  /**
   * Forget a node press in progress, so its release changes no selection: a
   * second finger turned the touch into a pinch (`render/zoom.ts`), and the
   * first finger's lift is not a click on the node.
   */
  cancelNodePress(): void;
  destroy(): void;
}

/**
 * Wire pointer events for selection:
 *   - nodes: press and release follow `nodePointerSelection` (pressing a
 *     selected node keeps the group so it can be dragged; a click, meaning
 *     travel under the click threshold, collapses to the node or, with
 *     Shift, toggles it). Dragging itself is handled by `drag.ts`.
 *   - click on an edge = single select edge
 *   - shift+click on an edge = additive
 *   - mousedown on empty canvas + drag = marquee rect select (nodes only)
 *   - click on empty canvas (no drag) = clear selection, on release, so a
 *     touch that becomes a two-finger pan leaves the selection alone
 *   - the middle button is left to panning (`render/zoom.ts`)
 *
 * Pointers are mapped to diagram units through the canvas's screen CTM,
 * which follows the zoomed and panned viewBox; the marquee start is kept in
 * diagram units, so a zoom during the marquee keeps it on the same spot.
 */
export function wireSelection(
  svg: SVGSVGElement,
  marqueeG: GroupSelection,
  redraw: () => void,
): SelectionWiring {
  /** Marquee anchor in SVG coordinates, while a marquee is live. */
  let marqueeStart: { x: number; y: number } | null = null;
  /** The same press in client coordinates, for the click threshold. */
  let marqueeClientStart: Point = { x: 0, y: 0 };
  let marqueeShift = false;
  /** True once the pointer crossed the click threshold (a drag, not a click). */
  let didMarquee = false;
  /** The pointer drawing the marquee; other pointers do not move or end it. */
  let marqueePointer = -1;

  /** A press on a node, kept until its release decides click vs drag. */
  let nodePress: {
    id: string;
    shift: boolean;
    pointerId: number;
    /** Node selection at press time. */
    selection: ReadonlySet<string>;
    start: Point;
    moved: boolean;
  } | null = null;

  const applyNodeChange = (change: SelectionChange | null): boolean => {
    if (!change) return false;
    const store = useStore.getState();
    store.setSelection(change.nodes);
    if (change.clearEdges) store.clearEdgeSelection();
    return true;
  };

  const endMarquee = (): void => {
    marqueeG.selectAll('rect.marquee').remove();
    marqueeStart = null;
    didMarquee = false;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button === 1) return;
    // A second finger is the start of a pinch, never a selection press, even
    // when it lands on a node.
    if (event.pointerType === 'touch' && !event.isPrimary) return;
    // Another pointer while the box is drawn (a second finger) is a pinch.
    // The same pointer pressing again lost its release, and starts afresh.
    if (marqueeStart && event.pointerId !== marqueePointer) return;
    const target = event.target as Element;
    const nodeEl = target.closest('g.node') as SVGGElement | null;
    const edgeEl = target.closest('g.edge') as SVGGElement | null;

    if (nodeEl) {
      const id = nodeEl.getAttribute('data-id');
      if (!id) return;
      const selection = new Set(useStore.getState().selection);
      nodePress = {
        id,
        shift: event.shiftKey,
        pointerId: event.pointerId,
        selection,
        start: { x: event.clientX, y: event.clientY },
        moved: false,
      };
      if (applyNodeChange(nodePointerSelection(selection, id, event.shiftKey, 'press', false))) {
        redraw();
      }
      return;
    }

    if (edgeEl) {
      const id = edgeEl.getAttribute('data-id');
      if (!id) return;
      const store = useStore.getState();
      if (event.shiftKey) {
        store.toggleEdgeSelection(id);
      } else {
        store.setEdgeSelection([id]);
        store.clearSelection();
      }
      redraw();
      return;
    }

    // Empty canvas - start marquee.
    if (event.button !== 0) return;
    const pt = clientToSvg(svg, event.clientX, event.clientY);
    marqueeStart = pt;
    marqueeClientStart = { x: event.clientX, y: event.clientY };
    marqueeShift = event.shiftKey;
    marqueePointer = event.pointerId;
    didMarquee = false;
    svg.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!marqueeStart || event.pointerId !== marqueePointer) return;
    const pt = clientToSvg(svg, event.clientX, event.clientY);
    const x = Math.min(marqueeStart.x, pt.x);
    const y = Math.min(marqueeStart.y, pt.y);
    const w = Math.abs(pt.x - marqueeStart.x);
    const h = Math.abs(pt.y - marqueeStart.y);
    // Click versus drag uses the same client-space rule as node presses.
    if (!didMarquee) {
      didMarquee = exceedsClickThreshold(marqueeClientStart, { x: event.clientX, y: event.clientY });
    }

    const join = marqueeG.selectAll<SVGRectElement, null>('rect.marquee').data([null]);
    join
      .enter()
      .append('rect')
      .attr('class', 'marquee')
      .attr('fill', 'rgba(59,130,246,0.1)')
      .attr('stroke', '#3b82f6')
      .attr('stroke-dasharray', '4 2')
      .merge(join as never)
      .attr('x', x)
      .attr('y', y)
      .attr('width', w)
      .attr('height', h);
  };

  // Node presses are tracked on the window: during a drag the pointer can
  // leave the canvas before it is released.
  const onWindowPointerMove = (event: PointerEvent) => {
    if (!nodePress || event.pointerId !== nodePress.pointerId || nodePress.moved) return;
    nodePress.moved = exceedsClickThreshold(nodePress.start, { x: event.clientX, y: event.clientY });
  };

  const onWindowPointerUp = (event: PointerEvent) => {
    if (!nodePress || event.pointerId !== nodePress.pointerId) return;
    const press = nodePress;
    nodePress = null;
    const moved =
      press.moved || exceedsClickThreshold(press.start, { x: event.clientX, y: event.clientY });
    if (applyNodeChange(nodePointerSelection(press.selection, press.id, press.shift, 'release', moved))) {
      redraw();
    }
  };

  const onWindowPointerCancel = (event: PointerEvent) => {
    if (nodePress && event.pointerId === nodePress.pointerId) nodePress = null;
  };

  // A canceled pointer (for example a touch taken over by the browser)
  // ends the marquee without changing the selection.
  const onPointerCancel = (event: PointerEvent) => {
    if (marqueeStart && event.pointerId === marqueePointer) endMarquee();
  };

  // A box whose pointer never comes up (capture lost to another element or
  // the browser, or the window losing focus mid-drag) ends the same way,
  // instead of staying drawn and following the next press. After a normal
  // release the box has already ended, so `lostpointercapture` finds none.
  const onLostPointerCapture = onPointerCancel;
  const onWindowBlur = () => {
    if (marqueeStart) endMarquee();
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!marqueeStart || event.pointerId !== marqueePointer) return;
    const start = marqueeStart;
    const end = clientToSvg(svg, event.clientX, event.clientY);
    const moved =
      didMarquee || exceedsClickThreshold(marqueeClientStart, { x: event.clientX, y: event.clientY });
    endMarquee();

    if (!moved) {
      // A click on empty canvas clears the selection; Shift keeps it.
      if (!marqueeShift) {
        useStore.getState().clearAllSelection();
        redraw();
      }
      return;
    }

    const { positions, selection } = useStore.getState();
    applyNodeChange(marqueeSelection(marqueeHits(positions, start, end), selection, marqueeShift));
    redraw();
  };

  svg.addEventListener('pointerdown', onPointerDown as EventListener);
  svg.addEventListener('pointermove', onPointerMove as EventListener);
  svg.addEventListener('pointerup', onPointerUp as EventListener);
  svg.addEventListener('pointercancel', onPointerCancel as EventListener);
  svg.addEventListener('lostpointercapture', onLostPointerCapture as EventListener);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('pointermove', onWindowPointerMove);
  window.addEventListener('pointerup', onWindowPointerUp);
  window.addEventListener('pointercancel', onWindowPointerCancel);

  return {
    cancelMarquee() {
      if (marqueeStart) endMarquee();
    },
    cancelNodePress() {
      nodePress = null;
    },
    destroy() {
      svg.removeEventListener('pointerdown', onPointerDown as EventListener);
      svg.removeEventListener('pointermove', onPointerMove as EventListener);
      svg.removeEventListener('pointerup', onPointerUp as EventListener);
      svg.removeEventListener('pointercancel', onPointerCancel as EventListener);
      svg.removeEventListener('lostpointercapture', onLostPointerCapture as EventListener);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerCancel);
    },
  };
}

function clientToSvg(svg: SVGSVGElement, cx: number, cy: number): { x: number; y: number } {
  const pt = svg.createSVGPoint();
  pt.x = cx;
  pt.y = cy;
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: cx, y: cy };
  const transformed = pt.matrixTransform(ctm.inverse());
  return { x: transformed.x, y: transformed.y };
}
