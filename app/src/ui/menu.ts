/**
 * The narrow-screen menu's DOM wiring. Which events open and close it is
 * decided by `nextMenuOpen` (`ui/menuState.ts`); the layout is `style.css`'s.
 */
import { focusGoesToToggleOnFold, focusOnClose, nextMenuOpen, type MenuEvent } from './menuState.js';
import { CLOSE_DROPDOWNS_EVENT, DROPDOWN_PANEL_CLASS } from './dropdown.js';

export interface MenuElements {
  /** The header holding the Menu button and the menu; gets `menu-open`. */
  header: HTMLElement;
  toggle: HTMLButtonElement;
  /** The backdrop behind the open menu: a click or swipe there closes the menu without reaching the canvas. */
  backdrop: HTMLElement;
}

export interface MenuHandle {
  /**
   * The canvas is about to show something new (a file or kept diagram
   * opened, the layout run again, the view fitted): the open menu closes so
   * it can be seen. Call it when the action starts, not when it ends, so a
   * menu opened while a layout runs is left open.
   */
  canvasChanged(): void;
  /** Whether the narrow-screen layout applies (style.css shows the Menu button). */
  isNarrow(): boolean;
}

export function mountMenu({ header, toggle, backdrop }: MenuElements): MenuHandle {
  const isOpen = () => header.classList.contains('menu-open');
  const menu = header.querySelector('.menu');
  const focusInMenu = () => menu?.contains(document.activeElement) ?? false;
  // Whether focus was in the menu when the backdrop press that is closing it
  // began (focusOnClose): read once, then forgotten.
  let focusInMenuAtBackdropPress = false;

  /** Apply `event`; true when it opened or closed the menu. */
  const apply = (event: MenuEvent): boolean => {
    const atPress = focusInMenuAtBackdropPress;
    focusInMenuAtBackdropPress = false;
    const was = isOpen();
    const open = nextMenuOpen(
      {
        open: was,
        dropdownOpen: header.querySelector(`.${DROPDOWN_PANEL_CLASS}:not([hidden])`) !== null,
        dialogOpen: document.querySelector('dialog[open]') !== null,
      },
      event,
    );
    if (open === was) return false;
    const focus = open ? { blur: false, toToggle: false } : focusOnClose(event, focusInMenu(), atPress);
    if (focus.blur && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    // A drop-down (Demos, Open recent) left open would show again with the menu.
    if (!open) document.dispatchEvent(new Event(CLOSE_DROPDOWNS_EVENT));
    header.classList.toggle('menu-open', open);
    backdrop.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Close menu' : 'Menu';
    if (focus.toToggle) toggle.focus();
    return true;
  };

  toggle.addEventListener('click', () => apply({ kind: 'toggle' }));
  // A click (press and release both on the backdrop, main button only)
  // closes it, and the backdrop is still there to take the click, so
  // nothing under it (the notice's Discard button) gets it. A swipe sends
  // no click: the browser takes it as a pan and cancels the pointer, and no
  // click follows a cancel. (A swipe a browser does not pan leaves the menu
  // open until a tap: a nuisance, never a click on something unseen.)
  backdrop.addEventListener('pointerdown', () => (focusInMenuAtBackdropPress = focusInMenu()));
  backdrop.addEventListener('click', (e) => {
    // A click with no press of its own (detail 0: assistive technology)
    // must not use a press that ended elsewhere.
    if (e.detail === 0) focusInMenuAtBackdropPress = false;
    apply({ kind: 'backdrop' });
  });
  backdrop.addEventListener('pointercancel', () => apply({ kind: 'backdrop' }));
  header.addEventListener('focusout', (e) => {
    const to = e.relatedTarget;
    if (!(to instanceof Element) || header.contains(to)) return;
    apply({ kind: 'focus-left', toDialog: to.closest('dialog[open]') !== null });
  });
  // Capture: this sees an open drop-down (Demos, Open recent) before its own
  // listener closes it on the same Escape (ui/dropdown.ts).
  document.addEventListener(
    'keydown',
    (e) => {
      // An Escape that ends an input method's composition belongs to it.
      // A used Escape is marked handled, so it does not also clear the
      // diagram's selection (main.ts).
      if (e.key === 'Escape' && !e.isComposing && apply({ kind: 'escape' })) e.preventDefault();
    },
    true,
  );
  // The menu layout applies while style.css shows the Menu button, so the
  // breakpoint is written in one place only. The button's box changes size
  // when it is shown or hidden, which is when this needs to run.
  new ResizeObserver(() => {
    const narrow = toggle.getClientRects().length > 0;
    apply({ kind: 'layout', narrow });
    // A control focused on a wide screen is folded away with the closed
    // menu. (Chromium was seen to drop such focus to the page itself; a
    // browser that keeps it on the hidden control is what this is for.)
    if (narrow && focusGoesToToggleOnFold(isOpen(), focusInMenu())) toggle.focus();
  }).observe(toggle);

  return {
    canvasChanged: () => void apply({ kind: 'canvas-changed' }),
    isNarrow: () => toggle.getClientRects().length > 0,
  };
}
