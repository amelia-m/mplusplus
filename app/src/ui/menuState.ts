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
   * The backdrop behind the open menu was clicked (main button), or a swipe
   * on it ended (`isBackdropSwipe`, or the browser canceled the pointer).
   */
  | { kind: 'backdrop' }
  /** Focus left the header for another element (not for nowhere). */
  | { kind: 'focus-left'; toDialog: boolean }
  /** The Menu button was shown or hidden: `narrow` is whether the menu layout applies. */
  | { kind: 'layout'; narrow: boolean };

/**
 * How far a touch or pen must move, in CSS pixels, before its release on the
 * backdrop counts as a swipe. Beyond a browser's tap distance, so no click
 * follows that release to land under the backdrop once it is hidden.
 */
export const BACKDROP_SWIPE_DISTANCE = 32;

/**
 * Whether a release on the backdrop ends a swipe that closes the menu: a
 * touch or pen that moved `BACKDROP_SWIPE_DISTANCE` or more since its press
 * there. A mouse closes it by a click instead.
 */
export function isBackdropSwipe(
  pointerType: string,
  from: { x: number; y: number },
  to: { x: number; y: number },
): boolean {
  if (pointerType === 'mouse') return false;
  return Math.hypot(to.x - from.x, to.y - from.y) >= BACKDROP_SWIPE_DISTANCE;
}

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
