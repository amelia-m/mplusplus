/**
 * Right-side inspector. Mounts both a node-style inspector and an edge-style
 * inspector and shows whichever is relevant for the current selection. When
 * both nodes and edges are selected, both panels render stacked.
 *
 * The panels are rebuilt only when what they are about changes (the graph or
 * which nodes and edges are selected). Style, global and p-value changes
 * update the control values in place, so a live slider is never replaced
 * under the pointer. Controls show the effective style of the first selected
 * object (`inspectorValues.ts`), the same style the renderer draws, except
 * the WITH/COVAR dash and arrowhead forced in `svg.ts` (see TODO.md).
 *
 * Sliders record one undo entry per scrub (`liveSlider.ts`); every other
 * control commits one entry per change.
 */

import { useStore, type AppState } from '../state/store.js';
import { isGestureActive, onGestureEnd } from '../state/gesture.js';
import {
  FONT_FAMILIES,
  displayNamePatch,
  type EdgeStyle,
  type EdgeStyleOverride,
  type NodeShape,
  type NodeStyle,
  type NodeStyleOverride,
  type StrokeStyle,
  type ArrowheadStyle,
} from '../render/styles.js';
import {
  displayNameField,
  edgeInspectorStyle,
  nodeInspectorStyle,
  residualIds,
  residualSideChoice,
  type ResidualSideChoice,
} from './inspectorValues.js';
import { parseNumberInput, type NumberSpec } from './numberInput.js';
import { formatNumber, wireLiveSlider } from './liveSlider.js';

type Redraw = () => void;

/** A control row plus a setter that shows a value without firing events. */
interface Row<V> {
  el: HTMLElement;
  set(v: V): void;
}

/** Pushes the current state's values into the built controls. */
type Sync = (s: AppState) => void;

export function mountInspector(host: HTMLElement, redraw: Redraw): void {
  host.classList.add('inspector');
  let sync: Sync = () => {};
  let rebuildPending = false;

  const rebuild = (): void => {
    rebuildPending = false;
    // Commit a field still being typed in (a display name) before its panel
    // goes: clicking another node changes the selection on the press, before
    // the field's own `change` fires. Its handler writes to the node it was
    // built for, and a commit that changes nothing stores nothing.
    const typing = document.activeElement;
    if (typing instanceof HTMLInputElement && typing.type === 'text' && host.contains(typing)) {
      typing.dispatchEvent(new Event('change'));
    }
    sync = buildInspector(host, redraw);
    sync(useStore.getState());
  };

  useStore.subscribe((s, prev) => {
    const structural =
      s.graph !== prev.graph ||
      !sameSet(s.selection, prev.selection) ||
      !sameSet(s.edgeSelection, prev.edgeSelection);
    if (structural) {
      // Never swap panels out from under a live gesture; rebuild when it ends.
      if (isGestureActive()) rebuildPending = true;
      else rebuild();
      return;
    }
    if (
      !rebuildPending &&
      (s.nodeStyles !== prev.nodeStyles ||
        s.edgeStyles !== prev.edgeStyles ||
        s.global !== prev.global ||
        s.pValues !== prev.pValues ||
        s.residualSides !== prev.residualSides)
    ) {
      sync(s);
    }
  });
  onGestureEnd(() => {
    if (rebuildPending) rebuild();
  });
  rebuild();
}

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

/** Build the panels for the current selection; returns their value sync. */
function buildInspector(host: HTMLElement, redraw: Redraw): Sync {
  const { selection, edgeSelection, graph } = useStore.getState();
  host.innerHTML = '';
  if (!graph) {
    host.classList.add('empty');
    host.append(emptyMessage('Open a .dgm or .out file to begin.'));
    return () => {};
  }
  if (selection.size === 0 && edgeSelection.size === 0) {
    host.classList.add('empty');
    host.append(emptyMessage('Select a node or edge to edit its style.'));
    return () => {};
  }
  host.classList.remove('empty');

  const syncs: Sync[] = [];
  if (selection.size > 0) {
    const panel = buildNodePanel(Array.from(selection), redraw);
    host.append(panel.el);
    syncs.push((s) => {
      const style = nodeInspectorStyle(s);
      if (style) panel.set(style);
    });
    const withResidual = residualIds(useStore.getState(), selection);
    if (withResidual.length > 0) {
      const residuals = buildResidualPanel(withResidual, redraw);
      host.append(residuals.el);
      syncs.push((s) => residuals.set(residualSideChoice(s, withResidual)));
    }
  }
  if (edgeSelection.size > 0) {
    const panel = buildEdgePanel(Array.from(edgeSelection), redraw);
    host.append(panel.el);
    syncs.push((s) => {
      const style = edgeInspectorStyle(s);
      if (style) panel.set(style);
    });
  }
  return (s) => {
    for (const fn of syncs) fn(s);
  };
}

