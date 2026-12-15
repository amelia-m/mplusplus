/**
 * When the narrow-screen menu opens and closes (`ui/menu.ts` wires it).
 *
 * On a narrow or short screen the toolbar and global panel fold into a menu
 * that opens over the canvas from the header's Menu button. The menu covers
 * most of the canvas, so anything that leaves it closes it, except while a
 * piece of it is still in use: the Open recent list takes Escape for itself,
 * and a dialog opened from the menu (Export) keeps it open behind.
 */

/**
 * The narrow-screen media query. It must match the one in `style.css` that
 * folds the toolbar and global panel into the menu.
 */
export const NARROW_LAYOUT_QUERY = '(max-width: 800px), (max-height: 500px)';

export interface MenuState {
  open: boolean;
  /** The Open recent list is showing (inside the menu). */
  recentListOpen: boolean;
  /** A modal dialog is open (the export dialog, opened from the menu). */
  dialogOpen: boolean;
}

export type MenuEvent =
  /** The Menu button. */
  | { kind: 'toggle' }
  | { kind: 'escape' }
  /** A press on the backdrop behind the open menu. */
  | { kind: 'backdrop' }
  /** Focus left the header for another element (not for nowhere). */
  | { kind: 'focus-left'; toDialog: boolean }
  /** The screen stopped (or started) matching `NARROW_LAYOUT_QUERY`. */
  | { kind: 'layout'; narrow: boolean };

/** Whether the menu is open after `event`. */
export function nextMenuOpen(state: MenuState, event: MenuEvent): boolean {
  if (event.kind === 'toggle') return !state.open;
  if (!state.open) return false;
  switch (event.kind) {
    case 'escape':
      return state.recentListOpen || state.dialogOpen;
    case 'backdrop':
      return false;
    case 'focus-left':
      return event.toDialog || state.dialogOpen;
    case 'layout':
      // On a wide screen the toolbar and panel are always shown; a menu
      // left open would reappear over the canvas when the screen narrows.
      return event.narrow;
  }
}
