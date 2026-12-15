import { describe, expect, it } from 'vitest';
import { focusGoesToToggleOnFold, focusOnClose, nextMenuOpen, type MenuState } from './menuState.js';

const open: MenuState = { open: true, recentListOpen: false, dialogOpen: false };
const closed: MenuState = { ...open, open: false };

describe('nextMenuOpen', () => {
  it('the Menu button opens and closes the menu', () => {
    expect(nextMenuOpen(closed, { kind: 'toggle' })).toBe(true);
    expect(nextMenuOpen(open, { kind: 'toggle' })).toBe(false);
  });

  it('nothing but the Menu button opens a closed menu', () => {
    expect(nextMenuOpen(closed, { kind: 'escape' })).toBe(false);
    expect(nextMenuOpen(closed, { kind: 'backdrop' })).toBe(false);
    expect(nextMenuOpen(closed, { kind: 'layout', narrow: true })).toBe(false);
  });

  it('a click or canceled press (a swipe) on the backdrop closes it', () => {
    expect(nextMenuOpen(open, { kind: 'backdrop' })).toBe(false);
  });

  it('Escape closes it, unless the Open recent list or a dialog takes the key', () => {
    expect(nextMenuOpen(open, { kind: 'escape' })).toBe(false);
    expect(nextMenuOpen({ ...open, recentListOpen: true }, { kind: 'escape' })).toBe(true);
    expect(nextMenuOpen({ ...open, dialogOpen: true }, { kind: 'escape' })).toBe(true);
  });

  it('focus leaving for the page closes it, but not for a dialog opened from it', () => {
    expect(nextMenuOpen(open, { kind: 'focus-left', toDialog: false })).toBe(false);
    expect(nextMenuOpen(open, { kind: 'focus-left', toDialog: true })).toBe(true);
    // Focus returning from the dialog to the page while it closes.
    expect(nextMenuOpen({ ...open, dialogOpen: true }, { kind: 'focus-left', toDialog: false })).toBe(true);
  });

  it('the canvas about to show something new (a diagram opened or fitted) closes it, unless a dialog opened from it is showing', () => {
    expect(nextMenuOpen(open, { kind: 'canvas-changed' })).toBe(false);
    expect(nextMenuOpen({ ...open, dialogOpen: true }, { kind: 'canvas-changed' })).toBe(true);
  });

  it('a screen turning wide closes it, so it does not reappear when narrowed again', () => {
    expect(nextMenuOpen(open, { kind: 'layout', narrow: false })).toBe(false);
    expect(nextMenuOpen(open, { kind: 'layout', narrow: true })).toBe(true);
  });
});

describe('focusOnClose', () => {
  it('a field focused in the closing menu is blurred (its value committed) and the keyboard goes to the Menu button', () => {
    expect(focusOnClose({ kind: 'canvas-changed' }, true)).toEqual({ blur: true, toToggle: true });
    expect(focusOnClose({ kind: 'backdrop' }, true)).toEqual({ blur: true, toToggle: true });
  });

  it('Escape sends the keyboard to the Menu button wherever focus was', () => {
    expect(focusOnClose({ kind: 'escape' }, false)).toEqual({ blur: false, toToggle: true });
  });

  it('focus elsewhere is left alone', () => {
    expect(focusOnClose({ kind: 'backdrop' }, false)).toEqual({ blur: false, toToggle: false });
  });

  it('a backdrop tap that took focus out of the menu on its press still sends the keyboard to the Menu button (regression: it fell to the page)', () => {
    expect(focusOnClose({ kind: 'backdrop' }, false, true)).toEqual({ blur: false, toToggle: true });
    // Blur is only for a field still focused in the menu; focus the press
    // moved elsewhere is not blurred, just replaced by the Menu button.
    expect(focusOnClose({ kind: 'backdrop' }, false, true).blur).toBe(false);
    // Only the backdrop's own press counts.
    expect(focusOnClose({ kind: 'canvas-changed' }, false, true)).toEqual({ blur: false, toToggle: false });
  });

  it('a screen turning wide keeps focus on the control, shown again (regression: focus fell to the page)', () => {
    expect(focusOnClose({ kind: 'layout', narrow: false }, true)).toEqual({ blur: false, toToggle: false });
  });
});

describe('focusGoesToToggleOnFold', () => {
  it('moves focus to the Menu button when the folded, closed menu still holds it', () => {
    expect(focusGoesToToggleOnFold(false, true)).toBe(true);
  });

  it('leaves focus alone in an open menu, or when it is elsewhere', () => {
    expect(focusGoesToToggleOnFold(true, true)).toBe(false);
    expect(focusGoesToToggleOnFold(false, false)).toBe(false);
  });
});
