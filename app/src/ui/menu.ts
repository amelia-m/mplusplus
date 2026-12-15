/**
 * The narrow-screen menu's DOM wiring. Which events open and close it is
 * decided by `nextMenuOpen` (`ui/menuState.ts`); the layout is `style.css`'s.
 */
import { nextMenuOpen, type MenuEvent } from './menuState.js';
import { CLOSE_RECENT_LIST_EVENT } from './recentMenu.js';

export interface MenuElements {
  /** The header holding the Menu button and the menu; gets `menu-open`. */
  header: HTMLElement;
  toggle: HTMLButtonElement;
  /** The backdrop behind the open menu: a press there closes the menu without reaching the canvas. */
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
  // On release, so a swipe closes it as well as a tap: the browser takes a
  // swipe as a scroll and cancels the pointer, which closes it too. (With
  // touch-action: none on the backdrop, a tap soon after such a swipe sent
  // no click in Chromium.) The backdrop is hidden by then, so the click a
  // tap sends would land on whatever is under it (the notice's Discard
  // button): canceling the touchend stops that click. (A mouse click was
  // seen to go to the backdrop itself, in Chromium.)
  backdrop.addEventListener('pointerup', () => apply({ kind: 'backdrop' }));
  backdrop.addEventListener('pointercancel', () => apply({ kind: 'backdrop' }));
  backdrop.addEventListener('touchend', (e) => e.preventDefault(), { passive: false });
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
  // breakpoint is written in one place only.
  window.addEventListener('resize', () => {
    apply({ kind: 'layout', narrow: getComputedStyle(toggle).display !== 'none' });
  });
}
