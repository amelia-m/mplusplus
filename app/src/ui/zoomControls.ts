/**
 * Zoom buttons in the canvas's corner: zoom out, the zoom as a percentage
 * (a press goes to 100%), zoom in, and Fit. The wheel, a pinch and the
 * toolbar's Fit still work; these make zoom visible and reachable by touch
 * and keyboard. What they show is `zoomControlsState` (`render/zoom.ts`).
 */
import type { ZoomControlsState } from '../render/zoom.js';

export interface ZoomControlHooks {
  zoomIn(): void;
  zoomOut(): void;
  /** Go to 100%. */
  actualSize(): void;
  fit(): void;
}

export interface ZoomControls {
  update(state: ZoomControlsState): void;
}

export function mountZoomControls(host: HTMLElement, hooks: ZoomControlHooks): ZoomControls {
  const bar = document.createElement('div');
  bar.className = 'zoom-controls';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Zoom');
  bar.hidden = true;

  const make = (text: string, label: string, fn: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = text;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', fn);
    return b;
  };
  const out = make('−', 'Zoom out', hooks.zoomOut);
  const readout = make('', 'Zoom to 100%', hooks.actualSize);
  readout.classList.add('zoom-readout');
  const zin = make('+', 'Zoom in', hooks.zoomIn);
  const fit = make('Fit', 'Show the whole diagram', hooks.fit);
  bar.append(out, readout, zin, fit);
  host.append(bar);

  return {
    update(state) {
      bar.hidden = !state.shown;
      readout.textContent = state.percent;
      readout.setAttribute('aria-label', `Zoom ${state.percent}; zoom to 100%`);
      out.disabled = !state.canZoomOut;
      zin.disabled = !state.canZoomIn;
    },
  };
}