function emptyMessage(text: string): HTMLElement {
  const p = document.createElement('p');
  p.className = 'inspector-empty';
  p.textContent = text;
  return p;
}

const STROKE_STYLES: [StrokeStyle, string][] = [
  ['solid', 'Solid'],
  ['dashed', 'Dashed'],
  ['dotted', 'Dotted'],
];
const FONT_OPTIONS: [string, string][] = FONT_FAMILIES.map((f) => [f, f]);
const STROKE_WIDTH: NumberSpec & { step: number } = { min: 0.5, max: 10, step: 0.1 };
const FONT_SIZE: NumberSpec & { step: number } = { min: 8, max: 32, step: 1, integer: true };

/** Collects rows and a combined setter for a panel. */
function panelOf<S>(title: string, rows: Row<S>[]): Row<S> {
  const panel = makePanel(title);
  panel.append(...rows.map((r) => r.el));
  return {
    el: panel,
    set: (style) => {
      for (const r of rows) r.set(style);
    },
  };
}

/** Adapt a row of value `V` to read its value out of a whole style `S`. */
function bind<S, V>(row: Row<V>, pick: (s: S) => V): Row<S> {
  return { el: row.el, set: (s) => row.set(pick(s)) };
}

// ----------------- node panel -----------------

function buildNodePanel(ids: string[], redraw: Redraw): Row<NodeStyle> {
  const commit = (patch: NodeStyleOverride): void => {
    useStore.getState().setNodeStyles(ids, patch);
    redraw();
  };
  return panelOf<NodeStyle>(`Nodes (${ids.length})`, [
    ...displayNameRows(redraw),
    bind(colorRow('Fill', (v) => commit({ fill: v })), (s) => s.fill),
    bind(colorRow('Stroke', (v) => commit({ stroke: v })), (s) => s.stroke),
    bind(
      sliderNumberRow('Stroke width', STROKE_WIDTH, (v) => commit({ strokeWidth: v })),
      (s) => s.strokeWidth,
    ),
    bind(
      selectRow('Stroke style', STROKE_STYLES, (v) => commit({ strokeStyle: v })),
      (s) => s.strokeStyle,
    ),
    bind(
      selectRow<NodeShape | ''>(
        'Shape',
        [
          ['', 'Default for kind'],
          ['ellipse', 'Ellipse'],
          ['rect', 'Rectangle'],
          ['rounded-rect', 'Rounded rect'],
          ['diamond', 'Diamond'],
        ],
        (v) => commit({ shape: v === '' ? null : v }),
      ),
      (s) => s.shape ?? '',
    ),
    bind(
      selectRow('Font family', FONT_OPTIONS, (v) => commit({ labelFontFamily: v })),
      (s) => s.labelFontFamily,
    ),
    bind(
      sliderNumberRow('Font size', FONT_SIZE, (v) => commit({ labelFontSize: v })),
      (s) => s.labelFontSize,
    ),
    bind(
      colorRow('Font color', (v) => commit({ labelFontColor: v })),
      (s) => s.labelFontColor,
    ),
  ]);
}

/**
 * A read-only Mplus name and an editable Display name for the first selected
 * node (Amelia, 2026-11-02 and 2026-11-03). The name commits on `change`
 * (Enter or leaving the field), so one typed name is one undo entry. With
 * more than one node selected the field is disabled: a name belongs to one
 * variable. Empty, whitespace-only or Mplus's own name stores nothing
 * (`displayNamePatch`).
 */
