/**
 * Header toolbar: open a file, a demo or a recent autosaved diagram
 * (`ui/recentMenu.ts`, when the `recent` hooks are given), align and distribute the selected nodes, rotate or flip
 * the selection or the whole diagram and grow a selection of factors to
 * their measurement blocks (`render/arrange.ts`), undo and redo (through
 * `state/history.ts`), re-run the layout, fit the view, export (`render/export.ts`, when
 * the `onExport` hook is given) and switch the page theme.
 */
import { alignSelected, distributeSelected, type AlignMode, type DistributeMode } from '../render/align.js';
import { arrangeSelected, selectBlocks } from '../render/arrange.js';
import type { TransformOp } from '../layout/transform.js';
import type { ExportKind } from '../render/export.js';
import { redoHistory, undoHistory } from '../state/history.js';
import { nextTheme, parseTheme, themeLabel, THEME_KEY, type ThemeChoice } from './theme.js';
import { mountRecentMenu, type RecentMenuHooks } from './recentMenu.js';
import { mountDropdown } from './dropdown.js';
import { openHelpDialog } from './help.js';
import { useStore } from '../state/store.js';
import { toolbarAvailability, type ToolbarAction } from './toolbarState.js';

const SELECT_BLOCK_MESSAGES = {
  'no-selection': 'Select a factor first: Select block adds what it measures.',
  'no-factor': 'Select a factor (an ellipse): Select block adds what it measures.',
  complete: 'The selected factors’ blocks are already selected.',
} as const;

/** A demo the toolbar's Demos list offers (`ui/demos.ts`). */
export interface ToolbarDemo {
  label: string;
  open(): void;
}

export interface ToolbarHooks {
  /** Show the file picker (the drop zone's, hidden once a file is open). */
  onOpenFile(): void;
  /** The demos for the Demos list; without any, it is not shown. */
  demos?: ToolbarDemo[];
  onRedraw(): void;
  onRelayout(): void;
  /** Fit the whole diagram in the canvas (the View group's Fit button). */
  onFit(): void;
  /** Show a short message (a toast). */
  onMessage(text: string): void;
  /**
   * Open the export dialog for `kind` (`ui/exportDialog.ts`). Without it the
   * Export group is not shown.
   */
  onExport?(kind: ExportKind): void;
  /**
   * The Open recent menu's hooks (`ui/recentMenu.ts`). Without them (no
   * browser storage, so nothing is kept) the Recent group is not shown.
   */
  recent?: RecentMenuHooks;
}

