/**
 * The narrow-screen menu's DOM wiring. Which events open and close it is
 * decided by `nextMenuOpen` (`ui/menuState.ts`); the layout is `style.css`'s.
 */
import { isBackdropSwipe, nextMenuOpen, type MenuEvent } from './menuState.js';
import { CLOSE_RECENT_LIST_EVENT } from './recentMenu.js';

export interface MenuElements {
  /** The header holding the Menu button and the menu; gets `menu-open`. */
  header: HTMLElement;
  toggle: HTMLButtonElement;
  /** The backdrop behind the open menu: a click or swipe there closes the menu without reaching the canvas. */
  backdrop: HTMLElement;
}

export function mountMenu({ header, toggle, backdrop }: MenuElements): void {
  const isOpen = () => header.classList.contains('menu-open');

  const apply = (event: MenuEvent, focusToggle = false): void => {
    const was = isOpen();
    const open = nextMenuOpen(
      {
        open: was,
        recentListOpen: header.querySelector('.recent-menu-panel:not([hidden])') !== null,
        dialogOpen: document.querySelector('dialog[open]') !== null,
      },
      event,
    );
    if (open === was) return;
    if (!open) {
      // A value typed into a field in the menu is committed on `change`,
      // which a field hidden while focused may never send.
      const active = document.activeElement;
      if (active instanceof HTMLElement && header.contains(active) && active !== toggle) active.blur();
      // An Open recent list left open would show again with the menu.
      document.dispatchEvent(new Event(CLOSE_RECENT_LIST_EVENT));
    }
    header.classList.toggle('menu-open', open);
    backdrop.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Close menu' : 'Menu';
    if (!open && focusToggle) toggle.focus();
  };

  toggle.addEventListener('click', () => apply({ kind: 'toggle' }));
  // A click (press and release both on the backdrop, main button only)
  // closes it, and the backdrop is still there to take the click, so
  // nothing under it (the notice's Discard button) gets it. A swipe sends
  // no click: the browser takes it as a pan and cancels the pointer, or, if
  // it does not, the release ends a swipe (isBackdropSwipe); either closes it.
  backdrop.addEventListener('click', () => apply({ kind: 'backdrop' }));
  const presses = new Map<number, { x: number; y: number }>();
  backdrop.addEventListener('pointercancel', (e) => {
    presses.delete(e.pointerId);
    apply({ kind: 'backdrop' });
  });
  backdrop.addEventListener('pointerdown', (e) => presses.set(e.pointerId, { x: e.clientX, y: e.clientY }));
  backdrop.addEventListener('pointerup', (e) => {
    const from = presses.get(e.pointerId);
    presses.delete(e.pointerId);
    if (from && isBackdropSwipe(e.pointerType, from, { x: e.clientX, y: e.clientY })) apply({ kind: 'backdrop' });
  });
  header.addEventListener('focusout', (e) => {
    const to = e.relatedTarget;
    if (!(to instanceof Element) || header.contains(to)) return;
    apply({ kind: 'focus-left', toDialog: to.closest('dialog[open]') !== null });
  });
  // Capture: this sees an open Open recent list before its own listener
  // closes it on the same Escape (ui/recentMenu.ts).
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') apply({ kind: 'escape' }, true);
    },
    true,
  );
  // The menu layout applies while style.css shows the Menu button, so the
  // breakpoint is written in one place only. The button's box changes size
  // when it is shown or hidden, which is when this needs to run.
  new ResizeObserver(() => {
    apply({ kind: 'layout', narrow: toggle.getClientRects().length > 0 });
  }).observe(toggle);
}