function displayNameRows(redraw: Redraw): Row<NodeStyle>[] {
  const field = displayNameField(useStore.getState());
  if (!field) return [];
  const node = { id: field.id, label: field.mplusName };

  const mplus = document.createElement('span');
  mplus.textContent = field.editable ? field.mplusName : `${field.mplusName} (first selected)`;

  const inp = document.createElement('input');
  inp.type = 'text';
  inp.placeholder = field.mplusName;
  inp.disabled = !field.editable;
  inp.title = field.editable
    ? 'Drawn instead of the Mplus name; empty uses the Mplus name'
    : 'Select one variable to change its display name';
  inp.setAttribute('aria-label', 'Display name');
  const showStored = (): void => {
    inp.value = useStore.getState().nodeStyles[node.id]?.displayName ?? '';
  };
  inp.addEventListener('change', () => {
    useStore.getState().setNodeStyles([node.id], displayNamePatch(node, inp.value));
    redraw();
    // Show the name as stored: trimmed, or empty when it equals Mplus's
    // (a commit that changes nothing fires no store update).
    showStored();
  });

  return [
    { el: row('Mplus name', mplus), set: () => {} },
    {
      el: row('Display name', inp),
      set: (s) => {
        // Never replace text the user is typing; it commits on change.
        if (document.activeElement !== inp) inp.value = s.displayName ?? '';
      },
    },
  ];
}

// ----------------- residual panel -----------------

const RESIDUAL_SIDES: [ResidualSideChoice, string][] = [
  ['', 'Layout default'],
  ['top', 'Top'],
  ['right', 'Right'],
  ['bottom', 'Bottom'],
  ['left', 'Left'],
  ['mixed', 'Mixed'],
];

/**
 * Which side the selected variables' residuals go on, for all of them at
 * once (Amelia, 2026-11-03). "Mixed" is shown when they differ, and cannot
 * be chosen; choosing a side then applies it to all of them.
 */
function buildResidualPanel(ids: string[], redraw: Redraw): Row<ResidualSideChoice> {
  const side = selectRow(
    'Side',
    RESIDUAL_SIDES,
    (v) => {
      if (v === 'mixed') return;
      useStore.getState().setResidualSides(ids, v === '' ? null : v);
      redraw();
      // A choice that changed nothing (Layout default over sides that are
      // all the layout's but differ) fires no store update, so show the
      // state again here rather than leave the select on the choice.
      side.set(residualSideChoice(useStore.getState(), ids));
    },
    new Set<ResidualSideChoice>(['mixed']),
  );
  return panelOf(`Residuals (${ids.length})`, [side]);
}

// ----------------- edge panel -----------------

function buildEdgePanel(ids: string[], redraw: Redraw): Row<EdgeStyle> {
  const commit = (patch: EdgeStyleOverride): void => {
    useStore.getState().setEdgeStyles(ids, patch);
    redraw();
  };
  return panelOf<EdgeStyle>(`Edges (${ids.length})`, [
    bind(colorRow('Stroke', (v) => commit({ stroke: v })), (s) => s.stroke),
    bind(
      sliderNumberRow('Stroke width', STROKE_WIDTH, (v) => commit({ strokeWidth: v })),
      (s) => s.strokeWidth,
    ),
    bind(
      selectRow('Stroke style', STROKE_STYLES, (v) => commit({ strokeStyle: v })),
      (s) => s.strokeStyle,
    ),
    bind(
      selectRow<ArrowheadStyle>(
        'Arrowhead',
        [
          ['default', 'Default'],
          ['open', 'Open'],
          ['none', 'None'],
        ],
        (v) => commit({ arrowhead: v }),
      ),
      (s) => s.arrowhead,
    ),
    bind(
      selectRow('Label font', FONT_OPTIONS, (v) => commit({ labelFontFamily: v })),
      (s) => s.labelFontFamily,
    ),
    bind(
      sliderNumberRow('Label font size', FONT_SIZE, (v) => commit({ labelFontSize: v })),
      (s) => s.labelFontSize,
    ),
    bind(
      colorRow('Label color', (v) => commit({ labelFontColor: v })),
      (s) => s.labelFontColor,
    ),
    bind(
      decimalsRow((v) => commit({ decimals: v })),
      (s) => s.decimals,
    ),
    bind(
      checkboxRow('Show label', (v) => commit({ labelVisible: v })),
      (s) => s.labelVisible,
    ),
  ]);
}

// ----------------- DOM helpers -----------------