export function mountToolbar(host: HTMLElement, hooks: ToolbarHooks): void {
  host.innerHTML = '';
  host.classList.add('toolbar');

  const make = (label: string, cls: string, fn: () => void): HTMLButtonElement => {
    const btn = document.createElement('button');
    btn.textContent = label;
    btn.className = cls;
    btn.type = 'button';
    btn.addEventListener('click', fn);
    return btn;
  };

  // Buttons that need a diagram, a selection or history, by what they do.
  const byAction = new Map<ToolbarAction, HTMLButtonElement[]>();
  const act = (action: ToolbarAction, btn: HTMLButtonElement): HTMLButtonElement => {
    byAction.set(action, [...(byAction.get(action) ?? []), btn]);
    btn.dataset.title = btn.title;
    return btn;
  };

  const align = (mode: AlignMode) => () => {
    alignSelected(mode);
    hooks.onRedraw();
  };
  const arrange = (op: TransformOp) => () => {
    if (arrangeSelected(op)) hooks.onRedraw();
    else hooks.onMessage('Finish the drag first, then rotate or flip.');
  };
  const titled = (btn: HTMLButtonElement, title: string): HTMLButtonElement => {
    btn.title = title;
    return btn;
  };
  const distribute = (mode: DistributeMode) => () => {
    distributeSelected(mode);
    hooks.onRedraw();
  };

  const group = (title: string, ...children: HTMLElement[]): HTMLDivElement => {
    const wrap = document.createElement('div');
    wrap.className = 'toolbar-group';
    const lbl = document.createElement('span');
    lbl.className = 'toolbar-group-label';
    lbl.textContent = title;
    wrap.append(lbl, ...children);
    return wrap;
  };

  // Open another file once the drop zone is gone, and on a phone, which
  // cannot drop files at all.
  const file: HTMLElement[] = [
    titled(make('Open file…', 'btn', () => hooks.onOpenFile()), 'Open an Mplus .dgm or .out file'),
  ];
  if (hooks.demos && hooks.demos.length > 0) file.push(demosMenu(hooks.demos));
  if (hooks.recent) file.push(mountRecentMenu(hooks.recent));
  host.append(group('File', ...file));
  host.append(
    group(
      'Align',
      act('align', make('Left', 'btn', align('left'))),
      act('align', make('Right', 'btn', align('right'))),
      act('align', make('Top', 'btn', align('top'))),
      act('align', make('Bottom', 'btn', align('bottom'))),
      act('align', make('CenterX', 'btn', align('centerX'))),
      act('align', make('CenterY', 'btn', align('centerY'))),
    ),
    group(
      'Distribute',
      act('distribute', make('Horizontal', 'btn', distribute('horizontal'))),
      act('distribute', make('Vertical', 'btn', distribute('vertical'))),
    ),
    group(
      'Arrange',
      act('arrange', titled(make('Rotate ↺', 'btn', arrange('rotate-ccw')), 'Rotate 90° counter-clockwise (the selected boxes, else the ends of the selected edges, else the whole diagram)')),
      act('arrange', titled(make('Rotate ↻', 'btn', arrange('rotate-cw')), 'Rotate 90° clockwise (the selected boxes, else the ends of the selected edges, else the whole diagram)')),
      act('arrange', titled(make('Flip ↔', 'btn', arrange('flip-h')), 'Flip left to right (the selected boxes, else the ends of the selected edges, else the whole diagram)')),
      act('arrange', titled(make('Flip ↕', 'btn', arrange('flip-v')), 'Flip top to bottom (the selected boxes, else the ends of the selected edges, else the whole diagram)')),
      act('selectBlock', titled(make('Select block', 'btn', () => {
        const result = selectBlocks();
        if (result === 'added') hooks.onRedraw();
        else hooks.onMessage(SELECT_BLOCK_MESSAGES[result]);
      }), 'Add everything the selected factors measure (indicators, and first-order factors of a second-order one) to the selection')),
    ),
    group(
      'History',
      act('undo', make('Undo', 'btn', () => {
        if (undoHistory()) hooks.onRedraw();
      })),
      act('redo', make('Redo', 'btn', () => {
        if (redoHistory()) hooks.onRedraw();
      })),
    ),
    group('Layout', act('relayout', make('Re-run layout', 'btn', () => hooks.onRelayout()))),
  );
  const onExport = hooks.onExport;
  if (onExport) {
    host.append(
      group(
        'Export',
        act('export', titled(make('SVG', 'btn', () => onExport('svg')), 'Download the diagram as SVG, with where it came from')),
        act('export', titled(make('PNG', 'btn', () => onExport('png')), 'Download the diagram as PNG at 2x, with where it came from')),
        act('export', titled(make('PDF', 'btn', () => onExport('pdf')), 'Print the diagram alone; choose Save as PDF in the print dialog')),
      ),
    );
  }
  host.append(
    group(
      'View',
      act(
        'fit',
        titled(
          make('Fit', 'btn', () => hooks.onFit()),
          'Show the whole diagram. Scroll to pan, Ctrl+scroll or pinch to zoom, middle-drag or two fingers to pan.',
        ),
      ),
      themeButton(make),
      titled(make('Help', 'btn', openHelpDialog), 'Gestures, keys, and what each tool acts on'),
    ),
  );

  // Keep every button's state in step with the diagram, the selection and
  // the undo history.
  const temporal = (useStore as unknown as { temporal: TemporalStore }).temporal;
  const update = (): void => {
    const s = useStore.getState();
    const h = temporal.getState();
    const available = toolbarAvailability({
      hasDiagram: s.graph !== null,
      selectedNodes: s.selection.size,
      canUndo: h.pastStates.length > 0,
      canRedo: h.futureStates.length > 0,
    });
    for (const [action, buttons] of byAction) {
      const reason = available[action];
      for (const b of buttons) {
        b.disabled = reason !== null;
        b.title = reason ?? b.dataset.title ?? '';
      }
    }
  };
  useStore.subscribe(update);
  temporal.subscribe(update);
  update();
}

/** The undo history store zundo attaches beside the main store (same cast shape as `state/history.ts`). */
interface TemporalStore {
  getState(): { pastStates: unknown[]; futureStates: unknown[] };
  subscribe(listener: () => void): () => void;
}

/** The Demos drop-down: one button per demo, which closes the list and opens it. */
function demosMenu(demos: ToolbarDemo[]): HTMLElement {
  const { wrap, panel, close } = mountDropdown({
    label: 'Demos',
    title: 'Example diagrams: invented models fitted by Mplus to simulated data',
    className: 'demos-menu',
  });
  const list = document.createElement('ul');
  for (const demo of demos) {
    const li = document.createElement('li');
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'btn';
    open.textContent = demo.label;
    open.addEventListener('click', () => {
      close();
      demo.open();
    });
    li.append(open);
    list.append(li);
  }
  panel.append(list);
  return wrap;
}

/** Reads and remembers the choice; storage can be missing or refuse (private windows). */
function themeButton(make: (label: string, cls: string, fn: () => void) => HTMLButtonElement): HTMLButtonElement {
  let choice: ThemeChoice = 'auto';
  try {
    choice = parseTheme(window.localStorage.getItem(THEME_KEY));
  } catch {
    // keep auto
  }
  const apply = () => {
    if (choice === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = choice;
    btn.textContent = themeLabel(choice);
  };
  const btn = make('', 'btn', () => {
    choice = nextTheme(choice);
    try {
      window.localStorage.setItem(THEME_KEY, choice);
    } catch {
      // works for this page only
    }
    apply();
  });
  btn.title = 'Page colors: follow the system (Auto), Light or Dark. The diagram stays on a white sheet.';
  apply();
  return btn;
}
