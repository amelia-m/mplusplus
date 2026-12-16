/**
 * When the narrow-screen menu opens and closes (`ui/menu.ts` wires it).
 *
 * On a narrow or short screen the toolbar and global panel fold into a menu
 * that opens over the canvas from the header's Menu button. The menu covers
 * most of the canvas, so anything that leaves it closes it, except while a
 * piece of it is still in use: an open drop-down (Demos, Open recent)
 * takes Escape for itself, and a dialog opened from the menu (Export) keeps
 * it open behind.
 */

export interface MenuState {
  open: boolean;
  /** A drop-down (Demos, Open recent) is showing, inside the menu. */
  dropdownOpen: boolean;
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
      return state.dropdownOpen || state.dialogOpen;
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
 * What happens to focus when `event` closes the menu. A field focused in it
 * is blurred, so the value typed is committed (`change`), and the keyboard
 * goes to the Menu button rather than to the page; Escape sends it there
 * too. A screen turning wide shows the menu's controls again, so focus stays.
 * For the backdrop, `focusInMenuAtPress` says whether focus was in the menu
 * when the press began: the press itself takes focus out of the menu (the
 * browser's default, and an open drop-down letting go) before the click.
 */
export function focusOnClose(
  event: MenuEvent,
  focusInMenu: boolean,
  focusInMenuAtPress = false,
): { blur: boolean; toToggle: boolean } {
  if (event.kind === 'layout' && !event.narrow) return { blur: false, toToggle: false };
  const wasInMenu = focusInMenu || (event.kind === 'backdrop' && focusInMenuAtPress);
  return { blur: focusInMenu, toToggle: wasInMenu || event.kind === 'escape' };
}

/**
 * Whether focus should move to the Menu button when the screen narrows: a
 * control focused on a wide screen is folded away with the closed menu, and
 * the keyboard must not act on it unseen.
 */
export function focusGoesToToggleOnFold(menuOpen: boolean, focusInMenu: boolean): boolean {
  return !menuOpen && focusInMenu;
}
