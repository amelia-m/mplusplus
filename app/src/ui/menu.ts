/**
 * The narrow-screen menu's DOM wiring. Which events open and close it is
 * decided by `nextMenuOpen` (`ui/menuState.ts`); the layout is `style.css`'s.
 */
import { NARROW_LAYOUT_QUERY, nextMenuOpen, type MenuEvent } from './menuState.js';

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
    }
    header.classList.toggle('menu-open', open);
    backdrop.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Close menu' : 'Menu';
    if (!open && focusToggle) toggle.focus();
  };

  toggle.addEventListener('click', () => apply({ kind: 'toggle' }));
  // On click, not on press: hidden at the press, the backdrop would let the
  // release and click land on whatever is under it (the drop zone, the
  // notice's Discard button).
  backdrop.addEventListener('click', () => apply({ kind: 'backdrop' }));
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
  const narrow = window.matchMedia(NARROW_LAYOUT_QUERY);
  narrow.addEventListener('change', () => apply({ kind: 'layout', narrow: narrow.matches }));
}
