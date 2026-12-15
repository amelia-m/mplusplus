/**
 * The narrow-screen menu's DOM wiring. Which events open and close it is
 * decided by `nextMenuOpen` (`ui/menuState.ts`); the layout is `style.css`'s.
 */
import { BACKDROP_LINGER_MS, nextMenuOpen, type MenuEvent } from './menuState.js';
import { CLOSE_RECENT_LIST_EVENT } from './recentMenu.js';

export interface MenuElements {
  /** The header holding the Menu button and the menu; gets `menu-open`. */
  header: HTMLElement;
  toggle: HTMLButtonElement;
  /** The backdrop behind the open menu: a tap, click or swipe there closes the menu without reaching the canvas. */
  backdrop: HTMLElement;
}

export function mountMenu({ header, toggle, backdrop }: MenuElements): void {
  const isOpen = () => header.classList.contains('menu-open');

  // Pointers pressed on the backdrop with the main button, by id.
  const presses = new Set<number>();
  let lingerTimer: number | undefined;
  const hideBackdrop = (): void => {
    window.clearTimeout(lingerTimer);
    presses.clear();
    backdrop.hidden = true;
  };
  // After a press on the backdrop closes the menu, the backdrop stays (it is
  // transparent) until the click that may follow the release reaches it, or
  // for a moment if none does: whatever is under it (the notice's Discard
  // button) never gets that click, in any browser.
  const lingerThenHide = (): void => {
    window.clearTimeout(lingerTimer);
    lingerTimer = window.setTimeout(hideBackdrop, BACKDROP_LINGER_MS);
  };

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
    if (open) {
      window.clearTimeout(lingerTimer);
      backdrop.hidden = false;
    } else if (event.kind !== 'backdrop') {
      hideBackdrop();
    }
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Close menu' : 'Menu';
    if (!open && focusToggle) toggle.focus();
  };

  toggle.addEventListener('click', () => apply({ kind: 'toggle' }));
  // A press with the main button on the backdrop closes the menu when it
  // ends: released (a tap, a click, a swipe the browser does not pan) or
  // canceled (a swipe it pans). A press begun in the menu, or with another
  // button, does not.
  backdrop.addEventListener('pointerdown', (e) => {
    if (e.button === 0) presses.add(e.pointerId);
  });
  const endPress = (e: PointerEvent): void => {
    if (!presses.delete(e.pointerId)) return;
    apply({ kind: 'backdrop' });
    lingerThenHide();
  };
  backdrop.addEventListener('pointerup', endPress);
  backdrop.addEventListener('pointercancel', endPress);
  backdrop.addEventListener('click', () => {
    if (isOpen()) apply({ kind: 'backdrop' });
    hideBackdrop();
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
