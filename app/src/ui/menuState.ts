/**
 * When the narrow-screen menu opens and closes (`ui/menu.ts` wires it).
 *
 * On a narrow or short screen the toolbar and global panel fold into a menu
 * that opens over the canvas from the header's Menu button. The menu covers
 * most of the canvas, so anything that leaves it closes it, except while a
 * piece of it is still in use: the Open recent list takes Escape for itself,
 * and a dialog opened from the menu (Export) keeps it open behind.
 */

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
  /**
   * The backdrop behind the open menu was clicked (main button, press and
   * release both on it), or a press on it was canceled (a swipe the browser
   * took as a pan).
   */
  | { kind: 'backdrop' }
  /** Focus left the header for another element (not for nowhere). */
  | { kind: 'focus-left'; toDialog: boolean }
  /** The Menu button was shown or hidden: `narrow` is whether the menu layout applies. */
  | { kind: 'layout'; narrow: boolean }
  /**
   * The canvas is about to show something new (a file or kept diagram
   * opened, the layout run again, the view fitted), which the open menu
   * would hide.
   */
  | { kind: 'canvas-changed' };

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
    case 'canvas-changed':
      // A dialog opened from the menu returns focus to it when it closes.
      return state.dialogOpen;
    case 'layout':
      // On a wide screen the toolbar and panel are always shown; a menu
      // left open would reappear over the canvas when the screen narrows.
      return event.narrow;
  }
}

/**
 * Whether focus should move to the Menu button: when a closed menu (it just
 * closed, or the screen just narrowed and folded it away) still holds focus,
 * so the keyboard does not act on a control that cannot be seen.
 */
export function focusGoesToToggle(menuOpen: boolean, focusInMenu: boolean): boolean {
  return !menuOpen && focusInMenu;
}
