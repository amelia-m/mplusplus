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
   * The backdrop behind the open menu asked to close it (`backdropStep`): a
   * press on it ended, or a click reached it.
   */
  | { kind: 'backdrop' }
  /** Focus left the header for another element (not for nowhere). */
  | { kind: 'focus-left'; toDialog: boolean }
  /** The Menu button was shown or hidden: `narrow` is whether the menu layout applies. */
  | { kind: 'layout'; narrow: boolean }
  /**
   * The canvas shows something new (a diagram opened or laid out again, or
   * fitted), which the open menu would hide.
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
    case 'canvas-changed':
      return false;
    case 'focus-left':
      return event.toDialog || state.dialogOpen;
    case 'layout':
      // On a wide screen the toolbar and panel are always shown; a menu
      // left open would reappear over the canvas when the screen narrows.
      return event.narrow;
  }
}

/**
 * How long, in milliseconds, the backdrop stays after a press on it closed
 * the menu, unless a click reaches it first: long enough for the click a
 * browser sends after a release (style.css gives the backdrop touch-action:
 * manipulation, so no double-tap wait delays it), which must not land on
 * what the backdrop covers.
 */
export const BACKDROP_LINGER_MS = 400;

/** The backdrop behind the menu. */
export interface BackdropState {
  shown: boolean;
  /** The menu in front of it is open (it closes when this asks it to). */
  menuOpen: boolean;
  /** Pointer ids pressed on the backdrop with the main button, not yet ended. */
  presses: readonly number[];
}

export const BACKDROP_HIDDEN: BackdropState = { shown: false, menuOpen: false, presses: [] };

export type BackdropInput =
  | { kind: 'menu-opened' }
  /** The menu closed by any way but the backdrop (button, Escape, focus, layout). */
  | { kind: 'menu-closed' }
  /**
   * A pointer went down anywhere. `primary` marks the first pointer of a new
   * gesture (the first finger down, or any mouse press): every earlier press
   * has ended by then, whether or not its end event arrived.
   */
  | { kind: 'press'; pointerId: number; onBackdrop: boolean; mainButton: boolean; primary: boolean }
  /** A pointer went up anywhere; `onBackdrop` is where. */
  | { kind: 'release'; pointerId: number; onBackdrop: boolean }
  /** The browser canceled a pointer (it took a swipe as a pan). */
  | { kind: 'cancel'; pointerId: number }
  | { kind: 'click-on-backdrop' }
  /** `BACKDROP_LINGER_MS` passed since the timer was armed. */
  | { kind: 'linger-elapsed' };

export interface BackdropStep {
  state: BackdropState;
  /** Ask the menu to close (`{ kind: 'backdrop' }`). */
  closeMenu: boolean;
  /** Arm the linger timer, clear it, or leave it as it is. */
  timer: 'arm' | 'clear' | 'keep';
}

/**
 * The backdrop's next state for `input`. A press with the main button on the
 * shown backdrop closes the menu when it ends: released on it (a tap, a
 * click, a swipe the browser does not pan) or canceled (a swipe it pans). A
 * press begun elsewhere (in the menu), with another button, or dragged off
 * the backdrop before release does not. Once the menu is closed, the backdrop
 * stays until a click reaches it, or until the linger ends with no press held
 * on it, so no click lands on what it covers.
 */
export function backdropStep(state: BackdropState, input: BackdropInput): BackdropStep {
  const step = (next: BackdropState, closeMenu = false, timer: BackdropStep['timer'] = 'keep'): BackdropStep => ({
    state: next,
    closeMenu,
    timer,
  });
  const without = (id: number, from: readonly number[] = state.presses) => from.filter((p) => p !== id);
  // With the menu closed and nothing held, the backdrop goes once the linger ends.
  const settle = (next: BackdropState, closeMenu = false): BackdropStep =>
    step(next, closeMenu, !next.menuOpen && next.presses.length === 0 ? 'arm' : 'keep');
  switch (input.kind) {
    case 'menu-opened':
      return step({ shown: true, menuOpen: true, presses: [] }, false, 'clear');
    case 'menu-closed':
      // A press still held on the backdrop keeps it until that press ends.
      if (state.presses.length > 0) return step({ ...state, menuOpen: false });
      return step(BACKDROP_HIDDEN, false, 'clear');
    case 'press': {
      // A lost end event must not leave a press recorded forever (and the
      // backdrop, unseen, over the page): a new gesture forgets old presses.
      const earlier = input.primary ? [] : without(input.pointerId);
      if (input.onBackdrop && input.mainButton && state.shown) {
        // A press held on the backdrop keeps it: no linger may end under it.
        return step({ ...state, presses: [...earlier, input.pointerId] }, false, 'clear');
      }
      if (earlier.length === state.presses.length) return step(state);
      return settle({ ...state, presses: earlier });
    }
    case 'release':
    case 'cancel': {
      if (!state.presses.includes(input.pointerId)) return step(state);
      const ends = state.menuOpen && (input.kind === 'cancel' || input.onBackdrop);
      return settle({ ...state, menuOpen: state.menuOpen && !ends, presses: without(input.pointerId) }, ends);
    }
    case 'click-on-backdrop':
      if (!state.shown) return step(state);
      if (state.presses.length > 0) return step({ ...state, menuOpen: false }, state.menuOpen);
      return step(BACKDROP_HIDDEN, state.menuOpen, 'clear');
    case 'linger-elapsed':
      if (state.menuOpen || state.presses.length > 0) return step(state);
      return step(BACKDROP_HIDDEN, false, 'clear');
  }
}