function makePanel(title: string): HTMLDivElement {
  const div = document.createElement('div');
  div.className = 'inspector-panel';
  const h = document.createElement('h3');
  h.textContent = title;
  div.append(h);
  return div;
}

/** Ids for labels and their controls, unique within the page. */
let nextControlId = 0;

/**
 * A labelled row. The label is tied to its control (`htmlFor`), so a screen
 * reader names the control and a click on the label focuses it; a control
 * inside a wrapper (a slider pair) is named by the label's id instead.
 */
function row(label: string, control: HTMLElement): HTMLDivElement {
  const r = document.createElement('div');
  r.className = 'inspector-row';
  const lbl = document.createElement('label');
  lbl.textContent = label;
  lbl.id = `inspector-label-${++nextControlId}`;
  if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement) {
    control.id ||= `inspector-control-${nextControlId}`;
    lbl.htmlFor = control.id;
  } else {
    for (const inner of control.querySelectorAll('input, select')) {
      if (!inner.hasAttribute('aria-label')) inner.setAttribute('aria-labelledby', lbl.id);
    }
  }
  r.append(lbl, control);
  return r;
}

function colorRow(label: string, onChange: (v: string) => void): Row<string> {
  const inp = document.createElement('input');
  inp.type = 'color';
  inp.addEventListener('change', () => onChange(inp.value));
  return {
    el: row(label, inp),
    set: (v) => {
      inp.value = v;
    },
  };
}

function selectRow<V extends string>(
  label: string,
  options: [V, string][],
  onChange: (v: V) => void,
  /** Values that can be shown but not chosen. */
  shownOnly: ReadonlySet<V> = new Set(),
): Row<V> {
  const sel = document.createElement('select');
  for (const [val, text] of options) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = text;
    opt.disabled = shownOnly.has(val);
    sel.append(opt);
  }
  sel.addEventListener('change', () => {
    const match = options.find((o) => o[0] === sel.value);
    if (match) onChange(match[0]);
  });
  return {
    el: row(label, sel),
    set: (v) => {
      sel.value = v;
    },
  };
}

/**
 * A slider and a number box for one value. The slider scrubs live inside one
 * undo gesture; the number box commits once on `change`, through the shared
 * parse-and-clamp (empty or invalid input leaves the value unchanged).
 */
function sliderNumberRow(
  label: string,
  spec: NumberSpec & { step: number },
  onChange: (v: number) => void,
): Row<number> {
  const wrap = document.createElement('div');
  wrap.className = 'slider-pair';
  const slider = document.createElement('input');
  slider.type = 'range';
  const num = document.createElement('input');
  num.type = 'number';
  // The slider takes the row's label (row()); the box says it is the same value.
  num.setAttribute('aria-label', `${label}, value`);
  for (const el of [slider, num]) {
    el.min = String(spec.min);
    el.max = String(spec.max);
    el.step = String(spec.step);
  }
  /** The value currently shown (from the store or the last commit). */
  let shown = spec.min;
  const show = (v: number): void => {
    shown = v;
    slider.value = String(v);
    num.value = formatNumber(v);
  };

  wireLiveSlider(slider, spec, (v) => {
    shown = v;
    num.value = formatNumber(v);
    onChange(v);
  });
  num.addEventListener('change', () => {
    const v = parseNumberInput(num.value, spec);
    if (v === null) {
      show(shown);
      return;
    }
    show(v);
    onChange(v);
  });

  wrap.append(slider, num);
  return { el: row(label, wrap), set: show };
}

function decimalsRow(onChange: (v: number | null) => void): Row<number | null> {
  const sel = document.createElement('select');
  const optGlobal = document.createElement('option');
  optGlobal.value = '';
  optGlobal.textContent = 'Use global';
  sel.append(optGlobal);
  for (let i = 0; i <= 6; i++) {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = String(i);
    sel.append(opt);
  }
  sel.addEventListener('change', () => {
    onChange(sel.value === '' ? null : Number(sel.value));
  });
  return {
    el: row('Decimals', sel),
    set: (v) => {
      sel.value = v == null ? '' : String(v);
    },
  };
}

function checkboxRow(label: string, onChange: (v: boolean) => void): Row<boolean> {
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.addEventListener('change', () => onChange(cb.checked));
  return {
    el: row(label, cb),
    set: (v) => {
      cb.checked = v;
    },
  };
}
