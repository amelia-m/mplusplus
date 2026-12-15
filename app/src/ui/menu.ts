/**
 * The narrow-screen menu's DOM wiring. Which events open and close it, and
 * when the backdrop behind it goes, are decided by `nextMenuOpen` and
 * `backdropStep` (`ui/menuState.ts`); the layout is `style.css`'s.
 */
import {
  BACKDROP_HIDDEN,
  BACKDROP_LINGER_MS,
  backdropStep,
  nextMenuOpen,
  type BackdropInput,
  type BackdropState,
  type MenuEvent,
} from './menuState.js';
import { CLOSE_RECENT_LIST_EVENT } from './recentMenu.js';

export interface MenuElements {
  /** The header holding the Menu button and the menu; gets `menu-open`. */
  header: HTMLElement;
  toggle: HTMLButtonElement;
  /** The backdrop behind the open menu: a tap, click or swipe there closes the menu without reaching the canvas. */
  backdrop: HTMLElement;
}

export interface MenuHandle {
  /** The canvas shows something new (a diagram opened, laid out again or fitted): the open menu closes so it can be seen. */
  canvasChanged(): void;
}

export function mountMenu({ header, toggle, backdrop }: MenuElements): MenuHandle {
  const isOpen = () => header.classList.contains('menu-open');
  const menu = header.querySelector('.menu');

  let backdropState: BackdropState = BACKDROP_HIDDEN;
  let lingerTimer: number | undefined;
  const feed = (input: BackdropInput): void => {
    const step = backdropStep(backdropState, input);
    backdropState = step.state;
    backdrop.hidden = !step.state.shown;
    if (step.timer !== 'keep') window.clearTimeout(lingerTimer);
    if (step.timer === 'arm') lingerTimer = window.setTimeout(() => feed({ kind: 'linger-elapsed' }), BACKDROP_LINGER_MS);
    if (step.closeMenu) apply({ kind: 'backdrop' });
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
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Close menu' : 'Menu';
    // Closed from the backdrop, the backdrop already knows (backdropStep).
    if (open) feed({ kind: 'menu-opened' });
    else if (event.kind !== 'backdrop') feed({ kind: 'menu-closed' });
    if (!open && focusToggle) toggle.focus();
  };

  toggle.addEventListener('click', () => apply({ kind: 'toggle' }));
  // Every press and release, wherever it lands, so backdropStep can tell a
  // press on the backdrop from one begun in the menu.
  window.addEventListener(
    'pointerdown',
    (e) =>
      feed({
        kind: 'press',
        pointerId: e.pointerId,
        onBackdrop: e.target === backdrop,
        mainButton: e.button === 0,
        primary: e.isPrimary,
      }),
    true,
  );
  window.addEventListener('pointerup', (e) => feed({ kind: 'release', pointerId: e.pointerId, onBackdrop: e.target === backdrop }), true);
  window.addEventListener('pointercancel', (e) => feed({ kind: 'cancel', pointerId: e.pointerId }), true);
  backdrop.addEventListener('click', () => feed({ kind: 'click-on-backdrop' }));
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
      // An Escape that ends an input method's composition belongs to it.
      if (e.key === 'Escape' && !e.isComposing) apply({ kind: 'escape' }, true);
    },
    true,
  );
  // The menu layout applies while style.css shows the Menu button, so the
  // breakpoint is written in one place only. The button's box changes size
  // when it is shown or hidden, which is when this needs to run.
  new ResizeObserver(() => {
    const narrow = toggle.getClientRects().length > 0;
    apply({ kind: 'layout', narrow });
    // A control focused on a wide screen is folded away with the menu: the
    // keyboard goes to the Menu button instead of acting on it unseen.
    // (Chromium was seen to drop such focus to the page itself; a browser
    // that keeps it on the hidden control is what this is for.)
    if (narrow && !isOpen() && menu?.contains(document.activeElement)) toggle.focus();
  }).observe(toggle);

  return {
    canvasChanged: () => apply({ kind: 'canvas-changed' }),
  };
}
