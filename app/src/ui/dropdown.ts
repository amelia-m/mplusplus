/**
 * A toolbar button with a drop-down panel (Demos, Open recent). The panel
 * closes on a second press of its button, Escape, a press outside it, or
 * `CLOSE_DROPDOWNS_EVENT` (the narrow-screen menu holding it closed,
 * `ui/menu.ts`); where focus goes then is `focusWhenEntriesGo`.
 */

/**
 * Dispatched on `document` to close every drop-down without a press or a
 * key, as when the narrow-screen menu holding them closes (`ui/menu.ts`).
 */
export const CLOSE_DROPDOWNS_EVENT = 'mplusplus:close-dropdowns';

/** Class of every drop-down panel; an open one is `.dropdown-panel:not([hidden])`. */
export const DROPDOWN_PANEL_CLASS = 'dropdown-panel';

/**
 * Why a panel's entries left the page: the panel closed itself (Escape, an
 * entry chosen, the narrow-screen menu closing), a redraw replaced them
 * (Open recent after Remove), or a press outside the panel closed it.
 */
export type ListHideReason = 'own' | 'redraw' | 'outside-press';

/**
 * What happens to focus on an entry when the panel hides or replaces it:
 * back to the panel's button, or, for a press outside, let go so it moves
 * where the press lands (or nowhere). Never left on a hidden control, where
 * Enter could press a button nobody can see.
 */
export function focusWhenEntriesGo(reason: ListHideReason, focusInList: boolean): 'button' | 'blur' | 'none' {
  if (!focusInList) return 'none';
  return reason === 'outside-press' ? 'blur' : 'button';
}

export interface DropdownOptions {
  label: string;
  title: string;
  /** Extra class on the wrapper, for the panel's own styles. */
  className?: string;
  /** Called each time the panel opens (to fill it, for one). */
  onOpen?(): void;
}

export interface Dropdown {
  /** The button and panel together, to put in a toolbar group. */
  wrap: HTMLElement;
  button: HTMLButtonElement;
  panel: HTMLElement;
  close(reason?: ListHideReason): void;
  /**
   * After replacing the panel's contents: move focus off a removed entry.
   * `focusInList` is whether focus was in the panel before the redraw.
   */
  afterRedraw(focusInList: boolean): void;
}

export function mountDropdown(options: DropdownOptions): Dropdown {
  const wrap = document.createElement('div');
  wrap.className = options.className ? `dropdown ${options.className}` : 'dropdown';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn';
  button.textContent = options.label;
  button.title = options.title;
  button.setAttribute('aria-haspopup', 'true');
  button.setAttribute('aria-expanded', 'false');
  const panel = document.createElement('div');
  panel.className = DROPDOWN_PANEL_CLASS;
  panel.hidden = true;
  wrap.append(button, panel);

  const moveFocus = (reason: ListHideReason, focusInList: boolean): void => {
    const action = focusWhenEntriesGo(reason, focusInList);
    if (action === 'button') button.focus();
    else if (action === 'blur' && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  const close = (reason: ListHideReason = 'own'): void => {
    if (panel.hidden) return;
    const focusInList = panel.contains(document.activeElement);
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    moveFocus(reason, focusInList);
  };

  button.addEventListener('click', () => {
    if (!panel.hidden) return close();
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    options.onOpen?.();
  });
  document.addEventListener(CLOSE_DROPDOWNS_EVENT, () => close());
  document.addEventListener('pointerdown', (e) => {
    if (!wrap.contains(e.target as Node)) close('outside-press');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || panel.hidden) return;
    close();
    // Handled: it does not also clear the diagram's selection (main.ts).
    e.preventDefault();
  });

  return {
    wrap,
    button,
    panel,
    close,
    afterRedraw: (focusInList) => {
      if (!panel.hidden) moveFocus('redraw', focusInList);
    },
  };
}
